"""Read-only access to the installed Global client: paths, meta decryption, bundles."""

from __future__ import annotations

import os
import struct
from pathlib import Path

import apsw
import UnityPy

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"

DB_BASE_KEY = bytes.fromhex("F170CEA4DFCEA3E1A5D8C70BD1000000")
# Umadex is Global-only. Steam Global key (July 2026); if a patch rotates it, update it here.
GLOBAL_DB_KEY = bytes.fromhex("36236B4C2A3921755226327625503F355D77586D4071385E4C3128742959372453")
AB_KEY = bytes.fromhex("532B4631E4A7B9473E7CFB")


def data_root() -> Path:
    override = os.environ.get("UMA_DATA_ROOT")
    root = Path(override) if override else (
        Path(os.environ["USERPROFILE"]) / "AppData" / "LocalLow" / "Cygames" / "Umamusume"
    )
    for part in ("master/master.mdb", "meta", "dat"):
        if not (root / part).exists():
            raise FileNotFoundError(
                f"Missing {root / part}. Install the game and finish the in-game download, "
                "or set UMA_DATA_ROOT."
            )
    return root


def open_meta(path: Path) -> apsw.Connection:
    if not getattr(apsw, "mc_version", None):
        raise RuntimeError("Plain apsw is installed. Run: pip install apsw-sqlite3mc")
    key = bytes(b ^ DB_BASE_KEY[i % 13] for i, b in enumerate(GLOBAL_DB_KEY))
    conn = apsw.Connection(str(path), flags=apsw.SQLITE_OPEN_READONLY)
    try:
        conn.pragma("cipher", "chacha20")
        conn.pragma("hexkey", key.hex())
        next(conn.execute('SELECT COUNT(*) FROM "a"'))
    except Exception as exc:
        conn.close()
        raise RuntimeError(
            "Could not decrypt meta with the Global key. It was probably rotated; see AGENTS.md."
        ) from exc
    return conn


def _asset_key(e: int) -> bytes:
    eb = struct.pack("<q", e)
    return bytes(b ^ eb[j] for b in AB_KEY for j in range(8))


def read_bundle(dat: Path, h: str, e: int) -> bytes | None:
    path = dat / h[:2] / h
    if not path.exists():
        return None
    data = path.read_bytes()
    if not e or len(data) <= 256:
        return data
    # Big-int XOR: roughly 100x faster than a per-byte Python loop on 2048px art.
    body = data[256:]
    key = _asset_key(e)
    shift = 256 % len(key)
    key = key[shift:] + key[:shift]
    stream = (key * (len(body) // len(key) + 1))[: len(body)]
    n = len(body)
    out = (int.from_bytes(body, "little") ^ int.from_bytes(stream, "little")).to_bytes(n, "little")
    return data[:256] + out


def load_bundle(dat: Path, h: str, e: int):
    blob = read_bundle(dat, h, e)
    return None if blob is None else UnityPy.load(blob)


def story_asset_name(story_id: int) -> str:
    sid = f"{story_id:09d}"
    return f"story/data/{sid[:2]}/{sid[2:6]}/storytimeline_{sid}"


def parse_story(env) -> dict:
    """Dialogue plus choices, in block order. Skips object types that hold neither."""
    lines, wanted = [], {}
    for obj in env.objects:
        if obj.type.name != "MonoBehaviour":
            continue
        st = obj.serialized_type
        k = id(st)
        if k not in wanted:
            names = set()
            node = getattr(st, "node", None)
            stack = [node] if node else []
            while stack:
                nd = stack.pop()
                names.add(nd.m_Name)
                stack.extend(nd.m_Children)
            wanted[k] = not names or {"Text", "ChoiceDataList"} <= names
        if not wanted[k]:
            continue
        t = obj.read_typetree()
        if "ChoiceDataList" in t and "Text" in t:
            lines.append(t)
    return {"lines": lines}
