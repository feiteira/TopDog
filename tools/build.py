#!/usr/bin/env python3
"""Build the self-contained TopDog web page from the original DELPHI/DOS assets.

Usage:
    python3 tools/build.py

Inputs:
    legacy/TopDog/TopDog/            original configurations, maps and .IMG sprites
    src/palette_bios.json            VGA BIOS palette (256 RGB triplets)
    src/template.html                page skeleton with %%CSS%%, %%DATA%%, %%JS%% markers
    src/style.css                    page styles
    src/game.js                      the browser game engine

Output:
    index.html                       single file, works directly from file://
"""
from __future__ import annotations

import base64
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEGACY = ROOT / "legacy" / "TopDog" / "TopDog"
SRC = ROOT / "src"
OUT = ROOT / "index.html"

CAMPAIGN_FILES = [
    "Feiteira.CFG",
    "SILVIA.CFG",
    "SILVIA2.CFG",
    "SILVIA3.CFG",
    "SILVIA4.CFG",
]

# A small accessibility bug-fix for the original campaign data. In SILVIA2's
# final screen, Boss 1 at (17,7) sits in a chamber that cannot be entered:
# its only opening is below row 5, behind a three-tile-thick wall. We open
# those three wall cells so the chamber above the boss (and the drop down to
# the row-9 corridor behind him) becomes reachable. Everything else in the
# maps is byte-for-byte identical to the original .L files.
MAP_PATCHES = {
    ("SILVIA2", 4): {
        "cells": [(13, 5), (14, 5), (15, 5)],
        "reason": "Opened three wall cells in row 5 so Boss 1 in the final screen can be reached.",
    }
}

BUILD_FILES = None  # populated by case-insensitive lookup


def ci_entries(directory: Path) -> dict[str, str]:
    """Map lowercase entry names to real names in a directory."""
    return {p.name.lower(): p.name for p in directory.iterdir()}


def find_ci(directory: Path, name: str) -> Path:
    entries = ci_entries(directory)
    real = entries.get(name.lower())
    if real is None:
        raise FileNotFoundError(f"{name!r} not found in {directory}")
    return directory / real


def extract_quoted(text: str) -> str | None:
    m = re.search(r'"([^"]*)"', text)
    return m.group(1) if m else None


def parse_cfg(path: Path) -> dict:
    cfg = {
        "screens": 4,
        "author": "",
        "dir": "",
        "weapons": {},
        "levels": {},
        "screens_load": {},
        "enemy_hp": {},
        "boss_hp": {},
        "ammo": {},
    }
    text = path.read_bytes().decode("latin-1")
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith(";"):
            continue
        if "=" not in line:
            continue
        key_part, value_part = line.split("=", 1)
        key = key_part.strip().upper().replace("\u00c1", "A")
        key = re.sub(r"\s+", " ", key)
        quoted = extract_quoted(value_part)
        value = quoted if quoted is not None else value_part.strip()
        m = re.match(r"NSCREENS\s+(\d+)", key)
        if m:
            cfg["screens"] = int(m.group(1))
            continue
        m = re.match(r"AUTOR\.NOME", key)
        if m:
            cfg["author"] = value
            continue
        m = re.match(r"LEVEL\.DIR", key)
        if m:
            cfg["dir"] = value
            continue
        m = re.match(r"LEVEL\.W([123])", key)
        if m:
            cfg["weapons"][int(m.group(1))] = value
            continue
        m = re.match(r"LEVEL\.(\d+)", key)
        if m:
            cfg["levels"][int(m.group(1))] = value
            continue
        m = re.match(r"SCREEN(\d+)\.LOAD", key)
        if m:
            cfg["screens_load"][int(m.group(1))] = value
            continue
        m = re.match(r"INIMIGO([123])\.ENERGIA", key)
        if m:
            cfg["enemy_hp"][int(m.group(1))] = int(value)
            continue
        m = re.match(r"BOSS([123])\.ENERGIA", key)
        if m:
            cfg["boss_hp"][int(m.group(1))] = int(value)
            continue
        # The original source has a latin-1 accented character in "N?Balas".
        m = re.search(r"BALAS\s*([123])", key)
        if m:
            cfg["ammo"][int(m.group(1))] = int(value)
            continue
    return cfg


def parse_map(path: Path) -> list[int]:
    rows: dict[int, str] = {}
    raw = path.read_bytes().decode("latin-1")
    for line in raw.splitlines():
        # Mirrors LoadSCR / FromLineToTab in PROCFILE.PAS:
        # ignore comment lines, uppercase, then require '#' at 1-based pos 7
        # and a digit at pos 8. Columns are 1-based positions 11..30.
        if not line or line.startswith(";"):
            continue
        up = line.upper()
        if len(up) >= 30 and up[6] == "#" and up[7] in "0123456789":
            row = 10 if up[7] == "0" else int(up[7])
            rows[row] = up[10:30]
    missing = [y for y in range(1, 11) if y not in rows]
    if missing:
        raise ValueError(f"{path}: missing map rows {missing}")
    cells: list[int] = []
    for y in range(1, 11):
        row = rows[y]
        if len(row) != 20:
            raise ValueError(f"{path}: row {y} has {len(row)} columns")
        for ch in row:
            if ch == " ":
                cells.append(0)
            else:
                v = ord(ch) - ord("@")
                if not 1 <= v <= 31:
                    raise ValueError(f"{path}: unexpected map character {ch!r}")
                cells.append(v)
    return cells


