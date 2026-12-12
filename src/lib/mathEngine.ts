/**
 * mathEngine.ts — complex arithmetic, real polynomials, the Aberth–Ehrlich root finder,
 * the Hungarian assignment algorithm and the adaptive root-locus K sweep.
 *
 * Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan
 * https://www.linkedin.com/in/mohammad-mainul-hasan/
 *
 * Polynomials are arrays of real coefficients in DESCENDING powers:
 *   [1, 2, 5]  ->  s^2 + 2s + 5
 */

const EPS = 2.220446049250313e-16;

/* ───────────────────────────── Complex numbers ───────────────────────────── */

export interface Complex {
  re: number;
  im: number;
}

export const complex = (re: number, im = 0): Complex => ({ re, im });
export const ZERO: Complex = { re: 0, im: 0 };
export const ONE: Complex = { re: 1, im: 0 };

export const add = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
export const sub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
export const mul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
export const scale = (a: Complex, k: number): Complex => ({ re: a.re * k, im: a.im * k });
export const conj = (a: Complex): Complex => ({ re: a.re, im: -a.im });
export const neg = (a: Complex): Complex => ({ re: -a.re, im: -a.im });
export const abs = (a: Complex): number => Math.hypot(a.re, a.im);
export const arg = (a: Complex): number => Math.atan2(a.im, a.re);
export const argDeg = (a: Complex): number => (Math.atan2(a.im, a.re) * 180) / Math.PI;
export const isFiniteC = (a: Complex): boolean => Number.isFinite(a.re) && Number.isFinite(a.im);
export const dist = (a: Complex, b: Complex): number => Math.hypot(a.re - b.re, a.im - b.im);

/** Complex division using Smith's algorithm (avoids overflow/underflow). */
export function div(a: Complex, b: Complex): Complex {
  if (b.re === 0 && b.im === 0) return { re: NaN, im: NaN };
  if (Math.abs(b.re) >= Math.abs(b.im)) {
    const r = b.im / b.re;
    const d = b.re + b.im * r;
    return { re: (a.re + a.im * r) / d, im: (a.im - a.re * r) / d };
  }
  const r = b.re / b.im;
  const d = b.re * r + b.im;
  return { re: (a.re * r + a.im) / d, im: (a.im * r - a.re) / d };
}

/** z^n. Integer n uses repeated squaring (exact for small n); other n uses the principal branch. */
export function pow(a: Complex, n: number): Complex {
  if (!Number.isInteger(n)) {
    const r = Math.pow(abs(a), n);
    const t = arg(a) * n;
    return { re: r * Math.cos(t), im: r * Math.sin(t) };
  }
  if (n < 0) return div(ONE, pow(a, -n));
  let result = ONE;
  let base = a;
  let e = n;
  while (e > 0) {
    if (e & 1) result = mul(result, base);
    base = mul(base, base);
    e >>= 1;
  }
  return result;
}

/** Principal square root. */
export function sqrt(a: Complex): Complex {
  const r = abs(a);
  if (r === 0) return ZERO;
  const re = Math.sqrt((r + a.re) / 2);
  const im = Math.sqrt((r - a.re) / 2);
  return { re, im: a.im < 0 ? -im : im };
}

/** Namespace-style export matching the course notation. */
export const cx = { complex, add, sub, mul, div, scale, conj, neg, abs, arg, argDeg, pow, sqrt, dist, isFinite: isFiniteC };

/* ───────────────────────────── Real polynomials ──────────────────────────── */

export type Poly = number[];

export function polyMaxAbs(p: Poly): number {
  let m = 0;
  for (const c of p) m = Math.max(m, Math.abs(c));
  return m;
}

/** Remove leading coefficients with |c| <= relTol·max|c| (exact zeros when relTol = 0). */
export function polyTrim(p: Poly, relTol = 0): Poly {
  const m = polyMaxAbs(p);
  if (m === 0 || p.length === 0) return [0];
  const thr = m * relTol;
  let i = 0;
  while (i < p.length - 1 && Math.abs(p[i]) <= thr) i++;
  return p.slice(i);
}

/** Zero out coefficients below relTol·max (cleans round-off) and trim. */
export function polyClean(p: Poly, relTol = 1e-12): Poly {
  const m = polyMaxAbs(p);
  if (m === 0) return [0];
  return polyTrim(p.map((c) => (Math.abs(c) <= m * relTol ? 0 : c)));
}

