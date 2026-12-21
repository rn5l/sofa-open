#!/usr/bin/env python3
"""Refines Castrop-Rauxel 27-hole course geometry, assets, and woodland from course_satellite.png.

Preserves all scorecard invariants (Par, Stroke Index, distanceMen, distanceWomen < 0.01 m)
and referenceOverlays, while snapping fairways, greens, bunkers, ponds, structures,
practice areas, and forest canopy tightly onto the real satellite imagery.

Usage:
    python3 tools/refine_castrop_course.py
"""

from __future__ import annotations

import json
import math
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
from scipy.ndimage import binary_dilation, binary_erosion, gaussian_filter, uniform_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_dgm1 as dgm  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parent.parent
COURSE_PATH = REPO_ROOT / "packages/golf-core/src/course/castrop.course.json"
SAT_PATH = REPO_ROOT / "design_goal/Golfclub Castro-Rauxel/course_satellite.png"
OUT_DIR = REPO_ROOT / "tools/dgm1/out"

# From castrop.course.json referenceOverlays[0] (exact satellite -> course transform)
SC = 0.7971014492753623
CX = 1173.0
CY = 864.0


def px_to_world(px: float, py: float) -> tuple[float, float]:
    return (round((px - CX) * SC, 2), round((py - CY) * SC, 2))


def world_to_px(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SC + CX, wz / SC + CY)


def poly_world(pts_px: list[tuple[float, float]]) -> list[dict[str, float]]:
    return [{"x": x, "z": z} for x, z in (px_to_world(px, py) for px, py in pts_px)]


def catmull_rom_closed(pts: list[tuple[float, float]], subdiv: int = 2) -> list[tuple[float, float]]:
    n = len(pts)
    if n < 3 or subdiv <= 1:
        return pts
    out: list[tuple[float, float]] = []
    for i in range(n):
        p0 = pts[(i - 1) % n]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n]
        for s in range(subdiv):
            t = s / subdiv
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                2 * p1[0]
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                2 * p1[1]
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    return out


def build_fairway_contour(
    path_w: list[dict[str, float]],
) -> list[dict[str, float]]:
    """Build a smooth closed organic fairway contour polygon around a curved fairwayPath."""
    # Sample dense centerline using simple quadratic corner rounding
    pts = [(p["x"], p["z"], p["halfWidth"]) for p in path_w]
    if len(pts) < 2:
        return []
    samples: list[tuple[float, float, float]] = []
    # Start slightly past tee box so tee sits cleanly in its own box, end just short of green
    total_segs = len(pts) - 1
    for i in range(total_segs):
        ax, az, aw = pts[i]
        bx, bz, bw = pts[i + 1]
        seg_len = math.hypot(bx - ax, bz - az)
        steps = max(2, int(round(seg_len / 28.0)))
        for s in range(steps):
            if i > 0 and s == 0:
                continue
            t = s / steps
            samples.append((ax + (bx - ax) * t, az + (bz - az) * t, aw + (bw - aw) * t))
    samples.append(pts[-1])

    # Keep fairway from swallowing the tee (trim first ~14% of first leg) and leave subtle apron before green
    if len(samples) >= 4:
        first_x, first_z, first_w = samples[0]
        sec_x, sec_z, _ = samples[1]
        dx0, dz0 = sec_x - first_x, sec_z - first_z
        l0 = math.hypot(dx0, dz0)
        if l0 > 18.0:
            shift = min(22.0, l0 * 0.45)
            samples[0] = (first_x + dx0 / l0 * shift, first_z + dz0 / l0 * shift, max(8.5, first_w))

    # Compute left/right offset rings with subtle organic width taper
    left: list[tuple[float, float]] = []
    right: list[tuple[float, float]] = []
    n = len(samples)
    for i in range(n):
        prev_p = samples[max(0, i - 1)]
        next_p = samples[min(n - 1, i + 1)]
        tx = next_p[0] - prev_p[0]
        tz = next_p[1] - prev_p[1]
        tl = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / tl, tx / tl
        u = i / max(1, n - 1)
        # Taper slightly at tee end and approach end
        taper = 1.0
        if u < 0.1:
            taper = 0.72 + 2.8 * u
        elif u > 0.9:
            taper = 0.78 + 2.2 * (1.0 - u)
        hw = samples[i][2] * taper
        left.append((samples[i][0] + nx * hw, samples[i][1] + nz * hw))
        right.append((samples[i][0] - nx * hw, samples[i][1] - nz * hw))

    # Rounded end caps
    ax, az, aw = samples[0]
    tx0, tz0 = samples[1][0] - ax, samples[1][1] - az
    l0 = math.hypot(tx0, tz0) or 1.0
    start_cap = (ax - tx0 / l0 * aw * 0.45, az - tz0 / l0 * aw * 0.45)

    ex, ez, ew = samples[-1]
    tx1, tz1 = ex - samples[-2][0], ez - samples[-2][1]
    l1 = math.hypot(tx1, tz1) or 1.0
    end_cap = (ex + tx1 / l1 * ew * 0.35, ez + tz1 / l1 * ew * 0.35)

    ring = [start_cap] + left + [end_cap] + list(reversed(right))
    # Subsample slightly to keep JSON compact (course.ts runs Catmull-Rom 4x at runtime)
    if len(ring) > 20:
        keep_idx = sorted(set(int(round(i * (len(ring) - 1) / 17)) for i in range(18)))
        ring = [ring[k] for k in keep_idx]
    return [{"x": round(x, 2), "z": round(z, 2)} for x, z in ring]


