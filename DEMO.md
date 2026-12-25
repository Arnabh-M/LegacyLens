# LegacyLens — Demo & Teammate QA Guide

A practical, step-by-step guide for setting up LegacyLens from scratch, walking through the live hackathon demo (**"A Day in Mainframe Modernization"**), and running manual QA across both **CardDemo** and **Synthetic** datasets.

---

## Part 1 — Fresh Setup & Pre-Demo Checklist

### 1. Start From Zero
```bash
git pull origin main
cp backend/.env.example backend/.env   # once (Windows: copy backend\.env.example backend\.env)
make up                                # Windows: ./tasks.ps1 up
```

### 2. Seed a Dataset
- **Default Synthetic Demo Bank:**
  ```bash
  make seed                            # Windows: ./tasks.ps1 seed
  ```
- **AWS CardDemo (COBOL / Copybook / JCL / VSAM):**
  ```bash
  docker compose exec -T -w /data-src backend python seed.py --source carddemo
  ```

### 3. Verify Health
- Open **http://localhost:5173** and click **"Use the demo database"**.
- Check API health at **http://localhost:8000/api/health** (`"status": "ok"`, `"neo4j": "reachable"`, `"warm": true`).
- *(Optional)* Set `LLM_API_KEY` in `backend/.env` for live AI Text-to-Cypher & AI explanations, and `GITHUB_TOKEN` for private GitHub PR diff fetching in **Analyze PR**.

### Quick Reference: CardDemo vs. Synthetic Targets

| Demo Target | CardDemo (`--source carddemo`) | Synthetic Demo Bank (`make seed`) |
|---|---|---|
| **Sample Program (Source Viewer)** | `CBACT01C` (`app/cbl/CBACT01C.cbl`) | `ACCTUPD` (no local source file; Source section hides cleanly) |
| **Sensitive Field (Tier 3 Impact)** | `ACCT-ID` (`CVACT01Y.cpy`) | `CUST-ACCT-NO` (`CUSTREC.cpy`) |
| **Batch Job (Crash Recovery)** | `READACCT` or `CREASTMT` | `NIGHTLY-POST` (`Program:ACCTUPD`) |
| **Dead Code / Orphan Example** | `UNUSED1Y` (Copybook) | Uncalled `Program` / unused `Field` in Junk Finder |

---

## Part 2 — Story-Driven Live Demo Walkthrough ("A Day in Mainframe Modernization")

### Act 1 — Explore & Understand the Legacy System
1. On **http://localhost:5173**, click **"Use the demo database"** and pick **Architect** (or **Developer**).
2. Point out the **5 Lenses** in the lens bar: **Graph**, **Table**, **Matrix**, **Lineage**, and **Cards**.
3. Type a plain-English question in the **Ask** bar (e.g., `Which programs depend on ACCTUPD?` on Synthetic, or search `CBACT01C` on CardDemo).
4. Click a program (`CBACT01C` on CardDemo) to open the right-hand details panel:
   - Show **"Why {score}?"** (`RiskBreakdown`) and **Explanation** (toggle **Business** vs. **Developer** wording).
   - Scroll to **Source** (`SourceViewer`): show exact line numbers, highlighted line ranges, **Copy**, and the **GitHub** permalink (when a `.git` remote is configured).

### Act 2 — Plan a High-Risk Field Change (Impact, Approval Tier & Markdown Report)
1. Search and select a sensitive field: **`ACCT-ID`** (CardDemo) or **`CUST-ACCT-NO`** (Synthetic).
2. Click **"What breaks if this changes?"** (or ask `What is affected if CUST-ACCT-NO changes length?`).
3. In the bottom **Impact** drawer:
   - Show the **Honesty Meter** (`certain` vs. `inferred` vs. `unresolved` links).
   - Open **Action plan** to show the 4 traffic-light buckets: **Must change**, **Must test**, **Safe**, and **Manual audit**.
   - Point out the **Approval Tier** badge (**Tier 3 · Change board (Controlled)**) triggered by sensitive data and/or unresolved dynamic calls.
4. Click **Export → Impact report** (or **Test scope**), preview the `.md` output (including Approval Tier, traffic-light buckets, and any verified calls), and click **Copy** or **Download .md**.