export function polyIsZero(p: Poly): boolean {
  return p.every((c) => c === 0);
}

/** Degree of the polynomial (−1 for the zero polynomial). */
export function polyDegree(p: Poly): number {
  const t = polyTrim(p);
  return t.length === 1 && t[0] === 0 ? -1 : t.length - 1;
}

export function polyAdd(a: Poly, b: Poly): Poly {
  const n = Math.max(a.length, b.length);
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < a.length; i++) out[n - a.length + i] += a[i];
  for (let i = 0; i < b.length; i++) out[n - b.length + i] += b[i];
  return polyTrim(out);
}

export const polyScale = (a: Poly, k: number): Poly => polyTrim(a.map((c) => c * k));
export const polySub = (a: Poly, b: Poly): Poly => polyAdd(a, polyScale(b, -1));

export function polyMul(a: Poly, b: Poly): Poly {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 0) continue;
    for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
  }
  return polyTrim(out);
}

export function polyPow(a: Poly, n: number): Poly {
  let r: Poly = [1];
  for (let i = 0; i < n; i++) r = polyMul(r, a);
  return r;
}

export function polyDeriv(p: Poly): Poly {
  const n = p.length - 1;
  if (n <= 0) return [0];
  const out: Poly = [];
  for (let i = 0; i < n; i++) out.push(p[i] * (n - i));
  return polyTrim(out);
}

export function polyEval(p: Poly, x: number): number {
  let r = 0;
  for (const c of p) r = r * x + c;
  return r;
}

export function polyEvalC(p: Poly, z: Complex): Complex {
  let re = 0;
  let im = 0;
  for (const c of p) {
    const nr = re * z.re - im * z.im + c;
    im = re * z.im + im * z.re;
    re = nr;
  }
  return { re, im };
}

/** Value and first derivative at z in a single Horner pass. */
export function polyEvalWithDerivC(p: Poly, z: Complex): { p: Complex; dp: Complex } {
  let br = p[0];
  let bi = 0;
  let dr = 0;
  let di = 0;
  for (let k = 1; k < p.length; k++) {
    const ndr = dr * z.re - di * z.im + br;
    di = dr * z.im + di * z.re + bi;
    dr = ndr;
    const nbr = br * z.re - bi * z.im + p[k];
    bi = br * z.im + bi * z.re;
    br = nbr;
  }
  return { p: { re: br, im: bi }, dp: { re: dr, im: di } };
}

/** Synthetic division by (s − r); the remainder is discarded (deflation). */
export function polyDeflate(p: Poly, r: number): Poly {
  const out: Poly = [];
  let acc = 0;
  for (let i = 0; i < p.length - 1; i++) {
    acc = acc * r + p[i];
    out.push(acc);
  }
  return out.length ? out : [0];
}

/** Long division a = q·b + r. */
export function polyDiv(a: Poly, b: Poly): { q: Poly; r: Poly } {
  const bt = polyTrim(b);
  if (polyIsZero(bt)) throw new Error('Division by the zero polynomial');
  const rem = polyTrim(a).slice();
  const nb = bt.length - 1;
  if (rem.length - 1 < nb) return { q: [0], r: rem };
  const q = new Array<number>(rem.length - nb).fill(0);
  for (let i = 0; i < q.length; i++) {
    const f = rem[i] / bt[0];
    q[i] = f;
    for (let j = 0; j <= nb; j++) rem[i + j] -= f * bt[j];
  }
  return { q: polyTrim(q), r: polyTrim(rem.slice(q.length)) };
}

/** Real polynomial lead·Π(s − r_i). Complex roots must appear in conjugate pairs. */
export function polyFromRoots(roots: Complex[], lead = 1): Poly {
  let re: number[] = [1];
  let im: number[] = [0];
  for (const r of roots) {
    const nre = new Array<number>(re.length + 1).fill(0);
    const nim = new Array<number>(re.length + 1).fill(0);
    for (let i = 0; i < re.length; i++) {
      nre[i] += re[i];
      nim[i] += im[i];
      // −r · c
      nre[i + 1] -= r.re * re[i] - r.im * im[i];
      nim[i + 1] -= r.re * im[i] + r.im * re[i];
    }
    re = nre;
    im = nim;
  }
  return re.map((c) => c * lead);
}

