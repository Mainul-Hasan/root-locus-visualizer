/**
 * SPlane.tsx — engineering-grade interactive s-plane (custom SVG, zoom/pan, overlays, HUD, drag).
 * Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan
 */
import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { Analysis, poleMetrics, rootsAt, stabilityOf } from '../lib/rootLocus';
import { Complex, RootGroup, abs, conj, dist, div, isFiniteC, matchRoots, neg, polyEvalC } from '../lib/mathEngine';
import { ctext, fmt } from '../lib/format';

export const BRANCH_COLORS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#882255', '#117733', '#AA4499', '#999933', '#332288', '#44AA99'];

const THEME = {
  light: { bg: '#ffffff', grid: '#edf1f6', axis: '#334155', tick: '#64748b', text: '#0f172a', guide: '#c7d0dc', guideText: '#8794a6', asym: '#64748b', real: '#0ea5e9', pz: '#0f172a', ba: '#d97706', jw: '#c026d3', arrow: '#dc2626' },
  dark: { bg: '#0b1220', grid: '#152036', axis: '#94a3b8', tick: '#8b9bb4', text: '#e2e8f0', guide: '#2c3b55', guideText: '#62728c', asym: '#94a3b8', real: '#38bdf8', pz: '#f8fafc', ba: '#fbbf24', jw: '#e879f9', arrow: '#f87171' },
};

interface View { x0: number; x1: number; y0: number; y1: number }
export interface PickInfo { s: Complex; K: number; branch: number }
interface Overlays { zeta: boolean; wn: boolean; asym: boolean; labels: boolean; equal: boolean }

interface Props {
  analysis: Analysis;
  K: number;
  clRoots: Complex[];
  dark: boolean;
  fitKey: number;
  onPickK: (K: number) => void;
  onDragPZ?: (poles: RootGroup[], zeros: RootGroup[]) => void;
  dragDisabledReason?: string;
}

export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / e;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e;
}

function applyAspect(v: View, w: number, h: number): View {
  const u = Math.max((v.x1 - v.x0) / w, (v.y1 - v.y0) / h);
  const cx = (v.x0 + v.x1) / 2;
  const cy = (v.y0 + v.y1) / 2;
  return { x0: cx - (u * w) / 2, x1: cx + (u * w) / 2, y0: cy - (u * h) / 2, y1: cy + (u * h) / 2 };
}

function fitView(a: Analysis, w: number, h: number, equal: boolean): View {
  const pts: Complex[] = [...a.poleList, ...a.zeroList, { re: 0, im: 0 }];
  if (a.asymptotes.applicable) pts.push({ re: a.asymptotes.centroid, im: 0 });
  for (const c of a.breakaway.valid) pts.push(c.s);
  for (const c of a.jw.crossings) pts.push({ re: 0, im: c.omega });
  let R0 = Math.max(...pts.map(abs));
  if (!(R0 > 0)) R0 = 1;
  const step = Math.max(1, Math.floor(a.sweep.roots.length / 1500));
  for (let k = 0; k < a.sweep.roots.length; k += step)
    for (const z of a.sweep.roots[k]) if (isFiniteC(z) && abs(z) <= 1.4 * R0) pts.push(z);
  let xmin = Math.min(...pts.map((p) => p.re));
  let xmax = Math.max(...pts.map((p) => p.re));
  const ymax = Math.max(...pts.map((p) => Math.abs(p.im)), 0.12 * R0);
  const span = Math.max(xmax - xmin, 2 * ymax, 0.5 * R0);
  if (xmax - xmin < 0.4 * span) {
    const c = (xmax + xmin) / 2;
    xmin = c - 0.2 * span;
    xmax = c + 0.2 * span;
  }
  const pad = 0.16 * span;
  const v = { x0: xmin - pad, x1: xmax + pad, y0: -(ymax + pad), y1: ymax + pad };
  return equal ? applyAspect(v, w, h) : v;
}

function zoomAt(v: View, fx: number, fy: number, f: number): View {
  const px = v.x0 + fx * (v.x1 - v.x0);
  const py = v.y1 - fy * (v.y1 - v.y0);
  return { x0: px - (px - v.x0) * f, x1: px + (v.x1 - px) * f, y0: py - (py - v.y0) * f, y1: py + (v.y1 - py) * f };
}

/** Liang–Barsky: visible parameter range of the segment p0→p1 inside the view. */
function clipSeg(p0: Complex, p1: Complex, v: View): [number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = p1.re - p0.re;
  const dy = p1.im - p0.im;
  const tests: [number, number][] = [[-dx, p0.re - v.x0], [dx, v.x1 - p0.re], [-dy, p0.im - v.y0], [dy, v.y1 - p0.im]];
  for (const [p, q] of tests) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
    }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

