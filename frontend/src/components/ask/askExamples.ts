import type { GraphNode } from "../../api/types";

export const SYNTHETIC_EXAMPLES = [
  "What is affected if CUST-ACCT-NO changes length?",
  "Which programs depend on ACCTUPD?",
  "Which business rules relate to CUST_MASTER?",
  "How does LNCALC01 reach CUST_MASTER?",
  "Which programs nobody calls?",
  "Show the riskiest programs in Loans.",
];

export const CARDDEMO_EXAMPLES = [
  "What is affected if ACCT-ID changes length?",
  "Which programs depend on CBACT01C?",
  "Which programs and business rules touch the account data?",
  "Which programs nobody calls?",
  "Show the riskiest programs in Billing.",
];

const CARDDEMO_DOMAINS = new Set([
  "AUTHORIZATION",
  "BILLING",
  "TRANSACTIONS",
  "CARD_MANAGEMENT",
  "ACCOUNT_MANAGEMENT",
]);

/** Detect CardDemo from either initial top-level Domain nodes or expanded/loaded nodes. */
export function isCardDemoGraph(nodes: Record<string, Pick<GraphNode, "id" | "label" | "name">>): boolean {
  for (const n of Object.values(nodes)) {
    const upper = n.name.toUpperCase();
    if (n.label === "Domain" && CARDDEMO_DOMAINS.has(upper)) return true;
    if (n.label === "Field" && upper === "ACCT-ID") return true;
    if ((n.label === "Program" || n.label === "Job") && (upper.startsWith("CB") || upper.startsWith("COACT") || upper.startsWith("COSGN"))) {
      return true;
    }
  }
  return false;
}

export function examplesForNodes(nodes: Record<string, Pick<GraphNode, "id" | "label" | "name">>): string[] {
  return isCardDemoGraph(nodes) ? CARDDEMO_EXAMPLES : SYNTHETIC_EXAMPLES;
}
