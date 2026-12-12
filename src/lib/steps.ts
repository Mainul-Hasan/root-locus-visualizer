/**
 * steps.ts — builds the step-by-step analytical solution (KaTeX) and the plain-text lab summary.
 * Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan
 */
import { Complex, Poly, conj } from './mathEngine';
import { Analysis, Rat, poleMetrics, stabilityOf } from './rootLocus';
import { ctex, ctext, deg, fmt, linKTex, ptex, ptext, tfFactoredTex, tfTex, tnum } from './format';

export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'math'; tex: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'note'; tone: 'info' | 'warn' | 'ok' | 'bad'; text: string };

export interface Step {
  id: string;
  num: number;
  title: string;
  applicable: boolean;
  blocks: Block[];
}

const $ = (t: string) => `$${t}$`;
const ivTex = (lo: number, hi: number, closed = false) =>
  `${lo === -Infinity ? '(-\\infty' : closed ? `[${tnum(lo)}` : `(${tnum(lo)}`},\\ ${hi === Infinity ? '\\infty)' : closed ? `${tnum(hi)}]` : `${tnum(hi)})`}`;
const ratTex = (r: Rat) => (r.den.length === 1 && r.den[0] === 1 ? ptex(r.num, 'K') : `\\dfrac{${ptex(r.num, 'K')}}{${ptex(r.den, 'K')}}`);
const plist = (zs: Complex[]) => (zs.length ? zs.map((z) => (z.im === 0 && z.re >= 0 ? ctex(z) : `(${ctex(z)})`)).join(' + ') : '0');

export function stabilityText(a: Analysis, tex = true): string {
  const r = a.jw.stableRanges;
  const K = 'K';
  const w = (s: string) => (tex ? `$${s}$` : s);
  const num = (x: number) => (tex ? tnum(x) : fmt(x));
  const lt = tex ? ' < ' : ' < ';
  if (!r.length) return `The closed loop is **unstable for every** ${w(a.sign > 0 ? 'K > 0' : 'K < 0')}.`;
  const parts = r.map(({ lo, hi }) => {
    if (a.sign > 0) {
      if (lo === 0 && hi === Infinity) return w('K > 0');
      if (lo === 0) return w(`0${lt}${K}${lt}${num(hi)}`);
      if (hi === Infinity) return w(`${K} > ${num(lo)}`);
      return w(`${num(lo)}${lt}${K}${lt}${num(hi)}`);
    }
    if (lo === 0 && hi === Infinity) return w('K < 0');
    if (lo === 0) return w(`${num(-hi)}${lt}${K}${lt}0`);
    if (hi === Infinity) return w(`${K} < ${num(-lo)}`);
    return w(`${num(-hi)}${lt}${K}${lt}${num(-lo)}`);
  });
  if (r.length === 1 && r[0].lo === 0 && r[0].hi === Infinity) return `The closed loop is **stable for every** ${parts[0]}.`;
  return `The closed loop is **stable for** ${parts.join(' and ')}.`;
}

