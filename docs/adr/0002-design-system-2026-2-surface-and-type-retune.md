# ADR-0002 — Re-tune surfaces, type, and navigation chrome as Design System 2026.2

**Status:** Proposed — becomes Accepted when the change is reviewed and merged
**Date:** 2026-12-02
**Deciders:** Repository owner (requested the redesign; review of the working-tree change is pending)
**Consulted:** —
**Informed:** —

---

## Context

The owner asked for the whole app to be redesigned to a markedly higher visual standard, working from screenshots of the shipped mobile PWA, and then asked for the Business page and its navigation to be included after noticing that enabling Business mode pushed the add button off-centre.

Reviewing the running app against [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) 2026.1 showed that most of what looked wrong was systemic, not per-screen:

- **Depth was inverted in dark mode.** Cards used a colour that read darker than the tinted page behind them, and sticky bars used a third, blacker colour. Cards looked like holes; bars looked pasted on.
- **Three type families and uppercase everywhere.** Sora, Plus Jakarta Sans, and DM Mono for money, plus tracked uppercase labels on most cards and italic headings in a family that ships no italic.
- **Decoration competing with data.** Grain textures, glow, radial page gradients, double borders, cards nested in cards, and a hero chart that could not be read as data.
- **Category colour as a fill.** Saturated category chips with white text, where the colour is chosen by the user and its contrast cannot be guaranteed. In dark, white text on the pastel accent fills measured about 2.2 : 1.
- **A floating add button** over the content of every screen, a tab bar that labelled only the active tab, and a sixth column in Business mode that moved the add button.

These are token- and shell-level problems. Fixing them screen by screen would have produced fifteen local patches and left the cause in place.

