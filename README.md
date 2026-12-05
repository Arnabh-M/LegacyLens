# LegacyLens

A knowledge-graph explorer for legacy COBOL systems, built on a live Neo4j database. Prototype for the CodeRed challenge.

It shows what a change touches (programs, tables, business rules, jobs), how sure we are about each link (certain, inferred or unresolved), and lets you ask questions in plain English. The data is a synthetic demo bank.

## Run

Prerequisite: Docker Desktop.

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

## Layout

- `data/` synthetic dataset generator, loader and Cypher scripts
- `backend/` FastAPI API, impact analysis, question templates, AI layer
- `frontend/` React + TypeScript app
