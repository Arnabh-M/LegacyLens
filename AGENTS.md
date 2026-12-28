# AGENTS.md — LegacyLens Repository Audit & Developer Guide

> **Rule for agents:** Keep claims strictly grounded in observed code. Do not invent endpoints, schema fields, or test counts.

---

## Living Handoff & Update Protocol (For All AI Agents)

- **Read first:** Read `AGENTS.md` at the start of every session and verify live files on disk before editing.
- **No fabrication:** Never invent endpoints, schema fields, file paths, or test counts.
- **Plan & approve:** Always present a brief implementation plan and wait for human approval before modifying code.
- **One item at a time:** Implement only one approved queue item per cycle—finish, run tests/lint, and sync `AGENTS.md` before briefing the next item.
- **Hard invariants:**
  - Never break `backend/app/db/verify.py` or `backend/app/nl/validator.py`.
  - Keep synthetic dataset tests (`data/tests/`, `backend/tests/`, `frontend/src/**/*.test.ts`) passing.
  - Never post to public GitHub APIs (NDA rule — PR analysis/comments must stay strictly dry-run / local).
  - Never fabricate metrics, risk scores, or confidence numbers.
  - Keep ClearPath dialects labeled `Planned`.
  - Never run destructive commands (`make reset`, `docker compose down -v`) without explicit human approval.
- **Mandatory post-task sync:** After finishing any approved task and running tests/lint, update `AGENTS.md` before finishing the turn (Repo Snapshot, Feature Status Matrix, API/Frontend/Data Contracts, Master Implementation Queue checkboxes + real test results, and `NEXT UP`).

---

## 1. Repo Snapshot

- **Branch:** `main` (merging `origin/ui-declutter`)
- **HEAD (`main`):** `77bfcdc` — `Ask bar floating auto-grow textarea, close on blur, fix demo button flash`
- **Merged branch (`origin/ui-declutter`):** `dfd92ef` — `Complete LegacyLens UI/UX redesign, tactile motion, and 3-panel peek drawers (Items 10-18)`
- **Recent commits (`git log`):**
  - `dfd92ef` `Complete LegacyLens UI/UX redesign, tactile motion, and 3-panel peek drawers (Items 10-18)`
  - `dd085a7` `Complete LegacyLens UI/UX redesign and projector polish (Items 10-15)`
  - `77bfcdc` `Ask bar floating auto-grow textarea, close on blur, fix demo button flash`
  - `6d9df98` `Merge remote-tracking branch 'origin/main' into ui-polish`
  - `7115193` `verifying card and changing parser files`
  - `b70ce48` `Search Bar`
  - `24b6910` `Polish workspace UX: hover-expand Search/Ask, 3-tab inspector, and dialog KPI strips`
  - `6f4c731` `Sync AGENTS.md, update README.md, and add step-by-step DEMO.md`
  - `eaaaedd` `Add Junk Finder UI and read-only Compliance Audit Log`
  - `3506794` `Add read-only legacylens-mcp bridge and Copy MCP Context action`
  - `3bf2f8c` `Add dry-run Analyze PR diff impact endpoint and dialog`
  - `d9bc2a6` `Add COBOL source viewer and safe local source resolver`
  - `b4a372e` `Complete Markdown export sections and rate-limit /api/explain`
  - `beff4f2` `Sync AGENTS.md with crash recovery guide (D-084)`
  - `bc526e2` `Add crash recovery guide (read-only)`
  - `cceb0af` `Add AGENTS.md repo audit and implementation queue`
  - `48fee9c` `integrated database of neo4j`
  - `5067132` `Add action checklist, approval tier and expert verification`
  - `133d634` `Revert: Schematic workspace is the default UI again`
  - `660e378` `Classic workspace UI by default; Schematic is opt-in (VITE_UI_SCHEMATIC=true)`
  - `7cf4cd5` `Basic security changes`
  - `22c0faa` `Updated README`
  - `027ec6a`..`b5a635e` Schematic UI (`SchematicMap`, `SxWorkspace`, `SxImpactDrawer`, etc.)
  - `3cb1620` `Home page` / `d4d53d4` `Landing Page`
  - `fa593a2` `LegacyLens prototype: knowledge-graph explorer for legacy COBOL on Neo4j`
- **Phase 3 handoff:** Local backend changes uncommitted on 77bfcdc. Active legacylens-carddemo enriched without reseeding. Existing frontend lockfile change preserved.
- **Git status at Phase 2 handoff:** Existing `frontend/package-lock.json` modification preserved. New `data/parser/analysis/`, `data/tests/test_analysis.py`, `data/tests/test_flow.py` and this handoff are uncommitted.
- **Git status (`ui-declutter`):** `ui-declutter` working tree has Item 19 frontend UI changes (`6` files in `frontend/src/`) + `AGENTS.md` (`?? mcp/legacylens_mcp.egg-info/`).
- **Planning/Decision docs:** `docs/`, `BUILD_PLAN*`, `DECISIONS*`, and `CLAUDE.md` are **NOT FOUND** in the repository. Decision IDs referenced in code comments reach **`D-084`** (`backend/app/api/recovery.py`, `backend/app/models/recovery.py`, `backend/app/impact/recovery.py`, `frontend/src/components/recovery/RecoveryGuide.tsx`, `recovery.ts`).

---

## 2. Stack, Runbook & Commands

### Verified Tech Stack
- **Frontend (`frontend/package.json`):** React `^18.3.1`, TypeScript `~5.6.3`, Vite `^6.0.0`, Tailwind CSS `^4.0.0`, Zustand `^5.0.0`, `@tanstack/react-query` `^5.59.0`, Cytoscape `^3.35.0` + `cytoscape-fcose` `^2.2.0`, `lucide-react` `^0.460.0`; tests via `vitest ^3.0.0`; lint via `eslint ^9.15.0`.
- **Backend (`backend/pyproject.toml`):** Python `>=3.11` (Docker uses `python:3.12-slim`), FastAPI `>=0.115`, Uvicorn `>=0.30`, Pydantic `>=2.7`, `pydantic-settings >=2.3`, `neo4j >=5.20`, `cachetools >=5.3`, `rapidfuzz >=3.9`, `httpx >=0.27`, `sse-starlette >=2.1`; dev tools: `pytest >=8`, `pytest-asyncio >=0.23`, `ruff >=0.5`.
- **Database (`docker-compose.yml`):** `neo4j:5-community` (ports `7474`, `7687`). Note: `NEO4J_PLUGINS: '["graph-data-science"]'` is currently **commented out** in `docker-compose.yml` (`# disabled: container cannot reach graphdatascience.ninja`), so local Docker falls back to module-based communities (`03_gds_fallback.cypher`) unless GDS is present.
- **Production Compose (`docker-compose.prod.yml`):** `backend/Dockerfile.prod` + `frontend/Dockerfile.prod` (`nginx.conf`, port `${WEB_PORT:-8080}:80`), `HOSTED="true"`, `ASK_RATE_PER_MIN` (default `20`), `ASK_RATE_GLOBAL_PER_MIN` (default `120`), requires `backend/prod.env`.

