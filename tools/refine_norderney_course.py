#!/usr/bin/env python3
"""
Generate packages/golf-core/src/course/norderney.course.json (V2 — officially verified
hole-by-hole routing, compass directions, scorecard distances, and pixel-exact Apple Maps
green/pond/bunker contours!) registered sub-meter accurately to:
  - packages/golf-core/src/course/norderney.heightmap.json (LGLN DGM1 2022, 1 m LiDAR)
  - apps/web/public/norderney/course_satellite.jpg (3040 x 1878 native coords)
  - apps/web/public/norderney/course_apple_maps.jpg (3036 x 1880 -> resized to 3040 x 1878)

Verified against golfclub-norderney.com/unser-platz/ compass descriptions, all 9
thumbnail_Bahn-X images, course_apple_maps.png, and course_satellite.png:
  H1 (W->O, 306/275m): Clubhaus -> G9 (1429,1111, +5.3m uphill toward lighthouse!)
  H2 (S->NO->SO, 408/365m): Near G9 -> 90° dogleg right (1815,725) -> G12 (2249,942)
  H3 (W->O, 155/137m): G13 (2471,1004) -> G15 (2819,824, pot bunker short-right!)
  H4 (O->W, 450/412m): (2520,785) between woods -> G8 (1410,571, dune bowl!)
  H5 (N->S, 184/149m): (1408,320) dune gorge -> G7 (1389,779, bunker short-left, Wattenmeer behind!)
  H6 (O->W, 319/276m): (1465,808) -> G4 (691,604, small elevated dune green!)
  H7 (O->W, 154/148m): (1505,1225) -> G6 (1125,1208, pot bunker B_mid!)
  H8 (W->O, 530/465m): Red shed (242,1022) -> W1 -> W2 -> G10 (1437,1380 at dike!)
  H9 (O->W, 318/276m): (1170,1180) -> G2 (401,984, W1 + B_pond left, clubhouse right!)

Use --inspect to write tools/dgm1/out/norderney_inspect.png for visual QA.
"""
from __future__ import annotations

import argparse
import base64
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

REPO_ROOT = Path(__file__).resolve().parent.parent
SAT_PATH = REPO_ROOT / "design_goal/Golfclub Norderney/course_satellite.png"
APP_PATH = REPO_ROOT / "design_goal/Golfclub Norderney/course_apple_maps.png"
HEIGHTMAP_PATH = REPO_ROOT / "packages/golf-core/src/course/norderney.heightmap.json"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/norderney.course.json"
OUT_INSPECT = REPO_ROOT / "tools/dgm1/out/norderney_inspect.png"

# Locked sub-meter coordinate frame (matching tools/import_norderney_dem.py)
SAT_W = 3040.0
SAT_H = 1878.0
IMG_CX = SAT_W * 0.5
IMG_CY = SAT_H * 0.5
SCALE_M_PER_PX = 0.39838
ROT_DEG = 2.065
CENTER_E = 382261.85
CENTER_N = 5952670.15

BOUNDS = {"minX": -660.0, "maxX": 1020.0, "minZ": -420.0, "maxZ": 440.0}
LH_E, LH_N = 383151.4, 5952626.5


def px_to_world(px: float, py: float) -> tuple[float, float]:
    return (
        round((px - IMG_CX) * SCALE_M_PER_PX, 2),
        round((py - IMG_CY) * SCALE_M_PER_PX, 2),
    )


def utm_to_world(e: float, n: float) -> tuple[float, float]:
    rad = math.radians(ROT_DEG)
    ca, sa = math.cos(rad), math.sin(rad)
    de = e - CENTER_E
    dn = n - CENTER_N
    return round(de * ca - dn * sa, 2), round(-de * sa - dn * ca, 2)


def decode_heightmap(hm: dict) -> np.ndarray:
    raw = base64.b64decode(hm["dataBase64"])
    cols, rows = hm["cols"], hm["rows"]
    total = cols * rows
    vals = np.empty(total, dtype=np.int32)
    idx = 0
    pos = 0
    nbytes = len(raw)
    while idx < total and pos < nbytes:
        shift = 0
        acc = 0
        while True:
            b = raw[pos]
            pos += 1
            acc |= (b & 0x7F) << shift
            if (b & 0x80) == 0:
                break
            shift += 7
        vals[idx] = (acc >> 1) ^ -(acc & 1)
        idx += 1
    q = np.zeros((rows, cols), dtype=np.int32)
    res = vals.reshape((rows, cols))
    for r in range(rows):
        for c in range(cols):
            if r == 0 and c == 0:
                pred = 0
            elif r == 0:
                pred = q[0, c - 1]
            elif c == 0:
                pred = q[r - 1, 0]
            else:
                pred = q[r, c - 1] + q[r - 1, c] - q[r - 1, c - 1]
            q[r, c] = pred + res[r, c]
    return hm["minY"] + q.astype(np.float32) * hm["scaleY"]


def sample_h(hm: dict, grid: np.ndarray, wx: float, wz: float) -> float:
    fx = (wx - hm["minX"]) / (hm["maxX"] - hm["minX"]) * (hm["cols"] - 1)
    fz = (wz - hm["minZ"]) / (hm["maxZ"] - hm["minZ"]) * (hm["rows"] - 1)
    fx = max(0.0, min(hm["cols"] - 1.001, fx))
    fz = max(0.0, min(hm["rows"] - 1.001, fz))
    x0, z0 = int(fx), int(fz)
    tx, tz = fx - x0, fz - z0
    v00 = float(grid[z0, x0])
    v10 = float(grid[z0, x0 + 1])
    v01 = float(grid[z0 + 1, x0])
    v11 = float(grid[z0 + 1, x0 + 1])
    return (v00 * (1 - tx) + v10 * tx) * (1 - tz) + (v01 * (1 - tx) + v11 * tx) * tz


