/**
 * rootLocus.ts — complete root-locus analysis built on mathEngine.ts:
 * poles/zeros, real-axis loci, asymptotes, breakaway/break-in points, angles of
 * departure/arrival, Routh–Hurwitz array, jω crossings, stability range and the K sweep.
 *
 * Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan
 */
import {
  Complex, Poly, RootGroup, LocusSweep,
  abs, add, complex, dist, div, isFiniteC, neg, scale,
  charPoly, expandGroups, findRoots, polyClean, polyDegree, polyDeriv, polyDiv, polyEval, polyEvalC,
  polyFromRoots, polyIsZero, polyMaxAbs, polyMul, polySub, polyTrim, rootsWithMultiplicity, sweepLocus,
} from './mathEngine';
import { normDeg } from './format';

export type LocusSign = 1 | -1;
export type InputMode = 'open' | 'closed';

export interface AnalysisInput {
  num: Poly;
  den: Poly;
  mode: InputMode;
  sign: LocusSign;
}

export interface RealAxisInterval { lo: number; hi: number; countRight: number; onLocus: boolean }
export interface RealAxisInfo { points: { x: number; poles: number; zeros: number }[]; intervals: RealAxisInterval[]; segments: [number, number][] }
export interface AsymptoteInfo { applicable: boolean; count: number; centroid: number; anglesDeg: number[]; sumP: number; sumZ: number }
export interface BreakCandidate {
  s: Complex; K: Complex | null; mult: number; isReal: boolean;
  status: 'valid' | 'rejected'; kind: string; reason: string;
}
export interface BreakawayInfo { Dp: Poly; Np: Poly; B: Poly; candidates: BreakCandidate[]; valid: BreakCandidate[] }
export interface AngleContribution { from: Complex; kind: 'pole' | 'zero'; mult: number; angleDeg: number }
export interface AngleCalc {
  type: 'departure' | 'arrival'; at: Complex; mult: number; contributions: AngleContribution[];
  sumZeros: number; sumPoles: number; baseDeg: number; anglesDeg: number[];
}
export interface Rat { num: Poly; den: Poly }
export interface RouthRow { power: number; entries: Rat[]; note?: string }
export interface RouthTable { rows: RouthRow[]; complete: boolean; note?: string; criticalK: number[] }
export interface Crossing { omega: number; K: number }
export interface JwInfo {
  DR: Poly; DI: Poly; NR: Poly; NI: Poly; E: Poly;
  crossings: Crossing[]; routh: RouthTable | null; stableRanges: { lo: number; hi: number }[]; note?: string;
}

export interface Analysis {
  input: AnalysisInput;
  closed?: { TN: Poly; TD: Poly; GN: Poly; GD: Poly };
  N: Poly; D: Poly; // after normalisation (D monic) and cancellation
  k0: number;
  poles: RootGroup[]; zeros: RootGroup[]; poleList: Complex[]; zeroList: Complex[];
  cancelled: RootGroup[];
  n: number; m: number; branches: number;
  sign: LocusSign; effNeg: boolean;
  warnings: string[];
  realAxis: RealAxisInfo;
  asymptotes: AsymptoteInfo;
  breakaway: BreakawayInfo;
  angles: AngleCalc[];
  jw: JwInfo;
  specialK: number[];
  scale: number; Kref: number; Kmax: number;
  sweep: LocusSweep;
}

const angleOf = (z: Complex): number => {
  const im = Math.abs(z.im) <= 1e-12 * (1 + abs(z)) ? 0 : z.im;
  return (Math.atan2(im, z.re) * 180) / Math.PI;
};

const absBound = (p: Poly, x: Complex) => {
  const r = abs(x);
  let b = 0;
  for (const c of p) b = b * r + Math.abs(c);
  return b;
};

/* ───────────────────────────── Real-axis loci ───────────────────────────── */

