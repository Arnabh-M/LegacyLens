<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:9A3F06,100:FF7A1A&height=140&section=header" width="100%" alt="" />

# LegacyLens

**A knowledge-graph explorer for legacy COBOL systems, built on a live Neo4j database. Prototype for the CodeRed challenge.**

*[Code Red '26 · Track 5 · Unisys PS 01: Intelligent Knowledge Graph Visualization](https://www.codered26.xyz/tracks/track-5/problems/ps-1)*

<p>
  <img src="https://img.shields.io/badge/Code_Red_'26-Track_5_·_Unisys_PS_01-FF6B35?style=for-the-badge" alt="Code Red 26, Track 5, Unisys PS 01" />
</p>

<p>
  <img src="https://img.shields.io/badge/Neo4j-5_+_GDS-4581C3?style=for-the-badge&logo=neo4j&logoColor=white" alt="Neo4j 5 with GDS" />
  <img src="https://img.shields.io/badge/FastAPI-Python_3.12-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI on Python 3.12" />
  <img src="https://img.shields.io/badge/React_18-TypeScript_+_Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 18, TypeScript and Vite" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Compose" />
</p>

<p>
  <a href="#-screenshots"><b>Screenshots</b></a> ·
  <a href="#-run"><b>Run</b></a> ·
  <a href="DEMO.md"><b>Demo Guide</b></a> ·
  <a href="#-answering-the-brief"><b>The brief</b></a> ·
  <a href="#-features"><b>Features</b></a> ·
  <a href="#-architecture"><b>Architecture</b></a> ·
  <a href="#-api-and-schema"><b>API</b></a> ·
  <a href="#-layout"><b>Layout</b></a> ·
  <a href="#-team"><b>Team</b></a>
</p>

</div>

---

It shows what a change touches (programs, tables, business rules, jobs), how sure we are about each link (certain, inferred or unresolved), and lets you ask questions in plain English. The data is a synthetic demo bank.

> **"What is affected if `CUST-ACCT-NO` changes length?"**
> LegacyLens answers with the programs to change, the programs to retest, the tables and rules involved, the jobs to re-run, and the calls it **couldn't** resolve.

<div align="center">
<table>
  <tr>
    <td align="center" width="25%"><h2>3,549</h2><sub>graph nodes</sub></td>
    <td align="center" width="25%"><h2>9,390</h2><sub>relationships</sub></td>
    <td align="center" width="25%"><h2>296</h2><sub>COBOL programs</sub></td>
    <td align="center" width="25%"><h2>7</h2><sub>business domains</sub></td>
  </tr>
</table>
</div>

## 📸 Screenshots

### The whole bank on one map
Seven business areas, each with its program count and highest risk score. Open any of them to drill down.

<img src="assets/screenshots/overview-map.png" width="100%" alt="Overview map of seven business domains and their dependencies" />

### Blast radius of a single data item
What runs it, what uses it, where it is stored and which rules govern it, with unresolved calls called out.

<img src="assets/screenshots/impact-analysis.png" width="100%" alt="Impact analysis of CUST-ACCT-NO with counts and unresolved calls" />

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/risk-breakdown.png" width="100%" alt="Risk score of 78 for ACCTUPD split into six factors" />
      <p align="center"><b>"Why 78?"</b><br /><sub>Every risk score opens into its six factors</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/cypher-preview.png" width="100%" alt="Question card showing the read-only Cypher while results stream" />
      <p align="center"><b>Nothing hidden</b><br /><sub>See the exact Cypher while results stream hop by hop</sub></p>
    </td>
  </tr>
</table>

## 🚀 Run

Prerequisite: Docker Desktop.

```bash
git clone https://github.com/Arnabh-M/LegacyLens.git
cd LegacyLens
```

| Action | Windows | macOS/Linux |
|---|---|---|
| Copy settings (once) | `copy backend\.env.example backend\.env` | `cp backend/.env.example backend/.env` |
| Start | `./tasks.ps1 up` | `make up` |
| Load demo data | `./tasks.ps1 seed` | `make seed` |
| Tests | `./tasks.ps1 test` | `make test` |
| Stop | `./tasks.ps1 down` | `make down` |

- App: http://localhost:5173 (click "Use the demo database")
- API docs: http://localhost:8000/docs
- Neo4j Browser: http://localhost:7474 (user `neo4j`, password `legacylens`)

The AI features are optional. Set `LLM_API_KEY` in `backend/.env` (any OpenAI-compatible provider); without it the app uses templates and rule-based explanations.

> [!CAUTION]
> `seed`, `test` and `demo` **wipe the configured Neo4j database** before loading the demo data. Never point them at a database you care about.

<details open>
<summary><b>More commands</b></summary>
<br />

| Action | Windows | macOS/Linux |
|---|---|---|
| Follow logs | `./tasks.ps1 logs` | `make logs` |
| Lint and type-check | `./tasks.ps1 lint` | `make lint` |
| Reseed, restart the API and check the demo | `./tasks.ps1 demo` | `make demo` |
| Check the demo without reseeding | `./tasks.ps1 check` | `make check` |
| Undo expert verifications | `./tasks.ps1 unverify` | `make unverify` |
| Stop and **delete all Neo4j data** | `./tasks.ps1 reset` | `make reset` |
| Production build (`hosted=True`, `:8080`) | `./tasks.ps1 prod` | `make prod` |
| Stop production build | `./tasks.ps1 prod-down` | `make prod-down` |

</details>

<details open>
<summary><b>LLM configuration</b> (<code>backend/.env</code>)</summary>
<br />

```ini
# Groq (default)
LLM_PROVIDER=groq
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=openai/gpt-oss-120b
LLM_API_KEY=your_key_here

# Gemini, OpenRouter or Ollama: set LLM_PROVIDER=openai_compatible
# and change LLM_BASE_URL and LLM_MODEL.

# Turn AI off completely:
# LLM_PROVIDER=none
```

More examples are in [`backend/.env.example`](backend/.env.example). After editing `.env`, run `up` again.

</details>

<details open>
<summary><b>Troubleshooting</b></summary>
<br />

| Symptom | What to try |
|---|---|
| Backend can't reach Neo4j | Make sure you copied `backend/.env.example` to `backend/.env` |
| The map is empty | Run `seed` |
| First start is slow | Images and the Graph Data Science plugin are being downloaded |
| A port is already in use | Free ports `5173`, `8000`, `7474` and `7687` |
| AI key or model is rejected | Check `LLM_API_KEY` and `LLM_MODEL` |

</details>

## 🎯 Answering the brief

| PS 01 asks for | What LegacyLens does |
|---|---|
| **Clear, interactive graph views** | Starts at seven business areas and expands on demand, with a 150-item cap on the map |
| **Natural-language exploration** | 13 vetted question types, plus optional AI-written Cypher |
| **Multiple abstraction levels** | System → domain → module → program → paragraph → data item |
| **Smart graph navigation** | Search, filters, grouping, zoom and progressive expansion |
| **AI-powered insights** | Evidence-cited summaries and risk notes, with a rule-based fallback |
| **Visual impact analysis** | Upstream and downstream traversal, streamed live |
| **Live Neo4j integration** | Connects to local Neo4j or Aura holding a graph in the LegacyLens schema |

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>💥 Impact &amp; Approval Gates</h3>
      <ul>
        <li>Upstream, downstream or both, up to 5 hops, streamed over SSE.</li>
        <li>Simulate a <b>length</b>, <b>type</b>, <b>rename</b> or <b>delete</b> change to a data item, including a new <code>PIC</code> clause.</li>
        <li>Traffic-light action plan (<b>Must change</b>, <b>Must test</b>, <b>Safe</b>, <b>Manual audit</b>) and <b>Approval Tier (1–3)</b> based on risk, scale, sensitive data and unresolved calls.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>💬 Ask in plain English</h3>
      <ul>
        <li>Templates cover callers, dependencies, paths, dead code, shared-table writers, risk, jobs and business rules.</li>
        <li>Names in your question are matched to graph items, with typo tolerance.</li>
        <li>You see how the question was read, and the Cypher behind it.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎯 Honesty meter</h3>
      <ul>
        <li>Links are marked <b>certain</b>, <b>inferred</b> or <b>unresolved</b>, with evidence.</li>
        <li>Dynamic calls that can't be followed are listed, not hidden.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📝 Explanations, Source &amp; Exports</h3>
      <ul>
        <li>Every explanation sentence cites graph items, in business or developer wording (rate-limited on <code>/api/explain</code>).</li>
        <li><b>COBOL Source Viewer:</b> read-only local source snippet with exact line numbers, highlighted ranges and commit-pinned GitHub permalinks when available.</li>
        <li>Preview, copy or download <b>Impact Reports</b> (with Approval Tier, traffic-light buckets &amp; verified calls), <b>Test Scopes</b> and <b>Answers</b> as Markdown.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔍 Analyze PR &amp; Crash Recovery</h3>
      <ul>
        <li><b>Analyze PR (Dry-Run Only):</b> paste a <code>git diff</code>, fetch a GitHub PR read-only (optional <code>GITHUB_TOKEN</code>), or click <b>Load Sample PR</b> for a Tier 1–3 verdict and copy-ready GitHub audit comment. Never posts to GitHub.</li>
        <li><b>Crash Recovery Guide:</b> pick a failed batch step to inspect <i>half-written</i>, <i>written</i> and <i>not-written</i> tables, downstream readers, untraced calls and an exportable restart checklist.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🧹 Junk Finder, Audit Log &amp; MCP Bridge</h3>
      <ul>
        <li><b>Junk Finder &amp; Audit Log:</b> explore unreferenced programs, fields and copybooks, plus a read-only log of expert-verified calls and analytical events (JSON &amp; Markdown export).</li>
        <li><b>MCP Bridge (<code>legacylens-mcp</code>):</b> local read-only stdio server in <a href="mcp/README.md"><code>mcp/</code></a> exposing <code>get_grounded_context</code>, <code>get_impact_and_blindspots</code> and <code>check_change_gate</code> (with Tier 3 / blind-spot <code>PAUSE</code> guardrails) + UI <b>Copy MCP Context</b> button.</li>
      </ul>
    </td>
  </tr>
</table>

### Five lenses, one result

| Key | Lens | What you see |
|:---:|---|---|
| <kbd>1</kbd> | **Graph** | The map, from business areas down to program steps |
| <kbd>2</kbd> | **Table** | A sortable, filterable list ranked by risk or distance |
| <kbd>3</kbd> | **Matrix** | Who depends on whom, through calls, shared data and unresolved calls |
| <kbd>4</kbd> | **Lineage** | Data item → programs → tables → jobs |
| <kbd>5</kbd> | **Cards** | Plain-language cards, grouped by business area or cluster |

### Built for three roles

| Role | Starts on | Language |
|---|---|---|
| 💼 **Business analyst** | Knowledge cards of the business areas | Plain names first |
| 🧭 **Architect** | The map opened to program groups | Plain names, technical detail close by |
| 💻 **Developer** | The map at program level, queries shown in full | Exact COBOL and DB2 terms |

<details open>
<summary><b>Keyboard shortcuts</b></summary>
<br />

| Key | Action |
|---|---|
| <kbd>/</kbd> | Search |
| <kbd>A</kbd> | Ask a question |
| <kbd>1</kbd> to <kbd>5</kbd> | Switch lens |
| <kbd>Enter</kbd> | Open or close the selected item |
| <kbd>C</kbd> | Show its connections |
| <kbd>I</kbd> | Show what breaks if it changes |
| <kbd>F</kbd> | Fit to view |
| <kbd>[</kbd> <kbd>]</kbd> <kbd>\</kbd> | Toggle left, right and bottom panels |
| <kbd>Esc</kbd> | Step back |
| <kbd>?</kbd> | Show the shortcut list |

The classic UI is still available: set `VITE_UI_SCHEMATIC=false` in `frontend/.env.development.local`.

</details>

## 🎬 Try the demo

See **[DEMO.md](DEMO.md)** for the full setup checklist, CardDemo vs. Synthetic target reference, 6-act live walkthrough, and teammate QA checklist.

The app also includes a **60-second guided tour** that follows one real change: making the customer account number longer.

| Programs that use it | Only include its copybook | Tables | Business rules | Batch jobs | Unresolved calls |
|:---:|:---:|:---:|:---:|:---:|:---:|
| **25** | **5** | **3** | **6** | **4** | **2** |

```text
What is affected if CUST-ACCT-NO changes length?
Which programs depend on ACCTUPD?
How does LNCALC01 reach CUST_MASTER?
Show the riskiest programs in Loans.
Which business rules relate to CUST_MASTER?
Which programs nobody calls?
```

## 🧠 Architecture

```mermaid
flowchart LR
    subgraph FE["Frontend · React + TypeScript · :5173"]
        UI["5 lenses · Ask bar · Honesty meter · Export"]
    end
    subgraph BE["Backend · FastAPI · :8000"]
        API["REST + SSE API"]
        IMP["Impact engine"]
        NL["Question pipeline"]
        EXP["Grounded explainer"]
        API --> IMP
        API --> NL
        API --> EXP
    end
    DB[("Neo4j 5 + GDS")]
    LLM["Optional OpenAI-compatible LLM"]
    UI <--> API
    IMP --> DB
    NL --> DB
    EXP --> DB
    NL -.-> LLM
    EXP -.-> LLM
```

### How a question is answered

```mermaid
flowchart TD
    Q["Plain-English question"] --> L["Link names to graph items"]
    L --> R{"Keyword rule matches?"}
    R -- yes --> T["Vetted query template"]
    R -- no --> A{"AI enabled?"}
    A -- no --> H["Say so and suggest questions that work"]
    A -- yes --> M{"LLM decides"}
    M -- "known question" --> T
    M -- "new Cypher" --> V{"Safety checks + EXPLAIN"}
    M -- "can't answer" --> H
    V -- fail --> H
    V -- pass --> C["Interpretation card"]
    T --> C
    C --> X["Run read-only with timeout"]
```

Sure, unambiguous template matches run at once. AI-written queries always wait for you to press **Run**.

<details open>
<summary><b>Seeding pipeline</b></summary>
<br />

1. **Generate** CSVs for a synthetic bank (`--seed 42`, same files every time).
2. **Wipe** the database and create constraints and indexes.
3. **Load** nodes and relationships in batches.
4. **Cluster** programs with Louvain (falls back to modules if GDS is missing).
5. **Precompute** module dependencies and risk scores.

</details>

<details open>
<summary><b>Risk score formula</b></summary>
<br />

Each factor is min-max normalised across all programs, then weighted.

| Factor | Weight |
|---|:---:|
| Callers (fan-in) | 25 |
| Programs called (fan-out) | 15 |
| Call depth downstream | 15 |
| Business rules touched | 15 |
| Shared tables written | 15 |
| Unresolved calls | 15 |

🔴 **High:** 70 and above · 🟠 **Medium:** 40 to 69 · 🟢 **Low:** below 40

</details>

## 🔒 Safety by design

- **Read-only:** app queries run in Neo4j read transactions with a timeout.
- **Parameterised:** values are passed as parameters, never pasted into the query.
- **Guarded AI queries:** write and admin keywords and procedure calls are blocked, the schema is checked, path length and result size are capped, and the plan is verified with `EXPLAIN`.
- **Keys stay on the server:** the LLM API key is never sent to the browser.

> [!NOTE]
> With AI enabled, your question, the graph schema and excerpts of graph data are sent to your chosen LLM provider.

## 🔌 API and schema

<details open>
<summary><b>Graph schema</b> (13 node labels, 16 relationship types)</summary>
<br />

```mermaid
flowchart LR
    System -->|HAS_DOMAIN| Domain -->|HAS_MODULE| Module -->|CONTAINS| Program
    Program -->|CONTAINS| Paragraph -->|USES_FIELD| Field
    Program -->|CALLS| Program
    Program -->|INCLUDES| Copybook -->|DEFINES| Field
    Program -->|"READS / WRITES"| Table -->|HAS_COLUMN| Column
    Field -->|MAPS_TO| Column
    Rule["BusinessRule"] -->|GOVERNS| Table
    Rule -->|GOVERNS| Field
    Rule -->|IMPLEMENTED_IN| Paragraph
    Job -->|RUNS| Program
    Transaction -->|INVOKES| Program
    Module -->|DEPENDS_ON| Module
    Program -->|CALLS| Unknown
```

`DEPENDS_ON` is precomputed during seeding. `Unknown` stands for a call target that couldn't be resolved.

</details>

<details open>
<summary><b>Endpoints</b> (prefix <code>/api</code>, interactive docs at <code>:8000/docs</code>)</summary>
<br />

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | API, Neo4j, warm-up and AI status |
| `POST` | `/connect` | Connect to the demo or your own database |
| `GET` | `/schema` | Labels, relationship types and counts |
| `GET` | `/search` | Full-text search, ranked by name match |
| `GET` | `/overview` | Domain or module map |
| `GET` | `/expand/{node_id}` | Open an item one level down |
| `GET` | `/neighbors/{node_id}` | Connected items |
| `POST` | `/edges` | Links among the items on screen |
| `GET` | `/node/{node_id}` | Item details and risk |
| `POST` | `/impact` | Impact of changing an item |
| `POST` | `/field-impact` | Impact of changing a data item |
| `GET` | `/impact/stream` | Impact streamed over SSE |
| `POST` | `/ask` | Interpret a question |
| `POST` | `/ask/run` | Run the interpreted query |
| `POST` | `/explain` | Explanation with evidence |
| `POST` | `/cards` | Knowledge cards |
| `GET` | `/matrix` | Dependency matrix |
| `GET` | `/matrix/links` | Links behind one matrix cell |
| `POST` | `/verify` | Expert resolution of an `Unknown` call (blocked when `hosted=True`) |
| `GET` | `/recovery/jobs` | Batch jobs that run a program |
| `GET` | `/recovery/steps` | A job's steps in run order |
| `GET` | `/recovery` | Read-only crash recovery guide for a failed batch step |
| `GET` | `/analyze-pr/sample` | Offline sample PR diff for the active dataset |
| `POST` | `/analyze-pr` | Dry-run PR diff impact and Markdown audit comment |
| `GET` | `/orphans` | Dead-code / unreferenced programs, fields and copybooks |
| `GET` | `/audit-log` | Read-only expert-verified calls and recent analytical events |

</details>

## 🧪 Testing

`test` reseeds the database, then runs:

- **Data:** `pytest` for the generator and the seeded database.
- **Backend:** `pytest` for the API, impact analysis, templates, Cypher validator and explanations.
- **Frontend:** `vitest` for API clients, layouts, lenses, reports and the tour.

`lint` runs **Ruff**, **ESLint** and the TypeScript type-check.

## 📁 Layout

- `data/` synthetic dataset generator, CardDemo CLI parser, loader and Cypher scripts
- `backend/` FastAPI API, impact analysis, question templates, AI layer
- `frontend/` React + TypeScript app
- `mcp/` read-only local FastMCP stdio bridge (`legacylens-mcp`)

<details open>
<summary><b>Expanded tree</b></summary>

```text
LegacyLens/
├── data/
│   ├── generator/       # synthetic bank and demo story
│   ├── loader/          # batched Neo4j loader
│   ├── cypher/          # constraints, clustering, precompute
│   ├── tests/
│   └── seed.py
├── backend/
│   ├── app/
│   │   ├── api/         # HTTP routes
│   │   ├── db/          # driver, cache, read queries
│   │   ├── impact/      # traversal and field impact
│   │   ├── nl/          # linker, router, validator, LLM
│   │   ├── explain/     # grounded explanations
│   │   ├── templates/   # vetted questions
│   │   └── models/      # API contracts
│   ├── scripts/         # demo check and performance timing
│   └── tests/
├── frontend/
│   └── src/             # components, stores, API client, theme
├── mcp/                 # read-only legacylens-mcp stdio bridge
├── docker-compose.yml
├── docker-compose.prod.yml
├── Makefile             # macOS/Linux tasks
└── tasks.ps1            # Windows tasks
```

</details>

## 🚧 Prototype scope

- The default `make seed` loads the generated synthetic bank; CLI CardDemo parsing is also available via `python seed.py --source carddemo` inside `data/`.
- The Docker dev setup (`docker-compose.yml`) has **no user authentication**. Use `docker-compose.prod.yml` (`HOSTED="true"`, rate-limited `/api/ask` & `/api/explain`, writes blocked) when hosting a read-only demo.

## 👥 Team

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <a href="https://github.com/Arnabh-M"><img src="https://github.com/Arnabh-M.png" width="96" alt="Arnabh-M" /><br /><sub><b>Arnabh-M</b></sub></a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/SinchanaAnil1"><img src="https://github.com/SinchanaAnil1.png" width="96" alt="SinchanaAnil1" /><br /><sub><b>SinchanaAnil1</b></sub></a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/Shrisharanya"><img src="https://github.com/Shrisharanya.png" width="96" alt="Shrisharanya" /><br /><sub><b>Shrisharanya</b></sub></a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/srishaprajwalg"><img src="https://github.com/srishaprajwalg.png" width="96" alt="srishaprajwalg" /><br /><sub><b>srishaprajwalg</b></sub></a>
    </td>
  </tr>
</table>

<sub>Built for Code Red '26 at BMSIT&amp;M, Bengaluru</sub>

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:FF7A1A,100:9A3F06&height=100&section=footer" width="100%" alt="" />

</div>