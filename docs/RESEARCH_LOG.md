# Research Log — Anti-Jackpot-Splitting Lottery Engine

Running record of engine changes, verification results, and open questions.
Every entry states **what changed, why, and how it was verified**, so future
work can trace any behavior back to a decision. Spec references point to
`CLAUDE.md` §5 (Project Specification).

---

## 2026-07-02 — Engine hardening, statistical test harness, analytics dashboard

### 1. Engine: crypto-only randomness (spec §5 compliance fix)

**File:** `src/lib/generator.js` → `randUnit()`

**Before:** silently fell back to `Math.random()` when
`crypto.getRandomValues` was unavailable.
**After:** throws an error instead. No fallback path exists.

**Why:** spec §5 mandates *"cryptographically secure randomness only"*. The
fallback was dead code in any modern browser, but a silent degradation to a
non-crypto PRNG would invalidate every statistical guarantee the engine makes
without any visible signal. Failing loudly is the only spec-compliant
behavior.

**Verified by:** `generator.test.js` — stubs out `crypto` and asserts the
throw; separately asserts 10k draws land in `[0, 1)` with mean within a 5σ
band of 0.5.

### 2. Engine: batch-level duplicate prevention

**File:** `src/lib/generator.js` → `generateMany()`

**Before:** each row in a batch was drawn independently against the caller's
exclusion set only, so one batch could (with low but nonzero probability)
contain the same combination twice.
**After:** rows produced within a batch are added to a batch-local copy of
the exclusion set before the next row is drawn. The caller's set is never
mutated.

**Why:** the engine's entire purpose is minimizing prize-splitting. A batch
that can hand the player two identical rows would split a prize *with
itself* — a direct contradiction of the core philosophy, trivially cheap to
prevent.

**Verified by:** `generator.test.js` — 30 rows drawn from a 120-combination
space (3/10) must all be unique; a 2/5 game with 8 of 10 combinations
excluded must only ever return the 2 remaining ones, and the input set's size
must be unchanged afterward.

### 3. Statistical test harness (spec §5.2 — previously missing entirely)

**Files:** `src/lib/__tests__/generator.test.js`,
`src/lib/__tests__/stats.test.js`
**Dependency added:** `vitest` (dev-only). Rationale: the project had no test
runner at all; vitest is the zero-config standard for Vite projects and
reuses the existing `vite.config.js` (aliases, plugins). Installed with
`--legacy-peer-deps` because the existing tree already pairs `vite@8` with
`@vitejs/plugin-react@4` (which declares a peer range up to vite 7) — a
pre-existing condition, not introduced here.
**Run with:** `npm test`

**Methodology:** every statistical claim is tested over **10,000 iterations**
(spec requirement). Tolerances are **5σ binomial/normal bands**, so a correct
implementation fails a given check with p ≈ 5.7×10⁻⁷ — failures mean real
bugs, not flake. Where exact math is feasible, enumeration replaces
simulation entirely.

| Test | Method | Result |
|---|---|---|
| `randUnit` bounds + mean | 10k draws, 5σ band | ✅ |
| `randUnit` crypto-only | `crypto` stubbed out → must throw | ✅ |
| Efraimidis–Spirakis, k=1 | exact P(i) = wᵢ/Σw vs 10k empirical | ✅ |
| Efraimidis–Spirakis, k=2 | exact sequential-WR pair probabilities vs 10k empirical | ✅ |
| Zero-weight exclusion | 1k draws never select weight-0 items | ✅ |
| Filter compliance 6/58 | 10k rows × independent re-implementations of every §5 filter (sum window, spread ≥ 23, no 3+ runs, digit < 4, parity/range) — zero relaxation | ✅ |
| Tier weighting direction | per-number frequency: 32+ > 13–31 > 1–12, ratio > 1.5× | ✅ |
| Anti-birthday band | mean 32+ count per row in (3.0, 5.9); uniform baseline is 2.79 | ✅ |
| Unweighted baseline | 10k rows: all-high and all-low both rejected | ✅ |
| Batch uniqueness + exclusion respect | see §2 above | ✅ |
| `sumStats` closed form | exact enumeration of all C(10,6), C(12,5), C(20,3) combos — matches to 9 decimal places (incl. finite population correction) | ✅ |
| `combinations` | known values (C(58,6) = 40,475,358 etc.) | ✅ |

**Result: 18/18 passing** (vitest 4.1.9, Node 24). The harness doubles as the
spec's *"verification loop"*: any future edit to `generator.js` or `stats.js`
must keep these green, and new constraints must add a matching test.

**Design note:** the compliance tests re-implement each filter independently
inside the test file rather than importing the engine's `passesFilters` —
the harness is a second opinion, not a mirror.

### 4. Analytics dashboard (new feature)

**New folder:** `src/modules/dashboard/` —
`DashboardModule.jsx` (container), `dashboardCalculations.js` (pure metric
functions), `KpiRow.jsx`, `TierDistributionChart.jsx`, `SumWindowChart.jsx`,
`GeneratedFrequencyChart.jsx`, `MatchDistributionChart.jsx`, `chartTheme.js`.

**What it shows** (new "Dashboard" tab, between Generate and Excluded):

