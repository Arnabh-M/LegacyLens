/** Developer details (query timings) show only with `?dev=1` in the URL (GRAPH_UI_PROMPT §8B). */
export const devMode = (): boolean =>
  typeof location !== "undefined" && new URLSearchParams(location.search).get("dev") === "1";
