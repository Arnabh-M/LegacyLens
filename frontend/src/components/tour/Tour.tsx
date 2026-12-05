import { AlertTriangle, ArrowLeft, ArrowRight, Compass, Loader2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { FieldImpactResult } from "../../api/types";
import { useImpact } from "../../store/impact";
import { useTour } from "../../store/tour";
import type { GraphActions } from "../graph/useGraphActions";
import { Button } from "../ui/Button";
import { useFocusTrap } from "../ui/useFocusTrap";
import { placeCard, spotlight, type Rect } from "./place";
import { STEPS, TOUR_PROGRAM, type TourCtx } from "./steps";

const CARD_W = 372;
const LIMIT_MS = 20_000;
let runs = 0;

/** The 60-second tour (D-069): a spotlight on one part of the screen and a card that says what
 * the app just did there. The app underneath is the real one, driven step by step. */
export function Tour({ actions }: { actions: GraphActions }) {
  const step = useTour((s) => s.step);
  if (step === null) return null;
  return <TourLayer step={step} actions={actions} />;
}

function TourLayer({ step, actions }: { step: number; actions: GraphActions }) {
  const s = STEPS[step]!;
  const { go, close, status, message, setStatus } = useTour();
  const card = useRef<HTMLDivElement>(null);
  const ran = useRef<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [size, setSize] = useState({ w: CARD_W, h: 220 });
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  const ctx = useCtx();
  useFocusTrap(card, true);

  // Do what the step shows (once per visit to it, even under React's double effects in dev).
  useEffect(() => {
    if (ran.current === step) return;
    ran.current = step;
    if (!s.enter) return;
    const id = ++runs; // a later step (or a new tour) makes this run's outcome stale
    setStatus("working");
    const limit = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("slow")), LIMIT_MS));
    Promise.race([s.enter(actions), limit])
      .then(() => { if (id === runs) setStatus("ready"); })
      .catch((e: unknown) => {
        if (id !== runs) return;
        const slow = e instanceof Error && e.message === "slow";
        setStatus(slow ? "slow" : "failed", slow ? "" : e instanceof Error ? e.message : "");
      });
  }, [step, s, actions, setStatus]);

  // Follow the target while it moves (drawers slide, cards fold): one cheap read per frame.
  useLayoutEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = s.target ? document.querySelector(s.target) : null;
      const r = el?.getBoundingClientRect();
      const next = r && r.width > 0 && r.height > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
      setRect((prev) => (same(prev, next) ? prev : next));
      const c = card.current;
      if (c) setSize((p) => (p.w === c.offsetWidth && p.h === c.offsetHeight ? p : { w: c.offsetWidth, h: c.offsetHeight }));
      setView((p) => (p.w === window.innerWidth && p.h === window.innerHeight ? p : { w: window.innerWidth, h: window.innerHeight }));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [s.target]);

  // Keys belong to the tour while it is open: → next, ← back, Esc ends (Enter/Space press the
  // focused button as usual). Nothing reaches the app's own shortcuts underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") return; // the focus trap (a later listener) keeps Tab inside the card
      e.stopPropagation();
      const box = card.current;
      if (box && !box.contains(document.activeElement)) { // focus wandered off: bring it back first
        e.preventDefault();
        box.querySelector<HTMLElement>("[data-primary]")?.focus();
        return;
      }
      if (e.key === "ArrowRight") { e.preventDefault(); go(step + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(step - 1); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [step, go, close]);

  const hole = rect ? spotlight(rect, view) : null;
  const pos = placeCard(hole, size, view);
  const last = step === STEPS.length - 1;
  const first = step === 0;

  return (
    <div className="fixed inset-0 z-[60]">
      {/* Clicks on the dimmed app do nothing: the tour drives it. */}
      <div className="absolute inset-0" aria-hidden />
      {hole ? (
        <div aria-hidden className="pointer-events-none absolute rounded-xl border-2 border-accent transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h, boxShadow: "0 0 0 200vmax color-mix(in srgb, var(--ll-canvas) 62%, transparent)" }} />
      ) : (
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-canvas/60" />
      )}
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"
        className="ll-panel absolute flex flex-col gap-3 p-4 transition-[left,top] duration-300 ease-out motion-reduce:transition-none"
        style={{ left: pos.x, top: pos.y, width: CARD_W, maxWidth: "calc(100vw - 24px)" }}>
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-accent-text" aria-hidden />
          <span className="text-xs font-semibold text-muted">{first ? "Tour · about 60 seconds" : `Step ${step} of ${STEPS.length - 1}`}</span>
          <button type="button" aria-label="End the tour (Esc)" title="End the tour (Esc)" onClick={close} className="ml-auto text-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div aria-live="polite">
          <h2 id="tour-title" className="text-base font-bold">{s.title}</h2>
          <p id="tour-body" className="mt-1.5 text-[13px] leading-relaxed">{s.body(ctx)}</p>
          <Status status={status} message={message} />
        </div>
        <Dots step={step} />
        <div className="flex items-center gap-2">
          {first ? (
            <Button size="sm" tone="ghost" onClick={close}>Not now</Button>
          ) : (
            <Button size="sm" tone="ghost" onClick={() => go(step - 1)}><ArrowLeft className="h-4 w-4" /> Back</Button>
          )}
          <Button key={step} size="sm" tone="primary" className="ml-auto" autoFocus data-primary onClick={() => go(step + 1)}>
            {first ? "Start the tour" : last ? "Finish" : "Next"} {!last && <ArrowRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Status({ status, message }: { status: string; message: string }) {
  if (status === "working")
    return <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Working…</p>;
  if (status === "slow")
    return <p className="mt-2 text-xs text-warn">This is taking longer than usual. You can go on; it will catch up.</p>;
  if (status === "failed")
    return <p className="mt-2 flex items-start gap-1.5 text-xs text-danger"><AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />{message || "This step didn't work."} You can go on or end the tour.</p>;
  return null;
}

function Dots({ step }: { step: number }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {STEPS.slice(1).map((x, i) => (
        <span key={x.id} className={`h-1 flex-1 rounded-full ${i < step ? "bg-accent" : "bg-raised"}`} />
      ))}
    </div>
  );
}

/** The live numbers the text quotes. */
function useCtx(): TourCtx {
  const result = useImpact((s) => s.result);
  const node = useImpact((s) => s.nodes[TOUR_PROGRAM]);
  const counts = result && "counts" in result ? (result as FieldImpactResult).counts : null;
  const risk = node?.props.riskScore;
  return { counts, risk: typeof risk === "number" ? risk : null };
}

function same(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
}