### Exact Commands (`Makefile` & `tasks.ps1`)
| Target | `Makefile` (macOS/Linux) | `tasks.ps1` (Windows) | Purpose |
|---|---|---|---|
| `up` | `make up` | `./tasks.ps1 up` | `docker compose up -d --build` (Frontend `:5173`, API `:8000`, Neo4j `:7474`) |
| `down` | `make down` | `./tasks.ps1 down` | `docker compose down` (keeps volumes) |
| `logs` | `make logs` | `./tasks.ps1 logs` | `docker compose logs -f --tail=100` |
| `seed` | `make seed` | `./tasks.ps1 seed` | `docker compose exec -T -w /data-src backend python seed.py` |
| `test` | `make test` | `./tasks.ps1 test` | Seeds DB, then runs `pytest` (`data` + `backend`) and `npm test` (`frontend`) |
| `lint` | `make lint` | `./tasks.ps1 lint` | `ruff check .` (`data` + `backend`), `npm run lint` & `npm run typecheck` (`frontend`) |
| `demo` | `make demo` | `./tasks.ps1 demo` | Reseeds, restarts `backend`, runs `python -m scripts.demo_check --wait` |
| `check` | `make check` | `./tasks.ps1 check` | Runs `python -m scripts.demo_check` without reseeding |
| `unverify` | `make unverify` | `./tasks.ps1 unverify` | Runs `python -m scripts.unverify` and restarts `backend` |
| `reset` | `make reset` | `./tasks.ps1 reset` | **Destructive:** `docker compose down -v` (deletes Neo4j data) |
| `prod` | `make prod` | `./tasks.ps1 prod` | `docker compose -f docker-compose.prod.yml up -d --build` (`:8080`) |
| `prod-down` | `make prod-down` | `./tasks.ps1 prod-down` | `docker compose -f docker-compose.prod.yml down` |

---

## 3. Verified Feature Status Matrix

**Static analysis · Phases 1–3 complete.** Scoped statements, lightweight control flow, bounded reaching definitions, literal propagation, inferred dynamic targets, definition-linked tracing and simple MOVE capacity checks. See [analysis report](data/parser/analysis/README.md). CardDemo projection and read-only API available. **Phase 4 UI done:** Data Flow Explorer (`frontend/src/components/dataflow/`). Inter-program propagation deferred.

| Feature | Status | Verified Evidence & Gaps |
|---|---|---|
| **Core prototype (Phases 0–9) & lenses** | **DONE** | Backend `api/core.py`, `api/impact.py`, `api/lenses.py`, `api/ask.py`, `api/explain.py`, `api/health.py`. Frontend `LensView.tsx` + `GraphLens.tsx` (**5 lenses**: `graph` / `SchematicMap.tsx`, `table` `TableLens.tsx`, `matrix` `MatrixLens.tsx`, `lineage` `LineageLens.tsx`, `cards` `CardsLens.tsx`), plus `LandingPage.tsx`, `ConnectScreen.tsx`, `RolePicker.tsx`, `Tour.tsx`, `SearchBox.tsx`, `HonestyMeter.tsx`. |
| **Traffic-light checklist & action bar** | **DONE** | `backend/app/impact/actions.py` (`for_field`, `for_generic`, `audit_items`) regroups into `mustChange`, `mustTest`, `safe`, `manualAudit`. UI in `frontend/src/components/impact/ActionPlan.tsx` (`ActionBar`, `BucketMark`) and `SxImpactDrawer.tsx`. |
| **Approval tier badge & `sensitive` flag** | **DONE** | `backend/app/impact/tier.py` (`decide`, `with_tier`, `is_sensitive` → Tier 1 `Routine`, Tier 2 `Review`, Tier 3 `Controlled`). `sensitive` set in `data/generator/skeleton.py`, `data/generator/demo_story.py`, `data/parser/cobol_parser.py`, loaded via `BOOL_PROPS` in `data/loader/load.py`. UI badge in `ActionPlan.tsx`. |
| **Verify as Expert write path & `unverify` reset** | **DONE** | `POST /api/verify` in `backend/app/api/verify.py` (wired in `main.py` line 158; blocked when `hosted=True`). Neo4j write transaction + `04_precompute.cypher` refresh in `backend/app/db/verify.py` (`verify`, `unverify_all`, `count_verified`). UI in `frontend/src/components/impact/VerifyCall.tsx`. Reset via `backend/scripts/unverify.py` (`make unverify`). |
| **Markdown / report export** | **DONE** | `frontend/src/components/report/report.ts` (`impactReport`, `testScopeReport`), `answer.ts` (`answerReport`), `ExportMenu.tsx`, `exports.ts`, tested in `report.test.ts`. Includes `actions.tier` (Tier 1/2/3, reasons, sensitive fields), `verified` calls audit trail, and unified `ActionPlan` traffic-light headings (`Must change`, `Must test`, `Safe`, `Manual audit`) with `r.checklist` fallback. |
| **Analyze PR (diff/PR impact + cached diff fallback)** | **DONE** | Strictly dry-run & read-only: `backend/app/api/pr.py` (`analyze_pr_sample`, `analyze_pr`), `backend/app/impact/pr.py` (`parse_unified_diff`, `fetch_github_diff` with per-hop GitHub allowlist redirect validation + optional `GITHUB_TOKEN`, `sample_pr` with CardDemo `ACCT-ID` + synthetic `CUST-ACCT-NO` fallback, `analyze_pr`), `backend/app/models/pr.py`, wired in `backend/app/main.py`, tested in `backend/tests/test_pr.py`. UI in `frontend/src/components/pr/AnalyzePrDialog.tsx`, `pr.ts` (`usePrDialog`, `aggregatePrBuckets`), `pr.test.ts`; launched from both `SxTopBar.tsx` and `TopBar.tsx`. |
| **Crash recovery guide** | **DONE** | Read-only batch step recovery (`D-084`): `backend/app/api/recovery.py` (`recovery_jobs`, `recovery_steps`, `recovery_guide`), `backend/app/impact/recovery.py` (`jobs_for_program`, `job_steps`, `guide`), `backend/app/models/recovery.py` (`RecoveryGuide`, `DataAtRisk`, `WaitingReader`, `Unconfirmed`, `ChecklistItem`), wired in `backend/app/main.py`, tested in `backend/tests/test_recovery.py`. UI in `frontend/src/components/recovery/RecoveryGuide.tsx`, `recovery.ts` (`recoveryReport`, `groupData`), `recovery.test.ts`; mounted in `NodePanel.tsx` (rendered by both `SxRightPanel.tsx` in Schematic mode and `SidePanel.tsx` in Classic mode). |
| **Junk finder (orphans / dead code)** | **DONE** | Reuses `backend/app/templates/orphans.py` (`PROGRAMS`, `FIELDS`) + unreferenced `Copybook` query (`NOT EXISTS { ()-[:INCLUDES]->(b) }`) in `backend/app/db/audit.py` (`list_orphans`), exposed via `GET /api/orphans` (`api/audit.py`), tested in `tests/test_orphans_audit.py`. UI in `frontend/src/components/audit/OrphansAuditDialog.tsx` (`audit.ts`, `audit.test.ts`), mounted in `SxWorkspace.tsx` & `Workspace.tsx`, with type filters, search, node reveal, and Markdown copy. |
| **Compliance / audit log** | **DONE** | Read-only `GET /api/audit-log` (`backend/app/api/audit.py`, `db/audit.py` `get_audit_log`, `models/audit.py`) combining Neo4j verified `CALLS` (`n.verified = true`) and a `threading.Lock()`-guarded, non-throwing 200-entry ring buffer (`record_event` in `ask.py`, `impact.py`, `recovery.py`, `pr.py`), tested in `tests/test_orphans_audit.py`. UI tab in `OrphansAuditDialog.tsx` with JSON & Markdown export. |
| **MCP bridge / AI-agent context export** | **DONE** | Read-only local stdio MCP server (`mcp/legacylens_mcp/server.py`, `client.py`, `mcp/pyproject.toml`, `mcp/README.md`, `mcp/tests/test_server.py`) calling `LEGACYLENS_API_URL` (`http://localhost:8000`) and exposing `get_grounded_context`, `get_impact_and_blindspots`, and `check_change_gate` (with `unresolvedCount`, `manualAuditCount`, `requiresHumanVerification`, and `PAUSE` `agentDirective` on Tier 3 or unresolved calls). UI **"Copy MCP Context"** button in `NodePanel.tsx` (`mcp.ts` `formatMcpContext`, `mcp.test.ts`). |
| **Visuals polish (animated lineage, "Why 78?" risk bar, lens restyle)** | **DONE** | `"Why {risk.score}?"` 6-factor bar is **DONE** in `frontend/src/components/panel/RiskBreakdown.tsx`. Schematic UI restyle (`SchematicMap.tsx`, `SxWorkspace.tsx`, `schematic.css`, `UI_SCHEMATIC=true` in `flags.ts`) is **DONE**. Living `LineageLens.tsx` (`lineage.ts`, `lineage.test.ts`, `index.css` `.ll-flow-line`) is **DONE**: stage headers/guides, full upstream+downstream chain spotlighting, GPU `stroke-dashoffset` flow overlay (`pointerEvents="none"`, honors `prefers-reduced-motion`), cursor-anchored wheel zoom + pan + `Fit`/`-`/`+`/`Flow` toolbar, permanently mounted inspection readout bar, and dataset-aware 1-click empty-state CTA. |
| **Source viewer (COBOL snippet + GitHub line links + dataset badge)** | **PARTIAL** | COBOL source snippet viewer, exact line numbers (`snippetStartLine`), highlighted `startLine..endLine` (including `Field` copybook definition scan), copy button, and commit-pinned GitHub permalink (`sourceUrl` from `.git` remote/env, omitted if offline) are **DONE** in `backend/app/db/source.py`, `models/graph.py` (`NodeDetail`), `db/queries.py` (`node_detail`), `frontend/src/components/panel/SourceViewer.tsx`, `source.ts`, and `NodePanel.tsx` (mounted in both `SxRightPanel.tsx` and `SidePanel.tsx`). **Missing:** Active dataset badge (Item 2). |
| **AWS CardDemo parser & synthetic/real dataset toggle (`D-039`)** | **PARTIAL** | CLI parser & fetcher are **DONE**: `data/seed.py` (`--source {synthetic,carddemo}`), `data/parser/cobol_parser.py`, `data/fetch_carddemo.py`. **Missing:** No runtime UI or backend API toggle to switch datasets (`ConnectScreen.tsx` connects to Neo4j URIs; `Seed` is CLI-only). |
| **Cross-copybook shadow-field detection** | **NOT STARTED** | Searched `data/` and `backend/`; not found. |
| **Other features in recent commits** | **DONE** | **Landing Page** (`frontend/src/components/landing/LandingPage.tsx`, `Particles.tsx`, `TechText.tsx` from `d4d53d4`/`3cb1620`). **Hosted-mode & Rate Limiting** (`backend/app/config.py` `hosted`, `ask_rate_per_min`, `ask_rate_global_per_min`; `backend/app/api/ratelimit.py` `SlidingWindow`, `limit_ask` on `POST /api/ask`, `limit_explain` on `POST /api/explain`; `docker-compose.prod.yml`; `frontend/nginx.conf` from `7cf4cd5`). **Schematic Workspace** (`SxWorkspace.tsx`, `SxCanvas.tsx`, `SxTopBar.tsx`, `SxLeftRail.tsx`, `SxRightPanel.tsx`, `SxImpactDrawer.tsx`, `SxInterpretation.tsx`). |