function realAxisInfo(poles: RootGroup[], zeros: RootGroup[], effNeg: boolean): RealAxisInfo {
  const pts: { x: number; poles: number; zeros: number }[] = [];
  const addPt = (x: number, kind: 'poles' | 'zeros', mult: number) => {
    let e = pts.find((p) => Math.abs(p.x - x) <= 1e-9 * (1 + Math.abs(x)));
    if (!e) {
      e = { x, poles: 0, zeros: 0 };
      pts.push(e);
    }
    e[kind] += mult;
  };
  poles.forEach((g) => g.value.im === 0 && addPt(g.value.re, 'poles', g.mult));
  zeros.forEach((g) => g.value.im === 0 && addPt(g.value.re, 'zeros', g.mult));
  pts.sort((a, b) => b.x - a.x);
  const on = (c: number) => (effNeg ? c % 2 === 0 : c % 2 === 1);
  const intervals: RealAxisInterval[] = [];
  let count = 0;
  let hi = Infinity;
  for (const p of pts) {
    intervals.push({ lo: p.x, hi, countRight: count, onLocus: on(count) });
    count += p.poles + p.zeros;
    hi = p.x;
  }
  intervals.push({ lo: -Infinity, hi, countRight: count, onLocus: on(count) });
  const segments: [number, number][] = [];
  for (const iv of intervals) {
    if (!iv.onLocus) continue;
    const last = segments[segments.length - 1];
    if (last && last[0] === iv.hi) last[0] = iv.lo;
    else segments.push([iv.lo, iv.hi]);
  }
  return { points: pts, intervals, segments };
}

/* ─────────────────────────────── Asymptotes ─────────────────────────────── */

function asymptoteInfo(poleList: Complex[], zeroList: Complex[], effNeg: boolean): AsymptoteInfo {
  const n = poleList.length;
  const m = zeroList.length;
  const sumP = poleList.reduce((s, p) => s + p.re, 0);
  const sumZ = zeroList.reduce((s, z) => s + z.re, 0);
  if (n === m) return { applicable: false, count: 0, centroid: NaN, anglesDeg: [], sumP, sumZ };
  const q = Math.abs(n - m);
  const centroid = (sumP - sumZ) / (n - m);
  const anglesDeg = Array.from({ length: q }, (_, k) => (effNeg ? (360 * k) / q : (180 * (2 * k + 1)) / q));
  return { applicable: true, count: q, centroid, anglesDeg, sumP, sumZ };
}

/* ───────────────────────── Breakaway / break-in ─────────────────────────── */

function breakawayInfo(N: Poly, D: Poly, poles: RootGroup[], zeros: RootGroup[], sign: LocusSign, L: number): BreakawayInfo {
  const Dp = polyDeriv(D);
  const Np = polyDeriv(N);
  const B = polyClean(polySub(polyMul(N, Dp), polyMul(D, Np)), 1e-12);
  const groups = polyDegree(B) >= 1 ? rootsWithMultiplicity(B) : [];
  const candidates: BreakCandidate[] = [];
  const other = sign > 0 ? 'complementary (K ≤ 0)' : 'positive (K ≥ 0)';
  for (const g of groups) {
    if (g.value.im < 0) continue; // its conjugate is listed with ±
    const s = g.value;
    const isReal = s.im === 0;
    const near = (list: RootGroup[]) => list.find((p) => p.mult >= 2 && dist(p.value, s) <= 1e-5 * (1 + abs(s)));
    const rp = near(poles);
    if (rp) {
      candidates.push({
        s: rp.value, K: complex(0), mult: g.mult, isReal, status: 'valid', kind: 'breakaway (repeated pole)',
        reason: `repeated pole of multiplicity ${rp.mult}: ${rp.mult} branches leave this point at K = 0`,
      });
      continue;
    }
    const rz = near(zeros);
    if (rz) {
      candidates.push({
        s: rz.value, K: null, mult: g.mult, isReal, status: 'valid', kind: 'break-in (repeated zero)',
        reason: `repeated zero of multiplicity ${rz.mult}: ${rz.mult} branches arrive here as |K| → ∞`,
      });
      continue;
    }
    const Kc = neg(div(polyEvalC(D, s), polyEvalC(N, s)));
    if (!isFiniteC(Kc)) {
      candidates.push({ s, K: null, mult: g.mult, isReal, status: 'rejected', kind: '', reason: 'N(s) = 0 here (K undefined)' });
      continue;
    }
    const realK = Math.abs(Kc.im) <= 1e-6 * (1 + Math.abs(Kc.re));
    if (!realK) {
      candidates.push({ s, K: Kc, mult: g.mult, isReal, status: 'rejected', kind: '', reason: 'K is complex, so this point does not satisfy the angle condition' });
      continue;
    }
    const K = complex(Kc.re);
    if (K.re * sign <= 0) {
      candidates.push({ s, K, mult: g.mult, isReal, status: 'rejected', kind: '', reason: `K ${sign > 0 ? '< 0' : '> 0'}: the point belongs to the ${other} locus` });
      continue;
    }
    let kind: string;
    let reason: string;
    if (g.mult >= 2) {
      kind = 'breakaway / break-in (multiple branches)';
      reason = `dK/ds has a ${g.mult}-fold root here: ${g.mult + 1} branches meet`;
    } else if (!isReal) {
      kind = 'complex meeting point';
      reason = 'K is real and has the correct sign: two branches meet off the real axis';
    } else {
      const f = (x: number) => (sign * -polyEval(D, x)) / polyEval(N, x);
      const h = 1e-4 * Math.max(L, Math.abs(s.re), 1e-6);
      const g2 = f(s.re + h) - 2 * f(s.re) + f(s.re - h);
      kind = g2 < 0 ? 'breakaway' : 'break-in';
      reason = g2 < 0 ? '|K| is a local maximum along the real axis: branches leave the axis' : '|K| is a local minimum along the real axis: branches enter the axis';
    }
    candidates.push({ s, K, mult: g.mult, isReal, status: 'valid', kind, reason });
  }
  return { Dp, Np, B, candidates, valid: candidates.filter((c) => c.status === 'valid') };
}

