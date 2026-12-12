/**
 * parser.ts — turns human-readable transfer-function expressions into numerator/denominator
 * polynomials. Supports + − * / ^ (or **), parentheses/brackets, implicit multiplication
 * ("2s", "s(s+1)", "(s+1)(s+2)"), decimals and scientific notation.
 *
 * Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan
 */
import { Poly, polyAdd, polyMul, polyScale, polyTrim, polyIsZero, polyEquals, polyPow, rootsWithMultiplicity, polyFromRoots, expandGroups, polyMaxAbs } from './mathEngine';

export class ParseError extends Error {
  constructor(message: string, public pos: number) {
    super(message);
    this.name = 'ParseError';
  }
}

export interface Rational {
  num: Poly;
  den: Poly;
}

type Tok =
  | { t: 'num'; v: number; pos: number }
  | { t: 's'; pos: number }
  | { t: 'op'; v: '+' | '-' | '*' | '/' | '^'; pos: number }
  | { t: 'lp'; pos: number }
  | { t: 'rp'; pos: number }
  | { t: 'end'; pos: number };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const numMatch = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if (numMatch) {
      out.push({ t: 'num', v: parseFloat(numMatch[0]), pos: i });
      i += numMatch[0].length;
      continue;
    }
    if (ch === 's' || ch === 'S') {
      out.push({ t: 's', pos: i });
      i++;
      continue;
    }
    if (src.startsWith('**', i)) {
      out.push({ t: 'op', v: '^', pos: i });
      i += 2;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      out.push({ t: 'op', v: ch as '+', pos: i });
      i++;
      continue;
    }
    if (ch === '−' || ch === '–') {
      out.push({ t: 'op', v: '-', pos: i });
      i++;
      continue;
    }
    if (ch === '·' || ch === '×') {
      out.push({ t: 'op', v: '*', pos: i });
      i++;
      continue;
    }
    if ('([{'.includes(ch)) {
      out.push({ t: 'lp', pos: i });
      i++;
      continue;
    }
    if (')]}'.includes(ch)) {
      out.push({ t: 'rp', pos: i });
      i++;
      continue;
    }
    if (ch === 'k' || ch === 'K')
      throw new ParseError('Leave out the gain K — it is the root-locus parameter and is swept automatically.', i);
    if (/[a-zA-Z]/.test(ch)) throw new ParseError(`Unknown symbol "${ch}". Use only the Laplace variable s.`, i);
    throw new ParseError(`Unexpected character "${ch}".`, i);
  }
  out.push({ t: 'end', pos: src.length });
  return out;
}

const ratConst = (c: number): Rational => ({ num: [c], den: [1] });

function ratAdd(a: Rational, b: Rational, sign = 1): Rational {
  if (polyEquals(a.den, b.den, 0)) return { num: polyAdd(a.num, polyScale(b.num, sign)), den: a.den };
  return {
    num: polyAdd(polyMul(a.num, b.den), polyScale(polyMul(b.num, a.den), sign)),
    den: polyMul(a.den, b.den),
  };
}
const ratMul = (a: Rational, b: Rational): Rational => ({ num: polyMul(a.num, b.num), den: polyMul(a.den, b.den) });

class Parser {
  private i = 0;
  constructor(private toks: Tok[]) {}
  private peek() {
    return this.toks[this.i];
  }
  private next() {
    return this.toks[this.i++];
  }

  parse(): Rational {
    const r = this.expr();
    const t = this.peek();
    if (t.t === 'rp') throw new ParseError('Unmatched closing parenthesis.', t.pos);
    if (t.t !== 'end') throw new ParseError('Unexpected token.', t.pos);
    return r;
  }

