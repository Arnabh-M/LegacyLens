import type { GraphNode } from "../../api/types";

const n = (v: unknown) => (typeof v === "number" ? v : 0);
const s = (v: unknown) => (typeof v === "string" ? v : "");
const title = (x: string) => x.charAt(0) + x.slice(1).toLowerCase();
const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** A plain-English sentence or two about any node: what it is and why it matters. */
export function summarize(node: Pick<GraphNode, "label" | "name" | "props">): string {
  const p = node.props;
  switch (node.label) {
    case "Domain":
      return `${s(p.description) || "A business area."} It has ${plural(n(p.moduleCount), "program group")} and ${plural(n(p.programCount), "program")}; its riskiest program scores ${n(p.riskMax)}/100.`;
    case "Module":
      return `A program group in ${title(s(p.domain))} that handles ${s(p.description) || "related processing"}. It contains ${plural(n(p.programCount), "program")}.`;
    case "Program": {
      const base = s(p.summary) || `A ${s(p.type) || "COBOL"} program.`;
      const fanIn = n(p.fanIn);
      const tail = fanIn >= 10
        ? ` ${fanIn} other programs depend on it, so a change here ripples widely.`
        : ` It is called by ${plural(fanIn, "program")} and calls ${plural(n(p.fanOut), "other")}.`;
      return `${base}${tail}`;
    }
    case "Paragraph":
      return `A step inside program ${s(p.program)}, on lines ${n(p.startLine)}–${n(p.endLine)}. Programs run their steps with PERFORM.`;
    case "Copybook":
      return `A shared record layout (${s(p.file) || node.name}) that programs COPY in. Changing a field in it can affect every program that includes it.`;
    case "Field":
      return `A data item in copybook ${s(p.copybook)}, declared ${s(p.pic) || "with a PIC clause"}${n(p.length) ? ` (${n(p.length)} characters)` : ""}.`;
    case "Table": {
      const schema = s(p.schema).toUpperCase();
      if (schema === "VSAM")
        return "A VSAM dataset. Programs read and write it; check all writers before changing its record layout.";
      if (schema === "FILE")
        return "A sequential file dataset. Programs read and write it; check all writers before changing its record layout.";
      return `A data store${schema ? ` (schema ${s(p.schema)})` : ""}. Programs read and write it; check who writes it before changing its columns.`;
    }
    case "Column":
      return `Column ${node.name} of table ${s(p.table)}${s(p.type) ? `, type ${s(p.type)}` : ""}.`;
    case "BusinessRule":
      return s(p.text) || "A business rule enforced by the code.";
    case "Job":
      return `A scheduled batch job (${s(p.member) || "JCL"}) that runs ${s(p.schedule).toLowerCase() || "on a schedule"}.`;
    case "Transaction":
      return s(p.description) || "An online transaction started from a screen.";
    case "Unknown": {
      const c = Array.isArray(p.candidates) ? (p.candidates as string[]) : [];
      return `We couldn't work out what this calls: ${s(p.reason) || "the target is decided at run time"}.${c.length ? ` It could be ${c.join(" or ")}.` : ""}`;
    }
    default:
      return "The whole legacy system.";
  }
}
