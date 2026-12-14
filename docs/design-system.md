# TraderNote · Workspace UI System

Status: active · Last updated: 2026-12-14  
Scope: app shell, home, command search, note editor, review hub. Other views migrate
incrementally.

This document is the source of truth for the modern workspace layer. It does not replace
`src/styles/design-tokens.css`; it explains how the shell and page-specific layers use those
tokens and where each rule lives.

---

## 1. Principles

1. **Chrome is quiet, content is loud.** Navigation, toolbars and panels stay neutral. The
   note body, project title and the next action get the contrast.
2. **One accent per surface.** The default dark workspace uses a single soft blue
   (`#8AA9FF`). Color is a signal, not decoration.
3. **One UI typeface.** All chrome uses Noto Sans SC. Long-form reading is the only
   exception: note bodies and textbook pages use Noto Serif SC.
4. **4 / 8 spacing.** Every gap, padding and control height comes from the 4 / 8 rhythm.
5. **One shape family.** Radii are 6 / 8 / 10 / 12 / 14 / 18 / 20; cards and panels share
   one border treatment and one shadow language.
6. **No retro chrome in new work.** No uppercase mono labels, no slash-separated section
   tags, no paper cards, no decorative grids, no colored heading text for ordinary content.
7. **State is always visible.** Hover, active, selected, focus, busy and error states use
   one token each and never rely on color alone.
8. **Scoped migration.** New styles go into a page stylesheet loaded after `index.css`;
   do not keep appending overrides to the legacy file.

---

## 2. Color

### 2.1 Dark workspace (reference)

| Role | Token | Value |
|---|---|---|
| App background | `--ln-bg-app` / `--home-bg` | `#0A0B0D` |
| Panel / card | `--ln-bg-surface` / `--home-surface` | `#101216` |
| Subtle surface | `--ln-bg-subtle` / `--home-surface-2` | `#16191F` |
| Strong surface | `--home-surface-3` | `#1C2027` |
| Hairline | `--ln-border-subtle` / `--home-line` | `rgba(255,255,255,.07)` |
| Border | `--ln-border` / `--home-line-strong` | `rgba(255,255,255,.10)` |
| Primary text | `--ln-text-primary` / `--home-ink` | `#F4F5F7` |
| Secondary text | `--ln-text-secondary` / `--home-ink-2` | `#A5ABB5` |
| Muted text | `--ln-text-muted` / `--home-ink-3` | `#8A909B` / `#717884` |
| Accent | `--ln-accent` / `--home-accent` | `#8AA9FF` |
| Accent hover | `--ln-accent-hover` | `#AAC0FF` |
| Accent soft | `--ln-accent-soft` | `rgba(138,169,255,.12)` |
| Success | `--ln-success` | `#7FD6A6` |
| Warning | `--ln-warning` | `#E6B86A` |
| Danger | `--ln-danger` | `#E58F88` |

Rules:

- Use the **solid** surface for panels; use `rgba(255,255,255,.03–.06)` only for transient
  hover or inset fields.
- Borders are hairlines, never 2px outlines except focus rings and active indicators.
- Success/warning/danger are reserved for state. Do not use them as brand accents.
- The command palette and shell chrome may use the fixed soft blue even when the user has
  selected another accent. Page content should follow `--ln-accent` when it has a reason to.

### 2.2 Light theme

The light theme keeps the existing warm paper / leaf palette from `design-tokens.css`.
Layout, spacing, typography and component rules still apply. Do not hardcode dark colors
into a page that must also render in light mode; use the semantic tokens.

### 2.3 Reading surface

Note bodies, textbook pages and other long-form reading use the reading tokens, not the
workspace accent:

- Body: `--ln-font-reading` (Noto Serif SC Variable), 16.5–17px / 1.9.
- Headings: same family, 600 weight, ink color; no accent-colored headings.
- Links: accent color, underline on hover only.
- Code and tables: `--ln-bg-subtle` blocks with hairline borders.

---

## 3. Typography

### 3.1 Families

