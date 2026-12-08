<p align="center">
  <img src="docs/assets/tradernote-readme.svg" width="144" height="144" alt="TraderNote Logo" />
</p>

<h1 align="center">TraderNote · Where Understanding Grows into Knowledge</h1>

<p align="center">
  <strong>A Local-first Agentic Learning Workspace</strong>
</p>

<p align="center">
  Start from a learning or training plan. Connect textbooks, videos, source material, quick tests, recall practice, and a personal knowledge graph into a sustainable learning and training path.
</p>

<p align="center">
  <a href="https://github.com/free-yenyuan/traderNote/releases"><img src="https://img.shields.io/badge/Release-v1.2.0-2F5743?style=flat-square&amp;logo=github&amp;logoColor=white" alt="Desktop version 1.2.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows-557A62?style=flat-square" alt="Platform Windows" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square&amp;logo=electron&amp;logoColor=white" alt="Electron 35" />
  <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&amp;logo=react&amp;logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-0F766E?style=flat-square&amp;logo=tailwindcss&amp;logoColor=white" alt="Tailwind CSS 4" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-C98A3D?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  English | <a href="README.md">中文</a>
</p>

<p align="center">
  <a href="https://github.com/free-yenyuan/traderNote/releases"><strong>Download for Windows</strong></a>
  · <a href="#core-capabilities">Features</a>
  · <a href="#tech-stack--source-layout">Dev Docs</a>
  · <a href="https://github.com/free-yenyuan/traderNote/issues">Issues</a>
  · <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

