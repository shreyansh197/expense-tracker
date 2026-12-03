<!--
  DESIGN_SYSTEM.md — ExpenStream Design System 2026 ("Living Terrain")
  Owner: Product Design + AI Engineering
  Audience: Designers, engineers, QA, and AI agents.
  Companion docs: AI_CONTEXT.md, PROJECT_MASTER_PLAN.md, ARCHITECTURE.md.
  Rule: This is the single source of truth for visual, motion, and interaction
        language. Tokens defined here are mirrored in src/app/globals.css and
        src/lib/motion/tokens.ts. If code and this doc disagree, code wins —
        then update this doc.
-->

# ExpenStream — Design System 2026

**Codename:** _Living Terrain_ · **Status:** Living document · **Version:** 2026.2 · **Last reviewed:** 2026-12-02

> **2026.2 is a major revision.** Surfaces, type, and navigation chrome were re-tuned: cards sit one step _above_ the page in both themes, money is set in the body family with tabular figures, labels are sentence case, the add button is docked in the tab bar, and a category colour is never a fill. Rationale, alternatives, and trade-offs are in [ADR-0002](adr/0002-design-system-2026-2-surface-and-type-retune.md). Sections changed: §1, §3.3, §4, §5, §6, §7, §9, §10.5, §11, §12, §14, §15, §18, §19, §20.

---

## 0. Design Philosophy

ExpenStream's visual language is **editorial minimalism for money**. It borrows the calm of a printed almanac, the precision of a Swiss timetable, and the warmth of a well-worn ledger. It refuses the glassy neon of most fintech UIs.

Five commitments shape every decision:

1. **Calm over clever.** The default state is quiet. Alerts earn their place.
2. **Depth over decoration.** Elevation, whitespace, and typography carry hierarchy — not color, not gradients.
3. **Motion is meaning.** Every animation confirms a state change. Nothing bounces for fun.
4. **Tokens are law.** No hard-coded colors, radii, spacing, or durations in feature code.
5. **Inheritance over override.** The accent, theme, and mode are user-owned; components inherit and never hard-code.

Two visual worlds live under one system:

- **Personal (warm organic)** — chalk, parchment, moss, clay. Optimistic, calm, editorial.
- **Business (cool professional)** — cooler surface, canopy accents, tighter chrome. Precise, credible, quiet.

Both share the same tokens, the same motion, the same spacing — only surface temperature and accent shift.

---

## 1. Typography

Type is the primary hierarchy device. Color and weight are secondary.

### 1.1 Font families

| Role        | Family            | CSS variable     | Notes                                                        |
| ----------- | ----------------- | ---------------- | ------------------------------------------------------------ |
| **Display** | Sora              | `--font-display` | Page titles and the single hero amount on a screen.          |
| **Body**    | Plus Jakarta Sans | `--font-body`    | UI, paragraphs, controls, section titles.                    |
| **Numeric** | Plus Jakarta Sans | `--font-numeric` | Alias of `--font-body`. Money and counts, with tabular figures. |

Both families ship via `next/font` with `display: swap` — no FOIT, no CLS from font loading.

**Historical (removed in 2026.2):** DM Mono was the numeric family in 2026.1. A monospace next to two sans families made every amount look like code and gave the product three voices. `--font-numeric` is kept as a token so existing consumers keep working; it now resolves to the body family, and column alignment comes from `font-variant-numeric: tabular-nums` (both families support `tnum`).

### 1.2 Fluid type scale

Sizes use `clamp()` and scale between the 320 px and 1440 px viewport. Never override with a fixed `px` value in feature code.

| Token                 | Range (rem) | Use                                  |
| --------------------- | ----------- | ------------------------------------ |
| `--text-display`      | 2.25 → 3.5  | Marketing hero, splash screens.      |
| `--text-hero`         | 2.00 → 2.75 | Dashboard hero total.                |
| `--text-h1`           | 1.50 → 2.00 | Page titles.                         |
| `--text-h2`           | 1.25 → 1.50 | Section titles.                      |
| `--text-h3`           | 1.06 → 1.25 | Card titles.                         |
| `--text-h4`           | 0.94 → 1.06 | Sub-card titles, list group headers. |
| `--text-body-lg`      | 0.94 → 1.06 | Emphasised paragraph.                |
| `--text-body`         | 0.88 → 0.94 | Default paragraph, form control.     |
| `--text-body-sm`      | 0.81 → 0.88 | Dense lists, secondary text.         |
| `--text-caption-size` | 0.75 → 0.81 | Metadata, timestamps.                |
| `--text-label`        | 0.75 → 0.81 | Form labels.                         |
| `--text-overline`     | 0.75 → 0.81 | Section eyebrows, sentence case.     |

**Amount-specific:**

| Token                  | Range (rem) | Use                                         |
| ---------------------- | ----------- | ------------------------------------------- |
| `--text-amount-hero`   | 2.75 → 4.50 | Dashboard budget total, single hero figure. |
| `--text-amount-large`  | 1.25 → 1.75 | KPI cards, per-category totals.             |
| `--text-amount-medium` | 1.00 → 1.25 | Row totals, sub-KPIs.                       |

### 1.3 Weight, tracking, and case

- **Display headings** (Sora, `.text-page-title`): weight **600**, tracking **-0.03em**.
- **Hero amount** (Sora, `.text-hero-amount`): weight **600**, tracking **-0.045em**, tabular figures. One per screen.
- **Section and card titles** (Jakarta, `.text-section-title`): `--text-h4`, weight **600**, tracking **-0.01em**.
- **Body** (Jakarta): weight **400**, tracking **0**. Emphasised body is **500**.
- **Money and counts** (Jakarta, `.text-amount`, `.text-amount-lg`, `.text-amount-md`, `.font-numeric`): weight **600**, tabular figures (`font-variant-numeric: tabular-nums`).
- **Labels and overlines**: weight **500**, tracking **+0.01em**.
- **Sentence case everywhere.** `text-transform: uppercase` and wide tracking are not used in product UI. Hierarchy comes from size, weight, and colour.
- **No italics.** Sora ships no italic, so `italic` on a display heading produces a browser-synthesised slant.
- **Never use** `font-weight: 700` or above except for hero amounts.

### 1.4 Line height

- Display / hero: **1.05**.
- H1 / H2 / H3: **1.15**.
- Body / body-lg: **1.55**.
- Body-sm / caption: **1.45**.
- Numeric: **1.0** (money never wraps its baseline).

### 1.5 Examples

**Good**

```tsx
<h1 className="font-display text-[length:var(--text-h1)] tracking-tight text-[color:var(--text-primary)]">
  July at a glance
</h1>
<p className="text-hero-amount">₹48,210</p>
<h2 className="text-section-title">Where it went</h2>
```

**Bad**

```tsx
<h1 style={{ fontSize: 28, fontWeight: 800, color: "#111" }}>
  July at a glance
</h1>
<p style={{ fontSize: 44, fontFamily: "Arial" }}>Rs. 48210.00</p>
```

Why bad: hard-coded pixels, hard-coded color, wrong family, wrong weight, wrong locale formatting, non-tabular figures.

Also bad: `<h3 className="text-xs uppercase tracking-widest">WHERE IT WENT</h3>` (shouting micro-label) and `font-display italic` (synthesised slant).

---

## 2. Spacing

A single scale, mirrored 1:1 in Tailwind (`space-*`) and CSS custom properties.

| Token        | rem  | px  | Use                                                    |
| ------------ | ---- | --- | ------------------------------------------------------ |
| `--space-1`  | 0.25 | 4   | Icon-to-label gap.                                     |
| `--space-2`  | 0.50 | 8   | Chip padding, tight inline gaps.                       |
| `--space-3`  | 0.75 | 12  | Row internal gap, form field vertical rhythm.          |
| `--space-4`  | 1.00 | 16  | Default card padding on mobile.                        |
| `--space-5`  | 1.25 | 20  | Card padding (`--card-padding`), section body gap.     |
| `--space-6`  | 1.50 | 24  | Section gap (`--section-gap`), page horizontal gutter. |
| `--space-8`  | 2.00 | 32  | Between page sections, hero padding.                   |
| `--space-10` | 2.50 | 40  | Large section gap (`--section-gap-lg`), splash rhythm. |
| `--space-12` | 3.00 | 48  | Empty-state vertical rhythm.                           |

**Rules**

- Never use values off the scale. If you need `18px`, choose `--space-4` or `--space-5`.
- Padding scales down one step on `< sm`: a `--card-padding` (20) becomes `--card-padding-sm` (16).
- Never mix `px` and `rem` in the same layout region.

**Good**