| Role | Family | Notes |
|---|---|---|
| UI (shell, home, editor chrome) | `"Noto Sans SC Variable"` | Bundled locally via Fontsource. |
| Reading | `"Noto Serif SC Variable"` | Bundled locally; reading pages only. |
| Code / keycaps | `ui-monospace, "Cascadia Mono", Consolas` | Labels only, never body copy. |

### 3.2 Scale

| Token / use | Size | Line height | Weight |
|---|---|---|---|
| Page display (home H1) | 30px | 1.35 | 600 |
| Editor title | 24px | 1.3 | 600 |
| Card title | 22–26px | 1.35 | 600 |
| Section title | 15px | 1.5 | 500–600 |
| Body / UI | 13–14px | 1.5–1.6 | 400–500 |
| Compact UI | 12px | 1.45 | 400–500 |
| Labels / meta | 11px | 1.35 | 500 |
| Micro / counts | 10.5px | 1.2 | 500–600 |

Rules:

- UI copy never goes below 10.5px. Long text stays at 13px or above.
- Use 600 for titles and active navigation; 500 for labels and controls; 400 for body.
- Numbers use `font-variant-numeric: tabular-nums` when they align in a column or change.
- Letter-spacing is `0` for Chinese; Latin display titles may use `-0.01em` to `-0.02em`.
- No all-caps labels in new work. The only uppercase allowed is a keyboard keycap.

---

## 4. Space, shape and elevation

### 4.1 Spacing

`4 · 8 · 12 · 16 · 24 · 32 · 48 · 64`

| Use | Value |
|---|---|
| Page padding (wide) | 36–48px |
| Page padding (narrow) | 24–32px |
| Card padding | 20–24px |
| Panel padding | 16–22px |
| Section gap | 16–24px |
| Control gap | 6–10px |
| Row height (nav / lists) | 34–36px |
| Toolbar height | 44px |

### 4.2 Radii

| Use | Radius |
|---|---|
| Keycap, tag | 4–6px |
| Small button, icon button | 6–8px |
| Input, row | 8–10px |
| Card | 12–14px |
| Page-level panel | 18–20px |
| Pill / badge | 999px |

### 4.3 Borders and shadows

- Default border: `1px solid var(--ln-border-subtle)`.
- Emphasized border: `1px solid var(--ln-border)`.
- Card shadow: `0 24px 64px rgba(0,0,0,.22)` plus a 1px inset top highlight where the
  surface needs separation.
- No glow, no neon, no multi-layer colored shadows.
- Focus ring: `2px solid var(--ln-focus-ring)` with `outline-offset: 2px`.

---

## 5. Layout

| Region | Size |
|---|---|
| Global navigation with note tree | 260px |
| Global navigation collapsed | 68px |
| Topbar | 52px |
| Home content max | 1120px |
| Note tree inside navigation | 240px content width |
| Editor inspector | 320px |
| Note reading column | max 760px |
| Review workspace | max 1120px |
| Graph filter panel | 220px (200px ≤1280px) |
| Graph inspector | 310px (280px ≤1280px) |
| Plan day panel | 320px (overlay below 1240px) |
| Plan task rail | 360px |
| Command palette | 640px |

Breakpoints:

- `≤ 1180px`: page padding drops to 32px.
- `≤ 980px`: two-column page grids collapse to one; note navigator stays as a panel.
- `≤ 760px`: page padding 20–24px; header stacks; topbar status text and keycap hide.
- `≤ 520px`: compact type; metadata hidden where it duplicates the title.

---

## 6. Components

### 6.1 Global navigation

- 232px expanded; brand row 52px tall so it aligns with the topbar.
- Brand: 30px mark, 13.5px wordmark, 10.5px subtitle. Collapse control 28px, inside the
  brand row.
- Two groups: `工作区` (首页 / 复习) and `探索` (图谱 / 计划 / 资料); 10.5px muted
  group labels. There is no separate `笔记` item: the note tree is the notes entry. The
  `学习` workspace shortcut is temporarily removed; the learning queue remains reachable
  through the existing project/scene flows.
