import { useQuery } from "@tanstack/react-query";
import { FileDown, LifeBuoy, ShieldAlert, X } from "lucide-react";
import { useState } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import type { RecoveryGuide as Guide } from "../../api/types";
import { useSession } from "../../store/session";
import { fileName, isoDay } from "../report/markdown";
import { useReport } from "../report/exports";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Toaster";
import { DATA_ORDER, DATA_TEXT, STEP_COLOR, STEP_TEXT, failedLabel, groupData, recoveryReport } from "./recovery";

interface Pick { job: string; failed: string; step: string | null }

/** Crash recovery guide (D-084) in the details panel of a Job or a Program. Read-only. */
export function RecoveryGuide({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const jobsQ = useQuery({
    queryKey: ["recovery-jobs", id],
    queryFn: () => api.recoveryJobs(id),
    enabled: label === "Program",
  });
  if (label !== "Job" && label !== "Program") return null;
  if (label === "Program" && jobsQ.isSuccess && !jobsQ.data?.length) {
    return (
      <p className="text-[12px] text-muted">
        Online program — no batch job runs this program, so batch crash recovery does not apply.
      </p>
    );
  }
  if (!open)
    return (
      <div>
        <Button size="sm" data-testid="recovery-open" onClick={() => setOpen(true)}
          title="If this batch step crashed: what ran, what may be half-written, how to restart">
          <LifeBuoy className="h-4 w-4" /> Recovery guide
        </Button>
      </div>
    );
  return (
    <section data-testid="recovery" className="rounded-lg border border-line bg-raised p-3">
      <div className="mb-2 flex items-center gap-2">
        <LifeBuoy className="h-4 w-4" />
        <h3 className="flex-1 text-[14px] font-semibold">Crash recovery guide</h3>
        <button type="button" aria-label="Close the recovery guide" className="text-muted hover:text-ink"
          onClick={() => { setOpen(false); setPick(null); }}><X className="h-4 w-4" /></button>
      </div>
      {pick
        ? <GuideLoader pick={pick} onBack={() => setPick(null)} />
        : label === "Job" ? <JobStepPicker job={id} onPick={setPick} /> : <ProgramJobPicker program={id} onPick={setPick} />}
    </section>
  );
}

function JobStepPicker({ job, onPick }: { job: string; onPick: (p: Pick) => void }) {
  const q = useQuery({ queryKey: ["recovery-steps", job], queryFn: () => api.recoverySteps(job) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <p className="text-danger text-[13px]">{errorText(q.error)}</p>;
  if (!q.data?.length) return <p className="text-[13px] text-muted">This job runs no programs we know of.</p>;
  return (
    <div>
      <p className="mb-2 text-[13px] text-muted">Which step failed?</p>
      <ol className="grid gap-1">
        {q.data.map((s, i) => (
          <li key={`${s.programId}-${s.step ?? i}`}>
            <button type="button" data-testid="recovery-step" onClick={() => onPick({ job, failed: s.programId, step: s.step })}
              className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-left text-[13px] hover:border-line-strong">
              <span className="font-mono">{s.step ?? `#${i + 1}`}</span> · <span className="font-mono">{s.program}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ProgramJobPicker({ program, onPick }: { program: string; onPick: (p: Pick) => void }) {
  const q = useQuery({ queryKey: ["recovery-jobs", program], queryFn: () => api.recoveryJobs(program) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <p className="text-danger text-[13px]">{errorText(q.error)}</p>;
  if (!q.data?.length)
    return <p className="text-[12px] text-muted">Online program — no batch job runs this program.</p>;
  return (
    <div>
      <p className="mb-2 text-[13px] text-muted">It failed while running in which job?</p>
      <ul className="grid gap-1">
        {q.data.map((j) => (
          <li key={`${j.jobId}-${j.step ?? ""}`}>
            <button type="button" data-testid="recovery-job" onClick={() => onPick({ job: j.jobId, failed: program, step: j.step })}
              className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-left text-[13px] hover:border-line-strong">
              <span className="font-mono">{j.job}</span>{j.step && <> · <span className="font-mono">{j.step}</span></>}
              {j.schedule && <span className="text-muted"> · {j.schedule}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function GuideLoader({ pick, onBack }: { pick: Pick; onBack: () => void }) {
  const q = useQuery({
    queryKey: ["recovery", pick.job, pick.failed, pick.step ?? ""],
    queryFn: () => api.recovery(pick.job, pick.failed, pick.step),
  });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data)
    return <div><p className="text-danger text-[13px]">{errorText(q.error)}</p><Button className="mt-2" size="sm" onClick={onBack}>Back</Button></div>;
  return <GuideView g={q.data} onBack={onBack} />;
}

function GuideView({ g, onBack }: { g: Guide; onBack: () => void }) {
  const show = useReport((s) => s.show);
  const database = useSession((s) => s.connection?.database ?? null);
  const [allReaders, setAllReaders] = useState(false);
  const readers = allReaders ? g.waiting : g.waiting.slice(0, 8);
  const exportIt = () => {
    const at = new Date();
    show({ title: "Recovery guide", file: fileName("recovery", g.job, g.failedStep ?? g.failedProgram, isoDay(at)),
      text: recoveryReport(g, at, database) });
  };
  const halfWrittenCount = groupData(g.dataAtRisk, "half_written").length;
  const writtenCount = groupData(g.dataAtRisk, "written").length;

  return (
    <div className="grid gap-3 text-[13px]" data-testid="recovery-guide">
      <p className="font-semibold">{g.job}: {failedLabel(g)} failed</p>
      <div className="grid grid-cols-2 gap-1.5" data-testid="recovery-kpi-strip">
        <div className="rounded-md border border-line bg-surface px-2.5 py-1.5">
          <div className="text-[10.5px] font-medium text-muted">Failed step</div>
          <div className="truncate font-mono text-[12.5px] font-bold text-ink">{failedLabel(g)}</div>
        </div>
        <div className="rounded-md border border-line bg-surface px-2.5 py-1.5">
          <div className="text-[10.5px] font-medium text-muted">Data at risk</div>
          <div className="ll-tone font-mono text-[12.5px] font-bold"
            style={{ "--tone": halfWrittenCount > 0 ? "var(--ll-danger)" : "var(--ll-text)" } as React.CSSProperties}>
            {halfWrittenCount + writtenCount} ({halfWrittenCount} partial)
          </div>
        </div>
        <div className="rounded-md border border-line bg-surface px-2.5 py-1.5">
          <div className="text-[10.5px] font-medium text-muted">Waiting readers</div>
          <div className="font-mono text-[12.5px] font-bold text-ink">{g.waiting.length}{g.truncated ? "+" : ""}</div>
        </div>
        <div className="rounded-md border border-line bg-surface px-2.5 py-1.5">
          <div className="text-[10.5px] font-medium text-muted">Unconfirmed calls</div>
          <div className="ll-tone font-mono text-[12.5px] font-bold"
            style={{ "--tone": g.unconfirmed.length > 0 ? "var(--ll-warn)" : "var(--sx-safe-text, var(--ll-ok))" } as React.CSSProperties}>
            {g.unconfirmed.length}
          </div>
        </div>
      </div>
      <p className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-muted">
        <strong className="text-ink">Suggested, not a runbook.</strong> Verify each step before running it. Built from links in the
        graph only; it can't know what was actually written before the crash.
      </p>
      {g.signOff && (
        <p className="ll-tone flex gap-1.5" style={{ "--tone": "var(--ll-danger)" } as React.CSSProperties}>
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> {g.signOff}
        </p>
      )}

      <div>
        <h4 className="ll-section">Restart checklist (suggested)</h4>
        <ol className="grid list-decimal gap-1.5 pl-5" data-testid="recovery-checklist">
          {g.checklist.map((c) => (
            <li key={c.text}>{c.text}{c.evidence.length > 0 && <span className="block font-mono text-[11.5px] text-muted">{c.evidence.slice(0, 4).join(" · ")}{c.evidence.length > 4 ? " …" : ""}</span>}</li>
          ))}
        </ol>
      </div>

      <div>
        <h4 className="ll-section">Steps{g.member ? ` · ${g.member}` : ""}{g.schedule ? ` · ${g.schedule}` : ""}</h4>
        <ol className="grid gap-1">
          {g.steps.map((s, i) => (
            <li key={`${s.programId}-${s.step ?? i}`} className="flex items-center gap-2">
              <span className="ll-tone inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--tone)]" style={{ "--tone": STEP_COLOR[s.status] } as React.CSSProperties} aria-hidden />
              <span className="font-mono">{s.step ?? `#${i + 1}`}</span>
              <span className="font-mono">{s.program}</span>
              <span className="ll-tone ml-auto text-[12px] font-semibold" style={{ "--tone": STEP_COLOR[s.status] } as React.CSSProperties}>{STEP_TEXT[s.status]}</span>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h4 className="ll-section">Data at risk</h4>
        {g.dataAtRisk.length === 0 && <p className="text-muted">No table writes traced for these steps.</p>}
        {DATA_ORDER.map((state) => {
          const rows = groupData(g.dataAtRisk, state);
          if (!rows.length) return null;
          return (
            <div key={state} className="mb-2">
              <p className="font-semibold">{DATA_TEXT[state].label} · {rows.length}</p>
              <p className="text-[12px] text-muted">{DATA_TEXT[state].hint}</p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {rows.map((t) => (
                  <li key={t.tableId} title={`Written by ${t.writers.join(", ")} · ${t.evidence.join(", ")}`}
                    className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[12px]">
                    {t.table}{t.sensitive && <span className="ll-tone" style={{ "--tone": "var(--ll-danger)" } as React.CSSProperties}> · sensitive</span>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <div>
        <h4 className="ll-section">Waiting downstream · {g.waiting.length}{g.truncated ? "+" : ""}</h4>
        {g.waiting.length === 0 ? <p className="text-muted">Nothing outside this job reads the affected tables.</p> : (
          <ul className="grid gap-1">
            {readers.map((w) => (
              <li key={w.programId}>
                <span className="font-mono">{w.program}</span> <span className="text-muted">reads {w.tables.join(", ")}</span>
                {w.jobs.length > 0 && <span className="block text-[12px] text-muted">in jobs {w.jobs.join(", ")}</span>}
              </li>
            ))}
            {g.waiting.length > readers.length && (
              <li><button type="button" className="text-accent-text underline" onClick={() => setAllReaders(true)}>Show all {g.waiting.length}</button></li>
            )}
          </ul>
        )}
      </div>

      <div>
        <h4 className="ll-section">Couldn't confirm · {g.unconfirmed.length}</h4>
        {g.unconfirmed.length === 0 ? <p className="text-muted">Every call on these steps was traced.</p> : (
          <ul className="grid gap-1">
            {g.unconfirmed.map((u) => (
              <li key={`${u.program}-${u.evidence}`}><span className="font-mono">{u.program}</span>: {u.hint ?? "dynamic call"}
                {u.evidence && <span className="text-muted"> ({u.evidence})</span>}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex gap-2">
        <Button size="sm" onClick={onBack}>Pick another step</Button>
        <Button size="sm" tone="ghost" onClick={exportIt}><FileDown className="h-4 w-4" /> Export Markdown</Button>
      </div>
    </div>
  );
}

function Loading() {
  return <div className="grid gap-2" role="status" aria-busy="true"><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></div>;
}