  private expr(): Rational {
    let r = this.term();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '+' || t.v === '-')) {
        this.next();
        r = ratAdd(r, this.term(), t.v === '+' ? 1 : -1);
      } else return r;
    }
  }

  private term(): Rational {
    let r = this.unary();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '*' || t.v === '/')) {
        this.next();
        const rhs = this.unary();
        if (t.v === '*') r = ratMul(r, rhs);
        else {
          if (polyIsZero(polyTrim(rhs.num))) throw new ParseError('Division by zero.', t.pos);
          r = ratMul(r, { num: rhs.den, den: rhs.num });
        }
      } else if (t.t === 'num' || t.t === 's' || t.t === 'lp') {
        r = ratMul(r, this.power()); // implicit multiplication
      } else return r;
    }
  }

  private unary(): Rational {
    const t = this.peek();
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) {
      this.next();
      const r = this.unary();
      return t.v === '-' ? { num: polyScale(r.num, -1), den: r.den } : r;
    }
    return this.power();
  }

  private power(): Rational {
    const base = this.primary();
    const t = this.peek();
    if (t.t === 'op' && t.v === '^') {
      this.next();
      let sign = 1;
      let e = this.peek();
      if (e.t === 'op' && (e.v === '-' || e.v === '+')) {
        if (e.v === '-') sign = -1;
        this.next();
        e = this.peek();
      }
      let n: number;
      if (e.t === 'num') {
        this.next();
        n = e.v;
      } else if (e.t === 'lp') {
        const inner = this.primary();
        if (polyTrim(inner.num).length !== 1 || polyTrim(inner.den).length !== 1)
          throw new ParseError('Exponents must be constant integers.', e.pos);
        n = inner.num[inner.num.length - 1] / inner.den[inner.den.length - 1];
      } else throw new ParseError('Expected an integer exponent after "^".', e.pos);
      n *= sign;
      if (!Number.isInteger(n)) throw new ParseError('Exponents must be integers (e.g. s^2).', e.pos);
      if (Math.abs(n) > 20) throw new ParseError('Exponent too large (max 20).', e.pos);
      const k = Math.abs(n);
      const r = { num: polyPow(base.num, k), den: polyPow(base.den, k) };
      return n >= 0 ? r : { num: r.den, den: r.num };
    }
    return base;
  }

  private primary(): Rational {
    const t = this.next();
    if (t.t === 'num') return ratConst(t.v);
    if (t.t === 's') return { num: [1, 0], den: [1] };
    if (t.t === 'lp') {
      const r = this.expr();
      const c = this.next();
      if (c.t !== 'rp') throw new ParseError('Missing closing parenthesis.', c.pos);
      return r;
    }
    if (t.t === 'end') throw new ParseError('Expression ended unexpectedly.', t.pos);
    if (t.t === 'rp') throw new ParseError('Unexpected ")".', t.pos);
    throw new ParseError('Expected a number, s, or "(".', t.pos);
  }
}

/** Parse e.g. "(s + 2) / (s*(s + 4)*(s^2 + 2*s + 5))" into N(s)/D(s). */
export function parseExpression(src: string): Rational {
  if (!src.trim()) throw new ParseError('Enter a transfer function, e.g. (s + 2)/(s*(s + 4)).', 0);
  const r = new Parser(tokenize(src)).parse();
  const num = polyTrim(r.num);
  const den = polyTrim(r.den);
  if (polyIsZero(den)) throw new ParseError('The denominator is identically zero.', 0);
  if (polyIsZero(num)) throw new ParseError('The numerator is identically zero.', 0);
  if (![...num, ...den].every(Number.isFinite)) throw new ParseError('Coefficients overflowed — check the expression.', 0);
  return { num, den };
}

/** Parse descending-power coefficients: "1 6 13 20 0" or "1, 6, 13, 20, 0". */
export function parseCoefficients(src: string): Poly {
  const parts = src.split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) throw new ParseError('Enter coefficients in descending powers of s, e.g. 1 2 5.', 0);
  let pos = 0;
  const out: number[] = [];
  for (const p of parts) {
    const at = src.indexOf(p, pos);
    pos = at + p.length;
    const v = Number(p.replace('−', '-'));
    if (!Number.isFinite(v)) throw new ParseError(`"${p}" is not a number.`, at);
    out.push(v);
  }
  const t = polyTrim(out);
  if (polyIsZero(t)) throw new ParseError('All coefficients are zero.', 0);
  return t;
}

/* ─────────────────────────── Formatting helpers ──────────────────────────── */

/** Compact number for editable text (up to 8 significant digits). */
export function numText(x: number, sig = 8): string {
  if (Math.abs(x) < 1e-12) return '0';
  const v = Number(x.toPrecision(sig));
  return String(v);
}

