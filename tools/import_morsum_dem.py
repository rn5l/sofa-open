#!/usr/bin/env python3
"""
Export real LVermGeo Schleswig-Holstein 1 m LiDAR DGM1 (CC BY 4.0, Stand 2024)
for Golfclub Morsum auf Sylt e.V. into packages/golf-core/src/course/morsum.heightmap.json
using the exact pred2d-varint encoding compatible with golf-core.

Calibration locked to apps/web/public/morsum/course_apple_maps.jpg (2192 x 1882)
and course_satellite.jpg (2196 x 1884) via pond rims, island pond, dike, Hindenburgdamm,
and bunker bowls (sub-meter accuracy across 1.4 km!).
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
CACHE_DIR = REPO_ROOT / "tools/dgm1/cache/morsum"
OUT_HEIGHTMAP = REPO_ROOT / "packages/golf-core/src/course/morsum.heightmap.json"

# Registered frame locked to course_apple_maps.jpg (2192 x 1882) & course_satellite.jpg (2196 x 1884)
APP_W = 2192.0
APP_H = 1882.0
IMG_CX = 1096.0
IMG_CY = 941.0
SCALE_M_PER_PX = 0.63589
ROT_DEG = 0.129
CENTER_E = 465045.85
CENTER_N = 6080013.92

# World bounds aligned with image axes, origin at image center
# Full image covers [-697, +697] x [-598, +598]
BOUNDS = {"minX": -700.0, "maxX": 700.0, "minZ": -600.0, "maxZ": 600.0}
PAD_M = 140.0
RES_M = 2.5
REF_NHN = 2.2  # ~SE ponds (2.0-2.4m ü. NHN); central ponds ~3.9m; northern ridge ~9-11m; Watt <= 0m
VERTICAL_BOOST = 1.0  # Keep DEM 1:1 raw; runtime exaggeration is configured via environment.verticalScale


def world_to_utm(wx: np.ndarray, wz: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    rad = math.radians(ROT_DEG)
    ca, sa = math.cos(rad), math.sin(rad)
    # In image pixels: +x right (+E), +y down (-N)
    ue = CENTER_E + wx * ca - wz * sa
    un = CENTER_N - wx * sa - wz * ca
    return ue, un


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
    npy_path = CACHE_DIR / "morsum_course_1m.npy"
    if not npy_path.exists():
        raise FileNotFoundError(f"Missing mosaic {npy_path}")
    mosaic = np.load(npy_path)
    e0, n1 = 464000.0, 6080900.0

    min_x = BOUNDS["minX"] - PAD_M
    max_x = BOUNDS["maxX"] + PAD_M
    min_z = BOUNDS["minZ"] - PAD_M
    max_z = BOUNDS["maxZ"] + PAD_M

    cols = int(round((max_x - min_x) / RES_M)) + 1
    rows = int(round((max_z - min_z) / RES_M)) + 1
    xs = np.linspace(min_x, max_x, cols)
    zs = np.linspace(min_z, max_z, rows)
    gx, gz = np.meshgrid(xs, zs)

    ue, un = world_to_utm(gx, gz)
    sampled = map_coordinates(mosaic, [n1 - un, ue - e0], order=1, mode="nearest").astype(np.float32)

    # Smooth subtle 1px LiDAR noise while preserving dikes, bunker bowls, dunes, and pond rims
    smoothed = gaussian_filter(sampled, sigma=0.65)
    rel_y = (smoothed - REF_NHN) * VERTICAL_BOOST

    # Feather outer 40 m margin smoothly toward -1.0 (below Wadden Sea / low horizon)
    dx_out = np.maximum(0.0, np.maximum(BOUNDS["minX"] - gx, gx - BOUNDS["maxX"]))
    dz_out = np.maximum(0.0, np.maximum(BOUNDS["minZ"] - gz, gz - BOUNDS["maxZ"]))
    d_out = np.hypot(dx_out, dz_out)
    t_f = np.clip((d_out - (PAD_M - 40.0)) / 40.0, 0.0, 1.0)
    w_f = t_f * t_f * (3.0 - 2.0 * t_f)
    # Keep land side soft around +1.0 and water side (SE) low
    edge_target = np.where((gx + gz) > 380.0, -2.5, 0.5)
    rel_y = rel_y * (1.0 - w_f) + edge_target * w_f

    in_bounds = (
        (gx >= BOUNDS["minX"])
        & (gx <= BOUNDS["maxX"])
        & (gz >= BOUNDS["minZ"])
        & (gz <= BOUNDS["maxZ"])
    )
    print(
        f"Morsum DGM1 ({cols}x{rows}, {RES_M}m, boost={VERTICAL_BOOST:.2f}x): "
        f"min={rel_y[in_bounds].min():.2f}m, max={rel_y[in_bounds].max():.2f}m, "
        f"span={rel_y[in_bounds].max() - rel_y[in_bounds].min():.2f}m (ref={REF_NHN:.1f} m ü. NHN)"
    )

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
        "source": "© GeoBasis-DE/LVermGeo SH/CC BY 4.0 (DGM1 2024, Kacheln 32_463..466_6078..6080)",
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
