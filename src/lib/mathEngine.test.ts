import { describe, expect, it } from 'vitest';
import {
  Complex, add, argDeg, div, findRoots, hungarian, matchRoots, mul, polyDeriv, polyDiv, polyEvalC, polyFromRoots,
  polyMul, pow, rootsWithMultiplicity, sweepLocus,
} from './mathEngine';
import { analyze } from './rootLocus';
import { parseCoefficients, parseExpression, rationalToExpr } from './parser';

const sortRoots = (r: Complex[]) => [...r].sort((a, b) => a.re - b.re || a.im - b.im);
const close = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('complex arithmetic', () => {
  it('mul/div/pow/arg', () => {
    const z = { re: 1, im: 2 };
    const w = { re: -3, im: 0.5 };
    const q = div(mul(z, w), w);
    close(q.re, 1, 1e-12);
    close(q.im, 2, 1e-12);
    const p = pow({ re: 0, im: 1 }, 2);
    close(p.re, -1, 1e-12);
    close(argDeg({ re: -1, im: 0 }), 180, 1e-12);
    close(add(z, w).re, -2, 1e-12);
  });
});

describe('polynomials', () => {
  it('multiply, derivative, division', () => {
    const p = polyMul([1, 1], [1, 2]); // s^2+3s+2
    expect(p).toEqual([1, 3, 2]);
    expect(polyDeriv(p)).toEqual([2, 3]);
    const { q, r } = polyDiv([1, 6, 11, 6], [1, 1]);
    expect(q.map((c) => Math.round(c))).toEqual([1, 5, 6]);
    close(r[0], 0, 1e-12);
  });
  it('fromRoots handles conjugate pairs', () => {
    const p = polyFromRoots([{ re: -1, im: 2 }, { re: -1, im: -2 }]);
    p.forEach((c, i) => close(c, [1, 2, 5][i], 1e-12));
  });
});

describe('Aberth–Ehrlich root finder', () => {
  it('real and complex roots', () => {
    const q = sortRoots(findRoots(polyMul(polyMul([1, 2], [1, 4]), [1, 2, 5])));
    expect(q.map((z) => [Math.round(z.re * 1e6) / 1e6, Math.round(z.im * 1e6) / 1e6])).toEqual([
      [-4, 0], [-2, 0], [-1, -2], [-1, 2],
    ]);
  });
  it('degree-10 polynomial', () => {
    const roots: Complex[] = [-1, -2, -3, -4, -5, -6].map((x) => ({ re: x, im: 0 }));
    roots.push({ re: -0.5, im: 3 }, { re: -0.5, im: -3 }, { re: 1, im: 1 }, { re: 1, im: -1 });
    const p = polyFromRoots(roots);
    const found = findRoots(p);
    expect(found).toHaveLength(10);
    for (const z of found) {
      const v = polyEvalC(p, z);
      expect(Math.hypot(v.re, v.im)).toBeLessThan(1e-6);
    }
  });
  it('repeated roots with multiplicity', () => {
    const g = rootsWithMultiplicity(polyMul(polyMul([1, 1], [1, 1]), polyMul([1, 1], [1, 3]))); // (s+1)^3 (s+3)
    expect(g).toHaveLength(2);
    const triple = g.find((x) => x.mult === 3)!;
    close(triple.value.re, -1, 1e-9);
    const g5 = rootsWithMultiplicity([1, 5, 10, 10, 5, 1]); // (s+1)^5
    expect(g5).toEqual([{ value: { re: -1, im: 0 }, mult: 5 }].map((x) => ({ ...x, value: g5[0].value })));
    close(g5[0].value.re, -1, 1e-8);
    expect(g5[0].mult).toBe(5);
  });
  it('roots at the origin', () => {
    const r = findRoots([1, 4, 0, 0]);
    expect(r.filter((z) => z.re === 0 && z.im === 0)).toHaveLength(2);
  });
});

describe('Hungarian assignment & branch tracking', () => {
  it('finds the minimum-cost matching', () => {
    expect(hungarian([[4, 1, 3], [2, 0, 5], [3, 2, 2]])).toEqual([1, 0, 2]);
  });
  it('matchRoots keeps branch identity', () => {
    const prev = [{ re: 0, im: 1 }, { re: 0, im: -1 }, { re: -5, im: 0 }];
    const next = [{ re: -5.1, im: 0 }, { re: 0.05, im: -1.02 }, { re: 0.05, im: 1.02 }];
    const m = matchRoots(prev, next);
    expect(m[0].im).toBeGreaterThan(0);
    expect(m[2].re).toBeLessThan(-5);
  });
  it('sweep produces continuous branches', () => {
    const sw = sweepLocus([1], [1, 3, 2, 0], { sign: 1, Kmin: 1e-6, Kmax: 1e4, featureScale: 2, specialK: [0.3849, 6] });
    for (let k = 1; k < sw.K.length; k++)
      for (let b = 0; b < 3; b++) {
        const a = sw.roots[k - 1][b];
        const c = sw.roots[k][b];
        if (Math.hypot(a.re, a.im) < 20) expect(Math.hypot(a.re - c.re, a.im - c.im)).toBeLessThan(0.05);
      }
  });
});