---

## 4. Exact Data & Graph Contract (Verbatim from Code)

**Offline contract.** From `data/`, `python -m parser.analysis raw/carddemo` prints both summaries. Use `--summary` for Phase 1 counts, `--show ir` for the original IR or `--export flow.json` for a new Phase 2 JSON file. `parser.analysis.engine.evaluate` consumes `analyze` output and returns a Report. `parser.analysis.lineage.Lineage` indexes direct pairs and traces definition-compatible paths. Scoped symbol IDs are distinct from graph UIDs. Legacy parser CSVs matched all 28 existing CardDemo files byte-for-byte.

### CSV Filenames & Exact Headers (`data/seed/` & `data/parser/cobol_parser.py`)
**Nodes (`nodes_<Label>.csv`):**
- `nodes_BusinessRule.csv`: `uid,name,domain,text` *(note: `cobol_parser.py` also includes `,snippet`)*
- `nodes_Column.csv`: `uid,name,sensitive,table,type`
- `nodes_Copybook.csv`: `uid,name,domain,file`
- `nodes_Domain.csv`: `uid,name,description`
- `nodes_Field.csv`: `uid,name,copybook,kind,length,level,pic,sensitive`
- `nodes_Job.csv`: `uid,name,member,schedule`
- `nodes_Module.csv`: `uid,name,description,domain`
- `nodes_Paragraph.csv`: `uid,name,endLine,program,startLine`
- `nodes_Program.csv`: `uid,name,domain,file,loc,module,summary,type`
- `nodes_System.csv`: `uid,name,description`
- `nodes_Table.csv`: `uid,name,domain,schema`
- `nodes_Transaction.csv`: `uid,name,description`
- `nodes_Unknown.csv`: `uid,name,candidates,hint,kind,reason`

**Relationships (`rels_<TYPE>.csv`):**
- `rels_CALLS.csv`: `from_uid,to_uid,confidence,evidence,reason,paragraph`
- `rels_READS.csv`: `from_uid,to_uid,confidence,evidence,reason,paragraph`
- `rels_WRITES.csv`: `from_uid,to_uid,confidence,evidence,reason,paragraph`
- `rels_RUNS.csv`: `from_uid,to_uid,confidence,evidence,reason,step`
- `rels_USES_FIELD.csv`: `from_uid,to_uid,confidence,evidence,reason,mode`
- `rels_CONTAINS.csv`, `rels_DEFINES.csv`, `rels_GOVERNS.csv`, `rels_HAS_COLUMN.csv`, `rels_HAS_DOMAIN.csv`, `rels_HAS_MODULE.csv`, `rels_IMPLEMENTED_IN.csv`, `rels_INCLUDES.csv`, `rels_INVOKES.csv`, `rels_MAPS_TO.csv`: `from_uid,to_uid,confidence,evidence,reason`

### `uid` Format & Constraints (`data/cypher/01_constraints.cypher`)
- `uid` format: `"<Label>:<key>"` (split on `:` in `load.py` to infer endpoint labels).
- Uniqueness on `uid` for all 13 labels (`system_uid`..`unknown_uid`).
- Uniqueness on `name` for 9 labels (`domain_name`, `module_name`, `program_name`, `copybook_name`, `field_name`, `table_name`, `rule_name`, `job_name`, `transaction_name`; `Paragraph` and `Column` names can repeat).
- Full-text index `entityNames` on `Program|Field|Table|Column|Copybook|BusinessRule|Module|Domain|Job|Transaction` (`[n.name, n.text]`).
- Range indexes: `program_risk` (`Program.riskScore`), `module_community` (`Module.communityId`), `column_name` (`Column.name`), `paragraph_name` (`Paragraph.name`).

### Loader Type Conversions (`data/loader/load.py`)
- `INT_PROPS = {"loc", "startLine", "endLine", "length"}`
- `LIST_PROPS = {"candidates"}` (split on `"|"`, empty items dropped)
- `BOOL_PROPS = {"sensitive"}` (`"true"`/`"True"` → `True`; empty cell → property omitted)
- Empty cells (`v == ""`) for any non-list property are omitted (absent property, not empty string).

