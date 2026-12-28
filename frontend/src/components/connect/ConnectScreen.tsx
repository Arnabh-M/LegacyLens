import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Code2,
  Compass,
  Database,
  GitBranch,
  Loader2,
  Lock,
  Moon,
  Play,
  RefreshCw,
  ShieldQuestion,
  Sun,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import { describeHealth, fetchHealth } from "../../api/health";
import type { ConnectRequest, ConnectResponse } from "../../api/types";
import { useSession } from "../../store/session";
import type { Role } from "../../theme/labels";
import { tokens } from "../../theme/tokens";
import Particles from "../landing/Particles";
import { Button } from "../ui/Button";
import { DatasetBadge, formatDatasetLabel } from "../ui/DatasetBadge";
import { Logo } from "../ui/Logo";
import { Tech } from "../ui/TypeBadge";

const fmt = (n: number) => n.toLocaleString("en-US");

const PERSONAS: { id: Role; label: string; quote: string; hint: string; icon: typeof BarChart3 }[] = [
  { id: "business", label: "Business", quote: "I run the business", hint: "Plain-English impact & risk", icon: BarChart3 },
  { id: "architect", label: "Architect", quote: "I design systems", hint: "Dependencies & blast radius", icon: Compass },
  { id: "developer", label: "Developer", quote: "I write code", hint: "COBOL lines, JCL & Cypher", icon: Code2 },
];

const PEN_STROKES = [
  { label: "Certain", colorVar: "var(--ll-text)", dash: undefined },
  { label: "Inferred", colorVar: "var(--ll-warn)", dash: "4 3" },
  { label: "Unresolved", colorVar: "var(--ll-danger)", dash: "1.5 3" },
];

