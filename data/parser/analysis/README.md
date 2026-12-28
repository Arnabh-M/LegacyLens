# LegacyLens static source analysis · Phase 2

From `data/` use Python 3.11+ or prefix these commands at the project root with
`docker compose -p legacylens-carddemo exec -T -w /data-src backend`.

```sh
python -m parser.analysis raw/carddemo
python -m parser.analysis raw/carddemo --show calls --program COUSR00C --limit 2
python -m parser.analysis raw/carddemo --show chains --program CBPAUP0C --limit 1
python -m parser.analysis raw/carddemo --show flows --program COPAUA0C
python -m parser.analysis raw/carddemo --show findings --program CBSTM03A
python -m parser.analysis raw/carddemo --show boundaries --limit 2
python -m parser.analysis raw/carddemo --show symbols --program CBPAUP0C --name WS-DAY-DIFF
python -m parser.analysis raw/carddemo --trace "app/app-authorization-ims-db2-mq/cbl/CBPAUP0C.cbl:1:CBPAUP0C:WORKING-STORAGE:6:WS-DAY-DIFF" --direction up --depth 3 --limit 8
python -m parser.analysis raw/carddemo --export flow.json
```

Export writes the full Phase 2 report to a **new** file even when a display filter is used.
It contains sensitive source text. Keep it local. Refresh IDs from the symbols listing after edits.

```python
from parser.analysis import analyze
from parser.analysis.engine import evaluate
from parser.analysis.lineage import Lineage

ir = analyze("raw/carddemo")
report = evaluate(ir)
graph = Lineage(report)
print(graph.summary())
for first, second in graph.two_steps():
    print(graph.trace(first.source, direction="down", depth=2, limit=5))
    break
```

### Integration contract

- `records.py` defines the JSON shapes. Report contains symbols, revision, definitions, flows, calls, boundaries, diagnostics, findings, capacity_skips and uses. IDs are snapshot-local. Site carries the caller, paragraph, operation, normalized text and physical location.
- `engine.py` and `values.py` implement forward reaching facts over the successors in `control.py`. Read `uses[site.id][symbol_id]` for the pre-statement facts at a modeled use. Look up candidate origin IDs in `definitions` for assignment evidence. A nonempty Value.reasons means an unknown value is possible. Calls with status resolved are inferred only. External and unresolved results have no internal target. Never overwrite expert records.
- Each flow records scoped endpoints, source_definitions and target_definition. `Lineage.pairs[(source,target)]` retains all direct evidence. Joining edges requires the earlier target definition to reach the next read. Trace returns paths in assignment order, definition metadata, boundary sites and a truncation flag. A definition-consistent path is a possible path under the model, without proof of runtime feasibility. Unknown input values can still have known dependency structure. Partial edges remain potential only.
- Explicit IF and EVALUATE arms converge separately. Inline loops use zero-or-more iterations. Unknown transfers, implicit scopes and unsupported writes break assumptions. Working storage can retain prior state. Up to 16 alternatives are retained before widening. Arithmetic records dependencies without computing numeric values. Capacity checks cover simple DISPLAY X and 9 pictures only. No cross-program propagation, byte layout, full aliasing or runtime execution.

### Measured CardDemo examples at 77bfcdc

44 programs, 2,114 direct records across 1,705 scoped pairs, 31 non-partial definition-linked two-step paths. Of 28 accepted variable sites, 3 inferred targets and 25 unresolved, including 12 with candidates. Two inferred locations match unresolved legacy CSV evidence exactly. No graph updates.

| Example | Source under raw/carddemo/app | Observation |
| --- | --- | --- |
| Lineage | app-authorization-ims-db2-mq/cbl/CBPAUP0C.cbl 280, 282 | PA-AUTH-DATE-9C → WS-AUTH-DATE → WS-DAY-DIFF through two COMPUTEs |
| Transformation | app-authorization-ims-db2-mq/cbl/COPAUA0C.cbl 666–667 | WS-AVAILABLE-AMT depends on PA-CREDIT-LIMIT minus PA-CREDIT-BALANCE |
| Branches | cbl/COUSR00C.cbl 192→196, 202→206 | Separate WHEN arms assign COUSR02C and COUSR03C to the same target variable before XCTL |
| Uncertainty | cbl/COADM01C.cbl 165–170 | COSGN00C is conditional. The bypass leaves an unknown alternative |
| Capacity | cbl/CBSTM03A.cbl 91, 220, 560 | ST-NAME X(75) moves to L23-NAME X(50). Potential loss only |

## Phase 1 reference and original validation

This is a Python inspection library and command-line tool. It reads source into a typed intermediate representation (IR) for later analyses. It executes no COBOL and needs neither a graph connection nor a model. Normal ingestion never invokes it.

## Inspect a program

Run from `data/` in Python 3.11+ or prefix the Python commands with `docker compose -p legacylens-carddemo exec -T -w /data-src backend` from the repository root when using the running CardDemo project.