### `Unknown` & Edge Contract (`backend/app/db/verify.py`)
- `Unknown` node: `uid`, `name`, `hint`, `kind`, `reason`, `candidates` (list).
- Unresolved `CALLS` edge: `confidence = 'unresolved'`, `evidence`, `paragraph`, `reason`.
- When verified via `POST /api/verify`: creates `(p)-[n:CALLS]->(t)` with `confidence = 'certain'`, `verified = true`, `verifiedBy`, `verifiedAt`, `verifyReason`, and snapshot props (`wasUnknown`, `wasName`, `wasHint`, `wasKind`, `wasUnknownReason`, `wasCandidates`, `wasReason`), deletes the unresolved edge and orphaned `Unknown` node, then re-runs `04_precompute.cypher` and clears caches.

### `sensitive` Flag Usage
- Optional boolean on `Field` and `Column` (`tier.py`: missing = not sensitive). Set for identity/money fields in `skeleton.py` / `cobol_parser.py` and propagated to mapped `Column`s. Triggers **Tier 3 (Controlled)** in `tier.py`.

### Precomputed by `03_gds*` & `04_precompute.cypher` (Parsers Must NOT Precompute These)
- `03_gds.cypher` / `03_gds_fallback.cypher`: `Program.communityId`, `System.communityMethod` (`'louvain'` or `'module'`).
- `04_precompute.cypher`: renumbers `communityId`, sets `Module.communityId`, `Module.programCount`, `Domain.programCount`, `Domain.moduleCount`; builds `(:Module)-[:DEPENDS_ON {weight, certainCount, inferredCount, unresolvedCount, confidence, evidence}]->(:Module)`; computes `Program` risk properties: `fanIn`, `fanOut`, `unresolvedOut`, `maxDepth`, `rulesTouched`, `sharedTableWrites`, `riskFanIn`, `riskFanOut`, `riskDepth`, `riskRules`, `riskSharedWrites`, `riskUnresolved`, `riskScore` (0–100), `riskBand` (`high` >=70, `medium` >=40, `low` <40).

### `data/seed.py` Flow
1. Parses `--seed` (default `42`) and `--source` (`synthetic` or `carddemo`, default `synthetic`).
2. Either generates CSVs into `data/seed/` or fetches/parses CardDemo into `data/seed_carddemo/`.
3. Wipes Neo4j → runs `01_constraints.cypher` → `load_csvs` → `03_gds.cypher` (or `03_gds_fallback.cypher` on `ClientError`) → `04_precompute.cypher`.

---

## 5. Backend API & Frontend Surface Inventory

Phase 3 adds a separate LLFlow projection with FlowSnapshot, FlowVariable, FlowCall and FLOWS_TO. Scoped IDs retain optional fieldUid and programUid links. Keep structural counts and expert CALLS separate. From the repo root on seeded CardDemo run `docker compose -p legacylens-carddemo exec -T backend python -m scripts.enrich_flow --apply` (omit --apply for dry run). Keep data/.tmp/flow-v1.json.gz local. Stale or incompatible datasets return unavailable.

Frontend unchanged. GET /api/data-flow/summary checks availability. Under the same prefix use symbols (q, fieldUid, program), trace (id, direction, depth, limit), calls (program, unknownId), findings (program, id). Lists use limit and offset. Select a scoped ID from ambiguous choices. Render ordered path edge IDs with evidence and respect expertTarget, conflict and incomplete.

### Backend Endpoints (`backend/app/main.py` prefix `/api`)
| Method & Path | File & Handler | Verified Purpose |
|---|---|---|
| `GET /api/health` | `api/health.py` → `health` | Neo4j reachability, LLM status, `warm`, `readOnly` (`hosted`) |
| `POST /api/connect` | `api/core.py` → `connect` | Connect to demo or custom Neo4j/Aura (blocked if `hosted=True`) |
| `GET /api/schema` | `api/core.py` → `get_schema` | Node labels, relationship types, counts |
| `GET /api/search` | `api/core.py` → `search` | RapidFuzz + fulltext entity search |
| `GET /api/overview` | `api/core.py` → `overview` | Domain or module-level overview graph |
| `GET /api/expand/{node_id}` | `api/core.py` → `expand` | Children of a Domain/Module/Program |
| `GET /api/neighbors/{node_id}` | `api/core.py` → `neighbors` | Incoming/outgoing neighbors |
| `POST /api/edges` | `api/core.py` → `edges` | Edges between visible node IDs |
| `GET /api/node/{node_id}` | `api/core.py` → `node` | Node detail + 6-factor risk breakdown + optional COBOL `source`, `sourceFile`, `snippetStartLine`, `startLine`, `endLine`, `sourceUrl` |
| `POST /api/impact` | `api/impact.py` → `impact` | Generic multi-hop impact (`maxDepth<=5`, `actions`, `tier`) |
| `POST /api/field-impact` | `api/impact.py` → `field_impact` | 3-hop field/`newPic` impact + checklist + `actions` + `tier` |
| `GET /api/impact/stream` | `api/impact.py` → `impact_stream` | SSE stream (`hop`, `unresolved`, `summary`, `done`) |
| `POST /api/cards` | `api/lenses.py` → `cards` | Knowledge cards for given UIDs |
| `GET /api/matrix` | `api/lenses.py` → `matrix` | Module or program dependency matrix |
| `GET /api/matrix/links` | `api/lenses.py` → `matrix_links` | Program-level links behind a matrix cell |
| `POST /api/ask` | `api/ask.py` → `ask` | Rate-limited NL intent router (13 templates + Text-to-Cypher) |
| `POST /api/ask/run` | `api/ask.py` → `ask_run` | Executes stored interpretation or template with edited params |
| `POST /api/explain` | `api/explain.py` → `explain` | Rate-limited grounded AI or rule-based explanation (`business` / `developer`) |
| `POST /api/verify` | `api/verify.py` → `verify_call` | Expert resolution of `Unknown` call (blocked if `hosted=True`) |
| `GET /api/recovery/jobs` | `api/recovery.py` → `recovery_jobs` | Batch jobs that run a `Program` (and at which step) |
| `GET /api/recovery/steps` | `api/recovery.py` → `recovery_steps` | A `Job`'s steps in run order |
| `GET /api/recovery` | `api/recovery.py` → `recovery_guide` | Read-only crash recovery guide for a failed batch step (`D-084`) |
| `GET /api/analyze-pr/sample` | `api/pr.py` → `analyze_pr_sample` | Cached offline sample PR diff (`ACCT-ID` on CardDemo, `CUST-ACCT-NO` on synthetic) |
| `POST /api/analyze-pr` | `api/pr.py` → `analyze_pr` | Dry-run PR diff impact + approval tier + GitHub-style Markdown audit comment |
| `GET /api/orphans` | `api/audit.py` → `get_orphans` | Read-only dead-code/orphans list (`programs`, `fields`, `copybooks`, `all`) |
| `GET /api/audit-log` | `api/audit.py` → `get_audit_log` | Read-only expert-verified `CALLS` + recent analytical event ring buffer |