```tsx
<section className="px-[var(--space-6)] py-[var(--space-8)] space-y-[var(--space-5)]">
  {/* … */}
</section>
```

**Bad**

```tsx
<section style={{ padding: "18px 22px", marginBottom: 27 }}>{/* … */}</section>
```

---

## 3. Grid

Layout is **stack-first**, columns are opt-in.

### 3.1 Container widths

| Breakpoint   | Max content width | Horizontal gutter |
| ------------ | ----------------- | ----------------- |
| xs (< 640)   | 100 %             | `--space-4` (16)  |
| sm (≥ 640)   | 640 px            | `--space-5` (20)  |
| md (≥ 768)   | 720 px            | `--space-6` (24)  |
| lg (≥ 1024)  | 960 px            | `--space-6` (24)  |
| xl (≥ 1280)  | 1120 px           | `--space-8` (32)  |
| 2xl (≥ 1536) | 1200 px           | `--space-8` (32)  |

Dashboard and settings never exceed **1200 px**. Analytics may go **1360 px** for wide charts.

### 3.2 Column grids

- **Mobile (xs–sm):** single-column stack. Never split KPIs into two columns below `sm`.
- **Tablet (md):** 2-column card grid for KPI / goal cards, `gap-[var(--space-4)]`.
- **Desktop (lg+):** 3–4 column card grid, `gap-[var(--space-5)]`.
- **Analytics grid (lg+):** 12-column, `gap-[var(--space-6)]`. Cards may span 4 / 6 / 8 / 12.

### 3.3 Bottom safe area