export default function SPlane({ analysis: a, K, clRoots, dark, fitKey, onPickK, onDragPZ, dragDisabledReason }: Props) {
  const T = dark ? THEME.dark : THEME.light;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 540 });
  const [view, setView] = useState<View>(() => fitView(a, 800, 540, true));
  const [ov, setOv] = useState<Overlays>({ zeta: true, wn: false, asym: true, labels: true, equal: true });
  const [dragMode, setDragMode] = useState(false);
  const [hover, setHover] = useState<PickInfo | null>(null);
  const [pinned, setPinned] = useState<PickInfo | null>(null);
  const [panning, setPanning] = useState(false);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const aRef = useRef(a);
  aRef.current = a;
  const ovRef = useRef(ov);
  ovRef.current = ov;
  const userMoved = useRef(false);
  const dragRef = useRef<
    | null
    | { kind: 'pan'; x: number; y: number; v: View; moved: boolean }
    | { kind: 'pz'; type: 'pole' | 'zero'; idx: number; partner: number; origIm: number; poles: RootGroup[]; zeros: RootGroup[] }
  >(null);
  const rafRef = useRef(0);
  const pendingRef = useRef<{ poles: RootGroup[]; zeros: RootGroup[] } | null>(null);

  const fit = useCallback(() => {
    userMoved.current = false;
    setView(fitView(aRef.current, sizeRef.current.w, sizeRef.current.h, ovRef.current.equal));
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.max(280, Math.round(entries[0].contentRect.width));
      const h = Math.round(Math.min(680, Math.max(320, w * 0.66)));
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!userMoved.current) fit();
    else if (ov.equal) setView((v) => applyAspect(v, size.w, size.h));
  }, [size.w, size.h, ov.equal, fit]);

  useEffect(() => {
    fit();
    setPinned(null);
    setHover(null);
  }, [fitKey, fit]);

  useEffect(() => {
    if (dragDisabledReason) setDragMode(false);
  }, [dragDisabledReason]);

  // wheel zoom (non-passive listener so the page does not scroll)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const f = Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.0015)));
      userMoved.current = true;
      setView((v) => zoomAt(v, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, f));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const W = size.w;
  const H = size.h;
  const kx = W / (view.x1 - view.x0);
  const ky = H / (view.y1 - view.y0);
  const sx = (x: number) => (x - view.x0) * kx;
  const sy = (y: number) => (view.y1 - y) * ky;
  const toData = (mx: number, my: number): Complex => ({ re: view.x0 + mx / kx, im: view.y1 - my / ky });

  /* ───────────── locus lookup ───────────── */
  const nearestOnLocus = (mx: number, my: number): PickInfo | null => {
    const R = a.sweep.roots;
    let best = { d2: 14 * 14, k: -1, b: -1, t: 0 };
    for (let b = 0; b < a.sweep.degree; b++) {
      let px = 0;
      let py = 0;
      let ok = false;
      for (let k = 0; k < R.length; k++) {
        const z = R[k][b];
        if (!isFiniteC(z)) {
          ok = false;
          continue;
        }
        const X = sx(z.re);
        const Y = sy(z.im);
        if (ok) {
          const dx = X - px;
          const dy = Y - py;
          const l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((mx - px) * dx + (my - py) * dy) / l2)) : 0;
          const ex = px + t * dx - mx;
          const ey = py + t * dy - my;
          const d2 = ex * ex + ey * ey;
          if (d2 < best.d2) best = { d2, k, b, t };
        }
        px = X;
        py = Y;
        ok = true;
      }
    }
    if (best.k < 1) return null;
    const z0 = R[best.k - 1][best.b];
    const z1 = R[best.k][best.b];
    const s = { re: z0.re + (z1.re - z0.re) * best.t, im: z0.im + (z1.im - z0.im) * best.t };
    const K0 = a.sweep.K[best.k - 1];
    const K1 = a.sweep.K[best.k];
    const cands: number[] = [K0 + (K1 - K0) * best.t];
    const Kc = neg(div(polyEvalC(a.D, s), polyEvalC(a.N, s)));
    if (isFiniteC(Kc) && Kc.re * a.sign >= 0) cands.push(Kc.re);
    let pick: PickInfo | null = null;
    let bd = Infinity;
    for (const Kv of cands) {
      for (const z of rootsAt(a, Kv)) {
        const d = dist(z, s);
        if (d < bd) {
          bd = d;
          pick = { s: z, K: Kv, branch: best.b };
        }
      }
    }
    return pick;
  };

  const hitPZ = (mx: number, my: number): { type: 'pole' | 'zero'; idx: number } | null => {
    let best: { type: 'pole' | 'zero'; idx: number } | null = null;
    let bd = 12;
    a.poles.forEach((g, i) => {
      const d = Math.hypot(sx(g.value.re) - mx, sy(g.value.im) - my);
      if (d < bd) {
        bd = d;
        best = { type: 'pole', idx: i };
      }
    });
    a.zeros.forEach((g, i) => {
      const d = Math.hypot(sx(g.value.re) - mx, sy(g.value.im) - my);
      if (d < bd) {
        bd = d;
        best = { type: 'zero', idx: i };
      }
    });
    return best;
  };

  const local = (e: React.PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    return { mx: e.clientX - r.left, my: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const { mx, my } = local(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
    if (dragMode && onDragPZ) {
      const hit = hitPZ(mx, my);
      if (hit) {
        const clone = (gs: RootGroup[]) => gs.map((g) => ({ value: { ...g.value }, mult: g.mult }));
        const poles = clone(a.poles);
        const zeros = clone(a.zeros);
        const list = hit.type === 'pole' ? poles : zeros;
        const g = list[hit.idx];
        const partner = g.value.im === 0 ? -1 : list.findIndex((o, j) => j !== hit.idx && dist(o.value, conj(g.value)) < 1e-6 * (1 + abs(g.value)));
        dragRef.current = { kind: 'pz', type: hit.type, idx: hit.idx, partner, origIm: g.value.im, poles, zeros };
        setHover(null);
        return;
      }
    }
    dragRef.current = { kind: 'pan', x: e.clientX, y: e.clientY, v: view, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { mx, my } = local(e);
    const d = dragRef.current;
    if (d?.kind === 'pan') {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!d.moved) setPanning(true);
      d.moved = true;
      userMoved.current = true;
      const ux = (d.v.x1 - d.v.x0) / W;
      const uy = (d.v.y1 - d.v.y0) / H;
      setView({ x0: d.v.x0 - dx * ux, x1: d.v.x1 - dx * ux, y0: d.v.y0 + dy * uy, y1: d.v.y1 + dy * uy });
      setHover(null);
      return;
    }
    if (d?.kind === 'pz') {
      const p = toData(mx, my);
      const step = niceStep((view.x1 - view.x0) / 400);
      const snap = (x: number) => Number((Math.round(x / step) * step).toPrecision(10));
      const list = d.type === 'pole' ? d.poles : d.zeros;
      const re = snap(p.re);
      if (d.origIm === 0) list[d.idx].value = { re, im: 0 };
      else {
        const im = Math.max(Math.abs(snap(p.im)), step);
        const sg = Math.sign(d.origIm);
        list[d.idx].value = { re, im: sg * im };
        if (d.partner >= 0) list[d.partner].value = { re, im: -sg * im };
      }
      pendingRef.current = { poles: d.poles.map((g) => ({ ...g, value: { ...g.value } })), zeros: d.zeros.map((g) => ({ ...g, value: { ...g.value } })) };
      if (!rafRef.current)
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = 0;
          const pd = pendingRef.current;
          if (pd && onDragPZ) onDragPZ(pd.poles, pd.zeros);
        });
      return;
    }
    if (dragMode && hitPZ(mx, my)) {
      setHover(null);
      return;
    }
    setHover(nearestOnLocus(mx, my));
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (d?.kind === 'pan' && !d.moved) {
      const { mx, my } = local(e);
      const p = nearestOnLocus(mx, my);
      if (p) {
        setPinned(p);
        onPickK(p.K);
      } else setPinned(null);
    }
  };

  /* ───────────── static layers (grid, overlays, locus, markers) ───────────── */
  const layers = useMemo(() => {
    const els: JSX.Element[] = [];
    const v = view;
    const span = Math.max(v.x1 - v.x0, v.y1 - v.y0);
    // grid + ticks
    const xs = niceStep((v.x1 - v.x0) / Math.max(3, W / 90));
    const ys = niceStep((v.y1 - v.y0) / Math.max(3, H / 70));
    const xt: number[] = [];
    const yt: number[] = [];
    for (let x = Math.ceil(v.x0 / xs) * xs; x <= v.x1; x += xs) xt.push(Number(x.toPrecision(12)));
    for (let y = Math.ceil(v.y0 / ys) * ys; y <= v.y1; y += ys) yt.push(Number(y.toPrecision(12)));
    const grid: JSX.Element[] = [];
    xt.forEach((x, i) => grid.push(<line key={`gx${i}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} stroke={T.grid} strokeWidth={1} />));
    yt.forEach((y, i) => grid.push(<line key={`gy${i}`} y1={sy(y)} y2={sy(y)} x1={0} x2={W} stroke={T.grid} strokeWidth={1} />));
    els.push(<g key="grid">{grid}</g>);

    // ωn circles
    if (ov.wn) {
      const corners = [[v.x0, v.y0], [v.x0, v.y1], [v.x1, v.y0], [v.x1, v.y1]].map(([x, y]) => Math.hypot(x, y));
      const rmax = Math.max(...corners);
      const st = niceStep(span / 6);
      const arcs: JSX.Element[] = [];
      for (let r = st, i = 0; r <= rmax && i < 60; r += st, i++) {
        const rx = r * kx;
        const ry = r * ky;
        arcs.push(
          <path key={`wn${i}`} d={`M${sx(0)} ${sy(r)} A${rx} ${ry} 0 0 0 ${sx(-r)} ${sy(0)} A${rx} ${ry} 0 0 0 ${sx(0)} ${sy(-r)}`} fill="none" stroke={T.guide} strokeWidth={1} strokeDasharray="3 3" />,
        );
        const lx = sx(-r * Math.SQRT1_2);
        const ly = sy(r * Math.SQRT1_2);
        if (lx > 4 && lx < W - 30 && ly > 10 && ly < H - 4)
          arcs.push(<text key={`wnl${i}`} x={lx + 3} y={ly - 3} fontSize={10} fill={T.guideText}>{`ωn=${fmt(Number(r.toPrecision(10)))}`}</text>);
      }
      els.push(<g key="wn">{arcs}</g>);
    }
    // ζ lines
    if (ov.zeta) {
      const Rf = 4 * span + Math.hypot(v.x0, v.y0) + Math.hypot(v.x1, v.y1);
      const lines: JSX.Element[] = [];
      // place all labels on one arc inside the view so they never bunch up
      const exits: number[] = [];
      for (let i = 1; i <= 9; i++) {
        const z = i / 10;
        const cl = clipSeg({ re: 0, im: 0 }, { re: -z * Rf, im: Math.sqrt(1 - z * z) * Rf }, v);
        if (cl && cl[0] === 0) exits.push(cl[1]);
      }
      const tArc = exits.length === 9 ? 0.86 * Math.min(...exits) : NaN;
      let lastLabel: [number, number] | null = null;
      for (let i = 1; i <= 9; i++) {
        const z = i / 10;
        const c = Math.sqrt(1 - z * z);
        for (const sg of [1, -1]) {
          const p1 = { re: -z * Rf, im: sg * c * Rf };
          lines.push(<line key={`z${i}${sg}`} x1={sx(0)} y1={sy(0)} x2={sx(p1.re)} y2={sy(p1.im)} stroke={T.guide} strokeWidth={1} strokeDasharray="5 4" />);
          if (sg === 1) {
            const cl = clipSeg({ re: 0, im: 0 }, p1, v);
            if (cl) {
              const t = Number.isFinite(tArc) ? tArc : cl[0] + 0.86 * (cl[1] - cl[0]);
              const X = sx(p1.re * t);
              const Y = sy(p1.im * t);
              const crowded = lastLabel !== null && Math.hypot(X - lastLabel[0], Y - lastLabel[1]) < 30;
              if (!crowded && X > 2 && X < W - 30 && Y > 10 && Y < H - 4) lastLabel = [X, Y];
              if (!crowded && X > 2 && X < W - 30 && Y > 10 && Y < H - 4)
                lines.push(<text key={`zl${i}`} x={X + 2} y={Y - 2} fontSize={10} fill={T.guideText}>{`ζ=${z.toFixed(1)}`}</text>);
            }
          }
        }
      }
      els.push(<g key="zeta">{lines}</g>);
    }

    // axes
    if (v.y0 < 0 && v.y1 > 0) els.push(<line key="ax" x1={0} x2={W} y1={sy(0)} y2={sy(0)} stroke={T.axis} strokeWidth={1.2} />);
    if (v.x0 < 0 && v.x1 > 0) els.push(<line key="ay" y1={0} y2={H} x1={sx(0)} x2={sx(0)} stroke={T.axis} strokeWidth={1.2} />);
    const ticks: JSX.Element[] = [];
    xt.forEach((x, i) => ticks.push(<text key={`tx${i}`} x={sx(x)} y={H - 6} fontSize={10.5} textAnchor="middle" fill={T.tick} fontFamily="ui-monospace, Menlo, Consolas, monospace">{fmt(x, 6)}</text>));
    yt.forEach((y, i) => {
      if (Math.abs(sy(y) - (H - 6)) < 14) return;
      ticks.push(<text key={`ty${i}`} x={5} y={sy(y) + 3.5} fontSize={10.5} fill={T.tick} fontFamily="ui-monospace, Menlo, Consolas, monospace">{y === 0 ? '0' : `${fmt(y, 6)}j`}</text>);
    });
    els.push(<g key="ticks">{ticks}</g>);
    els.push(<text key="axl1" x={W - 8} y={sy(0) > 16 && sy(0) < H - 20 ? sy(0) - 6 : H - 20} fontSize={11} textAnchor="end" fill={T.tick} fontStyle="italic">σ = Re(s)</text>);
    els.push(<text key="axl2" x={sx(0) > 0 && sx(0) < W - 80 ? sx(0) + 6 : 40} y={14} fontSize={11} fill={T.tick} fontStyle="italic">jω = Im(s)</text>);

    // real-axis locus segments
    const segs: JSX.Element[] = [];
    a.realAxis.segments.forEach(([lo, hi], i) => {
      const x0 = Math.max(lo, v.x0 - span);
      const x1 = Math.min(hi, v.x1 + span);
      if (x1 > x0) segs.push(<line key={`rs${i}`} x1={sx(x0)} x2={sx(x1)} y1={sy(0)} y2={sy(0)} stroke={T.real} strokeOpacity={0.28} strokeWidth={9} strokeLinecap="butt" />);
    });
    els.push(<g key="realseg">{segs}</g>);

    // asymptotes
    if (ov.asym && a.asymptotes.applicable) {
      const c = a.asymptotes.centroid;
      const Rf = 4 * span + Math.abs(c) + Math.hypot(v.x0, v.y0) + Math.hypot(v.x1, v.y1);
      const g: JSX.Element[] = a.asymptotes.anglesDeg.map((t, i) => {
        const r = (t * Math.PI) / 180;
        return <line key={`as${i}`} x1={sx(c)} y1={sy(0)} x2={sx(c + Rf * Math.cos(r))} y2={sy(Rf * Math.sin(r))} stroke={T.asym} strokeWidth={1.3} strokeDasharray="7 5" />;
      });
      g.push(<circle key="cen" cx={sx(c)} cy={sy(0)} r={4} fill={T.bg} stroke={T.asym} strokeWidth={1.5} />);
      g.push(<line key="cen2" x1={sx(c) - 4} x2={sx(c) + 4} y1={sy(0)} y2={sy(0)} stroke={T.asym} strokeWidth={1.5} />);
      if (ov.labels) g.push(<text key="cenl" x={sx(c) + 5} y={sy(0) + 15} fontSize={10.5} fill={T.asym}>{`σa=${fmt(c)}`}</text>);
      els.push(<g key="asym">{g}</g>);
    }

    // branches
    const far = 1e3 * span;
    const cx = (v.x0 + v.x1) / 2;
    const cy = (v.y0 + v.y1) / 2;
    const paths: JSX.Element[] = [];
    const arrows: JSX.Element[] = [];
    for (let b = 0; b < a.sweep.degree; b++) {
      let d = '';
      let pen = false;
      let lx = 0;
      let ly = 0;
      const vis: [number, number][] = [];
      const R = a.sweep.roots;
      for (let k = 0; k < R.length; k++) {
        const z = R[k][b];
        if (!isFiniteC(z) || Math.abs(z.re - cx) > far || Math.abs(z.im - cy) > far) {
          pen = false;
          continue;
        }
        const X = sx(z.re);
        const Y = sy(z.im);
        if (!pen) {
          d += `M${X.toFixed(1)} ${Y.toFixed(1)}`;
          pen = true;
          lx = X;
          ly = Y;
        } else if (Math.abs(X - lx) + Math.abs(Y - ly) >= 0.7 || k === R.length - 1) {
          d += `L${X.toFixed(1)} ${Y.toFixed(1)}`;
          lx = X;
          ly = Y;
        }
        if (X >= 0 && X <= W && Y >= 0 && Y <= H) vis.push([X, Y]);
      }
      const col = BRANCH_COLORS[b % BRANCH_COLORS.length];
      paths.push(<path key={`b${b}`} d={d} fill="none" stroke={col} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />);
      // direction arrow (increasing |K|) halfway along the visible part
      let total = 0;
      for (let i = 1; i < vis.length; i++) total += Math.hypot(vis[i][0] - vis[i - 1][0], vis[i][1] - vis[i - 1][1]);
      if (total > 50) {
        let acc = 0;
        for (let i = 1; i < vis.length; i++) {
          const l = Math.hypot(vis[i][0] - vis[i - 1][0], vis[i][1] - vis[i - 1][1]);
          if (acc + l >= total * 0.5 && l > 0) {
            const ang = (Math.atan2(vis[i][1] - vis[i - 1][1], vis[i][0] - vis[i - 1][0]) * 180) / Math.PI;
            arrows.push(<path key={`ar${b}`} d="M5 0 L-5 -4.5 L-2.5 0 L-5 4.5 Z" fill={col} transform={`translate(${vis[i][0].toFixed(1)} ${vis[i][1].toFixed(1)}) rotate(${ang.toFixed(1)})`} />);
            break;
          }
          acc += l;
        }
      }
    }
    els.push(<g key="branches">{paths}</g>);
    els.push(<g key="arrows">{arrows}</g>);

    // departure / arrival tangent arrows
    const tang: JSX.Element[] = [];
    a.angles.forEach((c, i) => {
      const pts = c.at.im !== 0 ? [{ z: c.at, s: 1 }, { z: conj(c.at), s: -1 }] : [{ z: c.at, s: 1 }];
      pts.forEach(({ z, s }, j) => {
        c.anglesDeg.forEach((t, l) => {
          const r = ((s * t) * Math.PI) / 180;
          let ux = Math.cos(r) * kx;
          let uy = -Math.sin(r) * ky;
          const n = Math.hypot(ux, uy) || 1;
          ux /= n;
          uy /= n;
          const X = sx(z.re);
          const Y = sy(z.im);
          const dep = c.type === 'departure';
          const x1 = dep ? X + ux * 9 : X + ux * 44;
          const y1 = dep ? Y + uy * 9 : Y + uy * 44;
          const x2 = dep ? X + ux * 44 : X + ux * 10;
          const y2 = dep ? Y + uy * 44 : Y + uy * 10;
          tang.push(<line key={`tg${i}${j}${l}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={T.arrow} strokeWidth={1.6} markerEnd="url(#rl-arrow)" />);
          if (ov.labels && j === 0 && l === 0)
            tang.push(<text key={`tgl${i}`} x={X + ux * 50 + (ux < 0 ? -2 : 2)} y={Y + uy * 50 + 4} fontSize={10.5} fill={T.arrow} textAnchor={ux < -0.2 ? 'end' : 'start'}>{`${dep ? 'θd' : 'θa'}=${fmt(t)}°`}</text>);
        });
      });
    });
    els.push(<g key="tang">{tang}</g>);

    // breakaway / break-in diamonds
    const bas: JSX.Element[] = [];
    a.breakaway.valid.forEach((c, i) => {
      if (!c.K || c.K.re === 0) return;
      const pts = c.s.im !== 0 ? [c.s, conj(c.s)] : [c.s];
      pts.forEach((z, j) => {
        const X = sx(z.re);
        const Y = sy(z.im);
        bas.push(<path key={`ba${i}${j}`} d={`M${X} ${Y - 6.5} L${X + 6.5} ${Y} L${X} ${Y + 6.5} L${X - 6.5} ${Y} Z`} fill={T.ba} stroke={T.bg} strokeWidth={1.2} />);
        if (ov.labels && j === 0)
          bas.push(<text key={`bal${i}`} x={X} y={Y - 11} fontSize={10.5} textAnchor="middle" fill={T.ba}>{`${fmt(z.re, 4)} (K=${fmt(c.K!.re, 3)})`}</text>);
      });
    });
    els.push(<g key="ba">{bas}</g>);

    // jω crossings
    const jws: JSX.Element[] = [];
    a.jw.crossings.forEach((c, i) => {
      const pts = c.omega > 0 ? [c.omega, -c.omega] : [0];
      pts.forEach((w, j) => {
        const X = sx(0);
        const Y = sy(w);
        jws.push(<rect key={`jw${i}${j}`} x={X - 4.5} y={Y - 4.5} width={9} height={9} fill={T.jw} stroke={T.bg} strokeWidth={1.2} />);
        if (ov.labels && j === 0)
          jws.push(<text key={`jwl${i}`} x={X + 8} y={Y - 7} fontSize={10.5} fill={T.jw}>{`${c.omega > 0 ? `±j${fmt(c.omega)}` : 's=0'}  K=${fmt(c.K, 4)}`}</text>);
      });
    });
    els.push(<g key="jw">{jws}</g>);

    // poles & zeros
    const pz: JSX.Element[] = [];
    a.zeros.forEach((g, i) => {
      const X = sx(g.value.re);
      const Y = sy(g.value.im);
      pz.push(<circle key={`z${i}`} cx={X} cy={Y} r={6} fill={T.bg} stroke={T.pz} strokeWidth={2} />);
      if (g.mult > 1) pz.push(<text key={`zm${i}`} x={X + 7} y={Y - 7} fontSize={10.5} fill={T.pz} fontWeight={600}>{`×${g.mult}`}</text>);
    });
    a.poles.forEach((g, i) => {
      const X = sx(g.value.re);
      const Y = sy(g.value.im);
      pz.push(<path key={`p${i}`} d={`M${X - 6} ${Y - 6} L${X + 6} ${Y + 6} M${X - 6} ${Y + 6} L${X + 6} ${Y - 6}`} stroke={T.pz} strokeWidth={2.4} strokeLinecap="round" />);
      if (g.mult > 1) pz.push(<text key={`pm${i}`} x={X + 7} y={Y - 7} fontSize={10.5} fill={T.pz} fontWeight={600}>{`×${g.mult}`}</text>);
    });
    els.push(<g key="pz">{pz}</g>);
    return els;
  }, [a, view, W, H, ov, T]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────────── closed-loop poles at the current K (coloured by branch) ───────────── */
  const clMarkers = useMemo(() => {
    const Ks = a.sweep.K;
    const t = Math.abs(K);
    let lo = 0;
    let hi = Ks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (Math.abs(Ks[mid]) < t) lo = mid + 1;
      else hi = mid;
    }
    const ref = a.sweep.roots[lo];
    const padded = clRoots.slice(0, ref.length);
    while (padded.length < ref.length) padded.push({ re: NaN, im: NaN });
    return matchRoots(ref, padded).map((z, b) => ({ z, b })).filter((o) => isFiniteC(o.z));
  }, [a, K, clRoots]);

  const info = hover ?? pinned;
  const infoMetrics = useMemo(() => {
    if (!info) return null;
    const pm = poleMetrics(info.s);
    const stab = stabilityOf(rootsAt(a, info.K), a.scale);
    return { ...pm, stab };
  }, [info, a]);

  const exportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(W));
    clone.setAttribute('height', String(H));
    clone.querySelectorAll('[data-transient]').forEach((n) => n.remove());
    const src = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'root-locus.svg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const zoomBtn = (f: number) => {
    userMoved.current = true;
    setView((v) => zoomAt(v, 0.5, 0.5, f));
  };

  const Toggle = ({ k, label }: { k: keyof Overlays; label: string }) => (
    <button
      type="button"
      onClick={() => setOv((o) => ({ ...o, [k]: !o[k] }))}
      className={`rounded-md border px-2 py-1 text-xs font-medium transition ${ov[k] ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-200' : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800'}`}
      aria-pressed={ov[k]}
    >
      {label}
    </button>
  );
  const btn = 'rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800';

  const hudColor = info ? BRANCH_COLORS[info.branch % BRANCH_COLORS.length] : '';
  const stabColor = (s: string) => (s === 'Stable' ? 'text-emerald-600 dark:text-emerald-400' : s === 'Unstable' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400');

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button type="button" className={`${btn} border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300`} onClick={fit} title="Reset / auto-fit view">
          ⤢ Auto-fit
        </button>
        <button type="button" className={btn} onClick={() => zoomBtn(0.8)} aria-label="Zoom in">＋</button>
        <button type="button" className={btn} onClick={() => zoomBtn(1.25)} aria-label="Zoom out">－</button>
        <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-600" />
        <Toggle k="equal" label="Equal aspect" />
        <Toggle k="zeta" label="ζ lines" />
        <Toggle k="wn" label="ωn circles" />
        <Toggle k="asym" label="Asymptotes" />
        <Toggle k="labels" label="Labels" />
        <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-600" />
        <button
          type="button"
          disabled={!!dragDisabledReason}
          title={dragDisabledReason ?? 'Drag open-loop poles and zeros on the plot'}
          onClick={() => setDragMode((d) => !d)}
          className={`rounded-md border px-2 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${dragMode ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-200' : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800'}`}
          aria-pressed={dragMode}
        >
          ✥ Drag poles/zeros
        </button>
        <button type="button" className={`${btn} ml-auto`} onClick={exportSvg}>
          ⭳ Export SVG
        </button>
      </div>

      <div ref={wrapRef} className="relative w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
        <svg
          ref={svgRef}
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block select-none"
          style={{ touchAction: 'none', cursor: panning ? 'grabbing' : dragMode ? 'move' : 'crosshair' }}
          fontFamily="Inter, 'Segoe UI', system-ui, sans-serif"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => !dragRef.current && setHover(null)}
          role="img"
          aria-label="Root locus in the s-plane"
        >
          <defs>
            <marker id="rl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill={T.arrow} />
            </marker>
          </defs>
          <rect x={0} y={0} width={W} height={H} fill={T.bg} />
          {layers}
          {clMarkers.map(({ z, b }, i) => (
            <circle key={`cl${i}`} cx={sx(z.re)} cy={sy(z.im)} r={5.5} fill={BRANCH_COLORS[b % BRANCH_COLORS.length]} stroke={T.bg} strokeWidth={1.8} />
          ))}
          {pinned && (
            <g data-transient="1">
              <circle cx={sx(pinned.s.re)} cy={sy(pinned.s.im)} r={9} fill="none" stroke={T.text} strokeWidth={1.4} strokeDasharray="3 2" />
            </g>
          )}
          {hover && (
            <g data-transient="1" pointerEvents="none">
              <circle cx={sx(hover.s.re)} cy={sy(hover.s.im)} r={7.5} fill="none" stroke={T.text} strokeWidth={1.6} />
              <circle cx={sx(hover.s.re)} cy={sy(hover.s.im)} r={2} fill={T.text} />
            </g>
          )}
          <text x={W - 8} y={H - 22} fontSize={9.5} textAnchor="end" fill={T.guideText}>
            Root Locus Visualizer · © Mohammad Mainul Hasan
          </text>
        </svg>

        {info && infoMetrics && (
          <div className="pointer-events-auto absolute right-2 top-2 w-60 rounded-lg border border-slate-200 bg-white/92 p-3 text-xs shadow-lg backdrop-blur dark:border-slate-600 dark:bg-slate-900/90">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: hudColor }} />
                {hover ? 'Locus point' : 'Pinned point'}
              </span>
              {!hover && (
                <button type="button" className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" onClick={() => setPinned(null)} aria-label="Unpin">
                  ✕
                </button>
              )}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono tabular-nums text-slate-700 dark:text-slate-200">
              <dt className="text-slate-500 dark:text-slate-400">s</dt>
              <dd>{ctext(info.s, 5, info.s.im !== 0)}</dd>
              <dt className="text-slate-500 dark:text-slate-400">K</dt>
              <dd>{fmt(info.K, 5)}</dd>
              <dt className="text-slate-500 dark:text-slate-400">ζ</dt>
              <dd>{fmt(infoMetrics.zeta, 4)}</dd>
              <dt className="text-slate-500 dark:text-slate-400">ωn</dt>
              <dd>{fmt(infoMetrics.wn, 4)} rad/s</dd>
              <dt className="text-slate-500 dark:text-slate-400">%OS</dt>
              <dd>{Number.isNaN(infoMetrics.os) ? '—' : `${fmt(infoMetrics.os, 3)} %`}</dd>
              <dt className="text-slate-500 dark:text-slate-400">Ts (2%)</dt>
              <dd>{Number.isNaN(infoMetrics.ts) ? '—' : `${fmt(infoMetrics.ts, 4)} s`}</dd>
            </dl>
            <div className={`mt-1.5 font-semibold ${stabColor(infoMetrics.stab)}`}>{infoMetrics.stab} at this K</div>
            <div className="mt-1 text-[10px] leading-tight text-slate-400">%OS and Ts assume this pole pair is dominant.{!hover && ' Click empty space to unpin.'}</div>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        <span><b className="font-mono text-sm">×</b> pole</span>
        <span><b className="font-mono text-sm">○</b> zero</span>
        <span><span className="text-amber-600 dark:text-amber-400">◆</span> breakaway / break-in</span>
        <span><span className="text-fuchsia-600 dark:text-fuchsia-400">■</span> jω crossing</span>
        <span><span className="text-red-600 dark:text-red-400">→</span> departure / arrival</span>
        <span><span className="text-slate-500">╌</span> asymptote</span>
        <span>● closed-loop poles at K</span>
        <span className="text-slate-400">Scroll to zoom · drag to pan · hover/click the locus</span>
      </div>
    </div>
  );
}
