import {
  BookCopy, Boxes, Briefcase, Building2, CalendarClock, CircleHelp, Columns3, FileCode2,
  MousePointerClick, Pilcrow, Scale, Table, Tag, type LucideIcon,
} from "lucide-react";

import type { NodeLabel } from "../api/types";
import type { ThemeName } from "./tokens";

export type Role = "business" | "architect" | "developer";
export type Group = "Structure" | "Data" | "Behaviour" | "Unknown";

export interface LabelMeta {
  group: Group;
  /** Okabe-Ito based, lightened for dark / darkened for light. Both reach 3:1 on the canvas. */
  color: Record<ThemeName, string>;
  icon: LucideIcon;
  /** Cytoscape node shape: shape AND colour AND icon differ, so colour is never the only cue. */
  shape: "ellipse" | "round-rectangle" | "hexagon" | "diamond" | "round-tag" | "barrel" | "star";
  plain: string; // the friendly name
  technical: string; // the exact COBOL / DB2 / graph term
  /** Base node diameter in the graph lens (px), before risk sizing. */
  size: number;
  /** Code names (ACCTUPD, CUST-ACCT-NO) are shown in monospace. */
  mono: boolean;
}

export const LABELS: Record<NodeLabel, LabelMeta> = {
  System: { group: "Structure", color: { dark: "#FFB27A", light: "#9A3F06" }, icon: Building2,
    shape: "star", plain: "Whole system", technical: "System", size: 60, mono: false },
  Domain: { group: "Structure", color: { dark: "#FF7A1A", light: "#C2500A" }, icon: Briefcase,
    shape: "ellipse", plain: "Business area", technical: "Domain", size: 64, mono: false },
  Module: { group: "Structure", color: { dark: "#F5A524", light: "#9A5A00" }, icon: Boxes,
    shape: "round-rectangle", plain: "Program group", technical: "Module", size: 50, mono: true },
  Program: { group: "Structure", color: { dark: "#FF9A4D", light: "#B4520C" }, icon: FileCode2,
    shape: "ellipse", plain: "Program", technical: "COBOL program", size: 38, mono: true },
  Paragraph: { group: "Structure", color: { dark: "#E8C547", light: "#7A6200" }, icon: Pilcrow,
    shape: "round-rectangle", plain: "Step", technical: "Paragraph", size: 28, mono: true },
  Copybook: { group: "Data", color: { dark: "#56B4E9", light: "#0A6FA8" }, icon: BookCopy,
    shape: "round-rectangle", plain: "Shared record layout", technical: "Copybook", size: 36,
    mono: true },
  Field: { group: "Data", color: { dark: "#8FD3FF", light: "#0B5F8A" }, icon: Tag,
    shape: "ellipse", plain: "Data item", technical: "Field (PIC)", size: 26, mono: true },
  Table: { group: "Data", color: { dark: "#5AB0FF", light: "#1B63BE" }, icon: Table,
    shape: "barrel", plain: "Database table", technical: "DB2 table", size: 40, mono: true },
  Column: { group: "Data", color: { dark: "#A8C8FF", light: "#2F5DA8" }, icon: Columns3,
    shape: "ellipse", plain: "Table column", technical: "DB2 column", size: 24, mono: true },
  BusinessRule: { group: "Behaviour", color: { dark: "#3DDC97", light: "#0F6B47" }, icon: Scale,
    shape: "hexagon", plain: "Business rule", technical: "Business rule", size: 32, mono: false },
  Job: { group: "Behaviour", color: { dark: "#B48CFF", light: "#6B3FC7" }, icon: CalendarClock,
    shape: "diamond", plain: "Scheduled job", technical: "Batch job (JCL)", size: 36, mono: true },
  Transaction: { group: "Behaviour", color: { dark: "#4FD1C5", light: "#0F766E" },
    icon: MousePointerClick, shape: "round-tag", plain: "Screen action",
    technical: "CICS transaction", size: 34, mono: true },
  Unknown: { group: "Unknown", color: { dark: "#FF6B6B", light: "#B42828" }, icon: CircleHelp,
    shape: "ellipse", plain: "Couldn't be worked out", technical: "Unresolved target", size: 28,
    mono: false },
};

export const LABEL_ORDER: NodeLabel[] = [
  "Domain", "Module", "Program", "Paragraph", "Copybook", "Field", "Table", "Column",
  "BusinessRule", "Job", "Transaction", "Unknown",
];

/** Which name leads depends on the role: developers see the exact term first. */
export function namesFor(label: NodeLabel, role: Role): { primary: string; secondary: string } {
  const m = LABELS[label];
  if (m.plain === m.technical) return { primary: m.plain, secondary: "" };
  return role === "developer"
    ? { primary: m.technical, secondary: m.plain }
    : { primary: m.plain, secondary: m.technical };
}

/** Domain names are stored upper-case (ACCOUNTS); business readers see "Accounts". */
export function displayName(label: NodeLabel, name: string, role: Role): string {
  // Short names are acronyms (KYC): keep them upper-case.
  if (label === "Domain" && role !== "developer" && name.length > 3)
    return name.charAt(0) + name.slice(1).toLowerCase();
  return name;
}

/** Plain-language names for relationship types, for edges, legends and neighbour lists. */
export const REL_TEXT: Record<string, { out: string; in: string }> = {
  CALLS: { out: "calls", in: "is called by" },
  READS: { out: "reads", in: "is read by" },
  WRITES: { out: "writes", in: "is written by" },
  INCLUDES: { out: "includes copybook", in: "is included by" },
  DEFINES: { out: "defines", in: "is defined in" },
  USES_FIELD: { out: "uses data item", in: "is used by" },
  HAS_COLUMN: { out: "has column", in: "is a column of" },
  MAPS_TO: { out: "is stored in", in: "stores" },
  IMPLEMENTED_IN: { out: "is implemented in", in: "implements" },
  GOVERNS: { out: "governs", in: "is governed by" },
  RUNS: { out: "runs", in: "is run by" },
  INVOKES: { out: "starts", in: "is started by" },
  DEPENDS_ON: { out: "depends on", in: "is depended on by" },
  CONTAINS: { out: "contains", in: "is part of" },
  HAS_MODULE: { out: "has group", in: "belongs to area" },
  HAS_DOMAIN: { out: "has area", in: "belongs to" },
};