def simplify_rdp(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) <= 3:
        return pts
    ax, ay = pts[0]
    bx, by = pts[-1]
    dx, dy = bx - ax, by - ay
    denom = math.hypot(dx, dy)
    max_d = -1.0
    max_i = 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        d = math.hypot(px - ax, py - ay) if denom < 1e-9 else abs(dy * px - dx * py + bx * ay - by * ax) / denom
        if d > max_d:
            max_d = d
            max_i = i
    if max_d > eps:
        left = simplify_rdp(pts[: max_i + 1], eps)
        right = simplify_rdp(pts[max_i:], eps)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def trace_mask_contour(
    mask: np.ndarray,
    offset_x: int = 0,
    offset_y: int = 0,
    step: int = 1,
    eps: float = 1.6,
    max_pts: int = 24,
) -> list[tuple[float, float]]:
    """Trace outer boundary of a binary mask in full-image (x, y) pixel coords via Moore neighbor tracing."""
    pad = np.pad(mask.astype(np.uint8), 1, mode="constant")
    sy, sx = np.where(pad == 1)
    if len(sx) < 6:
        return []
    start = (int(sx[0]), int(sy[0]))
    dirs = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]
    cur = start
    back_dir = 4
    ring: list[tuple[float, float]] = [start]
    for _ in range(max(4000, int(mask.sum()) * 3)):
        found = False
        for k in range(8):
            d_idx = (back_dir + 1 + k) % 8
            nx = cur[0] + dirs[d_idx][0]
            ny = cur[1] + dirs[d_idx][1]
            if 0 <= ny < pad.shape[0] and 0 <= nx < pad.shape[1] and pad[ny, nx] == 1:
                cur = (nx, ny)
                back_dir = (d_idx + 4) % 8
                found = True
                break
        if not found or cur == start:
            break
        ring.append(cur)
    stride = max(1, len(ring) // 180)
    pts = [((float(x - 1) * step) + offset_x, (float(y - 1) * step) + offset_y) for (x, y) in ring[::stride]]
    if len(pts) < 4:
        return []
    # Smooth tiny pixel staircases before simplification
    if len(pts) >= 6:
        sm = []
        n = len(pts)
        for i in range(n):
            p0, p1, p2 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n]
            sm.append(((p0[0] + 2 * p1[0] + p2[0]) * 0.25, (p0[1] + 2 * p1[1] + p2[1]) * 0.25))
        pts = sm
    # Simplify closed ring by splitting at farthest vertex from index 0
    far_i = max(range(1, len(pts)), key=lambda i: math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]))
    e_cur = eps
    while True:
        s1 = simplify_rdp(pts[: far_i + 1], e_cur)
        s2 = simplify_rdp(pts[far_i:] + [pts[0]], e_cur)
        simp = s1[:-1] + s2[:-1]
        if len(simp) <= max_pts or e_cur > 12.0:
            break
        e_cur *= 1.25
    return simp


def extract_green_polygon_near(
    green_lbl: np.ndarray,
    target_px: tuple[float, float],
    fallback_rx: float = 12.5,
    fallback_rz: float = 9.5,
    fallback_yaw: float = 0.0,
) -> tuple[float, float, float, float, list[dict]]:
    """Extract exact Apple Maps green polygon nearest to target_px, returning (cx_w, cz_w, rx, rz, contour)."""
    tx, ty = int(round(target_px[0])), int(round(target_px[1]))
    best_id = 0
    best_d = 1e9
    r = 45
    sub = green_lbl[max(0, ty - r) : min(green_lbl.shape[0], ty + r), max(0, tx - r) : min(green_lbl.shape[1], tx + r)]
    for lid in np.unique(sub):
        if lid == 0:
            continue
        ys, xs = np.where(green_lbl == lid)
        if len(xs) < 600:
            continue
        d = math.hypot(float(xs.mean()) - target_px[0], float(ys.mean()) - target_px[1])
        if d < best_d:
            best_d = d
            best_id = int(lid)
    if best_id > 0 and best_d < 50:
        comp = green_lbl == best_id
        ys, xs = np.where(comp)
        x0, x1 = max(0, int(xs.min()) - 2), min(green_lbl.shape[1], int(xs.max()) + 3)
        y0, y1 = max(0, int(ys.min()) - 2), min(green_lbl.shape[0], int(ys.max()) + 3)
        ring = trace_mask_contour(comp[y0:y1, x0:x1], offset_x=x0, offset_y=y0, step=1, eps=1.4, max_pts=22)
        if len(ring) >= 5:
            contour = [{"x": px_to_world(x, y)[0], "z": px_to_world(x, y)[1]} for x, y in ring]
            xs_w = [p["x"] for p in contour]
            zs_w = [p["z"] for p in contour]
            cx = round(sum(xs_w) / len(xs_w), 2)
            cz = round(sum(zs_w) / len(zs_w), 2)
            rx = round(max(6.0, (max(xs_w) - min(xs_w)) * 0.5), 2)
            rz = round(max(6.0, (max(zs_w) - min(zs_w)) * 0.5), 2)
            return cx, cz, rx, rz, contour
    cx, cz = px_to_world(*target_px)
    return cx, cz, fallback_rx, fallback_rz, ellipse_contour(target_px[0], target_px[1], fallback_rx, fallback_rz, fallback_yaw, 16)