- On every workspace view the rail is 260px and embeds the note list below the groups. The
  note tree is not a second column: it is part of the same navigation, with its own `笔记`
  header button, a filter action and "新建根项目" footer. The header button opens the full
  editor view; clicking a row opens that note. The topbar command search is the single note
  search; the tree header no longer carries a duplicate search field or a second new-project
  button.
- Item: 36px tall, 17px icon, 13px / 500 label, 8px radius, 10px horizontal padding.
- Hover: `--ln-bg-subtle`. Active: `--ln-accent-soft` background, primary text, accent icon.
  No left bar.
- Footer: hairline top; privacy/settings rows; local-first note with a 6px success dot. The
  note tree's new-project footer sits above this global footer.
- Collapsed: 68px; brand and collapse control stack; labels and footer note hide.

### 6.2 Topbar and command search

- Topbar 52px, surface background, hairline bottom, 16px left padding.
- Search trigger: 34px tall, max 420px, 9px radius, inset app background, hairline border.
  Search icon 15px, placeholder 12.5px, shortcut keycap 10px.
- This is the single search entry: the note tree exposes filters instead of a second note search,
  and the graph page no longer renders a page-local search field.
- Hover: border strengthens and background lifts one step. Press: 1px downward nudge.
- Command palette: 640px wide, 14px radius, top-positioned (`10vh`), solid surface,
  56px result rows, grouped results, quiet counts, keyboard footer.
- Right status: 28px pill; shield icon; text hides below 900px but the accessible name stays.

### 6.3 Home

- Header: date 12px, H1 30px / 600, one supporting line 14px, mode pill on the right.
- Quick capture: 56px field, plus icon, Enter keycap, tonal create button.
- Focus card: 20px radius, layered surface, label + status, title 26px, progress, queue,
  one white primary action.
- Rail: overview card (2×2 stats, weekly row) and review card. Cards 18px radius.
- Profile footer: hairline top, one row; no box.
- One white primary action per screen; all other actions are tonal or text links.

### 6.4 Note editor

- **Navigator**: embedded in the global rail on every workspace view (260px rail; 240px
  content); no second column. Header 52px, title 13px / 600, a 30px filter button.
  Filters 28px, tree rows 34px, footer "新建根项目" 34px. The rail's own
  collapse control hides the tree with it.
- **Editor header**: app background, hairline bottom, 14–24px padding. Breadcrumb 11px;
  title input 24px / 600 sans; meta 11px; `简测` tonal 30px button.
- **Toolbar**: 44px minimum strip, surface background, hairline bottom; icon buttons 28px;
  16px icons; grouped with 1px separators. The three AI actions are 32px outlined buttons
  (1px border, 8px radius, 14px icon, 11.5px label, 8px gap). The toolbar may wrap to a
  second row when the reading column is narrow so the AI tools stay discoverable.
- **Reading column**: max 760px, centered, 40–48px side padding, serif body 16.5px / 1.9.
- **Inspector**: 320px, surface, hairline left. Tabs 42px / 12px, active blue underline;
  cards 12px radius with 48px heads; body 12px.
- **Editor primary action**: the next learning action stays a white button only where it is
  the single main action. Inline tools (简测, 关联) are tonal or text.

### 6.5 Review hub

- Page: max 1120px, 32–48px padding, app background with one soft accent glow.
- Header: H1 30px / 600 sans, one supporting line 14px; the knowledge/project scope
  switch is a 30px segmented pill with an accent-soft active state.
- Overview: four quiet stat cells in one bordered card; 11px labels, 22px tabular numbers.
  Below 1100px the type steps down to 11.5/20px; below 980px the cells become a 2×2 grid and
  below 700px a single column.
- Strategy: a full-width three-cell segmented control, 34px tall, accent-soft active state,
  with the explanation below in 11px muted text.
- Focus card: 20px radius, surface background, 24px padding; title 26px / 600 sans; meta
  chips 11px; excerpt 14px / 1.75; related map uses accent-soft nodes and accent lines. The
  card keeps its natural height and the whole page scrolls; the card never scrolls internally
  or clips its related map. The sticky action dock follows the page.