export function polyEquals(a: Poly, b: Poly, relTol = 1e-12): boolean {
  const at = polyTrim(a);
  const bt = polyTrim(b);
  if (at.length !== bt.length) return false;
  const m = Math.max(polyMaxAbs(at), polyMaxAbs(bt), 1e-300);
  return at.every((c, i) => Math.abs(c - bt[i]) <= relTol * m);
}

/* ────────────────────────── Aberth–Ehrlich root finder ───────────────────── */

function quadRoots(a: number, b: number, c: number): Complex[] {
  const disc = b * b - 4 * a * c;
  if (disc >= 0) {
    const sq = Math.sqrt(disc);
    const q = -0.5 * (b + (b >= 0 ? sq : -sq));
    if (q === 0) return [ZERO, ZERO];
    return [complex(q / a), complex(c / q)];
  }
  const re = -b / (2 * a);
  const im = Math.sqrt(-disc) / (2 * Math.abs(a));
  return [complex(re, im), complex(re, -im)];
}

function aberth(p: Poly, initial?: Complex[]): { z: Complex[]; converged: boolean } {
  const n = p.length - 1;
  const a = p.map((c) => c / p[0]); // monic
  const absA = a.map(Math.abs);
  let z: Complex[];

  if (initial && initial.length === n && initial.every(isFiniteC)) {
    // Real guesses for a real polynomial would keep every iterate on the real axis,
    // so nudge them off it (alternating sides) to let roots become complex.
    z = initial.map((c, i) =>
      Math.abs(c.im) <= 1e-6 * (1 + abs(c)) ? { re: c.re, im: (i % 2 ? -1 : 1) * 1e-4 * (1 + abs(c)) } : { re: c.re, im: c.im },
    );
    // Separate coincident guesses (e.g. warm start from a repeated pole).
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) {
        if (dist(z[i], z[j]) <= 1e-9 * (1 + abs(z[i]))) {
          const d = 1e-6 * (1 + abs(z[i]));
          z[i] = { re: z[i].re + d * Math.cos(1.3 + 2.1 * i), im: z[i].im + d * Math.sin(1.3 + 2.1 * i) };
        }
      }
    }
  } else {
    // Deterministic guesses on a circle around the root centroid.
    const center = -a[1] / n;
    let R = 0;
    for (let k = 1; k <= n; k++) R = Math.max(R, Math.pow(absA[k], 1 / k));
    R = Math.max(R, 1e-3);
    z = [];
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n + 0.4;
      z.push({ re: center + R * Math.cos(t), im: R * Math.sin(t) });
    }
  }

  const done = new Array<boolean>(n).fill(false);
  const tolFactor = 4 * n * EPS;
  let converged = false;
  for (let iter = 0; iter < 600; iter++) {
    let active = 0;
    for (let i = 0; i < n; i++) {
      if (done[i]) continue;
      const zi = z[i];
      const r = abs(zi);
      // Horner: value, derivative and a rounding-error bound Σ|a_k||z|^k.
      let pr = 1;
      let pi = 0;
      let dr = 0;
      let di = 0;
      let bound = 1;
      for (let k = 1; k <= n; k++) {
        const ndr = dr * zi.re - di * zi.im + pr;
        di = dr * zi.im + di * zi.re + pi;
        dr = ndr;
        const npr = pr * zi.re - pi * zi.im + a[k];
        pi = pr * zi.im + pi * zi.re;
        pr = npr;
        bound = bound * r + absA[k];
      }
      if (Math.hypot(pr, pi) <= tolFactor * bound) {
        done[i] = true;
        continue;
      }
      active++;
      let sr = 0;
      let si = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = zi.re - z[j].re;
        const dy = zi.im - z[j].im;
        const d2 = dx * dx + dy * dy;
        if (d2 === 0) continue;
        sr += dx / d2;
        si -= dy / d2;
      }
      // Aberth correction  w = p / (p' − p·Σ 1/(z_i − z_j))
      const denom = { re: dr - (pr * sr - pi * si), im: di - (pr * si + pi * sr) };
      let w = div({ re: pr, im: pi }, denom);
      if (!isFiniteC(w)) w = { re: 1e-7 * (1 + r), im: 1e-7 * (1 + r) };
      z[i] = { re: zi.re - w.re, im: zi.im - w.im };
      if (abs(w) <= 2 * EPS * abs(z[i])) done[i] = true;
    }
    if (active === 0) {
      converged = true;
      break;
    }
  }
  return { z, converged };
}

