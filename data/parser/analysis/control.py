"""Statement successors. Leaves of an arm wait for its join, never the next arm."""

from collections import defaultdict
from dataclasses import dataclass, field

from .model import Program, Statement


@dataclass
class Graph:
    successors: dict[int, list[int]] = field(default_factory=lambda: defaultdict(list))
    entries: set[int] = field(default_factory=set)
    barriers: dict[int, str] = field(default_factory=dict)


@dataclass
class Frame:
    index: int
    kind: str
    exits: list[int] = field(default_factory=list)
    alternative: bool = False
    exhaustive: bool = False


def terminates(s: Statement) -> bool:
    return (
        s.text in {"GOBACK", "STOP RUN", "EXIT PROGRAM"}
        or s.kind == "CICS XCTL"
        and s.target is not None
        and not {"NOHANDLE", "RESP", "RESP2"}.intersection(s.text.split())
        or s.text.startswith("EXEC CICS RETURN ")
    )


def build(program: Program) -> Graph:
    g = Graph()
    rows = program.statements
    if rows:
        g.entries.add(0)
    labels = {
        s.text.split()[0]: i for i, s in enumerate(rows) if s.kind in ("PARAGRAPH", "SECTION")
    }
    stack: list[Frame] = []
    pending: list[int] = []

    def connect(tails: list[int], dest: int):
        for t in dict.fromkeys(tails):
            g.successors[t].append(dest)

    def close(f: Frame, tails: list[int]) -> list[int]:
        if f.kind == "PERFORM":
            connect(tails, f.index)
            return [f.index]  # zero iterations or loop exit
        return f.exits + tails + ([] if f.exhaustive else [f.index])

    for i, s in enumerate(rows):
        k = s.kind
        w = s.text.split()
        if k in ("PERIOD", "PARAGRAPH", "SECTION") and stack:
            while stack:
                pending = close(stack.pop(), pending)
            g.barriers[i] = "implicit or unterminated scope"
        if k in ("ELSE", "WHEN"):
            expected = "IF" if k == "ELSE" else "EVALUATE"
            if stack and stack[-1].kind == expected and not stack[-1].exhaustive:
                f = stack[-1]
                # Consecutive WHEN labels select the same body.
                if f.alternative and i and rows[i - 1].kind == "WHEN":
                    pass
                else:
                    if k == "ELSE" or f.alternative:
                        f.exits.extend(pending)
                    pending = [f.index]
                f.alternative = True
                f.exhaustive = k == "ELSE" or w[1:2] == ["OTHER"]
            else:
                g.barriers[i] = "unmatched alternative"
        if k in ("END-IF", "END-EVALUATE", "END-PERFORM"):
            if stack and stack[-1].kind == k[4:]:
                pending = close(stack.pop(), pending)
            else:
                g.barriers[i] = "unmatched scope terminator"
        connect(pending, i)
        pending = [] if terminates(s) else [i]
        if k in ("IF", "EVALUATE"):
            stack.append(Frame(i, k))
        elif k == "PERFORM":
            if w[1:2] == ["UNTIL"] or (len(w) == 3 and w[1].isdigit() and w[2] == "TIMES"):
                stack.append(Frame(i, k))
            elif (
                len(w) == 1 or w[1:2] in (["VARYING"], ["WITH"]) or w[-1] == "TIMES" and len(w) == 3
            ):
                stack.append(Frame(i, k))
                g.barriers[i] = "unsupported loop controls"
            else:
                g.barriers[i] = "out-of-line or unsupported PERFORM"
                if len(w) > 1 and w[1] in labels:
                    g.entries.add(labels[w[1]])
                if "THRU" in w or "THROUGH" in w:
                    g.entries.update(labels.values())
        elif k in ("GO", "ALTER", "NEXT", "ENTRY"):
            g.entries.update(labels.values())
            g.barriers[i] = "unsupported transfer"
        elif k == "CICS XCTL" and not terminates(s):
            g.barriers[i] = "unsupported XCTL or possible exceptional continuation"
    return g
