/** Gain K control (log slider + numeric input) and closed-loop pole read-out. © Mohammad Mainul Hasan */
import { useEffect, useMemo, useState } from 'react';
import type { Complex } from '../lib/mathEngine';
import { Analysis, poleMetrics, stabilityOf } from '../lib/rootLocus';
import { ctext, fmt } from '../lib/format';

interface Props {
  a: Analysis;
  K: number;
  setK: (K: number) => void;
  clRoots: Complex[];
}

export default function GainPanel({ a, K, setK, clRoots }: Props) {
  const sign = a.sign;
  const specials = useMemo(() => {
    const list: { label: string; K: number }[] = [];
    if (a.closed) list.push({ label: 'K = 1 (given T)', K: 1 });
    for (const c of a.breakaway.valid) if (c.K && c.K.re !== 0) list.push({ label: `${c.kind.startsWith('break-in') ? 'K break-in' : 'K breakaway'} = ${fmt(c.K.re, 4)}`, K: c.K.re });
    for (const c of a.jw.crossings) list.push({ label: `K crit = ${fmt(c.K, 4)}`, K: c.K });
    return list;
  }, [a]);

  const [lmin, lmax] = useMemo(() => {
    const mags = [Math.abs(a.Kref), ...specials.map((s) => Math.abs(s.K))].filter((x) => x > 0);
    return [Math.floor(Math.log10(Math.min(...mags))) - 2, Math.ceil(Math.log10(Math.max(...mags))) + 2];
  }, [a, specials]);

  const [text, setText] = useState(fmt(K, 6));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(fmt(K, 6));
    setBad(false);
  }, [K]);

  const sliderVal = K === 0 ? lmin : Math.min(lmax, Math.max(lmin, Math.log10(Math.abs(K))));
  const commitText = () => {
    const v = Number(text.replace('−', '-'));
    if (!Number.isFinite(v)) {
      setBad(true);
      return;
    }
    setK(sign * Math.abs(v));
  };

  const shown = useMemo(() => {
    const out: { z: Complex; pm: boolean }[] = [];
    for (const z of clRoots) {
      if (z.im < 0) continue;
      out.push({ z, pm: z.im > 0 });
    }
    return out;
  }, [clRoots]);
  const stab = stabilityOf(clRoots, a.scale);
  const stabCls =
    stab === 'Stable'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
      : stab === 'Unstable'
        ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="kslider" className="font-semibold text-slate-800 dark:text-slate-100">
          Gain <span className="font-serif italic">K</span>
        </label>
        <input
          id="kslider"
          type="range"
          min={lmin}
          max={lmax}
          step={0.001}
          value={sliderVal}
          onChange={(e) => setK(sign * Math.pow(10, Number(e.target.value)))}
          className="min-w-[160px] flex-1 accent-sky-600"
          aria-label="Gain K (logarithmic)"
        />
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => e.key === 'Enter' && commitText()}
          className={`w-32 rounded-md border bg-white px-2 py-1 font-mono text-sm tabular-nums dark:bg-slate-950 ${bad ? 'border-rose-500' : 'border-slate-300 dark:border-slate-600'}`}
          aria-label="Gain K value"
        />
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stabCls}`}>{stab}</span>
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10.5px] text-slate-400">
        <span>{sign > 0 ? '' : '−'}10^{lmin}</span>
        <span>log scale{sign < 0 ? ' · complementary locus (K ≤ 0)' : ''}</span>
        <span>{sign > 0 ? '' : '−'}10^{lmax}</span>
      </div>
      {specials.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {specials.map((s, i) => (
            <button key={i} type="button" onClick={() => setK(s.K)} className="rounded-full border border-slate-300 px-2.5 py-0.5 font-mono text-[11px] text-slate-700 hover:border-sky-500 hover:text-sky-700 dark:border-slate-600 dark:text-slate-300 dark:hover:text-sky-300">
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left font-mono text-xs tabular-nums">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-1 pr-3 font-medium">Closed-loop pole</th>
              <th className="py-1 pr-3 font-medium">ζ</th>
              <th className="py-1 pr-3 font-medium">ωn (rad/s)</th>
              <th className="py-1 pr-3 font-medium">%OS</th>
              <th className="py-1 font-medium">Ts 2% (s)</th>
            </tr>
          </thead>
          <tbody className="text-slate-800 dark:text-slate-200">
            {shown.map(({ z, pm }, i) => {
              const m = poleMetrics(z);
              return (
                <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-1 pr-3">{ctext(z, 5, pm)}</td>
                  <td className="py-1 pr-3">{fmt(m.zeta, 4)}</td>
                  <td className="py-1 pr-3">{fmt(m.wn, 4)}</td>
                  <td className="py-1 pr-3">{Number.isNaN(m.os) ? '—' : fmt(m.os, 3)}</td>
                  <td className="py-1">{Number.isNaN(m.ts) ? '—' : fmt(m.ts, 4)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
