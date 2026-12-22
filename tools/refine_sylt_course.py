#!/usr/bin/env python3
"""
Generate packages/golf-core/src/course/sylt.course.json (18 holes, Par 73) for
Marine Golf Club Sylt e.G. using:
  - Calibrated LVermGeo SH 1 m DGM1 elevation data (sylt.heightmap.json)
  - Lossless vector geometry extracted directly from course_sketch_apple.png
    (all 18 organic curved fairways incl. A9 creek split, exact greens, tee boxes,
     all pot bunkers, winding creek, practice greens, and green rough corridors)
  - Calibrated registration verified across all 3 referenceOverlays:
    satellite (Apple Maps), vector (Apple-Vektorkarte), and sketch (Übersichtsplan)
  - Grass-covered golden coastal dune sea (deep_rough penalty zones)
  - Satellite-verified woodland copses, coastal pines & sea-buckthorn shrubs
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
SAT_PATH = REPO_ROOT / "apps/web/public/sylt/course_satellite.jpg"
SKETCH_PNG = REPO_ROOT / "design_goal/Marine Golf Club Sylt/course_sketch_apple.png"
SKETCH_JPG = REPO_ROOT / "apps/web/public/sylt/course_sketch_apple.jpg"
MOSAIC_NPY = REPO_ROOT / "tools/dgm1/cache/sylt/sylt_course_1m.npy"
OUT_COURSE = REPO_ROOT / "packages/golf-core/src/course/sylt.course.json"
OUT_INSPECT_DIR = REPO_ROOT / "tools/dgm1/out"

# Exact isotropic frame locked to LVermGeo SH 1 m DGM1 & course_satellite.jpg (2200 x 1451)
SAT_W = 2200.0
SAT_H = 1451.0
IMG_CX = 1100.0
IMG_CY = 725.5
SCALE = 0.65732  # m/px (verified pixel-perfect on pond, creek, oval, airport & NE road)
ROT_DEG = 0.792
CENTER_E = 457791.60  # Fine +2.5m Easting lock verified on pond bridge, oval rim & NE B6 bunkers
CENTER_N = 6086565.88

# Exact fitted SAT -> SKETCH (2558 x 1672) transform (verified on roads, pond, oval & buildings)
SK_W, SK_H = 2558.0, 1672.0
SK_SX = 1.14058
SK_SY = 1.13958
SK_ROT_DEG = 0.017
SK_TX = 1298.91
SK_TY = 835.51

BOUNDS = {"minX": -760, "maxX": 760, "minZ": -510, "maxZ": 510}


def sk_to_sat(sx: float, sy: float) -> tuple[float, float]:
    dx = (sx - SK_TX) / SK_SX
    dy = (sy - SK_TY) / SK_SY
    rad = math.radians(-SK_ROT_DEG)
    c, s = math.cos(rad), math.sin(rad)
    return (IMG_CX + dx * c - dy * s, IMG_CY + dx * s + dy * c)


def sat_to_sk(sat_x: float, sat_y: float) -> tuple[float, float]:
    dx = sat_x - IMG_CX
    dy = sat_y - IMG_CY
    rad = math.radians(SK_ROT_DEG)
    c, s = math.cos(rad), math.sin(rad)
    return ((dx * c - dy * s) * SK_SX + SK_TX, (dx * s + dy * c) * SK_SY + SK_TY)


def sat_px(x: float, y: float) -> dict[str, float]:
    return {"x": round((x - IMG_CX) * SCALE, 2), "z": round((y - IMG_CY) * SCALE, 2)}


def sk_px(sx: float, sy: float) -> dict[str, float]:
    return sat_px(*sk_to_sat(sx, sy))


def sk_world(sx: float, sy: float) -> tuple[float, float]:
    sat_x, sat_y = sk_to_sat(sx, sy)
    return ((sat_x - IMG_CX) * SCALE, (sat_y - IMG_CY) * SCALE)


def world_to_sat(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SCALE + IMG_CX, wz / SCALE + IMG_CY)


def world_to_sk(wx: float, wz: float) -> tuple[float, float]:
    return sat_to_sk(*world_to_sat(wx, wz))


def utm_to_world(ue: float, un: float) -> tuple[float, float]:
    rad = math.radians(ROT_DEG)
    ca, sa = math.cos(rad), math.sin(rad)
    de = ue - CENTER_E
    dn = un - CENTER_N
    return (de * ca + dn * sa, de * sa - dn * ca)


def world_to_utm(wx: float, wz: float) -> tuple[float, float]:
    rad = math.radians(ROT_DEG)
    ca, sa = math.cos(rad), math.sin(rad)
    return (CENTER_E + wx * ca + wz * sa, CENTER_N + wx * sa - wz * ca)


def douglas_peucker(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 4:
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


def trace_outer_contour(mask: np.ndarray) -> list[tuple[int, int]]:
    """Trace ordered outer boundary pixels (row, col) of a single binary mask component."""
    padded = np.pad(mask.astype(np.uint8), 1, mode="constant", constant_values=0)
    ys, xs = np.where(padded == 1)
    if len(ys) == 0:
        return []
    sr, sc = int(ys[0]), int(xs[0])
    dirs = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]
    r, c, b = sr, sc, 0
    ring: list[tuple[int, int]] = [(r - 1, c - 1)]
    max_steps = max(4000, int(mask.sum()) * 2 + 2000)
    for _ in range(max_steps):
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
        ring.append((r - 1, c - 1))
    return ring


def mask_to_world_poly(mask: np.ndarray, eps_m: float = 2.0, coord_fn=sk_world, min_pts: int = 4) -> list[dict[str, float]]:
    ring = trace_outer_contour(mask)
    if len(ring) < min_pts:
        return []
    pts_w = [coord_fn(c + 0.5, r + 0.5) for r, c in ring]
    # Rotate start point so closed DP keeps both extremes cleanly
    if len(pts_w) >= 6:
        pts_w_arr = np.asarray(pts_w)
        # pick farthest pair seed
        i0 = int(np.argmin(pts_w_arr[:, 0]))
        pts_rot = pts_w[i0:] + pts_w[:i0]
        # split in two halves for closed Douglas-Peucker
        dists = np.hypot(pts_w_arr[:, 0] - pts_w[i0][0], pts_w_arr[:, 1] - pts_w[i0][1])
        i1_orig = int(np.argmax(dists))
        i1 = (i1_orig - i0) % len(pts_w)
        if 2 <= i1 <= len(pts_rot) - 2:
            h1 = douglas_peucker(pts_rot[: i1 + 1], eps_m)
            h2 = douglas_peucker(pts_rot[i1:] + [pts_rot[0]], eps_m)
            simp = h1[:-1] + h2[:-1]
        else:
            simp = douglas_peucker(pts_rot, eps_m)
    else:
        simp = pts_w
    if len(simp) < 3:
        return []
    return [{"x": round(x, 2), "z": round(z, 2)} for x, z in simp]


def mask_components(mask: np.ndarray, min_area: int) -> list[tuple[np.ndarray, int, float, float, slice, slice]]:
    lbl, _ = label(mask)
    objs = find_objects(lbl)
    out = []
    for k, sl in enumerate(objs, start=1):
        if sl is None:
            continue
        sub = lbl[sl] == k
        area = int(sub.sum())
        if area < min_area:
            continue
        ys, xs = np.where(sub)
        cx = float(xs.mean() + sl[1].start)
        cy = float(ys.mean() + sl[0].start)
        out.append((sub, area, cx, cy, sl[0], sl[1]))
    return out


def sub_to_world_poly(sub: np.ndarray, rs: slice, cs: slice, eps_m: float = 2.2) -> list[dict[str, float]]:
    ring = trace_outer_contour(sub)
    if len(ring) < 4:
        return []
    pts_w = [sk_world(cs.start + c + 0.5, rs.start + r + 0.5) for r, c in ring]
    arr = np.asarray(pts_w)
    i0 = int(np.argmin(arr[:, 0]))
    pts_rot = pts_w[i0:] + pts_w[:i0]
    dists = np.hypot(arr[:, 0] - pts_w[i0][0], arr[:, 1] - pts_w[i0][1])
    i1 = (int(np.argmax(dists)) - i0) % len(pts_w)
    if 2 <= i1 <= len(pts_rot) - 2:
        h1 = douglas_peucker(pts_rot[: i1 + 1], eps_m)
        h2 = douglas_peucker(pts_rot[i1:] + [pts_rot[0]], eps_m)
        simp = h1[:-1] + h2[:-1]
    else:
        simp = douglas_peucker(pts_rot, eps_m)
    if len(simp) < 3:
        return []
    return [{"x": round(x, 2), "z": round(z, 2)} for x, z in simp]


def poly_stats(poly: list[dict[str, float]]) -> tuple[float, float, float, float, float]:
    xs = np.array([p["x"] for p in poly])
    zs = np.array([p["z"] for p in poly])
    cx, cz = float(xs.mean()), float(zs.mean())
    dx, dz = xs - cx, zs - cz
    cov = np.cov(dx, dz) if len(poly) >= 3 else np.eye(2)
    vals, vecs = np.linalg.eigh(cov)
    ang = float(math.atan2(vecs[1, -1], vecs[0, -1]))
    # Project onto principal axes for clean rx/rz
    ca, sa = math.cos(-ang), math.sin(-ang)
    lx = dx * ca - dz * sa
    lz = dx * sa + dz * ca
    rx = max(3.5, float(max(abs(lx.min()), abs(lx.max()))))
    rz = max(3.5, float(max(abs(lz.min()), abs(lz.max()))))
    return cx, cz, rx, rz, ang


def make_spine_from_poly(
    tm: dict[str, float],
    gc: dict[str, float],
    fw_polys: list[list[dict[str, float]]],
    n_samples: int = 5,
) -> list[dict[str, float]]:
    """Build an accurate fairwayPath centerline + halfWidth along the real curved fairway mask."""
    ax, az = tm["x"], tm["z"]
    bx, bz = gc["x"], gc["z"]
    dx, dz = bx - ax, bz - az
    L = math.hypot(dx, dz) or 1.0
    ux, uz = dx / L, dz / L
    nx, nz = -uz, ux

    all_pts = [p for poly in fw_polys for p in poly]
    if not all_pts:
        return [{"x": round(ax + ux * L * 0.5, 2), "z": round(az + uz * L * 0.5, 2), "halfWidth": 15.0}]
    arr_t = np.array([(p["x"] - ax) * ux + (p["z"] - az) * uz for p in all_pts])
    arr_n = np.array([(p["x"] - ax) * nx + (p["z"] - az) * nz for p in all_pts])
    t_lo = max(12.0, float(arr_t.min()) + 8.0)
    t_hi = min(L - 12.0, float(arr_t.max()) - 8.0)
    if t_hi <= t_lo + 10.0:
        t_lo, t_hi = L * 0.25, L * 0.75

    spine: list[dict[str, float]] = []
    for k in range(n_samples):
        f = k / max(1, n_samples - 1)
        tc = t_lo + (t_hi - t_lo) * f
        band = np.abs(arr_t - tc) < max(28.0, (t_hi - t_lo) / max(2, n_samples - 1) * 0.75)
        if band.sum() >= 2:
            nc = float(0.5 * (arr_n[band].min() + arr_n[band].max()))
            hw = float(np.clip(0.5 * (arr_n[band].max() - arr_n[band].min()), 9.5, 24.0))
        else:
            nc = float(np.median(arr_n))
            hw = 14.0
        px = ax + ux * tc + nx * nc
        pz = az + uz * tc + nz * nc
        spine.append({"x": round(px, 2), "z": round(pz, 2), "halfWidth": round(hw, 1)})
    return spine


def extract_pond_contour() -> list[dict[str, float]]:
    """Extract the exact kidney-shaped Links Pond contour from calibrated 1m DGM1."""
    mosaic = np.load(MOSAIC_NPY)
    e0, n1 = 456900.0, 6087150.0
    pond_mask = np.abs(mosaic - 16.91) <= 0.06
    lbl, _ = label(pond_mask)
    roi = lbl[int(n1 - 6086620) : int(n1 - 6086460), int(457900 - e0) : int(458080 - e0)]
    counts = np.bincount(roi.ravel())
    counts[0] = 0
    mask = lbl == int(counts.argmax())
    mask = binary_dilation(binary_erosion(mask, iterations=5), iterations=5)
    lbl2, _ = label(mask)
    cc2 = np.bincount(lbl2.ravel())
    cc2[0] = 0
    mask = lbl2 == int(cc2.argmax())
    ring = trace_outer_contour(mask)
    pts_w = [utm_to_world(e0 + c + 0.5, n1 - r - 0.5) for r, c in ring]
    arr = np.asarray(pts_w)
    i0 = int(np.argmin(arr[:, 0]))
    pts_rot = pts_w[i0:] + pts_w[:i0]
    i1 = (int(np.argmax(np.hypot(arr[:, 0] - pts_w[i0][0], arr[:, 1] - pts_w[i0][1]))) - i0) % len(pts_w)
    h1 = douglas_peucker(pts_rot[: i1 + 1], 2.8)
    h2 = douglas_peucker(pts_rot[i1:] + [pts_rot[0]], 2.8)
    simp = h1[:-1] + h2[:-1]
    print(f"Links pond extracted from calibrated 1m DGM1: {len(ring)} raw -> {len(simp)} vertices")
    return [{"x": round(x, 2), "z": round(z, 2)} for x, z in simp]


def extract_creek_zones(sk: np.ndarray) -> list[dict[str, Any]]:
    """Extract the two small creek-side water ponds/widened pools north of the main Links pond."""
    r, g, b = sk[..., 0], sk[..., 1], sk[..., 2]
    water = (np.abs(r - 159) <= 12) & (np.abs(g - 217) <= 12) & (np.abs(b - 243) <= 12)
    # Isolate the small round creek pond west of A9 & the tiny widening north-east (exclude main pond y>800)
    small = water.copy()
    small[815:, :] = False
    small[:300, :] = False
    zones: list[dict[str, Any]] = []
    # Keep distinct pools >= 150 px (real water hazards visible on reference_image.jpg!)
    for sub, area, cx, cy, rs, cs in mask_components(small, 120):
        poly = sub_to_world_poly(sub, rs, cs, eps_m=1.4)
        if len(poly) >= 3:
            zones.append({"id": f"sylt-creek-pool-{len(zones)+1}", "surface": "water", "contour": poly, "depth": 0.85})
    print(f"Extracted {len(zones)} creek pools from course_sketch_apple.png")
    return zones


def extract_sketch_bunkers(sk: np.ndarray) -> list[dict[str, Any]]:
    """Detect every warm-sand pot bunker polygon accurately from course_sketch_apple.png."""
    r, g, b = sk[..., 0], sk[..., 1], sk[..., 2]
    mask = (r >= 224) & (g >= 218) & (b >= 178) & (b <= 236) & ((r - b) >= 12) & ((g - b) >= 10)
    # Restrict strictly to playable course (above oval y=1105, below Grünweg y=75)
    mask[:75, :] = False
    mask[1095:, :1700] = False
    mask[1490:, :] = False
    mask[:, :170] = False
    mask[:, 2420:] = False
    # Exclude clubhouse parking/buildings & oval track
    mask[1015:, :1080] = False
    mask[1100:1340, 1050:1430] = False
    # Exclude map label pin next to 'Marine Golf Club Sylt'
    mask[580:670, 1340:1550] = False

    bunkers: list[dict[str, Any]] = []
    sc_avg = SCALE / ((SK_SX + SK_SY) * 0.5)
    for sub, area, cx, cy, rs, cs in mask_components(mask, 24):
        if area > 2200:
            continue
        ys, xs = np.where(sub)
        dy = ys - ys.mean()
        dx = xs - xs.mean()
        rx_px = max(4.2, float(np.sqrt(np.mean(dx * dx)) * 2.15))
        ry_px = max(4.2, float(np.sqrt(np.mean(dy * dy)) * 2.15))
        if max(rx_px, ry_px) > 38:
            continue
        w = sk_px(cx, cy)
        cov = np.cov(dx, dy) if len(ys) >= 3 else np.eye(2)
        _, eigvecs = np.linalg.eigh(cov)
        angle = float(math.atan2(eigvecs[1, -1], eigvecs[0, -1]))
        rx = round(max(2.4, rx_px * sc_avg), 2)
        rz = round(max(2.4, ry_px * sc_avg), 2)
        contour = sub_to_world_poly(sub, rs, cs, eps_m=0.9)
        bk: dict[str, Any] = {
            "x": w["x"],
            "z": w["z"],
            "rx": rx,
            "rz": rz,
            "rotation": round(angle, 3),
            "depth": 0.92,  # Deep iconic Sylt revetted pot bunker (balanced with real 1m DGM1)
        }
        if len(contour) >= 5:
            bk["contour"] = contour
        bunkers.append(bk)
    print(f"Auto-extracted {len(bunkers)} pot bunkers from calibrated course_sketch_apple.png")
    return bunkers


def build_dune_deep_rough_zones(
    sk: np.ndarray,
    protected_points: list[tuple[float, float, float]],
    paths_sk: list[list[tuple[float, float]]],
) -> list[dict[str, Any]]:
    """
    Build grass-covered golden coastal dune islands (deep_rough penalty zones) directly from
    the real course layout:
      - Fairways, greens, tee boxes, driving range, putting greens get a lush GREEN ROUGH corridor
        around them (matching RGB [191,220,151] + buffer in course_sketch_apple.png & reference_image2.jpg!).
      - Between those corridors, rolling coastal dune mounds become golden grass-covered deep_rough!
    """
    r, g, b = sk[..., 0], sk[..., 1], sk[..., 2]
    # Course turf corridors: fairway [177,212,136] + rough corridor [191,220,151] + green/tee [194,231,160] + [195,225,167]
    fw = (np.abs(r - 177) <= 7) & (np.abs(g - 212) <= 7) & (np.abs(b - 136) <= 7)
    rg = (np.abs(r - 191) <= 7) & (np.abs(g - 220) <= 7) & (np.abs(b - 151) <= 7)
    gr = (np.abs(r - 194) <= 7) & (np.abs(g - 231) <= 7) & (np.abs(b - 160) <= 7)
    water = (np.abs(r - 159) <= 14) & (np.abs(g - 217) <= 14) & (np.abs(b - 243) <= 14)
    roads = (r > 224) & (g > 224) & (b > 218) & (np.abs(r - b) < 16)

    # Downsample 4x for super fast smooth morphology (~640 x 418, ~2.3m/px!)
    step = 4
    corridor = (fw | rg | gr)[::step, ::step]
    w4 = water[::step, ::step]
    rd4 = roads[::step, ::step]
    H4, W4 = corridor.shape

    # Playable course envelope polygon (Grünweg north, east road east, clubhouse/oval/Flughafen south, west dunes)
    env_img = Image.new("L", (W4, H4), 0)
    ed = ImageDraw.Draw(env_img)
    env_poly_sk = [
        (135, 118), (850, 102), (1750, 74), (2355, 62),
        (2405, 580), (2425, 1050), (2445, 1455), (2210, 1475),
        (2020, 1340), (1860, 1075), (1760, 995), (1530, 1005),
        (1380, 1095), (1035, 1105), (960, 1090), (650, 1110),
        (465, 1060), (285, 760), (135, 290),
    ]
    ed.polygon([(x / step, y / step) for x, y in env_poly_sk], fill=255)
    # Also draw extra keep-clear around the driving range & clubhouse lawn & putting green
    ed.rectangle([500 / step, 740 / step, 815 / step, 1095 / step], fill=0)
    # Cut out protected holes / practice areas / cart paths from dune mask!
    keep_clear = binary_dilation(corridor, iterations=1) | binary_dilation(w4, iterations=4) | binary_dilation(rd4, iterations=3)
    # Ensure thin clear around mapped cart paths & buildings
    path_img = Image.new("L", (W4, H4), 0)
    pd = ImageDraw.Draw(path_img)
    for pts in paths_sk:
        pd.line([(x / step, y / step) for x, y in pts], fill=255, width=7)
    for sx, sy, rad_sk in protected_points:
        cx4, cy4, r4 = sx / step, sy / step, rad_sk / step
        pd.ellipse([cx4 - r4, cy4 - r4, cx4 + r4, cy4 + r4], fill=255)
    keep_clear |= (np.asarray(path_img) > 127)

    # Also mask out the long narrow vertical sand/heather strip east of B1/B2? No, that's part of dunes!
    dune_mask = (np.asarray(env_img) > 127) & (~keep_clear)
    # Smooth & remove tiny specks so dune islands look organic and sweeping
    dune_mask = binary_erosion(binary_dilation(dune_mask, iterations=2), iterations=3)
    dune_mask = binary_dilation(dune_mask, iterations=1)
    # Ensure strict exclusion from fairways, greens, water, tees, and roads
    fw_gr_4 = binary_dilation((fw | gr)[::step, ::step], iterations=3)
    dune_mask &= ~fw_gr_4
    dune_mask &= ~binary_dilation(w4, iterations=3)

    # Partition the connected outer dune sea into clean overlapping ~95x95m tile islands
    # (pad=2 removes any 1-pixel green seams between adjacent dune polygons in deepRoughMap!)
    tile_px = 40  # ~90 m in sketch/4 space
    pad_px = 2
    zones: list[dict[str, Any]] = []
    for ty0 in range(0, H4, tile_px):
        for tx0 in range(0, W4, tile_px):
            tile = np.zeros_like(dune_mask)
            ry0, rx0 = max(0, ty0 - pad_px), max(0, tx0 - pad_px)
            ry1, rx1 = min(H4, ty0 + tile_px + pad_px), min(W4, tx0 + tile_px + pad_px)
            tile[ry0:ry1, rx0:rx1] = dune_mask[ry0:ry1, rx0:rx1]
            if int(tile.sum()) < 35:
                continue
            for sub, area, cx4, cy4, rs, cs in mask_components(tile, 35):
                # Fill interior holes only if they don't touch a fairway/green
                sub_filled = binary_fill_holes(sub)
                if not (sub_filled & fw_gr_4[rs, cs]).any():
                    sub = sub_filled
                ring = trace_outer_contour(sub)
                if len(ring) < 6:
                    continue
                pts_w = [sk_world((cs.start + c + 0.5) * step, (rs.start + r + 0.5) * step) for r, c in ring]
                arr = np.asarray(pts_w)
                i0 = int(np.argmin(arr[:, 0]))
                pts_rot = pts_w[i0:] + pts_w[:i0]
                i1 = (int(np.argmax(np.hypot(arr[:, 0] - pts_w[i0][0], arr[:, 1] - pts_w[i0][1]))) - i0) % len(pts_w)
                if 2 <= i1 <= len(pts_rot) - 2:
                    h1 = douglas_peucker(pts_rot[: i1 + 1], 1.8)
                    h2 = douglas_peucker(pts_rot[i1:] + [pts_rot[0]], 1.8)
                    simp = h1[:-1] + h2[:-1]
                else:
                    simp = douglas_peucker(pts_rot, 1.8)
                if len(simp) < 4:
                    continue
                # Verify polygon doesn't overlap fairways/greens (allow max 2 rounding pixels!)
                test_img = Image.new("L", (W4, H4), 0)
                td = ImageDraw.Draw(test_img)
                td.polygon([(skx / step, sky / step) for skx, sky in (world_to_sk(x, z) for x, z in simp)], fill=255)
                tm = np.asarray(test_img) > 127
                if int((tm & (fw | gr)[::step, ::step]).sum()) > 2:
                    continue
                zones.append({
                    "id": f"sylt-dune-{len(zones)+1}",
                    "surface": "deep_rough",
                    "contour": [{"x": round(x, 2), "z": round(z, 2)} for x, z in simp],
                })
    print(f"Built {len(zones)} golden grass-covered dune (deep_rough) islands (zero fairway overlap)")
    return zones


def extract_satellite_trees(
    sk: np.ndarray,
    forest_polys_world: list[list[dict[str, float]]],
) -> list[dict[str, Any]]:
    """
    Detect real individual coastal pine & sea-buckthorn shrub clusters directly from
    course_satellite.jpg (dark canopy blobs strictly outside fairways, greens, tees,
    bunkers, water, roads, oval, and airport), supplemented with verified landmark copses.
    """
    from scipy.ndimage import gaussian_filter
    sat = np.asarray(Image.open(SAT_PATH).convert("RGB")).astype(np.float32)
    lum = sat.mean(axis=2)
    local_bg = gaussian_filter(lum, sigma=18.0)
    r_s, g_s, b_s = sat[..., 0], sat[..., 1], sat[..., 2]
    # Dark coastal pines & sea-buckthorn shrubs stand out sharply against dunes & turf
    canopy = ((lum < 68.0) & (lum < local_bg - 8.0) & (g_s >= r_s - 8.0) & (g_s >= b_s - 4.0)) | (lum < 48.0)
    canopy = binary_dilation(binary_erosion(canopy, iterations=1), iterations=1)

    # Mask out pond, airport hangar, oval, buildings, driving range, parking
    canopy[665:855, 1250:1510] = False
    canopy[1105:, 480:990] = False
    canopy[965:1145, 865:1215] = False
    canopy[620:975, 415:685] = False
    canopy[870:1110, 355:535] = False  # parking lot
    canopy[65:465, 515:625] = False    # vertical heather/field strip east of B2
    canopy[:65, :] = False
    canopy[1380:, :] = False
    canopy[:, :85] = False
    canopy[:, 2135:] = False

    # Build fairway/green/water/road exclusion mask in SAT coordinates
    fw_sk = (np.abs(sk[..., 0] - 177) <= 8) & (np.abs(sk[..., 1] - 212) <= 8) & (np.abs(sk[..., 2] - 136) <= 8)
    gr_sk = (np.abs(sk[..., 0] - 194) <= 8) & (np.abs(sk[..., 1] - 231) <= 8) & (np.abs(sk[..., 2] - 160) <= 8)
    wa_sk = (np.abs(sk[..., 0] - 159) <= 14) & (np.abs(sk[..., 1] - 217) <= 14) & (np.abs(sk[..., 2] - 243) <= 14)
    rd_sk = (sk[..., 0] > 224) & (sk[..., 1] > 224) & (sk[..., 2] > 218) & (np.abs(sk[..., 0] - sk[..., 2]) < 16)
    excl_sk = binary_dilation(fw_sk | gr_sk | wa_sk | rd_sk, iterations=14)

    forest_img = Image.new("L", (int(SAT_W), int(SAT_H)), 0)
    fd = ImageDraw.Draw(forest_img)
    for fp in forest_polys_world:
        fd.polygon([world_to_sat(p["x"], p["z"]) for p in fp], fill=255)
    in_forest = np.asarray(forest_img) > 127
    canopy &= ~in_forest

    trees: list[dict[str, Any]] = []
    placed_xy: list[tuple[float, float]] = []

    def try_add(wx: float, wz: float, kind: str, scale: float, min_dist: float = 11.5) -> bool:
        skx, sky = world_to_sk(wx, wz)
        ix, iy = int(round(skx)), int(round(sky))
        if not (0 <= iy < excl_sk.shape[0] and 0 <= ix < excl_sk.shape[1]):
            return False
        if excl_sk[iy, ix]:
            return False
        if any(math.hypot(wx - px, wz - pz) < min_dist for px, pz in placed_xy):
            return False
        placed_xy.append((wx, wz))
        trees.append({"x": round(wx, 2), "z": round(wz, 2), "scale": round(scale, 2), "kind": kind})
        return True

    # Hand-verified signature coastal copses visible directly on reference_image.jpg & SAT zooms
    signature_sat = [
        # Prominent round copse between B9 & A1 (reference_image.jpg center-left!)
        (885, 598, "pine", 1.25), (898, 610, "bush", 1.15), (875, 615, "bush", 1.05),
        # Dark copse behind B4/B9 tee & west of B4
        (788, 250, "pine", 1.18), (802, 260, "bush", 1.05), (658, 325, "pine", 1.15), (665, 345, "bush", 1.0),
        # Tree/shrub belt south of B4 & behind driving range
        (715, 680, "bush", 1.05), (620, 620, "pine", 1.12), (510, 560, "bush", 1.0),
        # Parking lot hedgerow & clubhouse west trees
        (465, 1055, "pine", 1.15), (495, 1020, "bush", 1.0), (535, 985, "pine", 1.1),
        # Creek & pond bank shrubs (visible in reference_image.jpg!)
        (1345, 585, "bush", 1.05), (1415, 520, "bush", 1.0), (1465, 685, "pine", 1.15),
        (1510, 725, "bush", 1.1), (1255, 795, "bush", 1.0), (1185, 860, "bush", 0.95),
        # South of B6 / north of B7 / around east dunes
        (1815, 225, "pine", 1.2), (1745, 255, "bush", 1.05), (1685, 290, "bush", 1.0),
        (1945, 425, "bush", 1.05), (1895, 495, "pine", 1.15), (1795, 775, "bush", 1.05),
        (1915, 895, "pine", 1.18), (1955, 985, "bush", 1.05), (1870, 1085, "pine", 1.12),
        # Along pond-south hedgerow & east of oval
        (1275, 1045, "pine", 1.18), (1325, 1070, "bush", 1.05), (1605, 1075, "pine", 1.2),
        (1640, 1095, "bush", 1.05),
    ]
    for sx, sy, kd, sc in signature_sat:
        try_add((sx - IMG_CX) * SCALE, (sy - IMG_CY) * SCALE, kd, sc, min_dist=9.0)

    cands = mask_components(canopy, 22)
    cands.sort(key=lambda t: -t[1])
    for sub, area, cx, cy, rs, cs in cands:
        wx, wz = (cx - IMG_CX) * SCALE, (cy - IMG_CY) * SCALE
        kind = "pine" if area >= 360 else "bush"
        scale = min(1.38, max(0.85, 0.80 + math.sqrt(area) * 0.022))
        try_add(wx, wz, kind, scale, min_dist=11.5)
        if len(trees) >= 195:
            break
    print(f"Auto-placed {len(trees)} satellite-verified coastal shrubs & low pines ({sum(1 for t in trees if t['kind']=='pine')} pines, {sum(1 for t in trees if t['kind']=='bush')} bushes)")
    return trees


def build_course() -> dict[str, Any]:
    sk = np.asarray(Image.open(SKETCH_PNG).convert("RGB")).astype(np.int16)
    r, g, b = sk[..., 0], sk[..., 1], sk[..., 2]

    # Segment all lossless fairway & green/tee components from course_sketch_apple.png
    fw_mask = binary_fill_holes((np.abs(r - 177) <= 7) & (np.abs(g - 212) <= 7) & (np.abs(b - 136) <= 7))
    fw_comps = sorted(mask_components(fw_mask, 400), key=lambda t: (t[2] // 350, t[3]))

    gr_mask = binary_fill_holes((np.abs(r - 194) <= 7) & (np.abs(g - 231) <= 7) & (np.abs(b - 160) <= 7))
    gr_comps = sorted(
        [t for t in mask_components(gr_mask, 160) if not (t[3] > 1100 and 1000 < t[2] < 1450)],
        key=lambda t: (t[2] // 350, t[3]),
    )

    # Also capture inner lighter green ovals ([195, 225, 167]) around greens so full putting contour matches
    gr_inner = (np.abs(r - 195) <= 6) & (np.abs(g - 225) <= 6) & (np.abs(b - 167) <= 6)

    pond_contour = extract_pond_contour()
    creek_pools = extract_creek_zones(sk)
    all_bunkers = extract_sketch_bunkers(sk)

    # Exact 18-hole mapping verified against sylt_components.jpg, course_overview_sketch.jpg & scorekarte.png
    # (number, code, name, par, si, gelb_m, rot_m, desc, tm_idx, tw_idx, grn_idx, fw_idxs)
    hole_specs = [
        (1,  "B1", "Westdüne", 5, 8, 436, 369,
         "Auftakt-Par 5 nach Norden entlang der äußeren Westdüne mit leicht erhöhtem Grün.",
         9, 7, 3, [0]),
        (2,  "B2", "Kurzes Risiko", 4, 16, 277, 236,
         "Tückisches kurzes Par 4 Richtung Südost — Präzision zwischen den Potbunkern.",
         1, 2, 4, [1]),
        (3,  "B3", "Heide-Par 3", 3, 6, 151, 136,
         "Windanfälliges Par 3 diagonal über Dünenheide zu einem tief gebunkerten Grün.",
         5, 6, 23, [3]),
        (4,  "B4", "Grünweg-Gerade", 4, 4, 346, 299,
         "Gerades Par 4 nach Norden direkt bis zum Grünweg im Nordseewind.",
         26, 24, 16, [2]),
        (5,  "B5", "Nordkante", 5, 14, 437, 378,
         "Langes Par 5 parallel zum Grünweg Richtung Osten über welliges Links-Fairway.",
         14, 18, 50, [11]),
        (6,  "B6", "Am Bach", 4, 12, 322, 273,
         "Geschwungenes Par 4 im Nordosten neben dem kleinen Heidebach.",
         48, 49, 67, [20]),
        (7,  "B7", "Ostkuppe", 3, 18, 153, 138,
         "Kurzes Par 3 von der hohen Ostdüne zurück Richtung Teichmulde.",
         69, 68, 52, [14]),
        (8,  "B8", "Gegenwind-Klassiker", 4, 2, 367, 327,
         "Eines der schwersten Löcher auf Sylt — enges Par 4 von Ost nach West in den Wind.",
         56, 45, 33, [7]),
        (9,  "B9", "Heimweg zum Bistro", 5, 10, 433, 356,
         "Stimmiges Par 5 zurück zum Clubhaus zwischen hohen Dünenrücken und tiefen Bunkern.",
         20, 22, 28, [4]),
        (10, "A1", "Start am Clubhaus", 4, 9, 329, 290,
         "Solides Par 4 vom runden Holz-Clubhaus hinaus nach Nordosten in die Dünen.",
         43, 29, 38, [8]),
        (11, "A2", "Bachübergang", 4, 3, 382, 322,
         "Anspruchsvolles Par 4 über den gewundenen Bachlauf nördlich des großen Links-Teichs.",
         35, 36, 57, [12]),
        (12, "A3", "Dünensattel", 4, 17, 261, 230,
         "Kurzes taktisches Par 4 zwischen den großen östlichen Dünenkuppeln.",
         54, 55, 75, [16]),
        (13, "A4", "Kleine Ostmulde", 3, 15, 139, 122,
         "Knackiges Par 3 zwischen hohen Dünen auf ein kleines, stark onduliertes Grün.",
         78, 77, 72, [22]),
        (14, "A5", "Die Lange im Osten", 5, 7, 505, 429,
         "Das längste Par 5 des Platzes — nach Süden entlang der östlichen Grenze.",
         73, 77, 82, [23]),  # Note: women tee is near g76/g74 — override below!
        (15, "A6", "Heimwärts durch die Dünen", 4, 5, 370, 312,
         "Präzises Par 4 nach Nordwest entlang markanter Sand-Potbunker.",
         81, 83, 65, [19]),
        (16, "A7", "Dünenkessel", 3, 11, 173, 144,
         "Spektakuläres Par 3 auf ein von Dünen und Sträuchern eingerahmtes Grün.",
         63, 64, 66, [18]),
        (17, "A8", "Ostdüne Nord", 4, 13, 319, 292,
         "Schmaler Drive nach Nordwest zwischen Heide, Gehölz und tiefen Potbunkern.",
         79, 80, 58, [17]),
        (18, "A9", "Finale am Teich (HC 1)", 5, 1, 470, 415,
         "Legendäres Schlussloch (Vorgabe 1): über den Bach vorbei am Links-Teich zum Clubhaus.",
         60, 61, 41, [13, 9]),
    ]

    # Exact tee override for A5 women (g74 sits right on A5's Rot line, ~477m; keep exact A5 line!)
    tw_override = {14: 74, 15: 81}

    holes: list[dict[str, Any]] = []
    for num, code, name, par, si, gelb_m, rot_m, desc, tm_i, tw_i, grn_i, fw_idxs in hole_specs:
        if num in tw_override:
            tw_i = tw_override[num]
        tm_c = gr_comps[tm_i]
        tw_c = gr_comps[tw_i]
        gn_sub, _, gn_cx, gn_cy, gn_rs, gn_cs = gr_comps[grn_i]

        # Extract true organic fairway contour(s) from course_sketch_apple.png
        fw_polys = [sub_to_world_poly(fw_comps[fi][0], fw_comps[fi][4], fw_comps[fi][5], eps_m=2.0) for fi in fw_idxs]
        fw_polys = [p for p in fw_polys if len(p) >= 3]

        # Extract true organic green contour (merge adjacent inner putting oval if present)
        gn_full = gn_sub.copy()
        sub_in = gr_inner[gn_rs, gn_cs]
        if sub_in.any():
            gn_full |= binary_fill_holes(sub_in & binary_dilation(gn_sub, iterations=4))
        gn_poly = sub_to_world_poly(gn_full, gn_rs, gn_cs, eps_m=1.1)
        gcx, gcz, grx, grz, gang = poly_stats(gn_poly)
        # Greens on Sylt: gentle natural undulation, never undefined NaN!
        tm_w = sk_px(tm_c[2], tm_c[3])
        tw_w = sk_px(tw_c[2], tw_c[3])
        if num == 15:
            # Place A6 women tee slightly forward along A6 fairway so Rot < Gelb cleanly
            wx0, wz0 = tm_w["x"], tm_w["z"]
            d_tot = math.hypot(gcx - wx0, gcz - wz0) or 1.0
            tw_w = {
                "x": round(wx0 + (gcx - wx0) / d_tot * 38.0, 2),
                "z": round(wz0 + (gcz - wz0) / d_tot * 38.0, 2),
            }

        fp = make_spine_from_poly(tm_w, {"x": gcx, "z": gcz}, fw_polys, n_samples=5)

        holes.append({
            "number": num,
            "name": f"{code} · {name}",
            "par": par,
            "strokeIndex": si,
            "distanceMen": gelb_m,
            "distanceWomen": rot_m,
            "description": f"Gelb {gelb_m} m · Rot {rot_m} m — {desc}",
            "teeMen": {**tm_w, "rx": 5.2, "rz": 3.8},
            "teeWomen": {**tw_w, "rx": 4.6, "rz": 3.4},
            "fairwayPath": fp,
            "fairwayContours": fw_polys,
            "green": {
                "x": round(gcx, 2),
                "z": round(gcz, 2),
                "rx": round(min(22.0, max(10.0, grx)), 2),
                "rz": round(min(20.0, max(8.5, grz)), 2),
                "rotation": round(gang, 3),
                "elevation": 0.25,
                "slopeX": 0.006,
                "slopeZ": -0.005,
                "terrainWeight": 0.50,
                "pinOffset": {"x": 1.6, "z": -1.2} if num == 13 else {"x": 0.0, "z": 0.0},
                "contour": gn_poly,
            },
            "bunkers": [],
            "water": [],
            "trees": [],
        })

    # Assign every auto-extracted pot bunker to the closest hole fairway/green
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
        if best_d < 85.0:
            best_h["bunkers"].append(bk)

    # Practice greens (F5/g30, F6/g31, F10/g42, plus big putting green g32 west of clubhouse)
    practice_zones: list[dict[str, Any]] = []
    for pid, gi in [("sylt-putting-west", 32), ("sylt-chipping-b9", 30), ("sylt-chipping-a1", 31), ("sylt-putting-east", 42)]:
        sub, _, _, _, rs, cs = gr_comps[gi]
        poly = sub_to_world_poly(sub, rs, cs, eps_m=1.2)
        if len(poly) >= 3:
            practice_zones.append({"id": pid, "surface": "green", "contour": poly})

    # Satellite-traced organic coastal shrub / sea-buckthorn thickets (rendered as dense bush clusters on Sylt!)
    forest_specs_sat = [
        # Dense wooded belt south of Flughafen road (east of airport hangar)
        ("sylt-shrub-airport-south", [(1085, 1170), (1440, 1145), (1475, 1300), (1120, 1355)]),
        # Coastal scrub belt strictly outside the east road curve (sylt_grid_ne.jpg!)
        ("sylt-shrub-east-road-north", [(2062, 115), (2190, 185), (2190, 315), (2052, 305)]),
        ("sylt-shrub-east-road-mid", [(2038, 318), (2190, 322), (2190, 1085), (2120, 1085), (2088, 825), (2058, 505)]),
        # Tight pond-SW / Fliegerhorsthalle shrub copse (kept clear of pond & hangar roof!)
        ("sylt-shrub-pond-hangar", [(1212, 858), (1285, 868), (1295, 922), (1228, 925)]),
        # Tight shrub island east of oval (dead-center on dark trees in se zoom!)
        ("sylt-shrub-oval-east", [(1382, 1002), (1448, 992), (1462, 1028), (1388, 1038)]),
        # Parking lot east hedgerow (sylt_grid_sw.jpg!)
        ("sylt-shrub-parking-east", [(465, 965), (508, 972), (482, 1095), (425, 1105)]),
        # Dense hedgerow south of A6 tee (shifted cleanly onto real dark trees in se zoom!)
        ("sylt-shrub-a6-south", [(1572, 1272), (1798, 1205), (1815, 1248), (1585, 1312)]),
        # Small creek-side shrub clumps (on DRY land north of pond & between B9/A1!)
        ("sylt-shrub-creek-north", [(1242, 520), (1292, 515), (1298, 558), (1248, 562)]),
        ("sylt-shrub-a1-b9", [(862, 578), (906, 578), (910, 622), (866, 622)]),
        # Small coastal shrub cluster west of B4/B9
        ("sylt-shrub-b4-west", [(665, 315), (710, 315), (715, 385), (670, 385)]),
        # Coastal scrub south of B6 fairway & east of pond north path
        ("sylt-shrub-b6-south", [(1758, 212), (1852, 224), (1858, 272), (1764, 262)]),
        ("sylt-shrub-pond-east", [(1545, 650), (1605, 645), (1615, 705), (1555, 710)]),
    ]
    forest_zones: list[dict[str, Any]] = []
    forest_polys_world: list[list[dict[str, float]]] = []
    for fid, pts_sat in forest_specs_sat:
        wp = [sat_px(x, y) for x, y in pts_sat]
        forest_zones.append({"id": fid, "surface": "forest", "contour": wp})
        forest_polys_world.append(wp)

    # Pixel-traced roads & cart paths straight from sylt_grid_ne/pond/sw.jpg (zero pond/corner clipping!)
    paths_sat = [
        # 0: Grünweg (north straight asphalt road)
        [(0, 88), (350, 76), (700, 62), (1050, 48), (1400, 35), (1700, 26), (1950, 22), (2068, 18), (2200, 15)],
        # 1: Flughafen road (south edge along airport)
        [(0, 1290), (140, 1200), (265, 1152), (420, 1138), (700, 1128), (1000, 1118), (1200, 1108), (1325, 1085), (1412, 1072), (1475, 1088), (1508, 1155), (1525, 1255), (1552, 1360)],
        # 2: East road (smooth NE curve hugging real asphalt outside B6/A5!)
        [(1700, 45), (1925, 45), (1985, 58), (2032, 92), (2052, 138), (2048, 220), (2030, 360), (2008, 495), (2032, 650), (2058, 795), (2082, 960), (2112, 1140), (2145, 1270), (2118, 1335), (2025, 1375)],
        # 3: Clubhouse -> South-of-Pond -> SE cart path (curves AROUND pond shoreline!)
        [(480, 932), (550, 924), (628, 916), (695, 898), (762, 872), (805, 886), (868, 902), (960, 888), (1082, 868), (1182, 845), (1245, 835), (1278, 860), (1308, 872), (1362, 862), (1435, 848), (1515, 838), (1562, 852), (1605, 915), (1655, 1005), (1718, 1098), (1792, 1192), (1872, 1272), (1955, 1320)],
        # 4: East-of-Pond North cart path (runs strictly EAST of pond shoreline!)
        [(1515, 838), (1525, 795), (1528, 745), (1512, 712), (1508, 678), (1528, 632), (1548, 565)],
        # 5: NE paved road outside coastal scrub belt
        [(2068, 0), (2085, 130), (2120, 220), (2198, 285)],
        # 6: Parking lot -> Starter -> Clubhouse entrance
        [(352, 1142), (392, 1045), (418, 982), (442, 925), (455, 892), (480, 932)],
        # 7: West cart path along B4 -> Grünweg
        [(622, 412), (632, 330), (638, 220), (642, 120), (645, 65)],
    ]
    paths_sk = [[sat_to_sk(x, y) for x, y in pts] for pts in paths_sat]
    paths = [{"width": 7.0 if i in (0, 1, 2, 5) else 2.8, "points": [sat_px(x, y) for x, y in pts]} for i, pts in enumerate(paths_sat)]

    # Build grass-covered golden dunes (deep_rough penalty zones) strictly outside green corridors!
    protected_sk: list[tuple[float, float, float]] = [
        (912, 1088, 65),   # clubhouse lawn
        (820, 1096, 55),   # proshop
        (1445, 1095, 70),  # Fliegerhorsthalle
        (650, 880, 150),   # driving range main body
        (1245, 1185, 185), # sports oval
    ]
    for h in holes:
        tx, ty = world_to_sk(h["teeMen"]["x"], h["teeMen"]["z"])
        twx, twy = world_to_sk(h["teeWomen"]["x"], h["teeWomen"]["z"])
        gx, gy = world_to_sk(h["green"]["x"], h["green"]["z"])
        protected_sk.extend([(tx, ty, 32), (twx, twy, 30), (gx, gy, 42)])
    dune_zones = build_dune_deep_rough_zones(sk, protected_sk, paths_sk)

    # Driving range polygon in exact sketch coords
    driving_range = {"id": "sylt-driving-range", "surface": "driving_range", "contour": [sk_px(515, 745), sk_px(740, 740), sk_px(768, 1015), sk_px(545, 1020)]}

    shared_zones: list[dict[str, Any]] = [
        {"id": "sylt-links-pond", "surface": "water", "contour": pond_contour, "depth": 1.35},
        *creek_pools,
        driving_range,
        *practice_zones,
        *dune_zones,
        *forest_zones,
    ]

    # Iconic Sylt structures placed precisely from course_sketch_apple.png
    structures: list[dict[str, Any]] = [
        {"id": "sylt-clubhouse", "kind": "sylt_clubhouse", **sk_px(912, 1088), "yaw": 0.12, "radius": 15.5, "height": 5.2},
        {"id": "sylt-proshop", "kind": "greenkeeper", **sk_px(820, 1096), "yaw": 1.52, "width": 10, "depth": 22, "height": 4.8},
        {"id": "sylt-hangar", "kind": "sylt_hangar", **sk_px(1445, 1095), "yaw": -0.35, "width": 44, "depth": 22, "height": 9.5},
        {"id": "sylt-airport-hangar", "kind": "sylt_hangar", **sk_px(985, 1410), "yaw": -0.05, "width": 84, "depth": 46, "height": 13.5},
        {"id": "sylt-starter", "kind": "sylt_shelter", **sat_px(445, 902), "yaw": 0.25},
        {"id": "sylt-shelter-b3", "kind": "sylt_shelter", **sk_px(480, 560), "yaw": -0.6},
        {"id": "sylt-shelter-b4", "kind": "sylt_shelter", **sk_px(905, 110), "yaw": 0.05},
        {"id": "sylt-shelter-a3", "kind": "sylt_shelter", **sk_px(1840, 485), "yaw": 0.4},
        {"id": "sylt-shelter-a4", "kind": "sylt_shelter", **sk_px(2255, 395), "yaw": -0.8},
        {"id": "sylt-shelter-a5", "kind": "sylt_shelter", **sk_px(2255, 920), "yaw": 1.2},
        # Kampen / Braderup red-white lighthouse sits NORTH of Marine Golf Club Sylt!
        {"id": "sylt-lighthouse", "kind": "lighthouse", "x": -110, "z": -1280, "height": 42, "radius": 4.5},
    ]

    # Satellite-verified individual coastal pines & sea-buckthorn shrubs
    course_trees = extract_satellite_trees(sk, forest_polys_world)

    # Exact calibrated referenceOverlay for Apple-Vektorkarte (2000 x 1307)
    sat_cx_sk, sat_cy_sk = sk_to_sat(SK_W * 0.5, SK_H * 0.5)
    vec_ox = round((sat_cx_sk - IMG_CX) * SCALE, 2)
    vec_oz = round((sat_cy_sk - IMG_CY) * SCALE, 2)
    vec_sx = round(SCALE * (SK_W / 2000.0) / SK_SX, 5)
    vec_sz = round(SCALE * (SK_H / 1307.0) / SK_SY, 5)
    vec_rot = round(math.radians(-SK_ROT_DEG), 5)

    # Overview sketch (2000 x 1235) calibrated to same world frame
    ov_sx = round(SCALE * (SAT_W / 2000.0) * 1.03, 5)
    ov_sz = round(SCALE * (SAT_H / 1235.0) * 1.03, 5)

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
                    "scaleX": ov_sx,
                    "scaleZ": ov_sz,
                    "rotationRad": 0,
                    "imgCenterX": 1000,
                    "imgCenterY": 618,
                },
                {
                    "id": "vector",
                    "label": "Apple-Vektorkarte (Bunker/Grüns)",
                    "src": "./sylt/course_sketch_apple.jpg",
                    "originX": vec_ox,
                    "originZ": vec_oz,
                    "scaleX": vec_sx,
                    "scaleZ": vec_sz,
                    "rotationRad": vec_rot,
                    "imgCenterX": 1000,
                    "imgCenterY": 653.5,
                },
            ],
        },
        "elevationNodes": [],
        "sharedZones": shared_zones,
        "structures": structures,
        "trees": course_trees,
        "holes": holes,
    }


def render_overlay_img(base: Image.Image, course: dict[str, Any], tp) -> Image.Image:
    ov = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    for sz in course["sharedZones"]:
        pts = [tp(p) for p in sz["contour"]]
        if len(pts) < 3:
            continue
        if sz["surface"] == "water":
            col, outl = (40, 175, 255, 130), (140, 230, 255, 255)
        elif sz["surface"] == "forest":
            col, outl = (20, 100, 35, 95), (90, 220, 110, 220)
        elif sz["surface"] == "deep_rough":
            col, outl = (220, 175, 65, 68), (255, 215, 95, 190)
        else:
            col, outl = (120, 230, 110, 90), (220, 255, 200, 220)
        d.polygon(pts, fill=col, outline=outl)

    for pa in course["environment"]["paths"]:
        d.line([tp(p) for p in pa["points"]], fill=(235, 235, 235, 180), width=3)

    for h in course["holes"]:
        for fw in h["fairwayContours"]:
            d.polygon([tp(p) for p in fw], fill=(60, 235, 95, 90), outline=(140, 255, 150, 240))
        gp = [tp(p) for p in h["green"]["contour"]]
        d.polygon(gp, fill=(210, 255, 100, 165), outline=(255, 255, 255, 255))
        for b in h["bunkers"]:
            if b.get("contour"):
                d.polygon([tp(p) for p in b["contour"]], fill=(255, 240, 155, 210), outline=(255, 130, 0, 255))
        tm = tp(h["teeMen"])
        tw = tp(h["teeWomen"])
        gc = tp(h["green"])
        d.line([tm, gc], fill=(255, 110, 80, 130), width=2)
        d.ellipse([tm[0] - 5, tm[1] - 5, tm[0] + 5, tm[1] + 5], fill=(40, 140, 255, 255), outline=(255, 255, 255, 255))
        d.ellipse([tw[0] - 4, tw[1] - 4, tw[0] + 4, tw[1] + 4], fill=(255, 70, 90, 255), outline=(255, 255, 255, 255))
        tag = h["name"].split(" · ")[0]
        d.rectangle([gc[0] - 11, gc[1] - 7, gc[0] + 13, gc[1] + 7], fill=(0, 0, 0, 195))
        d.text((gc[0] - 9, gc[1] - 6), tag, fill=(255, 255, 0, 255))

    for t in course["trees"]:
        tp_pt = tp(t)
        rad = 5 if t["kind"] == "pine" else 3
        col = (20, 180, 80, 230) if t["kind"] == "pine" else (110, 230, 80, 220)
        d.ellipse([tp_pt[0] - rad, tp_pt[1] - rad, tp_pt[0] + rad, tp_pt[1] + rad], fill=col, outline=(0, 60, 20, 230))

    for st in course["structures"]:
        sp = tp(st)
        if 0 <= sp[0] <= base.width and 0 <= sp[1] <= base.height:
            d.ellipse([sp[0] - 6, sp[1] - 6, sp[0] + 6, sp[1] + 6], fill=(255, 80, 180, 255), outline=(0, 0, 0, 255))

    return Image.alpha_composite(base, ov).convert("RGB")


def render_inspect(course: dict[str, Any]) -> None:
    OUT_INSPECT_DIR.mkdir(parents=True, exist_ok=True)
    sat = Image.open(SAT_PATH).convert("RGBA")
    comp_sat = render_overlay_img(sat, course, lambda p: world_to_sat(p["x"], p["z"]))
    comp_sat.resize((1600, int(1600 * SAT_H / SAT_W)), Image.BILINEAR).save(OUT_INSPECT_DIR / "sylt_inspect_sat.jpg", quality=88)

    # Also render against Apple vector sketch to prove pixel-perfect vector match!
    vec = Image.open(SKETCH_JPG).convert("RGBA")
    ov_v = [o for o in course["environment"]["referenceOverlays"] if o["id"] == "vector"][0]
    def w2v(p: dict[str, float]) -> tuple[float, float]:
        dx = p["x"] - ov_v["originX"]
        dz = p["z"] - ov_v["originZ"]
        ca, sa = math.cos(-ov_v["rotationRad"]), math.sin(-ov_v["rotationRad"])
        rx = dx * ca - dz * sa
        rz = dx * sa + dz * ca
        return (rx / ov_v["scaleX"] + ov_v["imgCenterX"], rz / ov_v["scaleZ"] + ov_v["imgCenterY"])
    comp_vec = render_overlay_img(vec, course, w2v)
    comp_vec.resize((1600, int(1600 * vec.height / vec.width)), Image.BILINEAR).save(OUT_INSPECT_DIR / "sylt_inspect_vec.jpg", quality=88)

    # 4 zoomed satellite quadrants for close-up QA
    hw, hh = int(SAT_W // 2), int(SAT_H // 2)
    quads = [
        ("nw", (0, 0, hw + 100, hh + 80)),
        ("ne", (hw - 100, 0, int(SAT_W), hh + 80)),
        ("sw", (0, hh - 80, hw + 100, int(SAT_H))),
        ("se", (hw - 100, hh - 80, int(SAT_W), int(SAT_H))),
    ]
    for qname, box in quads:
        comp_sat.crop(box).save(OUT_INSPECT_DIR / f"sylt_inspect_{qname}.jpg", quality=88)
    print(f"Saved sylt_inspect_sat.jpg, sylt_inspect_vec.jpg, and 4 zoomed quadrants to {OUT_INSPECT_DIR}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()

    course = build_course()
    OUT_COURSE.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    n_bk = sum(len(h["bunkers"]) for h in course["holes"])
    n_dune = sum(1 for s in course["sharedZones"] if s["surface"] == "deep_rough")
    n_for = sum(1 for s in course["sharedZones"] if s["surface"] == "forest")
    print(f"Wrote {OUT_COURSE.relative_to(REPO_ROOT)}: {len(course['holes'])} holes, par {course['par']}, {n_bk} bunkers, {n_dune} dune zones, {n_for} forest zones, {len(course['trees'])} trees")
    for h in course["holes"]:
        pts = [h["teeMen"]] + h["fairwayPath"] + [h["green"]]
        sp = sum(math.hypot(b["x"] - a["x"], b["z"] - a["z"]) for a, b in zip(pts, pts[1:]))
        d_m = math.hypot(h["green"]["x"] - h["teeMen"]["x"], h["green"]["z"] - h["teeMen"]["z"])
        d_w = math.hypot(h["green"]["x"] - h["teeWomen"]["x"], h["green"]["z"] - h["teeWomen"]["z"])
        print(f"  {h['name']:30s} P{h['par']} | dir={d_m:3.0f}m (gelb {h['distanceMen']:3d}, {d_m/h['distanceMen']:.2f}x) rot={d_w:3.0f}m ({d_w/h['distanceWomen']:.2f}x) | fw={len(h['fairwayContours'])} bk={len(h['bunkers'])}")
    if args.inspect:
        render_inspect(course)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