/* ────────────────────── Angles of departure & arrival ───────────────────── */

function angleCalcs(poles: RootGroup[], zeros: RootGroup[], effNeg: boolean): AngleCalc[] {
  const base = effNeg ? 0 : 180;
  const out: AngleCalc[] = [];
  const want = (g: RootGroup) => g.value.im > 0 || (g.value.im === 0 && g.mult >= 2);
  const contrib = (at: Complex, skip: RootGroup | null) => {
    const list: AngleContribution[] = [];
    for (const z of zeros) if (z !== skip) list.push({ from: z.value, kind: 'zero', mult: z.mult, angleDeg: angleOf({ re: at.re - z.value.re, im: at.im - z.value.im }) });
    for (const p of poles) if (p !== skip) list.push({ from: p.value, kind: 'pole', mult: p.mult, angleDeg: angleOf({ re: at.re - p.value.re, im: at.im - p.value.im }) });
    const sumZeros = list.filter((c) => c.kind === 'zero').reduce((s, c) => s + c.mult * c.angleDeg, 0);
    const sumPoles = list.filter((c) => c.kind === 'pole').reduce((s, c) => s + c.mult * c.angleDeg, 0);
    return { list, sumZeros, sumPoles };
  };
  for (const p of poles) {
    if (!want(p)) continue;
    const { list, sumZeros, sumPoles } = contrib(p.value, p);
    const q = p.mult;
    const anglesDeg = Array.from({ length: q }, (_, l) => normDeg((base + sumZeros - sumPoles + 360 * l) / q));
    out.push({ type: 'departure', at: p.value, mult: q, contributions: list, sumZeros, sumPoles, baseDeg: base, anglesDeg });
  }
  for (const z of zeros) {
    if (!want(z)) continue;
    const { list, sumZeros, sumPoles } = contrib(z.value, z);
    const q = z.mult;
    const anglesDeg = Array.from({ length: q }, (_, l) => normDeg((base + sumPoles - sumZeros + 360 * l) / q));
    out.push({ type: 'arrival', at: z.value, mult: q, contributions: list, sumZeros, sumPoles, baseDeg: base, anglesDeg });
  }
  return out;
}

/* ───────────────────────── Routh–Hurwitz (symbolic in K) ─────────────────── */

const R0: Rat = { num: [0], den: [1] };
const rIsZero = (r: Rat) => polyIsZero(r.num);