- Carousel previews: 17% side cards at 55% opacity, no rotation; hidden below 1100px.
- Action dock: sticky bottom bar, surface background, hairline, 14px radius; 简测 is a
  34px outlined button and 开始复习 is the single white primary action.
- Project scope: 280px project browser + detail card; tree rows 34px; the detail ends in
  one white primary button.

### 6.6 Knowledge graph

- Page: full-height dark canvas with the shared neutral chrome. H1 30px / 600 sans, one
  supporting line 14px. Header grid: heading on the first row, stats + view switch on the
  second; 12px stat labels, 16px tabular numbers, 12.5px view tabs. Below 1180px those rows
  stack so the stats never squeeze. The topbar command search is the single note search;
  there is no page-local graph search field.
- Filter panel: 220px, surface, section labels 12px / 600, rows 12.5px, 30–32px tall.
  It is hidden by default at ≤1440px so the canvas keeps its width; the `筛选` toggle restores
  it. Below 1080px the inspector hides instead of squeezing the canvas. The first panel block
  is graph query: a 32px search field and up to six results with a match reason and direct
  relation count; an empty query shows the most connected knowledge hubs instead of a second
  page-level search entry. Below 980px the hub suggestions hide so the query keeps only its
  32px field inside the scrollable filter strip.
- Workspace: 220px filter + flexible canvas + 310px inspector; 200 / 280px at ≤1280px.
  Canvas header: breadcrumb 12px, title 15px, subtitle 12px; legend 12px.
- Nodes have no card shell: a 56px orbit (66px for projects/aggregates), a 160px text column,
  16px / 600 title (17px for projects), 13px muted meta. Community nodes use a filled accent
  core and a 16px member count. Regions are 1px dashed hairlines with a 13px label; they are
  omitted inside a focused community so the ring stays legible.
- Edges: knowledge links and learning-path steps use the accent at 1.9–2.2px; hierarchy and
  co-project context use muted text at 1.35px, dashed for context. Edge labels stay hidden;
  node meta and the legend carry the meaning.
- Ring layout: one community shows at most 8 / 12 / 20 nodes for sparse / balanced / dense,
  with the remaining count in the `当前收起 N 个节点` pill. The ring radius is the smallest
  that avoids collisions, so the default community view stays around 0.7–1.0 zoom.
- Learning path: four phases per row in a serpentine, 210×310px spacing, one weak checkpoint
  above or below each phase, no minimap. The first phase starts at the root's left; the path
  reads left→right, then right→left.
- Inspector: 310px surface; eyebrow 11.5px, title 20px / 600 without a duplicate type badge,
  tags 11.5px, mastery panel 12–13px, related rows 13px + 11.5px. Actions sit on a sticky
  bottom edge: tonal secondary buttons in the first row and one full-width white primary
  below; two-action project cards keep both on one row.
- Edge provenance is a trust signal, not decoration. `原文明确` (`extracted`) uses the accent
  and a solid line, `结构推导` (`derived`) uses muted text and a dashed line, and `模型推断`
  (`inferred`) uses warning color and never enters the main graph before the user confirms it.
  The inspector repeats the label in words so color is never the only cue.
- Edges are selectable. Selecting one opens the 关系证据 inspector instead of the node
  inspector: endpoint pair, provenance and relation badges, confidence, a one-line reason,
  a provenance hint, an explicit pending warning for inferred edges, endpoint switches and
  source-note open actions. Clicking the canvas closes it. The empty inspector shows the
  three-item evidence legend.
- Do not return graph text to the legacy 9–10px scale: chrome and metadata stay ≥11.5px,
  node titles and action labels ≥13px at their rendered zoom.

### 6.7 Buttons