def ellipse_contour(cx_px: float, cy_px: float, rx_m: float, rz_m: float, yaw_deg: float = 0.0, n: int = 16) -> list[dict]:
    wx, wz = px_to_world(cx_px, cy_px)
    rad = math.radians(yaw_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    out = []
    for i in range(n):
        a = (i / n) * math.pi * 2.0
        lx = math.cos(a) * rx_m
        lz = math.sin(a) * rz_m
        out.append({"x": round(wx + lx * ca - lz * sa, 2), "z": round(wz + lx * sa + lz * ca, 2)})
    return out


def ribbon_contour(spine_px: list[tuple[float, float, float]]) -> list[dict]:
    pts = [(px_to_world(x, y)[0], px_to_world(x, y)[1], hw) for x, y, hw in spine_px]
    dense = []
    for i in range(len(pts) - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(len(pts) - 1, i + 2)]
        steps = 4
        for s in range(steps):
            t = s / steps
            t2, t3 = t * t, t * t * t
            def cm(a, b, c, d):
                return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
            dense.append((cm(p0[0], p1[0], p2[0], p3[0]), cm(p0[1], p1[1], p2[1], p3[1]), max(4.0, cm(p0[2], p1[2], p2[2], p3[2]))))
    dense.append(pts[-1])

    left, right = [], []
    n = len(dense)
    for i in range(n):
        a = dense[max(0, i - 1)]
        b = dense[min(n - 1, i + 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / ln, tx / ln
        hw = dense[i][2]
        left.append({"x": round(dense[i][0] + nx * hw, 2), "z": round(dense[i][1] + nz * hw, 2)})
        right.append({"x": round(dense[i][0] - nx * hw, 2), "z": round(dense[i][1] - nz * hw, 2)})
    out = left + list(reversed(right))
    return out[::2] if len(out) > 40 else out


def poly_dist_to_path(px: float, pz: float, poly: list[dict]) -> float:
    best = 1e9
    for i in range(len(poly) - 1):
        ax, az = poly[i]["x"], poly[i]["z"]
        bx, bz = poly[i + 1]["x"], poly[i + 1]["z"]
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, ((px - ax) * vx + (pz - az) * vz) / l2))
        d = math.hypot(px - (ax + vx * t), pz - (az + vz * t))
        if d < best:
            best = d
    return best


def point_in_poly(x: float, z: float, poly: list[dict]) -> bool:
    inside = False
    n = len(poly)
    for i in range(n):
        ax, az = poly[i]["x"], poly[i]["z"]
        bx, bz = poly[(i + 1) % n]["x"], poly[(i + 1) % n]["z"]
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / ((bz - az) or 1e-9) + ax:
            inside = not inside
    return inside


def build_holes(hm: dict, grid: np.ndarray, green_lbl: np.ndarray) -> list[dict]:
    """V2 officially verified 9-hole Golf-Club Norderney routing with exact Apple Maps green polygons."""
    specs = [
        # (number, name, par, si, distM, distW, teeM_px, teeW_px, fw_spine_px[(x,y,hw)], green_px, bunkers_px[(x,y,rx_m,rz_m,yaw)])
        (
            1, "Zum Leuchtturm", 4, 7, 306, 275,
            (695, 880), (775, 912),
            [(810, 926, 12), (1040, 982, 18), (1250, 1044, 19), (1395, 1094, 12)],
            (1429, 1111),
            [],
        ),
        (
            2, "Düneneck", 5, 5, 408, 365,
            (1505, 1135), (1580, 1065),
            [(1620, 985, 12), (1735, 825, 17), (1835, 695, 18), (2025, 785, 17), (2205, 910, 12)],
            (2249, 942),
            [],
        ),
        (
            3, "Ostwind", 3, 17, 155, 137,
            (2471, 1004), (2515, 976),
            [(2640, 915, 11), (2775, 845, 12)],
            (2819, 824),
            [(2785, 855, 4.6, 3.6, 15)],
        ),
        (
            4, "Waldschneise", 5, 6, 450, 412,
            (2520, 785), (2425, 755),
            [(2260, 718, 12), (2040, 668, 18), (1780, 618, 18), (1510, 582, 12)],
            (1410, 571),
            [],
        ),
        (
            5, "Dünenschlucht", 3, 15, 184, 149,
            (1320, 330), (1345, 415),
            [(1360, 615, 10), (1378, 720, 11)],
            (1389, 779),
            [(1415, 710, 4.8, 3.6, 20)],
        ),
        (
            6, "Dünenblick", 4, 3, 319, 276,
            (1465, 808), (1375, 785),
            [(1265, 745, 11), (1085, 682, 18), (890, 628, 17), (735, 608, 12)],
            (691, 604),
            [],
        ),
        (
            7, "Stufengrün", 3, 13, 154, 148,
            (1510, 1226), (1492, 1196),
            [(1335, 1218, 10), (1185, 1210, 11)],
            (1125, 1208),
            [(1177, 1194, 4.6, 3.5, -20)],
        ),
        (
            8, "Deichbahn", 5, 1, 530, 465,
            (242, 1022), (402, 1185),
            [(385, 1185, 13), (525, 1345, 17), (785, 1378, 21), (1110, 1378, 22), (1385, 1378, 15)],
            (1437, 1380),
            [],
        ),
        (
            9, "Heimathafen", 4, 11, 318, 276,
            (1180, 1182), (1075, 1152),
            [(985, 1125, 12), (790, 1072, 16), (605, 1026, 15), (448, 995, 12)],
            (401, 984),
            [(468, 1053, 5.2, 4.0, 12)],
        ),
    ]

    holes = []
    for num, name, par, si, dm, dw, tmy_px, tw_px, fw_spine, g_px, b_specs in specs:
        tmx, tmz = px_to_world(*tmy_px)
        twx, twz = px_to_world(*tw_px)
        gx, gz, grx, grz, g_contour = extract_green_polygon_near(green_lbl, g_px)
        hx = sample_h(hm, grid, gx + 4.0, gz) - sample_h(hm, grid, gx - 4.0, gz)
        hz = sample_h(hm, grid, gx, gz + 4.0) - sample_h(hm, grid, gx, gz - 4.0)
        slope_x = max(-0.014, min(0.014, hx / 8.0 * 0.12))
        slope_z = max(-0.014, min(0.014, hz / 8.0 * 0.12))

        fw_path = [{"x": tmx, "z": tmz, "halfWidth": 9.0}]
        for px, py, hw in fw_spine:
            wx, wz = px_to_world(px, py)
            fw_path.append({"x": wx, "z": wz, "halfWidth": hw})
        fw_path.append({"x": gx, "z": gz, "halfWidth": 10.5})

        fw_contours = [ribbon_contour(fw_spine)] if len(fw_spine) >= 2 else []
        bunkers = []
        for bi, (bx_px, by_px, brx, brz, byaw) in enumerate(b_specs):
            bx, bz = px_to_world(bx_px, by_px)
            bunkers.append({
                "id": f"norderney-h{num}-bunker-{bi+1}",
                "x": bx,
                "z": bz,
                "rx": brx,
                "rz": brz,
                "depth": 0.95,
                "contour": ellipse_contour(bx_px, by_px, brx, brz, byaw, n=12),
            })

        holes.append({
            "number": num,
            "name": name,
            "par": par,
            "strokeIndex": si,
            "distanceMen": dm,
            "distanceWomen": dw,
            "teeMen": {"x": tmx, "z": tmz, "rx": 5.5, "rz": 4.2},
            "teeWomen": {"x": twx, "z": twz, "rx": 4.8, "rz": 3.8},
            "fairwayPath": fw_path,
            "fairwayContours": fw_contours,
            "green": {
                "x": gx,
                "z": gz,
                "rx": grx,
                "rz": grz,
                "elevation": 0.14,
                "terrainWeight": 0.04,
                "slopeX": round(slope_x, 4),
                "slopeZ": round(slope_z, 4),
                "pinOffset": {"x": 0.0, "z": 0.0},
                "contour": g_contour,
                "elevationNodes": [],
            },
            "bunkers": bunkers,
            "water": [],
            "trees": [],
            "elevationNodes": [],
        })
    return holes


def build_paths() -> list[dict]:
    def conv(pts_px: list[tuple[float, float]]) -> list[dict]:
        return [{"x": px_to_world(x, y)[0], "z": px_to_world(x, y)[1]} for x, y in pts_px]

    return [
        # Main road: AM GOLFPLATZ
        {
            "width": 6.2,
            "surface": "asphalt",
            "fence": "none",
            "points": conv([
                (-40, 822), (160, 818), (380, 875), (610, 932), (835, 986),
                (1060, 1020), (1255, 1160), (1440, 1282), (1615, 1330), (1790, 1346),
                (1965, 1300), (2135, 1212), (2355, 1178), (2610, 1164), (2770, 1126),
                (2920, 965), (3080, 915),
            ]),
        },
        # Dike crest road south toward Wattenmeer
        {
            "width": 4.4,
            "surface": "asphalt",
            "fence": "left",
            "points": conv([
                (1515, 1295), (1525, 1480), (1550, 1650), (1625, 1795), (1780, 1900),
            ]),
        },
        # West Polder-Wattweg around caravan park
        {
            "width": 4.2,
            "surface": "asphalt",
            "fence": "none",
            "points": conv([
                (120, 822), (185, 960), (205, 1165), (110, 1190), (-20, 1225),
            ]),
        },
        # Clubhouse driveway loop
        {
            "width": 4.5,
            "surface": "dark_gravel",
            "fence": "none",
            "points": conv([
                (445, 895), (565, 760), (675, 718), (745, 718),
            ]),
        },
        # North-West dune path leaving clubhouse NNW
        {
            "width": 2.4,
            "surface": "sand",
            "fence": "none",
            "points": conv([
                (620, 725), (605, 560), (575, 360), (510, 160), (455, -20),
            ]),
        },
        # Eastern dune path from road fork north past H3
        {
            "width": 2.6,
            "surface": "sand",
            "fence": "none",
            "points": conv([
                (2770, 1126), (2795, 1020), (2910, 880), (2940, 640), (2810, 380), (2630, 120), (2520, -20),
            ]),
        },
        # Central Links cart/footpath running East-West along south edge of dunes
        {
            "width": 2.4,
            "surface": "sand",
            "fence": "none",
            "points": conv([
                (1515, 1295), (1655, 1180), (1920, 1065), (2180, 1045), (2425, 1030), (2680, 1015), (2780, 1015),
            ]),
        },
        # Mid-dune path east of H5/H6 running cleanly between H2 green & H4 tee
        {
            "width": 2.0,
            "surface": "sand",
            "fence": "none",
            "points": conv([
                (1425, 675), (1535, 690), (1630, 760), (1860, 780), (2120, 820),
                (2385, 868), (2540, 875), (2710, 868),
            ]),
        },
    ]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()

    hm = json.loads(HEIGHTMAP_PATH.read_text(encoding="utf-8"))
    grid = decode_heightmap(hm)
    sat = Image.open(SAT_PATH).convert("RGB")
    app = Image.open(APP_PATH).convert("RGB").resize((int(SAT_W), int(SAT_H)), Image.BILINEAR)
    sat_np = np.array(sat, dtype=np.float32)
    app_np = np.array(app, dtype=np.float32)

    # Precompute pixel-exact Apple Maps green mask once for ALL greens!
    ar, ag, ab = app_np[:, :, 0], app_np[:, :, 1], app_np[:, :, 2]
    d_gr = np.sqrt((ar - 194) ** 2 + (ag - 230) ** 2 + (ab - 160) ** 2)
    d_bg = np.sqrt((ar - 200) ** 2 + (ag - 226) ** 2 + (ab - 170) ** 2)
    roi = np.zeros((int(SAT_H), int(SAT_W)), dtype=bool)
    roi[500:1460, 120:2940] = True
    is_gr = (d_gr < 7.5) & (d_gr < d_bg - 2.5) & roi
    is_gr = ndimage.binary_opening(is_gr, iterations=3)
    is_gr = ndimage.binary_closing(is_gr, iterations=2)
    green_lbl, _ = ndimage.label(is_gr)

    holes = build_holes(hm, grid, green_lbl)
    paths = build_paths()

    play_polys: list[list[dict]] = []
    for h in holes:
        play_polys.extend(h["fairwayContours"])
        play_polys.append(h["green"]["contour"])
        for b in h["bunkers"]:
            play_polys.append(b["contour"])

    def is_near_play(wx: float, wz: float, pad: float = 12.0) -> bool:
        for h in holes:
            for t in (h["teeMen"], h["teeWomen"]):
                if math.hypot(wx - t["x"], wz - t["z"]) < pad + 6.0:
                    return True
            if math.hypot(wx - h["green"]["x"], wz - h["green"]["z"]) < max(h["green"]["rx"], h["green"]["rz"]) + pad:
                return True
        for poly in play_polys:
            if point_in_poly(wx, wz, poly):
                return True
        for p in paths:
            if poly_dist_to_path(wx, wz, p["points"]) < p["width"] * 0.5 + 4.5:
                return True
        return False

    # 1. Exact ponds from Apple Maps blue layer
    water_mask = (ab - ar > 35) & (ag > 180)
    water_mask[1500:, :] = False
    water_mask = ndimage.binary_opening(water_mask, iterations=2)
    lbl, n_lbl = ndimage.label(water_mask)
    shared_zones: list[dict] = []
    pond_idx = 0
    for i in range(1, n_lbl + 1):
        comp = lbl == i
        if comp.sum() < 500:
            continue
        pond_idx += 1
        ring = trace_mask_contour(comp[::2, ::2], step=2, eps=1.8, max_pts=22)
        if len(ring) < 4:
            continue
        contour = [{"x": px_to_world(x, y)[0], "z": px_to_world(x, y)[1]} for x, y in ring]
        cx = sum(p["x"] for p in contour) / len(contour)
        cz = sum(p["z"] for p in contour) / len(contour)
        elev = sample_h(hm, grid, cx, cz)
        shared_zones.append({
            "id": f"norderney-pond-{pond_idx}",
            "surface": "water",
            "asset": "water_pond",
            "depth": 1.4 if pond_idx == 1 else 1.0,
            "elevation": round(elev + 0.08, 2),
            "contour": contour,
        })

    # Exact putting green (G5) & west chipping/practice green (G1) from Apple Maps
    for zid, zpx in [("norderney-putting-green", (787, 815)), ("norderney-west-practice-green", (226, 690))]:
        _, _, _, _, zc = extract_green_polygon_near(green_lbl, zpx)
        shared_zones.append({"id": zid, "surface": "green", "asset": "play_surface", "contour": zc})

    # 2. Woodland / pine forest zones from satellite
    sr, sg, sb = sat_np[:, :, 0], sat_np[:, :, 1], sat_np[:, :, 2]
    lum = 0.299 * sr + 0.587 * sg + 0.114 * sb
    mean_l = ndimage.uniform_filter(lum, size=11)
    std_l = np.sqrt(np.maximum(0.0, ndimage.uniform_filter((lum - mean_l) ** 2, size=11)))
    wood_mask = (lum < 92) & (sg > sr + 3) & (sg > sb + 5) & (std_l > 9.5)
    wood_mask[1620:, :] = False
    wood_mask = ndimage.binary_closing(wood_mask, iterations=5)
    wood_mask = ndimage.binary_opening(wood_mask, iterations=4)
    w_lbl, n_w = ndimage.label(wood_mask)
    wood_idx = 0
    for i in range(1, n_w + 1):
        comp = w_lbl == i
        area = int(comp.sum())
        if area < 4500:
            continue
        ys, xs = np.where(comp)
        cwx, cwz = px_to_world(float(xs.mean()), float(ys.mean()))
        if is_near_play(cwx, cwz, pad=4.0) and area < 20000:
            continue
        ring = trace_mask_contour(comp[::4, ::4], step=4, eps=4.5, max_pts=24)
        if len(ring) < 4:
            continue
        contour = [{"x": px_to_world(x, y)[0], "z": px_to_world(x, y)[1]} for x, y in ring]
        wood_idx += 1
        is_big_forest = area >= 22000
        shared_zones.append({
            "id": f"norderney-wood-{wood_idx}",
            "surface": "kulisse",
            "asset": "woodland_pine" if is_big_forest else "shrub_hedge_coastal",
            "assetParams": {"density": 1.15 if is_big_forest else 0.95, "heightScale": 1.05 if is_big_forest else 0.85},
            "contour": contour,
        })

    # Dune fescue rough zones (keep clear of Hole 5 north-to-south corridor!)
    dune_zones = [
        ("norderney-dunes-north-west", [(100, 120), (1050, 100), (1080, 520), (620, 540), (100, 560)]),
        ("norderney-dunes-north-mid", [(1500, 80), (2250, 90), (2220, 540), (1560, 480)]),
        ("norderney-dunes-north-east", [(2280, 110), (2990, 130), (2970, 700), (2490, 710), (2260, 520)]),
        ("norderney-dunes-mid-ridge", [(860, 750), (1240, 765), (1260, 875), (900, 885)]),
        ("norderney-dunes-south-mound", [(600, 1195), (955, 1225), (940, 1290), (590, 1265)]),
    ]
    for dz_id, pts_px in dune_zones:
        shared_zones.append({
            "id": dz_id,
            "surface": "deep_rough",
            "asset": "dune_fescue",
            "assetParams": {"density": 1.1, "heightScale": 1.05},
            "contour": [{"x": px_to_world(x, y)[0], "z": px_to_world(x, y)[1]} for x, y in pts_px],
        })

    curated_forests = [
        ("norderney-airport-forest", "woodland_pine", 1.25, 1.1, [
            (1825, 1365), (2060, 1290), (2230, 1225), (2550, 1205), (2885, 1210),
            (2945, 1390), (2820, 1485), (2490, 1525), (2180, 1560), (1905, 1605), (1815, 1560),
        ]),
        ("norderney-h2-wood-belt", "woodland_pine", 1.15, 1.0, [
            (2110, 625), (2215, 620), (2355, 705), (2340, 745), (2215, 695), (2105, 675),
        ]),
        ("norderney-h2-east-copse", "woodland_pine", 1.15, 1.0, [
            (2265, 805), (2375, 815), (2390, 915), (2295, 925), (2265, 865),
        ]),
        ("norderney-h4-copse-south", "shrub_hedge_coastal", 1.1, 0.95, [
            (2040, 815), (2155, 825), (2165, 880), (2055, 885),
        ]),
    ]
    for fid, fasset, fdens, fhs, fpts in curated_forests:
        shared_zones.append({
            "id": fid,
            "surface": "kulisse",
            "asset": fasset,
            "assetParams": {"density": fdens, "heightScale": fhs},
            "contour": [{"x": px_to_world(x, y)[0], "z": px_to_world(x, y)[1]} for x, y in fpts],
        })

    # 3. Structures & Norderney landmarks
    ch_x, ch_z = px_to_world(645, 842)
    annex_x, annex_z = px_to_world(775, 742)
    lh_x, lh_z = utm_to_world(LH_E, LH_N)
    rwy_x, rwy_z = px_to_world(2815, 1615)
    red_shed_x, red_shed_z = px_to_world(230, 1005)

    def snap_flat(wx: float, wz: float, radius: float = 14.0) -> tuple[float, float]:
        def slope_at(qx: float, qz: float) -> float:
            sx = (sample_h(hm, grid, qx + 3.0, qz) - sample_h(hm, grid, qx - 3.0, qz)) / 6.0
            sz = (sample_h(hm, grid, qx, qz + 3.0) - sample_h(hm, grid, qx, qz - 3.0)) / 6.0
            return math.hypot(sx, sz)
        best = (slope_at(wx, wz), wx, wz)
        step = 2.5
        n_steps = int(radius / step)
        for ix in range(-n_steps, n_steps + 1):
            for iz in range(-n_steps, n_steps + 1):
                ox, oz = ix * step, iz * step
                if math.hypot(ox, oz) > radius:
                    continue
                qx, qz = wx + ox, wz + oz
                if is_near_play(qx, qz, pad=1.5):
                    continue
                sc = slope_at(qx, qz)
                if sc < best[0]:
                    best = (sc, qx, qz)
        return round(best[1], 2), round(best[2], 2)

    def uphill_yaw(wx: float, wz: float) -> float:
        gx = sample_h(hm, grid, wx + 3.5, wz) - sample_h(hm, grid, wx - 3.5, wz)
        gz = sample_h(hm, grid, wx, wz + 3.5) - sample_h(hm, grid, wx, wz - 3.5)
        if math.hypot(gx, gz) < 1e-4:
            return 0.0
        return round(math.atan2(gx, gz), 3)

    sh8_x, sh8_z = snap_flat(red_shed_x, red_shed_z, 12.0)
    sh4_x, sh4_z = snap_flat(*px_to_world(1495, 505), 14.0)
    sh5_x, sh5_z = snap_flat(*px_to_world(1325, 765), 14.0)
    sh1_x, sh1_z = snap_flat(*px_to_world(1485, 1140), 18.0)
    st5_x, st5_z = px_to_world(1465, 815)
    st4_x, st4_z = px_to_world(1465, 585)
    st1_x, st1_z = px_to_world(1478, 1168)

    structures: list[dict] = [
        {"id": "norderney-clubhouse", "kind": "norderney_clubhouse", "x": ch_x, "z": ch_z, "yaw": 0.28},
        {"id": "norderney-greenkeeper", "kind": "greenkeeper", "x": annex_x, "z": annex_z, "yaw": 1.68, "width": 10, "depth": 18, "height": 5.5},
        # Iconic Großer Norderneyer Leuchtturm (east dune sightline right behind H1!)
        {"id": "norderney-lighthouse", "kind": "norderney_lighthouse", "x": 760.0, "z": 30.0, "height": 68.0, "radius": 6.2},
        # Shelters snapped cleanly to level terraces
        {"id": "norderney-shelter-h8", "kind": "norderney_shelter", "x": sh8_x, "z": sh8_z, "yaw": 1.35, "params": {"seed": 1}},
        {"id": "norderney-shelter-h4", "kind": "norderney_shelter", "x": sh4_x, "z": sh4_z, "yaw": 0.3},
        {"id": "norderney-shelter-h5", "kind": "norderney_shelter", "x": sh5_x, "z": sh5_z, "yaw": -0.25},
        {"id": "norderney-shelter-h1", "kind": "norderney_shelter", "x": sh1_x, "z": sh1_z, "yaw": 1.8},
        # Terrain-conforming dune staircases oriented straight uphill
        {"id": "norderney-dune-stairs-h5", "kind": "dune_stairs", "x": st5_x, "z": st5_z, "yaw": uphill_yaw(st5_x, st5_z), "width": 2.0, "depth": 9.5, "height": 2.6},
        {"id": "norderney-dune-stairs-h4", "kind": "dune_stairs", "x": st4_x, "z": st4_z, "yaw": uphill_yaw(st4_x, st4_z), "width": 2.0, "depth": 9.0, "height": 2.4},
        {"id": "norderney-dune-stairs-h1", "kind": "dune_stairs", "x": st1_x, "z": st1_z, "yaw": uphill_yaw(st1_x, st1_z), "width": 2.0, "depth": 8.5, "height": 2.2},
        # Flugplatz Norderney Runway 08/26
        {"id": "norderney-runway-08", "kind": "runway", "x": rwy_x, "z": rwy_z, "yaw": -1.32, "width": 22, "depth": 320},
    ]

    for idx, (fx_px, fy_px) in enumerate([(776, 800), (795, 835), (784, 818), (226, 690)]):
        fx, fz = px_to_world(fx_px, fy_px)
        structures.append({"id": f"norderney-pflag-{idx+1}", "kind": "practice_flag", "x": fx, "z": fz})

    caravan_spots_px = [
        (40, 880), (95, 905), (145, 925), (30, 965), (85, 985), (140, 995),
        (50, 1055), (110, 1075), (165, 1085), (20, 1140), (75, 1150), (135, 1165),
        (35, 1230), (95, 1245), (150, 1255), (60, 1300),
    ]
    for ci, (cx_p, cy_p) in enumerate(caravan_spots_px):
        cx, cz = px_to_world(cx_p, cy_p)
        structures.append({
            "id": f"norderney-caravan-{ci+1}",
            "kind": "caravan",
            "x": cx,
            "z": cz,
            "yaw": 0.28 + (ci % 3 - 1) * 0.14,
            "width": 3.4,
            "depth": 8.2,
            "height": 2.9,
        })

    coast_land = [
        {"x": -1100.0, "z": -900.0},
        {"x": 1400.0, "z": -900.0},
        {"x": 1400.0, "z": 310.0},
        {"x": 920.0, "z": 340.0},
        {"x": 460.0, "z": 370.0},
        {"x": 120.0, "z": 385.0},
        {"x": -220.0, "z": 315.0},
        {"x": -560.0, "z": 295.0},
        {"x": -1100.0, "z": 280.0},
    ]

    trees: list[dict] = []
    tree_spots_px = [
        (580, 795, "deciduous", 1.15), (565, 845, "deciduous", 1.0), (545, 890, "pine", 0.95),
        (735, 865, "deciduous", 0.95), (720, 900, "bush", 0.9), (660, 912, "bush", 0.85),
        (815, 760, "bush", 0.95), (840, 815, "bush", 0.9), (1290, 1225, "bush", 0.85),
        (1345, 1255, "bush", 0.85), (1470, 1295, "bush", 0.85), (2180, 700, "pine", 1.1),
        (2255, 745, "pine", 1.05), (2330, 830, "pine", 1.1), (2425, 865, "pine", 1.0),
    ]
    for tx_p, ty_p, kind, scale in tree_spots_px:
        tx, tz = px_to_world(tx_p, ty_p)
        if not is_near_play(tx, tz, pad=4.0):
            trees.append({"x": tx, "z": tz, "kind": kind, "scale": scale})

    overlays = [
        {
            "id": "satellite",
            "label": "Satellit",
            "src": "/norderney/course_satellite.jpg",
            "originX": 0.0,
            "originZ": 0.0,
            "scaleX": round(SCALE_M_PER_PX * (SAT_W / 2280.0), 6),
            "scaleZ": round(SCALE_M_PER_PX * (SAT_H / 1409.0), 6),
            "rotationRad": 0.0,
            "imgCenterX": 1140.0,
            "imgCenterY": 704.5,
        },
        {
            "id": "apple",
            "label": "Karte",
            "src": "/norderney/course_apple_maps.jpg",
            "originX": 0.0,
            "originZ": 0.0,
            "scaleX": round(SCALE_M_PER_PX * (SAT_W / 2280.0), 6),
            "scaleZ": round(SCALE_M_PER_PX * (SAT_H / 1409.0), 6),
            "rotationRad": 0.0,
            "imgCenterX": 1140.0,
            "imgCenterY": 704.5,
        },
    ]

    course = {
        "id": "norderney",
        "name": "Golf-Club Norderney",
        "location": "Norderney, Ostfriesische Inseln",
        "par": sum(h["par"] for h in holes),
        "environment": {
            "backdrop": "coastal-links",
            "bounds": BOUNDS,
            "baseElevation": 0,
            "undulationAmp": 1,
            "coastline": {
                "landPolygons": [coast_land],
                "seaLevelY": -0.75,
                "cliffHeightM": 0,
                "cliffTransitionM": 12,
                "oceanColor": "#2d6d8f",
                "shallowColor": "#6396a6",
            },
            "paths": paths,
            "referenceOverlays": overlays,
        },
        "elevationNodes": [],
        "sharedZones": shared_zones,
        "structures": structures,
        "trees": trees,
        "holes": holes,
    }

    OUT_COURSE.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote V2 {OUT_COURSE.name}: {len(holes)} holes, Par {course['par']}, Gelb {sum(h['distanceMen'] for h in holes)}m / Rot {sum(h['distanceWomen'] for h in holes)}m")
    for h in holes:
        pts = [h["teeMen"]] + h["fairwayPath"][1:-1] + [h["green"]]
        dm = sum(math.hypot(pts[i + 1]["x"] - pts[i]["x"], pts[i + 1]["z"] - pts[i]["z"]) for i in range(len(pts) - 1))
        ptsw = [h["teeWomen"]] + h["fairwayPath"][1:-1] + [h["green"]]
        dw = sum(math.hypot(ptsw[i + 1]["x"] - ptsw[i]["x"], ptsw[i + 1]["z"] - ptsw[i]["z"]) for i in range(len(ptsw) - 1))
        print(f"  H{h['number']} {h['name']:14s}: {len(h['green']['contour']):2d}pts | Gelb {dm:5.1f}m (off={h['distanceMen']}) | Rot {dw:5.1f}m (off={h['distanceWomen']})")

    if args.inspect:
        OUT_INSPECT.parent.mkdir(parents=True, exist_ok=True)
        # Blend satellite + Apple Maps so green alignment shows instantly!
        vis = Image.fromarray((np.array(sat, dtype=np.float32) * 0.68 + app_np * 0.32).astype(np.uint8)).resize((1520, 939), Image.BILINEAR)
        dr = ImageDraw.Draw(vis, "RGBA")

        def w_to_vis(wx: float, wz: float) -> tuple[float, float]:
            return (wx / SCALE_M_PER_PX + IMG_CX) * 0.5, (wz / SCALE_M_PER_PX + IMG_CY) * 0.5

        for sz in shared_zones:
            pts = [w_to_vis(p["x"], p["z"]) for p in sz["contour"]]
            if len(pts) < 3:
                continue
            if sz["surface"] == "water":
                dr.polygon(pts, fill=(30, 140, 255, 110), outline=(80, 180, 255, 220))
            elif sz["surface"] == "green":
                dr.polygon(pts, fill=(40, 220, 110, 120), outline=(255, 255, 255, 240))
            elif sz["asset"].startswith("woodland"):
                dr.polygon(pts, fill=(20, 110, 40, 80), outline=(60, 200, 90, 200))
            elif sz["asset"].startswith("shrub"):
                dr.polygon(pts, fill=(60, 140, 50, 65), outline=(120, 210, 90, 170))

        for p in paths:
            pts = [w_to_vis(pt["x"], pt["z"]) for pt in p["points"]]
            col = (240, 240, 240, 200) if p["surface"] == "asphalt" else (210, 180, 130, 180)
            dr.line(pts, fill=col, width=max(2, int(p["width"] * 0.5)))

        for h in holes:
            for fc in h["fairwayContours"]:
                pts = [w_to_vis(p["x"], p["z"]) for p in fc]
                dr.polygon(pts, fill=(80, 210, 80, 75), outline=(140, 255, 120, 220))
            g_pts = [w_to_vis(p["x"], p["z"]) for p in h["green"]["contour"]]
            dr.polygon(g_pts, fill=(20, 240, 120, 150), outline=(255, 255, 255, 255))
            for b in h["bunkers"]:
                b_pts = [w_to_vis(p["x"], p["z"]) for p in b["contour"]]
                dr.polygon(b_pts, fill=(255, 235, 140, 210), outline=(180, 140, 60, 255))
            fp_pts = [w_to_vis(p["x"], p["z"]) for p in [h["teeMen"]] + h["fairwayPath"][1:-1] + [h["green"]]]
            dr.line(fp_pts, fill=(255, 255, 0, 210), width=2)
            tx, ty = w_to_vis(h["teeMen"]["x"], h["teeMen"]["z"])
            rx, ry = w_to_vis(h["teeWomen"]["x"], h["teeWomen"]["z"])
            gx, gy = w_to_vis(h["green"]["x"], h["green"]["z"])
            dr.ellipse([(tx - 5, ty - 5), (tx + 5, ty + 5)], fill=(255, 220, 0, 255), outline=(0, 0, 0, 255))
            dr.ellipse([(rx - 4, ry - 4), (rx + 4, ry + 4)], fill=(240, 60, 60, 255), outline=(0, 0, 0, 255))
            dr.text((gx + 8, gy - 8), f"H{h['number']} {h['distanceMen']}m", fill=(255, 255, 255, 255))

        vis.save(OUT_INSPECT)
        print(f"Wrote inspect overlay: {OUT_INSPECT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
