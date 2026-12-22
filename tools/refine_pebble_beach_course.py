#!/usr/bin/env python3
"""
Generate packages/golf-core/src/course/pebble-beach.course.json directly from
pixel coordinates on apps/web/public/pebble-beach/course_satellite.jpg (2200 x 1548)
and the registered USGS 3DEP bare-earth DEM (tools/dgm1/cache/pebble_beach_3dep_3857.tif).

Usage:
  uv run --with pillow --with numpy --with scipy --with tifffile python3 tools/refine_pebble_beach_course.py --inspect
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import tifffile
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, binary_erosion, label, map_coordinates

REPO_ROOT = Path(__file__).resolve().parent.parent
SAT_PATH = REPO_ROOT / "apps/web/public/pebble-beach/course_satellite.jpg"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/pebble-beach.course.json"
OUT_INSPECT_DIR = REPO_ROOT / "tools/dgm1/out"
DEM_TIF = REPO_ROOT / "tools/dgm1/cache/pebble_beach_3dep_3857.tif"
DEM_META = REPO_ROOT / "tools/dgm1/cache/pebble_beach_3dep_3857.json"

# Registered EPSG:3857 frame for course_satellite.jpg (2200 x 1548)
SAT_W = 2200.0
SAT_H = 1548.0
IMG_CX = 1100.0
IMG_CY = 774.0
SAT_XMIN = -13576034.20
SAT_XMAX = -13572643.56
SAT_YMIN = 4377449.62
SAT_YMAX = 4379810.92
CENTER_LAT_DEG = 36.568
M_FACTOR = math.cos(math.radians(CENTER_LAT_DEG))
SAT_XC = 0.5 * (SAT_XMIN + SAT_XMAX)
SAT_YC = 0.5 * (SAT_YMIN + SAT_YMAX)
SCALE_X = (SAT_XMAX - SAT_XMIN) * M_FACTOR / SAT_W  # ~1.23782 m/px
SCALE_Z = (SAT_YMAX - SAT_YMIN) * M_FACTOR / SAT_H  # ~1.22512 m/px

BOUNDS = {"minX": -980, "maxX": 1080, "minZ": -740, "maxZ": 780}
SEA_LEVEL_NAVD88 = 1.22


def px(x: float, y: float) -> dict[str, float]:
    """Convert pixel (x, y) on 2200x1548 course_satellite.jpg to world metres."""
    return {
        "x": round((x - IMG_CX) * SCALE_X, 2),
        "z": round((y - IMG_CY) * SCALE_Z, 2),
    }


def world_to_px(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SCALE_X + IMG_CX, wz / SCALE_Z + IMG_CY)


def poly_px(pts: list[tuple[float, float]]) -> list[dict[str, float]]:
    return [px(x, y) for x, y in pts]


def fairway_from_spine(
    spine: list[tuple[float, float, float]],
) -> tuple[list[dict[str, float]], list[dict[str, float]]]:
    """Build fairwayPath + smooth polygon contour from (px_x, px_y, half_width_px) spine."""
    path: list[dict[str, float]] = []
    left: list[tuple[float, float]] = []
    right: list[tuple[float, float]] = []
    for i, (x, y, hw) in enumerate(spine):
        w = px(x, y)
        path.append({"x": w["x"], "z": w["z"], "halfWidth": round(hw * 0.5 * (SCALE_X + SCALE_Z), 1)})
        prev = spine[max(0, i - 1)]
        nxt = spine[min(len(spine) - 1, i + 1)]
        tx, ty = nxt[0] - prev[0], nxt[1] - prev[1]
        tlen = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / tlen, tx / tlen
        left.append((x + nx * hw, y + ny * hw))
        right.append((x - nx * hw, y - ny * hw))
    # Rounded end caps
    x0, y0, hw0 = spine[0]
    x1, y1 = spine[1][0], spine[1][1]
    l0 = math.hypot(x1 - x0, y1 - y0) or 1.0
    dx0, dy0 = (x0 - x1) / l0, (y0 - y1) / l0
    cap_start = [(x0 + dx0 * hw0 * 0.65, y0 + dy0 * hw0 * 0.65)]

    xn, yn, hwn = spine[-1]
    xp, yp = spine[-2][0], spine[-2][1]
    ln = math.hypot(xn - xp, yn - yp) or 1.0
    dxn, dyn = (xn - xp) / ln, (yn - yp) / ln
    cap_end = [(xn + dxn * hwn * 0.65, yn + dyn * hwn * 0.65)]

    contour = poly_px(left + cap_end + list(reversed(right)) + cap_start)
    return path, contour


def ellipse_zone(
    cx_px: float,
    cy_px: float,
    rx_px: float,
    ry_px: float,
    rot_deg: float = 0.0,
    depth: float | None = None,
    n: int = 10,
) -> dict[str, Any]:
    c = px(cx_px, cy_px)
    rot = math.radians(rot_deg)
    cos_r, sin_r = math.cos(rot), math.sin(rot)
    contour: list[dict[str, float]] = []
    for k in range(n):
        a = (k / n) * math.tau
        lx = math.cos(a) * rx_px
        ly = math.sin(a) * ry_px
        contour.append(px(cx_px + lx * cos_r - ly * sin_r, cy_px + lx * sin_r + ly * cos_r))
    out: dict[str, Any] = {
        "x": c["x"],
        "z": c["z"],
        "rx": round(rx_px * SCALE_X, 2),
        "rz": round(ry_px * SCALE_Z, 2),
        "rotation": round(rot, 3),
        "contour": contour,
    }
    if depth is not None:
        out["depth"] = depth
    return out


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


def extract_coastline_polygon() -> list[dict[str, float]]:
    """Trace the main land shoreline directly from the USGS 3DEP bare-earth DEM."""
    dem = tifffile.imread(DEM_TIF)
    meta = json.loads(DEM_META.read_text(encoding="utf-8"))
    ext = meta["extent"]
    dh, dw = dem.shape

    # Sample DEM onto a clean 4 px grid covering bounds + 140m margin
    xs_w = np.linspace(BOUNDS["minX"] - 120, BOUNDS["maxX"] + 120, 460)
    zs_w = np.linspace(BOUNDS["minZ"] - 120, BOUNDS["maxZ"] + 120, 340)
    gx, gz = np.meshgrid(xs_w, zs_w)
    mx = SAT_XC + gx / M_FACTOR
    my = SAT_YC - gz / M_FACTOR
    dc = (mx - ext["xmin"]) / (ext["xmax"] - ext["xmin"]) * (dw - 1)
    dr = (ext["ymax"] - my) / (ext["ymax"] - ext["ymin"]) * (dh - 1)
    grid = map_coordinates(dem, [dr, dc], order=1, mode="nearest")

    # Main connected land mass above NAVD88 sea level + 0.35 m
    land = grid > (SEA_LEVEL_NAVD88 + 0.35)
    lbl, n = label(land)
    if n > 0:
        counts = np.bincount(lbl.ravel())
        counts[0] = 0
        main_id = int(counts.argmax())
        land = lbl == main_id

    # Extract ordered boundary along the ocean edge using contour-following (Moore neighborhood)
    padded = np.pad(land.astype(np.uint8), 1, mode="constant", constant_values=0)
    # Find starting pixel on north-west land border (top-left of image)
    ys, xs = np.where(padded == 1)
    start_r, start_c = int(ys[0]), int(xs[0])
    # 8-neighbors clockwise starting from West
    dirs = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]
    r, c = start_r, start_c
    b_idx = 0
    contour_rc: list[tuple[int, int]] = [(r, c)]
    for _ in range(12000):
        found = False
        for k in range(8):
            di = (b_idx + k) % 8
            nr, nc = r + dirs[di][0], c + dirs[di][1]
            if padded[nr, nc] == 1:
                b_idx = (di + 5) % 8
                r, c = nr, nc
                found = True
                break
        if not found or (r == start_r and c == start_c):
            break
        contour_rc.append((r, c))

    # Map back to world metres and simplify with Douglas-Peucker (eps = 5.5 m)
    pts_w = [
        (float(xs_w[max(0, min(len(xs_w) - 1, cc - 1))]), float(zs_w[max(0, min(len(zs_w) - 1, rr - 1))]))
        for rr, cc in contour_rc
    ]
    simp = douglas_peucker(pts_w, eps=5.5)
    # Clean closing duplicate
    if len(simp) > 2 and math.hypot(simp[0][0] - simp[-1][0], simp[0][1] - simp[-1][1]) < 2.0:
        simp.pop()
    print(f"Coastline extracted from USGS 3DEP: {len(contour_rc)} raw -> {len(simp)} simplified vertices")
    return [{"x": round(x, 1), "z": round(z, 1)} for x, z in simp]


def make_hole(
    number: int,
    name: str,
    par: int,
    si: int,
    blue_yds: int,
    red_yds: int,
    desc: str,
    tee_men_px: tuple[float, float],
    tee_women_px: tuple[float, float],
    fw_spine: list[tuple[float, float, float]],
    green_px: tuple[float, float, float, float, float],  # cx, cy, rx, ry, rot_deg
    pin_off_px: tuple[float, float],
    bunkers_px: list[tuple[float, float, float, float, float]],
    trees_px: list[tuple[float, float, float, str]] = (),
    extra_fw_polys: list[list[tuple[float, float]]] = (),
) -> dict[str, Any]:
    fp, fw_poly = fairway_from_spine(fw_spine)
    fw_polys = [fw_poly] + [poly_px(p) for p in extra_fw_polys]
    gcx, gcy, grx, gry, grot = green_px
    green = ellipse_zone(gcx, gcy, grx, gry, grot, n=12)
    green["elevation"] = 0.25
    green["slopeX"] = 0.006
    green["slopeZ"] = -0.008
    green["terrainWeight"] = 0.35
    green["pinOffset"] = {
        "x": round(pin_off_px[0] * SCALE_X, 2),
        "z": round(pin_off_px[1] * SCALE_Z, 2),
    }
    bunkers = [ellipse_zone(bx, by, brx, bry, brot, depth=0.85, n=10) for bx, by, brx, bry, brot in bunkers_px]
    trees = [
        {**px(tx, ty), "scale": sc, "kind": kind}
        for tx, ty, sc, kind in trees_px
    ]
    return {
        "number": number,
        "name": name,
        "par": par,
        "strokeIndex": si,
        "distanceMen": round(blue_yds * 0.9144),
        "distanceWomen": round(red_yds * 0.9144),
        "description": f"Blau {round(blue_yds * 0.9144)} m · Rot {round(red_yds * 0.9144)} m — {desc}",
        "teeMen": {**px(*tee_men_px), "rx": 5.5, "rz": 4.0},
        "teeWomen": {**px(*tee_women_px), "rx": 4.8, "rz": 3.5},
        "fairwayPath": fp,
        "fairwayContours": fw_polys,
        "green": green,
        "bunkers": bunkers,
        "water": [],
        "trees": trees,
    }


def build_course() -> dict[str, Any]:
    land_poly = extract_coastline_polygon()

    # Sandy beach coves locked directly onto pb_inspect_*.jpg white sand
    beaches = [
        # Hole 18 / Carmel Bay North beach cove
        poly_px([(428, 502), (468, 492), (512, 495), (552, 514), (542, 524), (506, 506), (465, 504), (428, 514)]),
        # Stillwater Cove sandy beach (between Beach Club Pier and Hole 6)
        poly_px([(935, 594), (988, 608), (1048, 646), (1102, 695), (1142, 745), (1162, 774), (1148, 782), (1120, 746), (1080, 698), (1030, 654), (976, 618), (930, 606)]),
        # Small rocky cove beach below Hole 17
        poly_px([(692, 632), (718, 658), (730, 668), (718, 676), (686, 642)]),
        # Carmel Beach (sweeping white sand bottom right below Hole 10 & 11)
        poly_px([(1592, 1120), (1622, 1175), (1650, 1235), (1662, 1300), (1672, 1365), (1710, 1365), (1696, 1280), (1670, 1196), (1626, 1135)]),
    ]

    # Cart paths & roads (17-Mile Drive, Palmero Way, coastal cart paths) in px
    paths_px: list[tuple[float, list[tuple[float, float]]]] = [
        # 17-Mile Drive (asphalt, 8m wide)
        (8.0, [(1005, 180), (1085, 255), (1120, 310), (1175, 375), (1245, 450), (1325, 535), (1440, 615), (1590, 745), (1705, 835), (1860, 965), (1995, 1065)]),
        # Palmero Way (asphalt, 7.5m wide)
        (7.5, [(650, 358), (765, 360), (880, 362), (995, 364), (1068, 355), (1120, 310)]),
        # Stillwater Cove coastal cart path (3m gravel)
        (3.0, [(430, 480), (520, 505), (610, 550), (705, 608), (725, 645)]),
        # Arrowhead Point / Hole 6-7-8-9 path (3m)
        (3.0, [(1250, 680), (1255, 765), (1258, 860), (1205, 935), (1125, 1015), (1095, 1050)]),
        (3.0, [(1258, 860), (1365, 905), (1465, 950), (1570, 1005), (1665, 1065), (1740, 1175)]),
        # Hole 14-15 diagonal road (5m)
        (5.0, [(1068, 355), (1145, 435), (1245, 530), (1270, 665)]),
    ]
    paths = [{"width": w, "points": poly_px(pts)} for w, pts in paths_px]

    # Del Monte Forest / Cypress groves (decorative forest zones matching dark tree canopy in sat image)
    forests_px: list[tuple[str, list[tuple[float, float]]]] = [
        ("pb-forest-nw", [(340, 175), (495, 165), (505, 240), (390, 290)]),
        ("pb-forest-central-1", [(560, 445), (685, 470), (710, 540), (565, 505)]),
        ("pb-forest-central-2", [(885, 505), (1015, 485), (1045, 560), (925, 555)]),
        ("pb-forest-inland-6", [(1345, 520), (1545, 580), (1525, 750), (1375, 705)]),
        ("pb-forest-east-hill", [(1565, 680), (1860, 740), (1950, 980), (1700, 880)]),
        ("pb-forest-south-east", [(1885, 1120), (2020, 1120), (1995, 1380), (1865, 1350)]),
        ("pb-forest-north-top", [(820, 165), (1280, 165), (1350, 320), (1080, 235), (840, 215)]),
    ]
    shared_zones = [
        {"id": zid, "surface": "forest", "contour": poly_px(pts)}
        for zid, pts in forests_px
    ]

    # Iconic structures: The Lodge at Pebble Beach, Casa Palmero, Beach Club + Pier, Seawall, Pescadero Rocks, Villas
    lodge_p = px(445, 425)
    casa_p = px(585, 320)
    club_p = px(852, 608)
    pier_pts = poly_px([(896, 608), (896, 672)])
    seawall_pts = poly_px([(560, 545), (512, 522), (464, 512), (416, 512)])
    beach_club_wall = poly_px([(805, 622), (850, 610), (888, 608)])
    maint_p = px(1712, 1162)

    structures: list[dict[str, Any]] = [
        # Main Lodge facing Carmel Bay & Hole 18 green
        {"id": "pb-lodge-main", "kind": "lodge", **lodge_p, "yaw": -0.32, "width": 54, "depth": 22, "height": 9.5},
        {"id": "pb-lodge-west", "kind": "lodge", **px(365, 455), "yaw": 0.45, "width": 36, "depth": 18, "height": 8.0},
        {"id": "pb-casa-palmero", "kind": "lodge", **casa_p, "yaw": -0.15, "width": 44, "depth": 24, "height": 8.5},
        # Stillwater Beach & Tennis Club + iconic wooden pier into Stillwater Cove
        {"id": "pb-beach-club", "kind": "clubhouse", **club_p, "yaw": 1.25, "width": 22, "depth": 42, "height": 8.0},
        {"id": "pb-pier", "kind": "pier", **px(896, 640), "points": pier_pts},
        # Seawall protecting Hole 18 green
        {"id": "pb-seawall-18", "kind": "seawall", **px(486, 508), "points": seawall_pts},
        {"id": "pb-seawall-club", "kind": "seawall", **px(848, 612), "points": beach_club_wall},
        # Halfway house / coastal facility near Hole 10 & 11
        {"id": "pb-halfway-house", "kind": "pavilion", **maint_p, "yaw": -0.58, "width": 28, "depth": 11, "height": 6.5},
        # Pescadero Rocks (iconic offshore granite sea stacks!)
        {"id": "pb-rock-1", "kind": "sea_rock", **px(690, 770), "radius": 20, "height": 7.5},
        {"id": "pb-rock-2", "kind": "sea_rock", **px(668, 750), "radius": 14, "height": 5.5},
        {"id": "pb-rock-3", "kind": "sea_rock", **px(720, 790), "radius": 12, "height": 4.5},
        {"id": "pb-rock-h7", "kind": "sea_rock", **px(1025, 1130), "radius": 12, "height": 4.2},
        {"id": "pb-rock-h8", "kind": "sea_rock", **px(1290, 1020), "radius": 10, "height": 4.2},
        # Coastal Pebble Beach villas / estates along Whitman Ln, Stillwater Ln & Palmero Way
        {"id": "pb-villa-1", "kind": "villa", **px(600, 455), "yaw": 0.12, "width": 16, "depth": 12, "height": 6.5},
        {"id": "pb-villa-2", "kind": "villa", **px(690, 505), "yaw": -0.25, "width": 18, "depth": 11, "height": 6.2},
        {"id": "pb-villa-3", "kind": "villa", **px(955, 515), "yaw": 0.35, "width": 18, "depth": 12, "height": 6.8},
        {"id": "pb-villa-4", "kind": "villa", **px(1100, 495), "yaw": 0.5, "width": 20, "depth": 13, "height": 7.2},
        {"id": "pb-villa-5", "kind": "villa", **px(1185, 600), "yaw": -0.2, "width": 19, "depth": 13, "height": 6.8},
        {"id": "pb-villa-6", "kind": "villa", **px(1425, 665), "yaw": -0.4, "width": 18, "depth": 12, "height": 6.5},
        {"id": "pb-villa-7", "kind": "villa", **px(1485, 765), "yaw": -0.35, "width": 17, "depth": 11, "height": 6.2},
        {"id": "pb-villa-8", "kind": "villa", **px(1640, 880), "yaw": 0.25, "width": 20, "depth": 13, "height": 6.8},
        {"id": "pb-villa-9", "kind": "villa", **px(1225, 395), "yaw": 0.6, "width": 17, "depth": 12, "height": 6.5},
        {"id": "pb-villa-10", "kind": "villa", **px(935, 210), "yaw": 0.1, "width": 19, "depth": 12, "height": 6.6},
    ]

    # Iconic individual course trees (Monterey Cypress + Monterey Pine)
    course_trees = [
        # The famous lone Monterey Cypress in the 18th fairway!
        {**px(585, 540), "scale": 1.38, "kind": "cypress"},
        # Coastal framing cypresses along 18, 17, 7, 8, 9, 10
        {**px(515, 480), "scale": 1.3, "kind": "cypress"},
        {**px(430, 465), "scale": 1.4, "kind": "cypress"},
        {**px(748, 635), "scale": 1.25, "kind": "cypress"},
        {**px(768, 560), "scale": 1.2, "kind": "cypress"},
        {**px(1108, 1030), "scale": 1.05, "kind": "cypress"},
        {**px(1152, 910), "scale": 1.22, "kind": "cypress"},
        {**px(1335, 885), "scale": 1.3, "kind": "cypress"},
        {**px(1485, 922), "scale": 1.32, "kind": "cypress"},
        {**px(1595, 975), "scale": 1.28, "kind": "cypress"},
        {**px(1675, 1095), "scale": 1.25, "kind": "cypress"},
        {**px(1155, 585), "scale": 1.35, "kind": "pine"},
        {**px(920, 390), "scale": 1.3, "kind": "pine"},
        {**px(880, 455), "scale": 1.25, "kind": "pine"},
        {**px(1045, 495), "scale": 1.3, "kind": "pine"},
        {**px(1410, 745), "scale": 1.35, "kind": "pine"},
    ]

    # All 18 Holes traced directly from grid_nw.jpg, grid_south.jpg, grid_east.jpg
    holes: list[dict[str, Any]] = [
        # --- FRONT NINE ---
        make_hole(
            1, "Eröffnung an der Lodge", 4, 6, 378, 310,
            "Leichtes Dogleg nach rechts weg von der Lodge; Bäume rechts und Bunker am schmalen Grün beachten.",
            (474, 316), (496, 286),
            [(500, 282, 14), (536, 254, 18), (592, 244, 19), (648, 248, 16)],
            (684, 254, 13, 10, -5), (-1, 0),
            [(658, 236, 13, 5, -5), (672, 260, 7, 4, 10)],
            [(545, 218, 1.2, "pine"), (615, 278, 1.2, "cypress"), (645, 278, 1.25, "cypress")],
        ),
        make_hole(
            2, "Palmero Way", 5, 10, 507, 358,
            "Gerades Par 5 entlang der Palmero Way; Fairway zwischen Bunkern zu einem gut verteidigten Grün.",
            (722, 248), (768, 260),
            [(762, 265, 16), (828, 290, 19), (898, 312, 16), (945, 324, 14)],
            (978, 328, 14, 10, 12), (2, -1),
            [(778, 292, 10, 5, 25), (806, 302, 12, 5, 15), (852, 282, 13, 6, 30), (862, 306, 14, 5, -5), (960, 316, 9, 5, 20), (982, 338, 9, 5, -5)],
            [(795, 228, 1.25, "pine"), (915, 275, 1.25, "pine")],
        ),
        make_hole(
            3, "Barranca-Dogleg", 4, 12, 397, 288,
            "Scharfes Dogleg nach links über eine Senke in Richtung Stillwater Cove.",
            (1058, 376), (1036, 398),
            [(1040, 394, 15), (1002, 430, 19), (952, 474, 15)],
            (912, 502, 13, 10, -32), (-1, 1),
            [(1018, 434, 13, 7, -30), (976, 480, 9, 6, -20), (902, 488, 8, 5, -15), (928, 498, 8, 5, -10)],
            [(950, 382, 1.25, "cypress"), (1048, 468, 1.25, "pine")],
        ),
        make_hole(
            4, "Klippen-Sprinter", 4, 16, 333, 198,
            "Kurzes Par 4 entlang der Steilküste über Stillwater Cove mit tiefem Bunker links.",
            (896, 560), (938, 576),
            [(934, 572, 14), (980, 594, 17), (1026, 616, 14)],
            (1056, 628, 13, 10, 22), (1, -1),
            [(964, 568, 12, 6, 25), (998, 600, 8, 5, 15), (1040, 634, 8, 5, 25)],
            [(908, 520, 1.15, "cypress"), (992, 540, 1.2, "pine")],
        ),
        make_hole(
            5, "Stillwater Par 3", 3, 14, 189, 111,
            "Erstes Par 3 direkt im Seewind der Stillwater Cove; kleines Grün umringt von Bunkern.",
            (1092, 650), (1120, 678),
            [(1118, 672, 9), (1154, 710, 10)],
            (1176, 735, 11, 9, 32), (-1, -1),
            [(1156, 730, 8, 5, 20), (1190, 728, 7, 5, 40)],
            [(1118, 622, 1.2, "cypress"), (1188, 675, 1.25, "pine")],
        ),
        make_hole(
            6, "Die Klippenwand", 5, 2, 498, 420,
            "Spektakuläres Par 5 steil bergauf an den Klippen von Stillwater Cove entlang zum Hochplateau.",
            (1218, 756), (1212, 798),
            [(1216, 792, 15), (1210, 855, 19), (1198, 920, 16), (1162, 978, 14)],
            (1124, 1018, 13, 11, -30), (0, -2),
            [(1228, 845, 7, 5, 15), (1222, 864, 10, 6, 12), (1200, 962, 8, 6, -35), (1180, 982, 11, 5, -35), (1146, 1002, 7, 5, -30)],
            [(1250, 845, 1.25, "cypress"), (1246, 920, 1.2, "cypress")],
        ),
        make_hole(
            7, "Arrowhead Point", 3, 18, 106, 87,
            "Weltberühmtes kurzes Par 3 bergab auf die winzige Halbinsel im Pazifik — extrem windanfällig.",
            (1105, 1004), (1096, 1024),
            [(1094, 1028, 8), (1086, 1052, 9)],
            (1086, 1066, 10, 8, -32), (0, 0),
            [(1074, 1062, 6, 4, -40), (1076, 1076, 6, 4, -20), (1098, 1070, 6, 4, -45), (1096, 1054, 6, 4, -30)],
            [(1125, 1015, 1.05, "cypress"), (1078, 1018, 0.98, "cypress")],
        ),
        make_hole(
            8, "Der Abgrund", 4, 4, 416, 349,
            "Legendärer zweiter Schlag über die tiefe Meeresschlucht auf das Klippengrün.",
            (1142, 996), (1162, 976),
            [(1164, 974, 15), (1200, 952, 17), (1234, 928, 15)],
            (1322, 920, 14, 11, -10), (-1, 1),
            [(1200, 955, 7, 10, 40), (1292, 920, 9, 5, -15), (1316, 926, 8, 5, -10), (1338, 916, 8, 5, -15)],
            [(1168, 998, 1.15, "cypress"), (1345, 888, 1.22, "cypress")],
        ),
        make_hole(
            9, "Carmel Bay Klippen", 4, 8, 483, 360,
            "Langes Par 4 hoch über der Carmel Bay; das Fairway fällt rechts zum Abgrund hin ab.",
            (1365, 926), (1412, 952),
            [(1402, 948, 15), (1465, 982, 18), (1522, 1018, 16)],
            (1568, 1054, 15, 11, 25), (2, -1),
            [(1468, 962, 10, 5, 25), (1548, 1034, 10, 5, 25), (1582, 1064, 9, 5, 25)],
            [(1425, 902, 1.25, "cypress"), (1515, 945, 1.25, "cypress")],
        ),
        # --- BACK NINE ---
        make_hole(
            10, "Carmel Beach", 4, 3, 444, 340,
            "Anspruchsvolles Küsten-Par 4 Richtung Carmel Beach mit starkem Gefälle Richtung Meer.",
            (1605, 1078), (1642, 1118),
            [(1632, 1106, 15), (1678, 1162, 18), (1720, 1222, 16), (1742, 1280, 14)],
            (1754, 1320, 14, 11, 10), (1, 1),
            [(1734, 1254, 8, 11, 10), (1758, 1272, 7, 8, 12), (1772, 1320, 8, 5, 5)],
            [(1685, 1085, 1.2, "pine"), (1778, 1220, 1.25, "cypress")],
        ),
        make_hole(
            11, "Hügelanlauf", 4, 9, 370, 300,
            "Bergauf-Par 4 weg vom Strand in den Wald; präziser Drive auf das enge Fairway.",
            (1795, 1318), (1814, 1272),
            [(1814, 1265, 14), (1836, 1198, 17), (1852, 1135, 15)],
            (1862, 1094, 14, 11, 8), (-1, -1),
            [(1806, 1255, 7, 10, 15), (1846, 1098, 8, 5, 12), (1868, 1125, 8, 6, 10)],
            [(1778, 1205, 1.25, "pine"), (1888, 1165, 1.3, "pine")],
        ),
        make_hole(
            12, "Inland-Par 3", 3, 17, 202, 128,
            "Langes Par 3 zwischen Kiefern und Bunkern auf ein stark onduliertes Grün.",
            (1842, 1066), (1802, 1060),
            [(1798, 1060, 10), (1764, 1058, 10)],
            (1748, 1058, 12, 10, -5), (0, 1),
            [(1734, 1048, 7, 5, -10), (1738, 1070, 9, 6, 10), (1762, 1048, 6, 4, -5)],
            [(1780, 1012, 1.3, "pine"), (1778, 1102, 1.28, "pine")],
        ),
        make_hole(
            13, "Schneise nach Norden", 4, 7, 401, 288,
            "Gerades, ansteigendes Par 4 durch eine Zypressenschneise zurück in Richtung Klippenhöhe.",
            (1716, 1034), (1672, 1008),
            [(1660, 1000, 14), (1602, 968, 18), (1540, 934, 16)],
            (1480, 906, 14, 10, 26), (-1, -1),
            [(1616, 984, 14, 7, 30), (1576, 960, 10, 5, 30), (1518, 924, 9, 5, 25)],
            [(1645, 934, 1.3, "pine"), (1565, 894, 1.32, "pine")],
        ),
        make_hole(
            14, "Das Doppel-Dogleg", 5, 1, 582, 435,
            "Das längste und schwerste Loch des Platzes — Doppel-Dogleg bergauf entlang des 17-Mile Drive.",
            (1392, 882), (1370, 835),
            [(1376, 845, 16), (1354, 772, 19), (1332, 685, 18), (1312, 595, 15)],
            (1288, 535, 14, 11, -12), (0, -2),
            [(1390, 795, 6, 13, -18), (1364, 815, 6, 10, -20), (1358, 745, 8, 6, -15), (1330, 755, 8, 6, -15), (1276, 540, 8, 5, -15)],
            [(1395, 710, 1.35, "pine"), (1275, 645, 1.3, "pine")],
        ),
        make_hole(
            15, "Del-Monte-Tal", 4, 13, 393, 310,
            "Leichtes Dogleg entlang des 17-Mile Drive mit Blick auf die Bucht von Carmel.",
            (1228, 492), (1192, 458),
            [(1192, 461, 15), (1145, 418, 18), (1102, 382, 15)],
            (1082, 362, 13, 10, 42), (-1, 1),
            [(1140, 436, 9, 5, 40), (1120, 416, 10, 6, 40), (1102, 384, 8, 5, 40)],
            [(1195, 388, 1.3, "pine"), (1130, 458, 1.25, "pine")],
        ),
        make_hole(
            16, "Tennis-Club-Corner", 4, 11, 400, 325,
            "Anspruchsvolles Par 4 rechts der Tennisplätze mit tiefen Fairway-Bunkern links.",
            (865, 370), (852, 402),
            [(850, 398, 14), (832, 445, 17), (812, 492, 15)],
            (796, 515, 13, 10, 18), (0, -1),
            [(826, 432, 7, 11, 20), (812, 460, 7, 12, 20), (786, 512, 8, 5, 15), (812, 520, 8, 5, 15)],
            [(788, 425, 1.28, "pine"), (872, 435, 1.3, "pine")],
        ),
        make_hole(
            17, "Sanduhr-Grün", 3, 15, 182, 149,
            "Ikonisches Par 3 zurück zur Küste mit dem berühmten schmalen Sanduhr-Grün und tiefen Bunkern.",
            (750, 560), (746, 590),
            [(744, 596, 9), (738, 632, 10)],
            (736, 650, 10, 13, -10), (-1, 1),
            [(726, 646, 6, 9, -8), (744, 655, 6, 6, 5)],
            [(772, 595, 1.25, "cypress")],
        ),
        make_hole(
            18, "Die große Schlussbahn", 5, 5, 536, 454,
            "Das berühmteste Schlussloch der Welt: entlang der felsigen Brandung vorbei an der einsamen Zypresse zur Lodge.",
            (712, 650), (672, 608),
            [(670, 606, 14), (620, 575, 17), (566, 542, 18), (504, 505, 18), (452, 492, 16)],
            (425, 488, 14, 9, -10), (-2, 0),
            [(664, 548, 12, 6, 40), (646, 538, 8, 5, 35), (602, 520, 11, 5, 25), (432, 474, 8, 5, 10), (418, 492, 8, 5, -10)],
            [(585, 540, 1.38, "cypress"), (480, 470, 1.28, "cypress")],
        ),
    ]

    return {
        "id": "pebble-beach",
        "name": "Pebble Beach Golf Links",
        "location": "Pebble Beach, California",
        "par": 72,
        "environment": {
            "backdrop": "coastal-links",
            "bounds": BOUNDS,
            "baseElevation": 0,
            "undulationAmp": 1.0,
            "coastline": {
                "landPolygons": [land_poly],
                "beachContours": beaches,
                "seaLevelY": 0,
                "cliffHeightM": 0,  # Real cliff heights come straight from USGS 3DEP heightmap!
                "cliffTransitionM": 8,
                "oceanColor": "#0d5178",
                "shallowColor": "#2695ad",
            },
            "paths": paths,
            "referenceOverlays": [
                {
                    "id": "satellite",
                    "label": "Satellitenbild (USGS/Maps)",
                    "src": "./pebble-beach/course_satellite.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(SCALE_X, 5),
                    "scaleZ": round(SCALE_Z, 5),
                    "rotationRad": 0,
                    "imgCenterX": IMG_CX,
                    "imgCenterY": IMG_CY,
                },
                {
                    "id": "sketch",
                    "label": "Übersichtskarte (Illustration)",
                    "src": "./pebble-beach/course_sketch.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(SCALE_X * 1.12, 5),
                    "scaleZ": round(SCALE_Z * 1.12, 5),
                    "rotationRad": 0,
                    "imgCenterX": 1000,
                    "imgCenterY": 772,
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
    draw = ImageDraw.Draw(ov)

    def to_p(pt: dict[str, float]) -> tuple[float, float]:
        return world_to_px(pt["x"], pt["z"])

    # Coastline
    for lp in course["environment"]["coastline"]["landPolygons"]:
        pts = [to_p(p) for p in lp]
        draw.line(pts + [pts[0]], fill=(0, 255, 255, 220), width=3)

    # Beaches
    for bp in course["environment"]["coastline"].get("beachContours", []):
        draw.polygon([to_p(p) for p in bp], fill=(255, 235, 160, 120), outline=(255, 215, 90, 240))

    # Paths
    for pa in course["environment"].get("paths", []):
        draw.line([to_p(p) for p in pa["points"]], fill=(220, 220, 220, 180), width=3)

    # Forests
    for sz in course.get("sharedZones", []):
        if sz["surface"] == "forest":
            draw.polygon([to_p(p) for p in sz["contour"]], fill=(40, 120, 50, 70), outline=(90, 210, 90, 180))

    # Holes
    for h in course["holes"]:
        for fw in h["fairwayContours"]:
            draw.polygon([to_p(p) for p in fw], fill=(60, 220, 90, 85), outline=(120, 255, 130, 240))
        gp = [to_p(p) for p in h["green"]["contour"]]
        draw.polygon(gp, fill=(180, 255, 120, 150), outline=(255, 255, 255, 255))
        for b in h["bunkers"]:
            draw.polygon([to_p(p) for p in b["contour"]], fill=(255, 245, 180, 190), outline=(255, 180, 0, 255))
        tm = to_p(h["teeMen"])
        tw = to_p(h["teeWomen"])
        gc = to_p(h["green"])
        draw.line([tm, gc], fill=(255, 120, 80, 160), width=2)
        draw.ellipse([tm[0] - 5, tm[1] - 5, tm[0] + 5, tm[1] + 5], fill=(40, 140, 255, 255), outline=(255, 255, 255, 255))
        draw.ellipse([tw[0] - 4, tw[1] - 4, tw[0] + 4, tw[1] + 4], fill=(255, 70, 90, 255), outline=(255, 255, 255, 255))
        draw.text((gc[0] - 6, gc[1] - 6), str(h["number"]), fill=(0, 0, 0, 255))
        draw.text((gc[0] - 7, gc[1] - 7), str(h["number"]), fill=(255, 255, 0, 255))

    # Structures
    for st in course["structures"]:
        sp = to_p(st)
        if st.get("points"):
            draw.line([to_p(p) for p in st["points"]], fill=(255, 140, 255, 255), width=4)
        else:
            r = 7 if st["kind"] in ("lodge", "clubhouse", "sea_rock") else 4
            col = (255, 100, 100, 255) if st["kind"] == "lodge" else (180, 220, 255, 255) if st["kind"] == "sea_rock" else (255, 200, 80, 255)
            draw.ellipse([sp[0] - r, sp[1] - r, sp[0] + r, sp[1] + r], fill=col, outline=(0, 0, 0, 255))

    comp = Image.alpha_composite(sat, ov).convert("RGB")
    comp.save(OUT_INSPECT_DIR / "pebble_beach_inspect.png")

    crops = [
        ("pb_inspect_nw.jpg", (360, 180, 1280, 740)),
        ("pb_inspect_south.jpg", (900, 560, 1620, 1140)),
        ("pb_inspect_east.jpg", (1280, 760, 1980, 1380)),
    ]
    for name, box in crops:
        comp.crop(box).resize((1100, int(1100 * (box[3] - box[1]) / (box[2] - box[0]))), Image.BILINEAR).save(
            OUT_INSPECT_DIR / name, quality=88
        )
    print(f"Saved inspection overlays to {OUT_INSPECT_DIR}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()

    course = build_course()
    OUT_COURSE.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_COURSE.relative_to(REPO_ROOT)}: {len(course['holes'])} holes, par {course['par']}")
    print("Hole geometry lengths (straight tee->green vs spine vs card Blue):")
    for h in course["holes"]:
        fp = h["fairwayPath"]
        pts = [h["teeMen"]] + fp + [h["green"]]
        spine_m = sum(math.hypot(b["x"] - a["x"], b["z"] - a["z"]) for a, b in zip(pts, pts[1:]))
        card_m = h["distanceMen"]
        print(f"  H{h['number']:2d} Par {h['par']} | spine={spine_m:5.0f}m vs card={card_m:3d}m ({spine_m / card_m:.2f}x)")

    if args.inspect:
        render_inspect(course)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