| Variant | Use | Style |
|---|---|---|
| Primary | One main action per screen | Light ink background, dark text, 10px radius, 40px tall |
| Tonal | Secondary creation / AI actions | `--ln-accent-soft` background, accent text, 30–36px tall |
| Ghost | Toolbar and icon actions | Transparent, hairline on hover, 28–32px |
| Text link | Follow-up navigation | Accent text, 12px / 600, arrow moves 2px on hover |

### 6.8 Inputs

- Height 32–40px; 8–10px radius; app background; hairline border.
- Focus: border becomes accent, 3–4px soft accent ring.
- Labels are 11–12px muted; placeholders use muted text, never body text color.

### 6.9 Learning plan

- The plan page is calendar-first, in the spirit of Notion Calendar: the month is the
  page, not a chart embedded in a dashboard. H1 28px / 600 sans, compact plan switcher and
  a quiet `制定新计划` action. The header is identical in month, week and list: no paragraph,
  condition chips or overview cards; one 11.5px meta line holds the 13px progress, clickable
  next milestone, target date and remaining days.
- Plan rail: 360px on wide screens with two tabs. `当日任务` is the default: the selected
  day (today when nothing is selected) with all recurring tasks, one-off tasks, active
  structure projects and milestones, each with completion controls. `计划路线` holds the
  current phase, phase route, pending milestones and weekly load/adjust link. Clicking a
  date updates the task tab; clicking a phase moves the month to its start; a milestone
  opens its detail. The rail hides below 1240px, where the same day agenda opens as a
  320px overlay instead.
- Shared view toolbar: 48px tall. Month view shows the 20px month title plus prev/today/next;
  week view shows `第 N 周` plus its date range and prev/this-week/next; list shows
  `全部安排`. All three share the 30px `月历 / 周 / 列表` segmented switch, a quiet
  `调整计划` and one white `添加任务`.
- Month grid: 7 columns × 6 weeks, Monday first. Hairline cell borders, date number 11.5px
  top-right; today is a 22px accent circle. No cell cards, no weekend fill.
- Month events show real ranges for structure: a 2px accent track from start to due, with a
  left start cap, a right due cap and a small title tag at the first and last visible week.
  Middle weeks are unlabeled continuation. One-off execution tasks are neutral pills with a
  5px kind dot; milestones are violet pills with a glyph. Recurring work becomes a muted
  `N 项周期` line at the day cell's bottom-left, with the full list in the task rail.
  Completed events fade to 46%; overdue items carry a 2px danger inset; adjacent-month
  events stay hidden.
- Two primary event lanes are visible per week; the rest count into `+N`. Clicking a date
  updates the task rail; below 1240px the day agenda opens as a 320px overlay. Clicking an
  event opens its note or milestone detail.
- Week/list views use the same header, meta line and toolbar, full width and 12–13px type.
  Week cards are neutral surfaces with a 5px kind dot; structure cards use a thin accent
  left cap. The legacy overview cards and condition chips do not return in these views.
- Keep the plan page on the graphite surface scale: chrome 11.5–13px, event labels 11.5px,
  titles 13px+, never the old 8–9px timeline scale.

### 6.10 Plan composer

- The new-plan page shares the plan workspace's graphite surfaces and soft-blue accent.
  Header kicker 11.5px (`新建计划` / `编辑计划`), the plan title is a 24px / 600 borderless
  input inside a 12px-radius title card, and the condition summary is 11.5px with a quiet
  `调整条件` control.
- Materials card: 12px description, 32px outlined/tonal buttons, 34px video-link input.
  The AI draft action is accent-soft; `放弃草图` is ghost and `检查并确认写入` is the single
  white primary. Counts and draft state stay 11.5px faint.
- Composer: 200px palette + flexible timeline + 300px inspector, 14px outer radius. Palette
  title 18px, cards 13/11px, kind icons in accent/warning tint. Timeline toolbar 14px title,
  11.5px counts, neutral zoom controls. Inspector title 15px, labels 11.5px, inputs 12.5px,
  unit suffixes 10.5px.
- Timeline blocks: 44–46px tall, 12px titles and 10px metadata; project blocks use an
  accent-soft fill, execution blocks a muted warning fill. Selection is a 1px accent outline,
  not a coloured shadow.
