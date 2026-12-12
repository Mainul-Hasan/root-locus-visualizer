/**
 * format.ts — number, complex and polynomial formatting for KaTeX and plain text.
 * Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan
 */
import { Complex, Poly, RootGroup, abs, polyTrim } from './mathEngine';

/** Plain-text number with `sig` significant digits; tiny values print as 0. */
export function fmt(x: number, sig = 4): string {
  if (Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const ax = Math.abs(x);
  if (ax < 1e-10) return '0';
  if (ax >= 1e6 || ax < 1e-4) {
    const [m, e] = x.toExponential(sig - 1).split('e');
    return `${String(Number(m))}e${Number(e)}`;
  }
  if (ax >= Math.pow(10, sig)) return String(Math.round(x));
  return String(Number(x.toPrecision(sig)));
}

/** KaTeX number. */
export function tnum(x: number, sig = 4): string {
  if (Number.isNaN(x)) return '\\text{—}';
  if (!Number.isFinite(x)) return x > 0 ? '\\infty' : '-\\infty';
  const s = fmt(x, sig);
  if (s.includes('e')) {
    const [m, e] = s.split('e');
    return m === '1' ? `10^{${e}}` : m === '-1' ? `-10^{${e}}` : `${m} \\times 10^{${e}}`;
  }
  return s;
}

const snap = (x: number, ref: number) => (Math.abs(x) <= 1e-9 * (1 + ref) ? 0 : x);

/** Complex number in KaTeX: "-1 + j2", "j1.414", "-0.5". With pm: "-1 \pm j2". */
export function ctex(z: Complex, sig = 4, pm = false): string {
  const r = abs(z);
  const re = snap(z.re, r);
  const im = snap(z.im, r);
  if (im === 0) return tnum(re, sig);
  const j = `j${tnum(Math.abs(im), sig)}`;
  if (re === 0) return pm ? `\\pm ${j}` : im < 0 ? `-${j}` : j;
  return `${tnum(re, sig)} ${pm ? '\\pm' : im < 0 ? '-' : '+'} ${j}`;
}

/** Complex number in plain text. */
export function ctext(z: Complex, sig = 4, pm = false): string {
  const r = abs(z);
  const re = snap(z.re, r);
  const im = snap(z.im, r);
  if (im === 0) return fmt(re, sig);
  const j = `j${fmt(Math.abs(im), sig)}`;
  if (re === 0) return pm ? `±${j}` : im < 0 ? `-${j}` : j;
  return `${fmt(re, sig)} ${pm ? '±' : im < 0 ? '-' : '+'} ${j}`;
}

/** Polynomial in KaTeX with variable v (s, K, \omega …). */
export function ptex(p: Poly, v = 's', sig = 4): string {
  const t = polyTrim(p);
  const n = t.length - 1;
  const m = t.reduce((a, c) => Math.max(a, Math.abs(c)), 0);
  const terms: string[] = [];
  t.forEach((c, i) => {
    if (c === 0 || Math.abs(c) <= 1e-12 * m) return;
    const pw = n - i;
    const a = Math.abs(c);
    let coef = Math.abs(a - 1) < 1e-12 && pw > 0 ? '' : tnum(a, sig);
    if (coef.includes('\\times') && pw > 0) coef = `(${coef})`;
    const vv = pw === 0 ? '' : pw === 1 ? v : `${v}^{${pw}}`;
    const body = `${coef}${vv}`;
    terms.push(terms.length === 0 ? (c < 0 ? `-${body}` : body) : `${c < 0 ? '-' : '+'} ${body}`);
  });
  return terms.length ? terms.join(' ') : '0';
}

/** Plain-text polynomial ("s^3 + 2s^2 - 5"). */
export function ptext(p: Poly, v = 's', sig = 4): string {
  return ptex(p, v, sig)
    .replace(/\^\{(\d+)\}/g, '^$1')
    .replace(/\\times 10\^\{(-?\d+)\}/g, 'e$1')
    .replace(/\\omega/g, 'ω');
}

/** Factor list in KaTeX for groups of roots (conjugate pairs become quadratics). */
export function factorsTex(groups: RootGroup[], sig = 4): string {
  const out: string[] = [];
  for (const g of groups) {
    if (g.value.im < 0) continue;
    let f: string;
    if (g.value.im === 0) {
      const r = g.value.re;
      if (Math.abs(r) < 1e-12) {
        out.push(g.mult > 1 ? `s^{${g.mult}}` : 's');
        continue;
      }
      f = `(s ${r < 0 ? '+' : '-'} ${tnum(Math.abs(r), sig)})`;
    } else {
      f = `(${ptex([1, -2 * g.value.re, g.value.re ** 2 + g.value.im ** 2], 's', sig)})`;
    }
    out.push(g.mult > 1 ? `${f}^{${g.mult}}` : f);
  }
  return out.join('');
}

/** k0·Π(s−z)/Π(s−p) in KaTeX. */
export function tfFactoredTex(k0: number, zeros: RootGroup[], poles: RootGroup[]): string {
  const fz = factorsTex(zeros);
  const fp = factorsTex(poles);
  const g = Math.abs(k0 - 1) < 1e-12 ? '' : Math.abs(k0 + 1) < 1e-12 ? '-' : tnum(k0);
  const num = fz ? `${g}${fz}` : tnum(k0);
  return fp ? `\\dfrac{${num}}{${fp}}` : num;
}

export const tfTex = (N: Poly, D: Poly, v = 's'): string =>
  polyTrim(D).length === 1 && polyTrim(D)[0] === 1 ? ptex(N, v) : `\\dfrac{${ptex(N, v)}}{${ptex(D, v)}}`;

/** Polynomial whose coefficients are linear in K: A(v) + K·B(v), grouped by power. */
export function linKTex(A: Poly, B: Poly, v = 's', sig = 4): string {
  const n = Math.max(A.length, B.length);
  const a = [...new Array(n - A.length).fill(0), ...A];
  const b = [...new Array(n - B.length).fill(0), ...B];
  const terms: string[] = [];
  for (let i = 0; i < n; i++) {
    const pw = n - 1 - i;
    const vv = pw === 0 ? '' : pw === 1 ? v : `${v}^{${pw}}`;
    const ai = Math.abs(a[i]) < 1e-12 ? 0 : a[i];
    const bi = Math.abs(b[i]) < 1e-12 ? 0 : b[i];
    if (ai === 0 && bi === 0) continue;
    if (bi === 0) {
      const c = Math.abs(ai);
      const coef = Math.abs(c - 1) < 1e-12 && pw > 0 ? '' : tnum(c, sig);
      terms.push(`${ai < 0 ? '-' : '+'} ${coef}${vv}`);
    } else if (ai === 0) {
      const c = Math.abs(bi);
      const coef = Math.abs(c - 1) < 1e-12 ? '' : tnum(c, sig);
      terms.push(`${bi < 0 ? '-' : '+'} ${coef}K${vv ? '\\,' + vv : ''}`);
    } else {
      const c = Math.abs(bi);
      const coef = Math.abs(c - 1) < 1e-12 ? '' : tnum(c, sig);
      terms.push(`+ (${tnum(ai, sig)} ${bi < 0 ? '-' : '+'} ${coef}K)${vv}`);
    }
  }
  if (!terms.length) return '0';
  const s = terms.join(' ');
  return s.startsWith('+ ') ? s.slice(2) : s.startsWith('- ') ? '-' + s.slice(2) : s;
}

/** Normalise an angle to (−180°, 180°]. */
export function normDeg(x: number): number {
  let y = ((((x + 180) % 360) + 360) % 360) - 180;
  if (y <= -180 + 1e-9) y = 180;
  if (Math.abs(y) < 1e-9) y = 0;
  return y;
}

export const deg = (x: number, sig = 4) => `${tnum(x, sig)}^\\circ`;
