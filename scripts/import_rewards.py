"""Event rewards -> public/data/rewards.json

The client only ships event text; what each choice gives is resolved on the server. uma.guide
records it by hand for Global. Support events carry the client's own story IDs and join exactly;
trainee events are matched by owner and title. GameTora fills what uma.guide lacks (gametora_events.py).
Anything unmatched stays blank.

Files are cached in data/umaguide/ under their hashed names, so a re-run downloads only changes.

    python scripts/import_rewards.py             fetch what changed, then build
    python scripts/import_rewards.py --offline   build from the cache
"""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.request
from collections import Counter, defaultdict

import gametora_events
from gamefiles import ROOT

HOST = "https://uma.guide"
CACHE = ROOT / "data" / "umaguide"
OUT = ROOT / "public" / "data"
AGENT = "Umadex/1.0 (personal reference app)"
STAT = {"speed": "sp", "stamina": "st", "power": "po", "guts": "gu", "wit": "in", "wisdom": "in"}
LONG_SHOT = 200302
# Where each kind of trainee event sits in the client's numbering, in the order uma.guide lists them.
OWN = (510, 511, 520, 524, 525, 526, 516)
AFTER_RACE = {"victory": 708, "solidshowing": 709, "defeat": 710, "nomorelosing": 711}
JAPANESE = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff]")