- Conditions dialog: 14px radius surface, 15px title, 12.5px inputs and 28px weekday pills;
  same accent-soft active states. AI dialog: neutral header/body, dark input fields, white
  primary navigation; no indigo fills.
- Commit and library dialogs: 14px radius surface, faint 11px kickers (`写入前确认`,
  `本地资料`), 18px titles, 13px target card, four quiet stat tiles, 11.5px notices and 34px
  footer buttons; the confirming action is the single white primary. Library rows are inset
  surfaces with 12.5/11px text. The generating overlay uses a 52px accent-soft tile,
  13px message and accent dots, not indigo.
- Responsive: below 1080px the palette becomes a horizontal strip above the timeline and
  the inspector stays at 272px; below 900px the composer stacks palette, timeline and
  inspector, with the inspector fields on a two-column grid. The action row hides the draft
  autosave note before it wraps.
- No uppercase English kickers (`PLAN COMPOSER`, `PLAN MODULES`, `PROPERTIES`,
  `FINAL REVIEW`); use `新建计划`, `计划模块`, `属性`, `写入前确认`.

### 6.11 Material library

- The documents page uses the graphite surfaces and soft-blue accent. Title 24px / 600 and
  description 12px muted; `上传资料` is the page's only 36px white primary. Content is capped
  at 1200px with 30px side padding.
- Extractor settings: 12px-radius surface, 13.5px title with a 10px version pill, 11.5px hint
  and a 28px segmented control. The active segment is accent-soft with an accent-muted border;
  long queue/extraction notes live in a collapsed `处理说明与后台队列` details block.
- Status filters are 30px text chips with 10px tabular counts; active uses accent-soft. The
  refresh icon is 30px.
- Library: 200px category rail + flexible content, 14px radius. Category rows are 30px / 12px
  with an accent-soft active state. The content toolbar uses 34px search and sort controls.
  Groups are flat sections with a 32px header and hairline-divided rows — no nested row cards.
  File names 13px, format/size 9.5–10.5px, category/binding chips 20px, status 11.5px, graph
  note 10.5px. Ready is success green, processing accent, failed danger, stored/pending muted.
  Actions are 30px icon buttons plus a 28px secondary graph action; below 1280px the actions
  move under the row content.
- Dialogs: preview 14px radius, 18px title, 13px stats and 12px chunk text; the category dialog
  uses 28px category chips; destructive confirmation uses the danger fill with dark text.
  Dialog buttons stay 32–36px and the confirming action is white except deletion.
- Responsive: 1180px reduces the category rail to 180px; 900px stacks the rail above the
  content as wrapping category chips and makes search full width.
- Uppercase is reserved for file-format codes in chips (`PDF`, `DOCX`); chrome labels remain
  Chinese sentence case.

---

## 7. Motion and state

- Hover / active transitions: 150–180ms `cubic-bezier(.2,.7,.3,1)`.
- Buttons lift 1px on hover and return on press; rows do not move.
- Page entry: 420ms rise (8px) on first paint; stagger groups by 40ms.
- Dialog entry: 180ms fade + 6px rise + 0.988 scale.
- Reduced motion: disable entry animations, spinners and transforms; keep state changes.
- Every interactive control needs hover, focus-visible, active and disabled treatment.
- Active navigation and selected rows use the same accent-soft treatment across the app.
- **One selection at a time.** When a note is open (full editor or context preview), the
  note-tree row owns the selected state and workspace navigation items render inactive.
  When no note is open, the current workspace item is active and the note tree clears its
  active/selected state.

---

## 8. Accessibility

- Icon-only buttons always have `aria-label` and `title`.
- Grouped navigation uses `role="group"` with an accessible label; the visual label is
  `aria-hidden` to avoid duplicate announcements.