- **KPI row** — picks generated, mean sum vs theoretical μ and acceptance
  window, average spread vs the 40% floor, share of 32+ numbers vs uniform
  baseline, draws fed, relaxed-row count.
- **Weight-tier distribution** — share of generated numbers per spec tier
  (1–12 / 13–31 / 32+) against a uniform-game baseline: the anti-birthday
  shift, made visible.
- **Sum distribution** — histogram of generated sums with μ−1.5σ / μ /
  μ+2.75σ reference lines: every sum must sit inside the window.
- **Number frequency** — per-number share of generated picks (bars) overlaid
  with per-number share in fed historical draws (line), when data is fed.
- **Backtest** — every generated row scored against every fed draw;
  distribution of match counts (0…pick) and best match found.

**Data flow changes:**

- `src/lib/storage.js` — new persisted **generation history**
  (`lotto-generation-history:<pick>-<max>`, capped at `HISTORY_LIMIT = 1000`
  entries, validated on load like the exclusion list). Each entry:
  `{ ts, picks, relaxed }`.
- `src/App.jsx` — appends every generated batch to the history; lifts the
  fed-draws state out of the Reports tab so **one uploaded file feeds both
  Reports and Dashboard**; adds the Dashboard tab (lazy-loaded, wide layout).
- `src/modules/reports/ReportsModule.jsx` — now controlled: receives
  `draws`/`fileName`/`onDrawsChange` from App instead of holding them
  locally. No behavioral change inside the Reports tab itself.

**Chart palette** (validated with the dataviz six-checks validator against
the app's dark surface `#0d1322` — lightness band, chroma floor, CVD
ΔE 57.8, ≥3:1 contrast, all pass):

| Role | Hex | Meaning |
|---|---|---|
| series-generated | `#6366f1` | generated picks (matches app accent) |
| series-baseline | `#0d9488` | uniform/theoretical baseline |
| series-historical | `#d97706` | fed historical draws |

Colors follow the entity, never the rank; two-series charts carry a legend;
dashed strokes are used only for threshold reference lines (the filter
bounds), never for gridlines.

### 5. Verification of this session's work

- `npm test` → **18/18 pass**.
- `npm run build` → production build succeeds; dashboard is its own lazy
  chunk (32.9 kB, 9.7 kB gzip).
- Dev server boot + HTTP smoke test → app shell and all modified modules
  transform and serve without errors.

### Known limitations / open questions for future research

1. **Filter-relaxation ladder kept (deliberate).** `generatePick` drops
   filters in order (digit → spread → consecutive → sum) after 1000 failed
   attempts per stage. Strictly read, spec §5 calls the criteria
   *"strict rejection"*; the ladder exists so small/custom games (where the
   constraints can be unsatisfiable) still produce output, and every
   relaxation is reported to the UI and recorded per-row in the history
   (`relaxed`). For standard 6/42–6/58 games the harness proves relaxation
   never triggers (10k rows, zero relaxed). **Open question:** should custom
   games hard-fail instead? Decision deferred to the project owner.
2. **Parity/range filters are never relaxed** — all-even/all-odd/all-low
   rejection sits outside the ladder. Intentional, mirrors pre-existing
   behavior.
3. **Fed draws are session-only** — uploads are not persisted to
   localStorage (files can be large; re-upload is cheap). Generation history
   *is* persisted. Revisit if draw datasets grow.
4. **History cap = 1000 rows per game** — oldest entries are dropped first.
   Statistical displays remain valid but are then a moving window, not
   all-time.
5. **No table-view twins for charts yet** — values are reachable via
   tooltips and KPIs; a full accessible table view per chart is future work.
6. **Uniform baseline, not E–S-exact expectation** — the tier chart compares
   against a uniform game because exact first-order inclusion probabilities
   under weighted sampling *plus* rejection filters have no closed form. A
   Monte-Carlo-derived expected band could replace it later.

---

## 2026-07-02 (later) — Pick scorecard, dashboard regenerate, plain-language copy

### 1. Split-risk score per generated set (new)

**Files:** `src/modules/dashboard/dashboardCalculations.js` → `scoreRow()`,
`getLatestBatch()`; new `src/modules/dashboard/BatchScorecard.jsx`.

The dashboard now scores every set in the **latest batch** 0–100 with a
verdict (Excellent ≥ 80, Good ≥ 60, Fair ≥ 40, else Weak) and a plain-language
reason line.

**What the score means — and deliberately does not mean:** spec §5 states the
tool never predicts outcomes, so the score does **not** rate winning chances
(every combination is equally likely, and the UI says so verbatim). It rates
*split risk*: how well a set avoids numbers and shapes human players commonly
choose. Formula (fixed weights, documented so future work can recalibrate):

| Component | Points | Definition |
|---|---|---|
| Crowd avoidance | 55 | share of numbers past the birthday range (> 31); games with max < 32 use the upper half (> ⌊max/2⌋) instead |
| Spread margin | 15 | linear from the 40% filter floor up to the max possible spread |
| Rule compliance | 30 | −10 per filter the generator had to relax for that row |