### Main Frontend Surface (`frontend/src/`)
- **Entry & Flows (`App.tsx`):** `LandingPage.tsx` → `ConnectScreen.tsx` → `RolePicker.tsx` → `Workspace.tsx` (dispatches `SxWorkspace.tsx` when `UI_SCHEMATIC` is true).
- **Lenses (`components/lenses/LensView.tsx`):** `GraphLens.tsx` / `schematic/SchematicMap.tsx`, `TableLens.tsx`, `MatrixLens.tsx`, `LineageLens.tsx`, `CardsLens.tsx`.
- **Impact & Verify (`components/impact/` & `layout/schematic/`):** `ImpactDrawer.tsx` / `SxImpactDrawer.tsx`, `BandCanvas.tsx`, `ActionPlan.tsx`, `VerifyCall.tsx`, `ImpactTabs.tsx`.
- **Analyze PR (`components/pr/`):** `AnalyzePrDialog.tsx`, `pr.ts` (`usePrDialog`, `aggregatePrBuckets`), mounted in `SxWorkspace.tsx` and `Workspace.tsx`, triggered from `SxTopBar.tsx` and `TopBar.tsx`.
- **Junk Finder & Audit Log (`components/audit/`):** `OrphansAuditDialog.tsx`, `audit.ts` (`useAuditDialog`, `filterOrphans`, `orphansMarkdown`, `auditLogMarkdown`), mounted in `SxWorkspace.tsx` and `Workspace.tsx`, triggered from `SxTopBar.tsx` and `TopBar.tsx`.
- **Crash Recovery (`components/recovery/` & `components/panel/`):** `RecoveryGuide.tsx`, `recovery.ts` (`recoveryReport`, `groupData`, `failedLabel`), mounted inside `NodePanel.tsx` (for `Job` and `Program` nodes in both `SxRightPanel.tsx` and `SidePanel.tsx`).
- **Ask & Explain (`components/ask/`, `components/explain/`, `components/panel/`):** `AskBar.tsx`, `AnswerDrawer.tsx`, `InterpretationCard.tsx`, `ParamEditor.tsx`, `CypherPanel.tsx`, `ExplanationPanel.tsx`, `NodePanel.tsx`, `RiskBreakdown.tsx`, `SourceViewer.tsx` (`source.ts`), `mcp.ts` (`formatMcpContext`), `HonestyMeter.tsx`.
- **MCP Bridge (`mcp/`):** `legacylens-mcp` stdio server (`mcp/legacylens_mcp/server.py`, `client.py`, `mcp/README.md`).
- **Exports (`components/report/`):** `ExportMenu.tsx`, `report.ts`, `answer.ts`.

---

## 6. Protected Paths, Guardrails & Hardcoded Test Assertions

### Protected Paths & Guardrails
- **Write path (`backend/app/db/verify.py`, `backend/app/api/verify.py`):** The ONLY write endpoint (`POST /api/verify`). Rejects writes when `Settings.hosted` is `True` (`403`). All queries use `driver.run_write` with parameterised Cypher.
- **Read-only Cypher validator (`backend/app/nl/validator.py`):** 8 static checks (`MAX_CHARS=3000`, blanks strings/comments, blocks `CREATE/MERGE/DELETE/SET/DROP/...`, blocks `apoc./dbms./gds./db./genai./tx.`, requires read start + `RETURN`, schema allow-list, bounded var-len paths, `LIMIT <= 300`) + live `EXPLAIN` plan check rejecting write operators.
- **Hosted & Rate-limit guards (`backend/app/config.py`, `api/core.py`, `api/ratelimit.py`):** `hosted=True` blocks custom `POST /api/connect` (`403`) and `POST /api/verify` (`403`). `limit_ask` (`POST /api/ask`) and `limit_explain` (`POST /api/explain`) enforce per-client and global sliding-window limits (`429` + `Retry-After`).

### Hardcoded Synthetic-Dataset Assertions
- **`data/tests/test_generator.py` & `data/tests/test_seeded_db.py`:** Assert `seed=42`, `Field:CUST-ACCT-NO` (`PIC 9(10)`), `Copybook:CUSTREC` (`30` includers, `25` field users, `3` tables `ACCT_BAL`/`CUST_MASTER`/`TXN_HIST`, `6` rules, `4` jobs `DAILY-RECON`/`EOM-STMT`/`NIGHTLY-POST`/`WEEKLY-CUST-SYNC`, `2` unresolved calls), `Program:ACCTUPD` as top fan-in hub, `LNCALC01 -> LNACCT01 -> ACCTINQ -> CUST_MASTER` (3 hops), and `3000..4000` total nodes.
- **`backend/scripts/walk.py` (`demo_check.py` / `backend/tests/test_demo_check.py`):** Asserts `7` Domains, `Domain:ACCOUNTS` → `Module:ACCOUNTS-CORE` → `Program:ACCTUPD` (`riskScore == 78`, top `high_risk`), and `Field:CUST-ACCT-NO` impact counts `(25, 3, 6, 4, 2)` with checklist `(25, 5)` and `testScope == 6`.
- **`frontend/src/components/tour/steps.ts`:** Hardcodes `TOUR_QUESTION = "What is affected if CUST-ACCT-NO changes length?"` and `TOUR_PROGRAM = "Program:ACCTUPD"`.

### Hardcoded `"DB2"` Strings (Relevant for VSAM / CardDemo)
- Backend prompts/templates/cards/glossary hardcode `"DB2"` in: `backend/app/templates/field_usage.py`, `field_impact.py`, `backend/app/nl/text2cypher.py`, `pipeline.py`, `fewshots.py`, `backend/app/db/graphio.py`, `queries.py`, `cards.py`, `backend/app/impact/field.py`, `backend/app/explain/rules.py`, `service.py`.
- Frontend UI hardcodes `"DB2"` in: `RolePicker.tsx`, `ConnectScreen.tsx`, `LandingPage.tsx`, `SidePanel.tsx`, `panel/summary.ts`, `theme/glossary.ts`, `theme/labels.ts`.

---

## Master Implementation Queue (Pending Team Approval)

- [x] **Phase 2 offline data flow.** 44 new semantic and CLI tests passed. Full data suite on CardDemo 103 passed, 3 synthetic-only skips, zero failures. Data Ruff passed. 2,114 direct records, 1,705 scoped pairs, 31 definition-linked two-step paths, 3 inferred and 25 unresolved variable call sites. No reseeding.

- [x] **Static data-flow foundation, Phase 1.** Baseline on CardDemo 18 passed, 3 skipped. New fixtures 41 passed. Full data suite on CardDemo 59 passed, 3 synthetic-only skips. Isolated synthetic run 58 passed, 4 CardDemo-only skips. No test failures. Data Ruff passed. Details in `data/parser/analysis/README.md`.