- Focus is always visible; never remove outlines without a replacement ring.
- Text contrast: primary ≥ 12:1, secondary ≥ 7:1, muted ≥ 4.5:1 on the surface it sits on.
- Do not use color alone: pair state color with text, an icon or a dot plus label.
- Keyboard order follows visual order; dialogs trap and restore focus.
- Touch-sized controls remain at least 44px where the app is used on touch; desktop-only
  chrome may use 28–36px but must stay at least 24px.

---

## 9. Implementation map

| File | Responsibility |
|---|---|
| `src/styles/design-tokens.css` | Global primitives and default dark/light theme. |
| `src/index.css` | Legacy app styles; not a place for new page systems. |
| `src/styles/home.css` | Home scoped system (`.quiet-home-page`) and home shell tokens. |
| `src/styles/shell.css` | Global navigation, topbar, shell tokens and the integrated note tree. |
| `src/styles/editor.css` | Note editor chrome, toolbar, reading column and inspector. |
| `src/styles/review.css` | Review hub, picker controls, project scope and review tokens. |
| `src/styles/graph.css` | Knowledge graph chrome, canvas nodes, inspector and path layout. |
| `src/styles/plan.css` | Calendar-first plan workspace, month grid, day panel and legacy views. |
| `src/styles/plan-builder.css` | New-plan composer, conditions dialog, timeline blocks and AI dialog. |
| `src/styles/documents.css` | Material library, category rail, document rows and document dialogs. |
| `src/components/CommandPalette.css` | Command palette surface and interaction. |

Load order in `src/main.tsx`:

1. Fonts
2. `index.css`
3. `katex`
4. `home.css`
5. `shell.css`
6. `editor.css`
7. `review.css`
8. `graph.css`
9. `plan.css`
10. `plan-builder.css`
11. `documents.css`

Scoping rules:

- Home styles live under `.quiet-home-page`; shell tokens for home under
  `[data-view="home"]`.
- Editor chrome lives under `.loginote-app-shell[data-view="editor"]`.
- Global shell styles target `.workspace-navigation` / `.workspace-topbar` and never leak
  into page content by class.
- Dark color overrides are scoped under `.dark` so light mode still uses paper tokens.
- Do not edit `index.css` for new visual systems; add a scoped stylesheet and load it last.

---

## 10. Migration checklist

Before marking a view as migrated:

- [ ] Chrome uses Noto Sans SC; reading surfaces use Noto Serif SC.
- [ ] No new serif UI titles, uppercase mono labels or slash-separated tags.
- [ ] All colors come from tokens; no new `#4FD8FF`, `#7BE4FF` or navy backgrounds.
- [ ] Spacing uses the 4 / 8 scale; cards use the shared radius/border/shadow.
- [ ] One primary action; secondary actions are tonal, ghost or text.
- [ ] Hover, active, selected, focus, disabled and error states are present.
- [ ] 1280, 1024 and 760 widths checked; no horizontal overflow.
- [ ] Light theme checked when the view supports it.
- [ ] `npx tsc --noEmit` and `npm run build` pass.

---

## 11. Do / Don't

**Do**

- Let negative space do the hierarchy work.
- Use one accent and one state color per meaning.
- Put the primary action at the natural end of the reading/task flow.
- Use a 12–14px radius for cards and 8px for controls.
- Keep labels short and in normal case.
- Make the reading column comfortable before making the chrome decorative.

**Don't**

- Mix serif UI headings with sans body chrome.
- Add a new border color, shadow or radius per component.
- Use a bright accent for large blocks of text.
- Put more than one white primary button on the same screen.
- Use all-caps English labels for Chinese UI.
- Reuse a legacy class name that another page already styles (`home-focus`, `home-page`).

---

## 12. Known open work

- Reader, flow, plan and mobile prototype still use the legacy visual layer.
- The full-screen Socratic review conversation still uses the legacy visual layer; the
  review hub is migrated.
- The `学习` workspace shortcut is hidden for now; native scripts that enter the learning
  queue through that button will need the remaining project/scene entry path.
- MDXEditor's format tooltips are still English; the visible block-type control and its
  options are translated to Chinese in `MdxNoteEditor.tsx`.
- The light theme has the new layout but has not been visually audited on every page.