**Why these weights:** crowd avoidance dominates because birthday-range
avoidance is the spec's primary anti-split mechanism (weights 0.18/0.40/1.00);
compliance is second because a relaxed row bypassed a strict criterion;
spread is a minor tiebreaker. The weights are a presentation-layer heuristic,
not an engine constraint — changing them cannot affect generation.

**Verified by:** `src/modules/dashboard/__tests__/dashboardCalculations.test.js` —
score bounds, monotonicity in beyond-birthday count, exact −10-per-relaxation
penalty, band labels, small-game (max < 32) rule, latest-batch selection,
exact match-count fixture, tier shares summing to 100%.

### 2. Regenerate from the dashboard (new)

**Files:** `src/modules/dashboard/DashboardModule.jsx`, `src/App.jsx`.

"Generate new picks" button in the dashboard header reuses the *same*
`handleGenerate` as the Generate tab (same set count, toggles, and exclusion
settings — one code path, no drift). New batches append to history and every
chart, KPI, and the scorecard recompute immediately. The Generate tab's
results list updates too, since both views share App state.

### 3. Plain-language copy pass (all dashboard surfaces)

**Files:** all `src/modules/dashboard/*.jsx`.

Rewritten for a non-technical reader: no σ/μ jargon in labels (the acceptance
window is "the healthy zone", spread is "number spacing", tier avoidance is
"beyond birthdays" / "dodging the crowd"). A permanent honesty note sits at
the top of the dashboard: *every draw is pure chance, no number is ever
"due", there is no lucky time to play* — answering the natural user question
("when is the best time to pick?") truthfully inside the product. Empty
states follow the what + why + how-to-start pattern.

### 4. Tooling note

`@vitejs/plugin-react` was upgraded 4.x → 6.x (project owner change),
resolving the Vite 8 peer mismatch recorded in the previous entry — the
`jsx` build warnings are gone and installs no longer need
`--legacy-peer-deps`.

### 5. Verification of this session's work

- `npm test` → **27/27 pass** (harness grew from 18 to 27 tests).
- `npm run build` → clean, no warnings; dashboard chunk 36.9 kB (11.3 kB gzip).

### Open questions added

7. **Score calibration** — the 55/15/30 weights are heuristic. With enough
   fed draw data plus published "popular numbers played" datasets (if a
   source is ever found), the crowd-avoidance component could be fit to real
   player-behavior distributions instead of the birthday proxy.

---

## 2026-07-02 (later still) — Scores on Generate tab, winner-column support, draw analysis

### 1. Split-risk score moved to the shared layer and shown on Generate

**Files:** new `src/lib/scoring.js` (moved verbatim from
`dashboardCalculations.js` — now used by two features, so it lives in `lib/`);
new shared `src/components/score-badge.jsx`;
`src/components/tabs/generate-tab.jsx` now shows the score badge on every
result row, next to Copy/Exclude, so users see quality before copying.
Scoring tests moved to `src/lib/__tests__/scoring.test.js` unchanged.

### 2. Winner-column parsing (new data format capability)

**File:** `src/lib/parsing.js` → `parseDrawsFromText` now returns
`{ draws, winners, skipped, hasWinnerData }`.

**Format contract:** a draw line is `pick` numbers, optionally followed by
**one** trailing winner count — `01-42-23-26-46-32 0` means that draw had 0
jackpot winners (rollover); `… 2` means 2 winners. Lines without the column
parse as before (`winners: null` = unknown, never treated as zero).
Safeguards: the trailing token must be 0–9999 to be read as a winner count;
otherwise the lenient legacy path applies (out-of-range junk like draw IDs is
ignored). One behavioral improvement: junk characters now become separators
instead of being deleted, so `23.26` reads as 23 and 26 — under the old
cleaner it fused into `2326` and the line was skipped.
`parseCombosFromText` (exclusion import) keeps its old contract.

