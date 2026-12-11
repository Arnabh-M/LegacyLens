import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Database, GitBranch, Loader2, Lock, Play, ShieldQuestion, Sun, Moon } from "lucide-react";
import { useState, type FormEvent } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import { describeHealth, fetchHealth } from "../../api/health";
import type { ConnectRequest, ConnectResponse } from "../../api/types";
import { useSession } from "../../store/session";
import { Button } from "../ui/Button";
import { Logo } from "../ui/Logo";
import { Tech } from "../ui/TypeBadge";

const fmt = (n: number) => n.toLocaleString("en-US");

const PITCH = [
  { icon: GitBranch, title: "Trace every dependency",
    text: "Programs, copybooks, DB2 tables, jobs and screens in one live Neo4j graph." },
  { icon: ShieldQuestion, title: "Honest about uncertainty",
    text: "Every link says whether it is certain, inferred or unresolved, with its evidence." },
  { icon: Database, title: "Change risk, with reasons",
    text: "A 0–100 score for each program that shows exactly which six factors produced it." },
];

export function ConnectScreen({ onDone, onHome }: { onDone: () => void; onHome?: () => void }) {
  const setConnection = useSession((s) => s.setConnection);
  const theme = useSession((s) => s.theme);
  const setTheme = useSession((s) => s.setTheme);
  const health = useQuery({
    queryKey: ["health"], queryFn: fetchHealth, retry: false,
    refetchInterval: (q) => (q.state.data?.warm === false || q.state.error ? 2000 : false), // until it's ready
  });
  const [form, setForm] = useState({ uri: "bolt://neo4j:7687", user: "neo4j", password: "", database: "neo4j" });
  const [result, setResult] = useState<ConnectResponse | null>(null);

  const connect = useMutation({
    mutationFn: (req: ConnectRequest) => api.connect(req),
    onSuccess: (res) => { setResult(res); setConnection(res); },
    onSettled: () => setForm((f) => ({ ...f, password: "" })), // never keep the password around
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    connect.mutate({ ...form });
  };

  return (
    <main className="ll-backdrop ll-enter relative min-h-full overflow-auto">
      <div className="absolute right-6 top-6 flex items-center gap-2">
        {onHome && (
          <button type="button" onClick={onHome}
            className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:border-line-strong hover:text-ink">
            ← Home
          </button>
        )}
        <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          className="rounded-full border border-line bg-surface p-2 text-muted hover:text-ink">
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
      <div className="mx-auto grid min-h-full max-w-6xl grid-cols-1 items-center gap-14 px-8 py-16 lg:grid-cols-[1.1fr_1fr]">
        <section>
          <Logo size={46} tagline />
          <h1 className="mt-12 text-[44px] font-bold leading-[1.08] tracking-[-0.03em]">
            See inside your legacy system <span className="ll-gradient-text">before you change it.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
            LegacyLens turns COBOL programs, copybooks, DB2 tables and batch jobs into a knowledge graph
            you can explore, so you can trace dependencies, judge change risk and understand code that
            nobody remembers writing.
          </p>
          <ul className="mt-10 grid gap-5">
            {PITCH.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-accent-text">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="ll-panel p-8" aria-labelledby="connect-title">
          {result ? (
            <Connected result={result} onDone={onDone} onBack={() => setResult(null)} />
          ) : (
            <>
              <h2 id="connect-title" className="text-xl font-bold">Connect to a graph</h2>
              <p className="mt-1 text-muted">Start with the demo bank, or point at your own Neo4j database.</p>
              <Button tone="primary" size="lg" className="mt-6 w-full" disabled={connect.isPending}
                onClick={() => connect.mutate({ demo: true })}>
                {connect.isPending && connect.variables?.demo
                  ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Use the demo database
                <span className="font-medium opacity-80">· synthetic bank</span>
              </Button>

              <div className="my-6 flex items-center gap-3 text-xs text-muted">
                <hr className="flex-1 border-line" /> or connect to your own <hr className="flex-1 border-line" />
              </div>

              <form onSubmit={submit} className="grid gap-3.5">
                <Field label="Connection URI" hint={<Tech>bolt:// · neo4j://</Tech>}>
                  <input className="ll-input font-mono" value={form.uri} required
                    onChange={(e) => setForm({ ...form, uri: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="User">
                    <input className="ll-input" value={form.user} required autoComplete="username"
                      onChange={(e) => setForm({ ...form, user: e.target.value })} />
                  </Field>
                  <Field label="Database">
                    <input className="ll-input" value={form.database}
                      onChange={(e) => setForm({ ...form, database: e.target.value })} />
                  </Field>
                </div>
                <Field label="Password">
                  <input className="ll-input" type="password" value={form.password} required autoComplete="current-password"
                    onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </Field>
                <Button type="submit" className="w-full" disabled={connect.isPending}>
                  {connect.isPending && !connect.variables?.demo && <Loader2 className="h-4 w-4 animate-spin" />}
                  Test and connect
                </Button>
              </form>

              {connect.isError && (
                <p role="alert" className="mt-4 rounded-[10px] border border-danger/50 bg-danger/10 px-3 py-2.5 text-sm">
                  {errorText(connect.error)}
                </p>
              )}
              <p className="mt-5 flex items-start gap-2 text-xs text-muted">
                <Lock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  The password goes to the LegacyLens server only. It is never stored in the browser.
                  Inside Docker, the demo database is at <span className="font-mono">bolt://neo4j:7687</span>.
                </span>
              </p>
            </>
          )}
          <p className="mt-6 flex items-center gap-2 border-t border-line pt-4 text-xs text-muted" role="status">
            <span aria-hidden className={`h-2 w-2 rounded-full ${health.data?.neo4j === "reachable" && health.data.warm ? "bg-ok" : health.isError ? "bg-danger" : "bg-warn"}`} />
            {describeHealth(health.data, health.error)}
          </p>
        </section>
      </div>
    </main>
  );
}

function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted">{label} {hint}</span>
      {children}
    </label>
  );
}

function Connected({ result, onDone, onBack }: { result: ConnectResponse; onDone: () => void; onBack: () => void }) {
  const s = result.schema;
  const top = s.labels.filter((l) => !["System"].includes(l.name)).slice(0, 8);
  return (
    <div className="ll-enter">
      <div className="flex items-center gap-2 text-ok">
        <CheckCircle2 className="h-5 w-5" aria-hidden />
        <h2 id="connect-title" className="text-xl font-bold text-ink">Connected</h2>
      </div>
      <p className="mt-2 text-muted">
        Database <span className="font-mono text-ink">{result.database}</span>: {fmt(s.nodeCount)} nodes,{" "}
        {fmt(s.relationshipCount)} relationships, {s.relationshipTypes.length} relationship types.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {top.map((l) => (
          <div key={l.name} className="flex items-center justify-between rounded-[10px] border border-line bg-raised px-3 py-2 text-sm">
            <span className="font-mono text-[12.5px]">{l.name}</span>
            <span className="font-semibold">{fmt(l.count)}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        Graph algorithms:
        <Tech>{s.gdsAvailable ? "GDS available" : "GDS not installed"}</Tech>
        {s.communityMethod && <Tech>communities: {s.communityMethod}</Tech>}
      </p>
      <div className="mt-7 flex gap-3">
        <Button tone="primary" size="lg" className="flex-1" onClick={onDone} autoFocus>
          Continue <ArrowRight className="h-4 w-4" />
        </Button>
        <Button size="lg" onClick={onBack}>Change database</Button>
      </div>
    </div>
  );
}