def build_green_contour(
    gx: float, gz: float, rx: float, rz: float, rot: float, seed: int
) -> list[dict[str, float]]:
    cos_r = math.cos(rot)
    sin_r = math.sin(rot)
    pts: list[dict[str, float]] = []
    n = 10
    p1 = seed * 1.7 + 0.4
    p2 = seed * 2.3 + 1.1
    for i in range(n):
        a = (i / n) * 2.0 * math.pi
        wobble = 1.0 + 0.08 * math.sin(2 * a + p1) + 0.06 * math.cos(3 * a + p2)
        lx = math.cos(a) * rx * wobble
        lz = math.sin(a) * rz * wobble
        pts.append(
            {
                "x": round(gx + lx * cos_r - lz * sin_r, 2),
                "z": round(gz + lx * sin_r + lz * cos_r, 2),
            }
        )
    return pts


def path_length(pts: list[tuple[float, float]]) -> float:
    return sum(math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) for i in range(1, len(pts)))


def fit_tee_to_distance(
    route_w: list[tuple[float, float]], target_m: float
) -> tuple[float, float]:
    """Place tee on the ray from route_w[1] through route_w[0] so total length == target_m exactly."""
    tail = path_length(route_w[1:])
    need_first = target_m - tail
    if need_first < 12.0:
        raise ValueError(f"Route tail ({tail:.1f} m) exceeds target ({target_m:.1f} m)!")
    x0, z0 = route_w[0]
    x1, z1 = route_w[1]
    dx, dz = x0 - x1, z0 - z1
    seg0 = math.hypot(dx, dz) or 1.0
    ratio = need_first / seg0
    return (round(x1 + dx * ratio, 4), round(z1 + dz * ratio, 4))


