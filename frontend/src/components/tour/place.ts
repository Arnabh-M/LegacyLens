// Where the tour card goes, given the spotlighted element. Pure (unit-tested).

export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }
export type Side = "right" | "left" | "below" | "above" | "inside" | "centre";

const GAP = 14; // between the spotlight and the card
const EDGE = 12; // from the window's edge

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/** Beside the target if there is room (right, left, below, above, in that order). A target too
 * big to sit beside (the map) gets the card inside its top-left corner; no target, the centre. */
export function placeCard(target: Rect | null, card: Size, view: Size): { x: number; y: number; side: Side } {
  if (!target || target.w <= 0 || target.h <= 0)
    return { x: Math.round((view.w - card.w) / 2), y: Math.round((view.h - card.h) / 2), side: "centre" };
  const midY = clamp(target.y + target.h / 2 - card.h / 2, EDGE, view.h - card.h - EDGE);
  const midX = clamp(target.x + target.w / 2 - card.w / 2, EDGE, view.w - card.w - EDGE);
  const fits: [Side, boolean, number, number][] = [
    ["right", target.x + target.w + GAP + card.w <= view.w - EDGE, target.x + target.w + GAP, midY],
    ["left", target.x - GAP - card.w >= EDGE, target.x - GAP - card.w, midY],
    ["below", target.y + target.h + GAP + card.h <= view.h - EDGE, midX, target.y + target.h + GAP],
    ["above", target.y - GAP - card.h >= EDGE, midX, target.y - GAP - card.h],
  ];
  const best = fits.find(([, ok]) => ok);
  if (best) return { side: best[0], x: Math.round(best[2]), y: Math.round(best[3]) };
  return {
    side: "inside",
    x: Math.round(clamp(target.x + 24, EDGE, view.w - card.w - EDGE)),
    y: Math.round(clamp(target.y + 24, EDGE, view.h - card.h - EDGE)),
  };
}

/** The spotlight hole: the target plus a little air, kept inside the window. */
export function spotlight(target: Rect, view: Size, pad = 6): Rect {
  const x = Math.max(0, target.x - pad);
  const y = Math.max(0, target.y - pad);
  return { x, y, w: Math.min(view.w, target.x + target.w + pad) - x, h: Math.min(view.h, target.y + target.h + pad) - y };
}