- [x] **Item 1 — Markdown Export Gaps & Explain Rate Limiting:** Updated `frontend/src/components/report/report.ts` + `report.test.ts` to include `actions.tier` (Tier 1/2/3 + reasons + sensitive fields), `verified` calls audit trail, and unified `ActionPlan` traffic-light headings (`Must change`, `Must test`, `Safe`, `Manual audit`); added `limit_explain` (`explain_limiter`) on `POST /api/explain` (`backend/app/api/explain.py`, `ratelimit.py`, `tests/test_hosting.py`). Verified: frontend `npm test` (22 files, 244 passed), `npm run lint`, and `npm run typecheck` all passed; backend `ruff check .` passed and `pytest tests/test_hosting.py tests/test_explain.py` (30 passed); full backend `pytest` had 263 passed, 2 skipped, and 2 pre-existing failures unrelated to Item 1 (`test_core_api.py::test_schema` due to GDS disabled in `docker-compose.yml`, and `test_lenses.py::test_things_without_an_area_take_it_from_what_they_belong_to`); `data/` `pytest` 17 passed (`data/` `ruff` had 7 pre-existing errors in untouched `cobol_parser.py`).
- [ ] **Item 2 — Dataset Badge, `"DB2"` Copy Generalization & Dataset-Aware Tests (`D-039`):** Expose active dataset status/badge (`synthetic` vs. `carddemo`), generalize hardcoded `"DB2"` strings across `backend/app/` and `frontend/src/` for VSAM/CardDemo compatibility, and make `backend/scripts/walk.py` / `demo_check.py` / story tests dataset-aware.
- [ ] **Item 3 — CardDemo Parser Polish (`data/parser/cobol_parser.py`):** Note: literal `CALL '...'` / `EXEC CICS LINK|XCTL PROGRAM('...')` (`certain`) and single-line variable `CALL <var>` / `EXEC CICS` `PROGRAM(<var>)` (`inferred` / `Unknown`) are already parsed. Remaining gaps: verify dynamic `CALL` / `EXEC CICS LINK|XCTL` edges pointing to `Unknown` nodes emit `confidence = 'unresolved'` (matching `backend/app/db/verify.py`), handle multi-line `CALL` statements and cross-program `MOVE` propagation, add cross-copybook shadow-field detection, and standardize optional source metadata columns to camelCase (`sourceFile`, `startLine`, `endLine`, `sourceUrl`) to match existing `INT_PROPS` in `data/loader/load.py`.
- [x] **Item 4 — COBOL Source Viewer (`GET /api/node/{node_id}` + Right Panel):** Added read-only, path-traversal-safe source resolver (`backend/app/db/source.py`) populating `NodeDetail` (`source`, `sourceFile`, `snippetStartLine`, `startLine`, `endLine`, `sourceUrl` from `.git` remote/env or `None` when offline; scans parent copybook for `Field` definitions; falls back to `BusinessRule.snippet` or `None` on synthetic data), wired into `db/queries.py` (`node_detail`) and rendered via `SourceViewer.tsx` (`source.ts`) inside `NodePanel.tsx` (`SxRightPanel.tsx` & `SidePanel.tsx`). Verified: `backend` `ruff check .` passed, `pytest -q tests/test_source.py` (7 passed), `pytest -q tests/test_core_api.py` (27 passed, 1 pre-existing `test_schema` failure due to GDS disabled in `docker-compose.yml`); `frontend` `npm test` (23 files, 247 passed), `npm run lint`, and `npm run typecheck` all passed.
- [x] **Item 5 — Analyze PR (Dry-Run Diff Impact):** Added read-only, dry-run PR diff analyzer (`GET /api/analyze-pr/sample`, `POST /api/analyze-pr` in `backend/app/api/pr.py`, `impact/pr.py`, `models/pr.py`, `config.py` `github_token`, `main.py`, `tests/test_pr.py`) with unified diff PIC-change parsing, SSRF-safe GitHub fetch (validating every redirect hop against `github.com`/`api.github.com`/`patch-diff.githubusercontent.com`/`raw.githubusercontent.com`), CardDemo `ACCT-ID` + synthetic `CUST-ACCT-NO` offline samples, and `AnalyzePrDialog.tsx` (`pr.ts`, `pr.test.ts`) mounted in both `SxWorkspace.tsx` and `Workspace.tsx` (`SxTopBar.tsx` & `TopBar.tsx`). Works when `hosted=True`. Verified: `backend` `ruff check .` passed, `pytest -q tests/test_pr.py` (5 passed); `frontend` `npm test` (24 files, 248 passed), `npm run lint`, and `npm run typecheck` all passed.
- [x] **Item 6 — Crash Recovery Guide (`D-084`, commit `bc526e2`):** Read-only failed batch step recovery (`GET /api/recovery`, `/api/recovery/steps`, `/api/recovery/jobs`) computing job steps, data at risk (`half_written`/`written`/`not_written`), downstream readers, untraced calls, and suggested restart checklist + Markdown export (`RecoveryGuide.tsx`, `recovery.ts` via `NodePanel.tsx`); no `data/` or write-path changes.
- [x] **Item 7 — Junk Finder UI & Compliance/Audit Log:** Added read-only `GET /api/orphans` (reusing `orphans.py` `PROGRAMS`/`FIELDS` + unreferenced `Copybook` `INCLUDES` query) and `GET /api/audit-log` (`backend/app/api/audit.py`, `db/audit.py`, `models/audit.py`, `tests/test_orphans_audit.py`) combining Neo4j `n.verified = true` `CALLS` and a `threading.Lock()`-guarded, non-throwing 200-entry ring buffer (`record_event` wired into `ask.py`, `impact.py`, `recovery.py`, `pr.py`), plus `OrphansAuditDialog.tsx` (`audit.ts`, `audit.test.ts`) mounted in `SxWorkspace.tsx` and `Workspace.tsx` (`SxTopBar.tsx` & `TopBar.tsx`) with fresh fetch on open, Refresh, node `actions.reveal`, and Markdown/JSON exports. Works when `hosted=True`. Verified: `backend` `ruff check .` passed, `pytest -q tests/test_orphans_audit.py` (3 passed); `frontend` `npm test` (26 files, 254 passed), `npm run lint`, and `npm run typecheck` all passed.
- [x] **Item 8 — MCP Bridge (`legacylens-mcp`):** Added decoupled read-only stdio MCP server (`mcp/legacylens_mcp/server.py`, `client.py`, `mcp/pyproject.toml`, `mcp/README.md`, `mcp/tests/test_server.py`) exposing `get_grounded_context`, `get_impact_and_blindspots`, and `check_change_gate` (with URL-encoded `node_id`, separate `unresolvedCount`/`manualAuditCount`, `requiresHumanVerification`, and `PAUSE` `agentDirective` on Tier 3 or unresolved calls; works with `mcp` v2 `MCPServer` and v1 `FastMCP` fallback), plus **"Copy MCP Context"** button in `NodePanel.tsx` (`mcp.ts`, `mcp.test.ts`). Verified: `mcp` `ruff check` passed and `pytest -q` passed (`4 passed` in isolated venv); `frontend` `npm test` (25 files, 251 passed), `npm run lint`, and `npm run typecheck` all passed.
- [x] **Item 9 — Visuals Polish (`LineageLens.tsx`):** Upgraded `LineageLens.tsx` (`lineage.ts`, `lineage.test.ts`, `styles/index.css` `.ll-flow-line`) into a living Sankey blueprint with stage headers/counts, vertical guides, full upstream+downstream chain spotlighting (`traceChain` / `traceLinkChain`), `pointerEvents="none"` animated flow overlay (honoring `prefers-reduced-motion`), cursor-anchored wheel zoom (`0.45x`–`2.2x`), drag-pan, `ResizeObserver`-aware `Fit`/`-`/`+`/`Flow` toolbar, permanently mounted readout bar, and dataset-aware 1-click `"Trace sample field lineage"` empty state (`ACCT-ID` / `CUST-ACCT-NO` preference). Verified: `frontend` `npm test` (27 files, 258 passed), `npm run lint`, and `npm run typecheck` all passed.
- [x] **Item 10 — UI/UX Phase 1: Canvas Liberation & Shell Declutter (`SxWorkspace`):** Removed empty `BriefingCard` & `Pin` from `SxRightPanel.tsx` and hid right panel (`0px` + hidden `Separator`) when `useGraph.selected` is `null` (`×` clears selection); set `collapsedSize={0}` on left `SxLeftRail` and auto-hid it when `lens !== "graph"` or `Impact`/`Ask` is active; replaced `LegendButton` and `TourChip` in `SxCanvas.tsx` with a single `FiltersPill` (`Filters & Legend` + active filter dot/count) on base Graph; removed `Group by` and `"Layout is locked..."` from `SxLeftRail.tsx`; converted `SxImpactDrawer.tsx` default state into a collapsed `~50px` 1-row KPI dock (`Summary`/`Action plan`/`Expand ▴`/`Collapse ▾` + inline bucket/tier pills) and bumped `uiLayout.ts` storage key to `legacylens.panels.v2`; fixed `AskBar` `36px` wrapper clamp in `schematic.css` and upgraded `AskBar.tsx` to a centered Spotlight popover (`z-50`) over a dimmed `backdrop-blur-[2px]` backdrop while keeping auto-grow textarea and close-on-blur; simplified `SxTopBar.tsx` DB pill, removed duplicate `Reset layout` from `PanelsMenu`, and omitted live-canvas `TitleBlock` in `SchematicMap.tsx`. Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 11 — UI/UX Phase 2: Visual Hierarchy, Projector Readability & Sankey Legend:** Upgraded sidebar/drawer ergonomics (`SxWorkspace.tsx`, `SxLeftRail.tsx`, `SxRightPanel.tsx`, `SxCanvas.tsx`, `SxImpactDrawer.tsx`, `uiLayout.ts` `resetFilters`): allowed `Filters & Legend` on `SxImpactCanvas`/`SxAnswerCanvas` (defaulting collapsed), added `Reset` button on active filters and `PanelLeftClose` collapse in `SxLeftRail`, separated `PanelRightClose` (hide keeping selection + floating `Details · <node>` pill) from `×` (deselect) in `SxRightPanel`, added `SxImpactDrawer` top grab-handle and click-to-expand KPI bar, and enhanced `.sx-sep` hover/drag glow; bumped `<11px` labels to `>=11px–12px` and sharpened light/dark projector tokens (`schematic.ts`, `schematic.css`, `nodes.tsx`, `SchematicMap.tsx`, `sxCyStyle.ts`, `TypeBadge.tsx`, `SxInterpretation.tsx`, `SxTopBar.tsx`, `SxImpactDrawer.tsx`, `LineageLens.tsx`); moved `LineageLens` flow legend into a compact `Legend ▾` toolbar popover; sharpened `SxLensBar` active-tab contrast; fixed singular/plural copy (`1 program`, `1 table`, etc.) across `SxImpactDrawer.tsx`, `MatrixLens.tsx`, `sxCyStyle.ts`, and `SchematicMap.tsx`. Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 12 — UI/UX Phase 3: Node Inspector & Impact Action Plan Streamlining:** Condensed `NodePanel.tsx` action bar to 2 primary buttons (`Show impact`/`Show on map` + `Copy MCP`) and a `•••` overflow menu (`Open`/`Close group`, `Show connections`, `Focus`), moved `Cluster: community N` into `Properties`, and added display-layer `cleanSummary` stripping leaked `"All Rights Reserved"` boilerplate without editing `summary.ts`; removed nested `WordingToggle` and AI disclaimer text from `ExplanationPanel.tsx` (reactive sync to global persona via `defaultWording(role)`); replaced `RiskBreakdown.tsx` header with `Risk Breakdown` + `{score} / 100` + `(?)` formula tooltip; removed duplicate `Honesty` certainty gauge from `SxImpactDrawer.tsx`, auto-expanded drawer to `~320px`/`~42%` when opening `Action plan` (`SxWorkspace.tsx`), and improved `ActionPlan.tsx`/`ImpactTabs.tsx` breathing room; polished `SourceViewer.tsx` path truncation and line-number gutter. Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 13 — UI/UX Phase 4: Flagship Modals (`Analyze PR` & `Junk & Audit`) Polish:** Updated `AnalyzePrDialog.tsx` to auto-collapse URL/diff inputs into a 1-line summary bar (`Edit diff ▾`, `Load Sample PR`) once results load, removed the duplicate KPI pill strip below the 4-card KPI grid, and added a `Preview | Raw` segmented toggle with safe JSX `MarkdownPreview` (`##`/`###` headings, nested bullets, `**bold**`, `` `code` `` pills); updated `OrphansAuditDialog.tsx` so COBOL entity names lead visually before subtle `11px` type pills with `Reveal ↗` affordance, formatted `Audit Log` ISO timestamps with full ISO `title` tooltips, and unified modal backdrop/elevation (`data-modal-backdrop`, `data-modal-dialog` in `schematic.css`). Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 14 — First-Time User UI/UX Redesign (Calm Visual System, Simplified Navigation, Scannable AI & Zero-Repetition Impact):** Replaced `0px` CAD wireframes with calm Linear/Vercel dark defaults (`SX_DEFAULT_THEME = "dark"` in `flags.ts`, `resolveSxTheme` in `uiLayout.ts`, `#0B0E14`/`#12161F`/`#1A202E` tokens in `schematic.ts`, dot-matrix canvas, `8px`/`6px` radii, and disciplined brand accent in `schematic.css`, `sxCyStyle.ts`, `nodes.tsx`); streamlined `SxTopBar.tsx` into 5 calm zones with unified `AskBar` + `SearchBox` command bar, quiet `Analyze PR` & `Audit` ghost actions, `RoleMenu` dropdown, and single `SettingsMenu`; simplified `SxLensBar` (`SxCanvas.tsx`) to `Architecture` · `Data Flow` · `List` + `More ▾` (`Matrix` / `Cards`) with quiet breadcrumbs and added dismissible `QuickStartBar` on idle `Architecture` (`SxWorkspace.tsx`); redesigned `ExplanationPanel.tsx` into a 3-second scannable brief (headline, bullets, amber watch-out banner, collapsed `"Grounded in N graph links"` toggle) and hid redundant static `summaryText` in `NodePanel.tsx` (`hideClose` in `SxRightPanel.tsx`); calmed `SxInterpretation.tsx` behind `"Inspect query ▾"`; rebuilt `SxImpactDrawer.tsx` + `ActionPlan.tsx` (`hideEmptySafe`) into a zero-repetition 1-row dock (`Change`, `Test`, `Blind Spots`, `% certain`, `Options ▾` popover, `Export`, `Done`, `Expand ▴`) + 2 focused tabs (`Action Plan` | `Blind Spots`). Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 15 — Final 10/10 Pixel Polish & Projector Craft:** Fixed `NodePanel.tsx` / `SxRightPanel.tsx` overview top clipping under tabs, consolidated dual type badges into one crisp badge beside `RiskBadge`, restricted orange hero CTA to `Show impact` (`Show on map` neutral secondary), and capped `Neighbours.tsx` connection groups at 5 items with `"Show all N"` / `"Show less"` toggles; moved `LineageLens.tsx` pan/zoom/`Flow`/`Legend ▾` toolbar out of the SVG overlay into a non-overlapping top header bar, added crisp SVG label halos, and turned `"see List or Cards"` into clickable lens links; showed full non-truncated `shortDatasetLabel` in `SxTopBar.tsx` `Status` pill (full dataset + counts in `title`) and removed duplicate `DatasetBadge` from `SxCanvas.tsx` breadcrumbs; reserved bottom `72px` `graphInsets` in `SxWorkspace.tsx` + `GraphLens.tsx` when `QuickStartBar` is open and brightened domain titles and edge opacity in `sxCyStyle.ts`; slimmed `SxInterpretation.tsx` to a 1-line `h-10` bar hiding `Run` inside `Details` (`!autoRun`, `wait`, or `editing`) and made `SchematicMap.tsx` `"N longer links hidden · Open in Data Flow →"` jump directly to `lineage`; updated `SourceViewer.tsx` header to clean basename + display-only dedent preserving line numbers, and `RecoveryGuide.tsx` to render a quiet 1-line info note for online programs without batch jobs; kept `OrphansAuditDialog.tsx` header single-row via an `Export ▾` menu (`Copy .md` / `Download JSON`) and simplified `audit-kpi-strip` to 3 columns (removing `Mode: Read-only`); added semantic severity tints (`danger`, `warn`, `flag`) to the 3 collapsed `SxImpactDrawer.tsx` dock pills. Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 16 — 3-Panel Edge Arrow Toggles, Hide Legends Fix & Developer Mode Graph Fix:** Added a shared `EdgeArrowTab` handle on all 3 panels in `SxWorkspace.tsx` (left edge `ChevronRight`/`ChevronLeft` with `"Filters & Legend ["` shown on Graph/Impact/Ask and hidden on non-graph lenses; right edge `ChevronLeft`/`ChevronRight` with `"Details ]"` supporting collapse without losing selection and manual open with `"Click any node on the map to inspect details."` in `SxRightPanel.tsx`; bottom edge `ChevronUp`/`ChevronDown` with `"Toggle drawer \\"` above `SxImpactDrawer`/`AnswerDrawer`); fixed left-rail / panel collapse desync caused by `.sx-anim` mid-transition `ResizeObserver` `onPanelResize` callbacks overwriting Zustand `collapsed` state (added per-panel `programmaticRef` timers and `p.isCollapsed()` checks); stopped role switches from forcibly switching lenses or running `high_risk` `actions.reveal` in `Workspace.tsx` (run `applyHome` once on mount) and `applyHome.ts` (never auto-open a program for `developer`). Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 17 — Tactile Motion, Drawer Glide & Pop Micro-Interactions:** Pure-CSS GPU-accelerated motion layer in `schematic.css` with zero new packages: tuned `.sx-anim` panel glide (`220ms cubic-bezier(0.22, 1, 0.36, 1)`) and extended `programmaticRef` guard in `SxWorkspace.tsx` to `300ms`; added directional content slide-ins (`sx-slide-right` on `SxLeftRail.tsx`, `sx-slide-left` on `SxRightPanel.tsx`, `sx-slide-up` on expanded `SxImpactDrawer.tsx` & `AnswerDrawer` via `.sx-drawer-host`); added springy hover hop/nudge and `active:scale-95` feedback on `.sx-edge-tab` arrows; added `sx-pop-in` and `sx-fade-in` keyframes to `[data-modal-dialog]`/`[data-modal-backdrop]` (`AnalyzePrDialog.tsx`, `OrphansAuditDialog.tsx`), `[data-ask-popover]`/`[data-ask-backdrop]` (`AskBar.tsx`), `Options ▾` (`SxImpactDrawer.tsx`), `Legend ▾` (`LineageLens.tsx`), `.sx-menu` (`SxCanvas.tsx` `More ▾`, `SxTopBar.tsx`), and `NodePanel.tsx` `•••` menu; upgraded `QuickStartBar` (`SxCanvas.tsx`) with `260ms` upward rise and `hover:-translate-y-0.5` chip lift; added `150ms` `sx-tab-in` settle on `NodePanel.tsx` node/tab switches, `SxImpactDrawer.tsx` tab switches, `ExplanationPanel.tsx` link disclosures, and `Neighbours.tsx` `"Show all N"` expansions; added `360ms` width transition to `RiskBreakdown.tsx` factor bars; added `@media (prefers-reduced-motion: reduce)` clamping all animation/transition durations to `0.01ms`. Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 18 — Drawer Peek-on-Hover for All 3 Panels:** Upgraded `EdgeArrowTab` in `SxWorkspace.tsx` and `.sx-edge-tab` / `.sx-edge-label` in `schematic.css` using pure CSS transitions/transforms (zero panel reflows or `ResizeObserver` triggers on hover): collapsed Left (`Filters` / `Filters (N)`), Right (`Details` / selected short node label up to 14 chars + indicator dot), and Bottom (`Action Plan` / `Answer` with `translateY(-4px)` lift) tabs stay slim at rest and spring-peek cleanly (`220ms cubic-bezier(0.34, 1.56, 0.64, 1)`) on `:hover` / `:focus-visible`, while expanded tabs stay compact chevron-only (`z-20`/`z-30` layering and `prefers-reduced-motion` transform suppression preserved). Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.
- [x] **Item 19 — Graph Neighborhood Spotlight, Clearer Container Nodes & Structured Connections Explorer:** Upgraded `GraphLens.tsx` and `sxCyStyle.ts` with hover/selection 1-hop neighborhood spotlighting (`.sx-dim` `0.14` opacity on unrelated elements, `.sx-edge-in` `t.upstream` cool-blue incoming edges & `.sx-edge-out` `t.warnText` warm-amber outgoing edges with labels only on highlighted edges, plus floating `"Blue: Upstream · Amber: Downstream · Double-click to open/close"` hover legend pill) and clearer container/card styling (dark `t.ink` `0.035` surface tint, `12.5px` header, medium/high risk border tints, roomier node padding); added swimlane hover path spotlighting in `SchematicMap.tsx` (BFS upstream/downstream wire & card dimming on hover) and `3px` entity-type semantic left accent bars in `nodes.tsx`; added a `Connections` tab with count badge and an interactive `Overview` Neighborhood Summary card (`← N Upstream`, `Inside (K)`, `M Downstream →` quick-jump pills) in `NodePanel.tsx`, and upgraded `Neighbours.tsx` (`classifyConnections`) to group 100% of edges into `Inside`, `Upstream`, and `Downstream` mini-cards with text/bucket filtering (`total > 6`) and progressive disclosure (`8` per bucket + `"Show all N"`). Verified: `frontend` `npm test` (28 files, 263 passed), `npm run lint`, `npm run typecheck`, and `npm run build` all passed.

