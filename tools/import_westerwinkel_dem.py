#!/usr/bin/env python3
"""
Export real Geobasis-NRW 1 m LiDAR DGM1 (Stand 2024, Datenlizenz Deutschland Zero / OpenGeoData NRW)
for Golfclub Wasserschloss Westerwinkel e.V. into packages/golf-core/src/course/westerwinkel.heightmap.json
using the exact pred2d-varint encoding compatible with golf-core.

Sub-meter registration locked to course_apple_satellite.png (3418 x 1816) and
course_apple_maps.png (3418 x 1810) via the double castle moat (Gräfte) and A1 motorway alignment.
Orientation: East UP (-Z), North LEFT (-X), South RIGHT (+X), West DOWN (+Z), matching all reference maps
and Platzuebersicht_Golfclub_Westerwinkel_V13.pdf.
"""
from __future__ import annotations

import base64
import json
import math
import zlib
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

REPO_ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = REPO_ROOT / "tools/dgm1/cache/westerwinkel"
OUT_HEIGHTMAP = REPO_ROOT / "packages/golf-core/src/course/westerwinkel.heightmap.json"

# Registered frame locked to course_apple_maps.png (3418 x 1810) / course_apple_satellite.png (3418 x 1816)
MAP_W = 3418.0
MAP_H = 1810.0
IMG_CX = MAP_W * 0.5
IMG_CY = MAP_H * 0.5
SCALE_M_PER_PX = 0.81221
ROT_DEG = -2.5962
TC = -50.65
TR = 1109.10

# World bounds covering full course, A1 motorway (north/left), castle, woodlands, and surrounding fields
# Full satellite overlay covers [-1388.07, +1388.07] x [-735.05, +735.05]
BOUNDS = {"minX": -1080.0, "maxX": 1080.0, "minZ": -735.0, "maxZ": 735.0}
PAD_M = 120.0
RES_M = 3.0
REF_NHN = 83.20  # Castle moat water surface / lowest playable course lowland (~83.2 m ü. NHN)
VERTICAL_BOOST = 1.0  # True 1:1 Münsterland parkland relief (no exaggeration needed)