export const coeffsToText = (p: Poly): string => p.map((c) => numText(c)).join(' ');

/** Plain-text polynomial, e.g. "s^3 + 2*s^2 - 5". */
export function polyToExpr(p: Poly, star = true): string {
  const t = polyTrim(p);
  const n = t.length - 1;
  const terms: string[] = [];
  t.forEach((c, i) => {
    if (c === 0) return;
    const pw = n - i;
    const a = Math.abs(c);
    const coef = a === 1 && pw > 0 ? '' : numText(a, 6);
    const v = pw === 0 ? '' : pw === 1 ? 's' : `s^${pw}`;
    const body = coef && v ? `${coef}${star ? '*' : ''}${v}` : coef || v;
    terms.push(terms.length === 0 ? (c < 0 ? `-${body}` : body) : `${c < 0 ? '-' : '+'} ${body}`);
  });
  return terms.length ? terms.join(' ') : '0';
}

const round6 = (x: number) => Number(x.toPrecision(6));

function factorText(groups: ReturnType<typeof rootsWithMultiplicity>): string[] {
  const out: string[] = [];
  for (const g of groups) {
    if (g.value.im < 0) continue;
    let f: string;
    if (g.value.im === 0) {
      const r = round6(g.value.re);
      f = r === 0 ? 's' : `(s ${r < 0 ? '+' : '-'} ${numText(Math.abs(r), 6)})`;
    } else {
      const b = round6(-2 * g.value.re);
      const c = round6(g.value.re ** 2 + g.value.im ** 2);
      f = `(s^2${b === 0 ? '' : ` ${b < 0 ? '-' : '+'} ${numText(Math.abs(b), 6)}*s`} + ${numText(c, 6)})`;
    }
    out.push(g.mult > 1 ? `${f}^${g.mult}` : f);
  }
  return out;
}

/** Human-readable expression for N/D: factored when the factors are clean, expanded otherwise. */
export function rationalToExpr(num: Poly, den: Poly): string {
  const N = polyTrim(num);
  const D = polyTrim(den);
  const expanded = () => {
    const n = polyToExpr(N);
    const d = polyToExpr(D);
    const nw = N.length > 1 ? `(${n})` : n;
    return D.length === 1 && D[0] === 1 ? n : `${nw} / (${d})`;
  };
  try {
    const zg = rootsWithMultiplicity(N);
    const pg = rootsWithMultiplicity(D);
    const gain = round6(N[0] / D[0]);
    // verify that the rounded factorisation reproduces the polynomials
    const rebuild = (groups: typeof zg) =>
      polyFromRoots(
        expandGroups(
          groups.map((g) => ({ mult: g.mult, value: { re: round6(g.value.re), im: g.value.im === 0 ? 0 : g.value.im } })),
        ),
      );
    const okN = polyEquals(polyScale(rebuild(zg), N[0]), N, 1e-6);
    const okD = polyEquals(polyScale(rebuild(pg), D[0]), D, 1e-6);
    const fz = factorText(zg);
    const fp = factorText(pg);
    const clean = (groups: typeof zg) =>
      groups.every((g) => {
        const vals = g.value.im === 0 ? [g.value.re] : [-2 * g.value.re, g.value.re ** 2 + g.value.im ** 2];
        return vals.every((v) => Math.abs(v - Number(v.toPrecision(4))) <= 1e-7 * Math.max(1, Math.abs(v)));
      });
    if (!okN || !okD || !clean(zg) || !clean(pg) || polyMaxAbs(N) === 0) return expanded();
    const gainStr = gain === 1 ? '' : gain === -1 ? '-' : numText(gain, 6);
    let numStr: string;
    if (!fz.length) numStr = numText(gain, 6);
    else if (!gainStr) numStr = fz.length === 1 ? fz[0] : fz.join('*');
    else numStr = gainStr === '-' ? `-${fz.join('*')}` : `${gainStr}*${fz.join('*')}`;
    if (!fp.length) return numStr;
    const denStr = fp.length === 1 ? fp[0] : `(${fp.join('*')})`;
    const numWrapped = fz.length > 1 && gainStr === '' ? `(${numStr})` : numStr;
    return `${numWrapped} / ${denStr}`;
  } catch {
    return expanded();
  }
}
