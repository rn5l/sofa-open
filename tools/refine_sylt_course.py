#!/usr/bin/env python3
"""
Generate packages/golf-core/src/course/sylt.course.json (18 holes, Par 73) for
Marine Golf Club Sylt e.G. using:
  - Official LVermGeo SH 1 m DGM1 elevation data (sylt.heightmap.json)
  - Lossless vector geometry from course_sketch_apple.png (pond, pot bunkers, roads)
  - Registered framing locked to apps/web/public/sylt/course_satellite.jpg (2200 x 1451)
  - Exact lengths & stroke indices from scorekarte.png

Usage:
  uv run --with pillow --with numpy --with scipy python3 tools/refine_sylt_course.py --inspect
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, binary_erosion, label

REPO_ROOT = Path(__file__).resolve().parent.parent
SAT_PATH = REPO_ROOT / "apps/web/public/sylt/course_satellite.jpg"
SKETCH_PNG = REPO_ROOT / "design_goal/Marine Golf Club Sylt/course_sketch_apple.png"
MOSAIC_NPY = REPO_ROOT / "tools/dgm1/cache/sylt/sylt_course_1m.npy"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/sylt.course.json"
OUT_INSPECT_DIR = REPO_ROOT / "tools/dgm1/out"

# Registered frame for apps/web/public/sylt/course_satellite.jpg (2200 x 1451)
SAT_W = 2200.0
SAT_H = 1451.0
IMG_CX = 1100.0
IMG_CY = 725.5
SCALE = 0.64134  # m/px locked to LVermGeo SH DGM1
ROT_DEG = 0.792
CENTER_E = 457801.84
CENTER_N = 6086564.91

BOUNDS = {"minX": -740, "maxX": 740, "minZ": -500, "maxZ": 500}

# Sketch PNG (2558 x 1672) -> Sat JPG (2200 x 1451) linear mapping (same framing, verified via pond & oval!)
SK_W, SK_H = 2558.0, 1672.0


def sk_to_sat(sx: float, sy: float) -> tuple[float, float]:
    return (sx * (SAT_W / SK_W), sy * (SAT_H / SK_H))


def sat_px(x: float, y: float) -> dict[str, float]:
    return {"x": round((x - IMG_CX) * SCALE, 2), "z": round((y - IMG_CY) * SCALE, 2)}


def sk_px(sx: float, sy: float) -> dict[str, float]:
    return sat_px(*sk_to_sat(sx, sy))


def world_to_sat(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SCALE + IMG_CX, wz / SCALE + IMG_CY)


def utm_to_world(ue: float, un: float) -> tuple[float, float]:
    rad = math.radians(ROT_DEG)
    ca, sa = math.cos(rad), math.sin(rad)
    de = ue - CENTER_E
    dn = un - CENTER_N
    # Inverse of: de = wx*ca + wz*sa, dn = wx*sa - wz*ca
    wx = de * ca + dn * sa
    wz = de * sa - dn * ca
    return (wx, wz)


def douglas_peucker(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 3:
        return pts
    stack = [(0, len(pts) - 1)]
    keep = np.zeros(len(pts), dtype=bool)
    keep[0] = keep[-1] = True
    while stack:
        a, b = stack.pop()
        if b - a <= 1:
            continue
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        denom = math.hypot(dx, dy) or 1e-9
        best_i = -1
        best_d = -1.0
        for i in range(a + 1, b):
            pxi, pyi = pts[i]
            d = abs(dy * pxi - dx * pyi + bx * ay - by * ax) / denom
            if d > best_d:
                best_d = d
                best_i = i
        if best_d > eps:
            keep[best_i] = True
            stack.append((a, best_i))
            stack.append((best_i, b))
    return [pts[i] for i in range(len(pts)) if keep[i]]


def extract_pond_contour() -> list[dict[str, float]]:
    """Extract the exact kidney-shaped Links Pond contour from 1m DGM1."""
    mosaic = np.load(MOSAIC_NPY)
    e0, n1 = 456900.0, 6087150.0
    pond_mask = np.abs(mosaic - 16.91) <= 0.06
    lbl, _ = label(pond_mask)
    roi = lbl[int(n1 - 6086620) : int(n1 - 6086460), int(457900 - e0) : int(458070 - e0)]
    counts = np.bincount(roi.ravel())
    counts[0] = 0
    pid = int(counts.argmax())
    mask = lbl == pid
    # Strip the narrow 1-3 m creek channel protruding from the north bank
    mask = binary_dilation(binary_erosion(mask, iterations=5), iterations=5)
    lbl2, _ = label(mask)
    cc2 = np.bincount(lbl2.ravel())
    cc2[0] = 0
    mask = lbl2 == int(cc2.argmax())
    padded = np.pad(mask.astype(np.uint8), 1, mode="constant", constant_values=0)
    ys, xs = np.where(padded == 1)
    sr, sc = int(ys[0]), int(xs[0])
    dirs = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]
    r, c, b = sr, sc, 0
    ring: list[tuple[int, int]] = [(r, c)]
    for _ in range(5000):
        found = False
        for k in range(8):
            di = (b + k) % 8
            nr, nc = r + dirs[di][0], c + dirs[di][1]
            if padded[nr, nc] == 1:
                b = (di + 5) % 8
                r, c = nr, nc
                found = True
                break
        if not found or (r == sr and c == sc):
            break
        ring.append((r, c))
    pts_w = [utm_to_world(e0 + (cc - 1) + 0.5, n1 - (rr - 1) - 0.5) for rr, cc in ring]
    simp = douglas_peucker(pts_w, eps=3.2)
    print(f"Links pond extracted from 1m DGM1: {len(ring)} raw -> {len(simp)} vertices")
    return [{"x": round(x, 2), "z": round(z, 2)} for x, z in simp]


def extract_sketch_bunkers() -> list[dict[str, Any]]:
    """Detect every cream-sand pot bunker polygon automatically from course_sketch_apple.png."""
    sk = np.asarray(Image.open(SKETCH_PNG).convert("RGB"))
    # Bunkers are warm sand cream [~244, 240, 216] inside the playable golf course region (exclude roads/text/airport)
    r = sk[..., 0].astype(np.int16)
    g = sk[..., 1].astype(np.int16)
    b = sk[..., 2].astype(np.int16)
    mask = (r >= 228) & (g >= 224) & (b >= 188) & (b <= 232) & ((r - b) >= 12) & ((g - b) >= 10)
    # Restrict strictly to playable course (above airport/oval y=1090, below Grünweg y=80)
    mask[:80, :] = False
    mask[1090:, :] = False
    mask[:, :180] = False
    mask[:, 2420:] = False
    # Exclude white/beige clubhouse parking & label text near bottom-left
    mask[1020:, :1100] = False

    lbl, num = label(mask)
    bunkers: list[dict[str, Any]] = []
    for k in range(1, num + 1):
        rr, cc = np.where(lbl == k)
        area = len(rr)
        if area < 30 or area > 2200:
            continue
        cy, cx = float(rr.mean()), float(cc.mean())
        # Fit ellipse radii from pixel covariance
        dy = rr - cy
        dx = cc - cx
        rx_px = max(4.0, float(np.sqrt(np.mean(dx * dx)) * 2.1))
        ry_px = max(4.0, float(np.sqrt(np.mean(dy * dy)) * 2.1))
        if max(rx_px, ry_px) > 36 or min(rx_px, ry_px) < 2.5:
            continue
        # Convert center to world metres
        sx, sy = sk_to_sat(cx, cy)
        w = sat_px(sx, sy)
        scx = SCALE * (SAT_W / SK_W)
        scy = SCALE * (SAT_H / SK_H)
        rx = round(max(2.6, rx_px * scx), 2)
        rz = round(max(2.6, ry_px * scy), 2)
        # Orientation
        cov = np.cov(dx, dy)
        eigvals, eigvecs = np.linalg.eigh(cov)
        angle = float(math.atan2(eigvecs[1, -1], eigvecs[0, -1]))
        bunkers.append({
            "x": w["x"],
            "z": w["z"],
            "rx": rx,
            "rz": rz,
            "rotation": round(angle, 3),
            "depth": 1.15,  # Classic deep Sylt revetted pot bunker!
        })
    print(f"Auto-extracted {len(bunkers)} pot bunkers from course_sketch_apple.png")
    return bunkers


def fairway_from_spine(
    spine_sk: list[tuple[float, float, float]],
) -> tuple[list[dict[str, float]], list[dict[str, float]]]:
    """Build fairwayPath + smooth polygon contour from (sketch_x, sketch_y, half_width_sk_px)."""
    pts = [(*sk_to_sat(x, y), hw * (SAT_W / SK_W)) for x, y, hw in spine_sk]
    path: list[dict[str, float]] = []
    left: list[tuple[float, float]] = []
    right: list[tuple[float, float]] = []
    for i, (x, y, hw) in enumerate(pts):
        w = sat_px(x, y)
        path.append({"x": w["x"], "z": w["z"], "halfWidth": round(hw * SCALE, 1)})
        prev = pts[max(0, i - 1)]
        nxt = pts[min(len(pts) - 1, i + 1)]
        tx, ty = nxt[0] - prev[0], nxt[1] - prev[1]
        tlen = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / tlen, tx / tlen
        left.append((x + nx * hw, y + ny * hw))
        right.append((x - nx * hw, y - ny * hw))
    x0, y0, hw0 = pts[0]
    x1, y1 = pts[1][0], pts[1][1]
    l0 = math.hypot(x1 - x0, y1 - y0) or 1.0
    dx0, dy0 = (x0 - x1) / l0, (y0 - y1) / l0
    xn, yn, hwn = pts[-1]
    xp, yp = pts[-2][0], pts[-2][1]
    ln = math.hypot(xn - xp, yn - yp) or 1.0
    dxn, dyn = (xn - xp) / ln, (yn - yp) / ln
    poly = left + [(xn + dxn * hwn * 0.6, yn + dyn * hwn * 0.6)] + list(reversed(right)) + [(x0 + dx0 * hw0 * 0.6, y0 + dy0 * hw0 * 0.6)]
    return path, [sat_px(x, y) for x, y in poly]


def ellipse_green_sk(cx: float, cy: float, rx_sk: float, ry_sk: float, rot_deg: float = 0.0) -> dict[str, Any]:
    sx, sy = sk_to_sat(cx, cy)
    rx_s = rx_sk * (SAT_W / SK_W)
    ry_s = ry_sk * (SAT_H / SK_H)
    rot = math.radians(rot_deg)
    cr, sr = math.cos(rot), math.sin(rot)
    contour = []
    for k in range(12):
        a = (k / 12) * math.tau
        lx, ly = math.cos(a) * rx_s, math.sin(a) * ry_s
        contour.append(sat_px(sx + lx * cr - ly * sr, sy + lx * sr + ly * cr))
    c = sat_px(sx, sy)
    return {
        "x": c["x"],
        "z": c["z"],
        "rx": round(rx_s * SCALE, 2),
        "rz": round(ry_s * SCALE, 2),
        "rotation": round(rot, 3),
        "elevation": 0.25,
        "slopeX": 0.008,
        "slopeZ": -0.007,
        "terrainWeight": 0.45,
        "pinOffset": {"x": 0.0, "z": 0.0},
        "contour": contour,
    }


def make_hole(
    number: int,
    label_code: str,
    name: str,
    par: int,
    si: int,
    yellow_m: int,
    red_m: int,
    desc: str,
    tee_men_sk: tuple[float, float],
    tee_women_sk: tuple[float, float],
    fw_spine_sk: list[tuple[float, float, float]],
    green_sk: tuple[float, float, float, float, float],
    trees_sk: list[tuple[float, float, float, str]] = (),
) -> dict[str, Any]:
    fp, fw_poly = fairway_from_spine(fw_spine_sk)
    gcx, gcy, grx, gry, grot = green_sk
    green = ellipse_green_sk(gcx, gcy, grx, gry, grot)
    return {
        "number": number,
        "name": f"{label_code} · {name}",
        "par": par,
        "strokeIndex": si,
        "distanceMen": yellow_m,
        "distanceWomen": red_m,
        "description": f"Gelb {yellow_m} m · Rot {red_m} m — {desc}",
        "teeMen": {**sk_px(*tee_men_sk), "rx": 5.2, "rz": 3.8},
        "teeWomen": {**sk_px(*tee_women_sk), "rx": 4.6, "rz": 3.4},
        "fairwayPath": fp,
        "fairwayContours": [fw_poly],
        "green": green,
        "bunkers": [],
        "water": [],
        "trees": [{**sk_px(tx, ty), "scale": sc, "kind": kind} for tx, ty, sc, kind in trees_sk],
    }


def build_course() -> dict[str, Any]:
    pond_contour = extract_pond_contour()
    all_bunkers = extract_sketch_bunkers()

    # Exact 18 holes traced from sylt_sketch_grid.jpg (2558 x 1672) + course_overview_sketch.png + scorekarte.png
    holes: list[dict[str, Any]] = [
        # --- OUT: B1–B9 (Par 37, Gelb 2922 m, Rot 2512 m) ---
        make_hole(
            1, "B1", "Westdüne", 5, 8, 436, 369,
            "Auftakt-Par 5 nach Norden entlang der äußeren Westdüne mit kleinem, leicht erhöhtem Grün.",
            (462, 875), (412, 765),
            [(410, 745, 32), (355, 585, 38), (305, 425, 36), (250, 265, 32)],
            (196, 156, 34, 26, -32),
            [(275, 520, 0.9, "bush"), (510, 720, 0.95, "bush")],
        ),
        make_hole(
            2, "B2", "Kurzes Risiko", 4, 16, 277, 236,
            "Tückisches kurzes Par 4 Richtung Südost — Präzision vor Länge zwischen den Potbunkern.",
            (325, 162), (368, 205),
            [(375, 212, 32), (455, 285, 38), (528, 365, 34)],
            (580, 422, 30, 26, 28),
            [(505, 225, 1.0, "bush")],
        ),
        make_hole(
            3, "B3", "Heide-Par 3", 3, 6, 151, 136,
            "Windanfälliges Par 3 diagonal über Dünenheide zu einem tief gebunkerten Grün.",
            (575, 545), (602, 565),
            [(625, 585, 22), (685, 625, 24)],
            (726, 650, 32, 26, 25),
            [(640, 685, 0.95, "bush")],
        ),
        make_hole(
            4, "B4", "Grünweg-Gerade", 4, 4, 346, 299,
            "Gerades Par 4 nach Norden direkt bis zum Grünweg mit tiefem Gegenwind von der Nordsee.",
            (855, 868), (855, 785),
            [(855, 745, 32), (868, 565, 36), (862, 385, 36), (845, 225, 32)],
            (832, 138, 32, 24, 12),
            [(768, 490, 1.0, "pine"), (772, 462, 0.9, "bush")],
        ),
        make_hole(
            5, "B5", "Nordkante", 5, 14, 437, 378,
            "Langes Par 5 parallel zum Grünweg Richtung Osten über welliges Links-Fairway.",
            (1025, 138), (1120, 150),
            [(1155, 155, 34), (1330, 175, 42), (1515, 170, 40), (1685, 165, 34)],
            (1782, 155, 36, 26, 4),
            [(1415, 232, 0.85, "bush")],
        ),
        make_hole(
            6, "B6", "Am Bach", 4, 12, 322, 273,
            "Leicht geschwungenes Par 4 im Nordosten neben dem kleinen Heidebach.",
            (1910, 128), (1975, 152),
            [(2005, 162, 34), (2135, 215, 38), (2238, 265, 32)],
            (2295, 305, 34, 24, 28),
            [(2360, 185, 1.15, "pine"), (2380, 235, 1.0, "bush")],
        ),
        make_hole(
            7, "B7", "Ostkuppe", 3, 18, 153, 138,
            "Kurzes Par 3 von der hohen Ostdüne zurück Richtung Teichmulde.",
            (2258, 388), (2218, 368),
            [(2175, 348, 22), (2085, 312, 24)],
            (1992, 290, 32, 24, -18),
            [],
        ),
        make_hole(
            8, "B8", "Gegenwind-Klassiker", 4, 2, 367, 327,
            "Eines der schwersten Löcher auf Sylt — enges Par 4 von Ost nach West in den Wind.",
            (1842, 415), (1765, 398),
            [(1715, 388, 34), (1535, 358, 38), (1345, 325, 36), (1185, 312, 32)],
            (1110, 315, 32, 26, -8),
            [(1455, 425, 0.9, "bush")],
        ),
        make_hole(
            9, "B9", "Heimweg zum Bistro", 5, 10, 433, 356,
            "Stimmiges Par 5 zurück zum Clubhaus zwischen hohen Dünenrücken und tiefen Bunkern.",
            (945, 355), (945, 445),
            [(945, 470, 32), (960, 625, 36), (940, 785, 36), (925, 895, 32)],
            (922, 962, 34, 26, 6),
            [(810, 560, 0.95, "bush")],
        ),
        # --- IN: A1–A9 (Par 36, Gelb 2948 m, Rot 2556 m) ---
        make_hole(
            10, "A1", "Start am Clubhaus", 4, 9, 329, 290,
            "Solides Par 4 vom runden Holz-Clubhaus hinaus nach Nordosten in die Dünen.",
            (1082, 975), (1120, 912),
            [(1145, 875, 34), (1205, 735, 38), (1245, 615, 34)],
            (1265, 540, 32, 26, 18),
            [(1145, 710, 1.0, "bush")],
        ),
        make_hole(
            11, "A2", "Bachübergang", 4, 3, 382, 322,
            "Anspruchsvolles Par 4 über den gewundenen Bachlauf nördlich des großen Links-Teichs.",
            (1365, 520), (1440, 495),
            [(1485, 480, 34), (1635, 435, 38), (1775, 395, 34)],
            (1875, 355, 32, 24, -15),
            [(1545, 555, 1.05, "bush")],
        ),
        make_hole(
            12, "A3", "Dünensattel", 4, 17, 261, 230,
            "Kurzes taktisches Par 4 zwischen den großen östlichen Dünenkuppeln.",
            (1925, 425), (1955, 485),
            [(1975, 525, 32), (2035, 635, 36), (2085, 720, 32)],
            (2110, 770, 30, 24, 24),
            [(1875, 600, 1.05, "pine")],
        ),
        make_hole(
            13, "A4", "Kleine Ostmulde", 3, 15, 139, 122,
            "Knackiges Par 3 zwischen hohen Dünen auf ein kleines, stark onduliertes Grün.",
            (2210, 505), (2198, 548),
            [(2188, 580, 22), (2168, 665, 24)],
            (2152, 722, 28, 22, -10),
            [],
        ),
        make_hole(
            14, "A5", "Die Lange im Osten", 5, 7, 505, 429,
            "Das längste Par 5 des Platzes — geradeaus nach Süden entlang der östlichen Grenze.",
            (2285, 548), (2295, 665),
            [(2295, 710, 32), (2320, 920, 38), (2338, 1140, 36), (2355, 1310, 32)],
            (2362, 1395, 36, 26, 6),
            [(2415, 780, 1.2, "pine"), (2425, 920, 1.15, "pine")],
        ),
        make_hole(
            15, "A6", "Heimwärts durch die Dünen", 4, 5, 370, 312,
            "Präzises Par 4 nach Nordwest entlang markanter Sand-Potbunker.",
            (2182, 1285), (2132, 1205),
            [(2110, 1168, 32), (2035, 1052, 36), (1962, 948, 32)],
            (1915, 882, 32, 24, -30),
            [(2225, 1065, 1.0, "bush")],
        ),
        make_hole(
            16, "A7", "Dünenkessel", 3, 11, 173, 144,
            "Spektakuläres Par 3 bergauf auf ein von hohen Dünen eingerahmtes Grün.",
            (2075, 1005), (2055, 960),
            [(2035, 920, 22), (1998, 845, 24)],
            (1975, 800, 30, 24, -28),
            [],
        ),
        make_hole(
            17, "A8", "Ostdüne Nord", 4, 13, 319, 292,
            "Schmaler Drive nach Nordwest zwischen Heide und tiefen Bunker-Topfen.",
            (2115, 785), (2068, 725),
            [(2045, 695, 32), (1985, 608, 36), (1935, 535, 32)],
            (1905, 490, 32, 24, -32),
            [(1845, 650, 1.1, "bush")],
        ),
        make_hole(
            18, "A9", "Finale am Teich (HC 1)", 5, 1, 470, 415,
            "Legendäres Schlussloch (Vorgabe 1): diagonal vorbei am großen Links-Teich direkt auf das Clubhaus zu.",
            (1778, 560), (1685, 635),
            [(1655, 658, 34), (1535, 760, 40), (1395, 855, 38), (1235, 945, 36)],
            (1132, 1010, 36, 26, -28),
            [(1470, 995, 1.25, "pine"), (1525, 1005, 1.05, "bush")],
        ),
    ]

    # Assign every auto-extracted pot bunker to the closest hole fairway/green!
    for bk in all_bunkers:
        best_h = holes[0]
        best_d = 1e9
        for h in holes:
            d = math.hypot(bk["x"] - h["green"]["x"], bk["z"] - h["green"]["z"])
            for fp in h["fairwayPath"]:
                d = min(d, math.hypot(bk["x"] - fp["x"], bk["z"] - fp["z"]))
            if d < best_d:
                best_d = d
                best_h = h
        if best_d < 95.0:
            best_h["bunkers"].append(bk)

    # Shared zones: Driving range, Putting/Chipping, Links Pond, Coastal Heather/Dune Scrub
    shared_zones: list[dict[str, Any]] = [
        {"id": "sylt-links-pond", "surface": "water", "contour": pond_contour, "depth": 1.35},
        {"id": "sylt-driving-range", "surface": "driving_range", "contour": [sk_px(515, 745), sk_px(735, 745), sk_px(760, 1015), sk_px(545, 1020)]},
        {"id": "sylt-putting-green", "surface": "green", "contour": [sk_px(1245, 1005), sk_px(1345, 995), sk_px(1355, 1055), sk_px(1250, 1060)]},
        # Coastal wind-bent pine copses from course_overview_sketch.png (kept clear of hangar & paths)
        {"id": "sylt-wood-east-edge", "surface": "forest", "contour": [sk_px(2405, 120), sk_px(2525, 120), sk_px(2525, 560), sk_px(2405, 540)]},
        {"id": "sylt-wood-pond-south", "surface": "forest", "contour": [sk_px(1535, 1030), sk_px(1665, 1025), sk_px(1680, 1135), sk_px(1545, 1135)]},
    ]

    # Paths & roads (Grünweg, Flughafen road, cart paths) from sketch
    paths = [
        {"width": 7.0, "points": [sk_px(20, 98), sk_px(780, 82), sk_px(1600, 48), sk_px(2395, 32)]},  # Grünweg
        {"width": 7.5, "points": [sk_px(20, 1380), sk_px(500, 1345), sk_px(1200, 1325), sk_px(1720, 1265), sk_px(1865, 1620)]},  # Flughafen road
        {"width": 3.0, "points": [sk_px(945, 1085), sk_px(1160, 1060), sk_px(1465, 975), sk_px(1750, 945), sk_px(1890, 620)]},  # Clubhouse -> Pond -> East
        {"width": 3.0, "points": [sk_px(520, 995), sk_px(535, 760), sk_px(725, 660), sk_px(765, 100)]},  # West path -> Grünweg
    ]

    # Iconic Sylt structures from reference_image3.jpg & course_overview_sketch.png
    structures: list[dict[str, Any]] = [
        # Iconic round/octagonal wooden Clubhouse with zinc roof, lantern & Strandkörbe!
        {"id": "sylt-clubhouse", "kind": "sylt_clubhouse", **sk_px(912, 1088), "yaw": 0.12, "radius": 15.5, "height": 5.2},
        # Proshop / office wing west of Clubhouse
        {"id": "sylt-proshop", "kind": "greenkeeper", **sk_px(820, 1096), "yaw": 1.52, "width": 10, "depth": 22, "height": 4.8},
        # Fliegerhorsthalle (east of sports field oval)
        {"id": "sylt-hangar", "kind": "sylt_hangar", **sk_px(1445, 1095), "yaw": -0.35, "width": 44, "depth": 22, "height": 9.5},
        # Sylt Airport main hangar (south edge across Flughafen road)
        {"id": "sylt-airport-hangar", "kind": "sylt_hangar", **sk_px(985, 1410), "yaw": -0.05, "width": 84, "depth": 46, "height": 13.5},
        # 5 traditional Sylt Schutzhütten / starter shelters marked on course_overview_sketch.png
        {"id": "sylt-starter", "kind": "sylt_shelter", **sk_px(505, 1070), "yaw": 0.25},
        {"id": "sylt-shelter-b3", "kind": "sylt_shelter", **sk_px(480, 560), "yaw": -0.6},
        {"id": "sylt-shelter-b4", "kind": "sylt_shelter", **sk_px(905, 110), "yaw": 0.05},
        {"id": "sylt-shelter-a3", "kind": "sylt_shelter", **sk_px(1840, 485), "yaw": 0.4},
        {"id": "sylt-shelter-a4", "kind": "sylt_shelter", **sk_px(2255, 395), "yaw": -0.8},
        {"id": "sylt-shelter-a5", "kind": "sylt_shelter", **sk_px(2255, 920), "yaw": 1.2},
        # Iconic Sylt coastal red-white striped lighthouse silhouette on distant NW dunes (North Sea horizon!)
        {"id": "sylt-lighthouse", "kind": "lighthouse", "x": -920, "z": -560, "height": 38, "radius": 4.2},
    ]

    # Scattered lone wind-bent coastal pines & wild rose / sea-buckthorn bushes (no dense inland woods!)
    course_trees = [
        {**sk_px(675, 985), "scale": 1.0, "kind": "pine"},
        {**sk_px(1105, 650), "scale": 1.05, "kind": "bush"},
        {**sk_px(1435, 625), "scale": 1.0, "kind": "bush"},
        {**sk_px(1640, 745), "scale": 0.95, "kind": "bush"},
        {**sk_px(1390, 965), "scale": 1.15, "kind": "pine"},
        {**sk_px(1510, 975), "scale": 1.1, "kind": "bush"},
    ]

    return {
        "id": "sylt",
        "name": "Marine Golf Club Sylt",
        "location": "Tinnum / Westerland, Sylt",
        "par": 73,
        "environment": {
            "backdrop": "parkland-hills",
            "bounds": BOUNDS,
            "baseElevation": 0,
            "undulationAmp": 1.0,
            "paths": paths,
            "referenceOverlays": [
                {
                    "id": "satellite",
                    "label": "Satellitenbild (Apple Maps)",
                    "src": "./sylt/course_satellite.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(SCALE, 5),
                    "scaleZ": round(SCALE, 5),
                    "rotationRad": 0,
                    "imgCenterX": IMG_CX,
                    "imgCenterY": IMG_CY,
                },
                {
                    "id": "sketch",
                    "label": "Übersichtsplan (B1–B9 / A1–A9)",
                    "src": "./sylt/course_overview_sketch.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(SCALE * (SAT_W / 2000.0) * 1.05, 5),
                    "scaleZ": round(SCALE * (SAT_H / 1235.0) * 1.05, 5),
                    "rotationRad": 0,
                    "imgCenterX": 1000,
                    "imgCenterY": 618,
                },
                {
                    "id": "vector",
                    "label": "Apple-Vektorkarte (Bunker/Grüns)",
                    "src": "./sylt/course_sketch_apple.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(SCALE * (SAT_W / 2000.0), 5),
                    "scaleZ": round(SCALE * (SAT_H / 1307.0), 5),
                    "rotationRad": 0,
                    "imgCenterX": 1000,
                    "imgCenterY": 654,
                },
            ],
        },
        "elevationNodes": [],
        "sharedZones": shared_zones,
        "structures": structures,
        "trees": course_trees,
        "holes": holes,
    }


def render_inspect(course: dict[str, Any]) -> None:
    OUT_INSPECT_DIR.mkdir(parents=True, exist_ok=True)
    sat = Image.open(SAT_PATH).convert("RGBA")
    ov = Image.new("RGBA", sat.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    def tp(p: dict[str, float]) -> tuple[float, float]:
        return world_to_sat(p["x"], p["z"])

    for sz in course["sharedZones"]:
        pts = [tp(p) for p in sz["contour"]]
        col = (60, 175, 255, 130) if sz["surface"] == "water" else (40, 120, 50, 75) if sz["surface"] == "forest" else (140, 220, 120, 80)
        d.polygon(pts, fill=col, outline=(255, 255, 255, 220))

    for pa in course["environment"]["paths"]:
        d.line([tp(p) for p in pa["points"]], fill=(230, 230, 230, 190), width=3)

    total_bunkers = 0
    for h in course["holes"]:
        for fw in h["fairwayContours"]:
            d.polygon([tp(p) for p in fw], fill=(60, 220, 90, 75), outline=(130, 255, 140, 230))
        gp = [tp(p) for p in h["green"]["contour"]]
        d.polygon(gp, fill=(190, 255, 120, 155), outline=(255, 255, 255, 255))
        for b in h["bunkers"]:
            total_bunkers += 1
            bp = tp(b)
            rx = b["rx"] / SCALE
            rz = b["rz"] / SCALE
            d.ellipse([bp[0] - rx, bp[1] - rz, bp[0] + rx, bp[1] + rz], fill=(255, 240, 160, 200), outline=(255, 150, 0, 255))
        tm = tp(h["teeMen"])
        tw = tp(h["teeWomen"])
        gc = tp(h["green"])
        d.line([tm, gc], fill=(255, 110, 80, 150), width=2)
        d.ellipse([tm[0] - 5, tm[1] - 5, tm[0] + 5, tm[1] + 5], fill=(40, 140, 255, 255), outline=(255, 255, 255, 255))
        d.ellipse([tw[0] - 4, tw[1] - 4, tw[0] + 4, tw[1] + 4], fill=(255, 70, 90, 255), outline=(255, 255, 255, 255))
        tag = h["name"].split(" · ")[0]
        d.rectangle([gc[0] - 11, gc[1] - 7, gc[0] + 13, gc[1] + 7], fill=(0, 0, 0, 180))
        d.text((gc[0] - 9, gc[1] - 6), tag, fill=(255, 255, 0, 255))

    for st in course["structures"]:
        sp = tp(st)
        if 0 <= sp[0] <= SAT_W and 0 <= sp[1] <= SAT_H:
            d.ellipse([sp[0] - 7, sp[1] - 7, sp[0] + 7, sp[1] + 7], fill=(255, 80, 180, 255), outline=(0, 0, 0, 255))

    comp = Image.alpha_composite(sat, ov).convert("RGB")
    out = OUT_INSPECT_DIR / "sylt_inspect.jpg"
    comp.resize((1600, int(1600 * SAT_H / SAT_W)), Image.BILINEAR).save(out, quality=88)
    print(f"Saved {out} ({total_bunkers} bunkers assigned across 18 holes)")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()

    course = build_course()
    OUT_COURSE.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_COURSE.relative_to(REPO_ROOT)}: {len(course['holes'])} holes, par {course['par']}")
    for h in course["holes"]:
        pts = [h["teeMen"]] + h["fairwayPath"] + [h["green"]]
        sp = sum(math.hypot(b["x"] - a["x"], b["z"] - a["z"]) for a, b in zip(pts, pts[1:]))
        print(f"  {h['name']:28s} Par {h['par']} | spine={sp:5.0f}m vs gelb={h['distanceMen']:3d}m ({sp/h['distanceMen']:.2f}x) | bk={len(h['bunkers'])}")
    if args.inspect:
        render_inspect(course)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
