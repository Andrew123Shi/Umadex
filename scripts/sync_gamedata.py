"""Umadex sync: installed Global client -> public/data/*.json + public/assets/**/*.webp

Reads the game folders, never writes to them, and never touches the network.
Images and stories are cached by asset hash, so re-running after a patch is quick.

    python scripts/sync_gamedata.py            full sync
    python scripts/sync_gamedata.py --data     catalog JSON only
"""

from __future__ import annotations

import io
import json
import re
import shutil
import sqlite3
import sys
import time
import zlib
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from gamefiles import RAW, ROOT, data_root, load_bundle, open_meta, parse_story, story_asset_name

OUT = ROOT / "public" / "data"
ASSETS = ROOT / "public" / "assets"
STATE = ROOT / "data" / "sync_state.json"
STORY_CACHE = ROOT / "data" / "stories.json"
STORY_PARSER = 2  # bump when choices_from() changes
GLOBAL_LAUNCH = 1750800000  # late June 2025; earlier gacha rows are leftovers
FAR_FUTURE = 2_000_000_000  # 2033+: the client's "no Global date yet" placeholder

STATS = ("speed", "stamina", "pow", "guts", "wiz")
APTS = ("ground_turf", "ground_dirt", "distance_short", "distance_mile", "distance_middle", "distance_long",
        "running_style_nige", "running_style_senko", "running_style_sashi", "running_style_oikomi")
TRAIN = {101: 0, 105: 1, 102: 2, 103: 3, 106: 4}  # training command -> stat index
CAMP = {601: 0, 602: 1, 603: 2, 604: 3, 605: 4}
GRADES = {100: "G1", 200: "G2", 300: "G3", 400: "OP", 700: "Pre-OP"}


def clean(s: str | None) -> str:
    s = (s or "").replace("<n>", "\n").replace("\\n", "\n")
    return re.sub(r"<[^>]+>", "", s).strip()


def one_line(s: str | None) -> str:
    return re.sub(r"\s*\n\s*", " ", clean(s))


# --------------------------------------------------------------------------- catalog


