#!/usr/bin/env python3
"""
Generate packages/golf-core/src/course/westerwinkel.course.json for
Golfclub Wasserschloss Westerwinkel e.V. (18 holes, Par 72, Men 5898 m / Women 5172 m)
using pixel-accurate Moore-Neighbor contour extraction from course_apple_maps.png
and woodland/context extraction from course_apple_satellite.png, registered to the
Geobasis-NRW 1 m LiDAR DGM1 heightmap (westerwinkel.heightmap.json).

Run:
    uv run --with numpy --with scipy --with pillow python3 tools/refine_westerwinkel_course.py --inspect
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
    binary_closing,
    binary_dilation,
    binary_erosion,
    binary_fill_holes,
    binary_opening,
    gaussian_filter,
    label,
    map_coordinates,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
APPLE_MAPS_PATH = REPO_ROOT / "design_goal/Golfclub Westerwinkel/course_apple_maps.png"
SAT_PATH = REPO_ROOT / "design_goal/Golfclub Westerwinkel/course_apple_satellite.png"
HEIGHTMAP_PATH = REPO_ROOT / "packages/golf-core/src/course/westerwinkel.heightmap.json"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/westerwinkel.course.json"
OUT_INSPECT = REPO_ROOT / "tools/dgm1/out/westerwinkel_inspect.png"

# Registered frame locked to course_apple_maps.png (3418 x 1810) & course_apple_satellite.png (3418 x 1816)
MAP_W = 3418
MAP_H = 1810
IMG_CX = MAP_W * 0.5
IMG_CY = MAP_H * 0.5
SCALE = 0.81221
BOUNDS = {"minX": -1080.0, "maxX": 1080.0, "minZ": -735.0, "maxZ": 735.0}
FULL_W_M = MAP_W * SCALE
FULL_H_M = MAP_H * SCALE

# Official Scorecard (2022-04_Golfclub-Westerwinkel_008_Scorekarten_ANSICHT-1.pdf)
# Out: Par 37, 3133 / 2747 m | In: Par 35, 2765 / 2425 m | Total: Par 72, 5898 / 5172 m
HOLE_SPECS: list[dict[str, Any]] = [
    {
        "n": 1, "name": "Schlossblick", "par": 4, "hcp": 7, "ym": 358, "rm": 322,
        "fw_hint": (1380, 460), "green_px": (1423, 286), "green_size": (32, 22),
        "tee_y": (1187, 608), "tee_r": (1222, 548),
        "pin_px": (1423, 286),
    },
    {
        "n": 2, "name": "Nordallee", "par": 4, "hcp": 9, "ym": 370, "rm": 327,
        "fw_hint": (1750, 315), "green_px": (1921, 407), "green_size": (27, 21),
        "tee_y": (1532, 270), "tee_r": (1586, 274),
        "pin_px": (1921, 407),
    },
    {
        "n": 3, "name": "Gartenschanze", "par": 3, "hcp": 15, "ym": 159, "rm": 139,
        "fw_hint": (1985, 330), "green_px": (1975, 264), "green_size": (22, 20),
        "tee_y": (1997, 458), "tee_r": (1995, 434),
        "pin_px": (1975, 264),
    },
    {
        "n": 4, "name": "Ostwiese", "par": 5, "hcp": 3, "ym": 459, "rm": 395,
        "fw_hint": (2390, 515), "green_px": (2485, 697), "green_size": (30, 22),
        "tee_y": (2342, 165), "tee_r": (2355, 232),
        "pin_px": (2485, 697),
    },
    {
        "n": 5, "name": "Bachlauf", "par": 5, "hcp": 13, "ym": 437, "rm": 387,
        "fw_hint": (2442, 1273), "green_px": (2457, 1349), "green_size": (35, 19),
        "tee_y": (2415, 818), "tee_r": (2428, 882),
        "pin_px": (2457, 1349),
    },
    {
        "n": 6, "name": "Inselteich", "par": 3, "hcp": 17, "ym": 151, "rm": 130,
        "fw_hint": (2639, 1296), "green_px": (2702, 1261), "green_size": (19, 18),
        "tee_y": (2526, 1327), "tee_r": (2550, 1317),
        "pin_px": (2702, 1261),
    },
    {
        "n": 7, "name": "Bunkerwiese", "par": 4, "hcp": 5, "ym": 388, "rm": 324,
        "fw_hint": (2554, 983), "green_px": (2487, 828), "green_size": (27, 20),
        "tee_y": (2733, 1230), "tee_r": (2659, 1180),
        "pin_px": (2487, 828),
    },
    {
        "n": 8, "name": "Halfway-Bahn", "par": 4, "hcp": 11, "ym": 312, "rm": 271,
        "fw_hint": (2277, 663), "green_px": (2165, 598), "green_size": (33, 21),
        "tee_y": (2485, 760), "tee_r": (2450, 765),
        "pin_px": (2165, 598),
    },
    {
        "n": 9, "name": "Schlosswald", "par": 5, "hcp": 1, "ym": 499, "rm": 452,
        "fw_hint": (1721, 392), "green_px": (1560, 395), "green_size": (23, 24),
        "tee_y": (2108, 622), "tee_r": (2058, 592),
        "pin_px": (1560, 395),
    },
    {
        "n": 10, "name": "Parktor", "par": 4, "hcp": 14, "ym": 295, "rm": 264,
        "fw_hint": (1574, 1152), "green_px": (1554, 1284), "green_size": (20, 18),
        "tee_y": (1592, 922), "tee_r": (1581, 962),
        "pin_px": (1554, 1284),
    },
    {
        "n": 11, "name": "Mittelallee", "par": 4, "hcp": 18, "ym": 299, "rm": 252,
        "fw_hint": (1643, 1071), "green_px": (1689, 957), "green_size": (21, 22),
        "tee_y": (1605, 1315), "tee_r": (1618, 1264),
        "pin_px": (1689, 957),
    },
    {
        "n": 12, "name": "Biotop", "par": 4, "hcp": 12, "ym": 319, "rm": 286,
        "fw_hint": (1709, 1151), "green_px": (1723, 1282), "green_size": (20, 20),
        "tee_y": (1764, 902), "tee_r": (1762, 944),
        "pin_px": (1723, 1282),
    },
    {
        "n": 13, "name": "Grabengrün", "par": 3, "hcp": 16, "ym": 160, "rm": 129,
        "fw_hint": (1601, 1378), "green_px": (1543, 1379), "green_size": (23, 20),
        "tee_y": (1736, 1346), "tee_r": (1699, 1364),
        "pin_px": (1543, 1379),
    },
    {
        "n": 14, "name": "Südgarten", "par": 4, "hcp": 4, "ym": 336, "rm": 290,
        "fw_hint": (1416, 1352), "green_px": (1503, 1490), "green_size": (24, 20),
        "tee_y": (1446, 1134), "tee_r": (1454, 1166),
        "pin_px": (1503, 1490),
    },
    {
        "n": 15, "name": "Teichblick", "par": 3, "hcp": 10, "ym": 181, "rm": 147,
        "fw_hint": (1418, 1661), "green_px": (1372, 1712), "green_size": (21, 19),
        "tee_y": (1526, 1560), "tee_r": (1502, 1586),
        "pin_px": (1372, 1712),
    },
    {
        "n": 16, "name": "Gräftenblick", "par": 4, "hcp": 6, "ym": 325, "rm": 294,
        "fw_hint": (1320, 1364), "green_px": (1301, 1219), "green_size": (25, 18),
        "tee_y": (1376, 1612), "tee_r": (1365, 1572),
        "pin_px": (1301, 1219),
    },
    {
        "n": 17, "name": "Westallee", "par": 4, "hcp": 2, "ym": 416, "rm": 378,
        "fw_hint": (1046, 647), "green_px": (982, 460), "green_size": (22, 18),
        "tee_y": (1156, 940), "tee_r": (1145, 902),
        "pin_px": (982, 460),
    },
    {
        "n": 18, "name": "Clubhausteich", "par": 5, "hcp": 8, "ym": 434, "rm": 385,
        "fw_hint": (1058, 435), "green_px": (1123, 762), "green_size": (24, 18),
        "tee_y": (918, 314), "tee_r": (966, 338),
        "pin_px": (1123, 762),
    },
]


def px_to_world(px: float, py: float) -> tuple[float, float]:
    return (
        round((px - IMG_CX) * SCALE, 2),
        round((py - IMG_CY) * SCALE, 2),
    )


def pt_w(px: float, py: float) -> dict[str, float]:
    x, z = px_to_world(px, py)
    return {"x": x, "z": z}


def poly_area_px(pts: list[tuple[float, float]]) -> float:
    if len(pts) < 3:
        return 0.0
    s = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return 0.5 * s


def rdp(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 3:
        return pts
    x1, y1 = pts[0]
    x2, y2 = pts[-1]
    dx, dy = x2 - x1, y2 - y1
    denom = math.hypot(dx, dy)
    best_d, best_i = -1.0, 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        d = math.hypot(px - x1, py - y1) if denom < 1e-9 else abs(dy * px - dx * py + x2 * y1 - y2 * x1) / denom
        if d > best_d:
            best_d, best_i = d, i
    if best_d > eps:
        left = rdp(pts[: best_i + 1], eps)
        right = rdp(pts[best_i:], eps)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def simplify_closed(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 6:
        return pts
    # Split at farthest pair so RDP handles closed loop cleanly
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    i0 = max(range(len(pts)), key=lambda i: (pts[i][0] - cx) ** 2 + (pts[i][1] - cy) ** 2)
    i1 = max(range(len(pts)), key=lambda i: (pts[i][0] - pts[i0][0]) ** 2 + (pts[i][1] - pts[i0][1]) ** 2)
    if i0 > i1:
        i0, i1 = i1, i0
    a = rdp(pts[i0 : i1 + 1], eps)
    b = rdp(pts[i1:] + pts[: i0 + 1], eps)
    out = a[:-1] + b[:-1]
    return out if len(out) >= 4 else pts


def moore_contour(mask: np.ndarray) -> list[tuple[float, float]]:
    """Trace outer boundary of a binary mask using Moore-Neighbor tracing."""
    h, w = mask.shape
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return []
    # Start at topmost-leftmost pixel
    min_idx = np.argmin(ys * w + xs)
    sy, sx = int(ys[min_idx]), int(xs[min_idx])
    # 8-connected clockwise neighbors (dr, dc)
    nbrs = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    r, c = sy, sx
    back = 6  # entered from west
    pts: list[tuple[float, float]] = [(float(c), float(r))]
    max_steps = int(h * w) + 100
    for _ in range(max_steps):
        found = False
        for k in range(8):
            idx = (back + 1 + k) % 8
            dr, dc = nbrs[idx]
            nr, nc = r + dr, c + dc
            if 0 <= nr < h and 0 <= nc < w and mask[nr, nc]:
                if nr == sy and nc == sx and len(pts) > 3:
                    return pts
                pts.append((float(nc), float(nr)))
                r, c = nr, nc
                back = (idx + 4) % 8
                found = True
                break
        if not found:
            break
    return pts


def smooth_closed(pts: list[tuple[float, float]], iters: int = 1) -> list[tuple[float, float]]:
    cur = pts
    n = len(cur)
    if n < 5:
        return cur
    for _ in range(iters):
        nxt = []
        for i in range(n):
            p0 = cur[(i - 1) % n]
            p1 = cur[i]
            p2 = cur[(i + 1) % n]
            nxt.append((0.2 * p0[0] + 0.6 * p1[0] + 0.2 * p2[0], 0.2 * p0[1] + 0.6 * p1[1] + 0.2 * p2[1]))
        cur = nxt
    return cur


def trace_component_world(
    comp_mask: np.ndarray,
    x0: int,
    y0: int,
    eps_px: float = 1.6,
    smooth_iters: int = 1,
    min_pts: int = 4,
    max_pts: int = 120,
) -> list[dict[str, float]]:
    pad = np.pad(comp_mask, 1, mode="constant", constant_values=False)
    pts = moore_contour(pad)
    if len(pts) < 6:
        return []
    shifted = [(p[0] - 1.0 + x0, p[1] - 1.0 + y0) for p in pts]
    eps = eps_px
    simp = simplify_closed(shifted, eps)
    while len(simp) > max_pts:
        eps *= 1.35
        simp = simplify_closed(shifted, eps)
    simp = smooth_closed(simp, smooth_iters)
    if len(simp) < min_pts:
        return []
    # Ensure consistent CCW winding in world (x, z)
    wpts = [px_to_world(px, py) for px, py in simp]
    if poly_area_px(wpts) < 0:
        wpts.reverse()
    return [{"x": x, "z": z} for x, z in wpts]


def contour_bbox_world(contour: list[dict[str, float]]) -> tuple[float, float, float, float]:
    cx = sum(p["x"] for p in contour) / len(contour)
    cz = sum(p["z"] for p in contour) / len(contour)
    min_x = min(p["x"] for p in contour)
    max_x = max(p["x"] for p in contour)
    min_z = min(p["z"] for p in contour)
    max_z = max(p["z"] for p in contour)
    return cx, cz, max(2.0, (max_x - min_x) * 0.5), max(2.0, (max_z - min_z) * 0.5)


def ellipse_contour(cx_px: float, cy_px: float, rx_m: float, rz_m: float, yaw_rad: float = 0.0, segs: int = 16) -> list[dict[str, float]]:
    cx, cz = px_to_world(cx_px, cy_px)
    ca, sa = math.cos(yaw_rad), math.sin(yaw_rad)
    out = []
    for i in range(segs):
        a = (i / segs) * math.tau
        lx, lz = math.cos(a) * rx_m, math.sin(a) * rz_m
        out.append({"x": round(cx + lx * ca - lz * sa, 2), "z": round(cz + lx * sa + lz * ca, 2)})
    return out


def rect_contour_px(x0: float, y0: float, x1: float, y1: float) -> list[dict[str, float]]:
    return [pt_w(x0, y0), pt_w(x1, y0), pt_w(x1, y1), pt_w(x0, y1)]


def decode_heightmap(hm_path: Path) -> tuple[dict[str, Any], np.ndarray]:
    hm = json.loads(hm_path.read_text(encoding="utf-8"))
    import base64, zlib
    raw = base64.b64decode(hm["dataBase64"])
    cols, rows = hm["cols"], hm["rows"]
    total = cols * rows
    zz = np.zeros(total, dtype=np.int32)
    pos = 0
    for i in range(total):
        shift = 0
        val = 0
        while True:
            b = raw[pos]
            pos += 1
            val |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
        zz[i] = val
    res = np.where((zz & 1) == 0, zz >> 1, -((zz >> 1) + 1)).reshape((rows, cols))
    q = np.zeros((rows, cols), dtype=np.int32)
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
            q[r, c] = res[r, c] + pred
    elev = hm["minY"] + q.astype(np.float32) * hm["scaleY"]
    return hm, elev


def sample_hm(hm: dict[str, Any], elev: np.ndarray, wx: float, wz: float) -> float:
    fx = (wx - hm["minX"]) / (hm["maxX"] - hm["minX"]) * (hm["cols"] - 1)
    fz = (wz - hm["minZ"]) / (hm["maxZ"] - hm["minZ"]) * (hm["rows"] - 1)
    return float(map_coordinates(elev, [[fz], [fx]], order=1, mode="nearest")[0])


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()

    am = np.array(Image.open(APPLE_MAPS_PATH).convert("RGB"))
    sat = np.array(Image.open(SAT_PATH).convert("RGB"))[:MAP_H, :MAP_W]
    r, g, b = am[:, :, 0].astype(int), am[:, :, 1].astype(int), am[:, :, 2].astype(int)

    hm_meta, hm_elev = decode_heightmap(HEIGHTMAP_PATH)

    # Course validity mask (exclude outer UI / far edges)
    valid = np.ones((MAP_H, MAP_W), dtype=bool)
    valid[:145, :] = False
    valid[:, :860] = False
    valid[:, 2810:] = False
    valid[1780:, :] = False

    # Exact Apple Maps palette masks
    green_mask = valid & (np.abs(r - 176) <= 6) & (np.abs(g - 228) <= 6) & (np.abs(b - 141) <= 7)
    fairway_mask = valid & (np.abs(r - 158) <= 7) & (np.abs(g - 206) <= 7) & (np.abs(b - 114) <= 8)
    bunker_mask = valid & (np.abs(r - 244) <= 9) & (np.abs(g - 238) <= 9) & (np.abs(b - 207) <= 11)
    water_mask = valid & (np.abs(r - 129) <= 16) & (np.abs(g - 214) <= 16) & (np.abs(b - 245) <= 16)

    # Extract connected components
    def extract_comps(mask: np.ndarray, min_area: int, open_iter: int = 1, close_iter: int = 0) -> list[dict[str, Any]]:
        m = mask
        if open_iter > 0:
            m = binary_opening(m, iterations=open_iter)
        if close_iter > 0:
            m = binary_closing(m, iterations=close_iter)
        lbl, n = label(m)
        comps = []
        for i in range(1, n + 1):
            ys, xs = np.where(lbl == i)
            if len(xs) < min_area:
                continue
            x0, x1 = int(xs.min()), int(xs.max())
            y0, y1 = int(ys.min()), int(ys.max())
            sub = (lbl[y0 : y1 + 1, x0 : x1 + 1] == i)
            comps.append({
                "area": len(xs),
                "cx": float(xs.mean()),
                "cy": float(ys.mean()),
                "x0": x0, "y0": y0, "x1": x1, "y1": y1,
                "mask": sub,
            })
        return comps

    green_comps = extract_comps(green_mask, min_area=120, open_iter=1)
    fw_comps = extract_comps(fairway_mask, min_area=300, open_iter=1, close_iter=1)
    bunker_comps = extract_comps(bunker_mask, min_area=14, open_iter=1)
    water_comps = extract_comps(water_mask, min_area=60, open_iter=1, close_iter=1)

    print(f"Extracted: greens={len(green_comps)}, fairways={len(fw_comps)}, bunkers={len(bunker_comps)}, water={len(water_comps)}")

    # Match each hole's fairway & green from Apple Maps
    holes_out: list[dict[str, Any]] = []
    used_green_idx: set[int] = set()
    used_fw_idx: set[int] = set()
    play_keepout = np.zeros((MAP_H, MAP_W), dtype=bool)

    for spec in HOLE_SPECS:
        hn = spec["n"]
        gx_h, gy_h = spec["green_px"]
        fx_h, fy_h = spec["fw_hint"]
        ty_px, ty_py = spec["tee_y"]
        tr_px, tr_py = spec["tee_r"]
        g_len, g_wid = spec["green_size"]

        # Nearest green component within 28 px
        best_g, best_gd = None, 28.0
        for gi, gc in enumerate(green_comps):
            dist = math.hypot(gc["cx"] - gx_h, gc["cy"] - gy_h)
            if dist < best_gd:
                best_gd, best_g = dist, gi
        if best_g is not None:
            used_green_idx.add(best_g)
            gc = green_comps[best_g]
            g_contour = trace_component_world(gc["mask"], gc["x0"], gc["y0"], eps_px=1.0, smooth_iters=1, max_pts=32)
            # Mark green in keepout
            play_keepout[gc["y0"] : gc["y1"] + 1, gc["x0"] : gc["x1"] + 1] |= gc["mask"]
        else:
            g_contour = []
        if len(g_contour) < 4:
            ang = math.atan2(gy_h - ty_py, gx_h - ty_px)
            g_contour = ellipse_contour(gx_h, gy_h, g_len * 0.5, g_wid * 0.5, ang, 18)

        g_cx, g_cz, g_rx, g_rz = contour_bbox_world(g_contour)
        pin_x, pin_z = px_to_world(spec["pin_px"][0], spec["pin_px"][1])
        # Keep pin safely inside green bbox center if far off
        if math.hypot(pin_x - g_cx, pin_z - g_cz) > min(g_rx, g_rz) * 0.65:
            pin_x, pin_z = round(g_cx, 2), round(g_cz, 2)

        # Gentle parkland green slope from DGM1, clamped to stay realistically putt-able (< 4%)
        g_h_c = sample_hm(hm_meta, hm_elev, g_cx, g_cz)
        sx_raw = (sample_hm(hm_meta, hm_elev, g_cx + 8, g_cz) - sample_hm(hm_meta, hm_elev, g_cx - 8, g_cz)) / 16.0
        sz_raw = (sample_hm(hm_meta, hm_elev, g_cx, g_cz + 8) - sample_hm(hm_meta, hm_elev, g_cx, g_cz - 8)) / 16.0
        sx = max(-0.015, min(0.015, sx_raw * 0.4))
        sz = max(-0.015, min(0.015, sz_raw * 0.4))

        # Nearest fairway component within 70 px
        best_f, best_fd = None, 70.0
        for fi, fc in enumerate(fw_comps):
            if fi in used_fw_idx:
                continue
            dist = math.hypot(fc["cx"] - fx_h, fc["cy"] - fy_h)
            if dist < best_fd:
                best_fd, best_f = dist, fi
        fw_contours: list[list[dict[str, float]]] = []
        if best_f is not None:
            used_fw_idx.add(best_f)
            fc = fw_comps[best_f]
            f_c = trace_component_world(fc["mask"], fc["x0"], fc["y0"], eps_px=1.6, smooth_iters=1, max_pts=48)
            if len(f_c) >= 4:
                fw_contours.append(f_c)
            play_keepout[fc["y0"] : fc["y1"] + 1, fc["x0"] : fc["x1"] + 1] |= fc["mask"]
        else:
            # Fallback narrow fairway strip for par 3 / missing slice
            ang = math.atan2(gy_h - ty_py, gx_h - ty_px)
            mx, my = (ty_px + gx_h) * 0.5, (ty_py + gy_h) * 0.5
            hlen = max(18.0, math.hypot(gx_h - ty_px, gy_h - ty_py) * SCALE * 0.28)
            fw_contours.append(ellipse_contour(mx, my, hlen, 9.0, ang, 14))

        tx_y, tz_y = px_to_world(ty_px, ty_py)
        tx_r, tz_r = px_to_world(tr_px, tr_py)
        hole_dir = math.atan2(g_cz - tz_y, g_cx - tx_y)

        # Keep tee boxes clear of woods
        for tpx, tpy in ((ty_px, ty_py), (tr_px, tr_py)):
            r0, r1 = max(0, int(tpy) - 18), min(MAP_H, int(tpy) + 19)
            c0, c1 = max(0, int(tpx) - 18), min(MAP_W, int(tpx) + 19)
            play_keepout[r0:r1, c0:c1] = True

        # Assign bunkers within distance of this hole's corridor (we'll attach each bunker to its closest hole below)
        mid_x, mid_z = round((tx_y + g_cx) * 0.5, 2), round((tz_y + g_cz) * 0.5, 2)
        holes_out.append({
            "number": hn,
            "name": f"{hn}. {spec['name']}",
            "par": spec["par"],
            "strokeIndex": spec["hcp"],
            "distanceMen": spec["ym"],
            "distanceWomen": spec["rm"],
            "description": f"Bahn {hn} ({spec['name']}) · Par {spec['par']} · HCP {spec['hcp']} · Herren {spec['ym']} m / Damen {spec['rm']} m",
            "teeMen": {"x": tx_y, "z": tz_y, "rx": 6.0, "rz": 4.2},
            "teeWomen": {"x": tx_r, "z": tz_r, "rx": 5.5, "rz": 4.0},
            "fairwayPath": [
                {"x": tx_y, "z": tz_y, "halfWidth": 10.0},
                {"x": mid_x, "z": mid_z, "halfWidth": 16.0},
                {"x": round(g_cx, 2), "z": round(g_cz, 2), "halfWidth": 11.0},
            ],
            "fairwayContours": fw_contours,
            "green": {
                "x": round(g_cx, 2),
                "z": round(g_cz, 2),
                "rx": round(g_rx, 2),
                "rz": round(g_rz, 2),
                "elevation": 0.14,
                "terrainWeight": 0.04,
                "slopeX": round(sx, 5),
                "slopeZ": round(sz, 5),
                "pinOffset": {"x": round(pin_x - g_cx, 2), "z": round(pin_z - g_cz, 2)},
                "contour": g_contour,
            },
            "bunkers": [],
            "water": [],
            "trees": [],
            "_dir": hole_dir,
            "_g_px": (gx_h, gy_h),
            "_ty_px": (ty_px, ty_py),
        })

    # Attach every bunker inside course bounds to its closest hole segment (tee -> green)
    def dist_to_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
        vx, vy = bx - ax, by - ay
        wx, wy = px - ax, py - ay
        l2 = vx * vx + vy * vy
        t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, (wx * vx + wy * vy) / l2))
        return math.hypot(px - (ax + t * vx), py - (ay + t * vy))

    attached_bunkers = 0
    for bi, bc in enumerate(bunker_comps):
        # Skip driving range practice bunkers? Keep them as bunkers on H1? Actually practice bunkers near (1110, 390)
        if math.hypot(bc["cx"] - 1110, bc["cy"] - 390) < 60:
            continue
        best_h, best_d = None, 85.0
        for h in holes_out:
            d = dist_to_seg(bc["cx"], bc["cy"], h["_ty_px"][0], h["_ty_px"][1], h["_g_px"][0], h["_g_px"][1])
            if d < best_d:
                best_d, best_h = d, h
        if best_h is None:
            continue
        b_c = trace_component_world(bc["mask"], bc["x0"], bc["y0"], eps_px=0.9, smooth_iters=1, max_pts=24)
        if len(b_c) < 4:
            continue
        cx, cz, rx, rz = contour_bbox_world(b_c)
        best_h["bunkers"].append({
            "x": round(cx, 2),
            "z": round(cz, 2),
            "rx": round(rx, 2),
            "rz": round(rz, 2),
            "depth": 0.48,
            "contour": b_c,
        })
        play_keepout[bc["y0"] : bc["y1"] + 1, bc["x0"] : bc["x1"] + 1] |= bc["mask"]
        attached_bunkers += 1
    print(f"Attached {attached_bunkers} bunkers across 18 holes")

    # Shared surface zones (explicit surface + asset)
    shared_zones: list[dict[str, Any]] = []

    # 1. All water bodies (castle double moat, garden moat, ponds, ditches)
    water_count = 0
    for wi, wc in enumerate(water_comps):
        # Skip tiny far-off ditches outside playable bounds
        w_cx, w_cz = px_to_world(wc["cx"], wc["cy"])
        if not (BOUNDS["minX"] + 20 <= w_cx <= BOUNDS["maxX"] - 20 and BOUNDS["minZ"] + 20 <= w_cz <= BOUNDS["maxZ"] - 20):
            continue
        # Simplify larger moat nicely while keeping sharp square castle moat corners
        is_moat = wc["area"] > 4000
        eps = 1.6 if is_moat else 1.1
        max_pts = 80 if is_moat else 36
        # Avoid tracing thin continuous drainage line running straight off top-bottom border
        if (wc["y1"] - wc["y0"] > 260 or wc["x1"] - wc["x0"] > 380) and wc["area"] < 4500:
            continue
        w_c = trace_component_world(wc["mask"], wc["x0"], wc["y0"], eps_px=eps, smooth_iters=0 if is_moat else 1, max_pts=max_pts)
        if len(w_c) < 4:
            continue
        # Measure realistic water surface elevation directly from DGM1 bank/surface median
        # Note: castle moat sits right at rel ~0.0 m (83.2 m ü. NHN)
        water_id = f"ww-moat-{water_count}" if is_moat else f"ww-pond-{water_count}"
        shared_zones.append({
            "id": water_id,
            "surface": "water",
            "asset": "water_pond",
            "depth": 0.85 if is_moat else 0.55,
            "contour": w_c,
        })
        play_keepout[wc["y0"] : wc["y1"] + 1, wc["x0"] : wc["x1"] + 1] |= wc["mask"]
        water_count += 1
    print(f"Added {water_count} water zones (moats & ponds)")

    # 2. Putting green next to Clubhouse (G4 at 1147, 683) + exact Driving Range & short game area
    shared_zones.append({
        "id": "ww-putting-green",
        "surface": "green",
        "asset": "play_surface",
        "elevation": 0.10,
        "contour": ellipse_contour(1147, 683, 12.5, 12.5, 0.0, 18),
    })
    dr_px = [
        (1142, 278), (1338, 250), (1358, 368), (1345, 425),
        (1282, 502), (1222, 535), (1180, 500), (1142, 422),
    ]
    shared_zones.append({
        "id": "ww-driving-range",
        "surface": "driving_range",
        "asset": "play_surface",
        "contour": [pt_w(px, py) for px, py in dr_px],
    })
    # Build pixel mask for Driving Range so trees/woods never spawn inside it
    dr_img = Image.new("L", (MAP_W, MAP_H), 0)
    ImageDraw.Draw(dr_img).polygon(dr_px, fill=1)
    play_keepout |= np.array(dr_img, dtype=bool)
    # Protect putting green, clubhouse/office & castle/garden island from forest fill
    for px0, py0, px1, py1 in [
        (1122, 650, 1185, 775),   # clubhouse/office/putting green
        (1200, 725, 1560, 1110),  # castle + courtyard + formal garden
    ]:
        play_keepout[py0:py1, px0:px1] = True

    # 3. Exact surrounding Münsterland farmland fields (traced directly from satellite quadrants)
    field_defs: list[tuple[str, str, list[tuple[int, int]]]] = [
        ("ww-field-west-n", "field_grain", [(506, 676), (620, 412), (762, 342), (826, 404), (626, 756)]),
        ("ww-field-west-green", "field_meadow", [(632, 760), (835, 410), (888, 396), (924, 520), (968, 692), (732, 836)]),
        ("ww-field-west-m", "field_hay", [(760, 868), (976, 704), (1026, 770), (828, 940)]),
        ("ww-field-west-s", "field_grain", [(520, 1085), (710, 995), (998, 968), (1035, 1102), (558, 1126)]),
        ("ww-field-sw-mid", "field_hay", [(645, 1326), (1120, 1330), (1135, 1468), (850, 1462)]),
        ("ww-field-east-n", "field_grain", [(2410, 162), (2635, 142), (2825, 488), (2595, 695), (2428, 432), (2500, 348)]),
        ("ww-field-east-m", "field_grain", [(2655, 1030), (2945, 978), (2995, 1175), (2710, 1272)]),
        ("ww-field-east-s", "field_grain", [(2435, 1378), (2725, 1295), (2845, 1595), (2565, 1690)]),
        ("ww-field-se-hay", "field_hay", [(2285, 1545), (2418, 1420), (2542, 1692), (2355, 1745)]),
    ]
    field_mask_img = Image.new("L", (MAP_W, MAP_H), 0)
    field_dr = ImageDraw.Draw(field_mask_img)
    for fid, fasset, pts in field_defs:
        field_dr.polygon(pts, fill=1)
        shared_zones.append({
            "id": fid,
            "surface": "kulisse",
            "asset": fasset,
            "contour": [pt_w(px, py) for px, py in pts],
        })
    field_keepout = binary_dilation(np.array(field_mask_img, dtype=bool), iterations=6)

    # Paths traced precisely from satellite quadrants (defined before woodland keepout so trees stay clear)
    paths_px: list[tuple[str, str, float, list[tuple[float, float]]]] = [
        ("ww-a1-motorway", "asphalt", 16.0, [
            (480, 260), (800, 232), (1100, 206), (1450, 178),
            (1800, 154), (2200, 128), (2650, 102), (3000, 84),
        ]),
        ("ww-road-st-georgs", "asphalt", 4.6, [
            (845, 1152), (1125, 1138), (1165, 1105), (1182, 1020), (1192, 950),
            (1222, 932), (1380, 916), (1580, 895), (1620, 888), (1850, 862),
            (2140, 835), (2382, 818), (2550, 738), (2740, 595), (2875, 498),
        ]),
        ("ww-road-north", "asphalt", 4.2, [
            (1442, 145), (1446, 200), (1460, 300), (1492, 450),
            (1532, 600), (1576, 750), (1618, 888),
        ]),
        ("ww-road-k54", "asphalt", 4.8, [
            (2615, 96), (2710, 290), (2815, 460), (2920, 575),
        ]),
        ("ww-path-clubhouse", "gravel", 3.4, [
            (1192, 950), (1184, 830), (1178, 740), (1185, 675), (1175, 610),
            (1220, 592), (1280, 590), (1375, 582), (1450, 622),
        ]),
        ("ww-path-range", "gravel", 2.4, [
            (1185, 675), (1160, 635), (1145, 585), (1135, 520),
        ]),
        ("ww-path-halfway", "gravel", 2.4, [
            (1905, 548), (1968, 578), (2015, 612), (2068, 596),
            (2165, 650), (2310, 725), (2430, 795),
        ]),
        ("ww-path-back9", "gravel", 2.2, [
            (1432, 1280), (1462, 1345), (1505, 1392), (1558, 1340),
            (1625, 1330), (1685, 1318), (1742, 1295),
        ]),
    ]
    paths: list[dict[str, Any]] = [
        {"id": pid, "surface": surf, "width": w, "points": [pt_w(px, py) for px, py in pts]}
        for pid, surf, w, pts in paths_px
    ]
    path_mask_img = Image.new("L", (MAP_W, MAP_H), 0)
    path_dr = ImageDraw.Draw(path_mask_img)
    for _pid, _surf, w_m, pts in paths_px:
        pw = max(6, int(round(w_m / SCALE * 2.0 + 10)))
        path_dr.line(pts, fill=1, width=pw)
    path_keepout = np.array(path_mask_img, dtype=bool)

    # 4. Extract major dense woodlands directly from satellite dark-green canopy pixels
    sat_f = sat.astype(np.float32)
    lum = 0.299 * sat_f[:, :, 0] + 0.587 * sat_f[:, :, 1] + 0.114 * sat_f[:, :, 2]
    sat_green_dom = (sat_f[:, :, 1] - sat_f[:, :, 0] > 4) & (sat_f[:, :, 1] - sat_f[:, :, 2] > 6)
    dark_canopy = sat_green_dom & (lum < 62.0)
    keep_buf = binary_dilation(play_keepout, iterations=10) | field_keepout | path_keepout
    forest_raw = valid & dark_canopy & ~keep_buf
    forest_raw = binary_closing(forest_raw, iterations=3)
    forest_raw = binary_opening(forest_raw, iterations=3)
    forest_raw = binary_fill_holes(forest_raw)
    lbl_fr, n_fr = label(forest_raw)
    wood_count = 0
    for i in range(1, n_fr + 1):
        ys, xs = np.where(lbl_fr == i)
        if len(xs) < 620:
            continue
        x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
        sub = (lbl_fr[y0 : y1 + 1, x0 : x1 + 1] == i)
        w_c = trace_component_world(sub, x0, y0, eps_px=4.0, smooth_iters=1, max_pts=48)
        if len(w_c) < 4:
            continue
        shared_zones.append({
            "id": f"ww-wood-{wood_count}",
            "surface": "kulisse",
            "asset": "woodland_summer",
            "assetParams": {"density": 1.0, "heightScale": 1.1},
            "contour": w_c,
        })
        wood_count += 1
    print(f"Added {wood_count} extracted woodland zones")

    # Clean internal helper keys from holes
    for h in holes_out:
        h.pop("_dir", None)
        h.pop("_g_px", None)
        h.pop("_ty_px", None)

    # Structures: Iconic Schloss Westerwinkel, Vorburg/Verwaltung, Clubhaus, Büro, Halfway, Shelters, Bridges!
    def st(sid: str, kind: str, px: float, py: float, yaw_deg: float = 0.0, scale: float = 1.0, **extra: Any) -> dict[str, Any]:
        x, z = px_to_world(px, py)
        d: dict[str, Any] = {"id": sid, "kind": kind, "x": x, "z": z, "yaw": round(math.radians(yaw_deg), 4)}
        if scale != 1.0:
            d["scale"] = scale
        d.update(extra)
        return d

    structures: list[dict[str, Any]] = [
        # Main 4-wing Wasserschloss Westerwinkel on inner moat island
        st("ww-schloss", "westerwinkel_castle", 1352, 838, yaw_deg=-4.0, scale=1.0),
        # Vorburg / Verwaltung directly west across inner bridge
        st("ww-vorburg", "westerwinkel_bailey", 1282, 838, yaw_deg=-4.0, scale=1.0),
        # Historic stone bridges spanning cleanly over the moat banks
        st("ww-bridge-west", "stone_bridge", 1218, 845, yaw_deg=86.0, scale=1.0, width=5.6, depth=26.0),
        st("ww-bridge-inner", "stone_bridge", 1316, 838, yaw_deg=86.0, scale=0.85, width=4.8, depth=18.0),
        st("ww-bridge-south", "stone_bridge", 1245, 932, yaw_deg=-4.0, scale=0.95, width=5.4, depth=24.0),
        # Westphalian brick clubhouse & half-timbered office (B & C in V13)
        st("ww-clubhouse", "westerwinkel_clubhouse", 1166, 738, yaw_deg=12.0, scale=1.0),
        st("ww-office", "westerwinkel_office", 1164, 696, yaw_deg=12.0, scale=1.0),
        # Halfway House (between H8 green / H9 tee)
        st("ww-halfway", "westerwinkel_halfway", 2048, 535, yaw_deg=25.0, scale=1.0),
        # Wetterschutzhütten from V13 & hole boards
        st("ww-shelter-h4", "westerwinkel_halfway", 2436, 718, yaw_deg=-15.0, scale=0.72),
        st("ww-shelter-h7", "westerwinkel_halfway", 2566, 818, yaw_deg=85.0, scale=0.72),
        st("ww-shelter-h12", "westerwinkel_halfway", 1632, 1285, yaw_deg=0.0, scale=0.72),
        st("ww-shelter-h16", "westerwinkel_halfway", 1336, 1480, yaw_deg=90.0, scale=0.72),
        # Stone retaining wall along water (as seen in impressionen_course2.jpg)
        {
            "id": "ww-seawall-h18",
            "kind": "seawall",
            "x": px_to_world(1152, 505)[0],
            "z": px_to_world(1152, 505)[1],
            "height": 1.6,
            "points": [pt_w(1134, 494), pt_w(1148, 514), pt_w(1168, 512)],
        },
        # Driving range target flags (placed cleanly on the real east range triangle)
        st("ww-dr-flag-1", "practice_flag", 1190, 316),
        st("ww-dr-flag-2", "practice_flag", 1265, 305),
        st("ww-dr-flag-3", "practice_flag", 1248, 398),
        st("ww-dr-flag-4", "practice_flag", 1295, 435),
    ]

    # Parkland specimen trees & avenues (oaks/beeches placed directly from satellite reference)
    trees: list[dict[str, Any]] = []
    rng = np.random.default_rng(20270102)
    tree_spots_px = [
        # West avenue along castle approach & parking
        *[(1200, y) for y in range(720, 930, 30)],
        # Characteristic north-south avenue along the road past Hole 1/2/9
        *[(1448 + int((y - 230) * 0.24), y) for y in range(240, 860, 42)],
        # Row separating Driving Range from Hole 1 fairway
        (1348, 310), (1358, 345), (1362, 382), (1354, 418), (1336, 452),
        # Tree row along west side of Driving Range (alongside H18)
        (1134, 340), (1136, 378), (1142, 415), (1152, 452), (1162, 488),
        # Avenue along Horn-St.-Georgsstiege east of castle
        *[(x, 895 - int((x - 1650) * 0.11)) for x in range(1660, 2120, 52)],
        # Scattered parkland oaks around castle lawns & between H1/H2/H9
        (1340, 560), (1380, 595), (1440, 575), (1465, 625), (1410, 650),
        (1510, 495), (1545, 535), (1615, 515), (1660, 485), (1710, 515),
        (1785, 500), (1835, 540), (1685, 585), (1745, 625), (1815, 600),
        # Between H17 & H18
        (1062, 540), (1076, 580), (1088, 625), (1096, 680),
        # Parkland oaks east of castle (near H7/H6)
        (2575, 1140), (2610, 1080), (2645, 1040), (2590, 945), (2625, 910),
        # Around H14/H16
        (1345, 1315), (1365, 1350), (1460, 1315), (1475, 1365),
    ]
    def is_on_any_path(wx: float, wz: float, pad: float = 3.2) -> bool:
        for pth in paths:
            pts = pth["points"]
            half_w = pth["width"] * 0.5 + pad
            for i in range(len(pts) - 1):
                ax, az = pts[i]["x"], pts[i]["z"]
                bx, bz = pts[i + 1]["x"], pts[i + 1]["z"]
                vx, vz = bx - ax, bz - az
                l2 = vx * vx + vz * vz
                t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, ((wx - ax) * vx + (wz - az) * vz) / l2))
                if math.hypot(wx - (ax + t * vx), wz - (az + t * vz)) <= half_w:
                    return True
        return False

    for tx_px, ty_px in tree_spots_px:
        if 0 <= int(ty_px) < MAP_H and 0 <= int(tx_px) < MAP_W:
            if play_keepout[int(ty_px), int(tx_px)]:
                continue
        tx, tz = px_to_world(tx_px, ty_px)
        if is_on_any_path(tx, tz, pad=3.2):
            continue
        trees.append({
            "x": tx,
            "z": tz,
            "height": round(float(rng.uniform(11.0, 18.5)), 1),
            "kind": "broadleaf" if rng.random() < 0.88 else "poplar",
        })
    print(f"Placed {len(trees)} specimen parkland trees and {len(structures)} structures")

    # Assemble full CourseDefinition JSON
    course = {
        "id": "westerwinkel",
        "name": "Golfclub Wasserschloss Westerwinkel",
        "location": "Ascheberg-Herbern, NRW, Germany",
        "par": sum(h["par"] for h in holes_out),
        "environment": {
            "backdrop": "parkland-hills",
            "bounds": BOUNDS,
            "baseElevation": 0,
            "undulationAmp": 1.0,
            "paths": paths,
            "referenceOverlays": [
                {
                    "id": "satellite",
                    "label": "Satellit (Apple)",
                    "src": "/westerwinkel/course_satellite.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(FULL_W_M / 2048.0, 6),
                    "scaleZ": round(FULL_H_M / 1088.0, 6),
                    "rotationRad": 0,
                    "imgCenterX": 1024,
                    "imgCenterY": 544,
                },
                {
                    "id": "apple",
                    "label": "Karte (Apple)",
                    "src": "/westerwinkel/course_apple_maps.jpg",
                    "originX": 0,
                    "originZ": 0,
                    "scaleX": round(FULL_W_M / 2048.0, 6),
                    "scaleZ": round(FULL_H_M / 1085.0, 6),
                    "rotationRad": 0,
                    "imgCenterX": 1024,
                    "imgCenterY": 542.5,
                },
            ],
        },
        "elevationNodes": [],
        "sharedZones": shared_zones,
        "structures": structures,
        "trees": trees,
        "holes": holes_out,
    }
    OUT_COURSE.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_COURSE} ({OUT_COURSE.stat().st_size / 1024:.1f} KB, 18 holes, Par {course['par']})")

    if args.inspect:
        ov = Image.fromarray(sat.copy())
        dr = ImageDraw.Draw(ov, "RGBA")

        def w_to_px_pt(p: dict[str, float]) -> tuple[float, float]:
            return (p["x"] / SCALE + IMG_CX, p["z"] / SCALE + IMG_CY)

        for sz in shared_zones:
            pts = [w_to_px_pt(p) for p in sz["contour"]]
            if sz["surface"] == "water":
                dr.polygon(pts, fill=(30, 150, 255, 110), outline=(80, 200, 255, 220))
            elif sz["asset"] == "woodland_summer":
                dr.polygon(pts, fill=(10, 80, 30, 90), outline=(40, 160, 70, 180))
            elif sz["surface"] == "driving_range":
                dr.polygon(pts, fill=(100, 210, 120, 75), outline=(140, 240, 150, 220))
            elif sz["asset"].startswith("field_"):
                dr.polygon(pts, fill=(240, 200, 80, 65), outline=(255, 220, 90, 230))
        for tr in trees:
            tx, ty = w_to_px_pt(tr)
            dr.ellipse([tx - 4, ty - 4, tx + 4, ty + 4], fill=(60, 255, 100, 210), outline=(0, 80, 0, 255))
        for h in holes_out:
            for fc in h["fairwayContours"]:
                dr.polygon([w_to_px_pt(p) for p in fc], fill=(40, 200, 70, 100), outline=(80, 255, 110, 220))
            dr.polygon([w_to_px_pt(p) for p in h["green"]["contour"]], fill=(0, 255, 200, 140), outline=(0, 255, 220, 255))
            for b in h["bunkers"]:
                dr.polygon([w_to_px_pt(p) for p in b["contour"]], fill=(255, 220, 80, 160), outline=(255, 240, 140, 255))
            tx, ty = w_to_px_pt(h["teeMen"])
            rx, ry = w_to_px_pt(h["teeWomen"])
            pin_w = {"x": h["green"]["x"] + h["green"]["pinOffset"]["x"], "z": h["green"]["z"] + h["green"]["pinOffset"]["z"]}
            px, py = w_to_px_pt(pin_w)
            dr.line([(tx, ty), (px, py)], fill=(255, 255, 255, 150), width=2)
            dr.ellipse([tx - 6, ty - 6, tx + 6, ty + 6], fill=(255, 230, 0, 255), outline=(0, 0, 0, 255))
            dr.ellipse([rx - 5, ry - 5, rx + 5, ry + 5], fill=(230, 40, 40, 255), outline=(0, 0, 0, 255))
            dr.text((px + 8, py - 8), str(h["number"]), fill=(255, 255, 0, 255))
        for pth in paths:
            pts = [w_to_px_pt(p) for p in pth["points"]]
            col = (210, 210, 210, 190) if pth["surface"] == "asphalt" else (210, 185, 140, 190)
            dr.line(pts, fill=col, width=4)
        for st_obj in structures:
            sx, sy = w_to_px_pt(st_obj)
            col = (255, 60, 180, 255) if "castle" in st_obj["kind"] or "bailey" in st_obj["kind"] else (255, 120, 40, 255)
            dr.ellipse([sx - 8, sy - 8, sx + 8, sy + 8], fill=col, outline=(255, 255, 255, 255))
            dr.text((sx + 10, sy - 7), st_obj["kind"].replace("westerwinkel_", ""), fill=(255, 255, 255, 255))
        OUT_INSPECT.parent.mkdir(parents=True, exist_ok=True)
        ov.crop((460, 60, 3040, 1780)).save(OUT_INSPECT, quality=92)
        print(f"Saved inspect overlay: {OUT_INSPECT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