export function buildSteps(a: Analysis): Step[] {
  const steps: Step[] = [];
  const sys = a.closed ? 'G(s)' : 'G(s)H(s)';
  const pad = (p: Poly, n: number) => [...new Array(Math.max(0, n - p.length)).fill(0), ...p];

  /* Step 0 — closed-loop conversion */
  if (a.closed) {
    const { TN, TD, GN, GD } = a.closed;
    steps.push({
      id: 'cl', num: 0, title: 'Closed-loop → open-loop conversion', applicable: true,
      blocks: [
        { kind: 'p', text: 'Given closed-loop transfer function with unity feedback, $H(s) = 1$:' },
        { kind: 'math', tex: `T(s) = ${tfTex(TN, TD)}` },
        { kind: 'p', text: 'Because $T(s) = \\dfrac{G(s)}{1 + G(s)}$, solving for $G(s)$ gives' },
        { kind: 'math', tex: `G(s) = \\frac{T(s)}{1 - T(s)} = \\frac{N_T(s)}{D_T(s) - N_T(s)} = ${tfTex(GN, GD)}` },
        { kind: 'note', tone: 'info', text: 'The locus varies a gain $K$ in $1 + K\\,G(s) = 0$. The given closed-loop system is the point $K = 1$.' },
      ],
    });
  }

  /* Step 1 — summary */
  {
    const b: Block[] = [];
    b.push({ kind: 'p', text: `Characteristic equation $1 + K\\,${sys} = 0 \\;\\Leftrightarrow\\; D(s) + K\\,N(s) = 0$, where` });
    b.push({ kind: 'math', tex: `K\\,${sys} = K\\,${tfTex(a.N, a.D)}` });
    if (a.poles.length || a.zeros.length) b.push({ kind: 'math', tex: `= K\\,${tfFactoredTex(a.k0, a.zeros, a.poles)}` });
    const row = (g: { value: Complex; mult: number }, i: number, sym: string) => [
      $(`${sym}_{${i + 1}}`),
      $(ctex(g.value)),
      String(g.mult),
      g.value.im === 0 ? 'real' : 'complex',
    ];
    if (a.poles.length) b.push({ kind: 'table', head: ['', 'Open-loop pole', 'Multiplicity', 'Type'], rows: a.poles.map((g, i) => row(g, i, 'p')) });
    else b.push({ kind: 'p', text: 'No finite poles ($n = 0$).' });
    if (a.zeros.length) b.push({ kind: 'table', head: ['', 'Open-loop zero', 'Multiplicity', 'Type'], rows: a.zeros.map((g, i) => row(g, i, 'z')) });
    else b.push({ kind: 'p', text: 'No finite zeros ($m = 0$).' });
    let tail: string;
    if (a.n > a.m) tail = ` Every branch starts at a pole ($K = 0$); ${a.m} end${a.m === 1 ? 's' : ''} at the finite zeros and $n - m = ${a.n - a.m}$ go${a.n - a.m === 1 ? 'es' : ''} to infinity.`;
    else if (a.n < a.m) tail = ` $m - n = ${a.m - a.n}$ branch${a.m - a.n > 1 ? 'es come' : ' comes'} from infinity at $K = 0$; all branches end at the zeros.`;
    else tail = ' Every branch starts at a pole and ends at a zero.';
    b.push({ kind: 'p', text: `$n = ${a.n}$ poles, $m = ${a.m}$ zeros $\\Rightarrow$ number of branches $N = \\max(n, m) = ${a.branches}$.${tail}` });
    b.push({
      kind: 'p',
      text: a.sign > 0
        ? `**Positive root locus** ($K \\ge 0$). Angle condition: $\\angle ${sys} = ${a.effNeg ? 'l \\cdot 360^\\circ' : '(2l + 1)\\,180^\\circ'}$.`
        : `**Complementary root locus** ($K \\le 0$). Angle condition: $\\angle ${sys} = ${a.effNeg ? 'l \\cdot 360^\\circ' : '(2l + 1)\\,180^\\circ'}$.`,
    });
    for (const w of a.warnings) b.push({ kind: 'note', tone: 'warn', text: w });
    steps.push({ id: 'summary', num: 1, title: 'System summary & branches', applicable: true, blocks: b });
  }

  /* Step 2 — real axis */
  {
    const ra = a.realAxis;
    const b: Block[] = [];
    b.push({
      kind: 'p',
      text: a.effNeg
        ? 'A real-axis point is on this locus when the number of real poles + zeros to its **right** is **even** (including zero).'
        : 'A real-axis point is on the locus when the number of real poles + zeros to its **right** is **odd**.',
    });
    if (!ra.points.length) {
      b.push({ kind: 'p', text: 'There are no real poles or zeros.' });
    } else {
      const items = ra.points.map((p) => {
        const tags = [p.poles ? `\\times${p.poles > 1 ? `^{${p.poles}}` : ''}` : '', p.zeros ? `\\circ${p.zeros > 1 ? `^{${p.zeros}}` : ''}` : ''].filter(Boolean).join('');
        return $(`${tnum(p.x)}\\,(${tags})`);
      });
      b.push({ kind: 'p', text: `Real critical points, right → left: ${items.join(', ')}` });
      b.push({
        kind: 'table',
        head: ['Interval', 'Real poles + zeros to the right', 'On locus?'],
        rows: ra.intervals.map((iv) => [$(ivTex(iv.lo, iv.hi)), String(iv.countRight), iv.onLocus ? '✓ yes' : '✗ no']),
      });
    }
    b.push({
      kind: 'note',
      tone: ra.segments.length ? 'ok' : 'info',
      text: ra.segments.length ? `Real-axis locus: ${ra.segments.map(([lo, hi]) => $(ivTex(lo, hi, true))).join(' $\\cup$ ')}` : 'No part of the real axis belongs to this locus.',
    });
    steps.push({ id: 'real', num: 2, title: 'Real-axis loci', applicable: true, blocks: b });
  }

  /* Step 3 — asymptotes */
  {
    const as = a.asymptotes;
    const b: Block[] = [];
    if (!as.applicable) {
      b.push({ kind: 'p', text: '$n = m$, so there are **no asymptotes**: every branch ends on a finite zero.' });
    } else {
      const q = as.count;
      b.push({
        kind: 'p',
        text: `$|n - m| = ${q}$ branch${q > 1 ? 'es' : ''} ${a.n > a.m ? 'go to infinity as $|K| \\to \\infty$' : 'come from infinity as $K \\to 0$'} along ${q} asymptote${q > 1 ? 's' : ''}.`,
      });
      b.push({
        kind: 'math',
        tex: `\\sigma_a = \\frac{\\sum p_i - \\sum z_i}{n - m} = \\frac{${plist(a.poleList)} - (${plist(a.zeroList)})}{${a.n} - ${a.m}} = \\frac{${tnum(as.sumP)} - (${tnum(as.sumZ)})}{${a.n - a.m}} = ${tnum(as.centroid)}`,
      });
      b.push({ kind: 'math', tex: `\\theta_k = \\frac{${a.effNeg ? 'k \\cdot 360^\\circ' : '(2k + 1)\\,180^\\circ'}}{|n - m|}, \\quad k = 0, 1, \\dots, ${q - 1}` });
      b.push({
        kind: 'table',
        head: ['$k$', 'Substitution', '$\\theta_k$'],
        rows: as.anglesDeg.map((t, k) => [
          $(String(k)),
          $(a.effNeg ? `\\frac{${k} \\cdot 360^\\circ}{${q}}` : `\\frac{(2 \\cdot ${k} + 1)\\,180^\\circ}{${q}}`),
          $(deg(t)),
        ]),
      });
      b.push({ kind: 'note', tone: 'ok', text: `Asymptotes meet the real axis at $\\sigma_a = ${tnum(as.centroid)}$ with angles ${as.anglesDeg.map((t) => $(deg(t))).join(', ')}.` });
    }
    steps.push({ id: 'asym', num: 3, title: 'Asymptotes & centroid', applicable: as.applicable, blocks: b });
  }

  /* Step 4 — breakaway / break-in */
  {
    const br = a.breakaway;
    const b: Block[] = [];
    b.push({ kind: 'p', text: 'On the locus $K = -D(s)/N(s)$. Breakaway and break-in points are where $K$ is stationary, $dK/ds = 0$:' });
    b.push({ kind: 'math', tex: `K(s) = -\\frac{${ptex(a.D)}}{${ptex(a.N)}}` });
    b.push({ kind: 'math', tex: `\\frac{dK}{ds} = 0 \\;\\Longleftrightarrow\\; N(s)\\,D'(s) - D(s)\\,N'(s) = 0` });
    b.push({ kind: 'math', tex: `D'(s) = ${ptex(br.Dp)}, \\qquad N'(s) = ${ptex(br.Np)}` });
    b.push({ kind: 'math', tex: `N(s)D'(s) - D(s)N'(s) = ${ptex(br.B)} = 0` });
    const applicable = br.candidates.length > 0;
    if (!applicable) b.push({ kind: 'p', text: 'This polynomial has no roots, so there are **no** breakaway or break-in points.' });
    else {
      b.push({
        kind: 'table',
        head: ['Candidate $s$', '$K = -D(s)/N(s)$', 'Verdict'],
        rows: br.candidates.map((c) => [
          $(ctex(c.s, 4, c.s.im !== 0) + (c.mult > 1 ? `\\ (\\times ${c.mult})` : '')),
          $(c.K === null ? '\\infty' : ctex(c.K, 4, c.K.im !== 0 && c.s.im !== 0)),
          c.status === 'valid' ? `✓ **Valid ${c.kind}** — ${c.reason}` : `✗ Rejected — ${c.reason}`,
        ]),
      });
      const v = br.valid;
      b.push({
        kind: 'note',
        tone: v.length ? 'ok' : 'info',
        text: v.length
          ? v.map((c) => `**${c.kind[0].toUpperCase() + c.kind.slice(1)}** at $s = ${ctex(c.s, 4, c.s.im !== 0)}$${c.K && c.K.re !== 0 ? ` with $K = ${tnum(c.K.re)}$` : ''}`).join('; ')
          : 'No candidate satisfies the conditions, so this locus has no breakaway or break-in points.',
      });
    }
    steps.push({ id: 'break', num: 4, title: 'Breakaway & break-in points', applicable, blocks: b });
  }

  /* Step 5 — angles of departure / arrival */
  {
    const b: Block[] = [];
    const base = a.effNeg ? '' : '180^\\circ + ';
    if (!a.angles.length) {
      b.push({ kind: 'p', text: 'All poles and zeros are real and simple, so **no** angles of departure or arrival are required.' });
    } else {
      b.push({
        kind: 'math',
        tex: `q\\,\\theta_{d} = ${base}\\sum_i \\angle(p - z_i) - \\sum_{j} \\angle(p - p_j) + l\\cdot 360^\\circ, \\qquad q\\,\\theta_{a} = ${base}\\sum_j \\angle(z - p_j) - \\sum_{i} \\angle(z - z_i) + l\\cdot 360^\\circ`,
      });
      b.push({ kind: 'p', text: 'The sums run over all *other* poles/zeros (counted with multiplicity); $q$ is the multiplicity of the point, $l = 0, \\dots, q-1$; results are normalised to $(-180^\\circ, 180^\\circ]$.' });
      for (const c of a.angles) {
        const dep = c.type === 'departure';
        const sym = dep ? '\\theta_d' : '\\theta_a';
        b.push({
          kind: 'p',
          text: `**${dep ? 'Departure from pole' : 'Arrival at zero'}** $${dep ? 'p' : 'z'} = ${ctex(c.at)}$${c.mult > 1 ? ` (multiplicity $q = ${c.mult}$)` : ''}`,
        });
        b.push({
          kind: 'table',
          head: ['From', 'Angle', 'Enters as'],
          rows: c.contributions.map((k) => [
            `${k.kind} $${ctex(k.from)}$${k.mult > 1 ? ` (×${k.mult})` : ''}`,
            $(`\\angle(${dep ? 'p' : 'z'} - (${ctex(k.from)})) = ${deg(k.angleDeg)}`),
            (dep ? k.kind === 'zero' : k.kind === 'pole') ? '+' : '−',
          ]),
        });
        const plus = dep ? c.sumZeros : c.sumPoles;
        const minus = dep ? c.sumPoles : c.sumZeros;
        const q = c.mult > 1 ? `${c.mult}\\,` : '';
        b.push({
          kind: 'math',
          tex: `${q}${sym} = ${a.effNeg ? '' : '180^\\circ + '}(${deg(plus)}) - (${deg(minus)})${c.mult > 1 ? ' + l \\cdot 360^\\circ' : ''} \\;\\Rightarrow\\; ${sym} = ${c.anglesDeg.map((t) => deg(t)).join(',\\ ')}`,
        });
        if (c.at.im !== 0)
          b.push({ kind: 'p', text: `By symmetry, the conjugate $${ctex(conj(c.at))}$ has ${sym === '\\theta_d' ? 'departure' : 'arrival'} angle ${c.anglesDeg.map((t) => $(deg(-t))).join(', ')}.` });
      }
    }
    steps.push({ id: 'angles', num: 5, title: 'Angles of departure & arrival', applicable: a.angles.length > 0, blocks: b });
  }

  /* Step 6 — jω crossings */
  {
    const jw = a.jw;
    const b: Block[] = [];
    const d = Math.max(a.D.length, a.N.length);
    b.push({ kind: 'p', text: 'Characteristic equation:' });
    b.push({ kind: 'math', tex: `D(s) + K\\,N(s) = ${linKTex(pad(a.D, d), pad(a.N, d), 's')} = 0` });
    if (jw.routh) {
      const cols = Math.max(...jw.routh.rows.map((r) => r.entries.length));
      b.push({ kind: 'p', text: '**Routh–Hurwitz array** (entries are functions of $K$):' });
      b.push({
        kind: 'table',
        head: ['', ...Array.from({ length: cols }, (_, i) => `col ${i + 1}`)],
        rows: jw.routh.rows.map((r) => [$(`s^{${r.power}}`), ...Array.from({ length: cols }, (_, i) => (r.entries[i] ? $(ratTex(r.entries[i])) : ''))]),
      });
      for (const r of jw.routh.rows) if (r.note) b.push({ kind: 'note', tone: 'info', text: `$s^{${r.power}}$ row: ${r.note}.` });
      if (jw.routh.note) b.push({ kind: 'note', tone: 'warn', text: jw.routh.note });
      if (jw.routh.criticalK.length)
        b.push({ kind: 'p', text: `First-column entries change sign where they vanish: $K = ${jw.routh.criticalK.map((k) => tnum(k)).join(',\\ ')}$.` });
      else b.push({ kind: 'p', text: `No first-column entry vanishes for ${a.sign > 0 ? '$K > 0$' : '$K < 0$'}.` });
    } else {
      b.push({ kind: 'p', text: 'The symbolic Routh array is omitted for characteristic polynomials of degree > 6; the exact $s = j\\omega$ method is used instead.' });
    }
    b.push({ kind: 'p', text: 'Substitute $s = j\\omega$ and set the real and imaginary parts to zero:' });
    b.push({ kind: 'math', tex: `\\operatorname{Re}:\\ ${linKTex(jw.DR, jw.NR, '\\omega')} = 0` });
    b.push({ kind: 'math', tex: `\\operatorname{Im}:\\ ${linKTex(jw.DI, jw.NI, '\\omega')} = 0` });
    if (jw.note) b.push({ kind: 'note', tone: 'info', text: jw.note });
    if (jw.crossings.length) {
      b.push({
        kind: 'table',
        head: ['$\\omega$ (rad/s)', 'Crossing point(s)', '$K_{crit}$'],
        rows: jw.crossings.map((c) => [$(tnum(c.omega)), $(c.omega === 0 ? 's = 0' : `s = \\pm j${tnum(c.omega)}`), $(tnum(c.K))]),
      });
    } else {
      b.push({ kind: 'p', text: `These equations have no solution with real $\\omega$ and ${a.sign > 0 ? '$K > 0$' : '$K < 0$'}: the locus **does not cross** the $j\\omega$ axis.` });
    }
    const unstableAll = !jw.stableRanges.length;
    b.push({ kind: 'note', tone: unstableAll ? 'bad' : 'ok', text: stabilityText(a) });
    steps.push({ id: 'jw', num: 6, title: 'Imaginary-axis (jω) crossings & stability', applicable: true, blocks: b });
  }
  return steps;
}

