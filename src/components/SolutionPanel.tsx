/** Step-by-step KaTeX solution cards. Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan */
import { memo, useState } from 'react';
import type { Block, Step } from '../lib/steps';
import { Rich, TeX } from './Tex';

const toneCls: Record<string, string> = {
  info: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-100',
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100',
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100',
  bad: 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-100',
};

function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case 'p':
      return (
        <p className="my-1.5 leading-relaxed">
          <Rich text={b.text} />
        </p>
      );
    case 'math':
      return <TeX tex={b.tex} block />;
    case 'note':
      return (
        <div className={`my-2 rounded-md border px-3 py-2 text-[13px] leading-relaxed ${toneCls[b.tone]}`}>
          <Rich text={b.text} />
        </div>
      );
    case 'table':
      return (
        <div className="my-2 overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                {b.head.map((h, i) => (
                  <th key={i} className="border-b border-slate-300 px-2 py-1 text-left font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300">
                    <Rich text={h} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i} className="odd:bg-slate-50/70 dark:odd:bg-slate-800/40">
                  {r.map((c, j) => (
                    <td key={j} className="border-b border-slate-100 px-2 py-1 align-top dark:border-slate-800">
                      <Rich text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

const StepCard = memo(function StepCard({ s }: { s: Step }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left" aria-expanded={open}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-sm font-semibold text-white dark:bg-sky-500 dark:text-slate-950">
          {s.num}
        </span>
        <span className="flex-1 font-semibold text-slate-800 dark:text-slate-100">{s.title}</span>
        {!s.applicable && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">Not applicable</span>
        )}
        <span className="text-slate-400">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="border-t border-slate-100 px-4 pb-3 pt-1 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-200">{s.blocks.map((b, i) => <BlockView key={i} b={b} />)}</div>}
    </section>
  );
});

export default function SolutionPanel({ steps, onCopy, stale }: { steps: Step[]; onCopy: () => Promise<boolean>; stale: boolean }) {
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  return (
    <div className={stale ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Step-by-step solution</h2>
        <button
          type="button"
          onClick={async () => {
            setCopied((await onCopy()) ? 'ok' : 'fail');
            setTimeout(() => setCopied('idle'), 1800);
          }}
          className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {copied === 'ok' ? '✓ Copied' : copied === 'fail' ? 'Copy failed' : '⧉ Copy summary'}
        </button>
      </div>
      <div className="space-y-3">{steps.map((s) => <StepCard key={s.id} s={s} />)}</div>
    </div>
  );
}
