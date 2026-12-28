#!/usr/bin/env python3
"""
Generate packages/golf-core/src/course/morsum.course.json (18 holes, Par 72) for
Golfclub Morsum auf Sylt e.V. using:
  - Calibrated LVermGeo SH 1 m LiDAR DGM1 elevation data (morsum.heightmap.json)
  - Lossless vector geometry extracted directly from course_apple_maps.png
    (all 18 fairways, 18 exact greens, 9 inland ponds + Hole 6 pond island,
     all bunkers, driving range, putting/chipping greens, roads/paths, Wadden Sea coastline)
  - Satellite-verified woodland copses, hedgerow Knicks & wind-sculpted coastal pines
  - Authentic golden fescue dune roughs (deep_rough zones with wildflowers)
  - Exact lengths, pars & stroke indices from golf-morsum-scorekarte.png
  - Custom Morsum landmarks: Friesisches Reetdach-Clubhaus, Hortensien-Beete,
    gewölbte Backsteinbrücke, Sylter Schutzhütten & Küsten-Leuchtturm.

Usage:
  uv run --with pillow --with numpy --with scipy python3 tools/refine_morsum_course.py --inspect
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import (
    binary_dilation,
    binary_erosion,
    binary_fill_holes,
    distance_transform_edt,
    find_objects,
    label,
    map_coordinates,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
APP_PNG = REPO_ROOT / "design_goal/Golfclub Morsum/course_apple_maps.png"
SAT_JPG = REPO_ROOT / "apps/web/public/morsum/course_satellite.jpg"
MOSAIC_NPY = REPO_ROOT / "tools/dgm1/cache/morsum/morsum_course_1m.npy"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/morsum.course.json"
OUT_INSPECT_DIR = REPO_ROOT / "tools/dgm1/out"

# Registered frame locked to course_apple_maps.png (2192 x 1882) & LVermGeo SH DGM1
APP_W = 2192.0
APP_H = 1882.0
IMG_CX = 1096.0
IMG_CY = 941.0
SCALE = 0.63589  # m/px
ROT_DEG = 0.129
CENTER_E = 465045.85
CENTER_N = 6080013.92

BOUNDS = {"minX": -700, "maxX": 700, "minZ": -600, "maxZ": 600}
REF_NHN = 2.2
VERTICAL_BOOST = 1.35
SEA_LEVEL_Y = -1.6


def px_to_world(px: float, py: float) -> tuple[float, float]:
    return ((px - IMG_CX) * SCALE, (py - IMG_CY) * SCALE)


def px_pt(px: float, py: float) -> dict[str, float]:
    wx, wz = px_to_world(px, py)
    return {"x": round(wx, 2), "z": round(wz, 2)}


def world_to_px(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SCALE + IMG_CX, wz / SCALE + IMG_CY)


def world_to_utm(wx: float, wz: float) -> tuple[float, float]:
    rad = math.radians(ROT_DEG)
    ca, sa = math.cos(rad), math.sin(rad)
    return (CENTER_E + wx * ca - wz * sa, CENTER_N - wx * sa - wz * ca)


def douglas_peucker(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 4:
        return pts

    def dp(arr: list[tuple[float, float]]) -> list[tuple[float, float]]:
        if len(arr) <= 2:
            return arr
        x1, y1 = arr[0]
        x2, y2 = arr[-1]
        dx, dy = x2 - x1, y2 - y1
        denom = math.hypot(dx, dy) or 1e-9
        best_i, best_d = 0, -1.0
        for i in range(1, len(arr) - 1):
            px, py = arr[i]
            d = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / denom
            if d > best_d:
                best_d, best_i = d, i
        if best_d > eps:
            left = dp(arr[: best_i + 1])
            right = dp(arr[best_i:])
            return left[:-1] + right
        return [arr[0], arr[-1]]

    # Split at farthest pair so closed loop simplifies cleanly
    best_j, best_r = 1, -1.0
    p0 = pts[0]
    for j in range(1, len(pts)):
        d = math.hypot(pts[j][0] - p0[0], pts[j][1] - p0[1])
        if d > best_r:
            best_r, best_j = d, j
    a = dp(pts[: best_j + 1])
    b = dp(pts[best_j:] + [pts[0]])
    out = a[:-1] + b[:-1]
    return out if len(out) >= 3 else pts


def trace_mask_contour(mask: np.ndarray, eps_px: float = 2.0, min_pts: int = 8) -> list[dict[str, float]]:
    """Trace largest outer contour of a binary mask using radial-safe boundary walk (Moore tracing)."""
    ys, xs = np.where(mask)
    if len(xs) < 6:
        return []
    y0, y1 = max(0, int(ys.min()) - 2), min(mask.shape[0], int(ys.max()) + 3)
    x0, x1 = max(0, int(xs.min()) - 2), min(mask.shape[1], int(xs.max()) + 3)
    sub = np.pad(mask[y0:y1, x0:x1].astype(np.uint8), 1, mode="constant")
    sh, sw = sub.shape

    # Find top-most left-most foreground pixel
    sy, sx = np.where(sub == 1)
    start = (int(sy[0]), int(sx[0]))
    # 8-neighbor CW offsets starting from West (dy, dx)
    dirs = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]
    cur = start
    back_idx = 0
    chain: list[tuple[float, float]] = [(cur[1] - 1 + x0, cur[0] - 1 + y0)]
    for _ in range(sh * sw * 2):
        found = False
        for k in range(1, 9):
            ni = (back_idx + k) % 8
            dy, dx = dirs[ni]
            ny, nx = cur[0] + dy, cur[1] + dx
            if 0 <= ny < sh and 0 <= nx < sw and sub[ny, nx] == 1:
                cur = (ny, nx)
                back_idx = (ni + 4) % 8
                chain.append((cur[1] - 1 + x0, cur[0] - 1 + y0))
                found = True
                break
        if not found or cur == start:
            break
    if len(chain) < 4:
        return []
    # Deduplicate consecutive identical points
    clean = [chain[0]]
    for p in chain[1:]:
        if p != clean[-1]:
            clean.append(p)
    if len(clean) > 3 and clean[-1] == clean[0]:
        clean.pop()
    simp = douglas_peucker(clean, eps_px)
    if len(simp) > 48:
        simp = douglas_peucker(clean, eps_px * 1.9)
    if len(simp) < min_pts and len(clean) >= min_pts:
        step = max(1, len(clean) // min_pts)
        simp = clean[::step]
    return [px_pt(x, y) for x, y in simp]


def sample_dem_y(mosaic: np.ndarray, wx: float, wz: float) -> float:
    e0, n1 = 464000.0, 6080900.0
    ue, un = world_to_utm(wx, wz)
    z = float(map_coordinates(mosaic, [[n1 - un], [ue - e0]], order=1, mode="nearest")[0])
    return round((z - REF_NHN) * VERTICAL_BOOST, 2)


def poly_stats(pts: list[dict[str, float]]) -> tuple[float, float, float, float]:
    xs = [p["x"] for p in pts]
    zs = [p["z"] for p in pts]
    cx = (min(xs) + max(xs)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5
    rx = max(1.8, (max(xs) - min(xs)) * 0.5)
    rz = max(1.8, (max(zs) - min(zs)) * 0.5)
    return round(cx, 2), round(cz, 2), round(rx, 2), round(rz, 2)


def pt_dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def poly_center_px(poly: list[dict[str, float]]) -> tuple[float, float]:
    cx = sum(p["x"] for p in poly) / len(poly)
    cz = sum(p["z"] for p in poly) / len(poly)
    return world_to_px(cx, cz)


def near(img: np.ndarray, rgb: tuple[int, int, int], tol: float = 10.0) -> np.ndarray:
    return np.linalg.norm(img.astype(np.float32) - np.array(rgb, dtype=np.float32), axis=-1) <= tol


def build_fairway_spine(
    tee_px: tuple[float, float],
    green_px: tuple[float, float],
    fw_edt: np.ndarray,
    n_pts: int = 5,
    dogleg_px: tuple[float, float] | None = None,
) -> list[dict[str, float]]:
    """Build smooth fairwayPath spine following actual fairway centerline."""
    pts: list[tuple[float, float]] = []
    if dogleg_px is not None:
        raw = [tee_px, dogleg_px, green_px]
        # Interpolate along two legs
        for i in range(n_pts):
            t = i / (n_pts - 1)
            if t <= 0.5:
                u = t * 2.0
                px = raw[0][0] + (raw[1][0] - raw[0][0]) * u
                py = raw[0][1] + (raw[1][1] - raw[0][1]) * u
            else:
                u = (t - 0.5) * 2.0
                px = raw[1][0] + (raw[2][0] - raw[1][0]) * u
                py = raw[1][1] + (raw[2][1] - raw[1][1]) * u
            pts.append((px, py))
    else:
        for i in range(n_pts):
            t = i / (n_pts - 1)
            px = tee_px[0] + (green_px[0] - tee_px[0]) * t
            py = tee_px[1] + (green_px[1] - tee_px[1]) * t
            pts.append((px, py))

    out: list[dict[str, float]] = []
    h, w = fw_edt.shape
    for px, py in pts:
        ix = int(np.clip(round(px), 0, w - 1))
        iy = int(np.clip(round(py), 0, h - 1))
        hw_px = float(fw_edt[iy, ix])
        # Gently bias intermediate points slightly toward medial axis if inside/near fairway
        hw_m = max(9.5, min(26.0, hw_px * SCALE if hw_px > 4 else 14.0))
        d = px_pt(px, py)
        d["halfWidth"] = round(hw_m, 1)
        out.append(d)
    return out


# Exact Golfclub Morsum auf Sylt scorecard (golf-morsum-scorekarte.png)
# Order & tee pads verified hole-by-hole against karte-golfplatz-morsum-sylt.jpg (Städler Golf Courses)
HOLE_SPECS: list[dict[str, Any]] = [
    {"number": 1,  "name": "Am Reetdach",     "par": 4, "si": 7,  "y": 349, "r": 297, "tee_px": (642, 1172),  "tee_w_px": (718, 1188),  "green_px": (1095, 1364), "dogleg_px": (918, 1260)},
    {"number": 2,  "name": "Zum Deich",       "par": 3, "si": 11, "y": 154, "r": 142, "tee_px": (1248, 1455), "tee_w_px": (1238, 1495), "green_px": (1207, 1688), "dogleg_px": None},
    {"number": 3,  "name": "Südwiese",        "par": 4, "si": 1,  "y": 368, "r": 319, "tee_px": (1112, 1688), "tee_w_px": (1035, 1682), "green_px": (599, 1569),  "dogleg_px": (812, 1664)},
    {"number": 4,  "name": "Marschblick",     "par": 4, "si": 5,  "y": 368, "r": 309, "tee_px": (615, 1478),  "tee_w_px": (685, 1510),  "green_px": (1160, 1481), "dogleg_px": (940, 1528)},
    {"number": 5,  "name": "Kleiner Knick",   "par": 3, "si": 15, "y": 172, "r": 145, "tee_px": (1120, 1318), "tee_w_px": (1114, 1278), "green_px": (1111, 1078), "dogleg_px": None},
    {"number": 6,  "name": "Wattenmeer",      "par": 5, "si": 3,  "y": 519, "r": 438, "tee_px": (1395, 1022), "tee_w_px": (1460, 980),  "green_px": (1973, 678),  "dogleg_px": (1710, 880)},
    {"number": 7,  "name": "Inselteich",      "par": 4, "si": 17, "y": 275, "r": 232, "tee_px": (1912, 598),  "tee_w_px": (1855, 628),  "green_px": (1559, 767),  "dogleg_px": (1720, 685)},
    {"number": 8,  "name": "Steinbrücke",     "par": 4, "si": 9,  "y": 277, "r": 236, "tee_px": (1485, 668),  "tee_w_px": (1456, 728),  "green_px": (1297, 1012), "dogleg_px": (1412, 855)},
    {"number": 9,  "name": "Gegenwind",       "par": 5, "si": 13, "y": 434, "r": 370, "tee_px": (1142, 1014), "tee_w_px": (1048, 1000), "green_px": (500, 857),   "dogleg_px": (765, 955)},
    {"number": 10, "name": "Uasterhörn",      "par": 4, "si": 4,  "y": 408, "r": 349, "tee_px": (482, 768),   "tee_w_px": (555, 792),   "green_px": (1096, 894),  "dogleg_px": (845, 835)},
    {"number": 11, "name": "Heidekamm",       "par": 5, "si": 8,  "y": 449, "r": 383, "tee_px": (1098, 812),  "tee_w_px": (1018, 770),  "green_px": (606, 407),   "dogleg_px": (760, 625)},
    {"number": 12, "name": "Hindenburgdamm",  "par": 4, "si": 6,  "y": 398, "r": 340, "tee_px": (618, 302),   "tee_w_px": (702, 268),   "green_px": (1211, 208),  "dogleg_px": (940, 195)},
    {"number": 13, "name": "Am Wäldchen",     "par": 3, "si": 14, "y": 180, "r": 159, "tee_px": (1314, 198),  "tee_w_px": (1355, 218),  "green_px": (1545, 306),  "dogleg_px": None},
    {"number": 14, "name": "Dünenzug",        "par": 5, "si": 10, "y": 469, "r": 395, "tee_px": (1502, 422),  "tee_w_px": (1418, 390),  "green_px": (839, 322),   "dogleg_px": (1115, 340)},
    {"number": 15, "name": "Strandhafer",     "par": 4, "si": 12, "y": 374, "r": 319, "tee_px": (736, 444),   "tee_w_px": (812, 472),   "green_px": (1313, 578),  "dogleg_px": (1095, 540)},
    {"number": 16, "name": "Teichinsel",      "par": 4, "si": 16, "y": 291, "r": 252, "tee_px": (1416, 610),  "tee_w_px": (1375, 650),  "green_px": (1253, 915),  "dogleg_px": (1222, 742)},
    {"number": 17, "name": "Glockenblume",    "par": 3, "si": 18, "y": 152, "r": 137, "tee_px": (1258, 1122), "tee_w_px": (1245, 1165), "green_px": (1209, 1343), "dogleg_px": None},
    {"number": 18, "name": "Heimwärts",       "par": 4, "si": 2,  "y": 372, "r": 316, "tee_px": (1138, 1418), "tee_w_px": (1052, 1414), "green_px": (561, 1325),  "dogleg_px": (808, 1392)},
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--inspect", action="store_true")
    args = ap.parse_args()

    app = np.asarray(Image.open(APP_PNG).convert("RGB"))
    sat = np.asarray(Image.open(SAT_JPG).convert("RGB"))
    mosaic = np.load(MOSAIC_NPY)
    h, w, _ = app.shape

    # 1) Extract Apple Maps vector layers
    fw_raw = near(app, (176, 212, 136), 8)
    gr_raw = near(app, (194, 230, 160), 9)
    bk_raw = near(app, (244, 240, 216), 8)
    wt_raw = near(app, (158, 216, 242), 10)
    rc_raw = near(app, (190, 220, 150), 7)

    # Fairways: >= 3500 px (gives exact 18 fairways!)
    fw_lbl, nfw = label(fw_raw)
    fairways: list[tuple[np.ndarray, tuple[float, float]]] = []
    for i, sl in enumerate(find_objects(fw_lbl), start=1):
        if sl is None: continue
        sm = fw_lbl[sl] == i
        if sm.sum() >= 3500:
            m = np.zeros_like(fw_raw)
            m[sl] = sm
            ys, xs = np.where(sm)
            fairways.append((m, (float(xs.mean() + sl[1].start), float(ys.mean() + sl[0].start))))
    print(f"Extracted {len(fairways)} fairway components", flush=True)

    # Play greens: match closest green comp (800..2200 px) to each HOLE_SPEC green_px
    gr_lbl, ngr = label(gr_raw)
    gr_slices = find_objects(gr_lbl)
    gr_cands: list[tuple[int, np.ndarray, tuple[float, float]]] = []
    for i, sl in enumerate(gr_slices, start=1):
        if sl is None: continue
        sm = gr_lbl[sl] == i
        cnt = int(sm.sum())
        if 800 <= cnt <= 2400:
            m = np.zeros_like(gr_raw)
            m[sl] = sm
            ys, xs = np.where(sm)
            gr_cands.append((i, m, (float(xs.mean() + sl[1].start), float(ys.mean() + sl[0].start))))

    # 1b) Real sand bunkers extracted DIRECTLY from course_satellite.jpg (replaces outdated Apple Maps vector!)
    # Apple Maps vector had phantom bunkers (e.g. H18/H10/H3) and missed/shifted real sand bunkers.
    sat_im = Image.open(SAT_JPG).convert("RGB")
    if sat_im.size != (w, h):
        sat_im = sat_im.resize((w, h))
    sat_f = np.asarray(sat_im).astype(np.float32)
    sr, sg, sb = sat_f[..., 0], sat_f[..., 1], sat_f[..., 2]
    slum = 0.299 * sr + 0.587 * sg + 0.114 * sb

    # 6) Accurate roads & paths traced directly from course_satellite.jpg
    paths = [
        # P0: Uasterhörn (west boundary road following actual asphalt bends past clubhouse & Gungwai)
        {"width": 5.5, "points": [px_pt(550, 1880), px_pt(536, 1750), px_pt(528, 1600), px_pt(522, 1495), px_pt(508, 1300), px_pt(490, 1100), px_pt(465, 920), px_pt(432, 678), px_pt(505, 500), px_pt(586, 336)]},
        # P1: Zum Wäldchen (northern cross road separating H12-14 & H11-15)
        {"width": 3.4, "points": [px_pt(10, 150), px_pt(586, 336), px_pt(900, 416), px_pt(1210, 492), px_pt(1498, 560), px_pt(1685, 608)]},
        # P2: Central clubhouse lane -> central N-S drainage road -> brick bridge -> SE coastal dike road along H6
        {"width": 2.8, "points": [px_pt(432, 678), px_pt(720, 742), px_pt(1055, 818), px_pt(1168, 845), px_pt(1238, 995), px_pt(1306, 1140), px_pt(1585, 1022), px_pt(1895, 888), px_pt(2190, 755)]},
        # P3: South inner cart path (from brick bridge road past H17/H2 curving cleanly OUTSIDE H2 green!)
        {"width": 2.4, "points": [px_pt(1306, 1140), px_pt(1258, 1300), px_pt(1242, 1485), px_pt(1264, 1618), px_pt(1254, 1708), px_pt(1208, 1756), px_pt(1130, 1750), px_pt(1055, 1732)]},
        # P4: Small north farm extension along Uasterhörn
        {"width": 2.8, "points": [px_pt(586, 336), px_pt(650, 92)]},
        # P5: SW Gungwai road joining Uasterhörn
        {"width": 4.2, "points": [px_pt(0, 1748), px_pt(290, 1665), px_pt(528, 1600)]},
        # P6: Hindenburgdamm northern railway track
        {"width": 6.5, "points": [px_pt(0, 18), px_pt(560, 56), px_pt(1180, 108), px_pt(1800, 158), px_pt(2192, 186)]},
    ]

    # Build strict road-exclusion mask (never detect white asphalt/cart-path pixels as sand bunkers!)
    road_excl_img = Image.new("L", (w, h), 0)
    redr = ImageDraw.Draw(road_excl_img)
    for pobj in paths:
        pl = [world_to_px(pt["x"], pt["z"]) for pt in pobj["points"]]
        redr.line(pl, fill=255, width=max(14, int(round((pobj["width"] + 6.0) / SCALE))))
    road_excl = np.asarray(road_excl_img) > 0
    # Exclude clubhouse building/parking apron, H1 chipping green apron, and H2 SE concrete corner
    yy_b, xx_b = np.mgrid[0:h, 0:w]
    road_excl |= ((xx_b >= 490) & (xx_b <= 670) & (yy_b >= 960) & (yy_b <= 1150))  # clubhouse & parking
    road_excl |= ((xx_b >= 660) & (xx_b <= 775) & (yy_b >= 1235) & (yy_b <= 1320))  # chipping green border
    road_excl |= ((xx_b >= 1090) & (xx_b <= 1265) & (yy_b >= 1660) & (yy_b <= 1760))  # SE path loop near H2
    road_excl |= ((xx_b >= 1135) & (xx_b <= 1215) & (yy_b >= 1345) & (yy_b <= 1435))  # star-shaped path junction H1/H17

    play_zone_for_bunkers = binary_dilation(fw_raw | gr_raw, iterations=22) & (~road_excl) & (~binary_dilation(wt_raw, iterations=3))
    # True warm ivory sand pixels on course_satellite.jpg
    is_sand = (sr > 118) & (sg > 112) & (sb > 88) & ((sr - sb) > 5) & ((sr - sb) < 42) & (slum > 112) & play_zone_for_bunkers
    # Remove 1px noise and tiny bright specs
    is_sand = binary_erosion(binary_dilation(is_sand, iterations=1), iterations=1)
    # Exclude extreme course borders (village/edge)
    is_sand &= (xx_b > 475) & (xx_b < 2080) & (yy_b > 130) & (yy_b < 1760)
    bk_lbl, nbk = label(is_sand)
    bunkers_px: list[tuple[tuple[float, float], list[dict[str, float]]]] = []
    for i, sl in enumerate(find_objects(bk_lbl), start=1):
        if sl is None: continue
        sm = bk_lbl[sl] == i
        cnt = int(sm.sum())
        if 35 <= cnt <= 2000:
            ys, xs = np.where(sm)
            cx, cy = float(xs.mean() + sl[1].start), float(ys.mean() + sl[0].start)
            m = np.zeros_like(is_sand)
            m[sl] = sm
            contour = trace_mask_contour(binary_fill_holes(m), eps_px=1.6, min_pts=6)
            if len(contour) >= 5:
                bunkers_px.append(((cx, cy), contour))
    print(f"Extracted {len(bunkers_px)} REAL satellite sand bunkers", flush=True)

    # Inland ponds (1500..50000 px) + island in W4
    wt_lbl, nwt = label(wt_raw)
    wt_slices = find_objects(wt_lbl)
    shared_zones: list[dict[str, Any]] = []
    pond_masks: list[np.ndarray] = []
    w_idx = 0
    for i, sl in enumerate(wt_slices, start=1):
        if sl is None: continue
        sm = wt_lbl[sl] == i
        cnt = int(sm.sum())
        if 1500 < cnt < 50000:
            m = np.zeros_like(wt_raw)
            m[sl] = sm
            w_idx += 1
            pond_masks.append(m)
            filled = binary_fill_holes(m)
            contour = trace_mask_contour(filled, eps_px=2.2, min_pts=8)
            ys, xs = np.where(sm)
            c_world = px_pt(float(xs.mean() + sl[1].start), float(ys.mean() + sl[0].start))
            w_y = sample_dem_y(mosaic, c_world["x"], c_world["z"])
            shared_zones.append({
                "id": f"morsum-pond-{w_idx}",
                "surface": "water",
                "contour": contour,
                "depth": 1.3,
                "elevation": w_y,
            })
            # Extract island inside pond if present (Hole 6 island pond!)
            islands = filled & (~m)
            if islands.sum() > 200:
                il, ni = label(islands)
                for j, isl in enumerate(find_objects(il), start=1):
                    if isl is None: continue
                    ism = il[isl] == j
                    if ism.sum() > 200:
                        im = np.zeros_like(wt_raw)
                        im[isl] = ism
                        ic = trace_mask_contour(im, eps_px=1.6, min_pts=6)
                        shared_zones.append({
                            "id": f"morsum-pond-{w_idx}-island",
                            "surface": "deep_rough",
                            "contour": ic,
                        })
    print(f"Extracted {w_idx} inland ponds", flush=True)

    # Practice / putting greens near clubhouse (G5630 around 721, 1283 & G4702 around 622, 1065)
    for i, sl in enumerate(gr_slices, start=1):
        if sl is None: continue
        sm = gr_lbl[sl] == i
        cnt = int(sm.sum())
        if cnt < 300 or cnt > 1250:
            continue
        ys, xs = np.where(sm)
        cx, cy = float(xs.mean() + sl[1].start), float(ys.mean() + sl[0].start)
        if 560 < cx < 660 and 1000 < cy < 1130:
            m = np.zeros_like(gr_raw)
            m[sl] = sm
            shared_zones.append({
                "id": "morsum-putting-green",
                "surface": "green",
                "contour": trace_mask_contour(binary_fill_holes(m), eps_px=1.8, min_pts=8),
            })
        elif 670 < cx < 770 and 1240 < cy < 1330:
            m = np.zeros_like(gr_raw)
            m[sl] = sm
            shared_zones.append({
                "id": "morsum-chipping-green",
                "surface": "green",
                "contour": trace_mask_contour(binary_fill_holes(m), eps_px=1.8, min_pts=8),
            })

    # Driving range polygon (east of clubhouse: x=620..1040, y=1025..1170)
    shared_zones.append({
        "id": "morsum-driving-range",
        "surface": "driving_range",
        "contour": [
            px_pt(635, 1045),
            px_pt(1035, 1082),
            px_pt(1025, 1175),
            px_pt(632, 1142),
        ],
    })

    # 2) Build 18 holes matched to exact fairways, greens, and closest bunkers
    holes: list[dict[str, Any]] = []
    used_fw: set[int] = set()
    used_gr: set[int] = set()

    # Pre-match each hole to its best fairway (closest to midpoint between tee and green)
    hole_fw_idx: dict[int, int] = {}
    hole_gr_idx: dict[int, int] = {}
    fw_edt = distance_transform_edt(fw_raw)
    for spec in HOLE_SPECS:
        hn = spec["number"]
        # Green match
        best_gi, best_gd = -1, 1e9
        for gi, (_, _, gc) in enumerate(gr_cands):
            if gi in used_gr:
                continue
            d = pt_dist(gc, spec["green_px"])
            if d < best_gd:
                best_gd, best_gi = d, gi
        used_gr.add(best_gi)
        hole_gr_idx[hn] = best_gi

        # Fairway match (closest to tee/dogleg/green average)
        mid_px = (
            spec["dogleg_px"]
            if spec["dogleg_px"] is not None
            else ((spec["tee_px"][0] + spec["green_px"][0]) * 0.5, (spec["tee_px"][1] + spec["green_px"][1]) * 0.5)
        )
        best_fi, best_fd = -1, 1e9
        for fi, (fm, fc) in enumerate(fairways):
            if fi in used_fw:
                continue
            # Also prefer fairways that actually contain mid_px
            ix = int(np.clip(round(mid_px[0]), 0, w - 1))
            iy = int(np.clip(round(mid_px[1]), 0, h - 1))
            bonus = -120.0 if fm[iy, ix] else 0.0
            d = pt_dist(fc, mid_px) + bonus
            if d < best_fd:
                best_fd, best_fi = d, fi
        used_fw.add(best_fi)
        hole_fw_idx[hn] = best_fi

    # Assign each bunker to nearest hole green/fairway center
    hole_bunkers: dict[int, list[dict[str, Any]]] = {s["number"]: [] for s in HOLE_SPECS}
    for (bx, by), bcontour in bunkers_px:
        best_hn, best_bd = 1, 1e9
        for spec in HOLE_SPECS:
            hn = spec["number"]
            d_g = pt_dist((bx, by), spec["green_px"])
            mid = spec["dogleg_px"] or ((spec["tee_px"][0] + spec["green_px"][0]) * 0.5, (spec["tee_px"][1] + spec["green_px"][1]) * 0.5)
            d_m = pt_dist((bx, by), mid)
            d = min(d_g, d_m)
            if d < best_bd:
                best_bd, best_hn = d, hn
        cx, cz, rx, rz = poly_stats(bcontour)
        hole_bunkers[best_hn].append({
            "x": cx, "z": cz, "rx": rx, "rz": rz,
            "depth": 0.85,
            "contour": bcontour,
        })

    fw_edt = distance_transform_edt(fw_raw)
    for spec in HOLE_SPECS:
        hn = spec["number"]
        fm, _ = fairways[hole_fw_idx[hn]]
        _, gm, g_cent = gr_cands[hole_gr_idx[hn]]

        # Clean up Hole 18's Apple Maps fairway contour: remove stray south hook wrapping west of Pond 9
        if hn == 18:
            yy_f, xx_f = np.mgrid[0:h, 0:w]
            fm = fm & ~((xx_f < 650) & (yy_f > 1368))
            # Keep only the main connected fairway body
            l18, n18 = label(fm)
            if n18 > 1:
                sizes = [(int((l18 == k).sum()), k) for k in range(1, n18 + 1)]
                sizes.sort(reverse=True)
                fm = l18 == sizes[0][1]

        fw_contour = trace_mask_contour(binary_fill_holes(fm), eps_px=2.2, min_pts=10)
        gr_contour = trace_mask_contour(binary_fill_holes(gm), eps_px=1.6, min_pts=10)
        gcx, gcz, grx, grz = poly_stats(gr_contour)
        g_elev = sample_dem_y(mosaic, gcx, gcz)

        # Compute slight real green slope from DGM1
        gx_p = sample_dem_y(mosaic, gcx + 6.0, gcz)
        gx_m = sample_dem_y(mosaic, gcx - 6.0, gcz)
        gz_p = sample_dem_y(mosaic, gcx, gcz + 6.0)
        gz_m = sample_dem_y(mosaic, gcx, gcz - 6.0)
        slope_x = round(max(-0.025, min(0.025, (gx_p - gx_m) / 12.0)), 4)
        slope_z = round(max(-0.025, min(0.025, (gz_p - gz_m) / 12.0)), 4)

        tee_men = px_pt(*spec["tee_px"])
        tee_women = px_pt(*spec["tee_w_px"])
        tee_men["rx"] = 5.5
        tee_men["rz"] = 4.0
        tee_women["rx"] = 5.0
        tee_women["rz"] = 3.5

        fw_path = build_fairway_spine(spec["tee_px"], g_cent, fw_edt, n_pts=5, dogleg_px=spec["dogleg_px"])
        calc_dist = sum(
            math.hypot(fw_path[i + 1]["x"] - fw_path[i]["x"], fw_path[i + 1]["z"] - fw_path[i]["z"])
            for i in range(len(fw_path) - 1)
        )
        print(f"  H{hn:2d} Par {spec['par']} SI {spec['si']:2d}: card={spec['y']}m calc={calc_dist:.0f}m green=({gcx:.1f},{gcz:.1f}) z={g_elev:.2f}m bnk={len(hole_bunkers[hn])}")

        holes.append({
            "number": hn,
            "name": spec["name"],
            "par": spec["par"],
            "strokeIndex": spec["si"],
            "distanceMen": spec["y"],
            "distanceWomen": spec["r"],
            "teeMen": tee_men,
            "teeWomen": tee_women,
            "fairwayPath": fw_path,
            "fairwayContours": [fw_contour],
            "green": {
                "x": gcx,
                "z": gcz,
                "rx": grx,
                "rz": grz,
                "elevation": g_elev,
                "slopeX": slope_x,
                "slopeZ": slope_z,
                "pinOffset": {"x": 0.0, "z": 0.0},
                "contour": gr_contour,
            },
            "bunkers": hole_bunkers[hn],
            "water": [],
            "trees": [],
            "elevationNodes": [],
        })

    # 3) Real satellite-verified hedgerow Knicks, bush clumps & woodland (matches sat_audit_full.png!)
    from scipy.ndimage import uniform_filter
    lum = slum
    ml = uniform_filter(lum, size=7)
    ml2 = uniform_filter(lum * lum, size=7)
    std_l = np.sqrt(np.maximum(0.0, ml2 - ml * ml))

    # Tight clearance: keep ALL real hedgerow Knicks along fairways & roads (H18 north hedge, Uasterhörn!),
    # only clearing actual asphalt/gravel road beds, fairways, greens, ponds & immediate tee pads!
    yy, xx = np.mgrid[0:h, 0:w]
    play_clear = (
        binary_dilation(fw_raw, iterations=3)
        | binary_dilation(gr_raw, iterations=6)
        | binary_dilation(wt_raw, iterations=4)
        | binary_dilation(is_sand, iterations=4)
    )
    for spec in HOLE_SPECS:
        for tx, ty in (spec["tee_px"], spec["tee_w_px"]):
            play_clear |= ((xx - tx) ** 2 + (yy - ty) ** 2) <= 28 ** 2
        gx_t, gy_t = spec["dogleg_px"] or spec["green_px"]
        vx, vy = gx_t - spec["tee_px"][0], gy_t - spec["tee_px"][1]
        vl = math.hypot(vx, vy) or 1.0
        for step_d in range(16, 68, 16):
            cx_c = spec["tee_px"][0] + (vx / vl) * step_d
            cy_c = spec["tee_px"][1] + (vy / vl) * step_d
            play_clear |= ((xx - cx_c) ** 2 + (yy - cy_c) ** 2) <= 20 ** 2
    play_clear |= ((xx - 600) ** 2 + (yy - 1030) ** 2) <= 56 ** 2
    play_clear |= ((xx - 2030) ** 2 + (yy - 620) ** 2) <= 46 ** 2
    path_img = Image.new("L", (w, h), 0)
    pdr = ImageDraw.Draw(path_img)
    for pobj in paths:
        pl = [world_to_px(pt["x"], pt["z"]) for pt in pobj["points"]]
        pw_px = max(10, int(round((pobj["width"] + 4.0) / SCALE)))
        pdr.line(pl, fill=255, width=pw_px)
    play_clear |= (np.asarray(path_img) > 0)
    not_play = ~play_clear

    # Exact dark bush/hedge/tree signature from course_satellite.jpg (catches narrow Knicks too!)
    canopy = (lum < 46) & (np.abs(sg - sr) < 18) & (np.abs(sg - sb) < 18) & not_play
    # Close tiny gaps within hedgerows/clumps, remove isolated 1-2px shadow speckles
    canopy = binary_erosion(binary_dilation(canopy, iterations=2), iterations=2)
    canopy &= (xx > 405) & (xx < 2180) & (yy > 95) & (yy < 1765)
    canopy &= ~((xx > 1300) & (yy > 1065))  # exclude SE Salzwiesen salt marsh
    canopy &= ~((xx > 1950) & (yy > 530))   # keep eastern field & lighthouse bluff open
    cl_lbl, ncl = label(canopy)
    cl_slices = find_objects(cl_lbl)
    forest_idx = 0
    for i, sl in enumerate(cl_slices, start=1):
        if sl is None: continue
        sm = cl_lbl[sl] == i
        area = int(sm.sum())
        if area >= 220:
            m = np.zeros_like(canopy)
            m[sl] = sm
            forest_idx += 1
            fc = trace_mask_contour(binary_fill_holes(m), eps_px=2.8 if area < 2000 else 4.0, min_pts=6)
            if len(fc) >= 5:
                shared_zones.append({
                    "id": f"morsum-forest-{forest_idx}",
                    "surface": "forest",
                    "woodland": True,
                    "contour": fc,
                })

    # Guarantee NE Wäldchen + signature tall pine copses + H18/Uasterhörn hedgerow Knicks
    explicit_woods: list[tuple[str, list[tuple[float, float]]]] = [
        ("morsum-wald-ne",       [(1648, 205), (2175, 240), (2152, 488), (1925, 578), (1548, 512), (1522, 360)]),
        ("morsum-copse-h9-h10",  [(692, 868), (855, 892), (855, 945), (684, 922)]),
        ("morsum-copse-h2-h4",   [(1025, 1552), (1122, 1562), (1126, 1632), (1022, 1624)]),
        ("morsum-hedge-h18-n",   [(585, 1280), (805, 1326), (802, 1344), (582, 1296)]),
        ("morsum-hedge-uast-h18",[(524, 1335), (546, 1340), (566, 1560), (544, 1555)]),
    ]
    for wid, wpts in explicit_woods:
        shared_zones.append({
            "id": wid,
            "surface": "forest",
            "woodland": True,
            "contour": [px_pt(x, y) for x, y in wpts],
        })
        forest_idx += 1
    print(f"Added {forest_idx} satellite-verified hedge/bush/woodland zones", flush=True)

    # Scatter wind-sculpted specimen trees on the smaller isolated dark canopy clumps (never on paths/tees/fairways)
    course_trees: list[dict[str, Any]] = []
    rng = np.random.default_rng(20261228)
    for i, sl in enumerate(cl_slices, start=1):
        if sl is None: continue
        sm = cl_lbl[sl] == i
        area = int(sm.sum())
        if 180 <= area < 2000:
            ys, xs = np.where(sm)
            count = max(1, min(3, area // 520))
            idxs = rng.choice(len(xs), size=count, replace=False)
            for k, idx in enumerate(idxs):
                tx, ty = float(xs[idx] + sl[1].start), float(ys[idx] + sl[0].start)
                if play_clear[int(ty), int(tx)]:
                    continue
                pt = px_pt(tx, ty)
                kind = "pine" if (i + k) % 2 == 0 else "deciduous"
                course_trees.append({
                    "x": pt["x"],
                    "z": pt["z"],
                    "kind": kind,
                    "scale": round(float(0.68 + rng.random() * 0.34), 2),
                })
    print(f"Added {len(course_trees)} specimen trees from satellite canopy")

    # 4) Organic golden fescue dune deep_rough patches strictly between fairways (ZERO overlap!)
    dune_zones_px = [
        ("morsum-dune-north-1", [(1228, 254), (1288, 244), (1350, 262), (1410, 290), (1418, 314), (1356, 322), (1270, 310), (1222, 286)]),
        ("morsum-dune-north-2", [(1002, 412), (1085, 422), (1178, 436), (1216, 460), (1160, 476), (1048, 466), (976, 444), (972, 424)]),
        ("morsum-dune-west-11", [(624, 588), (668, 624), (718, 666), (762, 704), (748, 732), (685, 704), (620, 650), (596, 610)]),
        ("morsum-meadow-h1",    [(912, 1138), (978, 1132), (1012, 1152), (1002, 1184), (940, 1186), (902, 1166)]),
        ("morsum-meadow-h18",   [(748, 1456), (822, 1450), (885, 1452), (918, 1468), (898, 1486), (825, 1490), (745, 1480)]),
        ("morsum-meadow-h6",    [(1686, 780), (1735, 752), (1774, 754), (1778, 782), (1738, 808), (1692, 804)]),
        ("morsum-meadow-h15",   [(935, 626), (1035, 640), (1135, 660), (1178, 682), (1130, 702), (1022, 686), (924, 660), (912, 640)]),
        ("morsum-meadow-h3",    [(735, 1732), (835, 1742), (930, 1748), (942, 1770), (838, 1772), (732, 1756)]),
        ("morsum-dune-h17",     [(1148, 1228), (1166, 1224), (1176, 1255), (1176, 1318), (1162, 1344), (1148, 1312), (1144, 1265)]),
        ("morsum-dune-h12-n",   [(845, 126), (940, 122), (1042, 128), (1105, 142), (1076, 158), (958, 156), (858, 150)]),
    ]
    for dz_id, pts_px in dune_zones_px:
        shared_zones.append({
            "id": dz_id,
            "surface": "deep_rough",
            "contour": [px_pt(x, y) for x, y in pts_px],
        })

    # 5) Wadden Sea coastline (SE water edge directly from Apple Maps water blob!)
    coast_mask = np.zeros_like(wt_raw)
    for i in range(1, nwt + 1):
        m = wt_lbl == i
        if m.sum() >= 50000:
            coast_mask |= m
    # Land = everything NOT in Wadden Sea, expanded cleanly to outer bounds
    land_mask = ~coast_mask
    # Trace boundary between land and Wadden Sea cleanly as a single world land polygon
    land_poly_px = [
        (-120, -120),
        (APP_W + 140, -120),
        (APP_W + 140, 1220),
        (2192, 1255),
        (2020, 1410),
        (1840, 1575),
        (1655, 1720),
        (1475, 1815),
        (1290, 1882),
        (1290, APP_H + 140),
        (-120, APP_H + 140),
    ]
    # Note: let's refine the exact waterline from coast_mask where each column transitions from land -> water
    coast_pts: list[dict[str, float]] = []
    # Top, east edge down to water
    coast_pts.append(px_pt(-140, -140))
    coast_pts.append(px_pt(APP_W + 140, -140))
    for rx in range(w - 1, -1, -48):
        col = coast_mask[:, rx]
        if col.any():
            first_y = int(np.argmax(col))
            if first_y > 0 and first_y < h - 10:
                if rx == w - 1:
                    coast_pts.append(px_pt(APP_W + 140, first_y - 30))
                coast_pts.append(px_pt(rx, first_y))
    coast_pts.append(px_pt(1260, APP_H + 140))
    coast_pts.append(px_pt(-140, APP_H + 140))
    # Sort the curved shoreline vertices cleanly? Actually they're already ordered NE->SW because rx counts down!

    # (paths defined earlier so play_clear masks exact road geometry!)

    # 7) Authentic Golfclub Morsum landmarks & structures
    club_pt = px_pt(600, 1015)  # Historic white Reetdachhaus facing Putting Green & H1/H18!
    bridge_pt = px_pt(1265, 1082)  # Small brick arch bridge over drainage ditch (impression-05.jpg!)
    lh_pt = px_pt(2030, 620)  # Open coastal bluff overlooking Hole 6 green & Wadden Sea

    structures: list[dict[str, Any]] = [
        {
            "id": "morsum-clubhouse",
            "kind": "morsum_clubhouse",
            "x": club_pt["x"],
            "z": club_pt["z"],
            "yaw": round(math.radians(-78), 3),
        },
        {
            "id": "morsum-brick-bridge-1",
            "kind": "brick_bridge",
            "x": bridge_pt["x"],
            "z": bridge_pt["z"],
            "yaw": round(math.radians(68), 3),
            "width": 3.8,
            "depth": 8.4,
        },
        # Second small brick footbridge near Hole 6/7 pond channel
        {
            "id": "morsum-brick-bridge-2",
            "kind": "brick_bridge",
            "x": px_pt(1465, 815)["x"],
            "z": px_pt(1465, 815)["z"],
            "yaw": round(math.radians(-22), 3),
            "width": 3.2,
            "depth": 7.2,
        },
        # Iconic Sylt Lighthouse on the elevated northeast Wadden Sea ridge (requested landmark)
        {
            "id": "morsum-lighthouse",
            "kind": "lighthouse",
            "x": lh_pt["x"],
            "z": lh_pt["z"],
            "height": 44,
            "radius": 4.2,
        },
        # Signature vibrant Hortensien flower beds (impression-03.jpg, impression-06.jpg, impression-google.png)
        {"id": "morsum-hortensien-club-1", "kind": "flower_bed", "x": px_pt(648, 1042)["x"], "z": px_pt(648, 1042)["z"], "width": 7.5, "depth": 3.2},
        {"id": "morsum-hortensien-club-2", "kind": "flower_bed", "x": px_pt(615, 1118)["x"], "z": px_pt(615, 1118)["z"], "width": 8.0, "depth": 3.6},
        {"id": "morsum-hortensien-h1",     "kind": "flower_bed", "x": px_pt(710, 1218)["x"], "z": px_pt(710, 1218)["z"], "width": 7.0, "depth": 4.5},
        {"id": "morsum-hortensien-h1-tee", "kind": "flower_bed", "x": px_pt(770, 1170)["x"], "z": px_pt(770, 1170)["z"], "width": 5.5, "depth": 3.4},
        {"id": "morsum-hortensien-h18",    "kind": "flower_bed", "x": px_pt(612, 1295)["x"], "z": px_pt(612, 1295)["z"], "width": 9.0, "depth": 5.0},
        {"id": "morsum-hortensien-h6-tee", "kind": "flower_bed", "x": px_pt(1445, 1042)["x"],"z": px_pt(1445, 1042)["z"],"width": 6.5, "depth": 3.8},
        {"id": "morsum-hortensien-h10",    "kind": "flower_bed", "x": px_pt(535, 735)["x"],  "z": px_pt(535, 735)["z"],  "width": 7.0, "depth": 4.0},
        {"id": "morsum-hortensien-h5",     "kind": "flower_bed", "x": px_pt(1152, 1295)["x"],"z": px_pt(1152, 1295)["z"],"width": 6.0, "depth": 3.5},
        {"id": "morsum-hortensien-h12",    "kind": "flower_bed", "x": px_pt(675, 325)["x"],  "z": px_pt(675, 325)["z"],  "width": 6.5, "depth": 4.0},
        # Wooden Sylt golf shelters (Schutzhütten)
        {"id": "morsum-shelter-h6",  "kind": "sylt_shelter", "x": px_pt(1425, 930)["x"],  "z": px_pt(1425, 930)["z"],  "yaw": 0.4},
        {"id": "morsum-shelter-h12", "kind": "sylt_shelter", "x": px_pt(640, 265)["x"],   "z": px_pt(640, 265)["z"],   "yaw": 1.6},
        {"id": "morsum-shelter-h3",  "kind": "sylt_shelter", "x": px_pt(1140, 1625)["x"], "z": px_pt(1140, 1625)["z"], "yaw": -0.8},
        # Practice flags on driving range & putting green
        {"id": "morsum-flag-dr-1", "kind": "practice_flag", "x": px_pt(760, 1098)["x"], "z": px_pt(760, 1098)["z"]},
        {"id": "morsum-flag-dr-2", "kind": "practice_flag", "x": px_pt(855, 1106)["x"], "z": px_pt(855, 1106)["z"]},
        {"id": "morsum-flag-dr-3", "kind": "practice_flag", "x": px_pt(955, 1118)["x"], "z": px_pt(955, 1118)["z"]},
        {"id": "morsum-flag-pg-1", "kind": "practice_flag", "x": px_pt(622, 1052)["x"], "z": px_pt(622, 1052)["z"]},
        {"id": "morsum-flag-pg-2", "kind": "practice_flag", "x": px_pt(624, 1078)["x"], "z": px_pt(624, 1078)["z"]},
    ]

    # Reference overlays aligned in course-editor.html
    reference_overlays = [
        {
            "id": "satellite",
            "label": "Satellitenbild (Apple Maps)",
            "src": "./morsum/course_satellite.jpg",
            "originX": 0,
            "originZ": 0,
            "scaleX": round(SCALE * (2192.0 / 2196.0), 5),
            "scaleZ": round(SCALE * (1882.0 / 1884.0), 5),
            "rotationRad": 0,
            "imgCenterX": 1098,
            "imgCenterY": 942,
        },
        {
            "id": "vector",
            "label": "Apple-Vektorkarte (Bunker/Grüns)",
            "src": "./morsum/course_apple_maps.jpg",
            "originX": 0,
            "originZ": 0,
            "scaleX": SCALE,
            "scaleZ": SCALE,
            "rotationRad": 0,
            "imgCenterX": 1096,
            "imgCenterY": 941,
        },
        {
            "id": "sketch",
            "label": "Übersichtsplan (Städler 1–18)",
            "src": "./morsum/course_overview_sketch.jpg",
            "originX": -22.0,
            "originZ": -6.0,
            "scaleX": 1.21,
            "scaleZ": 1.19,
            "rotationRad": 0,
            "imgCenterX": 600,
            "imgCenterY": 731,
        },
    ]

    course_json: dict[str, Any] = {
        "id": "morsum",
        "name": "Golfclub Morsum auf Sylt",
        "location": "Morsum, Sylt (Ostspitze)",
        "par": 72,
        "environment": {
            "backdrop": "parkland-hills",
            "bounds": BOUNDS,
            "baseElevation": 0,
            "undulationAmp": 1,
            "coastline": {
                "landPolygons": [coast_pts],
                "seaLevelY": SEA_LEVEL_Y,
                "cliffHeightM": 0,
                "cliffTransitionM": 18,
                "oceanColor": "#3e7fa3",
                "shallowColor": "#63a1bd",
            },
            "paths": paths,
            "referenceOverlays": reference_overlays,
        },
        "elevationNodes": [],
        "sharedZones": shared_zones,
        "structures": structures,
        "trees": course_trees,
        "holes": holes,
    }

    OUT_COURSE.write_text(json.dumps(course_json, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {OUT_COURSE.name}: {OUT_COURSE.stat().st_size / 1024:.1f} KB, 18 holes, Par 72")

    if args.inspect:
        OUT_INSPECT_DIR.mkdir(parents=True, exist_ok=True)
        base = Image.open(SAT_JPG).convert("RGBA")
        if base.size != (w, h):
            base = base.resize((w, h))
        ov = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        dr = ImageDraw.Draw(ov)

        def to_px_list(poly: list[dict[str, float]]) -> list[tuple[float, float]]:
            return [world_to_px(p["x"], p["z"]) for p in poly]

        for sz in shared_zones:
            pts = to_px_list(sz["contour"])
            if len(pts) < 3:
                continue
            col = {
                "water": (40, 155, 255, 130),
                "forest": (20, 90, 35, 95),
                "deep_rough": (210, 170, 50, 75),
                "green": (30, 235, 140, 130),
                "driving_range": (130, 200, 90, 80),
            }.get(sz["surface"], (200, 200, 200, 60))
            dr.polygon(pts, fill=col)

        for ho in holes:
            for fc in ho["fairwayContours"]:
                dr.polygon(to_px_list(fc), fill=(60, 210, 95, 110), outline=(170, 255, 190, 200))
            dr.polygon(to_px_list(ho["green"]["contour"]), fill=(0, 255, 170, 185), outline=(255, 255, 255, 240))
            for bk in ho["bunkers"]:
                dr.polygon(to_px_list(bk["contour"]), fill=(255, 220, 65, 215))
            # Spine + tee markers + hole number
            sp = to_px_list(ho["fairwayPath"])
            dr.line(sp, fill=(255, 255, 255, 210), width=2)
            tx, ty = world_to_px(ho["teeMen"]["x"], ho["teeMen"]["z"])
            wx_, wy_ = world_to_px(ho["teeWomen"]["x"], ho["teeWomen"]["z"])
            gx_, gy_ = world_to_px(ho["green"]["x"], ho["green"]["z"])
            dr.ellipse((tx - 7, ty - 7, tx + 7, ty + 7), fill=(255, 220, 0, 255), outline=(0, 0, 0, 255))
            dr.ellipse((wx_ - 5, wy_ - 5, wx_ + 5, wy_ + 5), fill=(235, 50, 50, 255), outline=(0, 0, 0, 255))
            dr.text((gx_ + 8, gy_ - 8), f"{ho['number']}", fill=(255, 255, 255, 255))

        for st in structures:
            sx, sy = world_to_px(st["x"], st["z"])
            col = {
                "morsum_clubhouse": (255, 80, 220, 255),
                "brick_bridge": (255, 140, 0, 255),
                "flower_bed": (255, 90, 170, 255),
                "lighthouse": (255, 40, 40, 255),
                "sylt_shelter": (180, 120, 60, 255),
                "practice_flag": (255, 255, 255, 255),
            }.get(st["kind"], (255, 255, 255, 255))
            r_dot = 12 if st["kind"] in ("morsum_clubhouse", "lighthouse") else 6
            dr.ellipse((sx - r_dot, sy - r_dot, sx + r_dot, sy + r_dot), fill=col, outline=(0, 0, 0, 255))

        comp = Image.alpha_composite(base, ov).convert("RGB")
        out_png = OUT_INSPECT_DIR / "morsum_inspect.png"
        comp.resize((1200, 1030)).save(out_png)
        print(f"Wrote inspect overlay {out_png}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