export function ConnectScreen({ onDone, onHome }: { onDone: () => void; onHome?: () => void }) {
  const role = useSession((s) => s.role);
  const setRole = useSession((s) => s.setRole);
  const setConnection = useSession((s) => s.setConnection);
  const theme = useSession((s) => s.theme);
  const setTheme = useSession((s) => s.setTheme);

  const selectedRole: Role = role ?? "architect";

  const health = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    retry: false,
    refetchInterval: (q) => (q.state.data?.warm === false || q.state.error ? 2000 : false),
  });

  // null while the health check is in flight (the button shows a skeleton, not a wrong guess).
  const datasetName = health.isError
    ? "Demo bank"
    : formatDatasetLabel(health.data?.dataset, health.data?.datasetLabel);

  const [hoodOpen, setHoodOpen] = useState(false);
  const [form, setForm] = useState({ uri: "bolt://neo4j:7687", user: "neo4j", password: "", database: "neo4j" });
  const [result, setResult] = useState<ConnectResponse | null>(null);

  const connect = useMutation({
    mutationFn: (req: ConnectRequest) => api.connect(req),
    onSuccess: (res) => {
      if (!useSession.getState().role) setRole(selectedRole);
      setResult(res);
      setConnection(res);
    },
    onSettled: () => setForm((f) => ({ ...f, password: "" })),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    connect.mutate({ ...form });
  };

  const applyScheme = (scheme: "bolt://" | "neo4j://") => {
    setForm((f) => {
      const stripped = f.uri.replace(/^(bolt|neo4j)(\+s|\+ssc)?:\/\//i, "");
      return { ...f, uri: `${scheme}${stripped || "neo4j:7687"}` };
    });
  };

  const handleContinue = () => {
    if (!useSession.getState().role) setRole(selectedRole);
    onDone();
  };

  return (
    <main className="ll-enter relative min-h-full overflow-auto bg-canvas text-ink transition-[background-color,color,border-color,opacity] duration-[180ms] ease-out motion-reduce:transition-none">
      {/* Fixed WebGL2 Particle Field */}
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <Particles
          particleColors={[tokens.particleAccent, tokens.particleBright, tokens.particleBright]}
          particleCount={750}
          particleSpread={22}
          speed={0.1}
          particleBaseSize={80}
          glow={0.5}
          twinkle={0.3}
          moveParticlesOnHover
          hoverEffect="parallax"
          sizeRandomness={1.1}
          shape="ring"
          depthOfField={0}
          connections={false}
          connectionDistance={110}
          particleHoverFactor={1}
          hoverRadius={140}
          drift="none"
          driftSpeed={1}
          alphaParticles={false}
          disableRotation={false}
          cameraDistance={20}
          variation={0}
          opacity={1}
          clickBurst
          intro
          lightMode={theme === "light"}
        />
      </div>

      {/* Top-Right Utility Controls ("Day and Night Switch") */}
      <div className="absolute right-6 top-6 z-10 flex items-center gap-2">
        {onHome && (
          <button
            type="button"
            onClick={onHome}
            className="h-9 rounded-[10px] border border-line bg-surface px-3 text-xs font-medium text-muted transition-[background-color,border-color,color] duration-[180ms] ease-out hover:border-line-strong hover:text-ink"
          >
            ← Home
          </button>
        )}
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-[background-color,border-color,color] duration-[180ms] ease-out hover:border-line-strong hover:text-ink"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
        </button>
      </div>

      <div className="relative z-10 mx-auto grid min-h-full max-w-6xl grid-cols-1 items-center gap-12 px-6 py-16 lg:grid-cols-[1.05fr_1fr] lg:px-8">
        {/* Left Column: Value Proposition + Pen Strokes Legend */}
        <section>
          <Logo size={42} tagline />
          <h1 className="mt-10 text-[40px] font-bold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[44px]">
            See inside your legacy system <span className="text-accent-text">before you change it.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
            Turn COBOL programs, copybooks, data stores, and JCL jobs into a confidence-scored knowledge graph—so you
            know what breaks and what the parser couldn&apos;t prove.
          </p>

          <ul className="mt-9 grid gap-5">
            <li className="flex gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-accent-text">
                <GitBranch className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <span className="block font-semibold text-ink">Trace every dependency</span>
                <span className="block text-sm text-muted">
                  Programs, copybooks, tables &amp; VSAM files, jobs and screens in one live Neo4j graph.
                </span>
              </div>
            </li>

            <li className="flex gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-accent-text">
                <ShieldQuestion className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <span className="block font-semibold text-ink">Honest about uncertainty</span>
                <span className="block text-sm text-muted">
                  Every link says whether it is certain, inferred or unresolved, with its evidence.
                </span>
                {/* Inline SVG Pen Strokes Micro-Legend */}
                <div
                  aria-label="Graph link confidence legend"
                  className="mt-2.5 inline-flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[8px] border border-line bg-surface px-3 py-1.5 text-xs text-muted"
                >
                  {PEN_STROKES.map((stroke) => (
                    <span key={stroke.label} className="inline-flex items-center gap-1.5">
                      <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden="true" className="shrink-0">
                        <line
                          x1="1"
                          y1="4"
                          x2="21"
                          y2="4"
                          stroke={stroke.colorVar}
                          strokeWidth="1.75"
                          strokeDasharray={stroke.dash}
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="font-medium text-ink">{stroke.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </li>

            <li className="flex gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-accent-text">
                <Database className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <span className="block font-semibold text-ink">Change risk, with reasons</span>
                <span className="block text-sm text-muted">
                  A 0–100 score for each program that shows exactly which six factors produced it.
                </span>
              </div>
            </li>
          </ul>
        </section>

        {/* Right Column: Front Door + Costume Rack + Hood Latch */}
        <section className="rounded-[14px] border border-line bg-surface p-7 sm:p-8" aria-labelledby="connect-title">
          {result ? (
            <Connected result={result} onDone={handleContinue} onBack={() => setResult(null)} />
          ) : (
            <>
              <h2 id="connect-title" className="text-xl font-bold text-ink">
                Connect to a graph
              </h2>
              <p className="mt-1 text-sm text-muted">
                Start with the demo database, or connect your own Neo4j database.
              </p>

              {/* Front Door Primary Action */}
              <button
                type="button"
                disabled={connect.isPending}
                onClick={() => connect.mutate({ demo: true })}
                className="mt-5 inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-[10px] py-2 border border-accent bg-accent px-5 text-[15px] font-semibold text-on-accent transition-[transform,opacity] duration-[180ms] ease-out hover:-translate-y-px hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                {connect.isPending && connect.variables?.demo ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Play className="h-4 w-4 fill-current" aria-hidden />
                )}
                <span className="flex min-w-0 flex-col items-start text-left leading-tight">
                  <span>Use the demo database</span>
                  {datasetName ? (
                    <span className="text-xs font-medium opacity-80">{datasetName}</span>
                  ) : (
                    <span aria-hidden className="mt-1 h-3 w-36 animate-pulse rounded bg-on-accent/20" />
                  )}
                </span>
              </button>

              {/* Costume Rack Persona Selector */}
              <div className="mt-5">
                <p className="mb-2 text-xs font-medium text-muted">Choose your perspective</p>
                <div role="radiogroup" aria-label="Workspace perspective" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {PERSONAS.map((p) => {
                    const active = selectedRole === p.id;
                    const Icon = p.icon;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setRole(p.id)}
                        className={`relative overflow-hidden rounded-[10px] border px-3 py-2.5 text-left transition-[background-color,border-color] duration-[180ms] ease-out ${
                          active
                            ? "border-line-strong bg-raised"
                            : "border-line bg-canvas hover:border-line-strong hover:bg-raised/60"
                        }`}
                      >
                        {active && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-accent" />}
                        <span className="flex items-center gap-1.5">
                          <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? "text-accent-text" : "text-muted"}`} aria-hidden />
                          <span className="text-[13px] font-semibold text-ink">{p.label}</span>
                        </span>
                        <span className="mt-1 block text-[11.5px] font-medium text-ink">&ldquo;{p.quote}&rdquo;</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-muted">{p.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hood Latch Toggle */}
              <div className="mt-5 border-t border-line pt-4">
                <button
                  type="button"
                  aria-expanded={hoodOpen}
                  aria-controls="custom-neo4j-latch"
                  onClick={() => setHoodOpen((open) => !open)}
                  className="flex w-full items-center justify-between rounded-[10px] border border-line bg-canvas px-3.5 py-2.5 text-left text-[13px] font-medium text-ink transition-[background-color,border-color] duration-[180ms] ease-out hover:border-line-strong hover:bg-raised"
                >
                  <span>Connect your own Neo4j database</span>
                  <ChevronDown
                    className={`h-4 w-4 text-muted transition-transform duration-[180ms] ease-out motion-reduce:transition-none ${
                      hoodOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden
                  />
                </button>

                {hoodOpen && (
                  <div id="custom-neo4j-latch" className="ll-enter mt-4">
                    <form onSubmit={submit} className="grid gap-3.5">
                      <Field
                        label="Connection URI"
                        hint={
                          <span className="inline-flex items-center gap-1">
                            {(["bolt://", "neo4j://"] as const).map((scheme) => (
                              <button
                                key={scheme}
                                type="button"
                                onClick={() => applyScheme(scheme)}
                                className={`rounded-[5px] border px-1.5 py-px font-mono text-[10.5px] transition-colors duration-[150ms] ${
                                  form.uri.toLowerCase().startsWith(scheme)
                                    ? "border-accent text-accent-text"
                                    : "border-line text-muted hover:border-line-strong hover:text-ink"
                                }`}
                              >
                                {scheme}
                              </button>
                            ))}
                          </span>
                        }
                      >
                        <input
                          className="ll-input font-mono text-[13px]"
                          value={form.uri}
                          required
                          onChange={(e) => setForm({ ...form, uri: e.target.value })}
                        />
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="User">
                          <input
                            className="ll-input text-[13px]"
                            value={form.user}
                            required
                            autoComplete="username"
                            onChange={(e) => setForm({ ...form, user: e.target.value })}
                          />
                        </Field>
                        <Field label="Database">
                          <input
                            className="ll-input text-[13px]"
                            value={form.database}
                            onChange={(e) => setForm({ ...form, database: e.target.value })}
                          />
                        </Field>
                      </div>
                      <Field label="Password">
                        <input
                          className="ll-input text-[13px]"
                          type="password"
                          value={form.password}
                          required
                          autoComplete="current-password"
                          onChange={(e) => setForm({ ...form, password: e.target.value })}
                        />
                      </Field>
                      <Button type="submit" className="w-full" disabled={connect.isPending}>
                        {connect.isPending && !connect.variables?.demo && (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        )}
                        Test and connect
                      </Button>
                    </form>

                    <p className="mt-3.5 flex items-start gap-2 text-xs text-muted">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>
                        Password is sent to the LegacyLens server only and never stored in the browser. Inside Docker,
                        the demo database is at <span className="font-mono text-ink">bolt://neo4j:7687</span>.
                      </span>
                    </p>
                  </div>
                )}
              </div>

              {connect.isError && (
                <p
                  role="alert"
                  className="mt-4 rounded-[10px] border border-danger/60 bg-danger/10 px-3.5 py-2.5 text-sm text-ink"
                >
                  {errorText(connect.error)}
                </p>
              )}
            </>
          )}

          {/* Friendly Skeleton / Actionable Server Status */}
          <ServerStatus
            health={health.data}
            isError={health.isError}
            isFetching={health.isFetching}
            error={health.error}
            onRetry={() => void health.refetch()}
          />
        </section>
      </div>
    </main>
  );
}

function ServerStatus({
  health,
  isError,
  isFetching,
  error,
  onRetry,
}: {
  health: ReturnType<typeof fetchHealth> extends Promise<infer T> ? T | undefined : never;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (isError) {
    return (
      <div
        role="status"
        className="mt-5 flex items-center justify-between gap-3 rounded-[10px] border border-danger/50 bg-danger/10 px-3.5 py-2.5 text-xs"
      >
        <span className="flex items-center gap-2 text-ink">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-danger" />
          <span>Backend offline — start Docker to run live queries</span>
        </span>
        <button
          type="button"
          onClick={onRetry}
          disabled={isFetching}
          className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors duration-[180ms] hover:border-line-strong disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
          Retry
        </button>
      </div>
    );
  }

  if (health && health.neo4j !== "reachable") {
    return (
      <div
        role="status"
        className="mt-5 flex items-center justify-between gap-3 rounded-[10px] border border-warn/50 bg-warn/10 px-3.5 py-2.5 text-xs"
      >
        <span className="flex items-center gap-2 text-ink">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-warn" />
          <span>{describeHealth(health, error)}</span>
        </span>
        <button
          type="button"
          onClick={onRetry}
          disabled={isFetching}
          className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors duration-[180ms] hover:border-line-strong disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
          Retry
        </button>
      </div>
    );
  }

  const ready = health?.neo4j === "reachable" && health.warm;
  return (
    <div
      role="status"
      className="mt-5 flex items-center gap-2 rounded-[10px] border border-line bg-canvas px-3.5 py-2.5 text-xs text-muted"
    >
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${ready ? "bg-ok" : "bg-warn"}`} />
      <span>{describeHealth(health, error)}</span>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-muted">
        <span>{label}</span>
        {hint}
      </span>
      {children}
    </label>
  );
}

function Connected({ result, onDone, onBack }: { result: ConnectResponse; onDone: () => void; onBack: () => void }) {
  const s = result.schema;
  const top = s.labels.filter((l) => !["System"].includes(l.name)).slice(0, 8);
  return (
    <div className="ll-enter">
      <div className="flex flex-wrap items-center gap-2 text-ok">
        <CheckCircle2 className="h-5 w-5" aria-hidden />
        <h2 id="connect-title" className="text-xl font-bold text-ink">
          Connected
        </h2>
        <DatasetBadge dataset={s.dataset} datasetLabel={s.datasetLabel} className="ml-auto" />
      </div>
      <p className="mt-2 text-sm text-muted">
        Database <span className="font-mono text-ink">{result.database}</span>: {fmt(s.nodeCount)} nodes,{" "}
        {fmt(s.relationshipCount)} relationships, {s.relationshipTypes.length} relationship types.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {top.map((l) => (
          <div
            key={l.name}
            className="flex items-center justify-between rounded-[10px] border border-line bg-raised px-3 py-2 text-sm"
          >
            <span className="font-mono text-[12.5px] text-ink">{l.name}</span>
            <span className="font-semibold text-ink">{fmt(l.count)}</span>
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
          Continue <ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
        <Button size="lg" onClick={onBack}>
          Change database
        </Button>
      </div>
    </div>
  );
}
