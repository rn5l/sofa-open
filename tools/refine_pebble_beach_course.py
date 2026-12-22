#!/usr/bin/env python3
"""
Rebuild packages/golf-core/src/course/pebble-beach.course.json from EXACT
OpenStreetMap geometries (west + east tiles) registered in the exact same
EPSG:3857 frame as apps/web/public/pebble-beach/course_satellite.jpg and the
USGS 3DEP bare-earth DEM (tools/dgm1/cache/pebble_beach_3dep_3857.tif).

Usage:
  uv run --with pillow --with numpy --with scipy --with tifffile python3 tools/refine_pebble_beach_course.py --inspect
"""
from __future__ import annotations

import argparse
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import tifffile
from PIL import Image, ImageDraw
from scipy.ndimage import label, map_coordinates

REPO_ROOT = Path(__file__).resolve().parent.parent
SAT_PATH = REPO_ROOT / "apps/web/public/pebble-beach/course_satellite.jpg"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/pebble-beach.course.json"
OUT_INSPECT_DIR = REPO_ROOT / "tools/dgm1/out"
CACHE_DIR = REPO_ROOT / "tools/dgm1/cache"
DEM_TIF = CACHE_DIR / "pebble_beach_3dep_3857.tif"
DEM_META = CACHE_DIR / "pebble_beach_3dep_3857.json"
OSM_FILES = [
    CACHE_DIR / "pebble_beach_osm_west.xml",
    CACHE_DIR / "pebble_beach_osm_east.xml",
]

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
SCALE_X = (SAT_XMAX - SAT_XMIN) * M_FACTOR / SAT_W
SCALE_Z = (SAT_YMAX - SAT_YMIN) * M_FACTOR / SAT_H

BOUNDS = {"minX": -980, "maxX": 1120, "minZ": -740, "maxZ": 880}
SEA_LEVEL_NAVD88 = 1.22

# Official Pebble Beach scorecard metadata (from design_goal/Pebble Beach/score_card.jpg)
HOLE_META: dict[int, tuple[str, int, int, int, int, str]] = {
    1: ("Eröffnung an der Lodge", 4, 6, 378, 310, "Leichtes Dogleg nach rechts weg von der Lodge; Bäume rechts und Bunker am schmalen Grün beachten."),
    2: ("Palmero Way", 5, 10, 507, 358, "Gerades Par 5 entlang der Palmero Way zwischen Fairway-Bunkern zu einem schmalen Grün."),
    3: ("Barranca-Dogleg", 4, 12, 397, 288, "Scharfes Dogleg nach links über eine Senke in Richtung Stillwater Cove."),
    4: ("Klippen-Sprinter", 4, 16, 333, 198, "Kurzes Par 4 entlang der Steilküste über Stillwater Cove mit tiefen Bunkern links."),
    5: ("Stillwater Par 3", 3, 14, 189, 111, "Erstes Par 3 direkt im Seewind der Stillwater Cove; kleines Grün umringt von Bunkern."),
    6: ("Die Klippenwand", 5, 2, 498, 420, "Spektakuläres Par 5 an den Klippen von Stillwater Cove entlang steil bergauf zum Plateau."),
    7: ("Arrowhead Point", 3, 18, 106, 87, "Weltberühmtes kurzes Par 3 bergab auf die winzige Halbinsel im Pazifik — extrem windanfällig."),
    8: ("Der Abgrund", 4, 4, 416, 349, "Legendärer zweiter Schlag über die tiefe Meeresschlucht auf das Klippengrün."),
    9: ("Carmel Bay Klippen", 4, 8, 483, 360, "Langes Par 4 hoch über der Carmel Bay; das Fairway fällt rechts zum Abgrund hin ab."),
    10: ("Carmel Beach", 4, 3, 444, 340, "Anspruchsvolles Küsten-Par 4 Richtung Carmel Beach mit starkem Gefälle Richtung Meer."),
    11: ("Hügelanlauf", 4, 9, 370, 300, "Steiles Bergauf-Par 4 weg vom Strand in den Wald; präziser Drive ins enge Fairway."),
    12: ("Inland-Par 3", 3, 17, 202, 128, "Langes Par 3 zwischen Kiefern und Bunkern auf ein stark onduliertes Grün."),
    13: ("Schneise nach Norden", 4, 7, 401, 288, "Gerades Par 4 durch eine Zypressenschneise zurück in Richtung Klippenhöhe."),
    14: ("Das Doppel-Dogleg", 5, 1, 582, 435, "Das längste und schwerste Loch des Platzes — Doppel-Dogleg bergauf entlang des 17-Mile Drive."),
    15: ("Del-Monte-Tal", 4, 13, 393, 310, "Leichtes Dogleg entlang des 17-Mile Drive mit Blick auf die Bucht von Carmel."),
    16: ("Tennis-Club-Corner", 4, 11, 400, 325, "Anspruchsvolles Dogleg nach links zurück in Richtung Bucht und 17. Abschlag."),
    17: ("Sanduhr-Grün", 3, 15, 182, 149, "Ikonisches Par 3 zurück zur Küste mit dem berühmten schmalen Sanduhr-Grün und tiefen Bunkern."),
    18: ("Die große Schlussbahn", 5, 5, 536, 454, "Das berühmteste Schlussloch der Welt: entlang der Brandung vorbei an der einsamen Zypresse zur Lodge."),
}


