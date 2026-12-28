// One or two sentences per term, written for someone with a little COBOL or data knowledge.
// The app teaches the real terms rather than hiding them: each entry names the technical term.

export interface GlossaryEntry {
  term: string;
  aka?: string;
  text: string;
  see?: string[];
}

export const GLOSSARY: Record<string, GlossaryEntry> = {
  Domain: { term: "Domain", aka: "Business area",
    text: "A slice of the bank that a business team owns, such as Accounts or Loans. It groups the program groups (modules) that serve that area.",
    see: ["Module"] },
  Module: { term: "Module", aka: "Program group",
    text: "A set of COBOL programs that are built, owned and changed together. Modules depend on each other when their programs call each other or share tables.",
    see: ["Program", "DEPENDS_ON"] },
  Program: { term: "COBOL program", aka: "Program",
    text: "One compiled unit of COBOL code (a .cbl file). Batch programs run from scheduled jobs; online programs answer screen actions.",
    see: ["Paragraph", "CALLS", "Job"] },
  Paragraph: { term: "Paragraph", aka: "Step inside a program",
    text: "A named block of statements inside a program, such as 2200-READ-ACCOUNT. Programs run their paragraphs with PERFORM.",
    see: ["Program"] },
  Copybook: { term: "Copybook", aka: "Shared record layout",
    text: "A reusable block of field definitions that many programs COPY in. Change one field here and every program that includes it may need recompiling and retesting.",
    see: ["Field", "Impact"] },
  Field: { term: "Field", aka: "Data item",
    text: "One named data item in a record, with a PIC clause that fixes its type and size, e.g. PIC 9(10) is a 10-digit number.",
    see: ["Copybook", "Column"] },
  Table: { term: "Table / Data store", aka: "DB2 table or VSAM file",
    text: "A table or file dataset (such as a DB2 table or VSAM file). Programs READ or WRITE it; one written by many programs is a change hotspot.",
    see: ["Column"] },
  Column: { term: "Table column", aka: "Column",
    text: "One column of a table. Copybook fields are often mapped onto columns, which is how a field change reaches stored data." },
  BusinessRule: { term: "Business rule",
    text: "A policy the code enforces, such as 'balance may not go below the overdraft limit', linked to the paragraph that implements it." },
  Job: { term: "Batch job (JCL)", aka: "Scheduled job",
    text: "A job the mainframe runs on a schedule (nightly, month-end). Its JCL lists which programs run, in which order." },
  Transaction: { term: "CICS transaction", aka: "Screen action",
    text: "A short online request started from a terminal or screen, handled by CICS, which starts an online program." },
  Unknown: { term: "Unresolved target", aka: "Couldn't be worked out",
    text: "A CALL whose target is only known at run time (e.g. CALL WS-PGM-NAME). We show it instead of hiding it, with the candidates we found.",
    see: ["Confidence"] },
  CALLS: { term: "CALL", text: "One program starting another and waiting for it to finish. Static CALLs name the target; dynamic CALLs use a variable." },
  DEPENDS_ON: { term: "DEPENDS_ON",
    text: "A derived link between modules: module A depends on B if A's programs call B's, read tables B writes, or may call B dynamically. Its weight counts those reasons." },
  Confidence: { term: "Confidence",
    text: "How sure we are about a link. Certain: found directly in code. Inferred: deduced (e.g. via a shared table). Unresolved: the target couldn't be determined." },
  Risk: { term: "Change-risk score (0–100)",
    text: "How risky a program is to change: six factors (callers, programs called, call depth, rules touched, shared tables written, unresolved calls), each scaled 0–1 across all programs, then weighted 25/15/15/15/15/15.",
    see: ["FanIn"] },
  FanIn: { term: "Fan-in", text: "How many programs call this one. High fan-in means a change here ripples to many callers." },
  FanOut: { term: "Fan-out", text: "How many programs this one calls. High fan-out means it depends on many others behaving." },
  Community: { term: "Community (Louvain)",
    text: "A cluster of programs that call each other far more than they call outsiders, found by the Louvain algorithm. Often a hidden subsystem." },
  Impact: { term: "Impact analysis",
    text: "Following the graph from one item to everything that could break if it changes. For a data item (field), it follows the copybook to every program that includes it, the columns and data stores it is stored in, the rules on them and the jobs to re-test.",
    see: ["Direction", "Confidence", "Unknown"] },
  Direction: { term: "Upstream / downstream",
    text: "Upstream is what an item depends on: the programs that call it, the jobs and screens that start it, and the programs that write the tables it reads. Downstream is what it affects: the programs it calls, the tables it writes, the copybooks it includes and the rules on them." },
};