**Parallel-Work Guardrails:**
- **Frontend UI Track (Items 10–19 on `ui-declutter`):** Must NOT touch `backend/`, `data/`, `mcp/`, `frontend/src/api/*`, `frontend/src/store/{impact,graph,ask}.ts`, `frontend/src/components/lenses/{lineage,result}.ts`, `frontend/src/components/graph/schematic/{drawing,columns}.ts`, or teammate Item 2 files (`panel/summary.ts`, `theme/glossary.ts`, `theme/labels.ts`, `RolePicker.tsx`, `ConnectScreen.tsx`, `LandingPage.tsx`, `SidePanel.tsx`).

- [x] **Phase 3 backend integration.** 2,400 variables, 2,114 flows, 28 calls, 18 potential truncations. Backend targeted pytest 83 passed, isolated rollback test 1 passed, backend Ruff and CardDemo demo_check --wait --no-perf passed. Five live examples verified.
- [x] **Phase 4 Data Flow Explorer (frontend only, branch `feat/data-flow-explorer`).** "Data flow" tab in the schematic lens bar (`SxCanvas.tsx`), overlay mounted in `SxWorkspace.tsx`, "Trace Data Flow" on Field details (`NodePanel.tsx`), kill switch `VITE_DATA_FLOW_UI=false`. Scoped symbol search (program filter, ambiguity picker), up/down/both + depth 1–5 trace, deterministic left-to-right SVG route in the schematic style (not Cytoscape: matches the impact drawing), edge evidence with the backend's statement text, path highlighting from backend `paths` only, truncation ⚠ with capacities, dynamic calls (inferred / unresolved / incomplete / expert-first). Verified: frontend typecheck, lint, `npm test` (29 files, 277 passed, 14 new in `dataflow.test.ts`), production build; Demos A–E checked in Chrome on live CardDemo. A local database needs `scripts.enrich_flow --apply` once (Phase 3) before the explorer has data.
**NEXT UP:**
- **Local (`ui-declutter`):** UI/UX Declutter, First-Time User Redesign, Motion & Graph Spotlight Track (Items 10–19) complete; ready to review, commit, and merge with teammate branch once Items 2 & 3 land.
- **Teammate (parallel):** Items 2 & 3 (`data/`, `cobol_parser.py`, active dataset badge, `"DB2"` copy generalization).