class Catalog:
    def __init__(self, path: Path):
        self.con = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
        self.con.row_factory = sqlite3.Row
        self.text: dict[int, dict[int, str]] = defaultdict(dict)
        for c, i, t in self.con.execute('SELECT category, "index", text FROM text_data'):
            self.text[c][i] = t
        self.excluded: list[str] = []

    def rows(self, sql: str, *a):
        return self.con.execute(sql, a).fetchall()

    def t(self, cat: int, idx: int, default: str = "") -> str:
        return self.text[cat].get(idx, default)

    # -- skills
    def skills(self) -> list[dict]:
        cost = {r["id"]: r["need_skill_point"] for r in self.rows("SELECT * FROM single_mode_skill_need_point")}
        out = []
        for r in self.rows("SELECT * FROM skill_data ORDER BY disp_order, id"):
            triggers = []
            for a in (1, 2):
                effects = []
                for b in (1, 2, 3):
                    kind = r[f"ability_type_{a}_{b}"]
                    if kind:
                        effects.append({
                            "t": kind,
                            "v": r[f"float_ability_value_{a}_{b}"] / 10000,
                            "tg": r[f"target_type_{a}_{b}"],
                            "tv": r[f"target_value_{a}_{b}"],
                            "u": r[f"ability_value_usage_{a}_{b}"],
                        })
                if effects:
                    triggers.append({
                        "pre": r[f"precondition_{a}"] or "",
                        "if": r[f"condition_{a}"] or "",
                        "dur": r[f"float_ability_time_{a}"] / 10000,
                        "cd": r[f"float_cooldown_time_{a}"] / 10000,
                        "du": r[f"ability_time_usage_{a}"],
                        "fx": effects,
                    })
            out.append({
                "id": r["id"], "n": one_line(self.t(47, r["id"])), "d": one_line(self.t(48, r["id"])),
                "r": r["rarity"], "g": r["group_id"], "gr": r["group_rate"], "ic": r["icon_id"],
                "tags": [int(x) for x in str(r["tag_id"]).split("/") if x and x != "0"],
                "score": r["grade_value"], "sp": cost.get(r["id"]), "from": r["unique_skill_id_1"] or None,
                "gen": bool(r["is_general_skill"]), "tr": triggers,
            })
        return out

    # -- support cards
    def supports(self) -> list[dict]:
        effects, uniques, hints = defaultdict(list), {}, defaultdict(lambda: {"skills": [], "stats": []})
        for r in self.rows("SELECT * FROM support_card_effect_table"):
            effects[r["id"]].append([r["type"], *list(r)[2:]])
        for r in self.rows("SELECT * FROM support_card_unique_effect"):
            v = list(r)
            uniques[r["id"]] = {"lv": r["lv"], "fx": [p for p in (v[2:8], v[8:14]) if p[0]]}
        for r in self.rows("SELECT * FROM single_mode_hint_gain ORDER BY support_card_id, hint_group, id"):
            h = hints[r["support_card_id"]]
            if r["hint_gain_type"] == 0:
                if r["hint_value_1"] not in h["skills"]:
                    h["skills"].append(r["hint_value_1"])
            else:
                h["stats"].append([r["hint_value_1"], r["hint_value_2"]])
        groups = defaultdict(list)
        for r in self.rows("SELECT * FROM support_card_group"):
            groups[r["support_card_id"]].append(r["chara_id"])
        out = []
        for r in self.rows("SELECT * FROM support_card_data ORDER BY id"):
            cid = r["id"]
            if r["start_date"] > FAR_FUTURE:
                self.excluded.append(f"support {cid} {one_line(self.t(75, cid))}: no Global date")
                continue
            kind = {2: 5, 3: 6}.get(r["support_card_type"], TRAIN.get(r["command_id"], 5))
            u = uniques.get(r["unique_effect_id"])
            out.append({
                "id": cid, "ch": r["chara_id"], "n": self.t(77, cid) or self.t(170, r["chara_id"]),
                "ep": one_line(self.t(76, cid)).strip("[]"), "r": r["rarity"], "k": kind,
                "fx": effects.get(r["effect_table_id"], []),
                "uq": {**u, "n": one_line(self.t(150, cid)), "d": one_line(self.t(155, cid))} if u else None,
                "hs": hints[cid]["skills"], "hst": hints[cid]["stats"],
                "at": max(r["start_date"], GLOBAL_LAUNCH), "grp": groups.get(cid, []),
            })
        return out

    # -- trainees
    def trainees(self, stands: set[str]) -> list[dict]:
        sets = {r["id"]: [r[f"skill_id{i}"] for i in range(1, 21) if r[f"skill_id{i}"]]
                for r in self.rows("SELECT * FROM skill_set")}
        avail = defaultdict(list)
        for r in self.rows("SELECT * FROM available_skill_set ORDER BY id"):
            avail[r["available_skill_set_id"]].append((r["need_rank"], r["skill_id"]))
        conds = defaultdict(lambda: defaultdict(list))
        for r in self.rows("SELECT * FROM skill_upgrade_condition ORDER BY description_id, num, sub_num"):
            conds[r["description_id"]][r["num"]].append(one_line(self.t(290, r["id"])))
        evo = defaultdict(list)
        for r in self.rows("SELECT * FROM skill_upgrade_description ORDER BY id"):
            evo[r["card_id"]].append((r["rank"], r["skill_id"], [c for c in conds[r["id"]].values()]))
        dates = dict(self.con.execute(
            "SELECT a.card_id, MIN(g.start_date) FROM gacha_available a JOIN gacha_data g ON g.id = a.gacha_id "
            "WHERE a.card_type = 1 AND g.start_date >= ? GROUP BY a.card_id", (GLOBAL_LAUNCH,)).fetchall())
        stars = defaultdict(list)
        for r in self.rows("SELECT * FROM card_rarity_data ORDER BY card_id, rarity"):
            stars[r["card_id"]].append(r)
        charas = {r["id"]: r for r in self.rows("SELECT * FROM chara_data")}
        goals = self.objectives()
        out = []
        for c in self.rows("SELECT * FROM card_data ORDER BY id"):
            cid, ch = c["id"], c["chara_id"]
            if cid not in dates or not stars[cid]:
                self.excluded.append(f"trainee {cid} {one_line(self.t(4, cid))}: never on a Global banner")
                continue
            pool = avail[c["available_skill_set_id"]]
            by_rank = {rank: s for rank, s in pool if rank}
            top = stars[cid][-1]
            out.append({
                "id": cid, "ch": ch, "n": self.t(170, ch), "ep": one_line(self.t(5, cid)).strip("[]"),
                "va": self.t(7, ch), "bd": self.t(157, ch), "r": c["default_rarity"], "style": c["running_style"],
                "grow": [c[f"talent_{s}"] for s in STATS],
                "stars": [{"r": r["rarity"], "s": [r[s] for s in STATS], "u": (sets.get(r["skill_set"]) or [None])[0]}
                          for r in stars[cid]],
                "apt": [top[f"proper_{a}"] for a in APTS],
                "innate": [s for rank, s in pool if not rank],
                "awaken": [[rank, s] for rank, s in pool if rank],
                "evo": [{"rank": rk, "s": s, "base": by_rank.get(rk), "if": cs} for rk, s, cs in evo[cid]],
                "goals": goals.get(ch, []), "at": max(dates[cid], charas[ch]["start_date"], GLOBAL_LAUNCH),
                # Art follows the dress, not the card: 100102 wears dress 100130, 100103 wears 100102.
                "dress": top["race_dress_id"], "stand": f"{ch}_{top['race_dress_id']}" in stands,
            })
        return out

    def objectives(self) -> dict[int, list[dict]]:
        prog = {r["pid"]: r for r in self.rows(
            "SELECT p.id pid, r.id rid, r.grade, r.course_set, i.id iid FROM single_mode_program p "
            "JOIN race_instance i ON i.id = p.race_instance_id JOIN race r ON r.id = i.race_id")}
        by_set = defaultdict(list)
        for r in self.rows("SELECT * FROM single_mode_route_race WHERE scenario_group_id = 100 ORDER BY race_set_id, sort_id"):
            g = {"turn": r["turn"], "k": r["condition_type"], "v": r["condition_value_1"]}
            if r["condition_type"] == 1:
                p = prog.get(r["condition_id"])
                if not p:
                    continue
                g |= {"race": one_line(self.t(28, p["iid"]) or self.t(32, p["rid"])), "gr": p["grade"], "co": p["course_set"]}
            elif r["condition_type"] == 2:
                g |= {"gr": r["condition_id"], "c": r["condition_value_2"]}
            elif r["condition_type"] != 3:
                continue
            if g not in by_set[r["race_set_id"]]:
                by_set[r["race_set_id"]].append(g)
        return {r["chara_id"]: by_set[r["race_set_id"]]
                for r in self.rows("SELECT * FROM single_mode_route WHERE scenario_id = 0 ORDER BY priority DESC")
                if r["chara_id"]}

    # -- scenarios and training
    def scenarios(self) -> dict:
        out = []
        fx = defaultdict(lambda: defaultdict(dict))
        for r in self.rows("SELECT * FROM single_mode_training_effect WHERE result_state = 2"):
            if r["command_id"] in TRAIN or r["command_id"] in CAMP:
                fx[r["scenario_id"]][r["command_id"]][r["target_type"]] = r["effect_value"]
        fail = defaultdict(dict)
        for r in self.rows("SELECT * FROM single_mode_training WHERE command_id IN (101,102,103,105,106)"):
            fail[TRAIN[r["command_id"]]][r["command_level"]] = r["failure_rate"] / 10

        def gains(e: dict) -> list[int]:
            return [e.get(k, 0) for k in (1, 2, 3, 4, 5, 30, 10)]  # five stats, skill points, energy

        # The client only holds Lv1 and Lv5. The steps between are published values, used while both ends still agree.
        steps = json.loads((ROOT / "scripts" / "facility_levels.json").read_text("utf-8"))
        now = time.time()
        for r in self.rows("SELECT * FROM single_mode_scenario ORDER BY sort_id"):
            s = r["id"]
            lv1 = [None] * 5
            lv5 = [None] * 5
            for cmd, i in TRAIN.items():
                lv1[i] = gains(fx[s][cmd])
            for cmd, i in CAMP.items():
                lv5[i] = gains(fx[s][cmd])
            known = steps.get(str(s))
            if known and (known["levels"][0] != lv1 or known["levels"][4] != lv5):
                self.excluded.append(f"facility levels 2-4 for scenario {s}: the game changed Lv1 or Lv5, update facility_levels.json")
                known = None
            out.append({
                "id": s, "n": self.t(237, s), "full": one_line(self.t(119, s)), "d": one_line(self.t(120, s)),
                "caps": [1200 + r[f"max_{k}"] for k in STATS], "lv": known["levels"] if known else [lv1, None, None, None, lv5], "red": (known or {}).get("red"),
                "at": max(r["start_date"], GLOBAL_LAUNCH), "live": r["start_date"] <= now,
            })
        return {"list": out, "fail": [[fail[i][lv] for lv in range(1, 6)] for i in range(5)]}

    # -- affinity: every relation group a pair or trio of characters can share
    def affinity(self, chara_ids: set[int]) -> dict:
        members = defaultdict(list)
        for r in self.rows("SELECT * FROM succession_relation_member"):
            if r["chara_id"] in chara_ids:
                members[r["relation_type"]].append(r["chara_id"])
        groups = [[r["relation_point"], members[r["relation_type"]]]
                  for r in self.rows("SELECT * FROM succession_relation") if len(members[r["relation_type"]]) > 1]
        ranks = [[r["rank_value_min"], r["rank_value_max"]] for r in self.rows("SELECT * FROM succession_relation_rank")]
        return {"groups": groups, "ranks": ranks}

    # -- race calendar
    def races(self) -> list[dict]:
        by_place = defaultdict(list)
        for r in self.rows('SELECT * FROM single_mode_fan_count WHERE "order" <= 5 ORDER BY fan_set_id, "order"'):
            by_place[r["fan_set_id"]].append(r["fan_count"])
        out, seen = [], set()
        for r in self.rows(
            "SELECT p.*, r.id rid, r.grade, r.course_set, r.entry_num, i.time, i.id iid FROM single_mode_program p "
            "JOIN race_instance i ON i.id = p.race_instance_id JOIN race r ON r.id = i.race_id "
            "WHERE p.base_program_id = 0 AND r.grade IN (100, 200, 300, 400) ORDER BY p.month, p.half, r.grade, p.id"):
            key = (r["iid"], r["race_permission"], r["month"], r["half"])
            if key in seen or not r["month"] or r["id"] > 9999:
                continue
            seen.add(key)
            out.append({
                "id": r["id"], "n": one_line(self.t(28, r["iid"]) or self.t(32, r["rid"])), "gr": r["grade"],
                "co": r["course_set"], "m": r["month"], "h": r["half"], "p": r["race_permission"],
                "need": r["need_fan_count"], "fans": (by_place.get(r["fan_set_id"]) or [0])[0], "f": bool(r["filly_only_flag"]),
                "e": r["entry_num"], "tm": r["time"], "fp": by_place.get(r["fan_set_id"], []),
            })
        return out

    # -- events
    def events(self, choices: dict[str, list]) -> list[dict]:
        out, seen = [], set()
        for r in self.rows("SELECT * FROM single_mode_story_data ORDER BY story_id"):
            sid = r["story_id"]
            title = one_line(self.t(181, sid))
            if not title or sid in seen:
                continue
            seen.add(sid)
            e = {"id": sid, "t": title, "c": r["event_category"]}
            if r["support_card_id"]:
                e |= {"o": "s", "k": r["support_card_id"]}
            elif r["support_chara_id"]:
                e |= {"o": "sc", "k": r["support_chara_id"]}
            elif r["card_id"]:
                e |= {"o": "t", "k": r["card_id"]}
            elif r["card_chara_id"] or 501000000 <= sid < 502000000:
                e |= {"o": "c", "k": r["card_chara_id"] or 1000 + sid // 1000 % 1000}
            else:
                sc = r["gallery_main_scenario"] or (sid // 1000 % 10 if 400001000 <= sid < 400006000 else 0)
                e |= {"o": "n", "k": sc}
            if r["show_progress_1"]:
                e["p"] = [r["show_progress_1"], r["show_progress_2"]]
            ch = choices.get(str(sid))
            if ch:
                e["ch"] = ch
            out.append(e)
        return out

    # -- courses
    def courses(self, geometry: dict[str, dict]) -> list[dict]:
        status = {r["course_set_status_id"]: [x for x in (r["target_status_1"], r["target_status_2"]) if x]
                  for r in self.rows("SELECT * FROM race_course_set_status")}
        out = []
        for r in self.rows("SELECT * FROM race_course_set ORDER BY race_track_id, ground, distance, id"):
            g = geometry.get(str(r["id"]))
            if not g:
                continue
            out.append({
                "id": r["id"], "tr": r["race_track_id"], "tn": self.t(35, r["race_track_id"]), "d": r["distance"],
                "gd": r["ground"], "io": r["inout"], "turn": r["turn"], "st": status.get(r["course_set_status_id"], []),
                "tmin": r["finish_time_min"] / 10000, "tmax": r["finish_time_max"] / 10000, **g,
            })
        return out


# --------------------------------------------------------------------------- bundle workers

_DAT: Path | None = None


def _init(dat: str):
    global _DAT
    _DAT = Path(dat)


def choices_from(story: dict) -> list:
    """Real decisions only: [[prompt, [option, ...]], ...]. Drops flavour lines with one option
    and merges the duplicate rows the client keeps per trainer gender."""
    out, prompt = [], ""
    for ln in story["lines"]:
        opts, targets = [], set()
        for c in ln["ChoiceDataList"] or []:
            text = one_line(c["Text"])
            if text and (text, c["NextBlock"]) not in targets:
                targets.add((text, c["NextBlock"]))
                if text not in opts:
                    opts.append(text)
        if ln["Text"]:
            prompt = one_line(ln["Text"])
        if len(opts) > 1 and len({n for _, n in targets}) > 1:
            entry = [prompt, opts]
            if all(opts != o for _, o in out):
                out.append(entry)
    return out


def story_job(a):
    sid, h, e = a
    env = load_bundle(_DAT, h, e)
    if env is None:
        return sid, h, None
    try:
        return sid, h, choices_from(parse_story(env))
    except Exception as exc:
        return sid, h, f"{type(exc).__name__}: {exc}"


def course_job(a):
    cid, h, e = a
    env = load_bundle(_DAT, h, e)
    if env is None:
        return cid, None
    for o in env.objects:
        if o.type.name != "MonoBehaviour":
            continue
        t = o.read_typetree()
        if "courseParams" not in t:
            continue
        g = {"corners": [], "straights": [], "slopes": []}
        start = None
        for ev in t["courseParams"]:
            v, d = ev["_values"], round(ev["_distance"], 1)
            if ev["_paramType"] == 0:
                g["corners"].append([d, round(v[1], 1)])
            elif ev["_paramType"] == 2:
                if v[0] == 1:
                    start = (d, v[1])
                elif start:
                    g["straights"].append([start[0], d, start[1]])
                    start = None
            elif ev["_paramType"] == 11:
                g["slopes"].append([d, round(v[1], 1), round(v[0] / 10000, 2)])
        for k in g:
            g[k].sort()
        return cid, g
    return cid, None


def image_job(a):
    """(meta name, hash, key, [(sprite name or None, output, size, lossless)])"""
    n, h, e, tex, outs = a
    import UnityPy
    env = UnityPy.Environment()
    from gamefiles import read_bundle
    blob = read_bundle(_DAT, h, e)
    if blob is None:
        return n, h, False, "bundle not downloaded"
    env.load_file(blob, name="main")
    if tex:
        tb = read_bundle(_DAT, *tex)
        if tb:
            env.load_file(tb, name="tex")
    try:
        wanted = defaultdict(list)
        for s, o, m, ll in outs:
            wanted[s].append((o, m, ll))
        stem = n.rsplit("/", 1)[-1]
        found = set()
        # A few bundles name their only texture differently from the asset itself.
        only = sum(o.type.name == "Texture2D" for o in env.objects) == 1
        for o in env.objects:
            tn = o.type.name
            if None in wanted and tn == "Texture2D":
                t = o.read()
                if t.m_Name != stem and not only:
                    continue
                key = None
            elif tn == "Sprite" and None not in wanted:
                t = o.read()
                if t.m_Name not in wanted:
                    continue
                key = t.m_Name
            else:
                continue
            full = t.image.convert("RGBA")
            for out, size, ll in wanted[key]:
                im = full
                if size and len(size) == 3:  # keep only the top part
                    im = im.crop((0, 0, im.width, round(im.height * size[2])))
                if size and size[1]:
                    im = im.resize(size[:2], 1)
                elif size and max(im.size) > size[0]:
                    im = im.copy()
                    im.thumbnail((size[0], size[0]), 1)
                if im.getchannel("A").getextrema() == (255, 255):
                    im = im.convert("RGB")
                dest = ASSETS / out
                dest.parent.mkdir(parents=True, exist_ok=True)
                buf = io.BytesIO()
                im.save(buf, "WEBP", **({"lossless": True} if ll else {"quality": 86, "method": 5}))
                dest.write_bytes(buf.getvalue())
            found.add(key)
        missing = set(wanted) - found
        return n, h, not missing, f"sprites not found: {missing}" if missing else ""
    except Exception as exc:
        return n, h, False, f"{type(exc).__name__}: {exc}"


# --------------------------------------------------------------------------- image list

UI_SPRITES = {
    "common": {
        **{f"utx_ico_obtain_0{i}": f"ui/type_{i}" for i in range(7)},
        **{f"utx_ico_rarity_0{i}": f"ui/rarity_{i + 1}" for i in range(3)},
        **{f"utx_ico_statusrank_0{i}": f"ui/apt_{i + 1}" for i in range(8)},
        **{f"utx_txt_grade_ribbon_0{i}": f"ui/ribbon_{i}" for i in range(8)},
        **{f"utx_ico_weather_0{i}": f"ui/weather_{i + 1}" for i in range(4)},
        "utx_ico_limit_00": "ui/lb_0", "utx_ico_limit_01": "ui/lb_1",
        "utx_ico_strong_star_00": "ui/star_0", "utx_ico_strong_star_01": "ui/star_1",
    },
    "statusrank": {f"utx_ico_statusrank_{i:02d}": f"ui/rank_{i}" for i in range(98)},
}


# The client stores most art in square textures and stretches it back on screen. A size is (longest side, 0),
# (width, height) to undo that stretch, or (width, height, share) to also drop the faded bottom.
ICON = (10, 11)


def image_plan(index, skills, supports, trainees, courses, scenarios):
    solo, atlas = defaultdict(list), []

    def add(n, out, size=None, ll=False):
        solo[n].append((None, out + ".webp", (size, 0) if isinstance(size, int) else size, ll))

    def icon(n, out, w):
        add(n, out, (w, w * ICON[1] // ICON[0]))

    for i in sorted({s["ic"] for s in skills}):
        add(f"outgame/skillicon/utx_ico_skill_{i}", f"skill/{i}", 96, True)
    for s in supports:
        add(f"supportcard/support{s['id']}/tex_support_card_{s['id']}", f"support/full/{s['id']}", (768, 1024))
        add(f"supportcard/support{s['id']}/support_thumb_{s['id']}", f"support/card/{s['id']}", (300, 400))
        add(f"supportcard/support{s['id']}/support_card_s_{s['id']}", f"support/{s['id']}", 256)
    for c in sorted({t["ch"] for t in trainees} | {s["ch"] for s in supports}):
        icon(f"chara/chr{c}/chr_icon_{c}", f"chara/{c}", 120)
    for t in trainees:
        stem = f"chara/chr{t['ch']}/chr_icon_{t['ch']}_{t['dress']}"
        icon(f"{stem}_02" if f"{stem}_02" in index else f"{stem}_01", f"trainee/{t['id']}", 200)
        if t["stand"]:
            add(f"chara/chr{t['ch']}/chara_stand_{t['ch']}_{t['dress']}", f"stand/{t['id']}", 512)
            add(f"chara/chr{t['ch']}/chara_stand_{t['ch']}_{t['dress']}", f"stand/s/{t['id']}", 256)
    for tr in sorted({c["tr"] for c in courses}):
        add(f"race/racetrack/race_track_courseimage_{tr}", f"track/{tr}", (960, 518, 0.81))
    for s in scenarios["list"]:
        add(f"single/banner/bnr_ico_{s['id']:03d}", f"scenario/{s['id']}", None, True)
        add(f"single/banner/bnr_chara_big_{s['id']:03d}", f"scenario/art_{s['id']}", 640)
    for i in range(5):
        add(f"uianimation/flash/singlemode/statusicon/utx_ico_supportcharastatus_0{i}", f"ui/stat_{i}", 96, True)
        add(f"uianimation/flash/singlemode/statusicon/utx_ico_motivation_l_0{i}", f"ui/mood_{i}", None, True)
    add("uianimation/flash/singlemode/statusicon/utx_ico_skillpt_l_00", "ui/stat_5", 96, True)
    for a, sprites in UI_SPRITES.items():
        atlas.append((f"atlas/{a}/{a}", f"atlas/{a}/{a}_tex", [(k, v + ".webp", None, True) for k, v in sprites.items()]))
    return solo, atlas


# --------------------------------------------------------------------------- main


def stamp(h: str, outs: list) -> str:
    """Asset hash plus how it is written, so changing a size regenerates just those images."""
    return f"{h}:{zlib.crc32(repr(outs).encode()):x}"


def dump(name: str, obj) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    (OUT / f"{name}.json").write_text(s, encoding="utf-8")
    print(f"  {name}.json  {len(s) / 1024:,.0f} KB")


def ids(rows) -> dict[int, str]:
    return {r["id"]: f"{r['n']} ({r['ep']})" if r.get("ep") else r["n"] for r in rows}


def main() -> int:
    t0 = time.time()
    data_only = "--data" in sys.argv
    src = data_root()
    RAW.mkdir(parents=True, exist_ok=True)
    print("Copying master.mdb and meta ...")
    shutil.copy2(src / "master" / "master.mdb", RAW / "master.mdb")
    shutil.copy2(src / "meta", RAW / "meta")
    meta = open_meta(RAW / "meta")
    dat = src / "dat"
    index = {n: (h, e or 0) for n, h, e in meta.execute(
        "SELECT n, h, e FROM a WHERE n LIKE 'chara/%' OR n LIKE 'supportcard/%' OR n LIKE 'outgame/skillicon/%' "
        "OR n LIKE 'atlas/%' OR n LIKE 'single/banner/%' OR n LIKE 'race/racetrack/%' OR n LIKE 'race/courseeventparam/%' "
        "OR n LIKE 'uianimation/flash/singlemode/statusicon/%' OR n LIKE 'story/data/%/storytimeline_%'")}
    cat = Catalog(RAW / "master.mdb")
    state = json.loads(STATE.read_text("utf-8")) if STATE.exists() else {"images": {}}
    before = {k: {x["id"] for x in json.loads((OUT / f"{k}.json").read_text("utf-8"))}
              for k in ("skills", "supports", "trainees") if (OUT / f"{k}.json").exists()}
    problems: list[str] = []

    with ProcessPoolExecutor(initializer=_init, initargs=(str(dat),)) as pool:
        print("Courses ...")
        jobs = []
        for r in cat.rows("SELECT id FROM race_course_set"):
            a = index.get(f"race/courseeventparam/{r['id']}/pfb_prm_race{r['id']}")
            jobs.append((r["id"], *a)) if a else problems.append(f"course {r['id']}: not in meta")
        geometry = {}
        for cid, g in pool.map(course_job, jobs, chunksize=8):
            if g:
                geometry[str(cid)] = g
            else:
                problems.append(f"course {cid}: no geometry")

        print("Event choices ...")
        cache = json.loads(STORY_CACHE.read_text("utf-8")) if STORY_CACHE.exists() else {}
        if cache.get("v") != STORY_PARSER:
            cache = {"v": STORY_PARSER, "s": {}}
        stories, jobs = cache["s"], []
        for r in cat.rows("SELECT DISTINCT story_id FROM single_mode_story_data"):
            sid = r["story_id"]
            a = index.get(story_asset_name(sid))
            if a and stories.get(str(sid), [None])[0] != a[0]:
                jobs.append((sid, *a))
        failed = 0
        for sid, h, ch in pool.map(story_job, jobs, chunksize=32):
            if isinstance(ch, list):
                stories[str(sid)] = [h, ch]
            else:
                failed += 1
                if failed <= 5:
                    problems.append(f"story {sid}: {ch or 'bundle not downloaded'}")
        if failed > 5:
            problems.append(f"... and {failed - 5} more stories")
        STORY_CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        print(f"  parsed {len(jobs)}, cached {len(stories) - len(jobs) + failed}")

        stands = {m.group(1) for n in index if (m := re.fullmatch(r"chara/chr\d+/chara_stand_(\d+_\d+)", n))}
        skills, supports, trainees = cat.skills(), cat.supports(), cat.trainees(stands)
        # Evolved skills whose trainee is not on Global yet would have no source and leak unreleased content.
        evolved = {e["s"] for t in trainees for e in t["evo"]}
        skills = [s for s in skills if s["r"] != 6 or s["id"] in evolved]
        courses, scenarios = cat.courses(geometry), cat.scenarios()
        events = cat.events({k: v[1] for k, v in stories.items()})
        charas = {t["ch"] for t in trainees} | {s["ch"] for s in supports}

        if not data_only:
            print("Images ...")
            solo, atlas = image_plan(index, skills, supports, trainees, courses, scenarios)
            jobs = []
            for n, outs in solo.items():
                a = index.get(n)
                if not a:
                    problems.append(f"image {n}: not in meta")
                elif state["images"].get(n) != stamp(a[0], outs) or not all((ASSETS / o[1]).exists() for o in outs):
                    jobs.append((n, *a, None, outs))
            for n, tex, outs in atlas:
                a = index.get(n)
                if a and (state["images"].get(n) != stamp(a[0], outs) or not all((ASSETS / o[1]).exists() for o in outs)):
                    jobs.append((n, *a, index.get(tex), outs))
            done = 0
            stamps = {j[0]: stamp(j[1], j[4]) for j in jobs}
            for n, h, ok, why in pool.map(image_job, jobs, chunksize=4):
                if ok:
                    state["images"][n] = stamps[n]
                    done += 1
                else:
                    problems.append(f"image {n}: {why}")
            print(f"  wrote {done}, unchanged {len(solo) + len(atlas) - len(jobs)}")

    print("Writing data ...")
    dump("skills", skills)
    dump("supports", supports)
    dump("trainees", trainees)
    dump("scenarios", scenarios)
    dump("courses", courses)
    dump("races", cat.races())
    dump("affinity", cat.affinity({t["ch"] for t in trainees}))
    dump("events", events)
    dump("meta", {
        "syncedAt": int(time.time()),
        "gameData": int((src / "master" / "master.mdb").stat().st_mtime),
        "effectNames": {k: v for k, v in sorted(cat.text[151].items())},
        "effectHelp": {k: v for k, v in sorted(cat.text[154].items())},
        "charas": {c: cat.t(170, c) for c in sorted(charas | {e["k"] for e in events if e["o"] in ("c", "sc")})},
        "counts": {"skills": len(skills), "supports": len(supports), "trainees": len(trainees),
                   "events": len(events), "courses": len(courses)},
    })
    STATE.write_text(json.dumps(state), encoding="utf-8")

    for k, rows in (("skills", skills), ("supports", supports), ("trainees", trainees)):
        new = [n for i, n in ids(rows).items() if i not in before.get(k, set())]
        if before.get(k) and new:
            print(f"New {k}: {', '.join(new[:20])}{' ...' if len(new) > 20 else ''}")
    print(f"\n{len(skills)} skills, {len(supports)} supports, {len(trainees)} trainees, {len(events)} events, "
          f"{len(courses)} courses in {time.time() - t0:.0f}s")
    if cat.excluded:
        print("Left out (not on Global):\n  " + "\n  ".join(cat.excluded))
    if problems:
        print(f"Problems ({len(problems)}):\n  " + "\n  ".join(problems[:40]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