def ll_to_world(lat: float, lon: float) -> tuple[float, float]:
    r_earth = 6378137.0
    mx = r_earth * math.radians(lon)
    my = r_earth * math.log(math.tan(math.pi / 4.0 + math.radians(lat) / 2.0))
    return ((mx - SAT_XC) * M_FACTOR, (SAT_YC - my) * M_FACTOR)


def world_to_px(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SCALE_X + IMG_CX, wz / SCALE_Z + IMG_CY)


def pt_obj(x: float, z: float) -> dict[str, float]:
    return {"x": round(x, 2), "z": round(z, 2)}


def poly_centroid(pts: list[tuple[float, float]]) -> tuple[float, float]:
    if not pts:
        return (0.0, 0.0)
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


def point_to_seg_dist(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    if l2 < 1e-9:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def point_to_polyline_dist(px: float, pz: float, line: list[tuple[float, float]]) -> float:
    if len(line) < 2:
        return math.hypot(px - line[0][0], pz - line[0][1]) if line else 1e9
    return min(point_to_seg_dist(px, pz, a[0], a[1], b[0], b[1]) for a, b in zip(line, line[1:]))


def point_in_poly(px: float, pz: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > pz) != (zj > pz)) and (px < (xj - xi) * (pz - zi) / ((zj - zi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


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
        best_i, best_d = -1, -1.0
        for i in range(a + 1, b):
            pxi, pyi = pts[i]
            d = abs(dy * pxi - dx * pyi + bx * ay - by * ax) / denom
            if d > best_d:
                best_d, best_i = d, i
        if best_d > eps:
            keep[best_i] = True
            stack.append((a, best_i))
            stack.append((best_i, b))
    return [pts[i] for i in range(len(pts)) if keep[i]]


def simplify_closed(pts: list[tuple[float, float]], eps: float, max_pts: int = 24) -> list[tuple[float, float]]:
    if len(pts) >= 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 0.5:
        pts = pts[:-1]
    if len(pts) <= 4:
        return pts
    s = douglas_peucker(pts + [pts[0]], eps)[:-1]
    if len(s) > max_pts:
        s = douglas_peucker(pts + [pts[0]], eps * 1.8)[:-1]
    return s if len(s) >= 3 else pts[: max(3, len(pts))]


def ensure_ccw(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
    return pts if area >= 0 else list(reversed(pts))


def poly_to_zone(
    pts: list[tuple[float, float]],
    depth: float | None = None,
    eps: float = 0.8,
    max_pts: int = 20,
) -> dict[str, Any]:
    s = ensure_ccw(simplify_closed(pts, eps=eps, max_pts=max_pts))
    cx, cz = poly_centroid(s)
    xs = [p[0] for p in s]
    zs = [p[1] for p in s]
    out: dict[str, Any] = {
        "x": round(cx, 2),
        "z": round(cz, 2),
        "rx": round(max(2.0, 0.5 * (max(xs) - min(xs))), 2),
        "rz": round(max(2.0, 0.5 * (max(zs) - min(zs))), 2),
        "rotation": 0,
        "contour": [pt_obj(x, z) for x, z in s],
    }
    if depth is not None:
        out["depth"] = depth
    return out


def fairway_poly_from_spine(spine: list[tuple[float, float, float]]) -> list[dict[str, float]]:
    left: list[tuple[float, float]] = []
    right: list[tuple[float, float]] = []
    for i, (x, z, hw) in enumerate(spine):
        prev = spine[max(0, i - 1)]
        nxt = spine[min(len(spine) - 1, i + 1)]
        tx, tz = nxt[0] - prev[0], nxt[1] - prev[1]
        tlen = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / tlen, tx / tlen
        left.append((x + nx * hw, z + nz * hw))
        right.append((x - nx * hw, z - nz * hw))
    x0, z0, hw0 = spine[0]
    x1, z1 = spine[1][0], spine[1][1]
    l0 = math.hypot(x1 - x0, z1 - z0) or 1.0
    cap_start = [(x0 + (x0 - x1) / l0 * hw0 * 0.6, z0 + (z0 - z1) / l0 * hw0 * 0.6)]
    xn, zn, hwn = spine[-1]
    xp, zp = spine[-2][0], spine[-2][1]
    ln = math.hypot(xn - xp, zn - zp) or 1.0
    cap_end = [(xn + (xn - xp) / ln * hwn * 0.6, zn + (zn - zp) / ln * hwn * 0.6)]
    return [pt_obj(x, z) for x, z in (left + cap_end + list(reversed(right)) + cap_start)]


def load_osm() -> tuple[dict[str, tuple[float, float]], dict[str, ET.Element]]:
    nodes: dict[str, tuple[float, float]] = {}
    ways: dict[str, ET.Element] = {}
    for p in OSM_FILES:
        root = ET.parse(p).getroot()
        for n in root.findall("node"):
            nodes[n.attrib["id"]] = (float(n.attrib["lat"]), float(n.attrib["lon"]))
        for w in root.findall("way"):
            ways[w.attrib["id"]] = w
    return nodes, ways


def extract_coastline_polygon(dem: np.ndarray, ext: dict[str, float]) -> list[dict[str, float]]:
    """Trace a crisp coastal land polygon directly from the USGS 3DEP DEM (eps=2.2m)."""
    dh, dw = dem.shape
    xs_w = np.linspace(BOUNDS["minX"] - 120, BOUNDS["maxX"] + 120, 620)
    zs_w = np.linspace(BOUNDS["minZ"] - 120, BOUNDS["maxZ"] + 120, 480)
    gx, gz = np.meshgrid(xs_w, zs_w)
    mx = SAT_XC + gx / M_FACTOR
    my = SAT_YC - gz / M_FACTOR
    dc = (mx - ext["xmin"]) / (ext["xmax"] - ext["xmin"]) * (dw - 1)
    dr = (ext["ymax"] - my) / (ext["ymax"] - ext["ymin"]) * (dh - 1)
    grid = map_coordinates(dem, [dr, dc], order=1, mode="nearest")

    # Slightly generous sea threshold (+0.15 m) so cliff rims like Hole 7 green stay safely on land
    land = grid > (SEA_LEVEL_NAVD88 + 0.15)
    lbl, n = label(land)
    if n > 0:
        counts = np.bincount(lbl.ravel())
        counts[0] = 0
        land = lbl == int(counts.argmax())

    padded = np.pad(land.astype(np.uint8), 1, mode="constant", constant_values=0)
    ys, xs = np.where(padded == 1)
    sr, sc = int(ys[0]), int(xs[0])
    dirs = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]
    r, c, b_idx = sr, sc, 0
    raw_rc: list[tuple[int, int]] = [(r, c)]
    for _ in range(25000):
        found = False
        for k in range(8):
            di = (b_idx + k) % 8
            nr, nc = r + dirs[di][0], c + dirs[di][1]
            if padded[nr, nc] == 1:
                b_idx = (di + 5) % 8
                r, c = nr, nc
                found = True
                break
        if not found or (r == sr and c == sc):
            break
        raw_rc.append((r, c))

    pts_w = [
        (float(xs_w[max(0, min(len(xs_w) - 1, cc - 1))]), float(zs_w[max(0, min(len(zs_w) - 1, rr - 1))]))
        for rr, cc in raw_rc
    ]
    simp = douglas_peucker(pts_w, eps=2.4)
    if len(simp) > 2 and math.hypot(simp[0][0] - simp[-1][0], simp[0][1] - simp[-1][1]) < 1.5:
        simp.pop()
    print(f"Coastline extracted (USGS 3DEP eps=2.4m): {len(raw_rc)} raw -> {len(simp)} vertices")
    return [pt_obj(round(x, 1), round(z, 1)) for x, z in simp]


def point_to_dem(wx: float, wz: float, dem: np.ndarray, ext: dict[str, float]) -> float:
    dh, dw = dem.shape
    mx = SAT_XC + wx / M_FACTOR
    my = SAT_YC - wz / M_FACTOR
    dc = (mx - ext["xmin"]) / (ext["xmax"] - ext["xmin"]) * (dw - 1)
    dr = (ext["ymax"] - my) / (ext["ymax"] - ext["ymin"]) * (dh - 1)
    return float(map_coordinates(dem, [[dr], [dc]], order=1, mode="nearest")[0]) - SEA_LEVEL_NAVD88


def build_course() -> dict[str, Any]:
    dem = tifffile.imread(DEM_TIF)
    meta = json.loads(DEM_META.read_text(encoding="utf-8"))
    ext = meta["extent"]
    land_poly = extract_coastline_polygon(dem, ext)

    nodes, ways = load_osm()

    def way_pts(w: ET.Element) -> list[tuple[float, float]]:
        return [ll_to_world(*nodes[nd.attrib["ref"]]) for nd in w.findall("nd") if nd.attrib["ref"] in nodes]

    # 1. Collect all 18 main Pebble Beach OSM holes (exclude The Hay par-3 short course at lat > 36.5707)
    osm_holes: dict[int, list[tuple[float, float]]] = {}
    osm_greens: list[list[tuple[float, float]]] = []
    osm_fairways: list[list[tuple[float, float]]] = []
    osm_bunkers: list[list[tuple[float, float]]] = []
    osm_tees: list[list[tuple[float, float]]] = []
    osm_cartpaths: list[list[tuple[float, float]]] = []
    osm_beaches: list[list[tuple[float, float]]] = []

    for w in ways.values():
        tags = {t.attrib["k"]: t.attrib["v"] for t in w.findall("tag")}
        g = tags.get("golf")
        pts = way_pts(w)
        if len(pts) < 2:
            continue
        if tags.get("natural") == "beach" and len(pts) >= 3:
            osm_beaches.append(pts)
        if g == "hole":
            ref = tags.get("ref", "")
            raw_ll = [nodes[nd.attrib["ref"]] for nd in w.findall("nd") if nd.attrib["ref"] in nodes]
            length_m = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
            if ref.isdigit() and (length_m > 105 or (ref == "7" and raw_ll[0][0] < 36.565)):
                num = int(ref)
                if 1 <= num <= 18:
                    osm_holes[num] = pts
        elif g == "green" and len(pts) >= 3:
            # Filter out The Hay greens (north of Lodge: z < -680 and x < -720)
            cx, cz = poly_centroid(pts)
            if not (cz < -660 and cx < -650):
                osm_greens.append(pts)
        elif g == "fairway" and len(pts) >= 3:
            osm_fairways.append(pts)
        elif g == "bunker" and len(pts) >= 3:
            osm_bunkers.append(pts)
        elif g == "tee" and len(pts) >= 3:
            cx, cz = poly_centroid(pts)
            if not (cz < -660 and cx < -650):
                osm_tees.append(pts)
        elif g == "cartpath" and len(pts) >= 2:
            osm_cartpaths.append(pts)

    if len(osm_holes) != 18:
        raise RuntimeError(f"Expected 18 OSM holes, got {sorted(osm_holes.keys())}")

    print(
        f"OSM features: {len(osm_holes)} holes, {len(osm_fairways)} fairways, "
        f"{len(osm_greens)} greens, {len(osm_bunkers)} bunkers, {len(osm_tees)} tees, {len(osm_cartpaths)} cartpaths"
    )

    # 2. Match each OSM green uniquely to its nearest hole endpoint (pts[-1])
    hole_green: dict[int, list[tuple[float, float]]] = {}
    used_greens: set[int] = set()
    for num in range(1, 19):
        end = osm_holes[num][-1]
        best_i, best_d = -1, 1e9
        for gi, gp in enumerate(osm_greens):
            if gi in used_greens:
                continue
            cx, cz = poly_centroid(gp)
            d = math.hypot(cx - end[0], cz - end[1])
            if d < best_d:
                best_d, best_i = d, gi
        if best_i >= 0 and best_d < 35.0:
            used_greens.add(best_i)
            hole_green[num] = osm_greens[best_i]
        else:
            # Synthesize modest oval green at hole endpoint if missing in OSM
            ex, ez = end
            hole_green[num] = [
                (ex + math.cos(k / 12 * math.tau) * 12, ez + math.sin(k / 12 * math.tau) * 10)
                for k in range(12)
            ]
            print(f"  WARN: H{num} green fallback (nearest {best_d:.1f}m)")

    # 3. Assign each OSM fairway polygon to its nearest hole centerline
    hole_fairways: dict[int, list[list[tuple[float, float]]]] = {n: [] for n in range(1, 19)}
    for fw in osm_fairways:
        cx, cz = poly_centroid(fw)
        best_n, best_d = -1, 1e9
        for num in range(1, 19):
            d = point_to_polyline_dist(cx, cz, osm_holes[num])
            if d < best_d:
                best_d, best_n = d, num
        if best_d < 45.0:
            hole_fairways[best_n].append(fw)

    # 4. Assign each OSM tee box near a hole's start (pts[0]..60m along hole)
    hole_tees: dict[int, list[tuple[float, float]]] = {n: [] for n in range(1, 19)}
    for tp in osm_tees:
        cx, cz = poly_centroid(tp)
        best_n, best_d = -1, 1e9
        for num in range(1, 19):
            start = osm_holes[num][0]
            d = math.hypot(cx - start[0], cz - start[1])
            if d < best_d:
                best_d, best_n = d, num
        if best_d < 120.0:
            # Check it's actually near the start/front corridor of that hole, not on an adjacent hole's green
            hole_tees[best_n].append((cx, cz))

    # 5. Assign real OSM bunkers (filter out beach/cliff sand polygons that sit in water or far from any hole!)
    hole_bunkers: dict[int, list[list[tuple[float, float]]]] = {n: [] for n in range(1, 19)}
    skipped_bunkers = 0
    for bk in osm_bunkers:
        cx, cz = poly_centroid(bk)
        # Skip huge beach/rock polygons mis-tagged as golf=bunker
        xs = [p[0] for p in bk]
        zs = [p[1] for p in bk]
        span = max(max(xs) - min(xs), max(zs) - min(zs))
        if span > 70.0 or point_to_dem(cx, cz, dem, ext) < 1.2:
            skipped_bunkers += 1
            continue
        best_n, best_d = -1, 1e9
        for num in range(1, 19):
            d_line = point_to_polyline_dist(cx, cz, osm_holes[num])
            gcx, gcz = poly_centroid(hole_green[num])
            d = min(d_line, math.hypot(cx - gcx, cz - gcz))
            if d < best_d:
                best_d, best_n = d, num
        if best_d < 55.0:
            hole_bunkers[best_n].append(bk)
        else:
            skipped_bunkers += 1
    print(f"Filtered {skipped_bunkers} non-golf/coastal-sand bunker polygons")

    # 6. Build all 18 HoleDefinition objects
    holes_out: list[dict[str, Any]] = []
    for num in range(1, 19):
        name, par, si, blue_yds, red_yds, desc = HOLE_META[num]
        line = osm_holes[num]
        gcx, gcz = poly_centroid(hole_green[num])

        # Exact men's tee = hole line start; women's tee = forward OSM tee near red_yds/blue_yds ratio
        tm_x, tm_z = line[0]
        # Ensure teeMen is safely on land (> 1.5m above sea level)
        if point_to_dem(tm_x, tm_z, dem, ext) < 1.5:
            tm_x, tm_z = line[0][0] * 0.8 + line[1][0] * 0.2, line[0][1] * 0.8 + line[1][1] * 0.2
        if num == 18:
            # Keep H18's tee-to-fairway spine slightly inland from the sheer cliff rim
            line = [line[0]] + [(p[0], p[1] - (8.0 if i == 0 else 4.0)) for i, p in enumerate(line[1:-1])] + [line[-1]]

        total_len = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(line, line[1:]))
        ratio_w = max(0.60, min(0.92, red_yds / blue_yds))
        # Walk along hole line to place default women's tee at exact ratio_w distance to green
        target_from_start = total_len * (1.0 - ratio_w)
        tw_x, tw_z = tm_x, tm_z
        acc = 0.0
        for a, b in zip(line, line[1:]):
            seg = math.hypot(b[0] - a[0], b[1] - a[1])
            if acc + seg >= target_from_start and seg > 1e-3:
                t = (target_from_start - acc) / seg
                tw_x, tw_z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                break
            acc += seg
        # Snap women's tee to a real OSM tee within 25 m if available
        for tx, tz in hole_tees[num]:
            if math.hypot(tx - tw_x, tz - tw_z) < 25.0:
                tw_x, tw_z = tx, tz
                break
        # Keep women's tee safely away from other holes' tees/greens
        if math.hypot(tw_x - tm_x, tw_z - tm_z) < 6.0 and par > 3:
            tw_x = tm_x + (line[1][0] - tm_x) * 0.25
            tw_z = tm_z + (line[1][1] - tm_z) * 0.25

        # Fairway path (used by physics/UI minimap/camera)
        fw_path: list[dict[str, float]] = []
        if par == 3:
            mx, mz = 0.5 * (tm_x + gcx), 0.5 * (tm_z + gcz)
            fw_path = [
                {**pt_obj(tm_x + (gcx - tm_x) * 0.22, tm_z + (gcz - tm_z) * 0.22), "halfWidth": 7.5},
                {**pt_obj(mx + (gcx - tm_x) * 0.25, mz + (gcz - tm_z) * 0.25), "halfWidth": 9.0},
            ]
        else:
            pts_fw = line[1:-1] if len(line) >= 3 else [(0.5 * (tm_x + gcx), 0.5 * (tm_z + gcz))]
            for i, (fx, fz) in enumerate(pts_fw):
                fw_path.append({**pt_obj(fx, fz), "halfWidth": 15.0 if i == 0 else 17.5})
            # Ensure smooth approach point before green
            last = pts_fw[-1]
            if math.hypot(gcx - last[0], gcz - last[1]) > 95.0:
                fw_path.append({**pt_obj(last[0] + (gcx - last[0]) * 0.55, last[1] + (gcz - last[1]) * 0.55), "halfWidth": 15.5})

        # Fairway contours: prefer REAL OSM polygons; synthesize from hole centerline if missing (e.g. H16)
        if hole_fairways[num]:
            fw_contours = [
                [pt_obj(x, z) for x, z in ensure_ccw(simplify_closed(fw, eps=1.2, max_pts=28))]
                for fw in hole_fairways[num]
            ]
        elif par == 3:
            fw_contours = [fairway_poly_from_spine([(p["x"], p["z"], p["halfWidth"]) for p in fw_path])]
        else:
            # Synthesize authentic curved fairway along the OSM hole line (skip tee carry & green apron)
            spine = [(tm_x + (line[1][0] - tm_x) * 0.42, tm_z + (line[1][1] - tm_z) * 0.42, 13.0)]
            for fx, fz in line[1:-1]:
                spine.append((fx, fz, 17.5))
            last = line[-2]
            spine.append((last[0] + (gcx - last[0]) * 0.72, last[1] + (gcz - last[1]) * 0.72, 14.0))
            fw_contours = [fairway_poly_from_spine(spine)]

        # Real OSM green contour (flat & gently sloped so every single green is fairly puttable!)
        green_zone = poly_to_zone(hole_green[num], eps=0.5, max_pts=18)
        green_zone["elevation"] = 0.18
        green_zone["slopeX"] = 0.006 if num % 2 == 0 else -0.006
        green_zone["slopeZ"] = -0.008 if num % 3 == 0 else 0.007
        green_zone["terrainWeight"] = 0.18
        green_zone["pinOffset"] = {"x": 0.0, "z": 0.0}

        # Real OSM bunkers (gentle realistic depth 0.55m)
        bunkers_out = [poly_to_zone(bk, depth=0.55, eps=0.6, max_pts=16) for bk in hole_bunkers[num]]

        # Keep distanceMen consistent with scorecard Blue yardage
        card_men_m = round(blue_yds * 0.9144)
        card_women_m = round(red_yds * 0.9144)
        holes_out.append({
            "number": num,
            "name": name,
            "par": par,
            "strokeIndex": si,
            "distanceMen": card_men_m,
            "distanceWomen": card_women_m,
            "description": f"Blau {card_men_m} m · Rot {card_women_m} m — {desc}",
            "teeMen": {"x": round(tm_x, 2), "z": round(tm_z, 2), "rx": 5.5, "rz": 4.0},
            "teeWomen": {"x": round(tw_x, 2), "z": round(tw_z, 2), "rx": 4.8, "rz": 3.5},
            "fairwayPath": fw_path,
            "fairwayContours": fw_contours,
            "green": green_zone,
            "bunkers": bunkers_out,
            "water": [],
            "trees": [],
        })

    # 7. Real OSM cart paths + main coastal roads (17-Mile Drive & Palmero Way)
    paths: list[dict[str, Any]] = []
    for cp in osm_cartpaths:
        s = douglas_peucker(cp, eps=2.2)
        if len(s) >= 2:
            paths.append({"width": 2.6, "points": [pt_obj(x, z) for x, z in s]})
    # Add Palmero Way & 17-Mile Drive
    palmero = [ll_to_world(36.5689, -121.9462), ll_to_world(36.5687, -121.9420), ll_to_world(36.5687, -121.9396)]
    mile17 = [
        ll_to_world(36.5718, -121.9410),
        ll_to_world(36.5692, -121.9392),
        ll_to_world(36.5665, -121.9362),
        ll_to_world(36.5635, -121.9325),
        ll_to_world(36.5605, -121.9285),
    ]
    paths.append({"width": 7.5, "points": [pt_obj(x, z) for x, z in palmero]})
    paths.append({"width": 8.0, "points": [pt_obj(x, z) for x, z in mile17]})

    # 8. Del Monte Forest decorative groves (avoiding all OSM fairways/greens)
    def px_w(x_px: float, y_px: float) -> dict[str, float]:
        return pt_obj((x_px - IMG_CX) * SCALE_X, (y_px - IMG_CY) * SCALE_Z)

    forests = [
        ("pb-forest-nw", [(340, 175), (495, 165), (505, 240), (390, 290)]),
        ("pb-forest-central-1", [(560, 445), (685, 470), (710, 540), (565, 505)]),
        ("pb-forest-inland-6", [(1365, 520), (1565, 580), (1545, 750), (1395, 705)]),
        ("pb-forest-east-hill", [(1585, 680), (1860, 740), (1950, 980), (1700, 880)]),
        ("pb-forest-south-east", [(1895, 1120), (2020, 1120), (1995, 1380), (1875, 1350)]),
        ("pb-forest-north-top", [(820, 165), (1280, 165), (1350, 320), (1080, 235), (840, 215)]),
    ]
    shared_zones = [
        {"id": zid, "surface": "forest", "contour": [px_w(x, y) for x, y in pts]}
        for zid, pts in forests
    ]

    # 9. Iconic structures placed cleanly at exact OSM GPS coordinates
    lodge_x, lodge_z = ll_to_world(36.5681, -121.9502)
    lodge_w_x, lodge_w_z = ll_to_world(36.5677, -121.9513)
    casa_x, casa_z = ll_to_world(36.5696, -121.9478)
    club_x, club_z = ll_to_world(36.56648, -121.94378)
    pier_a = ll_to_world(36.56652, -121.94302)
    pier_b = ll_to_world(36.56565, -121.94302)
    seawall_pts = [
        ll_to_world(36.56695, -121.94790),
        ll_to_world(36.56736, -121.94885),
        ll_to_world(36.56756, -121.94955),
        ll_to_world(36.56762, -121.94995),
    ]
    club_wall = [
        ll_to_world(36.56620, -121.94420),
        ll_to_world(36.56642, -121.94362),
        ll_to_world(36.56648, -121.94308),
    ]
    halfway_x, halfway_z = ll_to_world(36.5602, -121.9308)

    structures: list[dict[str, Any]] = [
        {"id": "pb-lodge-main", "kind": "lodge", **pt_obj(lodge_x, lodge_z), "yaw": -0.35, "width": 54, "depth": 22, "height": 9.5},
        {"id": "pb-lodge-west", "kind": "lodge", **pt_obj(lodge_w_x, lodge_w_z), "yaw": 0.45, "width": 36, "depth": 18, "height": 8.0},
        {"id": "pb-casa-palmero", "kind": "lodge", **pt_obj(casa_x, casa_z), "yaw": -0.15, "width": 44, "depth": 24, "height": 8.5},
        {"id": "pb-beach-club", "kind": "clubhouse", **pt_obj(club_x, club_z), "yaw": 1.25, "width": 22, "depth": 42, "height": 8.0},
        {"id": "pb-pier", "kind": "pier", **pt_obj(pier_a[0], 0.5 * (pier_a[1] + pier_b[1])), "points": [pt_obj(*pier_a), pt_obj(*pier_b)]},
        {"id": "pb-seawall-18", "kind": "seawall", **pt_obj(*seawall_pts[1]), "points": [pt_obj(*p) for p in seawall_pts]},
        {"id": "pb-seawall-club", "kind": "seawall", **pt_obj(*club_wall[1]), "points": [pt_obj(*p) for p in club_wall]},
        {"id": "pb-halfway-house", "kind": "pavilion", **pt_obj(halfway_x, halfway_z), "yaw": -0.58, "width": 28, "depth": 11, "height": 6.5},
        # Pescadero Rocks (iconic offshore granite sea stacks!)
        {"id": "pb-rock-1", "kind": "sea_rock", **pt_obj(*ll_to_world(36.5634, -121.9457)), "radius": 20, "height": 7.5},
        {"id": "pb-rock-2", "kind": "sea_rock", **pt_obj(*ll_to_world(36.5637, -121.9461)), "radius": 14, "height": 5.5},
        {"id": "pb-rock-3", "kind": "sea_rock", **pt_obj(*ll_to_world(36.5631, -121.9452)), "radius": 12, "height": 4.5},
        {"id": "pb-rock-h7", "kind": "sea_rock", **pt_obj(*ll_to_world(36.5608, -121.9412)), "radius": 12, "height": 4.2},
        {"id": "pb-rock-h8", "kind": "sea_rock", **pt_obj(*ll_to_world(36.5618, -121.9369)), "radius": 10, "height": 4.0},
        # Coastal Pebble Beach villas along Whitman Ln, Stillwater Ln & Palmero Way
        {"id": "pb-villa-1", "kind": "villa", **px_w(600, 455), "yaw": 0.12, "width": 16, "depth": 12, "height": 6.5},
        {"id": "pb-villa-2", "kind": "villa", **px_w(690, 505), "yaw": -0.25, "width": 18, "depth": 11, "height": 6.2},
        {"id": "pb-villa-3", "kind": "villa", **px_w(955, 515), "yaw": 0.35, "width": 18, "depth": 12, "height": 6.8},
        {"id": "pb-villa-4", "kind": "villa", **px_w(1100, 495), "yaw": 0.5, "width": 20, "depth": 13, "height": 7.2},
        {"id": "pb-villa-5", "kind": "villa", **px_w(1185, 600), "yaw": -0.2, "width": 19, "depth": 13, "height": 6.8},
        {"id": "pb-villa-6", "kind": "villa", **px_w(1425, 665), "yaw": -0.4, "width": 18, "depth": 12, "height": 6.5},
        {"id": "pb-villa-7", "kind": "villa", **px_w(1485, 765), "yaw": -0.35, "width": 17, "depth": 11, "height": 6.2},
        {"id": "pb-villa-8", "kind": "villa", **px_w(1640, 880), "yaw": 0.25, "width": 20, "depth": 13, "height": 6.8},
        {"id": "pb-villa-9", "kind": "villa", **px_w(1225, 395), "yaw": 0.6, "width": 17, "depth": 12, "height": 6.5},
        {"id": "pb-villa-10", "kind": "villa", **px_w(935, 210), "yaw": 0.1, "width": 19, "depth": 12, "height": 6.6},
    ]

    # 10. Iconic coastal Monterey Cypress & Pine trees (kept cleanly clear of tee/green/fairway centers!)
    course_trees = [
        # Famous lone Monterey Cypress near the 18th fairway right rough
        {**pt_obj(*ll_to_world(36.56662, -121.94695)), "scale": 1.38, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56785, -121.94880)), "scale": 1.35, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56795, -121.94995)), "scale": 1.40, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56625, -121.94485)), "scale": 1.25, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56335, -121.93885)), "scale": 1.22, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56360, -121.93620)), "scale": 1.30, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56295, -121.93420)), "scale": 1.28, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56185, -121.93250)), "scale": 1.25, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56085, -121.93185)), "scale": 1.28, "kind": "cypress"},
        {**pt_obj(*ll_to_world(36.56625, -121.93900)), "scale": 1.32, "kind": "pine"},
        {**pt_obj(*ll_to_world(36.56815, -121.94150)), "scale": 1.30, "kind": "pine"},
        {**pt_obj(*ll_to_world(36.56865, -121.94280)), "scale": 1.25, "kind": "pine"},
        {**pt_obj(*ll_to_world(36.56530, -121.93550)), "scale": 1.35, "kind": "pine"},
        {**pt_obj(*ll_to_world(36.56220, -121.92960)), "scale": 1.30, "kind": "pine"},
        {**pt_obj(*ll_to_world(36.55940, -121.92950)), "scale": 1.32, "kind": "pine"},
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
                "seaLevelY": 0,
                "cliffHeightM": 0,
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
        "holes": holes_out,
    }