def world_to_rot_dgm(wx: np.ndarray, wz: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    px = wx / SCALE_M_PER_PX + IMG_CX
    py = wz / SCALE_M_PER_PX + IMG_CY
    rad = math.radians(ROT_DEG)
    aa = SCALE_M_PER_PX * math.cos(rad)
    bb = SCALE_M_PER_PX * math.sin(rad)
    rc = aa * px - bb * py + TC
    rr = bb * px + aa * py + TR
    return rr, rc


def encode_pred2d_varint(q: np.ndarray) -> bytes:
    pred = np.zeros_like(q)
    pred[0, 1:] = q[0, :-1]
    pred[1:, 0] = q[:-1, 0]
    pred[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    res = q - pred
    zz = np.where(res >= 0, res * 2, (-res) * 2 - 1).ravel()
    buf = bytearray()
    for v in zz.tolist():
        while v >= 0x80:
            buf.append((v & 0x7F) | 0x80)
            v >>= 7
        buf.append(v)
    return bytes(buf)


def main() -> int:
    npy_path = CACHE_DIR / "westerwinkel_3x3_1m.npy"
    if not npy_path.exists():
        raise FileNotFoundError(f"Missing mosaic {npy_path}")
    mosaic = np.load(npy_path)
    med = float(np.nanmedian(mosaic))
    mosaic = np.nan_to_num(mosaic, nan=med)
    rot = np.rot90(mosaic, k=1)

    min_x = BOUNDS["minX"] - PAD_M
    max_x = BOUNDS["maxX"] + PAD_M
    min_z = BOUNDS["minZ"] - PAD_M
    max_z = BOUNDS["maxZ"] + PAD_M

    cols = int(round((max_x - min_x) / RES_M)) + 1
    rows = int(round((max_z - min_z) / RES_M)) + 1
    xs = np.linspace(min_x, max_x, cols)
    zs = np.linspace(min_z, max_z, rows)
    gx, gz = np.meshgrid(xs, zs)

    rr, rc = world_to_rot_dgm(gx, gz)
    sampled = map_coordinates(rot, [rr, rc], order=1, mode="nearest").astype(np.float32)

    # Light smoothing to soften 1px LiDAR noise while preserving castle moat banks, bunkers & A1 embankment
    smoothed = gaussian_filter(sampled, sigma=0.7)
    rel_y = (smoothed - REF_NHN) * VERTICAL_BOOST

    # Gently feather outer 50 m margin toward regional median elevation to prevent cliffs at terrain edge
    dx_out = np.maximum(0.0, np.maximum(BOUNDS["minX"] - gx, gx - BOUNDS["maxX"]))
    dz_out = np.maximum(0.0, np.maximum(BOUNDS["minZ"] - gz, gz - BOUNDS["maxZ"]))
    d_out = np.hypot(dx_out, dz_out)
    t_f = np.clip((d_out - (PAD_M - 50.0)) / 50.0, 0.0, 1.0)
    w_f = t_f * t_f * (3.0 - 2.0 * t_f)
    outer_ref = float(np.median(rel_y))
    rel_y = rel_y * (1.0 - w_f) + outer_ref * w_f

    in_bounds = (
        (gx >= BOUNDS["minX"])
        & (gx <= BOUNDS["maxX"])
        & (gz >= BOUNDS["minZ"])
        & (gz <= BOUNDS["maxZ"])
    )
    print(
        f"Westerwinkel DGM1 ({cols}x{rows}, {RES_M}m): "
        f"min={rel_y[in_bounds].min():.2f}m, max={rel_y[in_bounds].max():.2f}m, "
        f"span={rel_y[in_bounds].max() - rel_y[in_bounds].min():.2f}m (ref={REF_NHN:.2f} m ü. NHN)"
    )

    # Sanity check key landmarks
    for label, px, py in [
        ("Schloss Insel", 1352, 840),
        ("Gräfte West", 1230, 840),
        ("A1 Mitte", 1438, 172),
        ("Loch 18 Grün", 1185, 650),
        ("Loch 9 Grün", 1625, 370),
        ("Loch 6 Grün", 2680, 620),
    ]:
        wx = (px - IMG_CX) * SCALE_M_PER_PX
        wz = (py - IMG_CY) * SCALE_M_PER_PX
        lr, lc = world_to_rot_dgm(np.array([wx]), np.array([wz]))
        nhn = float(map_coordinates(rot, [lr, lc], order=1)[0])
        print(f"  {label:16s} ({wx:+6.1f}, {wz:+6.1f}) -> {nhn:.2f} m ü. NHN (rel {nhn-REF_NHN:+.2f} m)")

    min_y = math.floor(float(rel_y.min()) * 100.0) / 100.0
    max_y = float(rel_y.max())
    scale_y = 0.01
    if (max_y - min_y) / scale_y > 65535.0:
        scale_y = (max_y - min_y) / 65535.0
    q = np.round((rel_y - min_y) / scale_y).astype(np.int32)
    encoded = encode_pred2d_varint(q)
    data_b64 = base64.b64encode(encoded).decode("ascii")

    payload = {
        "minX": min_x,
        "maxX": max_x,
        "minZ": min_z,
        "maxZ": max_z,
        "cols": cols,
        "rows": rows,
        "minY": min_y,
        "scaleY": round(scale_y, 7),
        "refElevationNhn": REF_NHN,
        "resolutionM": RES_M,
        "source": "© Geobasis NRW (OpenGeoData, DGM1 2024, Kacheln 32_405..407_5731..5733)",
        "encoding": "pred2d-varint",
        "dataBase64": data_b64,
    }
    OUT_HEIGHTMAP.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    gz_kb = len(zlib.compress(encoded, level=9)) / 1024
    print(
        f"Wrote {OUT_HEIGHTMAP.name}: json={OUT_HEIGHTMAP.stat().st_size / 1024:.1f} KB, "
        f"zlib={gz_kb:.1f} KB"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
