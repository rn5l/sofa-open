#!/usr/bin/env python3
"""
Export real LGLN OpenGeoData Niedersachsen 1 m LiDAR DGM1 (CC BY 4.0, Stand 2022)
for Golf-Club Norderney e.V. into packages/golf-core/src/course/norderney.heightmap.json
using the exact pred2d-varint encoding compatible with golf-core.

Sub-meter registration locked to apps/web/public/norderney/course_satellite.jpg
(and design_goal/Golfclub Norderney/course_satellite.png, 3040 x 1878) via dike crest,
L-shaped drainage ditches, gravel mounds, and northern blowout dunes.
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
CACHE_DIR = REPO_ROOT / "tools/dgm1/cache/norderney"
OUT_HEIGHTMAP = REPO_ROOT / "packages/golf-core/src/course/norderney.heightmap.json"

# Registered frame locked to course_satellite.png (3040 x 1878) & course_apple_maps.png
SAT_W = 3040.0
SAT_H = 1878.0
IMG_CX = SAT_W * 0.5
IMG_CY = SAT_H * 0.5
SCALE_M_PER_PX = 0.39838
ROT_DEG = 2.065
CENTER_E = 382261.85
CENTER_N = 5952670.15

# Playable satellite covers [-605.5, +605.5] x [-374.1, +374.1].
# Extend east to +1020 m so the real Großer Norderneyer Leuchtturm dune hill (~+890, +12) is included!
BOUNDS = {"minX": -660.0, "maxX": 1020.0, "minZ": -420.0, "maxZ": 440.0}
PAD_M = 120.0
RES_M = 2.5
REF_NHN = 1.8  # ~polder/meadow edge; Wattenmeer <= -1.0m; clubhouse ~3-4m; dunes up to ~22m ü. NHN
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
    npy_path = CACHE_DIR / "norderney_full_1m.npy"
    if not npy_path.exists():
        raise FileNotFoundError(f"Missing mosaic {npy_path}")
    mosaic = np.load(npy_path)
    mosaic = np.nan_to_num(mosaic, nan=0.0)
    e0, n1 = 380000.0, 5954000.0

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

    # Smooth subtle 1px LiDAR noise while preserving crisp dunes, dike crests, and blowout bowls
    smoothed = gaussian_filter(sampled, sigma=0.6)
    rel_y = (smoothed - REF_NHN) * VERTICAL_BOOST

    # Feather outer 45 m margin gently: south (Wattenmeer) -> -2.2m, north/east/west land -> keep natural / soft
    dx_out = np.maximum(0.0, np.maximum(BOUNDS["minX"] - gx, gx - BOUNDS["maxX"]))
    dz_out = np.maximum(0.0, np.maximum(BOUNDS["minZ"] - gz, gz - BOUNDS["maxZ"]))
    d_out = np.hypot(dx_out, dz_out)
    t_f = np.clip((d_out - (PAD_M - 45.0)) / 45.0, 0.0, 1.0)
    w_f = t_f * t_f * (3.0 - 2.0 * t_f)
    edge_target = np.where(gz > 320.0, -2.2, rel_y * 0.65)
    rel_y = rel_y * (1.0 - w_f) + edge_target * w_f

    in_bounds = (
        (gx >= BOUNDS["minX"])
        & (gx <= BOUNDS["maxX"])
        & (gz >= BOUNDS["minZ"])
        & (gz <= BOUNDS["maxZ"])
    )
    print(
        f"Norderney DGM1 ({cols}x{rows}, {RES_M}m, boost={VERTICAL_BOOST:.2f}x): "
        f"min={rel_y[in_bounds].min():.2f}m, max={rel_y[in_bounds].max():.2f}m, "
        f"span={rel_y[in_bounds].max() - rel_y[in_bounds].min():.2f}m (ref={REF_NHN:.1f} m ü. NHN)"
    )

    # Check Lighthouse elevation
    lh_e, lh_n = 383151.4, 5952626.5
    lh_h = float(map_coordinates(mosaic, [[n1 - lh_n], [lh_e - e0]], order=1)[0])
    print(f"Lighthouse real DGM1 base elevation: {lh_h:.2f} m ü. NHN -> world y={(lh_h-REF_NHN)*VERTICAL_BOOST:.2f} m")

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
        "source": "© GeoBasis-DE/LGLN OpenGeoData Niedersachsen (CC BY 4.0, DGM1 2022, Kacheln 32_380..385_5951..5953)",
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