TraderNote is a local-first AI learning workspace built on top of [LogiNote](https://github.com/GlimmerElve/LogiNote-Chinese-version-), redesigned for the long-term learning needs of traders.

Trading is not something you "finish studying" — it is a discipline practiced over years: internalizing rules, planning before the session, reviewing after it, and updating your playbook as market conditions invalidate what you believed. Generic study tools don't model that loop. TraderNote does.

> **Architecture note:** trading projects switch into a *training narrative* while keeping the same project tree, scheduling, review engine, and mastery state machine. Non-trading projects keep the original general learning structure. The core engine is domain-agnostic; trading is the first vertical, not the ceiling.

## Quick Start

1. Grab a Windows installer from [Releases](https://github.com/free-yenyuan/traderNote/releases) and launch TraderNote.
2. Configure your model provider, base URL, API key, and model name in Settings. Basic notes and local data management work without any cloud model; AI workflows need a configured provider.
3. Create a learning or training plan: set your weekly capacity, daily investment per plan, and study days, then confirm the plan sketch. Trading projects use training goals, training tasks, and review templates.
4. Open today's leaf project, generate learning or training tasks, link knowledge points, and attach textbooks, video transcripts, or reference charts as needed.
5. Loop through reading, quick tests, recall, review, and scenario practice — feed discovered gaps back into your notes.

Supported providers: OpenAI-compatible APIs (DeepSeek configured by default), Anthropic Claude, Google Gemini, and Ollama.

## Core Capabilities

### Learning Planning: Organized Around Leaf Projects

- Learning is organized by project trees, dates, milestones, and acceptance criteria — not a flat to-do list.
- Each plan's "daily investment" becomes the default study time for leaf projects; individual leaf projects can override it.
- Your weekly capacity is shared across all plans; weekly load counts both leaf projects and standalone tasks without double-counting.
- AI planning organizes the plan around your actual goals, attached material, and real prerequisite relationships — no fixed "core 20% + extension" template. Prioritization is a planning decision, not a fixed ratio.
- Optional web search can enrich course structure and prerequisites; planning degrades gracefully when search fails instead of blocking the whole flow.

### Trading Training: Long-Term Deliberate Practice

Trading projects change only the narrative and practice artifacts — not the underlying mechanics.

- Training goals are written as observable outcomes: recognizing when a setup applies, writing out invalidation conditions, knowing when *not* to trade, and stating stops, position size, and R-multiple targets.
- Each training page states the artifact you should leave with: a read rules card, a pre-session plan, a post-session review, or a case judgment.
- Recall templates scaffold pre-session plans, post-session reviews, rules cards, and case judgments — scaffolding, not substitutes for your own judgment.
- Rules cards are regular knowledge-point notes with bidirectional links, graph navigation, review scheduling, and study records.
- Quick tests and feedback evaluate conditions, triggers, invalidation, risk, and execution — never single-trade P&L.
- No real-time quotes, charting terminals, broker APIs, or trade logs. Trading-domain recognition is a presentation gate, not a trading-capability endorsement.

### Personalized Textbooks: From Tasks to Readable Content

- Textbooks are generated from project goals, learning tasks, knowledge-point notes, and your attached material — with chapters and source references preserved.
- Material can be bound to projects; child projects inherit material from parent projects, without mixing in sibling or unrelated plans.
- Bind public subtitles from YouTube / Bilibili videos, playlists, or local `.srt` / `.vtt` / `.txt` transcripts. Bindings download immediately and are saved as local `.md` material with the original source URL preserved. Playlists expand into individual videos; Bilibili collections expand into their episodes.
- Video transcripts and textbook figures can become reference snippets; Chinese and English figure captions (e.g. `图4-10`, `Figure 4-41`) are matched, with optional vision-model descriptions.
- Knowledge points, textbook content, user recall, personal cognition, and reference material are managed separately — textbook examples are never treated as your own conclusions.
- The Agent can query generation status, prepare generation, resume tasks, revise specific chapters, and stop textbook tasks within tool permissions and confirmation scopes.

### Quick Tests: Check Understanding, Not Recall

- Short targeted questions are generated from knowledge-point content and reference material, checking specific criteria behind "concepts, judgments, reasoning."
- Question types include comparison, counterfactual, diagnosis, prediction, construction, and evidence-gap — designed to surface content you feel familiar with but cannot yet apply.
- Per-question feedback identifies what's still missing. Untested or assisted answers are never counted as independent mastery.

Quick tests, mastery levels, and learning profiles are learning aids — not objective certifications, and no substitute for verifying answers and sources yourself.

### Personal Cognition RAG: Organizing What You've Already Said

The material library answers "what does the reference say"; the cognition library answers "how did I understand and explain this at the time." They are different knowledge sources.

- Cognition entries are collected from your saved recall answers and review responses, with sources and original wording preserved.
- Textbook content, AI analysis, or arbitrary project graphs are never treated as your internalized understanding.
- A dedicated cognition window lets you inspect cognition blocks and their relations, find orphan nodes and broken links, and organize them on a graph.
- A dedicated cognition assistant can query, discuss, and prepare changes; actual additions, edits, deletions, and relation changes require previewing the exact change and confirming via a confirmation card. Saying "I realized..." in casual chat does not authorize a write.
- Change and source history is preserved so you can trace how your understanding evolved. Recorded cognition reflects what you expressed — not proof that it is universally true.

### Agent: Learning Work Through Tools

- Query and operate on notes, projects, plans, study capacity, knowledge points, material bindings, textbooks, and other business objects.
- Multiple conversation tabs, each with its own session and bound working objects; bindings can be re-targeted with "Use current page."
- States include running, queued, awaiting-confirmation, and stopped, with an adjustable tool-call budget.
- Tabs are not infinite parallelism: shared drafts, approvals, tasks, and writes still have owners and concurrency boundaries.
- The general assistant and the cognition assistant have separate tool scopes. The Agent is not a free-form shell — it cannot execute arbitrary system commands, modify arbitrary files, or bypass confirmations.

### Notes, Recall, and Review

- **Bidirectional links**: `[[Note Title]]`, `[[Original|Alias]]`, knowledge-point notes, backlinks, and graph navigation.
- **Editing and reading**: Markdown, rich text, source mode; formulas, diagrams, and structured content.
- **Flow learning**: focus sessions, ambient noise, timed reminders, and user recall; local speech-to-text assists note-taking.
- **Review analysis**: argument structure, understanding gaps, and next directions, organized around what you expressed.
- **Spaced review and profiles**: review scheduling, conversational review, study records, and a long-term profile that separates single-session evidence from durable observation.

### STORM-style Research: Evidence First, Then Multi-Perspective Analysis

Pipeline: web evidence → multi-perspective analysis → contradiction map → synthesized brief → simulated peer review.

Uses adapted search APIs first, then isolated web retrieval as fallback. Without valid evidence it pauses — it never silently generates research without retrieval basis. Stage notes keep actual source links, retrieval times, and material scope.

This is the project's own STORM-style workflow, not an integration of the official STORM system, and simulated review is not real peer review. Web excerpts, paper abstracts, and preprints are not complete peer-reviewed research. Research sends your topic to search services and may incur search and model costs.

### Simulated Scenarios: S2 Plugins & H5P

**S2 interaction packs / general canvas (experimental)**

- Install ZIP packs under "Learning → Scenario Simulation → General Canvas (Experimental) → S2 Interaction Pack → Import / Update"; choose components, parameters, and wiring per scenario.
- New versions coexist with old ones; running calls stay bound to the exact version they were built against.
- S2 packs are trusted local JavaScript plugins, not an untrusted-code sandbox. Import only from trusted sources; there is no official marketplace yet.

Start with the [S2 developer guide](docs/scene-s2-plugin-developer-guide.md); API details in the [interface reference](docs/scene-s2-plugin-api-reference.md).

**H5P local interactive content**

- Import trusted `.h5p` packages with complete runtime dependencies; playback runs in an isolated sandbox window with no preload, notes, or model access and no external network requests.
- State saves every 10 seconds and on close; not all content types support resuming.
- Package limits: 128 MiB per package, 32 MiB per extracted file. No auto-download of missing dependencies; no H5P editor or community publishing yet.

## Data & Privacy

The desktop app is local-first, with the install directory and learning-data directory separated:

- Note content lives in `vault/notes/`; structured metadata in `vault/metadata.json`.
- Personal state (reviews, profiles, cognition, Agent sessions and tasks) lives in `user-state/`.
- Uploaded originals live in `documents/`; material manifests, chunks, and indexes live in `rag-index/`.
- Bound public videos store only transcripts and source URLs — no login cookies, no restricted-subtitle downloads.
- Local vectors and similar data are plain local files (e.g. `note-embeddings.json`).

Local-first does not mean all AI features run offline. Speech recognition and vector search run locally; when you choose a remote model, the note snippets, recall content, or reference material needed by that workflow are sent to your configured provider. Web research also sends query topics. Costs and data handling follow the respective services.

Model keys and personal learning records may appear in settings and backups — never commit `.env.local`, never publish your real data directory, and never upload private backups as shareable resources.

## Tech Stack & Source Layout

- **Desktop**: Electron 35 — main process, preload, IPC, and a dedicated compute worker.
- **UI**: React 19, TypeScript, Vite 6, Tailwind CSS 4.
- **Editing**: MDXEditor / Lexical rich text; CodeMirror for source and code editing.
- **Retrieval**: `@xenova/transformers`, ONNX Runtime, local `paraphrase-multilingual-MiniLM-L12-v2` embeddings, file-based index.
- **Video material**: public subtitles parsed read-only via timedtext / InnerTube, saved as local transcripts.
- **Speech & math**: SenseVoice / sherpa-onnx local speech recognition; Python / SymPy math and material parsing.

```text
src/
  components/          Note, plan, textbook, quiz, cognition, and scenario UIs
  services/            Agent, RAG, cognition, study records, business services
  electron/            Main process, preload, IPC, local services, compute worker
  workflows/           AI workflows and prompts
  interaction-packs/   Bundled S2 interaction pack sources
apps/                  Standalone community site and API
packages/              Shared community protocols and modules
examples/scene-packs/  Plugin development examples
docs/                  Feature protocols, dev guides, phase designs, acceptance records
scripts/               Build, package verification, targeted regression
models/                Local speech and embedding model assets
python/                Speech, math, and material parsing scripts
```

### Run from Source

Use Node.js 22 and npm:

```powershell
npm.cmd ci
npm.cmd run electron
```

`electron` builds the frontend, compiles Electron, and launches the app. For development with Vite HMR:

```powershell
npm.cmd run dev
```

## License

MIT. Third-party models, scenario packs, content libraries, fonts, renderers, and media follow their own licenses; the app license does not grant redistribution rights over learning materials or third-party content.

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).