Below `lg` the tab bar is fixed to the bottom edge: **`--nav-height` (64 px)** tall plus `env(safe-area-inset-bottom)`. The scroll container (`AppShell`'s `<main>`) reserves **`--nav-height` + safe area + 24 px** so the last row clears the bar with room to breathe. At `lg+` the side nav takes over and the reservation is dropped.

Nothing floats over content: the add button is docked inside the bar (§14).

**Good:** `pb-[calc(var(--nav-height)+env(safe-area-inset-bottom)+1.5rem)] lg:pb-0` on the scroll container.
**Bad:** hard-coding `pb-24` (ignores the home indicator), or positioning a control above the bar where it covers the last row.

Sticky bars inside a page (month switcher, compact summary) use `var(--page-bg)`, not `--background`, because budget health can shift `--page-bg`.

The mobile app shell and browser theme color follow `--page-bg`, including
light/dark mode and budget-health changes. Keep the viewport's default safe-area
insetting; the iOS standalone status bar uses the translucent style.

---

## 4. Colors

Colors are **semantic first, palette second**. Feature code references `--text-primary`, `--accent`, `--danger` — never the underlying hex.

### 4.1 Palette — "Living Terrain 2026"

The named palette lives under `--es-*` tokens. Semantic tokens map to it and switch by theme.

**Personal (warm organic)**

| Name      | Token            | Hex       | Role                           |
| --------- | ---------------- | --------- | ------------------------------ |
| Obsidian  | `--es-obsidian`  | `#1A1B2E` | Ink, primary text.             |
| Charcoal  | `--es-charcoal`  | `#2D2E40` | Secondary ink, dark surfaces.  |
| Chalk     | `--es-chalk`     | `#FAF7F2` | Primary light surface.         |
| Parchment | `--es-parchment` | `#F0EBE0` | Secondary light surface.       |
| Vellum    | `--es-vellum`    | `#E8E0D0` | Hover / subtle border.         |
| Moss      | `--es-moss`      | `#2D6B5A` | Primary brand — trust, growth. |
| Sage      | `--es-sage`      | `#7BAF9E` | Secondary — softer moss.       |
| Mist      | `--es-mist`      | `#BDD9D0` | Tint / soft primary.           |
| Clay      | `--es-clay`      | `#B5654A` | Accent / CTA (personal).       |
| Dust      | `--es-dust`      | `#D4906A` | Accent border / warm tint.     |
| Sand      | `--es-sand`      | `#E8C99A` | Warm surface highlight.        |
| Canopy    | `--es-canopy`    | `#1B5B4A` | Business accent (deep moss).   |
| Harvest   | `--es-harvest`   | `#C17A2E` | Warning.                       |
| Ember     | `--es-ember`     | `#C0392B` | Danger.                        |

**Business (cool professional)**

- `--es-biz-surface` `#F0F4F8` — surface.
- `--es-biz-bg` `#EBF0F5` — page background.
- Accents shift to **Canopy** (`#1B5B4A`) on personal-light, **Amber** (`#F59E0B`) on dark.

### 4.2 Semantic tokens

Feature code must consume these — never `--es-*` directly.

| Concern        | Tokens                                                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text           | `--text-primary`, `--text-secondary`, `--text-tertiary`, `--text-muted`, `--text-inverse`                                                                                    |
| Surfaces       | `--background`, `--surface`, `--surface-secondary`, `--surface-hover`, `--surface-tertiary`, `--surface-elevated`, `--surface-modal`, `--surface-popover`, `--surface-quiet` |
| Borders        | `--border`, `--border-subtle`, `--border-strong`, `--border-card`, `--border-focus`                                                                                          |
| Brand          | `--primary`, `--primary-soft`, `--primary-hover`, `--primary-border`, `--primary-text`, `--primary-gradient`                                                                 |
| Secondary      | `--secondary`, `--secondary-soft`, `--secondary-hover`, `--secondary-border`, `--secondary-text`                                                                             |
| Accent (CTA)   | `--accent`, `--accent-soft`, `--accent-hover`, `--accent-deep`, `--accent-border`, `--accent-gradient`                                                                       |
| On accent      | `--on-accent` — text and icons on an `--accent`, `--biz-accent`, or `--danger` fill. White in light, ink (`#0C0D10`) in dark. Tailwind: `text-on-accent`.                    |
| Status         | `--success*`, `--warning*`, `--danger*`, `--info*`, plus `--status-{ok,warn,err}-{bg,border,text}`                                                                           |
| Business       | `--biz-accent*`, `--biz-pending-*`, `--biz-{upi,cash,cheque,other}-{bg,text}`                                                                                                |
| Interaction    | `--focus-ring`, `--focus-ring-biz`, `--disabled-opacity`                                                                                                                     |
| Goals          | `--goal-{achieved,warning,exceeded}-{bg,text,border}`                                                                                                                        |
| Section washes | `--section-{moss,sage,clay,emerald,mint}`                                                                                                                                    |
| Layout         | `--nav-height` (4rem) — tab bar height, mirrored by `NAV_HEIGHT` in `BottomNav.tsx`.                                                                                         |

**Legacy aliases (added in 2026.2, do not use in new code):** `--border-default` and `--border-color` resolve to `--border`; `--brand` resolves to `--primary`. They exist because older components referenced names that were never defined, which rendered as no border at all.

**Why `--on-accent` exists.** Dark-theme accents are pastels (amber `#F59E0B`, canopy `#6EB88A`). White text on them fails contrast; ink passes. Never write `text-white` or `"#fff"` on a token fill.

### 4.2a Category colour is user data

A category's colour is chosen by the user, so its contrast against text cannot be guaranteed. It may appear as:

- a **dot** (8 px) beside the label,
- a **tint** at 16–18 % behind an icon ([`CategoryIcon`](../src/components/ui/CategoryIcon.tsx)), or
- a **chart mark** (bar, segment, legend swatch).

It is **never a solid fill behind text** — no saturated category pills, no white-on-colour chips. The selected state of a category chip uses the accent tint and border from `.chip`, with the category shown as a dot. Enforced by `categoryIcon.contract.test.ts`.

### 4.3 Contrast contract

- Body text on any surface: **≥ 4.5 : 1** (AA).
- Headings and hero numerics: **≥ 7 : 1** (AAA target).
- Iconography inside a semantic pill: **≥ 3 : 1** minimum.
- Never use color as the sole channel — pair with icon, label, or shape.

### 4.4 Examples

**Good**

```tsx
<div className="bg-[color:var(--status-warn-bg)] text-[color:var(--status-warn-text)] border border-[color:var(--status-warn-border)]">
  <AlertTriangle aria-hidden /> <span>Approaching monthly budget</span>
</div>
```

**Bad**

```tsx
<div style={{ background: "#FBF0E0", color: "#C17A2E" }}>
  Approaching monthly budget
</div>
```

Why bad: hard-coded hexes will drift from tokens, will not adapt to dark / sunset themes, and cannot be re-themed by a user's accent choice.

---

## 5. Dark Theme

Dark is **near-black neutral, not navy and not pure black**. Each layer closer to the user is **lighter** than the one beneath it. Depth is read from surface steps and hairlines; shadows are kept for overlays.

### 5.1 Surface stack

| Layer                          | Token                                    | Hex       |
| ------------------------------ | ---------------------------------------- | --------- |
| Page background                | `--background`, `--page-bg`              | `#0C0D10` |
| Card, list group, tab bar      | `--surface`                              | `#15161B` |
| Sheet, dialog                  | `--surface-modal`, `--surface-elevated`  | `#181A20` |
| Popover, menu                  | `--surface-popover`                      | `#1C1E25` |
| Well inside a card, input rest | `--surface-secondary`                    | `#20232B` |
| Hover / pressed                | `--surface-hover`                        | `#292C36` |
| Strongest neutral (handles)    | `--surface-tertiary`                     | `#333744` |

Borders: `--border-subtle` `#1F2128` (row dividers) · `--border-card` `#24262E` (card edge) · `--border` `#2A2D36` (controls) · `--border-strong` `#3B3F4C` (hover, emphasis).

> **Changed in 2026.2.** In 2026.1 the card token was `--surface-secondary` on a blue-black page (`#0A0A0F`), and the budget-health tint could leave the page reading lighter than the cards on it. The card is now `--surface`; `--surface-secondary` means "a well _inside_ a card". See ADR-0002.

### 5.2 Text stack

| Role      | Token              | Hex       | Contrast on card `#15161B` | On well `#20232B` |
| --------- | ------------------ | --------- | -------------------------- | ----------------- |
| Primary   | `--text-primary`   | `#EDEEF2` | 15.6 : 1                   | 13.6 : 1          |
| Secondary | `--text-secondary` | `#A6A9B6` | 7.7 : 1                    | 6.7 : 1           |
| Tertiary  | `--text-tertiary`  | `#888B99` | 5.3 : 1                    | 4.6 : 1           |
| Muted     | `--text-muted`     | `#9093A1` | 5.9 : 1                    | 5.1 : 1           |
| Inverse   | `--text-inverse`   | `#0C0D10` | —                          | —                 |
| On accent | `--on-accent`      | `#0C0D10` | 9.1 : 1 on `--accent`, 8.2 : 1 on `--biz-accent` (white would be 2.2 and 2.4) | — |

### 5.3 Accents in dark

- **Primary** shifts from Moss → **Sage** `#7BAF9E` (readable on the dark surfaces).
- **Accent** shifts from Clay → **Amber** `#F59E0B`.
- **Business** accent shifts to soft Canopy `#6EB88A`.
- Text and icons **on** any of these fills use `--on-accent` (ink), never white.

### 5.4 Dark elevation

In dark, a resting card casts **no shadow** (`--elevation-1: none`). It is separated from the page by being lighter than it and by a `--border-card` hairline. Shadows are reserved for things that float.

- `--elevation-1`: `none`
- `--elevation-2`: `0 8px 20px -6px rgba(0,0,0,0.5)` — hover, popover.
- `--elevation-3`: `0 20px 48px -12px rgba(0,0,0,0.65)` — sheet, dialog.
- `--shadow-sm`: `0 1px 2px rgba(0,0,0,0.3)` · `--shadow-md`: `0 8px 20px -6px rgba(0,0,0,0.5), 0 2px 4px rgba(0,0,0,0.3)` · `--shadow-lg`: `0 20px 48px -12px rgba(0,0,0,0.65), 0 4px 12px rgba(0,0,0,0.35)`

**Deprecated in 2026.2:** `--shadow-glow`. The token is still defined, but no component uses it and none should start. Accent glows read as decoration; the add button now sits in the bar with `--shadow-sm`. Scheduled for removal in the next major revision.

### 5.5 Rules

- Never use pure `#000` for a background — use `--background` (`#0C0D10`).
- Never invert brand hex manually — the token switch handles it.
- Divider borders in dark are `--border-subtle` / `--border` — do not use `rgba(255,255,255,0.1)`.
- A surface closer to the user is never darker than the one behind it.
- No `backdrop-filter` blur on app chrome. Sticky bars and the tab bar are opaque. (The PIN lock and auth modal keep theirs.)

---

## 6. Light Theme

Light is **warm paper with white cards**. The page is a warm off-white; cards are a near-white one step above it, so the same "closer is lighter" rule holds in both themes.

### 6.1 Surface stack

| Layer                          | Token                                                       | Hex       |
| ------------------------------ | ----------------------------------------------------------- | --------- |
| Page background                | `--background`, `--page-bg`                                 | `#F6F3EE` |
| Card, list group, tab bar      | `--surface`                                                 | `#FFFEFC` |
| Sheet, dialog, popover         | `--surface-modal`, `--surface-popover`, `--surface-elevated` | `#FFFEFC` |
| Well inside a card, input rest | `--surface-secondary`                                       | `#F2EEE7` |
| Hover / pressed                | `--surface-hover`                                           | `#EAE4DA` |
| Strongest neutral (handles)    | `--surface-tertiary`                                        | `#DDD5C8` |

Borders: `--border-subtle` `#EDE8DF` · `--border-card` `#E8E2D7` · `--border` `#E3DCD0` · `--border-strong` `#CFC6B7`.

The browser `themeColor` for light is `#F6F3EE` (`src/app/layout.tsx`).

### 6.2 Text stack

| Role      | Token              | Hex       | Contrast on card `#FFFEFC` | On page `#F6F3EE` |
| --------- | ------------------ | --------- | -------------------------- | ----------------- |
| Primary   | `--text-primary`   | `#17181F` | 17.6 : 1                   | 16.0 : 1          |
| Secondary | `--text-secondary` | `#4A4D5B` | 8.3 : 1                    | 7.6 : 1           |
| Tertiary  | `--text-tertiary`  | `#5F6272` | 6.0 : 1                    | 5.5 : 1           |
| Muted     | `--text-muted`     | `#676A7A` | 5.3 : 1                    | 4.8 : 1           |
| Inverse   | `--text-inverse`   | `#FFFFFF` | —                          | —                 |
| On accent | `--on-accent`      | `#FFFFFF` | 8.0 : 1 on `--biz-accent`, 6.3 : 1 on `--primary`, **4.3 : 1 on `--accent`** | — |

**Known gap.** White on Clay (`--accent` `#B5654A`) is 4.3 : 1, and Clay as text on a card is 4.2 : 1 — both just under the 4.5 : 1 body-text target (they pass the 3 : 1 large-text and UI-component thresholds). This predates 2026.2 and was left alone because the accent is a brand and user-selectable colour; closing it means darkening Clay, which is a brand decision. Until then, avoid introducing new small Clay-coloured text on light surfaces.

### 6.3 Accents in light

- **Primary:** Moss `#2D6B5A`.
- **Accent (CTA):** Clay `#B5654A`.
- **Business accent:** Canopy `#1B5B4A`.

### 6.4 Light elevation

One whisper of shadow under a resting card; real shadow only for things that float. Shadows are tinted with the ink colour, not pure black.

- `--elevation-1` / `--shadow-sm`: `0 1px 2px rgba(23,24,31,0.04), 0 1px 1px rgba(23,24,31,0.03)`
- `--elevation-2` / `--shadow-md`: `0 6px 16px -4px rgba(23,24,31,0.08), 0 2px 4px rgba(23,24,31,0.04)`
- `--elevation-3` / `--shadow-lg`: `0 16px 40px -8px rgba(23,24,31,0.14), 0 4px 10px rgba(23,24,31,0.05)`

### 6.5 Sunset theme (adaptive)

An opt-in third theme that warms surfaces further and shifts primary toward Harvest / Dust. Uses the same tokens — only values differ. Never referenced directly by feature code.

---

## 7. Elevation

A **three-tier depth system**. Depth is a **one-step surface change plus a hairline**; shadow is added only where something actually floats. Closer to the user is always lighter.

| Level             | Token           | Use                                                  | Light                 | Dark              |
| ----------------- | --------------- | ---------------------------------------------------- | --------------------- | ----------------- |
| 0 — flat          | `--elevation-0` | Page background, inline rows, wells inside a card.   | none                  | none              |
| 1 — resting card  | `--elevation-1` | Cards, list groups, tab bar.                         | whisper (1–2 px)      | **none**          |
| 2 — hover / float | `--elevation-2` | Hovered interactive card, popover.                   | soft 16 px            | 20 px, 50 % black |
| 3 — overlay       | `--elevation-3` | Dialogs, bottom sheets, the tab bar's More menu.     | 40 px                 | 48 px, 65 % black |

Legacy aliases (still supported): `--shadow-sm`, `--shadow-md`, `--shadow-lg`, `--card-shadow`, `--card-shadow-hover`.

### 7.1 Rules

- **Never** stack more than two elevation levels visible at once (Level-3 overlay + Level-1 page).
- **No card inside a card.** A sub-group inside a card is a _well_: `--surface-secondary`, no border, no shadow (`.card-stone`). Rows inside a card are separated by `--border-subtle` hairlines (`.list-group`).
- A card has **one** edge: a 1 px `--border-card`. No double borders, no inset highlights, no gradient rims.
- No grain or noise textures, no radial page gradients, no glow. (`--grain-opacity` is `0`.)
- Hover on an interactive card strengthens its border and shadow one step; the card does not move. Press seats it 1 px.
- Skeuomorphic inner shadows are banned (the pressed state of a button is the one exception, §9.3).

### 7.2 Examples

**Good**

```tsx
<section className="card p-5">
  <h2 className="text-section-title">Budget</h2>
  <div className="card-stone mt-4 p-4">{/* a well, not a nested card */}</div>
</section>
```

**Bad**

```tsx
<article
  style={{ boxShadow: "0 20px 50px rgba(0,0,0,.3), inset 0 0 8px #fff" }}
>
  <div className="card p-4">{/* card in a card: two borders, two shadows */}</div>
</article>
```

Why bad: an overlay-weight shadow on resting content, a skeuomorphic inner shadow, off-token values, and a nested card that doubles every edge.

---

## 8. Motion

Motion is a **language of confirmation**. Every animation answers "what just happened?" Never "look at me."

Tokens live in `src/lib/motion/tokens.ts` and are the only source of durations, easings, springs, distances, and scales for the app.

### 8.1 Durations (seconds)

| Token       | Value | Use                                               |
| ----------- | ----- | ------------------------------------------------- |
| `instant`   | 0.08  | Micro-feedback, ripple start.                     |
| `fast`      | 0.15  | Hover, press, exits.                              |
| `normal`    | 0.25  | Fade, toggle, small movement.                     |
| `emphasis`  | 0.40  | Page entrance, hero elements.                     |
| `slow`      | 0.70  | Progress bars, chart reveals.                     |
| `glacial`   | 0.60  | Full-page transitions, onboarding.                |
| `exit`      | 0.15  | All exit animations — must be snappy.             |
| `narrative` | 1.20  | Scroll-story transitions, signature moments only. |

### 8.2 Easing

- `ease.out` — `[0.22, 1, 0.36, 1]` — **the signature curve**. Default for entrances.
- `ease.inOut` — `[0.4, 0, 0.2, 1]` — expand / collapse, layout shifts.
- `ease.in` — `[0.55, 0, 1, 0.45]` — snappy exits only.
- `ease.settle` — `[0.05, 0.7, 0.1, 1]` — asymmetric: near-instant attack, long soft landing. Sheets, dialogs, progress meters, press **release**.
- `ease.press` — `[0.2, 0, 0, 1]` — press **down** (`duration.instant`). Never ramps; the control commits immediately.

CSS mirrors: `--ease-settle`, `--ease-press` (alongside `--ease-out`, `--ease-in-out`, `--ease-in`).

### 8.3 Springs

Presets are tuned to a damping ratio of ≈ 0.9 or higher (except `bouncy`/`water`): they land without visible overshoot, so bottom-anchored sheets never expose their lower edge.

| Preset    | Config                        | Use                                            |
| --------- | ----------------------------- | ---------------------------------------------- |
| `default` | `stiffness: 420, damping: 38` | Modals, overlays, dropdowns.                   |
| `stiff`   | `stiffness: 520, damping: 40` | Tab indicators, sliding thumbs, layout shifts. |
| `bouncy`  | `stiffness: 600, damping: 15` | Celebrations. Use sparingly.                   |
| `gentle`  | `stiffness: 200, damping: 20` | Slow reveals, background elements.             |
| `water`   | `stiffness: 120, damping: 14` | Bottom sheet, spending stream, liquid effects. |

### 8.4 Distances and scale

- `distance`: `sm` 6 px, `md` 12 px, `lg` 24 px, `swipeExit` 80 px.
- `scale.tapButton` `0.96`, `scale.tapFab` `0.88`, `scale.tapChip` `0.94`, `scale.modalEnter` `0.97`.

### 8.5 Stagger

- `stagger.tight` 0.04 — dense lists (expense rows).
- `stagger.normal` 0.06 — card grids (KPI, goals).
- `stagger.loose` 0.10 — dashboard section-level reveals.
- Total stagger time capped at **~480 ms** (`MAX_STAGGER_ITEMS = 12`, `staggerDelay(i)`).

### 8.6 Reduced motion

Every Framer variant must honor `prefers-reduced-motion`:

- Replace movement with a **cross-fade** at `duration.fast`.
- Never remove the animation entirely — leave the state-change signal.
- **App-wide guard (M4):** the root wraps all motion in `<MotionConfig reducedMotion="user">` ([providers.tsx](../src/app/providers.tsx)), so transform/layout animation is dropped automatically and opacity cross-fades remain. JS-driven loops (`requestAnimationFrame` counters, canvas confetti) must check `useReducedMotion()` themselves — enforced by `expectReducedMotionAware` ([CONTRACT_TESTS.md §5](CONTRACT_TESTS.md)).
- **Sticky reveals:** compact bars that appear once their full version scrolls away use [`StickyReveal`](../src/components/motion/StickyReveal.tsx) — a zero-height sticky rail (no layout shift) with the `stickyReveal` variant (fade + 12 px slide, `duration.normal`, `ease.out`; exit `duration.exit`), falling back to `fadeUpReduced`.

### 8.7 Rules

- Never author durations, easings, or springs inline — always import from `@/lib/motion/tokens`.
- No decorative loops. If it moves without a state change, it does not ship.
- No parallax on data. Amounts do not bob.
- **Composited properties only.** Animate `transform`, `opacity`, and `clip-path`. Progress bars use `.meter-track` / `.meter-fill` (`transform: scaleX(var(--fill))`), never `width`. Toast timers use `.toast-timer`. The one accepted exception is list-row delete, where siblings must close the gap.
- **Press is asymmetric.** Down is `duration.instant` on `ease.press`; release is ~200 ms on `ease.settle`. Buttons and interactive cards seat 1 px (`translateY(1px)`) on press; they do not lift on hover.
- **No glass.** No `backdrop-filter` on cards, nav, or scrims. Depth is border + one shadow step.

---

## 9. Buttons

Buttons are the app's most-touched surface. Consistency here is non-negotiable.

### 9.1 Variants

| Variant              | Surface                          | Text               | Border     | Use                                           |
| -------------------- | -------------------------------- | ------------------ | ---------- | --------------------------------------------- |
| **Primary**          | `--accent`                       | `--on-accent`      | none       | The single most important action on a screen. |
| **Secondary**        | `--surface`                      | `--text-primary`   | `--border` | Alternate paths (Cancel next to Save).        |
| **Tertiary**         | transparent                      | `--primary-text`   | none       | Inline text actions, links inside cards.      |
| **Ghost**            | transparent → `--surface-hover`  | `--text-secondary` | none       | Text toolbar buttons.                         |
| **Icon** (`.icon-btn`) | transparent → `--surface-hover` | `--text-secondary` | none       | Icon-only header actions. 44 × 44, no chrome. |
| **Destructive**      | `--danger`                       | `--on-accent`      | none       | Delete, revoke, wipe.                         |
| **Business primary** | `--biz-accent`                   | `--on-accent`      | none       | Primary action in Business mode.              |

**Rule:** exactly **one primary** per screen. Everything else steps down.

**Rule:** text on a token fill is `--on-accent` (`text-on-accent`). `text-white` and `"#fff"` are wrong in dark, where fills are pastel.

### 9.2 Sizes

| Size | Height | Padding X   | Font             | Radius        | Icon size     |
| ---- | ------ | ----------- | ---------------- | ------------- | ------------- |
| `sm` | 36 px  | `--space-3` | `--text-body-sm` | `--radius-sm` | `--icon-sm`   |
| `md` | 44 px  | `--space-4` | `--text-body`    | `--radius-md` | `--icon-base` |
| `lg` | 52 px  | `--space-5` | `--text-body-lg` | `--radius-md` | `--icon-md`   |
| `xl` | 60 px  | `--space-6` | `--text-body-lg` | `--radius-lg` | `--icon-lg`   |

Minimum tap target: **44 × 44 px** (`md` size or larger for anything the thumb reaches).

### 9.3 States

- **Hover:** darken fill ~10 % (`color-mix` with black), transition `duration.fast` `ease.out`. No lift, no glow.
- **Press:** `translateY(1px)` + inset shadow, `duration.instant` `ease.press`; release ~200 ms `ease.settle`. (Framer-driven controls such as the docked add button use `scale: 0.94`.)
- **Focus-visible:** 2 px `--border-focus` outline + 4 px `--focus-ring` glow. Never `outline: none`.
- **Loading:** replace label with a `Loader2` spinner (`--icon-sm`), keep width via `min-width`.
- **Disabled:** `opacity: var(--disabled-opacity)`, `cursor: not-allowed`, pointer-events off, `aria-disabled`.

### 9.4 Examples

**Good**

```tsx
<button className="btn-primary min-h-11">Save expense</button>

<button className="icon-btn" aria-label="Export expenses">
  <Download size={20} aria-hidden="true" />
</button>
```

**Bad**

```tsx
<button style={{ background: "#0F62FE", padding: "6px 10px", color: "#fff" }}>
  save
</button>
```

Why bad: wrong palette, sub-44 px target, missing focus ring, missing press feedback, no theme awareness.

---

## 10. Inputs

Inputs are quiet by default. All the emphasis is on the label above and the value inside.

### 10.1 Anatomy

- **Label** above, `--text-label`, `--text-secondary`.
- **Field** below, height **48 px** (mobile) / **44 px** (desktop). Radius `--radius-md`.
- **Helper / error** below the field, `--text-body-sm`, `--text-muted` (helper) or `--danger-text` (error).
- **Prefix / suffix** slots (currency symbol, unit) padded by `--space-2`.

### 10.2 States

| State     | Border                  | Background            | Notes                                     |
| --------- | ----------------------- | --------------------- | ----------------------------------------- |
| Rest      | `--border`              | `--surface-secondary` |                                           |
| Hover     | `--border-strong`       | `--surface-secondary` |                                           |
| Focus     | `--border-focus` + ring | `--surface-elevated`  | `box-shadow: 0 0 0 4px var(--focus-ring)` |
| Filled    | `--border`              | `--surface-elevated`  | Value is `--text-primary`.                |
| Error     | `--danger-border`       | `--danger-soft`       | Text `--danger-text`.                     |
| Disabled  | `--border-subtle`       | `--surface`           | `opacity: var(--disabled-opacity)`        |
| Read-only | `--border-subtle`       | `--surface-quiet`     | No caret, keyboard focusable.             |

### 10.3 Field types

- **Amount pad** — full-width numeric keypad on mobile, tabular figures, currency prefix.
- **Text** — single line, 48 px, respects `inputMode` for keyboards.
- **Textarea** — min 3 lines, autogrow, no fixed max height.
- **Select** — native on mobile, custom listbox on desktop; keyboard navigable.
- **Combobox / autocomplete** — free text + filtered suggestions, ARIA combobox pattern.
- **Toggle** — 44 px hit target, 24 × 44 track, animated with `spring.stiff`.
- **Checkbox / radio** — 20 × 20, 44 × 44 hit target, focus ring visible.
- **Date** — native picker on mobile, custom on desktop.
- **Search** — leading `Search` icon, clear button appears after 1 char.

### 10.4 Validation

- Validate on **blur**, never on every keystroke (except async availability checks).
- Inline error appears below the field with `role="alert"` and `aria-describedby` wiring.
- Form-level error appears in a `Level-2` banner above the submit row.
- Money fields must accept locale digits (`, . ` grouping), reject `NaN`, and cap at 15 digits.

### 10.5 Examples

**Good**

```tsx
<label className="block space-y-[var(--space-2)]">
  <span className="font-body text-[length:var(--text-label)] font-medium text-[color:var(--text-secondary)]">
    Amount
  </span>
  <div className="flex items-center rounded-[var(--radius-md)] border border-[color:var(--border)] bg-[color:var(--surface-secondary)] focus-within:border-[color:var(--border-focus)] focus-within:shadow-[0_0_0_4px_var(--focus-ring)]">
    <span
      aria-hidden
      className="pl-[var(--space-3)] text-[color:var(--text-tertiary)]"
    >
      ₹
    </span>
    <input
      inputMode="decimal"
      className="h-12 w-full bg-transparent px-[var(--space-3)] font-numeric tabular-nums"
    />
  </div>
</label>
```

**Bad**

```tsx
<input
  type="text"
  placeholder="amount"
  style={{ height: 30, border: "1px solid red" }}
/>
```

Why bad: 30 px is below tap target, red border used as default (only for errors), no label, no `inputMode`, no currency prefix, no theming.

---

## 11. Cards

The card is the workhorse container of the app.

### 11.1 Anatomy

- **Surface:** `--surface` in both themes — one step lighter than the page.
- **Edge:** 1 px `--border-card`. Always present; it is what defines the card in dark, where there is no resting shadow.
- **Radius:** `--radius-card` (**20 px**). Wells and controls inside use `--radius-lg` (16 px) or `--radius-md` (12 px) so inner corners stay concentric.
- **Padding:** `--card-padding` (20 px), `--card-padding-sm` (16 px) on `< sm`.
- **Elevation:** Level-1 at rest (a whisper in light, none in dark). Interactive cards step the border and shadow on hover.
- **Title:** `.text-section-title`, sentence case, top-left. Optional trailing action or value on the same baseline.

### 11.2 Card families

All families share one material. They differ in content, not in chrome.

| Family               | Class                    | Purpose                                                                                      |
| -------------------- | ------------------------ | -------------------------------------------------------------------------------------------- |
| **Card**             | `.card`                  | Default container: title, content, optional footer.                                          |
| **Interactive card** | `.card-interactive`      | Whole card is a link or button (ledger card). Border and shadow step on hover; press seats 1 px. |
| **Hero card**        | `.card-hero`             | The one summary at the top of a screen. Same material; hierarchy comes from the hero amount. |
| **List group**       | `.list-group`            | Rows in one card separated by `--border-subtle` hairlines (settings, a day of expenses). Hides itself when every row is filtered out. |
| **Well**             | `.card-stone`            | A sub-group _inside_ a card: `--surface-secondary`, no border, no shadow, `--radius-lg`.     |
| **Accent card**      | `.card-accent-{moss,sage,coral}` | A 7 % wash of `--primary` / `--secondary` / `--accent` over `--surface`. Use sparingly.      |
| **Small card**       | `.card-sm`               | Compact tile with `--radius-md`.                                                             |
| **Auth card**        | `.card-glass`            | Sign-in surfaces: same material with one more shadow step. The name is historical; it is not glass. |

`.card-terrain`, `.card-gradient`, and `.card-parchment` are **legacy names** that now share the material of `.card`. They exist so older screens inherit it. Use `.card` in new code.

### 11.2a Chips

`.chip` is the single pill language for filters, presets, templates, and category pickers.

- 36 px min height, full radius, `--surface` fill, 1 px `--border`, 13 px / 500 label.
- **Selected** (`aria-pressed="true"`, `aria-checked="true"`, or `data-active="true"`): 14 % accent tint, accent border, `--text-primary` label. Selection is never a solid accent fill.
- A category chip shows its colour as an 8 px dot (§4.2a).
- Rows of chips scroll horizontally and bleed to the screen edge on mobile rather than wrapping to a second line.

### 11.3 Rules

- **Never nest a card in a card.** Use a well (`.card-stone`) or hairline-separated rows (`.list-group`).
- **One edge per card.** No second border, no inset highlight.
- Interactive cards have a **`role="button"`** _or_ wrap the primary action in a real `<button>` / `<a>`. Whole-card hit targets are encouraged. Never put a `<button>` inside a `<button>`.
- Never truncate money. Truncate remarks with `line-clamp-1` / `line-clamp-2` and a trailing ellipsis.
- Card titles are `.text-section-title`. No uppercase eyebrows.
- An empty state inside a card uses `<EmptyState compact />` so the card does not become a tall hole.

### 11.4 Examples

**Good**

```tsx
<section className="card p-5">
  <div className="flex items-baseline justify-between gap-3">
    <h2 className="text-section-title">This month</h2>
    <span className="text-xs text-[color:var(--text-muted)]">12 days to go</span>
  </div>
  <p className="text-amount-lg mt-1 text-[color:var(--text-primary)]">₹48,210</p>
</section>

<ul className="list-group">
  <li>{/* row */}</li>
  <li>{/* row — the hairline between rows comes from .list-group */}</li>
</ul>
```

**Bad**

```tsx
<div
  style={{
    background: "#fff",
    borderRadius: 6,
    padding: 8,
    boxShadow: "0 20px 40px black",
  }}
>
  48210
</div>
```

Why bad: sharp corners, tight padding, overkill shadow, no locale formatting, no theming.

---

## 12. Bottom Sheets

The primary composition surface on mobile. Reachable, dismissible, one-thumb friendly.

### 12.1 Anatomy

- **Surface** — `--surface-modal` with a 1 px `--border` and `--shadow-lg`; top radius 28 px. One step lighter than a card in dark, so the sheet reads as above the page without a heavy backdrop.
- **Handle** — 4 × 40 px grabber, `--border`, centered top.
- **Header** — title (`--text-h3`), optional right-side close button (44 × 44).
- **Body** — scrolls independently. `overscroll-behavior: contain` to prevent page pull-refresh.
- **Footer** — sticky primary + secondary buttons, safe-area padded.
- **Backdrop** — `--overlay` (light `rgba(0,0,0,0.4)`, dark `rgba(0,0,0,0.6)`), tap-to-dismiss.

### 12.2 Sizes

- **Compact** — content-height, max **60 vh**. Confirmations, single questions.
- **Standard** — snap to **60 vh**, expandable to **90 vh**. Expense entry, filters.
- **Full** — 100 vh minus safe area. Long forms, guided flows.

### 12.3 Motion

- Enter: `spring.water` (soft, liquid). Backdrop fades over `duration.fast`.
- Exit: `ease.in` at `duration.exit`.
- Drag-to-dismiss: threshold **80 px** (`distance.swipeExit`) or velocity > 500 px/s.
- Respect `prefers-reduced-motion`: replace slide with cross-fade.

### 12.4 Rules

- **Only one bottom sheet on screen at a time.** Chained flows use step-in-place.
- Never nest a bottom sheet inside another sheet.
- Focus must move to the sheet on open; return to trigger on close.
- Trap focus while open (`role="dialog"`, `aria-modal="true"`).
- The primary action lives in the **footer**, not scrolled inside the body.

### 12.5 Examples

**Good:** an expense entry sheet with amount pad first, category grid second, remark optional, `Save` sticky at the bottom, `Cancel` inline, close button in the header, swipe-to-dismiss enabled.

**Bad:** a sheet that opens above another sheet, hides its Save button below the fold, has no focus trap, and closes only via the tiny × icon.

---

## 13. Dialogs

Dialogs are used **only** when a decision blocks progress or a task cannot be reversed.

### 13.1 When to use

- Destructive confirmation (delete, revoke, wipe).
- Missing required info before a critical action.
- Legal / consent gates.

### 13.2 When NOT to use

- Success notifications → use a toast.
- Non-blocking questions → use an inline prompt or bottom sheet.
- Marketing / education → use a card in-flow.

### 13.3 Anatomy

- **Max width:** 420 px on desktop, `calc(100vw - 2*var(--space-6))` on mobile.
- **Radius:** `--radius-lg` (20 px).
- **Elevation:** Level-3.
- **Backdrop:** `--overlay`, blocks pointer events.
- **Structure:** title (`--text-h3`), body (`--text-body`), 1–2 buttons (destructive = `--danger`, primary right).

### 13.4 Motion

- Enter: `spring.default` + `scale.modalEnter` (0.97 → 1) + fade.
- Exit: `ease.in`, `duration.exit`.
- Backdrop: fade only.

### 13.5 Rules

- Never more than **two** primary actions.
- The **safe** action is autofocused. The **destructive** action requires deliberate keyboard traversal.
- Escape closes, Enter confirms the safe path.
- Never open a dialog inside a bottom sheet without dismissing the sheet first.

### 13.6 Examples

**Good**

> **Delete this expense?**
> This will remove ₹450 (Groceries, Jul 12) from your history. You can undo for 10 seconds.
> [ Cancel ] [ Delete ]

**Bad**

> **Are you sure?** [OK]

Why bad: no context, no reversibility hint, single-button dialog offers no escape from the decision, wording is passive-aggressive.

---

## 14. Add button (docked primary action)

> **Changed in 2026.2.** This section used to describe a floating action button (FAB) at bottom-right, above the tab bar, where it sat over the last rows of a list; the tab bar showed a label only under the active tab. The add action is now **docked in the centre of the tab bar** and every tab keeps its label. The `data-tour="fab"` hook and the `Ctrl+N` shortcut are unchanged. See [UX_DECISIONS.md UX-2.4](UX_DECISIONS.md) and [ADR-0002](adr/0002-design-system-2026-2-surface-and-type-retune.md).

There is **exactly one add button**, and it triggers the screen's single most-frequent action.

### 14.1 Anatomy

- **Size:** 48 × 48 px circle, vertically centred in the 64 px bar.
- **Surface:** `--accent` (personal) / `--biz-accent` (on Business routes in Business mode). Flat fill, no gradient.
- **Icon:** `Plus`, 24 px, `--on-accent`.
- **Elevation:** `--shadow-sm`. No glow.
- **Name:** `aria-label` "Add expense" or "Add ledger". It has no visible label; it is the only filled circle in the bar.

### 14.2 Placement

- **Below `lg`:** the **third of five** tab-bar slots, in every mode (§18.1). It never changes position.
- **`lg+`:** the tab bar is hidden; the primary action is a button in the side nav or the page header.
- **Hidden** only on a ledger detail (`/business/[ledgerId]`), where "add" means a payment and the page has its own control. The slot stays empty so the other tabs do not shift.

### 14.3 Behaviour and motion

- **Tap:** opens the expense form — or the ledger form on Business routes.
- **Long-press (450 ms):** opens the quick-add sheet.
- **Press:** `scale: 0.94`, `duration.instant` `ease.press`; release on `ease.settle`.
- It does not hide on scroll, rotate, or pulse.

### 14.4 Rules

- Never use the add button for a destructive action.
- Never add a second filled button to the bar, and never float a control over scrolling content.
- The scroll container reserves the bar's height (§3.3), so no row is ever covered.
- Focus ring must be visible (2 px accent ring with a `--surface` offset, not `outline: none`).

### 14.5 Examples

**Good:** five slots — Home · Expenses · **+** · Analytics · Settings. Turning on Business mode gives Home · Expenses · **+** · Business · More; the add button has not moved.

**Bad:** a sixth column that pushes the add button off-centre; a floating button that covers the last expense row; an add button whose icon spins on press.

---

## 15. Charts

Charts are Visx, or plain SVG where the marks are simple bars. They are quiet, currency-aware, and always have a text alternative.

### 15.1 Chrome

- **Background:** transparent (inherits card).
- **Grid:** 1 px `--border-subtle`, horizontal only, 0.4 opacity.
- **Axis labels:** `--text-caption-size`, `--text-tertiary`, `--font-numeric` for values.
- **Tooltip:** `--chart-tooltip-bg`, 1 px `--chart-tooltip-border`, radius `--radius-sm`, `--text-body-sm`.
- **Legend:** `--text-caption-size`, chips of 8 × 8 with `--radius-sm`. Place it under the title when it shares a row with the Table toggle, otherwise below the chart.
- **Axis and tooltip type is HTML, not SVG text,** whenever the plot stretches with its container (`preserveAspectRatio="none"`), so labels never distort.

### 15.2 Color mapping

- Primary series: `--primary`.
- Secondary series: `--secondary`.
- Highlighted / hovered: `--accent`.
- Positive delta: `--success`.
- Negative delta: `--danger`.
- Anomaly band: `--warning-soft` fill, `--warning` stroke.
- Confidence band (rolling avg ±1σ): `--primary-soft` fill at 0.35 alpha.
- Category series use the category's own colour as a mark (§4.2a); labels beside them stay in text tokens.
- A quiet series (expected, baseline, non-selected days) is a mix of its colour with `--surface`, not a lower opacity, so it does not pick up whatever is behind it.
- Never use more than **6 distinct series** on a single chart. Above 6, switch to Top-N + Other.

### 15.3 Motion

- Line reveals: draw-in over `duration.slow`, `ease.out`.
- Bars: grow from baseline, `spring.gentle`, staggered `stagger.tight`.
- Never animate on scroll after first paint.
- Respect `prefers-reduced-motion`: render final state instantly.

### 15.4 Accessibility

- Every chart has a **text alternative**: either a `<table>` sibling or `aria-describedby` summary ("30-day rolling average, currently ₹1,240, up 4% from last month").
- **Implementation (M4):** wrap the chart in [`DataTableView`](../src/components/ui/DataTableView.tsx). It renders a 44 px "Table" toggle (`aria-pressed`, announced via a polite live region) that swaps the chart for a semantic `role="table"` built from the **same rows** as the chart, plus an `sr-only` summary while the chart is shown. Mark the visual `<svg>` `aria-hidden="true"`. Enforced by `chartTextAlternatives.contract.test.ts` and the SVG rule in `phaseFContracts.test.ts`; see [CONTRACT_TESTS.md §7](CONTRACT_TESTS.md).
- `DataTableView` takes an optional **`toolbarClassName`** to position the toggle row (for example, to pull it up beside a card's legend instead of spending a row on it). It changes placement only; the toggle keeps its 44 px target and name.
- Chart models (bars, budget markers, pace lines) share **one scale** that includes the reference value, so no bar or marker can overflow its track or overlap labels; labels always sit outside the plot area in normal flow.
- Every chart is keyboard focusable; arrow keys move through data points; Enter opens the tooltip.
- Chart colors are paired with **shape or label** — never encoded by color alone.

### 15.4a Daily spend bars (Home)

The Home hero's chart ([`SpendingStream`](../src/components/dashboard/SpendingStream.tsx)) is one bar per day of the month. It replaced an animated "water" stream that could not be read as data.

- **Scale:** square root, topped by the larger of the busiest day and the daily pace. A single large bill (rent, a card payment) no longer flattens every other day into the baseline. Because heights are not linear, the chart shows **no value axis**; exact amounts are in the tooltip.
- **Pace line:** dashed, `--text-tertiary`, drawn on the same scale as the bars, so "above pace" is always true to the data.
- **Marks:** days are a 42 % mix of `--accent` with `--surface`; today and the selected day are full `--accent`; anomaly days are `--warning`. A day with no spend is a 2 px tick on the baseline.
- **Axis:** day numbers 1, 8, 15, 22, 29, plus today.
- **Interaction:** each day has a full-height hit column. Tap or hover shows amount, day, and percent of the daily budget. With focus on the chart, Left/Right move between days that have spend and Escape clears.
- **Motion:** bars grow once from the baseline; reduced motion renders the final state.

### 15.5 Examples

**Good:** a rolling-average line with a ±1σ shaded band using `--primary` and `--primary-soft`, tooltip in `--font-numeric`, and a hidden `<table>` mirroring the data.

**Bad:** rainbow lines, glossy 3D bars, animated on every re-render, no legend, no keyboard access, values shown in a proportional font.

---

## 16. Icons

Icons are **Lucide-first**, inline SVG when custom.

### 16.1 Sizes

| Token         | px  |
| ------------- | --- |
| `--icon-xs`   | 14  |
| `--icon-sm`   | 16  |
| `--icon-base` | 18  |
| `--icon-md`   | 20  |
| `--icon-lg`   | 24  |

Icons inside tap targets never dictate the target size — the target is always ≥ 44 × 44 padding, with the icon centered.

### 16.2 Style

- **Stroke:** 1.75 px (Lucide default 2 tuned down for editorial calm).
- **Corners:** rounded (Lucide's `strokeLinejoin="round"`).
- **Fill:** none by default; filled variants only for _active_ toggle states.
- **Color:** inherits `currentColor`; set via `--text-*` or `--accent`.

### 16.3 Rules

- Decorative icons: `aria-hidden="true"`. **Never** a text alternative.
- Meaningful icons: `role="img"` + `aria-label` **or** a visible adjacent label.
- Icon-only buttons: **must** have `aria-label`.
- Never invent new icons if a Lucide equivalent exists.
- Never mix stroke widths in the same view.
- Category / merchant emojis are text glyphs, not icons — do not style them.

### 16.4 Examples

**Good**

```tsx
<button
  aria-label="Add expense"
  className="h-11 w-11 rounded-[var(--radius-md)]"
>
  <Plus
    aria-hidden
    className="h-[var(--icon-md)] w-[var(--icon-md)] text-[color:var(--text-inverse)]"
  />
</button>
```

**Bad**

```tsx
<button>
  <Plus size={12} color="#0F62FE" strokeWidth={4} />
</button>
```

Why bad: 12 px icon inside no-context button, no `aria-label`, custom color off-token, heavier stroke than the system.

---

## 17. Accessibility

WCAG 2.2 AA is the floor. AAA is the target on hero text.

### 17.1 Contract for every interactive element

1. **Focus-visible** ring is visible at all times. Never `outline: none` without a replacement.
2. **Tap target** ≥ 44 × 44 px (48 × 48 on primary CTAs).
3. **Keyboard operable** end-to-end. Tab / Shift-Tab, Enter, Space, Escape all behave.
4. **Semantic role** — a button is a `<button>`, a link is an `<a href>`. `<div onClick>` is banned.
5. **Name, role, state** exposed to assistive tech (`aria-*` where semantics don't cover it).
6. **Color is never the sole channel** — pair with icon, label, or shape.
7. **Contrast** ≥ 4.5 : 1 for body, ≥ 3 : 1 for large and iconography.
8. **Motion** honors `prefers-reduced-motion`.
9. **Live regions** for async updates that the user cannot see (sync status, toast).
10. **Text alternatives** for every non-decorative image, icon, and chart.

### 17.2 Forms

- Every field has a persistent, visible label.
- Errors use `role="alert"` and `aria-describedby`; never rely on red border alone.
- Required fields marked with visible `*` **and** `aria-required="true"`.
- Amount fields expose the currency via label _and_ `aria-label` ("Amount in Indian rupees").

### 17.3 Modals & sheets

- `role="dialog"`, `aria-modal="true"`, labeled by title.
- Focus trap while open; focus returns to the trigger on close.
- Escape closes; backdrop click closes non-destructive dialogs.

### 17.4 Charts & data viz

- Data table sibling or `aria-describedby` summary is mandatory — use `DataTableView` (§15.4).
- Keyboard traversal of data points with arrow keys.
- Never encode meaning in color alone.

### 17.4a Contract tests

Every component under `src/components/` ships with an accessibility contract test; CI fails otherwise. How to write one in under five minutes: [CONTRACT_TESTS.md](CONTRACT_TESTS.md).

### 17.5 Reduced motion

Every Framer variant reads `useReducedMotion()` and swaps translate/scale for a cross-fade at `duration.fast`.

### 17.6 Examples

**Good**

```tsx
<button
  aria-label="Delete expense"
  aria-describedby="expense-3-summary"
  onClick={handleDelete}
  className="h-11 w-11 rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-[color:var(--border-focus)]"
>
  <Trash2 aria-hidden />
</button>
```

**Bad**

```tsx
<div onClick={handleDelete} style={{ outline: "none" }}>
  <Trash2 />
</div>
```

Why bad: not a button, no focus ring, no label, no keyboard support.

---

## 18. Responsive Breakpoints

Mobile-first. Layout stacks, then unlocks at each breakpoint.

| Token | min-width | Typical device                  | Layout intent                          |
| ----- | --------- | ------------------------------- | -------------------------------------- |
| `xs`  | 0         | Small phone (iPhone SE)         | Single column, 16 px gutter.           |
| `sm`  | 640 px    | Large phone / small tablet      | Single column, 20 px gutter.           |
| `md`  | 768 px    | Tablet portrait                 | 2-column card grid, 24 px gutter.      |
| `lg`  | 1024 px   | Tablet landscape / small laptop | 3-column card grid, side nav appears.  |
| `xl`  | 1280 px   | Laptop / desktop                | 4-column card grid, 32 px gutter.      |
| `2xl` | 1536 px   | Wide desktop                    | Same as xl; content capped at 1200 px. |

### 18.1 Layout rules

- Never introduce a **fifth** column above `2xl` — density is the enemy of calm.
- Navigation shifts:
  - `< lg` → **bottom tab bar**: 64 px, opaque `--surface`, a `--border-subtle` top hairline, and **always five slots** — two destinations, the docked add button (§14), two more. Every tab shows its icon **and** label (11 px); the active tab gets an accent-tinted pill behind its icon and `aria-current="page"`.
    - **Personal:** Home · Expenses · **+** · Analytics · Settings.
    - **Business mode:** Home · Expenses · **+** · Business · More. Analytics and Settings move into **More**.
    - **More** is a disclosure, not an ARIA menu: a button with `aria-expanded` / `aria-controls` and a list of links above the bar. Tab moves through it, Escape closes it and returns focus to the button, tapping outside closes it. More shows as active when the current page is one of its destinations.
  - `≥ lg` → **side nav** with labels; the tab bar is hidden.
- Every top-level page starts with the shared [`PageHeader`](../src/components/layout/PageHeader.tsx): title (or month switcher) on the left, icon actions on the right. No page invents its own header row.
- Modals become **bottom sheets on `< md`** and centered dialogs on `≥ md`.
- Tables become **card lists on `< md`**. Never horizontal-scroll a data table on mobile.

### 18.2 Fluid vs. stepped

- Type, amounts, and hero spacing scale **fluidly** with `clamp()`.
- Grids and card padding step at breakpoints.

### 18.3 Examples

**Good:** dashboard renders a single stacked column at `xs`, two-column KPIs at `md`, four-column KPIs at `xl`, side nav from `lg` upward, the five-slot tab bar with its docked add button on `< lg`.

**Bad:** four-column KPI grid at `xs` (60 px per card, unreadable), a horizontal-scrolling transactions table on mobile, a full-height sidebar shown at 375 px width.

---

## 19. Animation Principles

Motion earns its place by answering "what changed?" Anything else is decoration and does not ship.

### 19.1 The seven principles

1. **Confirm, don't perform.** Motion must confirm a user or system action.
2. **Fast to feel, slow to notice.** Small = fast (`instant`/`fast`). Large = emphasis (`normal`/`emphasis`).
3. **One curve unless there's a reason.** `ease.out` is the default.
4. **Direction has meaning.**
   - Enter from below → new context (sheet, toast).
   - Enter from above → alert (banner).
   - Enter from left/right → navigation direction.
   - Fade only → cross-context (theme change, no spatial meaning).
5. **Stagger to tell a story, not to entertain.** Cap at 12 items, ≤ 480 ms total.
6. **Exits are snappier than entrances.** `duration.exit = 0.15s`, `ease.in`.
7. **Reduced motion is not a fallback, it is a variant.** Design it deliberately as a cross-fade.

### 19.2 Choreography

- The add button never animates away or changes slot; opening a sheet does not move the bar.
- Toasts stack from the top-right (desktop) / top-center (mobile), oldest first.
- Chart reveals begin **after** their card enters, not simultaneously.
- Loading skeletons pulse at **1.4 s** cycles — slow enough to feel calm.

### 19.3 What we don't do

- No parallax on money.
- No spinning-globe or "AI thinking" flourishes.
- No looping animations on the dashboard.
- No confetti on money events unless the user opted into celebrations.
- No haptics without a user action.

### 19.4 Examples

**Good**

- Adding an expense: add button presses to `scale: 0.94` → bottom sheet enters with `spring.water` → on save, sheet exits with `ease.in` → new row appears with `stagger.tight` in the list.
- Toggling budget health: page background shifts from `--page-bg` to a slightly warmer value over `duration.emphasis` `ease.inOut`; sticky bars follow because they read the same token.

**Bad**

- Every card pulses on hover.
- Charts re-animate on every filter change.
- A giant confetti burst when the user records rent.

---

## 20. Cross-cutting rules (the short list)

1. Use **tokens** — never hex, never inline durations, never off-scale spacing.
2. **One primary action per screen.** One add button, docked in the tab bar.
3. **Every screen has five states:** empty, loading, error, offline, success.
4. **44 × 44 minimum** for anything the thumb touches.
5. **Focus-visible always.**
6. **Color is never the sole channel.**
7. **Money is never truncated silently** and is always locale-formatted.
8. **Motion has meaning** or it does not exist.
9. **Dark and Light are peers**, not variants.
10. **Ask before deviating** — the design system is the contract.
11. **Closer is lighter.** A surface nearer the user is never darker than the one behind it; no card inside a card.
12. **Sentence case, two families.** No uppercase labels, no italics, no monospace money.
13. **Category colour is a dot, a tint, or a mark** — never a fill behind text. Text on a token fill is `--on-accent`.

---

## 21. Governance

- This document is versioned with the app. Breaking token changes require a `docs/CHANGELOG.md` entry.
- New tokens are proposed via PR that updates both `src/app/globals.css` **and** this doc in the same commit.
- Component-level contracts (props, states, a11y) live in `src/__tests__/componentContracts.test.ts`, `accessibilityContracts.test.ts`, and `designTokens.test.ts` — those tests are the enforcement layer.
- When a component drifts from a token, the fix is to align the component to the token, not the token to the component.

---

## 22. UI Evolution & Versioning

The design system is a living surface. This section is the **contract for how it changes** so a future engineer or AI agent can propose, deprecate, and version tokens and components without breaking downstream consumers. The intent is to make evolution cheap, drift expensive, and history readable.

### 22.1 Versioning model

- **The design system is versioned with the app.** There is no separate DS release train — a token or component that ships in app version `X.Y.Z` is authoritative for that version.
- **Semver of _intent_, not just of _tokens_:**
  - **Major** — a token is removed, renamed, or has its semantic meaning changed (e.g., `--color-danger` remapped to a different hue family, or `--space-4` re-quantised). Also: a component prop is removed, or default behaviour changes in a way an existing screen would notice.
  - **Minor** — a new token, a new component, or a new variant is _added_. Existing consumers keep working.
  - **Patch** — non-visual clarifications (docs, tests, JSDoc, contract-test coverage).
- Every version-affecting change lists its DS impact in [`CHANGELOG.md`](CHANGELOG.md) under the app version it ships in. Major DS changes additionally require an [ADR](adr/) explaining the rationale.

### 22.2 Proposing a new token, component, or variant

1. **Check that no existing token or component already carries the semantic meaning.** Reuse beats invention. If a screen wants "a slightly warmer amber", it uses the existing amber token — it does not add a new one.
2. **Write the definition in both places atomically:** `src/app/globals.css` (or the relevant token file such as `src/lib/motion/tokens.ts`) and the corresponding section of this document. A PR that updates one without the other is rejected.
3. **Extend the contract tests** in `src/__tests__/designTokens.test.ts` (and `componentContracts.test.ts` / `accessibilityContracts.test.ts` if a component is involved). Contract tests are the enforcement layer — a token that no test references does not exist.
4. **Cite the ownership.** In the doc entry, name the section it belongs to (§4 Colors, §10 Inputs, etc.). Cross-cutting additions go into §20 "Cross-cutting rules".
5. **Prefer additive over destructive.** New variants ship alongside old ones; deprecation runs on its own schedule (§22.3).

### 22.3 Deprecating a token, component, or variant

Deprecation is a two-phase, minimum-one-release process — never a delete-in-place.

- **Phase 1 — Announce.**
  - Mark the token or component `@deprecated` in code (JSDoc / CSS comment) with the version it will be removed in and the replacement to migrate to.
  - Add a "Deprecated in vX.Y.Z" row to the owning section of this document with the same information.
  - The token or component continues to work; contract tests keep enforcing it.
  - Add a lint or contract-test entry that surfaces new usages as a warning (so no new consumers appear during the deprecation window).
- **Phase 2 — Remove.**
  - Only after every consumer has migrated (grep confirmed, contract tests updated).
  - The removal is a **Major DS change** (§22.1), gets an [ADR](adr/), and a [`CHANGELOG.md`](CHANGELOG.md) entry.
  - The doc section moves the row from "Deprecated" to "Historical" with the version the removal shipped in, so future readers can trace it.

**Never:**

- Delete a token in the same PR that announces its deprecation.
- Reassign an existing token to a new value without going through Phase 1 → Phase 2 first (silent remap is the highest-severity DS bug — it changes every screen without warning).
- Rename a component prop without a Phase-1 deprecation window (breaks consumers).

### 22.4 Evolving motion, elevation, and typography scales

These three families are the most sensitive to drift because they are physical (feel, depth, rhythm) rather than semantic. Any change to §1 Typography, §7 Elevation, §8 Motion, or §19 Animation Principles additionally requires:

- Screenshot / video diff attached to the PR (before / after) so reviewers can _see_ the change.
- A note on `prefers-reduced-motion` behaviour if motion is touched.
- Confirmation that the change does not violate the WCAG AA contrast contract (§17) or the 44 × 44 px touch-target contract ([`IMPLEMENTATION_RULES.md`](IMPLEMENTATION_RULES.md)).

### 22.5 Cross-references

- **Precedent for interaction decisions the change affects:** [`UX_DECISIONS.md`](UX_DECISIONS.md).
- **The engineering contracts that enforce the change:** [`IMPLEMENTATION_RULES.md`](IMPLEMENTATION_RULES.md).
- **The narrative / feeling the change must not violate:** [`EXPERIENCE_VISION.md`](EXPERIENCE_VISION.md).
- **The per-screen composition the change ripples into:** [`SCREEN_GUIDELINES.md`](SCREEN_GUIDELINES.md).
- **The Product Experience family this doc sits inside:** see the family map in [`AI_AGENT_HANDBOOK.md §1`](AI_AGENT_HANDBOOK.md).

### 22.6 What this section is not

- Not a component library changelog — that lives in [`CHANGELOG.md`](CHANGELOG.md) under each app version.
- Not a design-review protocol — reviews follow the ordinary sprint acceptance-criteria flow ([`SPRINT_BOARD.md`](SPRINT_BOARD.md)).
- Not a place for new tokens themselves — those go into their semantic section above.

The purpose of §22 is one thing: **make the process of changing the design system as legible as the design system itself.**

---

**Last reviewed:** 2026-12-02