/**
 * All roots of a real polynomial (Aberth–Ehrlich, deterministic initial guesses).
 * Leading coefficients that are negligible relative to the rest are treated as zero,
 * so the number of returned roots can be smaller than p.length − 1 ("roots at infinity").
 * `initial` (optional) warm-starts the iteration, e.g. from the previous K step.
 */
export function findRoots(pIn: Poly, initial?: Complex[]): Complex[] {
  let p = polyTrim(pIn, 1e-14);
  if (p.length <= 1) return [];
  const m = polyMaxAbs(p);
  let zeroRoots = 0;
  while (p.length > 1 && Math.abs(p[p.length - 1]) <= m * 1e-15) {
    p = p.slice(0, -1);
    zeroRoots++;
  }
  const n = p.length - 1;
  let roots: Complex[];
  if (n === 0) roots = [];
  else if (n === 1) roots = [complex(-p[1] / p[0])];
  else if (n === 2) roots = quadRoots(p[0], p[1], p[2]);
  else {
    let init = initial;
    if (init && zeroRoots > 0 && init.length === n + zeroRoots) {
      init = init
        .map((z, i) => ({ z, i }))
        .sort((x, y) => abs(y.z) - abs(x.z))
        .slice(0, n)
        .map((o) => o.z);
    }
    let res = aberth(p, init);
    if (!res.converged && init) res = aberth(p); // warm start failed: deterministic cold start
    if (!res.converged) {
      // last resort: slightly rotated cold start
      const alt = aberth(p, res.z.map((z, i) => ({ re: z.re * 1.01 + 1e-3 * Math.cos(i), im: z.im + 1e-3 * Math.sin(i + 1) })));
      if (alt.converged) res = alt;
    }
    roots = res.z;
  }
  for (let i = 0; i < zeroRoots; i++) roots.push(complex(0));
  return conjugateSymmetrize(roots);
}

