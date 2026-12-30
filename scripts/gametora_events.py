"""Event rewards from GameTora, for events uma.guide doesn't cover.

Used by import_rewards.py. Events carry the client's own story IDs, so they join exactly, and only
IDs in the Global client are looked up. Rewards are numbers into a shared list, offset by a constant.
The offset is worked out from events uma.guide also has, and nothing is used unless the two agree.

Files are cached in data/gametora/ under their hashes.
"""

from __future__ import annotations

import json
import time
import urllib.request
from collections import Counter

from gamefiles import ROOT

HOST = "https://gametora.com/data"
CACHE = ROOT / "data" / "gametora"
AGENT = "Umadex/1.0 (personal reference app)"
SETS = ("scenario", "shared", "friend", "group", "char", "char_card", "sr", "ssr")
REWARDS = "dict/evrew"
PLAIN = {"sp", "st", "po", "gu", "in", "pt", "en", "me", "mo", "5s"}
STAFF = {9001: "Tazuna", 9002: "Director Akikawa", 9003: "Etsuko"}
TOKENS = {"da": "Dance", "pa": "Passion", "vo": "Vocal", "vi": "Visual", "mn": "Mental"}
AGREE = 0.95


def fetch(path: str) -> bytes:
    req = urllib.request.Request(f"{HOST}/{path}", headers={"User-Agent": AGENT})
    with urllib.request.urlopen(req, timeout=90) as r:
        body = r.read()
    time.sleep(0.5)
    return body


def load(offline: bool) -> tuple[list, list]:
    CACHE.mkdir(parents=True, exist_ok=True)
    manifest = {} if offline else json.loads(fetch("manifests/umamusume.json"))
    out = []
    for key in (REWARDS, *(f"training_events/{s}" for s in SETS)):
        stem = key.replace("/", "_")
        have = sorted(CACHE.glob(f"{stem}.*.json"))
        if offline:
            if not have:
                raise FileNotFoundError(f"{stem} is not cached; run without --offline once")
            p = have[-1]
        else:
            p = CACHE / f"{stem}.{manifest[key]}.json"
            if not p.exists():
                p.write_bytes(fetch(f"umamusume/{key}.{manifest[key]}.json"))
                for old in have:
                    old.unlink()
                print(f"  fetched {p.name}")
        out.append(json.loads(p.read_text("utf-8")))
    return out[0], out[1:]


def index(sets: list) -> dict[int, list]:
    """Story ID to its choices, each a list of reward numbers. The first copy is the current one."""
    out: dict[int, list] = {}

    def walk(x):
        if not isinstance(x, list):
            return
        if len(x) >= 3 and isinstance(x[0], int) and isinstance(x[1], list) and isinstance(x[2], int) and x[2] > 10**8:
            out.setdefault(x[2], [o[1] for o in x[1]])
        for y in x:
            walk(y)

    walk(sets)
    return out


def offset(rewards: list, events: dict[int, list], known: dict[int, list]) -> int | None:
    """Compare choices that give exactly one thing in both sources."""
    key = lambda r: (r[0], r[1] if len(r) > 1 else None, r[2] if r[0] == "sk" else None)
    at: dict[tuple, list] = {}
    for i, r in enumerate(rewards):
        if r and (r[0] in PLAIN or r[0] in ("sk", "bo")):
            at.setdefault(key(r), []).append(i)
    votes, n = Counter(), 0
    for sid, choices in known.items():
        for ours, theirs in zip(choices, events.get(sid, [])):
            if len(ours) == len(theirs) == 1 and ours[0][0] in (*PLAIN, "sk", "bo") and key(ours[0]) in at:
                n += 1
                votes.update({theirs[0] - i for i in at[key(ours[0])]})
    if not votes:
        return None
    best, hits = votes.most_common(1)[0]
    return best if n >= 100 and hits / n >= AGREE else None


class Reader:
    def __init__(self, names: dict[int, str], skills: set[int]):
        self.names, self.skills = names, skills

    def choice(self, items: list) -> list | None:
        """Our reward entries, or None if any part isn't understood."""
        out: list = []
        for r in items:
            code, v, x = r[0], r[1] if len(r) > 1 else None, r[2] if len(r) > 2 else None
            if code in PLAIN:
                out.append([code, v])
            elif code in ("sk", "sg"):
                if x not in self.skills:
                    return None
                out.append([code, v, x])
            elif code == "bo":
                out.append(["t", f"{STAFF[x]} Friendship {v}"] if x in STAFF else [code, v])
            elif code in TOKENS and isinstance(v, str):
                out.append(["t", f"{TOKENS[code]} {v}"])
            elif code == "fa":
                out.append(["t", f"Fans {v}"])
            elif code == "rs":
                out.append(["t", f"{x} random stat{'s' if x != 1 else ''} {v}"])
            elif code == "rr":
                out.append(["t", "Usual race rewards"])
            elif code == "rc":
                out.append(["t", "Changes the goal race"])
            elif code == "pl" and x and all(isinstance(p, int) for p in x):
                out.append(["h", "Finish 1st" if x == [1] else f"Finish {x[0]} to {x[-1]}" if len(x) > 1 else f"Finish {x[0]}"])
            elif code == "sl" and x in self.names:
                out.append(["h", f"With {self.names[x]}"])
            elif code == "nsl":
                out.append(["h", "Otherwise"])
            elif code == "di":
                out.append(["or"])
            elif code != "nl":
                return None
        return out


def fill(found: dict[int, list], events: list, reader: Reader, offline: bool) -> dict[int, list]:
    """Rewards for events missing from `found`."""
    rewards, sets = load(offline)
    theirs = index(sets)
    off = offset(rewards, theirs, found)
    if off is None:
        print("  GameTora: its rewards no longer line up with uma.guide's, so none were used")
        return {}
    out = {}
    for e in events:
        if e["id"] in found or e["id"] not in theirs:
            continue
        choices = theirs[e["id"]]
        want = {len(c[1]) for c in e.get("ch") or []}
        if want and len(choices) not in want:
            continue
        if any(not 0 <= i - off < len(rewards) or not rewards[i - off] for c in choices for i in c):
            continue
        read = [reader.choice([rewards[i - off] for i in c]) for c in choices]
        if any(r is None for r in read) or not any(read):
            continue
        # "Usual race rewards" alone says nothing on an event without a choice.
        if not want and all(r[0] in ("h", "or") or r[1] == "Usual race rewards" for c in read for r in c):
            continue
        out[e["id"]] = read
    return out