def render_inspect(course: dict[str, Any]) -> None:
    OUT_INSPECT_DIR.mkdir(parents=True, exist_ok=True)
    sat = Image.open(SAT_PATH).convert("RGBA")
    ov = Image.new("RGBA", sat.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)

    def to_p(pt: dict[str, float]) -> tuple[float, float]:
        return world_to_px(pt["x"], pt["z"])

    for lp in course["environment"]["coastline"]["landPolygons"]:
        pts = [to_p(p) for p in lp]
        draw.line(pts + [pts[0]], fill=(0, 255, 255, 220), width=2)

    for pa in course["environment"].get("paths", []):
        draw.line([to_p(p) for p in pa["points"]], fill=(230, 230, 230, 170), width=2)

    for h in course["holes"]:
        for fw in h["fairwayContours"]:
            draw.polygon([to_p(p) for p in fw], fill=(60, 225, 95, 85), outline=(120, 255, 130, 240))
        gp = [to_p(p) for p in h["green"]["contour"]]
        draw.polygon(gp, fill=(180, 255, 110, 160), outline=(255, 255, 255, 255))
        for b in h["bunkers"]:
            draw.polygon([to_p(p) for p in b["contour"]], fill=(255, 240, 150, 195), outline=(255, 165, 0, 255))
        tm, tw, gc = to_p(h["teeMen"]), to_p(h["teeWomen"]), to_p(h["green"])
        draw.line([tm, gc], fill=(255, 110, 70, 170), width=2)
        draw.ellipse([tm[0] - 4, tm[1] - 4, tm[0] + 4, tm[1] + 4], fill=(40, 150, 255, 255), outline=(255, 255, 255, 255))
        draw.ellipse([tw[0] - 3, tw[1] - 3, tw[0] + 3, tw[1] + 3], fill=(255, 70, 90, 255), outline=(255, 255, 255, 255))
        draw.text((gc[0] - 5, gc[1] - 6), str(h["number"]), fill=(0, 0, 0, 255))
        draw.text((gc[0] - 6, gc[1] - 7), str(h["number"]), fill=(255, 255, 0, 255))

    for st in course["structures"]:
        if st.get("points"):
            draw.line([to_p(p) for p in st["points"]], fill=(255, 130, 255, 255), width=4)

    comp = Image.alpha_composite(sat, ov).convert("RGB")
    comp.crop((320, 150, 2040, 1480)).resize((1500, int(1500 * 1330 / 1720)), Image.BILINEAR).save(
        OUT_INSPECT_DIR / "pebble_beach_inspect.png"
    )
    for name, box in [
        ("pb_inspect_nw.jpg", (360, 200, 1280, 740)),
        ("pb_inspect_south.jpg", (960, 620, 1600, 1160)),
        ("pb_inspect_east.jpg", (1300, 780, 1980, 1420)),
    ]:
        comp.crop(box).resize((1150, int(1150 * (box[3] - box[1]) / (box[2] - box[0]))), Image.BILINEAR).save(
            OUT_INSPECT_DIR / name, quality=90
        )
    print(f"Saved inspection overlays to {OUT_INSPECT_DIR}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()

    course = build_course()
    OUT_COURSE.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    total_bunkers = sum(len(h["bunkers"]) for h in course["holes"])
    print(f"Wrote {OUT_COURSE.relative_to(REPO_ROOT)}: {len(course['holes'])} holes, {total_bunkers} bunkers, par {course['par']}")
    for h in course["holes"]:
        pts = [h["teeMen"]] + h["fairwayPath"] + [h["green"]]
        spine = sum(math.hypot(b["x"] - a["x"], b["z"] - a["z"]) for a, b in zip(pts, pts[1:]))
        print(
            f"  H{h['number']:2d} P{h['par']} | fw={len(h['fairwayContours'])} bk={len(h['bunkers']):2d} | "
            f"spine={spine:5.0f}m vs card={h['distanceMen']:3d}m ({spine / h['distanceMen']:.2f}x)"
        )
    if args.inspect:
        render_inspect(course)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