function rSimplify(r: Rat): Rat {
  let num = polyClean(r.num, 1e-11);
  let den = polyClean(r.den, 1e-11);
  if (polyIsZero(num)) return { num: [0], den: [1] };
  if (den.length > 1) {
    for (const root of findRoots(den)) {
      if (root.im < -1e-12 || num.length <= 1 || den.length <= 1) continue;
      const v = abs(polyEvalC(num, root));
      if (v > 1e-8 * Math.max(absBound(num, root), 1e-300)) continue;
      const complexRoot = Math.abs(root.im) > 1e-9 * (1 + abs(root));
      const fac = complexRoot ? [1, -2 * root.re, root.re ** 2 + root.im ** 2] : [1, -root.re];
      if (num.length < fac.length || den.length < fac.length) continue;
      num = polyClean(polyDiv(num, fac).q, 1e-11);
      den = polyClean(polyDiv(den, fac).q, 1e-11);
    }
  }
  const l = den[0];
  return { num: polyClean(num.map((c) => c / l), 1e-11), den: den.map((c) => c / l) };
}
const rMul = (a: Rat, b: Rat): Rat => rSimplify({ num: polyMul(a.num, b.num), den: polyMul(a.den, b.den) });
const rDiv = (a: Rat, b: Rat): Rat => rSimplify({ num: polyMul(a.num, b.den), den: polyMul(a.den, b.num) });
function cleanSub(x: Poly, y: Poly): Poly {
  const s = Math.max(polyMaxAbs(x), polyMaxAbs(y));
  const d = polySub(x, y);
  return polyTrim(d.map((c) => (Math.abs(c) <= 1e-10 * s ? 0 : c)));
}
function rSub(a: Rat, b: Rat): Rat {
  if (a.den.length === b.den.length && a.den.every((c, i) => Math.abs(c - b.den[i]) <= 1e-12 * (1 + Math.abs(c))))
    return rSimplify({ num: cleanSub(a.num, b.num), den: a.den });
  return rSimplify({ num: cleanSub(polyMul(a.num, b.den), polyMul(b.num, a.den)), den: polyMul(a.den, b.den) });
}

function routhTable(D: Poly, N: Poly, sign: LocusSign): RouthTable | null {
  const d = Math.max(D.length, N.length) - 1;
  if (d < 1 || d > 6) return null;
  const pad = (p: Poly) => [...new Array(d + 1 - p.length).fill(0), ...p];
  const Dp = pad(D);
  const Np = pad(N);
  const coef = (i: number): Rat => ({ num: polyTrim([Np[i], Dp[i]]), den: [1] });
  const row0: Rat[] = [];
  const row1: Rat[] = [];
  for (let i = 0; i <= d; i += 2) row0.push(coef(i));
  for (let i = 1; i <= d; i += 2) row1.push(coef(i));
  const rows: RouthRow[] = [
    { power: d, entries: row0 },
    { power: d - 1, entries: row1.length ? row1 : [R0] },
  ];
  let complete = true;
  let note: string | undefined;
  for (let pw = d - 2; pw >= 0; pw--) {
    const A = rows[rows.length - 2];
    const B = rows[rows.length - 1];
    if (rIsZero(B.entries[0])) {
      if (B.entries.every(rIsZero)) {
        const pA = A.power;
        const aux = A.entries.map((e, j) => ({ e, p: pA - 2 * j })).filter((o) => o.p > 0);
        B.entries = aux.map((o) => ({ num: o.e.num.map((c) => c * o.p), den: o.e.den }));
        B.note = `row of zeros: replaced by dA/ds, where A(s) is the auxiliary polynomial from the s^${pA} row`;
        if (!B.entries.length || rIsZero(B.entries[0])) {
          complete = false;
          break;
        }
      } else {
        complete = false;
        note = 'A first-column entry is identically zero (the ε-method would be needed); the jω-substitution results below are exact.';
        break;
      }
    }
    const count = Math.floor(pw / 2) + 1;
    const entries: Rat[] = [];
    for (let j = 0; j < count; j++) {
      const a1 = A.entries[j + 1] ?? R0;
      const b1 = B.entries[j + 1] ?? R0;
      entries.push(rDiv(rSub(rMul(B.entries[0], a1), rMul(A.entries[0], b1)), B.entries[0]));
    }
    rows.push({ power: pw, entries });
  }
  const crit: number[] = [];
  for (const r of rows) {
    const e = r.entries[0];
    if (!e || polyDegree(e.num) < 1) continue;
    for (const z of findRoots(e.num)) {
      if (Math.abs(z.im) > 1e-7 * (1 + abs(z)) || z.re * sign <= 0) continue;
      if (!crit.some((k) => Math.abs(k - z.re) <= 1e-7 * (1 + Math.abs(k)))) crit.push(z.re);
    }
  }
  crit.sort((a, b) => Math.abs(a) - Math.abs(b));
  return { rows, complete, note, criticalK: crit };
}

