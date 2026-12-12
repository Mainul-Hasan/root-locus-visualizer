# Root Locus Calculator & Visualizer

**© 2026 Mohammad Mainul Hasan** — [LinkedIn](https://www.linkedin.com/in/mohammad-mainul-hasan/) · Released under the [MIT License](LICENSE).

### ▶ Live app: **https://root-locus-visualizer.netlify.app/**

An interactive root-locus tool for Control Systems courses: enter G(s)H(s) (or a unity-feedback
closed-loop T(s)) and get the full step-by-step construction rendered with KaTeX, plus a zoomable,
interactive s-plane.

## Use it

Use it online at **https://root-locus-visualizer.netlify.app/**, or open the single-file build
(`npm run build` → `dist/index.html`) in any modern browser — it works offline, no install.

## Features

- Expression entry — `(s + 2) / (s*(s + 4)*(s^2 + 2*s + 5))`, `10(s+1)/(s(s+2)^2)` — or descending-power coefficients, kept in sync
- Open-loop G(s)H(s) or closed-loop T(s) (converted with G = T / (1 − T), shown as Step 0)
- Positive (K ≥ 0) and complementary (K ≤ 0) loci; six classic presets
- Steps: system summary · real-axis loci · asymptotes & centroid · breakaway/break-in (with valid/rejected candidates) ·
  departure/arrival angles (with multiplicity) · symbolic Routh–Hurwitz array, jω crossings and stable gain range
- s-plane: wheel zoom, drag pan, auto-fit, equal aspect, ζ lines, ωn circles, asymptotes, breakaway/jω markers,
  departure/arrival arrows, branch direction arrows, closed-loop poles at K
- Hover/click the locus for an HUD with s, K, ζ, ωn, %OS, Ts and stability; log-scale K slider + numeric box
- Optional pole/zero dragging (conjugates mirrored) with live recomputation
- Export SVG, Copy Summary for lab reports, light/dark mode, edge-case warnings (improper TFs, cancellations, syntax errors)

## Math engine (`src/lib/mathEngine.ts`)

Complex & polynomial arithmetic, Aberth–Ehrlich root finder (deterministic starts, backward-error stopping,
multiplicity detection with derivative refinement), Hungarian assignment for branch tracking and an adaptive
K sweep (log spacing + dense clusters at breakaway/critical gains + bisection wherever a branch would jump).

## Develop

```bash
npm install
npm run dev      # local dev server
npm test         # unit tests (Vitest)
npm run build    # single-file build in dist/index.html
```

Built with React, TypeScript, Vite, Tailwind CSS and KaTeX.

## Deploy

`netlify.toml` configures Netlify: build command `npm run build`, publish directory `dist`.

## License

MIT © 2026 Mohammad Mainul Hasan — see [LICENSE](LICENSE). If you reuse this work, please keep the copyright notice.