```sh
python -m parser.analysis raw/carddemo --summary
python -m parser.analysis raw/carddemo/app/cbl/CBACT01C.cbl --root raw/carddemo --show ir
```

The second command prints JSON with source names and literal values. Treat it like the input source. Use `--format fixed` or `--format free` if automatic selection is unsuitable. Supply `--revision` only when you know the corresponding source version. Evidence uses root-relative paths and inclusive, one-based physical lines and columns. A revision applies to the source tree, which may differ from the LegacyLens checkout. No remote URL is guessed.

```python
from parser.analysis import analyze

result = analyze("raw/carddemo")
for program in result.programs:
    for statement in program.statements:
        if statement.kind == "MOVE" and not statement.partial:
            print(
                program.id,
                statement.evidence,
                statement.reads,
                statement.literals,
                statement.writes,
            )
```

Check all three levels of diagnostics in full JSON. Source issues live on the analysis, declaration and inclusion issues on programs, and grammar or operand issues on statements. A locally resolved operand does not establish completeness if declarations are missing.

## A · Repository findings

- `data/parser/cobol_parser.py` registers programs and paragraph ranges, reads copybook and local data clauses, inspects literal and variable CALL/CICS targets and produces paragraph-level USES_FIELD evidence. JCL, CSD and DDL parsing are separate functions in that file. Its line cleaner supports fixed columns but does not provide a token-to-column map.
- ParseState.add_field maintains copybook-specific field maps, including distinct shadow keys. The graph uses generator.graph.uid. Existing lookup can fall back to a global name. That fallback would conflate program storage, so the IR resolves within an individual program only. The existing dynamic target heuristics are deliberately separate.
- `data/seed.py` selects synthetic or CardDemo input. The existing parser writes node and relationship CSVs. The loader and Cypher files import, constrain and precompute the graph. The backend graphio allowlist, field impact, generic traversal and lineage presentation consume those contracts. The verification path replaces unresolved links with expert-backed calls. None of these consumers or records changed.
- Existing generator and seeded database tests exercise the data contract. No dedicated parser fixture suite was found in data/tests before this work.

## B · Implementation

All paths below are relative to `data/parser/analysis/` unless noted.

| New file | Responsibility |
| --- | --- |
| model.py | Analysis, Program, Symbol, Statement, Operand, Argument, Evidence and Diagnostic dataclasses |
| source.py | Format handling, quote-aware comments, physical coordinate tracking, continuation handling, tokens and sentence separators |
| symbols.py | Section-sensitive group stack, COPY lookup and include chain, metadata and qualified resolution. Reuses RE_COPY_STMT, RE_PIC, RE_USAGE and RE_REDEFINES from the existing parser |
| statements.py | Verb and structural boundaries, operand parsing, arithmetic roles, call descriptors and conservative recovery |
| __init__.py | Public analyze and summary functions for one file or a source tree, program isolation and shared copybook token cache |
| __main__.py | Offline JSON and summary CLI |
| README.md | This implementation report |
| ../../tests/test_analysis.py | Purpose-built fixtures and legacy CSV regression |

The only previously tracked file edited for this task was the repository handoff, AGENTS.md. The pre-existing frontend lockfile change was left alone. No dependencies were added.

## C · Local CardDemo observations

Run against the local raw/carddemo tree with the LegacyLens checkout at 77bfcdc. Counts refer to the source snapshot present during this run. No source commit was inferred.

- 44 program files and 56 unique declaration copybooks read, 100 source files total. Unreferenced books, unresolved includes and procedure COPY bodies are not counted as read. The 44 program units are source declarations, not graph stubs.
- 14,038 scoped symbol records including 1,152 level-88 condition names. Group items and repeated declarations in different program contexts count separately. This is not a count of distinct storage locations.
- Coordinate bounds were checked for all 15,901 statement and boundary records and all symbols. No out-of-range locations were found. Bounds checks do not prove semantic accuracy.

| Statement | Accepted grammar | All operands resolved or literal | Unsupported grammar |
| --- | ---: | ---: | ---: |
| MOVE | 3,729 | 3,397 | 316 |
| COMPUTE | 51 | 26 | 28 |
| ADD | 99 | 99 | 0 |
| SUBTRACT | 17 | 17 | 0 |

| Target form | Literal | Variable |
| --- | ---: | ---: |
| CALL | 62 | 0 |
| CICS LINK | 0 | 1 |
| CICS XCTL | 2 | 27 |

Three additional subscripted XCTL statements were rejected. Of the 27 accepted variable XCTLs, 25 had a declaration match and two did not. A matched declaration says nothing about the runtime target. One observed LINK in `app/app-authorization-ims-db2-mq/cbl/COPAUS1C.cbl` starting at line 248 names WS-PGM-AUTH-FRAUD and passes WS-FRAUD-DATA as COMMAREA. This is a source reference, not a resolved destination.

