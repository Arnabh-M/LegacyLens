import {
  ArrowRight,
  CheckCircle2,
  Database,
  Eye,
  FileCheck2,
  GitBranch,
  Layers,
  Lock,
  MessageSquareText,
  Network,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";

import { tokens } from "../../theme/tokens";
import { Button } from "../ui/Button";
import { Logo } from "../ui/Logo";
import { useFocusTrap } from "../ui/useFocusTrap";
import Particles from "./Particles";
import TechText from "./TechText";

const TRANSITION_MS = 280;

const DARK_THEME_VARS: CSSProperties = Object.fromEntries(
  Object.entries(tokens).map(([key, value]) => [
    `--ll-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
    value,
  ]),
) as CSSProperties;

const TELEMETRY = [
  { value: "3,549", label: "Graph Nodes" },
  { value: "9,390", label: "Typed Links" },
  { value: "Read-Only", label: "Parameterized Cypher" },
  { value: "Zero-Secret", label: "Browser Architecture" },
];

const AUDIENCE_PILLARS = [
  {
    icon: Eye,
    title: "Two-Name Vocabulary",
    text: "Pairs plain-English business terms with exact COBOL, Copybook, DB2, and JCL identifiers.",
  },
  {
    icon: ShieldCheck,
    title: "Six-Factor Risk Scores (\"Why 78?\")",
    text: "Every 0–100 score opens into the six measurable factors behind it—never an opaque badge.",
  },
  {
    icon: CheckCircle2,
    title: "The Honesty Meter",
    text: "Marks every edge Certain, Inferred, or Unresolved with source evidence so gaps stay explicit.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    icon: Network,
    title: "Connect & Map Calmly",
    text: "Drill from 7 business domains down to COBOL paragraphs and copybook fields with a stable 150-item layout cap.",
  },
  {
    step: "02",
    icon: MessageSquareText,
    title: "Ask in Plain English",
    text: "Ask about fields like CUST-ACCT-NO and preview matched entities, confidence badges, and read-only Cypher first.",
  },
  {
    step: "03",
    icon: GitBranch,
    title: "Stream the Blast Radius",
    text: "Stream upstream (blue) and downstream (orange) hops over SSE, splitting Must Change from Include-Only retests.",
  },
  {
    step: "04",
    icon: Layers,
    title: "Switch Lenses & Export",
    text: "View the same result across Graph, Table, Matrix, Lineage, and Cards, then export an evidence-cited Markdown checklist.",
  },
];

const PRIVACY_PILLARS = [
  {
    icon: Lock,
    title: "Zero-Secret Browser",
    text: "Neo4j passwords and optional LLM keys stay on the FastAPI server—never in browser storage.",
  },
  {
    icon: ShieldCheck,
    title: "Strict Read-Only Cypher",
    text: "All queries execute via run_read with parameterized inputs, a 10s timeout, and a 300-row ceiling.",
  },
  {
    icon: Database,
    title: "Synthetic Demo Dataset",
    text: "Powered by a deterministic synthetic bank graph (--seed 42) with zero real or customer PII.",
  },
  {
    icon: Sparkles,
    title: "Optional, Grounded AI",
    text: "Runs 100% offline with deterministic explanations; when enabled, every AI sentence is verified against node IDs.",
  },
];

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

export function LandingPage({ onLaunch }: { onLaunch: () => void }) {
  const [exiting, setExiting] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleLaunch = () => {
    if (exiting) return;
    if (prefersReducedMotion()) {
      onLaunch();
      return;
    }
    setExiting(true);
    timerRef.current = window.setTimeout(() => {
      onLaunch();
    }, TRANSITION_MS);
  };

  const scrollToSection = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  };

  const scrollToTop = () => {
    scrollRootRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  return (
    <div
      ref={scrollRootRef}
      style={DARK_THEME_VARS}
      className={`relative h-full overflow-y-auto overflow-x-hidden bg-canvas text-ink transition-[opacity,transform] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        exiting ? "pointer-events-none -translate-y-2 opacity-0" : "opacity-100"
      }`}
    >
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
          lightMode={false}
        />
      </div>

      {/* Sticky Glassmorphic Navbar */}
      <header className="sticky top-0 z-20 border-b border-line/80 bg-canvas/75 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <button
            type="button"
            onClick={scrollToTop}
            aria-label="Scroll to top of LegacyLens"
            className="rounded-lg p-1 text-left transition hover:opacity-90"
          >
            <Logo size={30} />
          </button>

          <nav aria-label="Landing page sections" className="hidden items-center gap-7 text-[13.5px] font-medium text-muted md:flex">
            <a href="#about" onClick={(e) => scrollToSection(e, "about")} className="transition hover:text-ink">
              About Us
            </a>
            <a href="#how-it-works" onClick={(e) => scrollToSection(e, "how-it-works")} className="transition hover:text-ink">
              How It Works
            </a>
            <a href="#privacy" onClick={(e) => scrollToSection(e, "privacy")} className="transition hover:text-ink">
              Privacy Policy
            </a>
          </nav>

          <Button tone="primary" size="sm" onClick={handleLaunch}>
            Launch Workspace <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col items-center justify-center px-6 py-12 text-center lg:py-16">
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-text backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
            MAINFRAME KNOWLEDGE GRAPH · NEO4J + DETERMINISTIC BLAST RADIUS
          </div>

          <h1 className="sr-only">LegacyLens</h1>
          <div className="relative mx-auto mt-4 h-[200px] w-full max-w-5xl sm:h-[260px] md:h-[300px]">
            <TechText
              accentColor={tokens.techTextAccent}
              align="center"
              bounce={0.4}
              clickKick
              color={tokens.techTextInk}
              dashGap={2}
              dashLength={6}
              draggable
              fontFamily=""
              fontSize={150}
              fontWeight={600}
              guides={false}
              intro="none"
              introDuration={2}
              labels
              letterSpacing={-0.05}
              lineStyle="dashed"
              reach={200}
              reveal="letter"
              selection
              softness={0.7}
              specks={16}
              speed={1}
              strokeWidth={1.5}
              sweep
              text="LegacyLens"
            />
          </div>

          <p className="mt-2 max-w-3xl text-xl font-semibold leading-snug tracking-[-0.015em] text-ink sm:text-2xl lg:text-[28px]">
            See every COBOL dependency—and what the code can&apos;t prove.
          </p>

          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
            Confidence-scored blast radius analysis across COBOL, Copybooks, DB2, and JCL—zero hairballs, zero guesswork.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Button tone="primary" size="lg" onClick={handleLaunch}>
              Explore Live Graph <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
            <a
              href="#how-it-works"
              onClick={(e) => scrollToSection(e, "how-it-works")}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] border border-line bg-surface/80 px-5 text-[15px] font-semibold text-ink backdrop-blur-md transition hover:border-line-strong hover:bg-raised"
            >
              How It Works
            </a>
          </div>

          {/* Architectural Telemetry Strip */}
          <div className="mt-12 grid w-full max-w-5xl grid-cols-2 divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface/75 text-left backdrop-blur-md sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {TELEMETRY.map((item) => (
              <div key={item.label} className="px-5 py-4">
                <div className="font-mono text-sm font-semibold text-ink sm:text-[15px]">{item.value}</div>
                <div className="mt-0.5 text-xs text-muted">{item.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* About Us Section */}
        <section id="about" className="scroll-mt-20 border-t border-line/70 bg-surface/40 py-20 backdrop-blur-[2px]">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-6 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent-text">
                About Us · Why Mainframe Change Fails
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-ink sm:text-4xl">
                Built for the codebases nobody remembers writing.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted">
                Expanding a single field like{" "}
                <code className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[13px] text-ink">
                  CUST-ACCT-NO
                </code>{" "}
                from{" "}
                <code className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[13px] text-ink">
                  PIC 9(10)
                </code>{" "}
                to{" "}
                <code className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[13px] text-ink">
                  PIC 9(12)
                </code>{" "}
                across undocumented COBOL estates risks silent truncation, broken DB2 bindings, and overnight JCL
                failures.
              </p>
              <p className="mt-3 text-base leading-relaxed text-muted">
                LegacyLens replaces fragile text grep with a shared knowledge graph for Business Analysts, Architects,
                and Developers.
              </p>

              {/* Compact concrete field change example */}
              <div className="mt-6 rounded-[14px] border border-line bg-canvas/85 p-5 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <span className="font-mono text-xs text-muted">COPYBOOK · CUSTREC.cpy</span>
                  <span className="rounded-full border border-line bg-raised px-2.5 py-0.5 font-mono text-[11px] text-warn">
                    Blast Radius Trigger
                  </span>
                </div>
                <div className="mt-3 space-y-1.5 font-mono text-[13px]">
                  <div className="flex items-center justify-between text-muted">
                    <span>05 CUST-ACCT-NO</span>
                    <span>PIC 9(10) → PIC 9(12)</span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 text-xs">
                    <span className="rounded-md border border-line bg-surface px-2 py-1 text-info">
                      Upstream Callers &amp; Copybooks
                    </span>
                    <span className="rounded-md border border-line bg-surface px-2 py-1 text-accent-text">
                      Downstream DB2 Tables &amp; JCL Steps
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:col-span-6">
              {AUDIENCE_PILLARS.map(({ icon: Icon, title, text }) => (
                <article
                  key={title}
                  className="rounded-[14px] border border-line bg-surface/80 p-5 backdrop-blur-md transition-[border-color,background-color] duration-200 hover:border-line-strong hover:bg-surface/95"
                >
                  <div className="flex items-start gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-line bg-raised text-accent-text">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-ink">{title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="scroll-mt-20 border-t border-line/70 py-20">
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent-text">
                How It Works · Four-Step Architecture
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-ink sm:text-4xl">
                From raw mainframe estate to an evidence-cited checklist.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
              {WORKFLOW_STEPS.map(({ step, icon: Icon, title, text }) => (
                <article
                  key={step}
                  className="group rounded-[14px] border border-line bg-surface/75 p-6 backdrop-blur-md transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:bg-surface/95 motion-reduce:hover:translate-y-0"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] text-accent-text">
                      STEP {step}
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-raised text-info transition-colors group-hover:text-accent-text">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-ink">
                    {step} · {title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy Policy & Data Governance Section */}
        <section id="privacy" className="scroll-mt-20 border-t border-line/70 bg-surface/40 py-20 backdrop-blur-[2px]">
          <div className="mx-auto max-w-6xl px-6">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent-text">
                  Privacy Policy &amp; Data Governance
                </p>
                <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-ink sm:text-4xl">
                  Read-only by construction. Zero secrets in the browser.
                </h2>
                <p className="mt-3 text-base leading-relaxed text-muted">
                  Engineered for regulated estates where credentials, source code, and auditability stay strictly controlled.
                </p>
              </div>
              <Button tone="secondary" size="md" onClick={() => setPrivacyOpen(true)}>
                <FileCheck2 className="h-4 w-4 text-accent-text" aria-hidden />
                Read Full Privacy Policy
              </Button>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {PRIVACY_PILLARS.map(({ icon: Icon, title, text }) => (
                <article
                  key={title}
                  className="rounded-[14px] border border-line bg-surface/80 p-5 backdrop-blur-md"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-raised text-ok">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <h3 className="text-base font-semibold text-ink">{title}</h3>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-line bg-canvas/85 py-10 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 md:flex-row md:items-center">
          <div>
            <Logo size={26} tagline />
            <p className="mt-2 text-xs text-muted">
              © {new Date().getFullYear()} LegacyLens. Deterministic Mainframe Knowledge Graph.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-[13px] text-muted">
            <a href="#about" onClick={(e) => scrollToSection(e, "about")} className="transition hover:text-ink">
              About Us
            </a>
            <a href="#how-it-works" onClick={(e) => scrollToSection(e, "how-it-works")} className="transition hover:text-ink">
              How It Works
            </a>
            <a href="#privacy" onClick={(e) => scrollToSection(e, "privacy")} className="transition hover:text-ink">
              Privacy Policy
            </a>
            <button
              type="button"
              onClick={handleLaunch}
              className="font-semibold text-accent-text transition hover:text-ink"
            >
              Launch App →
            </button>
          </div>
        </div>
      </footer>

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}

function PrivacyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  useFocusTrap(boxRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        className="ll-panel ll-enter max-h-[85vh] w-full max-w-2xl overflow-y-auto p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-text">
              Data Governance Specification
            </p>
            <h2 id="privacy-modal-title" className="mt-1 text-xl font-bold text-ink">
              LegacyLens Privacy &amp; Security Policy
            </h2>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="Close privacy policy"
            onClick={onClose}
            className="rounded-lg border border-line bg-raised p-1.5 text-muted transition hover:border-line-strong hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-muted">
          <section>
            <h3 className="font-semibold text-ink">1. Zero-Secret Browser Architecture</h3>
            <p className="mt-1">
              Neo4j connection passwords and optional LLM API keys are transmitted strictly to the FastAPI server for
              active session use and are never persisted in <span className="font-mono text-ink">localStorage</span>,{" "}
              <span className="font-mono text-ink">sessionStorage</span>, or browser cookies. Browser storage holds
              only non-sensitive UI preferences (theme, active role, and onboarding state).
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-ink">2. Strict Read-Only Enforcement</h3>
            <p className="mt-1">
              All Neo4j queries execute exclusively through read-only transactions (
              <span className="font-mono text-ink">run_read</span>) with parameterized inputs, an explicit 10-second
              query timeout, and a hard 300-row result ceiling. LegacyLens never writes to, mutates, or deletes graph
              data in your connected database.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-ink">3. Synthetic Dataset &amp; Zero Customer PII</h3>
            <p className="mt-1">
              The bundled demonstration environment runs on a deterministic synthetic banking estate generated with{" "}
              <span className="font-mono text-ink">--seed 42</span>. No real customer records, account numbers, or
              proprietary employer mainframe source code are included or transmitted.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-ink">4. Optional, Grounded AI</h3>
            <p className="mt-1">
              LegacyLens operates 100% offline and without an external LLM API key using deterministic rule-based
              summaries and templated plain-English explanations. When an optional AI provider is configured on the
              server, every generated sentence is verified against actual graph node IDs and discarded if ungrounded.
            </p>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-line pt-4">
          <Button tone="primary" size="md" onClick={onClose}>
            Close Policy
          </Button>
        </div>
      </div>
    </div>
  );
}