/* ───────────────────────────── jω crossings ─────────────────────────────── */

/** Split p(jω) into real and imaginary polynomials in ω (descending). */
export function jwParts(p: Poly): { R: Poly; I: Poly } {
  const n = p.length - 1;
  const R = p.map((c, i) => {
    const k = (n - i) % 4;
    return k === 0 ? c : k === 2 ? -c : 0;
  });
  const I = p.map((c, i) => {
    const k = (n - i) % 4;
    return k === 1 ? c : k === 3 ? -c : 0;
  });
  return { R: polyTrim(R), I: polyTrim(I) };
}

export function isStableAt(D: Poly, N: Poly, K: number, L: number): boolean {
  const r = findRoots(charPoly(D, N, K));
  return r.length > 0 && r.every((z) => z.re < -1e-9 * Math.max(L, 1e-6));
}

function jwInfo(N: Poly, D: Poly, sign: LocusSign, L: number, Kref: number): JwInfo {
  const d = jwParts(D);
  const nn = jwParts(N);
  const E = polyClean(polySub(polyMul(d.R, nn.I), polyMul(d.I, nn.R)), 1e-11);
  const crossings: Crossing[] = [];
  let note: string | undefined;
  if (polyIsZero(E)) {
    note = 'D(jω)/N(jω) is real for every ω, so part of the locus lies on the jω axis itself.';
  } else if (polyDegree(E) >= 1) {
    const omegas: number[] = [];
    for (const r of findRoots(E)) {
      if (Math.abs(r.im) > 1e-6 * (1 + abs(r)) || r.re <= 1e-9 * L) continue;
      if (!omegas.some((w) => Math.abs(w - r.re) <= 1e-7 * (1 + w))) omegas.push(r.re);
    }
    for (const w of omegas) {
      const s = complex(0, w);
      const Dv = polyEvalC(D, s);
      const Nv = polyEvalC(N, s);
      const n2 = Nv.re ** 2 + Nv.im ** 2;
      if (!(n2 > 1e-24 * (1 + Dv.re ** 2 + Dv.im ** 2))) continue;
      const K = -(Dv.re * Nv.re + Dv.im * Nv.im) / n2;
      const res = abs(add(Dv, scale(Nv, K)));
      if (res > 1e-6 * (abs(Dv) + Math.abs(K) * abs(Nv))) continue;
      if (K * sign <= 1e-12 * (1 + Math.abs(K))) continue;
      crossings.push({ omega: w, K });
    }
  }
  const N0 = N[N.length - 1];
  const D0 = D[D.length - 1];
  if (Math.abs(N0) > 1e-14 * polyMaxAbs(N)) {
    const K0 = -D0 / N0;
    if (K0 * sign > 1e-12 * (1 + Math.abs(K0))) crossings.push({ omega: 0, K: K0 });
  }
  crossings.sort((a, b) => Math.abs(a.K) - Math.abs(b.K) || a.omega - b.omega);

  const bps = [0];
  for (const c of crossings) {
    const k = Math.abs(c.K);
    if (!bps.some((b) => Math.abs(b - k) <= 1e-9 * (1 + k))) bps.push(k);
  }
  bps.sort((a, b) => a - b);
  const ranges: { lo: number; hi: number }[] = [];
  for (let i = 0; i < bps.length; i++) {
    const lo = bps[i];
    const hi = i + 1 < bps.length ? bps[i + 1] : Infinity;
    const t = hi === Infinity ? (lo === 0 ? Kref : lo * 2) : lo === 0 ? hi / 2 : Math.sqrt(lo * hi);
    if (isStableAt(D, N, sign * t, L)) {
      const last = ranges[ranges.length - 1];
      if (last && last.hi === lo) last.hi = hi;
      else ranges.push({ lo, hi });
    }
  }
  return { DR: d.R, DI: d.I, NR: nn.R, NI: nn.I, E, crossings, routh: routhTable(D, N, sign), stableRanges: ranges, note };
}

