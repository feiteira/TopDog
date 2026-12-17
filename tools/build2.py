#!/usr/bin/env python3
"""Build the TopDog 2 nightfall remaster from the same legacy assets.

This is a separate output from tools/build.py: index.html is the faithful
1998-style port and is never touched by this script.

Usage:
    python3 tools/build2.py

Output:
    topdog2.html    single file, works directly from file://
"""
from __future__ import annotations

import base64
import json
import struct
import sys
import zlib
from pathlib import Path

import build

ROOT = build.ROOT
LEGACY = build.LEGACY
SRC = build.SRC
OUT = ROOT / "topdog2.html"
TOPDOG2 = ROOT / "legacy" / "topdog2"


def png_rgb(width: int, height: int, rows: list[bytes]) -> bytes:
    """Minimal PNG encoder (8-bit RGB, no interlace) using the stdlib."""
    raw = b"".join(b"\x00" + row for row in rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def load_background(palette: list[list[int]]) -> dict:
    """Decode TopDog 2's BKCEU.BK 320x200 VGA screen into an embedded PNG."""
    path = TOPDOG2 / "BKCEU.BK"
    data = path.read_bytes()
    if len(data) != 320 * 200:
        raise ValueError(f"{path}: expected a 320x200 screen, got {len(data)} bytes")
    rows = []
    for y in range(200):
        row = bytearray()
        for x in range(320):
            r, g, b = palette[data[y * 320 + x]]
            row.extend((r, g, b))
        rows.append(bytes(row))
    png = png_rgb(320, 200, rows)
    return {
        "source": path.name,
        "width": 320,
        "height": 200,
        "png": base64.b64encode(png).decode("ascii"),
        "note": "Night mountain/sea screen from the unfinished TopDog 2 editor.",
    }


def build_data() -> dict:
    files = build.ci_entries(LEGACY)
    images: dict[str, str] = {}

    def image_key(name: str) -> str:
        path = build.find_ci(LEGACY, name)
        key = path.name.lower()
        if key not in images:
            images[key] = build.load_img(path)
        return key

    palette = json.loads((SRC / "palette_bios.json").read_text())
    if len(palette) != 256 or any(len(c) != 3 for c in palette):
        raise ValueError("src/palette_bios.json must contain 256 RGB triplets")
    palette_hex = "".join(f"{r:02x}{g:02x}{b:02x}" for r, g, b in palette)

    campaigns = []
    for cfg_name in build.CAMPAIGN_FILES:
        cfg_path = build.find_ci(LEGACY, cfg_name)
        cfg = build.parse_cfg(cfg_path)
        cid = cfg_path.stem
        if not cfg["dir"] or not cfg["screens_load"] or not cfg["levels"]:
            raise ValueError(f"{cfg_name}: incomplete configuration")
        dir_path = build.find_ci(LEGACY, cfg["dir"])
        if not dir_path.is_dir():
            raise ValueError(f"{cfg_name}: level directory {cfg['dir']!r} is not a directory")

        tile_images: dict[str, str] = {}
        for num, fname in sorted(cfg["levels"].items()):
            if 1 <= num <= 27:
                tile_images[str(num)] = image_key(fname)
        weapons = [image_key(cfg["weapons"][i]) for i in (1, 2, 3)]

        maps = []
        for si in range(1, cfg["screens"] + 1):
            load_name = cfg["screens_load"].get(si, f"s{si}.l")
            map_path = build.find_ci(dir_path, load_name)
            cells = build.parse_map(map_path)
            patch = build.MAP_PATCHES.get((cid, si))
            if patch:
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
        if any(k[0] == cid for k in build.MAP_PATCHES):
            campaign["patches"] = [
                {"screen": s, **{"cells": p["cells"], "reason": p["reason"]}}
                for (c, s), p in build.MAP_PATCHES.items()
                if c == cid
            ]
        campaigns.append(campaign)

    data = {
        "version": 2,
        "variant": "topdog2",
        "title": "TopDog 2",
        "tagline": "NIGHTFALL",
        "palette": palette_hex,
        "background": load_background(palette),
        "images": images,
        "campaigns": campaigns,
    }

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

    return data


def main() -> int:
    data = build_data()
    template = (SRC / "template2.html").read_text()
    css = (SRC / "style.css").read_text() + "\n" + (SRC / "style2.css").read_text()
    js = (SRC / "game2.js").read_text()
    data_json = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    data_json = data_json.replace("</", "<\\/")

    html = template
    html = html.replace("%%CSS%%", css)
    html = html.replace("%%DATA%%", data_json)
    html = html.replace("%%JS%%", js)
    OUT.write_text(html, encoding="utf-8")

    bg_bytes = len(base64.b64decode(data["background"]["png"]))
    total_img_bytes = sum(len(base64.b64decode(v)) for v in data["images"].values())
    print(f"Built {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes)")
    print(
        f"  {len(data['campaigns'])} campaigns, {len(data['images'])} IMG sprites "
        f"({total_img_bytes:,} raw bytes), background {bg_bytes:,} PNG bytes"
    )
    print("  TopDog 2 remaster: 640x400, 32px sprites, smooth movement, instant page warps")
    for c in data["campaigns"]:
        print(
            f"  - {c['id']:<9} author={c['author']!r:<20} screens={c['screens']} "
            f"ammo={c['startAmmo']} patches={[p['screen'] for p in c.get('patches', [])]}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