[DESIGN_SYSTEM.md §22](../DESIGN_SYSTEM.md) classes this as a **major** design-system change (token meaning changes, a component's default behaviour changes) and requires an ADR and a [CHANGELOG](../CHANGELOG.md) entry.

## Decision

Re-tune the design system in place as version **2026.2**, keeping every token name and class name, and change values, roles, and shell components so that every screen inherits the result:

1. **Order surfaces by lightness.** Page is the base; card (`--surface`) is one step lighter; sheet, then popover, a step above each. `--surface-secondary` becomes a well _inside_ a card. A resting card has no shadow in dark and a whisper in light. Remove grain, glow, page gradients, and backdrop blur from app chrome.
2. **Two type families, sentence case.** Sora for page titles and the one hero amount; Plus Jakarta Sans for everything else, including money, with tabular figures. `--font-numeric` is kept and now aliases `--font-body`. No uppercase labels, no italics.
3. **Category colour is a dot, a tint, or a chart mark.** Add `--on-accent` (white in light, ink in dark) for text on any token fill.
4. **Dock the add button** in the centre of a five-slot tab bar with labels on every tab. In Business mode, Analytics and Settings move under a "More" disclosure so the add button never moves.
5. **One shared page header** (`PageHeader`) for Home, Expenses, Analytics, and Business.
6. **One summary card per screen** instead of KPI tile grids (Business), and a readable daily bar chart on a square-root scale in the Home hero.

Headline alternatives: a per-screen restyle without touching tokens; introducing a parallel set of `v2` tokens and migrating over a deprecation window; adopting a third-party component kit.

## Consequences

### Positive

- The same depth rule holds in both themes, so new screens get correct hierarchy by using `.card`, `.card-stone`, and `.list-group` — no per-screen colour choices.
- Text on accent fills now passes contrast in dark (about 9 : 1 on the accent, 8 : 1 on the business accent, against about 2.2 and 2.4 for white).
- One fewer web font to download (DM Mono removed).
- No control floats over content; the tab bar is identical in shape in every mode.
- Three undefined custom properties that older components referenced (`--border-default`, `--border-color`, `--brand`) now resolve, as aliases.
- New source-level contracts cover the decisions most likely to regress: category colour never a fill, `--on-accent` on fills, the docked add button, five fixed slots, visible tab labels, the More disclosure, and the shared header (`src/__tests__/categoryIcon.contract.test.ts`).

### Negative

- **This does not follow the two-phase deprecation in [DESIGN_SYSTEM.md §22.3](../DESIGN_SYSTEM.md).** That section says an existing token must not be reassigned without an announce phase and a later remove phase. Here, surface, border, text, shadow, and radius tokens changed value in one step, and `--surface-secondary` changed role from "card" to "well". It was done in one step deliberately: a parallel token set would have meant shipping two visual systems side by side for a release, and the point of the request was that the current one should not ship. The cost is that any code outside this repository's `src/` that relied on the old values (there is none known) would change without warning. Token and class names are unchanged, so nothing fails to compile or resolve.
- **[§22.4](../DESIGN_SYSTEM.md) asks for before/after screenshots attached to the change.** None are attached. The "before" is the set of screenshots the owner supplied; "after" captures were taken during the work but are not committed.
- **Verification is narrower than the change.** See "What was and was not verified" below.
- Three existing contract-test assertions were rewritten to match the new structure (the Analytics header and the bottom-sheet surface). They assert the new design; they no longer protect the old one.
- Hierarchy now leans on spacing and type rather than on borders and shadow, so careless spacing is more visible than it was.
- In Business mode, Analytics and Settings are two taps away. The choice of those two as overflow is a judgement, not a measurement.
- The Home chart's square-root scale makes bar heights non-proportional. It is documented and mitigated ([UX-5.4](../UX_DECISIONS.md)), but it is a real cost.

### Neutral

- Legacy card class names (`.card-terrain`, `.card-gradient`, `.card-parchment`, `.card-glass`) remain and now share one material. They can be collapsed into `.card` later.
- `--shadow-glow` is marked deprecated and unused; removal is left for the next major revision, as §22.3 intends.
- The palette tokens (`--es-*`), accent, primary, status, and business accent colours are unchanged. This revision did not touch brand colour.
- A pre-existing contrast gap remains in light: white on the Clay accent is about 4.3 : 1 and Clay text on a card about 4.2 : 1, just under the 4.5 : 1 body-text target. Closing it means darkening a brand colour, which is out of scope here and recorded in [DESIGN_SYSTEM.md §6.2](../DESIGN_SYSTEM.md).

### What was and was not verified

Verified:

- Type-check, the full Jest suite, the contract-coverage gate, and a production build.
- Every redesigned screen viewed in a browser at phone widths (roughly 290–420 px) with seeded local data, in dark and light.
- Contrast ratios quoted in the design system were computed from the token values.

Not verified:

- **Layouts at `lg` and above** (side nav, multi-column grids, the Settings tab strip). Classes were kept or adjusted by reading the code; they were not looked at in a wide viewport.
- **The Sunset theme** against the new surface order.
- **Real devices**, including iOS safe-area behaviour of the new tab bar and scroll padding.
- **Screen readers.** ARIA structure was checked in the accessibility tree; no pass was made with VoiceOver, TalkBack, or NVDA.
- Lint still reports the same pre-existing errors as before the change, in code this work did not touch.

## Alternatives considered

1. **Restyle each screen, leave tokens alone.** Rejected: the inverted depth and the three type voices live in the tokens. Each screen would have needed its own overrides, and the next new screen would have been wrong again.
2. **Introduce `v2` tokens alongside the old ones and migrate over a release.** This is what §22.3 prescribes and is the lower-risk process. Rejected for this change because it ships both systems at once for at least a release, roughly doubles the token surface, and the screens were all being rewritten in the same pass anyway. If this ADR is not accepted, this is the fallback.
3. **Adopt a component kit (shadcn/ui, Radix Themes, Material).** Rejected: the product has its own token system, motion tokens, and around two thousand tests, many of them source-level contracts written against its own components. A kit would have replaced working, tested code to solve a problem that was mostly about colour values and three shell components.
4. **Keep the floating add button and only fix the Business column count.** Rejected: it fixes the reported symptom and keeps a control floating over content and a bar without labels.

## References

- [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) 2026.2 — §1, §3.3, §4, §5, §6, §7, §9, §11, §12, §14, §15, §18, §22.
- [UX_DECISIONS.md](../UX_DECISIONS.md) — UX-1.4, UX-2.4, UX-2.5, UX-4.5, UX-5.4, UX-7.5, UX-7.6, UX-7.7; UX-3.3 superseded.
- [SCREEN_GUIDELINES.md](../SCREEN_GUIDELINES.md) 1.1 — §4, §5, §6, §7, §9.
- [CHANGELOG.md](../CHANGELOG.md) — "Changed — Design System 2026.2".
- `src/app/globals.css`, `src/components/layout/BottomNav.tsx`, `src/components/layout/PageHeader.tsx`, `src/__tests__/categoryIcon.contract.test.ts`.

---

**Last reviewed:** 2026-12-02