### Act 3 — Guardrail an AI Coding Agent (`legacylens-mcp`)
1. With `ACCT-ID` or `CUST-ACCT-NO` selected in the right-hand node panel, click **Copy MCP Context**.
2. Explain that `mcp/` provides a strictly read-only local stdio MCP server (`legacylens-mcp`, see [mcp/README.md](mcp/README.md)) exposing `get_grounded_context`, `get_impact_and_blindspots`, and `check_change_gate` against `LEGACYLENS_API_URL` (`http://localhost:8000`).
3. **1-Command Terminal Smoke Test (no IDE config needed):**
   ```bash
   python -c "import asyncio, json; from legacylens_mcp.server import check_change_gate; print(json.dumps(asyncio.run(check_change_gate('Field:CUST-ACCT-NO')), indent=2))"
   ```
   *(Replace `Field:CUST-ACCT-NO` with `Field:ACCT-ID` when running CardDemo.)*  
   Highlight `"requiresHumanVerification": true` and `"agentDirective": "PAUSE: Approval Tier 3 (Controlled) or unresolved/blind-spot calls detected..."`.

### Act 4 — Pre-Merge Code Review (`Analyze PR` Dry-Run)
1. Click **Analyze PR** in the top bar.
2. Point out the **Dry-Run Only (No Public Post)** badge—LegacyLens never posts comments to GitHub.
3. Click **Load Sample PR** (loads `CVACT01Y.cpy` `ACCT-ID` on CardDemo, or `CUSTREC.cpy` `CUST-ACCT-NO` on Synthetic), then click **Run Dry-Run Impact** *(or paste a raw `git diff` / public GitHub PR URL)*.
4. Show the **Approval Tier** badge, traffic-light counts, and **GitHub Audit Comment Preview (Dry-Run)**, then click **Copy Markdown**.

### Act 5 — 3 AM Production Batch Failure (`Crash Recovery Guide`)
1. Search and select a batch job (**`READACCT`** / **`CREASTMT`** on CardDemo, or **`NIGHTLY-POST`** on Synthetic) or a batch program.
2. In the right-hand panel, click **Recovery guide** and pick the failed step.
3. Walk through:
   - **Steps** (`Completed`, `Failed`, `Not run`).
   - **Data at risk** (`May be half-written`, `Already written`, `Not produced this run`, with `Sensitive` flags).
   - **Waiting downstream** programs/jobs and **Couldn't confirm** untraced calls.
   - **Restart checklist (suggested)** and click **Export .md** to hand off to operations.

### Act 6 — Cleanup & Compliance Proof (`Junk Finder` & `Audit Log`)
1. Click **Junk & Audit** in the top bar.
2. On the **Junk Finder** tab: filter by **Programs**, **Fields**, or **Copybooks** (e.g., `UNUSED1Y` on CardDemo), click a row to close the modal and jump straight to that node in the workspace, or click **Copy .md**.
3. Switch to the **Audit Log** tab:
   - Show the **Recent Analytical Events** generated live during Acts 1–5 (`ask`, `field_impact`, `analyze_pr`, `recovery`).
   - Show **Expert-Verified Calls** queried read-only from Neo4j, and test **Copy .md** / **Export JSON**.

*(Optional — Expert Verification for Audit Log testing: In any Impact drawer with an unresolved call, click **Verify as expert** to resolve it in Neo4j, re-open **Junk & Audit → Audit Log** to see it recorded, then run `make unverify` before the next demo.)*

---

## Part 3 — Teammate Full Manual QA Checklist

### Layout & Core Flows
- [ ] **Schematic layout** (`VITE_UI_SCHEMATIC=true`, default): Top bar shows **Analyze PR** and **Junk & Audit**; right panel shows **Recovery guide**, **Source** (when present), and **Copy MCP Context**.
- [ ] **Classic layout** (`VITE_UI_SCHEMATIC=false`): Top bar shows **Analyze PR** and **Junk & Audit**; side panel shows **Recovery guide**, **Source** (when present), and **Copy MCP Context**.
- [ ] **Analyze PR state reset:** Reopening **Analyze PR** or editing diff/URL clears prior results and previews.
- [ ] **Offline / Empty fallbacks:** Synthetic dataset hides `Source` cleanly; **Load Sample PR** works offline; `Audit Log` renders cleanly with 0 verified calls.

### Hosted / Read-Only Mode (`HOSTED=true` / `make prod`)
- [ ] `POST /api/connect` (custom URI) and `POST /api/verify` return `403` and **Verify as expert** is hidden in UI.
- [ ] `GET /api/recovery*`, `POST /api/analyze-pr`, `GET /api/orphans`, and `GET /api/audit-log` all continue to work (`200`).
- [ ] `POST /api/ask` and `POST /api/explain` enforce per-minute rate limits (`429` + `Retry-After`) when configured.

### Reset Before Next Demo
```bash
make unverify    # undo any expert verifications and restart backend (keeps data)
# or for a full clean reseed:
make demo        # reseeds synthetic bank, restarts backend, runs demo_check
```
