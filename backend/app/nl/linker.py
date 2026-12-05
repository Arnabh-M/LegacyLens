"""Entity linker (BUILD_PLAN 10.3 step 1): find the names of graph things in a question.

Every name in the graph is in one cached list (`queries.all_names`). A phrase of the question
matches a name, best first:
  1.00  exactly as written (any case), when it looks like an identifier (ACCTUPD, CUST_MASTER)
  0.95  words typed with spaces instead of separators ("cust acct no" -> CUST-ACCT-NO)
  0.92  a plain word that is a name ("Loans" -> the LOANS area)
  0.90  the same name with other separators or a plural/singular ("CUST_ACCT_NO", "loan")
  <0.85 fuzzy (rapidfuzz), only for identifier-looking words: one typo in ACCTUPDD
Longer phrases win over the words inside them. Question words ("which", "programs", "rules")
never match on their own.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field

from rapidfuzz import fuzz, process

from app.db import queries
from app.db.graphio import context_for

STOP = frozenset("""
a about after all also an and any are as at be been before between by can could data
depend depends dependent dependencies depending do does done each every field fields find for
from get gets give has have how i if in inside into is it item items its job jobs list me
module modules most my no nobody none not of on one only or our over path paths program
programs reach reaches rule rules run runs show so some table tables than that the their them
then there these they this those through to top under up upon us use used uses using via
was we were what when where which while who whom whose why will with within would you your
affected affect affects impact impacted break breaks change changes changed changing length
type rename renamed renaming delete deleted remove removed business riskiest risky risk
risks highest high call calls called caller callers relate related relates relating
copybook copybooks column columns paragraph paragraphs domain domains area areas group groups
transaction transactions batch write writes written read reads never unused dead code
orphan orphans happen happens happened governs govern apply applies more than
several multiple many shared screen step steps system pic new size longer shorter
""".split())  # noqa: SIM905 (a word list reads best as plain text)

LABEL_ORDER = ("Program", "Field", "Table", "Copybook", "Domain", "Module", "Job", "Transaction",
               "BusinessRule", "Column", "Paragraph", "Unknown", "System")
TOKEN = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9_\-]*[A-Za-z0-9])?")
MAX_CANDIDATES = 12


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def looks_like_identifier(word: str) -> bool:
    """ACCTUPD, CUST-ACCT-NO, LNCALC01, cust_acct_no: not an ordinary English word."""
    return bool(re.search(r"[0-9_\-]", word)) or (word.isupper() and len(word) >= 3)


@dataclass
class Candidate:
    id: str
    label: str
    name: str
    context: str
    score: float


@dataclass
class Mention:
    text: str
    start: int
    end: int
    candidates: list[Candidate]
    chosen: bool = False  # the user picked the first candidate

    @property
    def top(self) -> Candidate:
        return self.candidates[0]


@dataclass
class NameIndex:
    by_uid: dict[str, dict] = field(default_factory=dict)
    exact: dict[str, list[dict]] = field(default_factory=lambda: defaultdict(list))
    normed: dict[str, list[dict]] = field(default_factory=lambda: defaultdict(list))

    @classmethod
    def build(cls, rows: list[dict]) -> NameIndex:
        idx = cls()
        for r in rows:
            n = r["n"]
            name = str(n.get("name", ""))
            idx.by_uid[n["uid"]] = n
            idx.exact[name.lower()].append(n)
            idx.normed[norm(name)].append(n)
        return idx

    def candidate(self, n: dict, score: float) -> Candidate:
        return Candidate(id=n["uid"], label=n["_label"], name=str(n["name"]),
                         context=context_for(n["_label"], n), score=round(score, 3))


_cache: tuple[int, NameIndex] | None = None


async def name_index() -> NameIndex:
    """Built once per cached name list (the list itself is refreshed every 5 minutes)."""
    global _cache
    rows = await queries.all_names()
    if _cache is None or _cache[0] != id(rows):
        _cache = (id(rows), NameIndex.build(rows))
    return _cache[1]


def _rank(cands: dict[str, Candidate]) -> list[Candidate]:
    order = {lbl: i for i, lbl in enumerate(LABEL_ORDER)}
    return sorted(cands.values(),
                  key=lambda c: (-c.score, order.get(c.label, 99), c.name, c.id))[:MAX_CANDIDATES]


def _add(found: dict[str, Candidate], idx: NameIndex, rows: list[dict], score: float) -> None:
    for n in rows:
        if n["uid"] not in found or found[n["uid"]].score < score:
            found[n["uid"]] = idx.candidate(n, score)


def match_words(words: list[str], idx: NameIndex) -> list[Candidate]:
    found: dict[str, Candidate] = {}
    if len(words) == 1:
        w = words[0]
        _add(found, idx, idx.normed.get(norm(w), []), 0.9)
        if len(w) > 3:  # plural / singular: "loan" <-> LOANS
            other = w[:-1] if w.lower().endswith("s") else w + "s"
            _add(found, idx, idx.exact.get(other.lower(), []), 0.9)
        _add(found, idx, idx.exact.get(w.lower(), []),
             1.0 if looks_like_identifier(w) else 0.92)
    else:
        for sep in ("-", "_"):
            _add(found, idx, idx.exact.get(sep.join(words).lower(), []), 0.95)
        _add(found, idx, idx.normed.get(norm("".join(words)), []), 0.9)
    return _rank(found)


def fuzzy(word: str, idx: NameIndex) -> list[Candidate]:
    key = norm(word)
    if len(key) < 4:
        return []
    found: dict[str, Candidate] = {}
    for hit, ratio, _ in process.extract(key, list(idx.normed), scorer=fuzz.ratio, limit=6,
                                         score_cutoff=80):
        _add(found, idx, idx.normed[hit], 0.85 * ratio / 100)
    return _rank(found)


def link(question: str, idx: NameIndex, choices: dict[str, str] | None = None) -> list[Mention]:
    tokens = [(m.group(), m.start(), m.end()) for m in TOKEN.finditer(question)]
    used = [False] * len(tokens)
    mentions: list[Mention] = []
    for size in (4, 3, 2, 1):
        for i in range(len(tokens) - size + 1):
            span = tokens[i:i + size]
            words = [t[0] for t in span]
            # A single word must not be a question word. A phrase only matches when its joined
            # form is exactly a name, so it may contain them ("cust acct no").
            stop = [w.lower() in STOP for w in words]
            if any(used[i:i + size]) or all(w.isdigit() for w in words) or \
                    (stop[0] if size == 1 else all(stop)):
                continue
            cands = match_words(words, idx)
            if cands:
                used[i:i + size] = [True] * size
                mentions.append(Mention(question[span[0][1]:span[-1][2]], span[0][1],
                                        span[-1][2], cands))
    for i, (w, s, e) in enumerate(tokens):  # one typo in an identifier: fuzzy
        if not used[i] and w.lower() not in STOP and looks_like_identifier(w):
            cands = fuzzy(w, idx)
            if cands:
                mentions.append(Mention(w, s, e, cands))
    mentions.sort(key=lambda m: m.start)
    narrow(mentions)
    for m in mentions:
        chosen = (choices or {}).get(m.text)
        if chosen and chosen in idx.by_uid:
            pick = next((c for c in m.candidates if c.id == chosen), None) or \
                idx.candidate(idx.by_uid[chosen], 1.0)
            pick.score = 1.0
            m.candidates = [pick] + [c for c in m.candidates if c.id != chosen]
            m.chosen = True
    return mentions


def narrow(mentions: list[Mention]) -> None:
    """A paragraph or column name repeats across programs/tables. If the question also names
    the owner ("2200-READ-ACCOUNT in ACCTUPD"), keep the owner's one and drop the owner mention."""
    owners = {m.top.name: m for m in mentions if m.top.label in ("Program", "Table")}
    for m in list(mentions):
        for c in m.candidates:
            if c.label in ("Paragraph", "Column") and "." in c.id:
                owner = c.id.split(":", 1)[1].split(".", 1)[0]
                if owner in owners and owners[owner] is not m:
                    c.score = 1.0
                    m.candidates = [c] + [x for x in m.candidates if x is not c]
                    m.chosen = True  # the question itself settled which one
                    mentions.remove(owners.pop(owner))
                    break