**3,785 diagnostic records** comprise 3,250 unsupported statement chunks, 437 unresolved variable occurrences, 62 missing COPY occurrences, 18 unsupported lines, 17 unsupported declarations and one partial declaration. There were zero ambiguous variable references among parsed operands. Ambiguity is exercised by fixtures. Unsupported chunks include out-of-scope verbs such as SET and DISPLAY. These are neither unique defects nor a compiler accuracy estimate.

## D · Validation

Inside the backend development container at /data-src, invoked with the Docker prefix above:

- Before edits, `pytest -q -rs` returned 18 passed and three synthetic-only skips. `ruff check . --output-format concise` passed. No baseline failures.
- `pytest -q tests/test_analysis.py --tb=short` returned 41 passed. Cases include both formats, literal continuation, malformed input, same-line boundaries, control markers, scoped declarations, duplicate names, nested and unresolved COPY, arithmetic roles, argument modes and CSV compatibility.
- `pytest -q -rs --tb=short` on CardDemo returned 59 passed, three synthetic-only skips and zero failures. `ruff check .` passed.
- Synthetic seed 42 was generated and loaded into a separate empty temporary Neo4j instance with module-based grouping, using a read-only project mount. The network-disabled instance exited before tests, so the successful retry used an internal-only Docker network. `pytest -q -rs --tb=short -p no:cacheprovider` returned 58 passed, four CardDemo-only skips and zero failures. All 62 cases ran in at least one of the two environments.
- `python -m parser.analysis raw/carddemo --summary` produced the counts above. A separate Python check ran the original parse_directory into a temporary directory and compared each output with the pre-existing seed_carddemo CSVs. All 28 matched byte-for-byte. The fixture suite also compares a before/after parse and all headers.
- No browser, backend API or MCP suites were run for this isolated source library. No runtime equivalence or full dialect coverage is claimed.

## E · Supported subset and limits

- Auto detection uses the first significant line and recognized SOURCE FORMAT directives. Fixed code uses columns 8–72 and ignores sequence numbers and indicator comments. Inline comments respect quotes and doubled delimiters. Ordinary multiline statements, fixed split words and fixed quoted continuations with repeated delimiters are supported. Exotic padding, ambiguous tabs, debugging lines, free-format literal continuation and mixed dialects require review. Use explicit format selection for ambiguous files.
- Program identification requires PROGRAM-ID. Multiple sequential units are supported. Nested programs and shared external storage semantics are outside scope. File, working, local and linkage storage use named declarations and group ancestry. FILLER is unindexed. Level 88 describes a condition and is excluded from independent storage resolution. Qualification follows OF or IN ancestors in order. Metadata captures basic PIC, USAGE, VALUE, REDEFINES and OCCURS without interpreting sizes, aliases or array elements.
- Plain declaration COPY uses unique .cpy or .dcl stems under the selected root. Missing, duplicate, recursive and replacing includes generate diagnostics. There is no library search order, procedure expansion or preprocessing of SQL includes. Review program diagnostics before treating a match as unique across omitted declarations.
- A lightweight verb scanner recognizes IF, ELSE, END-IF, EVALUATE, WHEN, END-EVALUATE, PERFORM, END-PERFORM, periods, sections and paragraphs. Conditions remain text. Unknown dialect verbs or malformed sentences may obscure boundaries. This is not a complete grammar.
- MOVE accepts one source and multiple destinations. COMPUTE preserves elementary arithmetic tokens. In-place ADD and SUBTRACT read and write receivers. GIVING writes only result operands. A rejected grammar clears tentative operands. A valid grammar with missing or ambiguous declarations retains the operand status, candidates and evidence. Complex reference modification, subscripting, functions, CORRESPONDING, rounding and exception variants have no implemented semantics.
- CALL preserves the target and simple USING arguments with passing modes. LINK and XCTL retain supported PROGRAM, COMMAREA and selected options. Argument directions and actual callees remain unknown. No runtime inputs, mainframe execution or LLM inference were used.

## F · Phase 2 handoff

1. Build basic blocks from ordered statements and structural markers. Implement explicit branching, joins and PERFORM return semantics before assuming two adjacent records execute in sequence.
2. Key reaching-definition sets by program and symbol ID. Generate definitions on writes and join predecessor sets. Kill prior definitions only for definite writes. In-place arithmetic consumes the incoming definition before producing a new one. Treat unsupported operations as potential clobbers, never silently skip them.
3. Propagate literal values over that control flow with explicit unknown and conflicting states. Preserve operation order and type information. Handle REDEFINES, OCCURS and call side effects conservatively until supported.
4. Resolve a variable call only from values reaching that exact call site. Keep multiple candidates and the evidence chain at joins. Match argument positions and passing modes against separately parsed procedure parameters before deriving any inter-program relationships.
5. Design a reviewed mapping from scoped symbols to graph fields before proposing FLOWS_TO edges. Preserve operation, source span, qualification, uncertainty and revision on each derivation. This requires separate schema, allowlist, ingestion, traversal and migration decisions. No such graph edges exist as a result of Phase 1.