def read_sat_rgb(sat_path: Path) -> np.ndarray:
    tmp_bmp = OUT_DIR / "_sat_refine_tmp.bmp"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["sips", "-s", "format", "bmp", str(sat_path), "--out", str(tmp_bmp)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    raw = tmp_bmp.read_bytes()
    tmp_bmp.unlink(missing_ok=True)
    off = struct.unpack("<I", raw[10:14])[0]
    w, h = struct.unpack("<ii", raw[18:26])
    bpp = struct.unpack("<H", raw[28:30])[0]
    top_down = h < 0
    h = abs(h)
    ch = bpp // 8
    stride = ((w * ch + 3) // 4) * 4
    arr = np.frombuffer(raw[off : off + stride * h], dtype=np.uint8).reshape((h, stride))
    arr = arr[:, : w * ch].reshape((h, w, ch))
    if not top_down:
        arr = arr[::-1]
    return arr[:, :, :3][:, :, ::-1].copy()


# ---------------------------------------------------------------------------
# All 27 holes carefully digitized from quad_a.png / quad_b.png / quad_c.png
# (pixel coordinates on 2346x1728 course_satellite.png)
# Format per hole:
#   route: list of (px, py, halfWidth_m) from men's tee along mowed fairway to green center
#   green: (rx_m, rz_m, rot_rad)
#   bunkers: list of (px, py, rx_m, rz_m, rot_rad)
#   water: list of (px, py, rx_m, rz_m, rot_rad)
# ---------------------------------------------------------------------------
HOLE_SPECS: dict[int, dict[str, Any]] = {
    # --- Schleife A · Barbachtal (1..9) ---
    1: {  # A1 Par 3 167/140m (SW -> NE)
        "route": [(955, 488, 6), (1026, 395, 11), (1092, 285, 11)],
        "green": (11.5, 15.0, 0.45),
        "bunkers": [(1082, 280, 4.5, 8.0, 0.4), (1106, 268, 4.0, 6.5, 0.3)],
        "water": [],
    },
    2: {  # A2 Par 4 360/315m (NW -> SE bending south along fairway to green)
        "route": [(1160, 212, 6), (1265, 275, 16), (1362, 370, 15), (1355, 515, 12)],
        "green": (12.0, 14.0, 0.1),
        "bunkers": [(1342, 515, 4.8, 8.5, 0.15), (1245, 315, 5.5, 4.0, 0.5)],
        "water": [],
    },
    3: {  # A3 Par 5 513/474m (W -> E curving around woodland edge to green)
        "route": [(1412, 608, 6), (1545, 648, 17), (1715, 668, 17), (1880, 640, 16), (1998, 706, 12)],
        "green": (14.5, 11.5, -0.35),
        "bunkers": [(1878, 668, 5.0, 9.0, 0.2), (1910, 666, 4.5, 7.5, 0.2), (2005, 692, 5.5, 10.0, -0.4)],
        "water": [],
    },
    4: {  # A4 Par 4 348/307m (SE -> NW along eastern forest ravine)
        "route": [(2162, 872, 6), (2112, 680, 15), (2034, 480, 11)],
        "green": (11.0, 14.5, -0.3),
        "bunkers": [(2048, 496, 4.5, 7.0, -0.3)],
        "water": [],
    },
    5: {  # A5 Par 4 317/278m (E -> W along middle-north meadow)
        "route": [(1840, 420, 6), (1680, 412, 16), (1471, 422, 11)],
        "green": (14.0, 11.0, 0.1),
        "bunkers": [(1474, 442, 7.0, 4.2, 0.15)],
        "water": [],
    },
    6: {  # A6 Par 4 350/269m (W -> E parallel north of A5)
        "route": [(1385, 315, 6), (1560, 355, 16), (1725, 385, 15), (1808, 434, 12)],
        "green": (13.0, 12.0, 0.2),
        "bunkers": [(1518, 286, 8.0, 4.5, 0.35), (1792, 412, 7.0, 4.2, 0.4), (1822, 445, 5.5, 4.0, -0.4)],
        "water": [],
    },
    7: {  # A7 Par 5 506/443m (E -> WNW along long northern fairway with bunker chain)
        "route": [(1760, 340, 6), (1560, 275, 17), (1355, 200, 17), (1145, 130, 11)],
        "green": (12.5, 13.5, 0.35),
        "bunkers": [
            (1532, 232, 10.0, 4.8, 0.35),
            (1476, 222, 9.0, 4.5, 0.35),
            (1388, 202, 10.0, 4.6, 0.35),
            (1265, 178, 8.0, 4.5, 0.4),
            (1132, 115, 6.0, 4.0, 0.4),
        ],
        "water": [],
    },
    8: {  # A8 Par 3 141/113m (E -> W on northernmost plateau)
        "route": [(1302, 92, 6), (1220, 74, 10), (1137, 53, 11)],
        "green": (12.5, 11.5, 0.2),
        "bunkers": [(1175, 45, 7.0, 4.0, 0.2), (1112, 58, 5.0, 3.8, 0.3)],
        "water": [],
    },
    9: {  # A9 Par 4 318/278m (N -> S along western edge back to clubhouse)
        "route": [(1048, 128, 6), (1000, 290, 15), (962, 420, 14), (928, 505, 11)],
        "green": (12.0, 12.5, 0.2),
        "bunkers": [(945, 495, 5.5, 4.0, 0.3)],
        "water": [],
    },
    # --- Schleife B · Frohlinde (10..18) ---
    10: {  # B1 Par 4 389/344m (NW -> SE hugging east side of Dortmunder Str.)
        "route": [(925, 560, 6), (1055, 680, 16), (1182, 795, 16), (1276, 892, 12)],
        "green": (12.5, 13.0, 0.5),
        "bunkers": [
            (1038, 725, 8.0, 4.5, 0.7),
            (1075, 758, 8.5, 4.2, 0.7),
            (1142, 772, 7.5, 4.5, 0.6),
            (1265, 875, 5.5, 4.2, 0.6),
        ],
        "water": [],
    },
    11: {  # B2 Par 3 173/154m (W -> E to green framed by white bunkers)
        "route": [(1475, 976, 6), (1585, 965, 10), (1689, 960, 11)],
        "green": (13.0, 12.0, 0.0),
        "bunkers": [(1694, 940, 8.0, 4.2, 0.2), (1696, 982, 8.0, 4.2, -0.15)],
        "water": [],
    },
    12: {  # B3 Par 5 449/400m (WSW -> ENE along southern fairway north of pond)
        "route": [(1515, 922, 6), (1680, 868, 17), (1850, 845, 17), (1990, 872, 15), (2068, 912, 12)],
        "green": (13.0, 12.0, 0.15),
        "bunkers": [(1850, 882, 7.5, 4.2, 0.2), (1890, 868, 7.0, 4.2, 0.1), (2058, 895, 6.0, 4.2, 0.3)],
        "water": [(1795, 948, 22.0, 11.5, -0.25)],
    },
    13: {  # B4 Par 3 123/115m (SE -> NW across Barbach valley)
        "route": [(2295, 1015, 6), (2248, 962, 10), (2202, 910, 11)],
        "green": (12.0, 13.5, 0.45),
        "bunkers": [(2214, 925, 6.0, 4.0, 0.6), (2238, 918, 6.5, 4.0, 0.5)],
        "water": [],
    },
    14: {  # B5 Par 3 127/113m (E -> W)
        "route": [(2092, 818, 6), (2018, 795, 10), (1946, 776, 11)],
        "green": (13.0, 11.5, 0.2),
        "bunkers": [(1968, 766, 6.0, 4.0, 0.2)],
        "water": [],
    },
    15: {  # B6 Par 5 456/401m (E -> W curved fairway past Gutshof back to clubhouse valley)
        "route": [(1905, 760, 6), (1740, 745, 16), (1560, 708, 16), (1380, 622, 12)],
        "green": (12.5, 13.0, 0.3),
        "bunkers": [(1545, 690, 8.0, 4.2, 0.2), (1412, 624, 6.0, 4.5, 0.2)],
        "water": [],
    },
    16: {  # B7 Par 3 169/149m (SW -> NE to bunker-guarded green)
        "route": [(1175, 558, 6), (1205, 455, 10), (1228, 359, 11)],
        "green": (12.0, 13.5, 0.1),
        "bunkers": [(1215, 352, 4.8, 7.5, 0.2), (1245, 360, 5.0, 7.0, 0.1)],
        "water": [],
    },
    17: {  # B8 Par 4 378/334m (NNW -> SSE along central fairway beside B1)
        "route": [(1120, 380, 6), (1182, 530, 16), (1252, 675, 16), (1314, 785, 12)],
        "green": (12.0, 13.0, 0.3),
        "bunkers": [(1268, 680, 5.0, 8.0, 0.35), (1296, 770, 5.0, 8.0, 0.3)],
        "water": [],
    },
    18: {  # B9 Par 4 286/243m (SE -> NW parallel back toward clubhouse)
        "route": [(1228, 825, 6), (1120, 700, 15), (998, 565, 12)],
        "green": (13.0, 11.5, -0.35),
        "bunkers": [(1110, 735, 8.0, 4.2, 0.6), (1035, 588, 6.5, 4.2, 0.5), (1012, 550, 6.0, 4.2, 0.4)],
        "water": [],
    },
    # --- Schleife C · Wollental (19..27) ---
    19: {  # C1 Par 4 348/289m (NE -> SW along Neuer Hellweg)
        "route": [(496, 822, 6), (345, 955, 15), (185, 1085, 12)],
        "green": (14.0, 12.0, -0.55),
        "bunkers": [(308, 978, 8.5, 4.5, -0.6), (225, 1072, 6.5, 4.0, -0.5)],
        "water": [],
    },
    20: {  # C2 Par 4 322/261m (W -> E gentle curve keeping tee on mowed fairway)
        "route": [(142, 1185, 6), (280, 1228, 16), (425, 1212, 15), (522, 1198, 12)],
        "green": (13.5, 12.0, 0.0),
        "bunkers": [(465, 1235, 7.5, 4.2, 0.1), (520, 1212, 6.5, 4.2, 0.0)],
        "water": [],
    },
    21: {  # C3 Par 4 364/318m (NE -> SW -> S curving around tree island)
        "route": [(580, 1265, 6), (425, 1345, 16), (370, 1445, 15), (372, 1538, 12)],
        "green": (13.0, 12.5, 0.05),
        "bunkers": [(385, 1392, 5.0, 7.5, 0.1), (366, 1528, 6.0, 4.2, 0.1)],
        "water": [],
    },
    22: {  # C4 Par 3 150/128m (NW -> SE in southern corner)
        "route": [(244, 1500, 6), (305, 1570, 10), (364, 1640, 11)],
        "green": (12.0, 12.5, 0.4),
        "bunkers": [(350, 1630, 5.5, 4.0, 0.5)],
        "water": [],
    },
    23: {  # C5 Par 5 468/384m (W -> E along southernmost boundary)
        "route": [(420, 1642, 6), (620, 1618, 16), (820, 1606, 16), (1008, 1602, 12)],
        "green": (13.5, 11.5, 0.0),
        "bunkers": [(710, 1634, 8.5, 4.2, 0.0), (985, 1610, 6.0, 4.2, 0.1)],
        "water": [],
    },
    24: {  # C6 Par 4 398/327m (SE -> NW bending north past Wollental pond)
        "route": [(1082, 1545, 6), (955, 1445, 16), (892, 1300, 16), (870, 1165, 12)],
        "green": (12.5, 13.0, -0.15),
        "bunkers": [(862, 1185, 5.5, 4.2, 0.0)],
        "water": [(892, 1248, 12.0, 21.0, -0.45)],
    },
    25: {  # C7 Par 5 486/438m (SW -> NE curving north past pond)
        "route": [(585, 1540, 6), (725, 1468, 16), (802, 1350, 15), (848, 1185, 14), (869, 1088, 11)],
        "green": (12.0, 12.5, -0.2),
        "bunkers": [(715, 1412, 8.0, 4.5, 0.4), (775, 1412, 7.5, 4.5, 0.35), (855, 1105, 5.0, 4.0, 0.2)],
        "water": [(880, 1152, 10.5, 18.0, -0.35)],
    },
    26: {  # C8 Par 4 376/312m (SW -> NE straight up middle Wollental corridor)
        "route": [(465, 1532, 6), (605, 1418, 16), (710, 1295, 15), (748, 1192, 12)],
        "green": (12.5, 13.0, -0.25),
        "bunkers": [(698, 1365, 7.5, 4.5, 0.3), (758, 1200, 5.0, 7.5, 0.1)],
        "water": [],
    },
    27: {  # C9 Par 4 336/297m (S -> N beside driving range and pond back to clubhouse)
        "route": [(685, 1175, 6), (726, 995, 15), (770, 865, 14), (790, 788, 11)],
        "green": (12.5, 13.0, -0.1),
        "bunkers": [(782, 770, 6.0, 4.0, 0.1), (802, 795, 5.0, 7.0, 0.1)],
        "water": [(794, 922, 10.0, 24.0, -0.02)],
    },
}


def build_assets() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Build realistic Castrop-Rauxel structures and sharedZones from satellite coords."""
    structures: list[dict[str, Any]] = []

    def add_struct(sid: str, kind: str, px: float, py: float, **kw: Any) -> None:
        wx, wz = px_to_world(px, py)
        entry: dict[str, Any] = {"id": sid, "kind": kind, "x": wx, "z": wz}
        entry.update(kw)
        structures.append(entry)

    # Clubhaus at exact satellite roof (797, 643), rotated along Dortmunder Str.
    add_struct("clubhaus", "clubhouse", 797, 643, width=22, depth=34, height=8.5, yaw=0.45)
    # Driving range Abschlaghaus (672, 696), facing south onto range
    add_struct("driving-range-haus", "greenkeeper", 672, 696, yaw=-1.35)
    # Gutshof / Betriebshof / Greenkeeper between B1/B2 and B3/B6 (exact grey roofs)
    add_struct("gutshof-main", "lodge", 1465, 800, width=30, depth=18, height=7.5, yaw=0.22)
    add_struct("gutshof-shed", "greenkeeper", 1506, 780, yaw=1.78)
    # Practice range target flags
    for idx, (fpx, fpy) in enumerate([(620, 815), (678, 865), (605, 935), (672, 975)]):
        add_struct(f"range-flag-{idx+1}", "practice_flag", fpx, fpy)
    # Ü-Grün & Chippen/Pitchen flags
    add_struct("uebungsgruen-flag", "practice_flag", 772, 745)
    add_struct("chipping-flag-e", "practice_flag", 932, 872)

    shared_zones: list[dict[str, Any]] = [
        {
            "id": "driving-range",
            "surface": "driving_range",
            "contour": poly_world([(578, 722), (732, 728), (702, 1005), (548, 998)]),
        },
        {
            "id": "uebungsgruen",
            "surface": "green",
            "contour": poly_world([(758, 718), (788, 724), (792, 768), (762, 772), (750, 748)]),
        },
        {
            "id": "chipping-green-east",
            "surface": "green",
            "contour": poly_world([(902, 845), (955, 842), (968, 882), (935, 902), (898, 882)]),
        },
        {
            "id": "practice-bunker",
            "surface": "bunker",
            "depth": 0.55,
            "contour": poly_world([(902, 888), (924, 892), (920, 908), (898, 904)]),
        },
        {
            "id": "pond-a1-a9",
            "surface": "water",
            "depth": 0.45,
            "contour": poly_world([(874, 442), (902, 434), (922, 456), (918, 488), (890, 496), (866, 474)]),
        },
    ]
    return structures, shared_zones


def extract_forest_trees(
    sat_rgb: np.ndarray,
    holes: list[dict[str, Any]],
    shared_zones: list[dict[str, Any]],
    structures: list[dict[str, Any]],
    bounds: dict[str, float],
) -> list[dict[str, Any]]:
    """Sample dense, realistic woodland & bushes directly from the satellite tree canopy mask."""
    h, w, _ = sat_rgb.shape
    rgb = sat_rgb.astype(np.float32) / 255.0
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]

    # Woodland canopy in Google Maps NRW imagery: cooler/darker green (blue cast in shadows)
    # Fairways have lum=0.49..0.61 and g-b=+0.11..+0.18; forest has lum=0.14..0.41 and g-b<+0.05
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    green_dom = (g - r > 0.032)
    cool_canopy = (g - b < 0.055) & (lum > 0.12) & (lum < 0.41)
    # Exclude smooth crop fields / asphalt via subtle local canopy variance
    mean_l = uniform_filter(lum, size=9)
    var_l = uniform_filter((lum - mean_l) ** 2, size=9)
    textured = var_l > 0.00045
    forest_mask = green_dom & cool_canopy & textured

    # Slightly erode noisy specks, then gently fill small gaps inside canopy
    forest_mask = binary_erosion(forest_mask, iterations=1)
    forest_mask = binary_dilation(forest_mask, iterations=2)

    # Exclude town/crop rectangles outside the golf course grounds (NW residential, far SE town, NE road)
    yy, xx = np.mgrid[0:h, 0:w]
    # NW crop fields & housing north-west of Neuer Hellweg + Dortmunder Str.
    ne_line_y = 530.0 - (xx - 804.0) * 0.62
    dort_line_x = 804.0 + (yy - 529.0) * 0.62
    forest_mask &= ~((xx < 640) & (yy < ne_line_y + 10))
    forest_mask &= ~((xx < 780) & (yy < 450))
    # Residential Frohlinde south-east of Dortmunder Str.
    forest_mask &= ~((yy > 1020) & (xx > 1050) & (xx < 1950))
    # Parking lot corridor east of clubhouse
    forest_mask &= ~((xx > 815) & (xx < 935) & (yy > 610) & (yy < 760))
    # Industrial block far SW
    forest_mask &= ~((xx < 170) & (yy > 1250))

    # Build exclusion grid in satellite pixel space (2x downsampled for speed)
    # Keep trees strictly off fairways, greens, tees, bunkers, ponds, driving range, buildings, roads/parking
    def point_to_seg_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
        dx, dy = bx - ax, by - ay
        lsq = dx * dx + dy * dy
        if lsq < 1e-6:
            return math.hypot(px - ax, py - ay)
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / lsq))
        return math.hypot(px - (ax + t * dx), py - (ay + t * dy))

    def dist_to_corridor_m(wx: float, wz: float) -> tuple[float, float]:
        min_fw = 9999.0
        min_hard = 9999.0
        for hole in holes:
            fp = hole["fairwayPath"]
            for i in range(len(fp) - 1):
                a, b_p = fp[i], fp[i + 1]
                d = point_to_seg_dist(wx, wz, a["x"], a["z"], b_p["x"], b_p["z"])
                hw = 0.5 * (a["halfWidth"] + b_p["halfWidth"])
                min_fw = min(min_fw, d - hw)
            for tee in (hole["teeMen"], hole["teeWomen"]):
                min_hard = min(min_hard, math.hypot(wx - tee["x"], wz - tee["z"]) - 10.0)
            gr = hole["green"]
            min_hard = min(min_hard, math.hypot(wx - gr["x"], wz - gr["z"]) - max(gr["rx"], gr["rz"]) - 8.0)
            for bk in hole["bunkers"]:
                min_hard = min(min_hard, math.hypot(wx - bk["x"], wz - bk["z"]) - max(bk["rx"], bk["rz"]) - 5.0)
            for wa in hole["water"]:
                min_hard = min(min_hard, math.hypot(wx - wa["x"], wz - wa["z"]) - max(wa["rx"], wa["rz"]) - 7.0)
        for sz in shared_zones:
            cnt = sz["contour"]
            if len(cnt) >= 3:
                xs = [p["x"] for p in cnt]
                zs = [p["z"] for p in cnt]
                if min(xs) - 10 <= wx <= max(xs) + 10 and min(zs) - 10 <= wz <= max(zs) + 10:
                    # Simple bbox clearance for driving range / practice areas / pond
                    dx_b = max(0.0, min(xs) - wx, wx - max(xs))
                    dz_b = max(0.0, min(zs) - wz, wz - max(zs))
                    min_hard = min(min_hard, math.hypot(dx_b, dz_b) - 8.0)
        for st in structures:
            if st["kind"] != "practice_flag":
                min_hard = min(min_hard, math.hypot(wx - st["x"], wz - st["z"]) - 18.0)
        return min_fw, min_hard

    # Restrict trees to Castrop golf grounds + immediate perimeter (avoid placing thousands in far town)
    trees: list[dict[str, Any]] = []
    # Keep deterministic pseudo-random jitter
    def hash01(ix: int, iz: int, salt: int = 0) -> float:
        v = math.sin(ix * 127.1 + iz * 311.7 + salt * 74.7) * 43758.5453
        return v - math.floor(v)

    # First pass: dense woodland edge (14 m step, 7..46 m from fairways)
    # Second pass: broader backdrop forest (26 m step, 46..165 m from fairways)
    placed: list[tuple[float, float]] = []

    def try_place(wx: float, wz: float, min_gap: float, seed_a: int, seed_b: int, is_edge: bool) -> None:
        if not (bounds["minX"] + 15 <= wx <= bounds["maxX"] - 15 and bounds["minZ"] + 15 <= wz <= bounds["maxZ"] - 15):
            return
        px_f, py_f = world_to_px(wx, wz)
        ipx, ipy = int(round(px_f)), int(round(py_f))
        if not (4 <= ipx < w - 4 and 4 <= ipy < h - 4):
            return
        if not forest_mask[ipy, ipx]:
            return
        min_fw, min_hard = dist_to_corridor_m(wx, wz)
        if min_fw < 7.5 or min_hard < 2.0:
            return
        if is_edge and min_fw > 46.0:
            return
        if not is_edge and (min_fw <= 46.0 or min_fw > 155.0):
            return
        mg_sq = min_gap * min_gap
        for ex, ez in placed:
            if (wx - ex) ** 2 + (wz - ez) ** 2 < mg_sq:
                return
        placed.append((wx, wz))
        hk = hash01(seed_a, seed_b, 1)
        hs = hash01(seed_a, seed_b, 2)
        if is_edge and hk > 0.84:
            kind = "bush"
            scale = round(0.85 + 0.55 * hs, 2)
        elif hk < 0.56:
            kind = "deciduous"
            scale = round(0.82 + 0.48 * hs, 2)
        elif hk < 0.72:
            kind = "poplar"
            scale = round(0.85 + 0.42 * hs, 2)
        else:
            kind = "pine"
            scale = round(0.78 + 0.45 * hs, 2)
        trees.append({"x": round(wx, 1), "z": round(wz, 1), "scale": scale, "kind": kind})

    # Pass 1: Dense edge trees framing every playing corridor
    step_edge = 14.0
    ix = 0
    wx = bounds["minX"] + 20.0
    while wx < bounds["maxX"] - 20.0:
        iz = 0
        wz = bounds["minZ"] + 20.0
        while wz < bounds["maxZ"] - 20.0:
            jx = (hash01(ix, iz, 3) - 0.5) * 8.0
            jz = (hash01(ix, iz, 4) - 0.5) * 8.0
            try_place(wx + jx, wz + jz, 10.8, ix, iz, True)
            wz += step_edge
            iz += 1
        wx += step_edge
        ix += 1

    # Pass 2: Backdrop forest canopy fill
    step_bg = 28.0
    ix = 0
    wx = bounds["minX"] + 20.0
    while wx < bounds["maxX"] - 20.0:
        iz = 0
        wz = bounds["minZ"] + 20.0
        while wz < bounds["maxZ"] - 20.0:
            jx = (hash01(ix, iz, 5) - 0.5) * 14.0
            jz = (hash01(ix, iz, 6) - 0.5) * 14.0
            try_place(wx + jx, wz + jz, 20.0, ix + 500, iz + 500, False)
            wz += step_bg
            iz += 1
        wx += step_bg
        ix += 1

    return trees


def render_sat_after_png(
    sat_rgb: np.ndarray, course: dict[str, Any], out_path: Path
) -> None:
    img = sat_rgb.copy()

    def to_px(wx: float, wz: float) -> tuple[float, float]:
        return world_to_px(wx, wz)

    # Shared zones
    for sz in course.get("sharedZones", []):
        pts = [to_px(p["x"], p["z"]) for p in sz["contour"]]
        surf = sz["surface"]
        col = (
            (180, 255, 130)
            if surf == "driving_range"
            else (0, 230, 255)
            if surf == "water"
            else (255, 220, 70)
            if surf == "bunker"
            else (60, 255, 110)
        )
        dgm._draw_polyline(img, pts, col, closed=True, thickness=3)

    # Holes
    loop_cols = [(90, 245, 255), (255, 240, 80), (255, 120, 255)]
    for i, hole in enumerate(course["holes"]):
        col = loop_cols[i // 9]
        for fc in hole.get("fairwayContours", []):
            dgm._draw_polyline(img, [to_px(p["x"], p["z"]) for p in fc], col, closed=True, thickness=2)
        dgm._draw_polyline(img, [to_px(p["x"], p["z"]) for p in hole["fairwayPath"]], (255, 255, 255), thickness=1)
        g = hole["green"]
        if g.get("contour"):
            dgm._draw_polyline(img, [to_px(p["x"], p["z"]) for p in g["contour"]], (40, 255, 90), closed=True, thickness=3)
        for bk in hole["bunkers"]:
            dgm._draw_ellipse_outline(img, to_px, bk["x"], bk["z"], bk["rx"], bk["rz"], bk.get("rotation", 0), (255, 195, 45), 2)
        for wa in hole["water"]:
            dgm._draw_ellipse_outline(img, to_px, wa["x"], wa["z"], wa["rx"], wa["rz"], wa.get("rotation", 0), (0, 215, 255), 3)
        for tee_k, tcol in (("teeMen", (255, 245, 70)), ("teeWomen", (255, 70, 70))):
            tx, ty = to_px(hole[tee_k]["x"], hole[tee_k]["z"])
            dgm._draw_segment(img, tx - 3, ty, tx + 3, ty, tcol, 3)

    # Structures
    for st in course.get("structures", []):
        sx, sy = to_px(st["x"], st["z"])
        dgm._draw_cross(img, sx, sy, (255, 120, 20), size=8 if st["kind"] != "practice_flag" else 4)

    # Woodland dots (small dark-green/lime dot per tree)
    h, w, _ = img.shape
    for t in course.get("trees", []):
        tx, ty = to_px(t["x"], t["z"])
        ix, iy = int(round(tx)), int(round(ty))
        if 2 <= ix < w - 2 and 2 <= iy < h - 2:
            c = (255, 160, 40) if t.get("kind") == "bush" else (45, 215, 95)
            img[iy - 1 : iy + 2, ix - 1 : ix + 2] = c

    # Downsample to crisp 1173x864 for quick visual inspection
    dgm.write_png_rgb(out_path, img[::2, ::2].copy())


def main() -> int:
    course = json.loads(COURSE_PATH.read_text(encoding="utf-8"))
    sat_rgb = read_sat_rgb(SAT_PATH)
    print(f"Loaded {COURSE_PATH.name} ({len(course['holes'])} holes) and satellite {sat_rgb.shape[1]}x{sat_rgb.shape[0]}")

    new_holes: list[dict[str, Any]] = []
    max_len_err = 0.0
    for old_hole in course["holes"]:
        num = int(old_hole["number"])
        spec = HOLE_SPECS[num]
        raw_route_w = [(*px_to_world(px, py), float(hw)) for px, py, hw in spec["route"]]
        pts_w = [(x, z) for x, z, _ in raw_route_w]

        dist_m = float(old_hole["distanceMen"])
        dist_w = float(old_hole["distanceWomen"])

        # Fit men's and women's tees along first leg so scorecard lengths match to < 0.01 m
        tee_m_x, tee_m_z = fit_tee_to_distance(pts_w, dist_m)
        tee_w_x, tee_w_z = fit_tee_to_distance(pts_w, dist_w)

        fw_path = [{"x": tee_m_x, "z": tee_m_z, "halfWidth": raw_route_w[0][2]}]
        for x, z, hw in raw_route_w[1:]:
            fw_path.append({"x": round(x, 2), "z": round(z, 2), "halfWidth": hw})

        # Verify length error
        check_m = path_length([(tee_m_x, tee_m_z)] + [(p["x"], p["z"]) for p in fw_path[1:]])
        check_w = path_length([(tee_w_x, tee_w_z)] + [(p["x"], p["z"]) for p in fw_path[1:]])
        max_len_err = max(max_len_err, abs(check_m - dist_m), abs(check_w - dist_w))

        gx, gz = fw_path[-1]["x"], fw_path[-1]["z"]
        grx, grz, grot = spec["green"]
        green_obj = {
            "x": gx,
            "z": gz,
            "rx": grx,
            "rz": grz,
            "rotation": grot,
            "elevation": old_hole["green"].get("elevation", 0.4),
            "slopeX": old_hole["green"].get("slopeX", 0.008),
            "slopeZ": old_hole["green"].get("slopeZ", 0.01),
            "pinOffset": {"x": 0, "z": 0},
            "contour": build_green_contour(gx, gz, grx, grz, grot, num),
        }

        bunkers = []
        for bpx, bpy, brx, brz, brot in spec["bunkers"]:
            bx, bz = px_to_world(bpx, bpy)
            bunkers.append({"x": bx, "z": bz, "rx": brx, "rz": brz, "rotation": brot})

        water = []
        for wpx, wpy, wrx, wrz, wrot in spec["water"]:
            wx, wz = px_to_world(wpx, wpy)
            water.append({"x": wx, "z": wz, "rx": wrx, "rz": wrz, "rotation": wrot, "depth": 0.45})

        fw_contour = build_fairway_contour(fw_path)

        new_hole = {
            "number": num,
            "name": old_hole["name"],
            "par": old_hole["par"],
            "strokeIndex": old_hole["strokeIndex"],
            "distanceMen": old_hole["distanceMen"],
            "distanceWomen": old_hole["distanceWomen"],
            "description": old_hole["description"],
            "teeMen": {"x": tee_m_x, "z": tee_m_z},
            "teeWomen": {"x": tee_w_x, "z": tee_w_z},
            "fairwayPath": fw_path,
            "fairwayContours": [fw_contour],
            "green": green_obj,
            "bunkers": bunkers,
            "water": water,
            "trees": [],
        }
        new_holes.append(new_hole)

    structures, shared_zones = build_assets()

    # Bounds covering all holes, sharedZones, and structures + 85 m buffer
    all_x: list[float] = []
    all_z: list[float] = []
    for h in new_holes:
        for p in h["fairwayPath"]:
            all_x.append(p["x"])
            all_z.append(p["z"])
    for sz in shared_zones:
        for p in sz["contour"]:
            all_x.append(p["x"])
            all_z.append(p["z"])
    for st in structures:
        all_x.append(st["x"])
        all_z.append(st["z"])
    bounds = {
        "minX": round(min(all_x) - 85.0, 2),
        "maxX": round(max(all_x) + 85.0, 2),
        "minZ": round(min(all_z) - 85.0, 2),
        "maxZ": round(max(all_z) + 85.0, 2),
    }

    trees = extract_forest_trees(sat_rgb, new_holes, shared_zones, structures, bounds)

    course["holes"] = new_holes
    course["structures"] = structures
    course["sharedZones"] = shared_zones
    course["trees"] = trees
    course["environment"]["bounds"] = bounds

    COURSE_PATH.write_text(json.dumps(course, indent=2) + "\n", encoding="utf-8")

    bunker_cnt = sum(len(h["bunkers"]) for h in new_holes)
    water_cnt = sum(len(h["water"]) for h in new_holes)
    print(
        f"Updated {COURSE_PATH.name}: size={COURSE_PATH.stat().st_size/1024:.1f} KB, "
        f"maxLenErr={max_len_err:.6f} m, bunkers={bunker_cnt}, water={water_cnt}, "
        f"structures={len(structures)}, sharedZones={len(shared_zones)}, trees={len(trees)}"
    )
    print(f"Bounds: {bounds}")

    out_png = OUT_DIR / "castrop_sat_after.png"
    render_sat_after_png(sat_rgb, course, out_png)
    print(f"Wrote verification overlay: {out_png}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
