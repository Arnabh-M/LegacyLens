import { describe, expect, it } from "vitest";

import { paramLines, tokenize } from "./cypher";

describe("tokenize", () => {
  it("marks keywords, parameters, labels, strings and comments", () => {
    const t = tokenize("// hop 1\nMATCH (t:Program {uid: $id}) RETURN 'x' AS note");
    const kinds = Object.fromEntries(t.filter((x) => x.kind !== "text").map((x) => [x.text, x.kind]));
    expect(kinds["// hop 1"]).toBe("comment");
    expect(kinds.MATCH).toBe("keyword");
    expect(kinds.RETURN).toBe("keyword");
    expect(kinds[":Program"]).toBe("label");
    expect(kinds.$id).toBe("param");
    expect(kinds["'x'"]).toBe("string");
  });

  it("keeps every character, so the panel shows exactly the query that runs", () => {
    const q = "MATCH path = (b:Program)-[:CALLS*1..3]->(t)\nWITH b, path ORDER BY length(path)";
    expect(tokenize(q).map((x) => x.text).join("")).toBe(q);
  });

  it("treats relationship alternatives as one label token", () => {
    expect(tokenize("[r:RUNS|INVOKES]").some((x) => x.kind === "label" && x.text === ":RUNS|INVOKES")).toBe(true);
  });

  it("does not colour keywords inside strings", () => {
    expect(tokenize("'MATCH me'")).toEqual([{ text: "'MATCH me'", kind: "string" }]);
  });
});

describe("paramLines", () => {
  it("lists parameters and leaves out empty and internal ones", () => {
    expect(paramLines({ id: "Program:ACCTUPD", depth: 3, newPic: "", scope: null, _ms: 12 }))
      .toEqual(['$id = "Program:ACCTUPD"', "$depth = 3"]);
  });
});