describe('root-locus analysis', () => {
  it('K/(s(s+1)(s+2)): breakaway, asymptotes, Kcrit = 6 at ω = √2', () => {
    const a = analyze({ num: [1], den: [1, 3, 2, 0], mode: 'open', sign: 1 });
    expect(a.branches).toBe(3);
    close(a.asymptotes.centroid, -1, 1e-9);
    expect(a.asymptotes.anglesDeg).toEqual([60, 180, 300]);
    expect(a.breakaway.valid).toHaveLength(1);
    close(a.breakaway.valid[0].s.re, -0.42265, 1e-5);
    close(a.breakaway.valid[0].K!.re, 0.3849, 1e-4);
    expect(a.breakaway.valid[0].kind).toBe('breakaway');
    const c = a.jw.crossings.find((x) => x.omega > 0)!;
    close(c.K, 6, 1e-6);
    close(c.omega, Math.SQRT2, 1e-6);
    expect(a.jw.stableRanges).toEqual([{ lo: 0, hi: c.K }]);
    expect(a.jw.routh!.criticalK.map((k) => Math.round(k * 1e6) / 1e6)).toContain(6);
  });
  it('K(s+3)/(s(s+2)): circular locus with breakaway and break-in', () => {
    const a = analyze({ num: [1, 3], den: [1, 2, 0], mode: 'open', sign: 1 });
    const v = a.breakaway.valid.map((c) => [c.s.re, c.kind]).sort((x, y) => (y[0] as number) - (x[0] as number));
    close(v[0][0] as number, -3 + Math.sqrt(3), 1e-6);
    expect(v[0][1]).toBe('breakaway');
    close(v[1][0] as number, -3 - Math.sqrt(3), 1e-6);
    expect(v[1][1]).toBe('break-in');
  });
  it('angle of departure for 1/((s+3)(s²+2s+2)) is 63.43°', () => {
    const a = analyze({ num: [1], den: polyMul([1, 3], [1, 2, 2]), mode: 'open', sign: 1 });
    const d = a.angles.find((x) => x.type === 'departure')!;
    close(d.anglesDeg[0], 63.4349, 1e-3);
  });
  it('angle of arrival at complex zeros', () => {
    const a = analyze({ num: [1, 2, 5], den: polyMul([1, 0], polyMul([1, 2], [1, 4])), mode: 'open', sign: 1 });
    const arr = a.angles.find((x) => x.type === 'arrival')!;
    // 180 − ∠(z−z̄) + Σ∠(z−p) for z = −1+j2
    const z = { re: -1, im: 2 };
    const expected = 180 - 90 + argDeg({ re: z.re, im: z.im }) + argDeg({ re: z.re + 2, im: z.im }) + argDeg({ re: z.re + 4, im: z.im });
    close(arr.anglesDeg[0], ((((expected + 180) % 360) + 360) % 360) - 180, 1e-6);
  });
  it('triple pole: departures at ±60°, 180° and crossing at K = 8', () => {
    const a = analyze({ num: [1], den: [1, 3, 3, 1], mode: 'open', sign: 1 });
    expect(a.poles).toHaveLength(1);
    expect(a.poles[0].mult).toBe(3);
    const d = a.angles[0].anglesDeg.map((x) => Math.round(x)).sort((x, y) => x - y);
    expect(d).toEqual([-60, 60, 180]);
    close(a.jw.crossings.find((c) => c.omega > 0)!.K, 8, 1e-6);
  });
  it('closed-loop T(s) converts to G = T/(1 − T)', () => {
    const a = analyze({ num: [2], den: [1, 3, 4], mode: 'closed', sign: 1 });
    expect(a.D.map((c) => Math.round(c * 1e9) / 1e9)).toEqual([1, 3, 2]);
    expect(a.N).toEqual([2]);
  });
  it('pole–zero cancellation is detected and removed', () => {
    const a = analyze({ num: [1, 1], den: polyMul([1, 1], [1, 3, 0]), mode: 'open', sign: 1 });
    expect(a.cancelled).toHaveLength(1);
    expect(a.n).toBe(2);
    expect(a.warnings.join(' ')).toMatch(/cancellation/);
  });
  it('complementary locus uses the even rule and 0°-based asymptotes', () => {
    const a = analyze({ num: [1], den: [1, 3, 2, 0], mode: 'open', sign: -1 });
    expect(a.asymptotes.anglesDeg).toEqual([0, 120, 240]);
    expect(a.realAxis.segments[0][1]).toBe(Infinity);
  });
});

describe('parser', () => {
  it('parses factored expressions with powers and implicit multiplication', () => {
    const r = parseExpression('(s + 2) / (s * (s + 4) * (s^2 + 2*s + 5))');
    expect(r.num).toEqual([1, 2]);
    expect(r.den).toEqual([1, 6, 13, 20, 0]);
    const r2 = parseExpression('10(s+1)/(s(s+2)^2)');
    expect(r2.num).toEqual([10, 10]);
    expect(r2.den).toEqual([1, 4, 4, 0]);
  });
  it('reports errors with positions', () => {
    expect(() => parseExpression('(s+1')).toThrow(/parenthesis/);
    expect(() => parseExpression('K/(s+1)')).toThrow(/gain K/);
    expect(() => parseCoefficients('1 x 3')).toThrow(/not a number/);
  });
  it('round-trips coefficients to a factored expression', () => {
    expect(rationalToExpr([1, 2], [1, 6, 13, 20, 0])).toBe('(s + 2) / (s*(s^2 + 2*s + 5)*(s + 4))');
    expect(rationalToExpr([2], [1, 3, 2])).toBe('2 / ((s + 1)*(s + 2))');
  });
});