/* ─────────────────────────────── Main entry ─────────────────────────────── */

export function analyze(input: AnalysisInput): Analysis {
  let num = polyTrim(input.num);
  let den = polyTrim(input.den);
  if (polyIsZero(num)) throw new Error('The numerator is zero.');
  if (polyIsZero(den)) throw new Error('The denominator is zero.');
  let closed: Analysis['closed'];
  if (input.mode === 'closed') {
    const GD = polyClean(polySub(den, num), 1e-13);
    if (polyIsZero(GD)) throw new Error('T(s) = 1 cannot come from a unity-feedback loop (1 − T(s) = 0).');
    closed = { TN: num, TD: den, GN: num, GD };
    den = GD;
  }
  const lead = den[0];
  const N0 = num.map((c) => c / lead);
  const D0 = den.map((c) => c / lead);
  const deg = Math.max(N0.length, D0.length) - 1;
  if (deg > 12) throw new Error(`Degree ${deg} is too high — up to 12 is supported.`);
  if (deg === 0) throw new Error('G(s)H(s) is a constant: it must depend on s.');

  let poles = rootsWithMultiplicity(D0);
  let zeros = rootsWithMultiplicity(N0);
  const cancelled: RootGroup[] = [];
  for (const z of zeros)
    for (const p of poles) {
      if (p.mult > 0 && z.mult > 0 && dist(p.value, z.value) <= 1e-6 * (1 + abs(z.value))) {
        const c = Math.min(p.mult, z.mult);
        cancelled.push({ value: z.value, mult: c });
        p.mult -= c;
        z.mult -= c;
      }
    }
  let N = N0;
  let D = D0;
  if (cancelled.length) {
    const common = polyFromRoots(expandGroups(cancelled));
    N = polyClean(polyDiv(N0, common).q, 1e-12);
    D = polyClean(polyDiv(D0, common).q, 1e-12);
    poles = poles.filter((g) => g.mult > 0);
    zeros = zeros.filter((g) => g.mult > 0);
    if (D.length === 1 && N.length === 1) throw new Error('Every pole cancels a zero: G(s)H(s) reduces to a constant.');
  }
  const k0 = N[0] / D[0];
  N = N.map((c) => c / D[0]);
  D = D.map((c) => c / D[0]);
  const n = D.length - 1;
  const m = N.length - 1;
  const poleList = expandGroups(poles);
  const zeroList = expandGroups(zeros);
  const sign = input.sign;
  const effNeg = sign < 0 !== k0 < 0;

  const warnings: string[] = [];
  const fmtC = (z: Complex) => (z.im === 0 ? `${+z.re.toPrecision(4)}` : `${+z.re.toPrecision(4)} ${z.im < 0 ? '−' : '+'} j${+Math.abs(z.im).toPrecision(4)}`);
  if (cancelled.length)
    warnings.push(
      `Pole–zero cancellation at s = ${cancelled.filter((c) => c.value.im >= 0).map((c) => fmtC(c.value)).join(', ')}. The common factor was removed before the analysis; that closed-loop pole stays fixed for every K (a hidden mode that the locus does not show).`,
    );
  if (m > n) warnings.push(`Improper transfer function (m = ${m} > n = ${n}): ${m - n} branch${m - n > 1 ? 'es start' : ' starts'} at infinity when K → 0.`);
  if (k0 < 0) warnings.push(`The gain constant k₀ = ${+k0.toPrecision(4)} is negative, so the ${sign > 0 ? '0°' : '180°'} rules apply to this ${sign > 0 ? 'K ≥ 0' : 'K ≤ 0'} locus.`);

  const L0 = Math.max(...[...poleList, ...zeroList].map(abs), 0) || 1;
  const realAxis = realAxisInfo(poles, zeros, effNeg);
  const asymptotes = asymptoteInfo(poleList, zeroList, effNeg);
  const breakaway = breakawayInfo(N, D, poles, zeros, sign, L0);
  const angles = angleCalcs(poles, zeros, effNeg);

  const s0 = complex(-0.5 * L0, 0.8 * L0);
  let Kref = abs(polyEvalC(D, s0)) / abs(polyEvalC(N, s0));
  if (!Number.isFinite(Kref) || Kref <= 0) Kref = 1;
  const jw = jwInfo(N, D, sign, L0, Kref);

  const specialK: number[] = [];
  for (const c of breakaway.valid) if (c.K && isFiniteC(c.K) && Math.abs(c.K.re) > 0) specialK.push(c.K.re);
  for (const c of jw.crossings) specialK.push(c.K);

  const feats: number[] = [L0];
  if (asymptotes.applicable) feats.push(Math.abs(asymptotes.centroid));
  for (const c of breakaway.valid) feats.push(abs(c.s));
  for (const c of jw.crossings) feats.push(c.omega);
  const L = Math.max(...feats.filter(Number.isFinite)) || 1;

  let Kmax = Math.max(1e6, 1e4 * Kref, ...specialK.map((k) => 100 * Math.abs(k)));
  if (n > m) Kmax = Math.max(Kmax, Math.pow(40 * L, n - m) / Math.abs(k0));
  Kmax = Math.min(Kmax, 1e14);
  const Kmin = Math.max(1e-7 * Math.min(Kref, ...specialK.map(Math.abs).filter((k) => k > 0)), 1e-14);
  const sweep = sweepLocus(N, D, { sign, Kmin, Kmax, featureScale: L, specialK });

  return {
    input, closed, N, D, k0, poles, zeros, poleList, zeroList, cancelled,
    n, m, branches: Math.max(n, m), sign, effNeg, warnings,
    realAxis, asymptotes, breakaway, angles, jw, specialK, scale: L, Kref, Kmax, sweep,
  };
}

