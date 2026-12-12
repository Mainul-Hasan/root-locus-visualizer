/**
 * Root Locus Calculator & Visualizer
 * © Mohammad Mainul Hasan — https://www.linkedin.com/in/mohammad-mainul-hasan/
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import SPlane from './components/SPlane';
import GainPanel from './components/GainPanel';
import SolutionPanel from './components/SolutionPanel';
import { TeX } from './components/Tex';
import { PRESETS } from './lib/presets';
import { ParseError, coeffsToText, parseCoefficients, parseExpression, rationalToExpr } from './lib/parser';
import { Analysis, InputMode, LocusSign, analyze, defaultK, rootsAt } from './lib/rootLocus';
import { Poly, RootGroup, expandGroups, polyFromRoots } from './lib/mathEngine';
import { buildSteps, buildSummary } from './lib/steps';
import { tfTex } from './lib/format';

type Entry = 'expr' | 'coef';
interface FieldError { field: 'expr' | 'num' | 'den'; msg: string; pos?: number }

const LINKEDIN = 'https://www.linkedin.com/in/mohammad-mainul-hasan/';

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-600 dark:bg-slate-800">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          title={o.title}
          onClick={() => onChange(o.v)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition sm:text-[13px] ${value === o.v ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ErrorLine({ e, text }: { e: FieldError; text: string }) {
  return (
    <div className="mt-1.5 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200" role="alert">
      <div className="font-medium">⚠ {e.msg}</div>
      {e.pos !== undefined && text && (
        <pre className="mt-1 overflow-x-auto font-mono text-[11px] leading-tight">
          {text}
          {'\n'}
          {' '.repeat(Math.max(0, e.pos))}^
        </pre>
      )}
    </div>
  );
}

const initialPreset = PRESETS[2];
const initialTf = parseExpression(initialPreset.expr);

export default function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('rl-theme', dark ? 'dark' : 'light');
    } catch {
      /* storage unavailable */
    }
  }, [dark]);

  const [mode, setMode] = useState<InputMode>(initialPreset.mode);
  const [entry, setEntry] = useState<Entry>('expr');
  const [sign, setSign] = useState<LocusSign>(1);
  const [presetId, setPresetId] = useState(initialPreset.id);
  const [exprText, setExprText] = useState(initialPreset.expr);
  const [numText, setNumText] = useState(coeffsToText(initialTf.num));
  const [denText, setDenText] = useState(coeffsToText(initialTf.den));
  const [fieldErr, setFieldErr] = useState<FieldError | null>(null);
  const [tf, setTf] = useState<{ num: Poly; den: Poly }>(initialTf);
  const [sysVersion, setSysVersion] = useState(0);
  const [fitKey, setFitKey] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  const result = useMemo((): { a: Analysis | null; error: string | null } => {
    try {
      return { a: analyze({ num: tf.num, den: tf.den, mode, sign }), error: null };
    } catch (e) {
      return { a: null, error: (e as Error).message };
    }
  }, [tf, mode, sign]);
  const lastGood = useRef<Analysis | null>(result.a);
  if (result.a) lastGood.current = result.a;
  const a = result.a ?? lastGood.current;

  const [K, setK] = useState(() => (result.a ? defaultK(result.a) : 1));
  useEffect(() => {
    if (result.a) setK(defaultK(result.a));
    setFitKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sysVersion, mode, sign]);

  const Keff = a ? (Math.sign(K) === -a.sign && K !== 0 ? -K : K) : K;
  const clRoots = useMemo(() => (a ? rootsAt(a, Keff) : []), [a, Keff]);
  const deferredA = useDeferredValue(a);
  const steps = useMemo(() => (deferredA ? buildSteps(deferredA) : []), [deferredA]);

  const commit = useCallback((r: { num: Poly; den: Poly }, immediate = false) => {
    window.clearTimeout(timer.current);
    const go = () => {
      setTf(r);
      setSysVersion((v) => v + 1);
    };
    if (immediate) go();
    else timer.current = window.setTimeout(go, 250);
  }, []);

  const onExpr = (text: string) => {
    setExprText(text);
    setPresetId('custom');
    try {
      const r = parseExpression(text);
      setFieldErr(null);
      setNumText(coeffsToText(r.num));
      setDenText(coeffsToText(r.den));
      commit(r);
    } catch (e) {
      setFieldErr({ field: 'expr', msg: (e as Error).message, pos: e instanceof ParseError ? e.pos : undefined });
    }
  };

  const onCoef = (which: 'num' | 'den', text: string) => {
    const nt = which === 'num' ? text : numText;
    const dt = which === 'den' ? text : denText;
    if (which === 'num') setNumText(text);
    else setDenText(text);
    setPresetId('custom');
    let num: Poly;
    let den: Poly;
    try {
      num = parseCoefficients(nt);
    } catch (e) {
      setFieldErr({ field: 'num', msg: `Numerator: ${(e as Error).message}`, pos: e instanceof ParseError ? e.pos : undefined });
      return;
    }
    try {
      den = parseCoefficients(dt);
    } catch (e) {
      setFieldErr({ field: 'den', msg: `Denominator: ${(e as Error).message}`, pos: e instanceof ParseError ? e.pos : undefined });
      return;
    }
    setFieldErr(null);
    setExprText(rationalToExpr(num, den));
    commit({ num, den });
  };

  const applyPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    const r = parseExpression(p.expr);
    setPresetId(id);
    setMode(p.mode);
    setExprText(p.expr);
    setNumText(coeffsToText(r.num));
    setDenText(coeffsToText(r.den));
    setFieldErr(null);
    commit(r, true);
  };

  const onDragPZ = useCallback(
    (poles: RootGroup[], zeros: RootGroup[]) => {
      const cur = lastGood.current;
      if (!cur) return;
      const tidy = (p: Poly) => p.map((c) => (Math.abs(c) < 1e-12 ? 0 : Number(c.toPrecision(12))));
      const den = tidy(polyFromRoots(expandGroups(poles)));
      const num = tidy(polyFromRoots(expandGroups(zeros), cur.k0));
      setTf({ num, den });
      setNumText(coeffsToText(num));
      setDenText(coeffsToText(den));
      setExprText(rationalToExpr(num, den));
      setFieldErr(null);
      setPresetId('custom');
    },
    [],
  );

  const copySummary = async () => {
    if (!a) return false;
    const text = buildSummary(a, Keff, clRoots);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  };

  const sysLabel = mode === 'closed' ? 'T(s)' : 'G(s)H(s)';
  const inputCls = 'w-full rounded-md border bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-sm outline-none focus:ring-2 focus:ring-sky-500 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[1680px] items-center gap-3 px-4 py-3">
          <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
            <rect width="32" height="32" rx="7" className="fill-slate-900 dark:fill-sky-500" />
            <path d="M5 16 H27 M16 5 V27" stroke="#94a3b8" strokeWidth="1" />
            <path d="M22 16 C17 16 14 11 12 6 M22 16 C17 16 14 21 12 26" fill="none" stroke="#38bdf8" strokeWidth="2.2" className="dark:stroke-slate-950" />
            <path d="M20 14 l4 4 M24 14 l-4 4" stroke="#fff" strokeWidth="1.8" />
          </svg>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">Root Locus Calculator &amp; Visualizer</h1>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">Step-by-step analytical construction · interactive s-plane · Control Systems</p>
          </div>
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-600"
            aria-label="Toggle dark mode"
            title="Toggle light / dark"
          >
            {dark ? '☀' : '☾'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1680px] px-4 py-4">
        {/* ── Input panel ── */}
        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="System type"
              value={mode}
              onChange={(v) => {
                setMode(v);
                setPresetId('custom');
              }}
              options={[
                { v: 'open', label: 'Open-loop G(s)H(s)' },
                { v: 'closed', label: 'Closed-loop T(s)', title: 'Unity feedback: converts with G = T/(1 − T)' },
              ]}
            />
            <Segmented label="Entry style" value={entry} onChange={setEntry} options={[{ v: 'expr', label: 'Expression' }, { v: 'coef', label: 'Coefficients' }]} />
            <Segmented
              label="Locus type"
              value={sign}
              onChange={setSign}
              options={[
                { v: 1, label: 'K ≥ 0', title: 'Positive (180°) root locus' },
                { v: -1, label: 'K ≤ 0', title: 'Complementary (0°) root locus' },
              ]}
            />
            <select
              value={presetId}
              onChange={(e) => applyPreset(e.target.value)}
              className="ml-auto rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-950"
              aria-label="Preset examples"
            >
              <option value="custom" disabled>
                Preset examples…
              </option>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_minmax(260px,0.8fr)]">
            <div>
              {entry === 'expr' ? (
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {sysLabel} = <span className="font-normal text-slate-400">(use s, + − * / ^, brackets; implicit products like 2s or (s+1)(s+2) work)</span>
                  </span>
                  <input
                    value={exprText}
                    onChange={(e) => onExpr(e.target.value)}
                    spellCheck={false}
                    className={`${inputCls} ${fieldErr?.field === 'expr' ? 'border-rose-500' : 'border-slate-300 dark:border-slate-600'}`}
                    placeholder="(s + 2) / (s*(s + 4)*(s^2 + 2*s + 5))"
                    aria-invalid={fieldErr?.field === 'expr'}
                  />
                </label>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Numerator N(s) <span className="font-normal text-slate-400">— descending powers</span>
                    </span>
                    <input value={numText} onChange={(e) => onCoef('num', e.target.value)} spellCheck={false} className={`${inputCls} ${fieldErr?.field === 'num' ? 'border-rose-500' : 'border-slate-300 dark:border-slate-600'}`} placeholder="1 2" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Denominator D(s) <span className="font-normal text-slate-400">— e.g. 1 6 13 20 0</span>
                    </span>
                    <input value={denText} onChange={(e) => onCoef('den', e.target.value)} spellCheck={false} className={`${inputCls} ${fieldErr?.field === 'den' ? 'border-rose-500' : 'border-slate-300 dark:border-slate-600'}`} placeholder="1 6 13 20 0" />
                  </label>
                </div>
              )}
              {fieldErr && <ErrorLine e={fieldErr} text={fieldErr.field === 'expr' ? exprText : fieldErr.field === 'num' ? numText : denText} />}
              {result.error && !fieldErr && <ErrorLine e={{ field: 'expr', msg: result.error }} text="" />}
              {presetId !== 'custom' && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">💡 {PRESETS.find((p) => p.id === presetId)?.hint}</p>}
            </div>
            <div className="flex min-h-[64px] items-center justify-center overflow-x-auto rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 text-slate-800 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100">
              <TeX tex={`${mode === 'closed' ? 'T(s)' : 'G(s)H(s)'} = ${tfTex(tf.num, tf.den)}`} block />
            </div>
          </div>
        </section>

        {a && (
          <div className="grid gap-4 lg:grid-cols-5">
            {/* ── Left: plot + gain ── */}
            <div className="space-y-4 lg:col-span-3">
              <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-4">
                <SPlane
                  analysis={a}
                  K={Keff}
                  clRoots={clRoots}
                  dark={dark}
                  fitKey={fitKey}
                  onPickK={setK}
                  onDragPZ={onDragPZ}
                  dragDisabledReason={mode === 'closed' ? 'Switch to open-loop input to drag poles and zeros' : undefined}
                />
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                <GainPanel a={a} K={Keff} setK={setK} clRoots={clRoots} />
              </section>
            </div>
            {/* ── Right: solution ── */}
            <aside className="lg:col-span-2 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
              <SolutionPanel steps={steps} onCopy={copySummary} stale={deferredA !== a || !!result.error} />
            </aside>
          </div>
        )}
      </main>

      <footer className="mt-6 border-t border-slate-200 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p>
          © {new Date().getFullYear()} <span className="font-semibold text-slate-700 dark:text-slate-200">Mohammad Mainul Hasan</span> ·{' '}
          <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" className="font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-400">
            LinkedIn
          </a>{' '}
          ·{' '}
          <a href="https://github.com/Mainul-Hasan/root-locus-visualizer" target="_blank" rel="noopener noreferrer" className="font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-400">
            Source on GitHub
          </a>{' '}
          · Released under the MIT License.
        </p>
        <p className="mt-1 text-slate-400">Root Locus Calculator &amp; Visualizer — Aberth–Ehrlich roots, Hungarian branch tracking, KaTeX solutions.</p>
      </footer>
    </div>
  );
}