/** Enforce exact conjugate symmetry of the roots of a real polynomial. */
export function conjugateSymmetrize(roots: Complex[], realTol = 1e-10): Complex[] {
  const out = roots.map((r) => ({ re: r.re, im: r.im }));
  const used = new Array<boolean>(out.length).fill(false);
  for (let i = 0; i < out.length; i++) {
    if (used[i]) continue;
    const r = out[i];
    if (!isFiniteC(r)) {
      used[i] = true;
      continue;
    }
    if (Math.abs(r.im) <= realTol * (1 + abs(r))) {
      out[i] = { re: r.re, im: 0 };
      used[i] = true;
      continue;
    }
    let best = -1;
    let bd = Infinity;
    for (let j = 0; j < out.length; j++) {
      if (j === i || used[j] || !isFiniteC(out[j])) continue;
      const d = dist(out[j], conj(r));
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    used[i] = true;
    if (best >= 0 && bd <= 1e-5 * (1 + abs(r)) && Math.sign(out[best].im) !== Math.sign(r.im)) {
      const re = (r.re + out[best].re) / 2;
      const im = (Math.abs(r.im) + Math.abs(out[best].im)) / 2;
      out[i] = { re, im: r.im > 0 ? im : -im };
      out[best] = { re, im: r.im > 0 ? -im : im };
      used[best] = true;
    }
  }
  return out;
}

export interface RootGroup {
  value: Complex;
  mult: number;
}

/**
 * Roots grouped by multiplicity. Nearby roots are clustered, the cluster centre is refined by
 * Newton's method on the (m−1)-th derivative (a multiple root of p is a simple root of p^(m−1)),
 * and the multiplicity is accepted only if p, p', …, p^(m−1) all vanish there.
 * Sorted by real part (right to left), upper half-plane first.
 */
export function rootsWithMultiplicity(pIn: Poly): RootGroup[] {
  const p = polyTrim(pIn);
  if (p.length <= 1) return [];
  const roots = findRoots(p);
  const n = roots.length;
  const parent = roots.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (dist(roots[i], roots[j]) <= 5e-3 * (1 + Math.max(abs(roots[i]), abs(roots[j])))) parent[find(i)] = find(j);

  const clusters = new Map<number, Complex[]>();
  roots.forEach((r, i) => {
    const k = find(i);
    if (!clusters.has(k)) clusters.set(k, []);
    clusters.get(k)!.push(r);
  });

  const derivs: Poly[] = [p];
  for (let k = 1; k <= n; k++) derivs.push(polyDeriv(derivs[k - 1]));
  const absBound = (q: Poly, x: Complex) => {
    const r = abs(x);
    let b = 0;
    for (const c of q) b = b * r + Math.abs(c);
    return b;
  };

  const groups: RootGroup[] = [];
  for (const members of clusters.values()) {
    const m = members.length;
    if (m === 1) {
      groups.push({ value: members[0], mult: 1 });
      continue;
    }
    let x: Complex = {
      re: members.reduce((s, r) => s + r.re, 0) / m,
      im: members.reduce((s, r) => s + r.im, 0) / m,
    };
    const q = derivs[m - 1];
    const dq = derivs[m];
    for (let it = 0; it < 30; it++) {
      const f = polyEvalC(q, x);
      const df = polyEvalC(dq, x);
      const step = div(f, df);
      if (!isFiniteC(step)) break;
      x = sub(x, step);
      if (abs(step) <= 4 * EPS * (1 + abs(x))) break;
    }
    let ok = true;
    for (let k = 0; k < m; k++) {
      const v = abs(polyEvalC(derivs[k], x));
      if (v > 1e-7 * Math.max(absBound(derivs[k], x), 1e-300)) ok = false;
    }
    if (ok) {
      if (Math.abs(x.im) <= 1e-7 * (1 + abs(x))) x = { re: x.re, im: 0 };
      groups.push({ value: x, mult: m });
    } else {
      for (const r of members) groups.push({ value: r, mult: 1 });
    }
  }
  for (const g of groups) {
    if (Math.abs(g.value.re) < 1e-13) g.value = { re: 0, im: g.value.im };
    if (Math.abs(g.value.im) < 1e-13) g.value = { re: g.value.re, im: 0 };
  }
  return groups.sort((a, b) => b.value.re - a.value.re || b.value.im - a.value.im);
}

/** Expand groups back to a flat list of roots. */
export function expandGroups(groups: RootGroup[]): Complex[] {
  const out: Complex[] = [];
  for (const g of groups) for (let i = 0; i < g.mult; i++) out.push(g.value);
  return out;
}

/* ─────────────────────────── Hungarian assignment ────────────────────────── */

/**
 * Minimum-cost perfect assignment for a square cost matrix (Kuhn–Munkres, O(n³)).
 * Returns `assign` with row i matched to column assign[i].
 */
export function hungarian(cost: number[][]): number[] {
  const n = cost.length;
  if (n === 0) return [];
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(Infinity);
    const used = new Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const assign = new Array<number>(n).fill(-1);
  for (let j = 1; j <= n; j++) if (p[j] > 0) assign[p[j] - 1] = j - 1;
  return assign;
}

/** Reorder `next` so that next[i] continues the branch of prev[i] (minimum total distance). */
export function matchRoots(prev: Complex[], next: Complex[]): Complex[] {
  const n = prev.length;
  if (n !== next.length || n === 0) return next;
  const BIG = 1e15;
  const cost = prev.map((a) =>
    next.map((b) => {
      const fa = isFiniteC(a);
      const fb = isFiniteC(b);
      if (!fa && !fb) return 0;
      if (!fa || !fb) return BIG;
      return Math.min(dist(a, b), BIG / 2);
    }),
  );
  const assign = hungarian(cost);
  return assign.map((j) => next[j]);
}

/* ─────────────────────── Closed-loop roots & K sweep ─────────────────────── */

/** Characteristic polynomial D(s) + K·N(s). */
export const charPoly = (D: Poly, N: Poly, K: number): Poly => polyAdd(D, polyScale(N, K));

/** Closed-loop roots at gain K, padded with NaN ("at infinity") to `degree` entries. */
export function closedLoopRoots(D: Poly, N: Poly, K: number, degree: number, initial?: Complex[]): Complex[] {
  let init = initial;
  if (init && init.some((z) => !isFiniteC(z))) {
    const finite = init.filter(isFiniteC);
    const R = 1e3 * (1 + finite.reduce((m, z) => Math.max(m, abs(z)), 0));
    init = init.map((z, i) => (isFiniteC(z) ? z : { re: R * Math.cos(0.7 + i), im: R * Math.sin(0.7 + i) }));
  }
  let r = findRoots(charPoly(D, N, K), init);
  if (r.length > degree) r = r.slice(0, degree);
  while (r.length < degree) r.push({ re: NaN, im: NaN });
  return r;
}

export interface SweepOptions {
  sign: 1 | -1;
  Kmin: number; // first log-spaced |K|
  Kmax: number; // last |K|
  featureScale: number; // typical size of the pole/zero pattern
  specialK?: number[]; // breakaway / jω-crossing gains (signed)
  maxPoints?: number;
}

export interface LocusSweep {
  K: number[]; // signed gains, monotonically increasing in |K|
  roots: Complex[][]; // roots[step][branch]
  degree: number;
}

/** Adaptive K grid: K = 0, log spacing, plus dense clusters around special gains. */
export function buildKGrid(o: SweepOptions, startAtZero: boolean): number[] {
  const set = new Set<number>();
  if (startAtZero) set.add(0);
  const lo = Math.log10(o.Kmin);
  const hi = Math.log10(o.Kmax);
  const N = 320;
  for (let i = 0; i <= N; i++) set.add(Math.pow(10, lo + ((hi - lo) * i) / N));
  const deltas = [1e-7, 1e-6, 1e-5, 1e-4, 3e-4, 1e-3, 3e-3, 1e-2, 3e-2, 0.1, 0.25];
  for (const sk of o.specialK ?? []) {
    const k = Math.abs(sk);
    if (!(k > 0) || !Number.isFinite(k)) continue;
    set.add(k);
    for (const d of deltas) {
      set.add(k * (1 + d));
      set.add(k * (1 - d));
    }
  }
  return [...set].filter((k) => k >= 0).sort((a, b) => a - b).map((k) => o.sign * k);
}

/**
 * Solve D(s) + K·N(s) = 0 along an adaptive K grid, tracking continuous branches with the
 * Hungarian algorithm. Steps are bisected wherever a visible root moves farther than a small
 * fraction of the feature scale, so branches never jump.
 */
export function sweepLocus(N: Poly, D: Poly, o: SweepOptions): LocusSweep {
  const degree = Math.max(polyDegree(N), polyDegree(D));
  const startAtZero = polyDegree(D) >= polyDegree(N);
  const grid = buildKGrid(o, startAtZero);
  const L = Math.max(o.featureScale, 1e-6);
  const maxStep = 0.012 * L;
  const R = 10 * L;
  const maxPoints = o.maxPoints ?? 7000;

  const Ks: number[] = [];
  const roots: Complex[][] = [];
  let prev = closedLoopRoots(D, N, grid[0], degree);
  Ks.push(grid[0]);
  roots.push(prev);

  const pending = grid.slice(1).reverse(); // stack: last element is the next K
  while (pending.length) {
    const Kn = pending[pending.length - 1];
    const Kp = Ks[Ks.length - 1];
    let next = closedLoopRoots(D, N, Kn, degree, prev);
    next = matchRoots(prev, next);
    let disp = 0;
    for (let i = 0; i < degree; i++) {
      const a = prev[i];
      const b = next[i];
      if (!isFiniteC(a) || !isFiniteC(b)) continue;
      if (abs(a) > R && abs(b) > R) continue;
      disp = Math.max(disp, dist(a, b));
    }
    const gap = Math.abs(Kn - Kp);
    if (disp > maxStep && gap > 1e-12 * Math.max(1, Math.abs(Kn)) && Ks.length + pending.length < maxPoints) {
      const mid = Kp !== 0 && Math.sign(Kp) === Math.sign(Kn) ? Math.sign(Kn) * Math.sqrt(Kp * Kn) : (Kp + Kn) / 2;
      if (mid !== Kp && mid !== Kn) {
        pending.push(mid);
        continue;
      }
    }
    pending.pop();
    Ks.push(Kn);
    roots.push(next);
    prev = next;
  }
  return { K: Ks, roots, degree };
}