/** Closed-loop poles at a given K (cold start; degree ≤ 12 so this is instant). */
export function rootsAt(a: Analysis, K: number): Complex[] {
  return findRoots(charPoly(a.D, a.N, K)).sort((x, y) => y.re - x.re || y.im - x.im);
}

export type Stability = 'Stable' | 'Marginally stable' | 'Unstable';
export function stabilityOf(roots: Complex[], L: number): Stability {
  const tol = 1e-7 * Math.max(L, 1e-6);
  if (roots.some((r) => r.re > tol)) return 'Unstable';
  if (roots.some((r) => Math.abs(r.re) <= tol)) return 'Marginally stable';
  return 'Stable';
}

/** Second-order metrics for a closed-loop pole s (assumed dominant). */
export function poleMetrics(s: Complex) {
  const wn = abs(s);
  const zeta = wn > 0 ? -s.re / wn : NaN;
  const os = zeta >= 1 ? 0 : zeta > 0 ? 100 * Math.exp((-zeta * Math.PI) / Math.sqrt(1 - zeta * zeta)) : NaN;
  const ts = s.re < 0 ? 4 / Math.abs(s.re) : NaN;
  return { wn, zeta, os, ts };
}

/** A sensible starting gain for the slider. */
export function defaultK(a: Analysis): number {
  if (a.input.mode === 'closed') return 1;
  const cross = a.jw.crossings.filter((c) => c.omega > 0);
  if (cross.length) return a.sign * Math.abs(cross[0].K) * 0.5;
  const ba = a.breakaway.valid.filter((c) => c.K && c.K.re !== 0);
  if (ba.length) return a.sign * Math.abs(ba[0].K!.re) * 2;
  return a.sign * a.Kref;
}