/** Plain-text summary for lab reports. */
export function buildSummary(a: Analysis, K: number, cl: Complex[]): string {
  const L: string[] = [];
  const sys = a.closed ? 'G(s)' : 'G(s)H(s)';
  const groups = (gs: { value: Complex; mult: number }[]) =>
    gs.filter((g) => g.value.im >= 0).map((g) => `${ctext(g.value, 4, g.value.im !== 0)}${g.mult > 1 ? ` (×${g.mult})` : ''}`).join(', ') || 'none';
  L.push('ROOT LOCUS SUMMARY');
  L.push('==================');
  if (a.closed) L.push(`Given T(s) = (${ptext(a.closed.TN)}) / (${ptext(a.closed.TD)})  →  G(s) = T/(1 − T)`);
  L.push(`${sys} = (${ptext(a.N)}) / (${ptext(a.D)})`);
  L.push(`Locus type: ${a.sign > 0 ? 'positive (K ≥ 0)' : 'complementary (K ≤ 0)'}`);
  L.push(`Open-loop poles: ${groups(a.poles)}`);
  L.push(`Open-loop zeros: ${groups(a.zeros)}`);
  L.push(`n = ${a.n}, m = ${a.m}, branches = ${a.branches}`);
  for (const w of a.warnings) L.push(`Note: ${w}`);
  const seg = (lo: number, hi: number) => `${lo === -Infinity ? '(−∞' : `[${fmt(lo)}`}, ${hi === Infinity ? '∞)' : `${fmt(hi)}]`}`;
  L.push(`Real-axis locus: ${a.realAxis.segments.map(([lo, hi]) => seg(lo, hi)).join(' ∪ ') || 'none'}`);
  if (a.asymptotes.applicable)
    L.push(`Asymptotes: ${a.asymptotes.count}, centroid σa = ${fmt(a.asymptotes.centroid)}, angles ${a.asymptotes.anglesDeg.map((t) => `${fmt(t)}°`).join(', ')}`);
  else L.push('Asymptotes: none (n = m)');
  L.push(
    `Breakaway/break-in: ${a.breakaway.valid.map((c) => `${c.kind} at s = ${ctext(c.s, 4, c.s.im !== 0)}${c.K && c.K.re !== 0 ? ` (K = ${fmt(c.K.re)})` : ''}`).join('; ') || 'none'}`,
  );
  if (a.angles.length)
    L.push(
      `Angles: ${a.angles.map((c) => `${c.type === 'departure' ? 'θd' : 'θa'} at ${ctext(c.at)} = ${c.anglesDeg.map((t) => `${fmt(t)}°`).join(', ')}`).join('; ')}`,
    );
  L.push(`jω crossings: ${a.jw.crossings.map((c) => `${c.omega === 0 ? 's = 0' : `s = ±j${fmt(c.omega)}`} at K = ${fmt(c.K)}`).join('; ') || 'none'}`);
  L.push(`Stability: ${stabilityText(a, false).replace(/\*\*/g, '')}`);
  L.push('');
  L.push(`At K = ${fmt(K)}: closed-loop poles ${cl.map((z) => ctext(z)).join(', ')} → ${stabilityOf(cl, a.scale)}`);
  const dom = cl.filter((z) => z.im >= 0).sort((x, y) => y.re - x.re)[0];
  if (dom && dom.re < 0) {
    const pm = poleMetrics(dom);
    L.push(`Dominant pole ${ctext(dom, 4, dom.im !== 0)}: ζ = ${fmt(pm.zeta)}, ωn = ${fmt(pm.wn)} rad/s, %OS ≈ ${fmt(pm.os, 3)}%, Ts(2%) ≈ ${fmt(pm.ts)} s`);
  }
  L.push('');
  L.push('Generated with Root Locus Calculator & Visualizer — © Mohammad Mainul Hasan (linkedin.com/in/mohammad-mainul-hasan)');
  return L.join('\n');
}