def fetch(path: str) -> str:
    req = urllib.request.Request(HOST + path, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(req, timeout=90) as r:
        body = r.read().decode("utf-8")
    time.sleep(0.5)
    return body


def cached(stem: str, path: str | None, offline: bool) -> str:
    have = sorted(CACHE.glob(f"{stem}.*.js"))
    if offline:
        if not have:
            raise SystemExit(f"{stem} is not cached; run without --offline once")
        return have[-1].read_text("utf-8")
    p = CACHE / path.rsplit("/", 1)[-1]
    if not p.exists():
        p.write_text(fetch(path), encoding="utf-8")
        for old in have:
            old.unlink()
        print(f"  fetched {p.name}  {p.stat().st_size / 1048576:.1f} MB")
    return p.read_text("utf-8")


def blobs(js: str) -> list:
    """Every JSON.parse(`...`) literal in a script."""
    esc = {"n": "\n", "t": "\t", "r": "\r"}
    out = []
    for m in re.finditer(r"JSON\.parse\(", js):
        q, j = js[m.end()], m.end() + 1
        while js[j] != q:
            j += 2 if js[j] == "\\" else 1
        s = re.sub(r"\\(u[0-9a-fA-F]{4}|.)", lambda k: chr(int(k[1][1:], 16)) if len(k[1]) == 5 else esc.get(k[1], k[1]), js[m.end() + 1:j], flags=re.S)
        try:
            out.append(json.loads(s))
        except ValueError:
            pass
    return out


def sources(offline: bool) -> tuple[list, list]:
    CACHE.mkdir(parents=True, exist_ok=True)
    data = rewards = None
    if not offline:
        page = fetch("/support-cards/")
        data = re.search(r"/assets/chunks/uma-data\.[\w-]+\.js", page)[0]
        app = fetch(re.search(r"/assets/app\.[\w-]+\.js", page)[0])
        rewards = "/assets/" + re.search(r"chunks/event-rewards-data\.[\w-]+\.js", app)[0]
    sup = next(b for b in blobs(cached("event-rewards-data", rewards, offline)) if isinstance(b, list) and "story_id" in b[0])
    tra = next(b for b in blobs(cached("uma-data", data, offline))
               if isinstance(b, list) and b and isinstance(b[0], dict) and "events" in b[0] and "card_id" in b[0])
    return sup, tra


# What the page draws: [code, value, detail, chance]. "sk" detail is a skill id, "se" a condition name,
# "t" plain text, "h" a condition heading and "or" the start of an alternative outcome.
class Builder:
    def __init__(self):
        self.skills = {s["id"]: s for s in json.loads((OUT / "skills.json").read_text("utf-8"))}
        self.unknown: Counter = Counter()
        self.dropped: set[int] = set()

    @staticmethod
    def join(outcomes: list[list]) -> list:
        out, seen = [], []
        for o in outcomes:
            if o and o not in seen:
                seen.append(o)
                out += ([["or"]] if out else []) + o
        return out

    # -- support cards: one field per reward
    def outcome(self, f: dict) -> list:
        g = {re.sub(r"_Option_\d+_Outcome_\d+$", "", k): v for k, v in f.items() if v not in (None, "", "FALSE")}
        rnd = str(g.get("random", ""))
        out = []

        def add(code, field):
            v = str(g[field]).strip()
            e = [code, v if v[0] in "+-" else f"+{v}"]
            out.append(e + [None, 1] if rnd == "TRUE" or field in rnd else e)

        for field, code in (("speed", "sp"), ("stamina", "st"), ("power", "po"), ("guts", "gu"), ("wit", "in"),
                            ("skill_point", "pt"), ("energy", "en"), ("max energy", "me"), ("mood", "mo")):
            if field in g:
                add(code, field)
        if "random_stat_amount" in g:
            n = str(g.get("random_stat_count", "1"))
            if n in ("1", "2", "3", "4"):
                out.append(["t", f"{n} random stat{'s' if n != '1' else ''} +{str(g['random_stat_amount']).lstrip('+')}"])
            else:
                self.unknown[f"random stat count {n}"] += 1
        ids = re.findall(r"\d{5,}", str(g.get("skill_id", "")))
        lvs = re.findall(r"\d+", str(g.get("hint_lv", ""))) or ["1"]
        for i, sid in enumerate(int(x) for x in ids):
            if sid in self.skills:
                lv = lvs[min(i, len(lvs) - 1)]  # 0 means the skill itself, not a hint
                out.append(["sg" if lv == "0" else "sk", None if lv == "0" else f"+{lv}", sid, *([1] if rnd == "TRUE" or "skill" in rnd else [])])
            else:
                self.dropped.add(sid)
        if "scenario_resource" in g:
            out.append(["t", f"Performance tokens {g['scenario_resource']}"])
        for c in filter(None, (x.strip() for x in str(g.get("condition", "")).split(","))):
            if c.startswith("Heal"):
                out.append(["t", "Heals every negative condition" if "all" in c else "Heals a negative condition"])
            elif c == "Full Energy Recovery":
                out.append(["t", "Energy fully restored"])
            else:
                out.append(["se", None, c, *([1] if rnd == "TRUE" or "condition" in rnd else [])])
        if g.get("full_energy_recovery") == "TRUE":
            out.append(["t", "Energy fully restored"])
        if "heal_status" in g:
            out.append(["t", "Heals a negative condition"])
        if "bond" in g:
            add("bo", "bond")
        if g.get("starts_date_chain") == "TRUE":
            out.append(["t", "Unlocks outings"])
        if g.get("ends_chain") == "TRUE":
            out.append(["t", "Event chain ends"])
        if out and g.get("scenario_link") == "TRUE":
            out.insert(0, ["h", "With a scenario link"])
        return out

    def support(self, r: dict) -> list:
        opts = []
        for i in range(1, 8):
            o = r.get(f"Option_{i}")
            if isinstance(o, dict):
                opts.append(self.join([self.outcome(f) for _, f in sorted(o.items())]))
        while opts and not opts[-1]:
            opts.pop()
        return opts

    # -- trainees: one line of text per reward
    def line(self, s: str) -> list | None:
        s = re.sub(r"＜[^＞]*＞", "", s).strip()
        if m := re.fullmatch(r"【(G1|G2|G3|OP)[^】]*】", s):
            return ["h", m[1]]
        if m := re.fullmatch(r"(Speed|Stamina|Power|Guts|Wit|Wisdom) ([+-][\d/+-]+)", s):
            return [STAT[m[1].lower()], m[2]]
        for name, code in (("Skill Points", "pt"), ("Energy", "en"), ("Mood", "mo"), ("All Stats", "5s"), ("Maximum Energy", "me"), ("Bond", "bo")):
            if m := re.fullmatch(name + r" ([+-][\d/+-]+)", s):
                return [code, m[1]]
        if m := re.fullmatch(r"(\d{6,}) hint \+(\d+)", s):
            sid = int(m[1])
            if sid in self.skills:
                return ["sk", f"+{m[2]}", sid]
            self.dropped.add(sid)
            return ["t", "Skill hint"]
        if m := re.fullmatch(r"Random Stat ([+-][\d/+-]+) \(x(\d)\)", s):
            return ["t", f"{m[2]} random stat{'s' if m[2] != '1' else ''} {m[1]}"]
        if m := re.fullmatch(r"Random (\d) Stats ([+-]\d+)", s):
            return ["t", f"{m[1]} random stat{'s' if m[1] != '1' else ''} {m[2]}"]
        if m := re.fullmatch(r"直前のトレーニング(?:能力|に応じたStats) ?([+-]\d+)", s):
            return ["t", f"Last trained stat {m[1]}"]
        if "」のhint" in s:
            return ["t", "Skill hint"]
        if "Energyが全回復" in s:
            return ["t", "Energy fully restored"]
        if s.startswith("固有スキルLv"):
            return ["t", "Unique skill level " + s.split("Lv")[1].strip()]
        if s == "Heal condition":
            return ["t", "Heals a negative condition"]
        if m := re.fullmatch(r"Randomly restricts (\d) trainings\.", s):
            return ["t", f"{m[1]} random facilities closed for a turn"]
        if s == "Mood↑":
            return ["mo", "+1"]
        if (m := re.fullmatch(r"(Randomly get|Get) (.+)", s)) and not JAPANESE.search(m[2]) and "status" not in m[2]:
            return ["se", None, m[2], *([1] if m[1] != "Get" else [])]
        self.unknown[re.sub(r"\d+", "#", s)] += 1
        return None

    def trainee(self, e: dict) -> list:
        opts = []
        for o in e["options"]:
            outs = []
            for text in o["outcomes"]:
                good, bad = [], []
                for ln in text.split("\n"):
                    r = self.line(ln.removeprefix("(Fail)").strip())
                    if r:
                        (bad if ln.startswith("(Fail)") else good).append(r)
                outs += [good, bad]
            opts.append(self.join(outs))
        return opts


def common(ch: int) -> dict[int, list]:
    """Events every trainee has, which follow the same rules for all of them."""
    poor, perfect = "Practice Poor", "Practice Perfect"
    hint = ["t", "Hint related to the race", None, 1]
    ls = lambda v: ["t", f"Last trained stat {v}"]
    risk = lambda a, b: ["t", f"Energy {a} or {b}"]

    def by_grade(t, energy):
        out = []
        for name, (st, pt) in zip(("G1", "G2 or G3", "OP or lower"), t):
            out += [["h", name], energy, *([["t", f"1 random stat {st}"]] if st != "+0" else []), ["pt", pt], hint]
        return out

    win = (("+10", "+45"), ("+8", "+35"), ("+5", "+30"))
    mid = (("+8", "+45"), ("+5", "+35"), ("+3", "+30"))
    low = (("+4", "+25"), ("+3", "+20"), ("+0", "+10"))
    lose = [[["mo", "+1"], ["pt", "+10"]], [["en", "-25"], ["pt", "+10"], ["sk", "+1", LONG_SHOT]]]
    return {501000000 + (ch - 1000) * 1000 + k: v for k, v in {
        711: lose,
        102: [[["en", "+30"]], [["5s", "+8"]], [["pt", "+35"]]],
        104: [[["po", "+10"]], [["gu", "+10"]]],
        708: [by_grade(win, ["en", "-15"]), by_grade(win, risk("-5", "-20"))],
        709: [by_grade(mid, ["en", "-20"]), by_grade(mid, risk("-10", "-30"))],
        710: [by_grade(low, ["en", "-25"]), by_grade(low, risk("-15", "-35"))],
        713: [[["mo", "-1"], ls("-5"), ["se", None, poor, 1]], [["mo", "-1"], ls("-10"), ["se", None, poor, 1], ["or"], ["se", None, perfect]]],
        714: [[["en", "+10"], ["mo", "-3"], ls("-10"), ["t", "2 random stats -10"], ["se", None, poor, 1]],
              [["mo", "-3"], ls("-10"), ["t", "2 random stats -10"], ["se", None, poor], ["or"], ["en", "+10"], ["se", None, perfect]]],
        715: [[["en", "-5"], ls("+5"), ["t", "Heals a negative condition", None, 1], ["t", "Director Akikawa bond +5"]], [["en", "+5"]]],
        720: [[["or", "~30"], ["5s", "+20"], ["or", "~70"], ["mo", "-2"], ["5s", "-15"], ["se", None, "Night Owl"]],
              [["or", "~45"], ["sg", None, 200352], ["sg", None, 200382], ["or", "~55"], ["en", "-20"], ["mo", "-2"]],
              [["or", "~70"], ["me", "+12"], ["en", "+40"], ["t", "Heals every negative condition"], ["or", "~30"], ["en", "-20"], ["mo", "-2"], ["se", None, poor]],
              [["or", "~85"], ["en", "+20"], ["mo", "+1"], ["se", None, "Charming"], ["or", "~15"], ["en", "-10/-20"], ["mo", "-1"], ["se", None, poor, 1]],
              [["en", "+10"]]],
    }.items()}


def main() -> int:
    offline = "--offline" in sys.argv
    print("Event rewards (uma.guide, GameTora) ...")
    raw_s, raw_t = sources(offline)
    load = lambda n: json.loads((OUT / f"{n}.json").read_text("utf-8"))
    events, supports, trainees = load("events"), load("supports"), load("trainees")
    ours = {e["id"]: e for e in events}
    b = Builder()

    found: dict[int, list] = {}
    by_rarity: dict[int, dict[int, list]] = defaultdict(dict)  # the same story can pay differently per card rarity
    for r in raw_s:
        sid = int(r["story_id"]) if str(r["story_id"] or "").isdigit() else 0
        opts = b.support(r) if sid in ours else []
        if any(opts):
            by_rarity[sid][{"R": 1, "SR": 2, "SSR": 3}.get(r["card_rarity"], 0)] = opts
    # uma.guide often keeps an older copy of a story that lacks skills or rewards. A card's own story has
    # one rarity, so its copies describe the same thing and the fullest is right.
    full = lambda o: (sum(r[0] in ("sk", "sg") for opt in o for r in opt), sum(map(len, o)))
    alt = {}
    for sid, v in by_rarity.items():
        if ours[sid]["o"] == "s":
            found[sid] = max((v[k] for k in sorted(v)), key=full)
            continue
        found[sid] = v.get(0) or v[max(v)]
        if diff := {k: o for k, o in v.items() if k and o != found[sid]}:
            alt[sid] = diff

    norm = lambda s: re.sub(r"[\W_]+", "", s).lower()
    by_card: dict[int, dict] = {}
    by_chara: dict[int, dict] = defaultdict(dict)
    for c in raw_t:
        ch = c["chara_id"]
        by_card[c["card_id"]] = {norm(e["event_name"]): e for e in c["events"] if e["options"]}
        for e in c["events"]:
            if e["options"]:
                by_chara[ch].setdefault(norm(e["event_name"]), e)
        base = 501000000 + (ch - 1000) * 1000
        for sid, v in common(ch).items():
            if sid in ours:
                found[sid] = v
        # New Year and Dance Lesson only store which stat this character gets.
        code = lambda e: STAT.get(str(e.get("stat")).lower()) or ("pt" if re.match("pt|skill", str(e.get("stat")).lower()) else None)
        for e in c["events"]:
            if e["category"] == "nyear" and code(e) and base + 101 in ours:
                found[base + 101] = [[[code(e), "+25"]], [["en", "+20"]], [["pt", "+20"]]]
        dance = [code(e) for e in sorted((e for e in c["events"] if e["category"] == "dance"), key=lambda e: e["event_order"])]
        if len(dance) == 2 and all(dance) and base + 506 in ours:
            found[base + 506] = [[[k, "+20" if k == "pt" else "+10"]] for k in dance]
    chara = {t["id"]: t["ch"] for t in trainees}
    for e in events:
        if e["o"] in ("c", "t") and e["id"] not in found:
            ch = e["k"] if e["o"] == "c" else chara.get(e["k"])
            hit = (by_card.get(e["k"], {}) if e["o"] == "t" else {}).get(norm(e["t"])) or by_chara.get(ch, {}).get(norm(e["t"]))
            opts = b.trainee(hit) if hit else []
            if any(opts):
                found[e["id"]] = opts

    # Newer trainees still have untranslated or loosely translated titles there, so their events are matched by position. That is only
    # trusted when every event in the set offers as many choices as ours does.
    size = lambda e: max((len(c[1]) for c in e.get("ch") or []), default=1)
    placed = 0
    for c in raw_t:
        first = 501000000 + (c["chara_id"] - 1000) * 1000
        foreign = {k: sorted((e for e in c["events"] if e["category"] == k and e["options"]), key=lambda e: e["event_order"]) for k in ("wchoice", "outings", "version")}
        start = 513 if c["card_id"] % 100 == 1 else 800
        titles = {norm(e["t"]) for n in OWN if (e := ours.get(first + n))}
        own = [e for e in foreign["wchoice"] if norm(e["event_name"]) not in titles]
        slots = [first + n for n in OWN if first + n in ours and first + n not in found and ours[first + n].get("ch")]
        for theirs, ids in ((own, slots), (foreign["outings"], [first + 702 + e["event_order"] for e in foreign["outings"]]),
                            (foreign["version"], [first + start + e["event_order"] for e in foreign["version"]])):
            if len(theirs) != len(ids) or any(i not in ours or size(ours[i]) != len(e["options"]) for e, i in zip(theirs, ids)):
                continue
            for e, i in zip(theirs, ids):
                if i not in found and any(opts := b.trainee(e)):
                    found[i] = opts
                    placed += 1
    # A few trainees have extra versions of the after-race events under other numbers.
    for e in events:
        if e["o"] == "c" and e["id"] not in found and norm(e["t"]) in AFTER_RACE:
            found[e["id"]] = common(e["k"])[501000000 + (e["k"] - 1000) * 1000 + AFTER_RACE[norm(e["t"])]]
        if e["t"] == "Tutorial" and e.get("ch"):
            found[e["id"]] = [[["t", "No reward"]] for _ in range(size(e))]
    # From uma.guide's Grandmasters guide: the goddess chosen before the final race.
    found[400005105] = [[["h", "Insight Lv 3 or lower"], ["sk", "+1", white], ["h", "Insight Lv 4"], ["sk", "+1", gold], ["5s", "+10"], ["pt", "+40"],
                         ["h", "Insight Lv 5"], ["sk", "+1", gold], ["sk", "+1", white], ["5s", "+10"], ["pt", "+40"],
                         ["h", "All three goddesses' levels add up to 12 or more"], ["t", "The gold skill's hint is +3"]]
                        for gold, white in ((210261, 210262), (210271, 210272), (210281, 210282))]

    names = {int(k): v for k, v in load("meta")["charas"].items()}
    extra = gametora_events.fill(found, events, gametora_events.Reader(names, set(b.skills)), offline)
    found |= extra

    by_owner = defaultdict(list)
    for e in events:
        if e["o"] in ("s", "sc"):
            by_owner[e["o"], e["k"]].append(e["id"])
    cards = {}
    for s in supports:
        c = {"ev": [], "gold": []}
        for sid in by_owner["s", s["id"]] + by_owner["sc", s["ch"]]:
            for opt in alt.get(sid, {}).get(s["r"]) or found.get(sid, []):
                for r in opt:
                    if r[0] in ("sk", "sg") and b.skills[r[2]]["ic"] % 10 != 4:  # icons ending in 4 are penalties
                        k = "gold" if b.skills[r[2]]["r"] == 2 else "ev"
                        if r[2] not in c[k]:
                            c[k].append(r[2])
        # How the gold skill is rolled: its possible hint levels, and what comes instead of it.
        for sid in by_owner["s", s["id"]]:
            for opt in found.get(sid, []):
                rolls = [[]]
                for r in opt:
                    rolls.append([]) if r[0] == "or" else rolls[-1].append(r)
                for g in c["gold"]:
                    hit = [r for roll in rolls for r in roll if r[0] == "sk" and r[2] == g]
                    if hit:
                        c.setdefault("odds", {})[g] = {
                            "lv": sorted({int(r[1]) for r in hit}),
                            "or": sorted({(r[2], int(r[1])) for roll in rolls for r in roll if r[0] == "sk" and not any(x[0] == "sk" and x[2] == g for x in roll)}),
                        }
        if c["ev"] or c["gold"]:
            cards[s["id"]] = c

    out = {"at": int(time.time()), "ev": found, "alt": alt, "cards": cards}
    (OUT / "rewards.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    choice = [e for e in events if e.get("ch")]
    own = [e for e in events if e["o"] == "s"]
    ssr = [s for s in supports if s["r"] == 3]
    print(f"  {len(found)} events with rewards; {sum(e['id'] in found for e in choice)} of {len(choice)} that offer a choice, "
          f"{sum(e['id'] in found for e in own)} of {len(own)} support card events")
    none = [f"{s['id']} {s['n']}" for s in ssr if not cards.get(s["id"], {}).get("gold")]
    print(f"  gold skill known for {len(ssr) - len(none)} of {len(ssr)} SSRs" + (f"; none for {', '.join(none)}" if none else ""))
    blank = [e for e in choice if e["id"] not in found]
    print(f"  {len(extra)} from GameTora, {sum(e['id'] in extra for e in choice)} of them with a choice")
    print(f"  {placed} matched by position; {len(blank)} choices still unknown: " + ", ".join(e["t"] for e in blank[:12]) + (" ..." if len(blank) > 12 else ""))
    if b.unknown:
        print(f"  lines not shown: {sum(b.unknown.values())} ({', '.join(k for k, _ in b.unknown.most_common(8))} ...)")
    if b.dropped:
        print(f"  hints for skills not on Global: {len(b.dropped)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