def load_img(path: Path) -> str:
    data = path.read_bytes()
    if len(data) != 259:
        raise ValueError(f"{path}: expected a 259-byte IMG file, got {len(data)}")
    # File layout: 3 header bytes followed by 16x16 palette indices in
    # column-major order (pixel(x,y) = payload[x*16 + y]).
    return base64.b64encode(data[3:]).decode("ascii")


def main() -> int:
    files = ci_entries(LEGACY)
    images: dict[str, str] = {}

    def image_key(name: str) -> str:
        path = find_ci(LEGACY, name)
        key = path.name.lower()
        if key not in images:
            images[key] = load_img(path)
        return key

    palette = json.loads((SRC / "palette_bios.json").read_text())
    if len(palette) != 256 or any(len(c) != 3 for c in palette):
        raise ValueError("src/palette_bios.json must contain 256 RGB triplets")
    palette_hex = "".join(f"{r:02x}{g:02x}{b:02x}" for r, g, b in palette)

    campaigns = []
    for cfg_name in CAMPAIGN_FILES:
        cfg_path = find_ci(LEGACY, cfg_name)
        cfg = parse_cfg(cfg_path)
        cid = cfg_path.stem
        if not cfg["dir"] or not cfg["screens_load"] or not cfg["levels"]:
            raise ValueError(f"{cfg_name}: incomplete configuration")
        dir_path = find_ci(LEGACY, cfg["dir"])
        if not dir_path.is_dir():
            raise ValueError(f"{cfg_name}: level directory {cfg['dir']!r} is not a directory")

        tile_images: dict[str, str] = {}
        # The original LoadLevel only recognises keys Level.1 .. Level.27
        # (Padrao[1..13] maps to tiles 15..27). Later Level.28+ lines in some
        # CFG files are ignored by the game and point at files that were never
        # shipped; only load the keys the engine actually reads.
        for num, fname in sorted(cfg["levels"].items()):
            if 1 <= num <= 27:
                tile_images[str(num)] = image_key(fname)
        weapons = [image_key(cfg["weapons"][i]) for i in (1, 2, 3)]

        # Every tile used by a map must have a configured image.
        maps = []
        for si in range(1, cfg["screens"] + 1):
            load_name = cfg["screens_load"].get(si, f"s{si}.l")
            map_path = find_ci(dir_path, load_name)
            cells = parse_map(map_path)
            patch = MAP_PATCHES.get((cid, si))
            if patch:
                # row-major flat index: (y - 1) * 20 + (x - 1)
                for px, py in patch["cells"]:
                    cells[(py - 1) * 20 + (px - 1)] = 0
            for v in cells:
                if v and str(v) not in tile_images:
                    raise ValueError(
                        f"{cid} screen {si}: tile {v} has no Level.{v} image in {cfg_name}"
                    )
            maps.append(cells)

        campaign = {
            "id": cid,
            "label": cid,
            "dir": dir_path.name,
            "author": cfg["author"] or "Desconhecido",
            "screens": cfg["screens"],
            "startAmmo": [cfg["ammo"].get(i, 0) for i in (1, 2, 3)],
            "enemyHp": [cfg["enemy_hp"].get(i, 50) for i in (1, 2, 3)],
            "bossHp": [cfg["boss_hp"].get(i, 200) for i in (1, 2, 3)],
            "weaponImages": weapons,
            "tileImages": tile_images,
            "maps": maps,
            "tags": [],
        }
        if cfg["author"]:
            campaign["author"] = cfg["author"]
        if any(k[0] == cid for k in MAP_PATCHES):
            campaign["patches"] = [
                {"screen": s, **{"cells": p["cells"], "reason": p["reason"]}}
                for (c, s), p in MAP_PATCHES.items()
                if c == cid
            ]
        campaigns.append(campaign)

    data = {"version": 1, "palette": palette_hex, "images": images, "campaigns": campaigns}

    # Sanity checks for assets needed by the renderer.
    for c in campaigns:
        if c["screens"] != len(c["maps"]):
            raise ValueError(f"{c['id']}: mis-matched screen count")
        if len(c["weaponImages"]) != 3:
            raise ValueError(f"{c['id']}: expected three weapon images")
        for t in ("1", "2", "3", "4", "5", "8", "9", "10", "14"):
            if t not in c["tileImages"]:
                raise ValueError(f"{c['id']}: missing tile image mapping for tile {t}")
        for img_key in list(c["weaponImages"]) + list(c["tileImages"].values()):
            if img_key not in images:
                raise ValueError(f"{c['id']}: image {img_key} missing from image bank")

    template = (SRC / "template.html").read_text()
    css = (SRC / "style.css").read_text()
    js = (SRC / "game.js").read_text()
    data_json = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # Keep the inline script safe even if a string ever contains a closing tag.
    data_json = data_json.replace("</", "<\\/")

    html = template
    html = html.replace("%%CSS%%", css)
    html = html.replace("%%DATA%%", data_json)
    html = html.replace("%%JS%%", js)
    if "%%" in html.replace("%%", "", 2):
        # Not an error if CSS/JS legitimately contains '%%'; only report sanity.
        pass
    OUT.write_text(html, encoding="utf-8")

    total_img_bytes = sum(len(base64.b64decode(v)) for v in images.values())
    print(f"Built {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes)")
    print(f"  {len(campaigns)} campaigns, {len(images)} unique IMG sprites ({total_img_bytes:,} raw bytes)")
    for c in campaigns:
        print(
            f"  - {c['id']:<9} author={c['author']!r:<20} screens={c['screens']} "
            f"ammo={c['startAmmo']} patches={[p['screen'] for p in c.get('patches', [])]}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