**Why winner counts matter (answer to the project owner's question):** yes —
this is the most on-thesis data the tool can consume. The engine's premise is
that crowd-like combinations split prizes; winner counts per draw are the
only real-world observable that can test that premise directly.

### 3. Draw analysis card (new dashboard section)

**Files:** `src/modules/dashboard/DrawAnalysisCard.jsx`,
`dashboardCalculations.js` → `getDrawScoreAnalysis()`.

Every fed draw's winning combination is scored with the same 0–100
split-risk score as generated picks. Two modes, controlled by a
**"Use winner counts" toggle** (shown only when the file has winner data;
defaults on):

- **Winners on:** draws are bucketed into crowd-like (score < 60) vs
  uncommon (score ≥ 60); the card compares average winners per draw and
  jackpot-hit share per bucket, with an auto-written plain-language
  conclusion. When the data supports the thesis it says so; when it doesn't
  (small samples), the card says that too rather than overclaiming.
- **Winners off / absent:** distribution of winning-combination scores by
  band, with honest framing ("low-scoring draws prove crowd numbers get
  drawn too — the score only changes who you'd share with").

Data flow: `winners` runs parallel to `draws` (same index), lifted through
App state; Reports ignores it, Dashboard consumes it. Demo data carries no
winner info by design (kept honest).

**Verified by:** `src/lib/__tests__/parsing.test.js` (the exact
user-documented line format incl. `0` rollovers, dot separators, legacy
junk-ID lines, comment headers) and bucket/average fixtures in
`dashboardCalculations.test.js` (null = unknown, never zero).

### 4. Verification

- `npm test` → **37/37 pass** (harness: 27 → 37).
- `npm run build` → clean.

### Open questions added

8. **Bucket threshold (score 60)** for crowd-like vs uncommon is the Good/Fair
   boundary — revisit once enough winner-annotated draws accumulate to fit
   the threshold empirically (e.g., maximize winner-count separation).

---

## 2026-07-02 (fix) — Winner detection for real-world export files

**Problem reported:** the "Use winner counts" toggle never appeared. Root
cause: the parser only recognized the bare documented shape (`pick` numbers +
optional trailing count). Real lottery exports carry extra columns — game
label, draw date, jackpot amount — so those lines fell into the lenient
fallback and the winner count was silently discarded.

### 1. Combo-group parsing layer (`src/lib/parsing.js`)

A line containing exactly **one** run of `pick` numbers joined by dashes/dots
(standard combination notation, e.g. `01-42-23-26-46-32`) is now parsed from
that group; the winner count is the **last whitespace-separated field** when
it is a bare integer 0–9999. Dates (`09/15/2024`) and amounts
(`49,500,000.00`) can't collide: slashes and commas are not join characters,
and an amount's decimal tail (`000.00`) is a 2-number group, below any real
`pick`. Ordering matters and is deliberate: the combo-group check runs
**before** the token-count paths, so a leading row index can't be absorbed as
a number and the last drawn number can't be misread as a winner count
(`17 01-42-23-26-46-32` was previously parsed wrong). Lines with two
combination groups are ambiguous → skipped. Fully-space-separated lines with
a leading index (`17 1 42 23 26 46 32`) remain inherently ambiguous with the
"numbers + count" contract and parse per the documented format.

### 2. Detection made visible (UI)

- Reports upload chip now permanently shows `winner counts found` /
  `no winner column` next to the draw count — feedback at the moment of upload.
- The dashboard's "Use winner counts" toggle is now **always visible** when
  draws are loaded; without winner data it renders disabled with the hint
  "no winner column detected in your file" instead of vanishing (the
  invisible toggle was indistinguishable from a missing feature).

### 3. Verification

- New tests: PCSO-style rows (game/combo/date/jackpot/winners), jackpot-amount
  last column not misread, leading row index not misread, ambiguous
  double-combo lines skipped. `npm test` → **41/41 pass**; build clean.

---

## 2026-09-27 — Calibrated crowd model, arithmetic-pattern filter, UI redesign

Closes open questions **7** (score calibration) and **8** (bucket threshold)
with a model fitted to real data, and closes a generator hole the data exposed.

### 1. Crowd score recalibrated on 3,086 real draws (`src/lib/scoring.js`)

**Before:** heuristic 55/15/30 points (share of numbers > 31, spread margin,
−10 per relaxed filter). Uncalibrated, and demonstrably wrong: it rated the
most-shared combination on record, 09·18·27·36·45·54 (433 jackpot winners),
**68 / "Good"**.

**Method.** Poisson regression of jackpot winner counts on the winning
combination's features — the log-linear combination-preference approach of
Baker & McHale (JRSS A 2011, 174(4):1071–1086). For draw *d*:
`winners_d ~ Poisson(λ_d)`, `log λ_d = α_game + β·B_d + γ·[B_d = pick]`,
`B_d` = numbers in 1–31. Ticket sales vary by draw (rollovers) but are
independent of the random winning combination, so β and γ stay consistent;
Poisson standard errors are backed by a within-game permutation test.
Evenly spaced draws are excluded from the fit (handled by §2).

**Data:** the project owner's PCSO files `6-55.txt` (1,572 draws, 75
winners, excl. the 433-winner draw) and `6-58.txt` (1,514 draws, 64 winners).
Both are gitignored personal data. Reproduce with:
`node scripts/calibrate-crowd-model.mjs 6/55=6-55.txt 6/58=6-58.txt`

| Term | Estimate | Rate ratio | Permutation p |
|---|---|---|---|
| β — per birthday-range number | 0.487 ± 0.098 | ×1.63 | ≤ 0.002 |
| γ — every number in 1–31 | 1.404 ± 0.294 | ×4.07 | ≤ 0.018 |

Adding γ improves the log-likelihood by 11.2 (LR 22.4, 1 df). Mean winners
per draw by birthday count (6/58): B ≤ 5 → 0.00–0.07; **B = 6 → 0.64**, i.e.
the effect is a gradient plus a jump for all-birthday tickets. Features tested
and **not** significant (|z| < 2): contains 7, consecutive pairs, multiples of
5, max shared last digit, spread, odd count, month numbers 1–12 vs 13–31
(z = 1.8). They are not scored.

**New score:** `100 × P(a random combination is more crowded)`, ties half,
computed **exactly** from the hypergeometric distribution of B (BigInt
binomials). Popularity rises strictly with B, so this is a mid-rank
percentile: a uniformly random combination averages 50. Evenly spaced
combinations score 0 (433 co-winners vs ≤ 10 in every other recorded draw).
`relaxed` now only feeds the explanation: identical combinations carry
identical split risk however they were generated.

6/58 score levels: B=0 → 100, 1 → 96, 2 → 83, 3 → 57, 4 → 27, 5 → 7, 6 → 1.
Crowd index (popularity vs average combination): 0.15× … 11.4×.
Generated picks (6/58, all filters) average **81**; random ones 50.

**Verified by** `src/lib/__tests__/scoring.test.js`: exact percentile vs full
enumeration of all 658,008 5/40 combinations; crowd index averages exactly 1
over that enumeration; 10k uniform draws average 50 (5σ band); 10k generated
rows average > 70; fitted rate ratios; 433-draw → 0; small games → 50.
Real-data check in the dashboard: the 1,515 loaded 6/58 winning combinations
average a score of exactly 50, and crowd-like (< 60) winners average 0.05
co-winners vs 0.02 for uncommon (≥ 60) — the split effect, confirmed.

### 2. Generator: arithmetic-pattern filter (`src/lib/patterns.js`, `generator.js`)

**Hole:** 09·18·27·36·45·54 passed every existing filter (sum 189 inside
[112, 270] for 6/55, spread 45, distinct last digits, mixed parity).

**New strict filter** — reject when the longest evenly spaced subset has
≥ max(4, pick − 1) numbers (6/58: 5+). Adds a rejection; relaxes nothing in
CLAUDE.md §5. Cost: ≈ 0.05% of 6/58 combinations. It drops **last** in the
relaxation ladder (digit → spread → consecutive → sum → pattern).

**Verified by:** `patterns.test.js` (433-draw fixture, interleaved
progressions, brute-force subset cross-check on 2,000 random combinations);
`generator.test.js` — the 10k 6/58 compliance run now also checks patterns
(independent subset re-implementation), and a 10k 4/12 run proves the filter
is exercised: 73.3 patterned rows expected without it (3 of 409 survivors, computed exactly by
enumerating the survivors of the other filters), 0 observed, never relaxed.

### 3. Spec note — tier weights vs the data

The fitted per-number rate ratio (×1.63 for any 1–31 number) sits between the
spec's 13–31 ratio (1.00/0.40 = 2.5) and is far below its 1–12 ratio
(1.00/0.18 ≈ 5.6); months-vs-days was not significant. The weights are a
locked spec constraint and were **not** changed — recorded for the owner.

### 4. UI redesign (all components)

One neutral palette plus a single accent (presets Slate / Blue / Teal; mode
Light / Dark / System, default Dark per BRIEF), Inter instead of all-monospace,
no gradients or glows, token-only colors (every hardcoded white/slate/indigo/
green/red class removed). Balls: accent fill = 32+ (rarely played), neutral =
1–31 — color now carries meaning. Charts use the dataviz reference palette
(blue = your picks, orange = real draws, gray = uniform baseline; validated
for CVD separation and ≥ 3:1 contrast on both card surfaces), text in text
tokens, colors via CSS variables so charts follow the theme. Chart theme moved
to `src/lib/chartTheme.jsx` (shared by Dashboard and Reports).
Verified in Edge (headless) at 1400px and 390px, light and dark: no console
errors; Reports/Dashboard (and recharts) still load lazily.

### 5. Verification

- `npm test` → **54/54 pass** (41 → 54).
- `npm run build` → clean.

### Open questions added

9. **Pattern threshold** — "all or all but one evenly spaced" is anchored on
   one extreme event. Ticket-slip geometry (rows, columns, diagonals of the
   PCSO slip) is the other classic popular pattern (Henze & Riedwyl 1998) and
   is not modeled; it needs the slip layout.
10. **Expected jackpot share** — with λ̄ = mean winners per draw (0.048 /
    0.042), the expected share of a win is (1 − e^(−λ̄·r))/(λ̄·r) for crowd
    index r. Not surfaced yet; it would turn the score into a peso EV figure.

---

## 2026-12-04 — What the crowd score is worth: expected jackpot share

Closes open question **10**. Built test-first; the screen design was approved
by the project owner before any screen code.

### 1. Expected share of the jackpot (`src/lib/scoring.js`, `src/lib/presets.js`)

**Before:** the 0–100 score was a rank only; nothing said what 83 vs 96 is
worth.
**After:** `expectedJackpotShare()` returns the expected share of the jackpot a
ticket keeps if it wins. The other holders of the winning ticket number
K ~ Poisson(m), m = jackpot winners per draw × crowd index, and the jackpot is
split evenly, so E[1/(1+K)] = (1 − e^(−m))/m. `null` for games without winner
data and for evenly spaced tickets (off the crowd model's scale).

**Data** — `jackpotWinnersPerDraw` on the presets, from the owner's current
files, evenly spaced draws left out as in the fit:

| Game | Winners / draws | Per draw |
|---|---|---|
| 6/58 | 62 / 1,556 | 0.0398 |
| 6/55 | 75 / 1,572 | 0.0477 |

6/49, 6/45, 6/42 and Custom have no winner data; the figure is hidden there.

**6/58, average draw:**

| Numbers in 1–31 | Score | Crowd index | Keeps if it wins |
|---|---|---|---|
| 0 | 100 | 0.15× | 99.70% |
| 1 | 96 | 0.24× | 99.52% |
| 2 | 83 | 0.40× | 99.21% |
| 3 | 57 | 0.65× | 98.72% |
| 4 | 27 | 1.06× | 97.92% |
| 5 | 7 | 1.73× | 96.63% |
| 6 | 1 | 11.44× | 80.31% |

An average ticket keeps 98.03%. Reading: the score is a rank, not money. From
83 to 100 adds half a percent; the losses sit at the bottom (all six in 1–31,
and evenly spaced tickets: 433 winners got 0.23% each).

**Verified by** `scoring.test.js`: closed form vs the Poisson series term by
term to 12 decimals (m = 1e-9 … 10); 10k simulated splits per m ∈ {0.45, 2}
with crypto RNG, inside 5σ; 6/58 values pinned from an independent
computation (existing `crowdIndex` + the series); strictly decreasing with
birthday count and within (0, 1]; `null` cases; only 6/58 and 6/55 carry a
rate. `parsing.test.js`: `parsePesoAmount` accepts grouped amounts with or
without ₱ and rejects empty, negative, zero, exponent, suffix ("49.5M") and
overflowing input. `npm test` → **62/62** (54 → 62); build clean.

### 2. Generate tab and How it works (UI)

- Settings: optional **Current jackpot** box (₱ prefix) on 6/58 and 6/55 only;
  unreadable text swaps the hint to "Type the amount in pesos, e.g.
  49,500,000."; not persisted, cleared on game switch.
- Each row, under the score: **Keeps 99.2%**, plus **≈ ₱49.1M** once a jackpot
  is typed (compact PHP format).
- Under the list: one line explaining Keeps (average draw, before any tax).
- How it works → The crowd score: a new paragraph on what the score is worth.

**Checked in Chrome** (dev server, 1920 px wide, light theme): on 6/58 every
row's Keeps matched its birthday count and every ₱ figure matched the expected
value for a ₱49.5M jackpot; "50M" swapped the hint and hid the ₱ figures; 6/49
hid the box, figures and note; 6/55 showed them; switching games cleared the
box; no console errors after a reload.

### 3. Crowd model re-fit check

Re-ran `scripts/calibrate-crowd-model.mjs` on the current files: β = 0.523 ±
0.100 (×1.69), γ = 1.352 ± 0.295 (×3.87) vs the shipped 0.49 / 1.40, inside one
standard error. Constants unchanged.

**Data note for the owner:** `6-58.txt` changed since the 2026-09-27 fit (then
1,514 draws and 64 winners; now 1,556 and 62). More draws with fewer winners
means earlier rows changed; worth a check against PCSO's records.

### As built

- Matches the approved design. Not checked at phone width or in dark mode in
  the browser; both rely only on the existing responsive layout and theme
  tokens.
- UI strings stay inline: the app is English-only (BRIEF §12) and every
  component does the same.
- Later: the Dashboard scorecard still shows only the score.

### Open questions added

11. **Average-draw figures understate big-jackpot splits.** Rollover jackpots
    draw more players, so splits are likelier exactly when the prize is
    biggest. Modelling winners per draw against jackpot size needs jackpot
    amounts per draw; the current files carry only numbers and winner counts.

---

## 2026-12-04 — Remember loaded draws

Built test-first; the owner approved the plan, the card wording and the
bad-file behaviour before any code.

### 1. Saved draws per game (`src/lib/storage.js`, `src/App.jsx`)

**Before:** draws loaded on Reports (a file or demo data) lived only in
memory; a reload or a game switch dropped them, so Reports and Dashboard
needed the file again.
**After:** `loadDraws` / `saveDraws` keep them per game under
`lotto-loaded-draws:{pick}-{max}` as `{ fileName, draws, winners }` (BRIEF §8).
A game switch loads that game's record; the handler that loads, replaces or
clears draws saves them, never an effect. A record loads all or nothing.

### 2. Reports upload card (UI)

- The description ends with "Loaded draws stay saved in this browser for this
  game until you press Clear."
- A file with no valid draws now only shows the error, naming the file; the
  loaded draws, their saved copy and any report on screen stay. Before, it
  cleared them, which would now also have erased the saved copy.

**Verified by** `storage.test.js` (20 tests, in-memory storage stub): round
trips with winner counts and for demo data without; games kept apart; a
cleared record loads empty; 13 damaged records (a number above the max or 0,
five numbers, a repeat, a number as text or fractional, misaligned, negative
or fractional winner counts, wrong field types, a bare list) and unreadable
JSON all load as no draws; a refused write logs and doesn't throw. No engine
code changed, so the §5 10k-iteration harness is unchanged. `npm test` →
**82/82** (62 → 82); build clean.

**Checked in Chrome** (dev server, 1568 px wide, light theme): a made-up
3-draw file with winner counts survived reloads on Reports and Dashboard; a
made-up `results.csv` with no draws showed "No valid 6-number draws between 1
and 58 found in results.csv." while the chip, the 5 charts and the saved copy
stayed; 6/42 started empty, kept its demo data (30 draws) across a reload, and
6/58 got its file back on switching; 6/58 demo data (40 draws) survived a
reload; Clear left an empty record and an empty card after a reload; no
console errors after a reload. The site's storage was restored afterwards.

### As built

- Matches the approved plan and design. Not checked at phone width or in dark
  mode; the change is one sentence in existing styles.
- The record holds the parsed draws, not the file; nothing leaves the browser.
- If the browser refuses to save (storage full, private mode), the draws work
  for the visit but aren't remembered, per BRIEF §9.

### Findings (not fixed here)

- **On the dev server, a reload wipes the open game's excluded combos.** Seen
  twice on 6/58: a stored combo read `[]` after a dev reload, while the
  production build (`vite preview`) kept it. Likely cause: `React.StrictMode`
  runs mount effects twice in dev, and the save effects in `App.jsx` write the
  empty starting state before the second load reads it. History and settings
  use the same pattern, so they likely behave the same (not checked). The
  published site is unaffected, but dev-server checks of those lists mislead.
- **BRIEF §8 doesn't list `lotto-generation-history:{key}`,** which the code
  has stored since the dashboard was added.

---

## 2026-12-04 — Keep stored data on a dev reload

Fixes both findings above; the owner chose to fix them.

### 1. Save only after the game's data is loaded (`src/App.jsx`)

**Before:** the save effects for excluded combos, history and settings ran on
mount with the empty starting state. In dev, `React.StrictMode` runs mount
effects twice, so the second load read what the first pass had just written:
a reload on the dev server wiped the open game's lists. A game switch also
briefly wrote one game's data under the other's key before correcting it.
**After:** `loadedGameKey` records which game's data is in state, and the save
effects skip until it matches the selected game (BRIEF §8).

**Verified by** Chrome on the dev server (StrictMode on): a stored 6/58 combo,
settings (recent, 77) and a history entry survived a reload, where before the
fix the combo read `[]`; switching to 6/42 kept its own stored combo and left
6/58's untouched; Generate + Exclude still saved (2 combos, 6 history entries)
and both survived a second reload; no console errors after a reload. The
site's storage was restored afterwards. `npm test` → 82/82; build clean. No
automated test: rendering `App` needs jsdom and Testing Library, which the
project doesn't have.

### 2. BRIEF §8 lists `lotto-generation-history:{key}` (49dc103)

---

## 2026-12-04 — No Weak tickets

The owner approved the rule (BRIEF §5, CLAUDE.md §5), the drop order and the
wording before any code. Built test-first.

### 1. Birthday-range limit (`src/lib/generator.js`, `src/lib/scoring.js`)

**Before:** birthday weights only nudged picks toward 32+; with Avoid birthday
range on, 4.1% of 6/58 tickets still had 4+ numbers from 1–31 (Weak), and
more on the smaller games.
**After:** with the toggle on, a ticket with 4+ numbers from 1–31 is rejected
(`exceedsBirthdayLimit`). The limit drops first in the cascade, so on a game
that can't meet it only this rule goes. Where a game has too few numbers above
31 (`canMeetBirthdayLimit`, e.g. Custom 6/30) it starts out dropped; without
that, each such ticket first burned the 1,000-attempt budget (≈60 ms).

Share of tickets the rule turns away (10,000 generated per game with the
toggle on, measured before the change):

| Game | 4+ numbers from 1–31 |
|---|---|
| 6/58 | 4.1% |
| 6/55 | 7.0% |
| 6/49 | 13.6% |
| 6/45 | 22.8% |
| 6/42 | 34.7% |
| Custom 6/30 | 100% (limit dropped) |

**Verified by** `generator.test.js`: 10k 6/58 rows all within the limit and
every other §5 check, against an exact 4.43% from the tiered sampler alone
(successive-sampling computation; a 10k sampler run sits inside 5σ of it);
10k rows with the toggle off still give ≈36% such tickets and never report the
limit; 10k Custom 6/30 rows drop only the limit and pass every other filter.
`scoring.test.js`: known answers at 3 vs 4 numbers and at the 31/32 boundary;
on 6/58 the limit matches the Weak band for 0–6 numbers from 1–31;
`canMeetBirthdayLimit` for 6/58, 6/34, 6/33, 6/30 and 3/20. `npm test` →
**96/96** (82 → 96); build clean.

### 2. Generate tab and How it works (UI)

- Toggle hint: "Favors 32+ and rejects tickets with 4+ numbers from 1–31."
- Banner name when dropped: "birthday-range limit".
- How it works → Avoid birthday range: "Any ticket with 4 or more numbers from
  1–31 is also rejected; on Ultra Lotto 6/58 those are exactly the tickets
  scored Weak."

**Checked in Chrome** (dev server): 50 tickets on 6/58 and 50 on 6/42, each
with at most 3 numbers from 1–31 and nothing relaxed; Custom 6/30 relaxed only
the limit and the banner read "Filters relaxed: birthday-range limit."; the new
hint and How it works sentence showed; no console errors. The site's storage
was restored afterwards.

### As built

- Matches the approved plan and wording, plus the up-front drop for games that
  can't meet the limit (found when the 6/30 test timed out).
- The test suite now takes ≈16 s (was ≈8 s), from the new 10k runs.
- Not checked at phone width or in dark mode: text-only changes in existing
  styles. The layout screenshot timed out in Chrome and was skipped.
- Later: the relaxed banner's generic advice ("try reducing your exclusion list
  or loosening the toggles") doesn't say why on a game like 6/30, which has no
  numbers above 31.

---

## 2026-12-05 — Check your own numbers

The owner approved the plan, the Check tab layout and the rule lines (ASCII
mockups) before any code. Built test-first.

### 1. The generator's rules in one place (`src/lib/rules.js`, cc6c4fc)

**Before:** the sum-window, parity, low/high, spread, ending-digit and run
checks sat inline in `generator.js`.
**After:** they live in `rules.js`, unchanged, and the generator calls them.
The Check tab uses the same checks, so a ticket can't pass one and fail the
other. The test oracles moved to `src/lib/__tests__/ruleOracles.js`, shared by
both harnesses.

**Verified by** the existing 10k-row generator harness, unchanged: 96/96
before and after the move.

### 2. Rules a ticket breaks (`findBrokenRules`, c36cb7f)

Lists the rules a ticket breaks, each with the figures its message needs,
judged as Generate judges with both switches on (BRIEF §5): all-high tickets
pass, the birthday-range limit is skipped where a game can't meet it, and the
excluded set isn't checked.

Share of random 6/58 tickets that break each rule (10,000 uniform tickets,
crypto RNG, one run while planning):

| Rule | Share |
|---|---|
| 4+ numbers from 1–31 | 41.2% |
| Sum outside 119–284 | 7.2% |
| 3+ in a row | 3.9% |
| Span below 23 | 2.8% |
| All even or all odd | 2.5% |
| All 29 or lower | 1.2% |
| 4+ ending in one digit | 0.4% |
| 5+ evenly spaced | 0.03% |

**Verified by** `rules.test.js` (19 tests): known answers at every boundary on
6/58 (sums 118/119 and 284/285, span 22/23, 3 vs 4 numbers from 1–31, 3 vs 4
ending in one digit, 2 vs 3 in a row with the longest run named, 4 vs 5 evenly
spaced, all even, all odd, all low; all high passes); Custom 6/30 never flags
the limit; the order numbers are typed in doesn't matter. 10k generated 6/58
tickets break no rule. 10k random 6/58 tickets and 10k random 5/20 tickets
agree with the independent oracles on every rule (5/20 exercises the evenly
spaced rule, which is rare on 6/58, and can't meet the limit, so it never shows
there). The all-even, all-odd, all-low and 4+-from-1–31 shares sit within 5σ of
their exact values (1.17%, 1.17%, 1.17%, 40.4%). `npm test` → **115/115**
(96 → 115); build clean.

### 3. Check tab (UI, 1abcac5)

- A new tab after Generate (BRIEF §6.5): type or paste tickets, one per line,
  re-checked as you type; the hint counts lines it can't read.
- Each ticket gets Generate's row (now `src/components/ticket-row.jsx`, shared)
  without the copy and exclude buttons, plus one line per broken rule, or
  "✓ Passes every rule".
- The jackpot box (`src/components/jackpot-field.jsx`) is shared too: one
  value for both tabs.

**Checked in Chrome** (dev server, 1920 px wide, light theme; phone width in a
360 px frame): on 6/58 the three mockup tickets showed exactly the mockup's
figures and lines (1 Weak, Keeps 80.3%, ≈ ₱39.8M; 83 Excellent, 99.2%,
≈ ₱49.1M; 57 Fair, 98.7%, ≈ ₱48.9M), and a 3-number line read "1 line
skipped: each ticket needs 6 different numbers from 1–58."; every other rule
line showed on a ticket made for it, and the evenly spaced ticket scored 0
with Keeps hidden. A jackpot typed on Check showed on Generate, and "50M"
typed on Generate swapped the hint on Check and hid the ₱ figures. On 6/42
the same 11 lines re-read as 2 tickets and 9 skipped lines, with no jackpot
box or Keeps; 6/55 showed both, with its own sum window (113–269); switching
game cleared the jackpot. Generate still showed 5 rows with copy, exclude,
Keeps and ₱, and no rule lines. No console errors after a reload. The site's
storage was restored afterwards.

### As built

- Matches the approved plan and mockups.
- BRIEF §6 now lists every tab, Dashboard included (it was missing); Excluded,
  Reports and How it works moved to §6.6–6.8.
- Typed tickets aren't saved across reloads, as planned.
- Not checked in dark mode: the tab uses existing tokens only, and the ✕
  marks use `--warning`, which both modes set.
- Below about 358 px of layout width the sixth ball wraps to a second line, on
  Generate as on Check (the shared row). Seen in the frame, whose desktop
  scrollbar left 350 px; at 360 px all six fit.

### Findings (not fixed here)

- **The paste parser is quiet about two kinds of line,** which shows more on
  Check than on Excluded: a line starting with a letter ("Ticket 1: 03 07 …")
  is ignored without counting as skipped, and a number out of range on a line
  with six valid ones is dropped ("… 52 99" on 6/58 checks the other six). The
  balls show what was checked. Both come from `parseCombosFromText`, shared
  with the Excluded tab.

---

## Template for future entries

```markdown
## YYYY-MM-DD — <title>

### <n>. <change>
**File(s):** …
**Before / After:** …
**Why:** … (spec reference)
**Verified by:** … (test name + method, or exact math)
```
