#!/usr/bin/env python3
"""
Download and export real USGS 3DEP bare-earth elevation data (EPSG:3857)
for Pebble Beach Golf Links into packages/golf-core/src/course/pebble-beach.heightmap.json
using the exact pred2d-varint encoding compatible with golf-core.

Run with:
  uv run --with tifffile --with numpy --with pillow --with scipy python3 tools/import_pebble_beach_dem.py
"""
from __future__ import annotations

import base64
import json
import math
import urllib.request
import zlib
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_HEIGHTMAP = REPO_ROOT / "packages/golf-core/src/course/pebble-beach.heightmap.json"
CACHE_DIR = REPO_ROOT / "tools/dgm1/cache"

# Registered EPSG:3857 bounds of apps/web/public/pebble-beach/course_satellite.jpg (2200 x 1548)
SAT_W = 2200
SAT_H = 1548
SAT_XMIN = -13576018.13
SAT_XMAX = -13572652.59
SAT_YMIN = 4377429.71
SAT_YMAX = 4379796.29
CENTER_LAT_DEG = 36.568
M_FACTOR = math.cos(math.radians(CENTER_LAT_DEG))

SAT_XC = 0.5 * (SAT_XMIN + SAT_XMAX)
SAT_YC = 0.5 * (SAT_YMIN + SAT_YMAX)

SCALE_X = (SAT_XMAX - SAT_XMIN) * M_FACTOR / SAT_W
SCALE_Z = (SAT_YMAX - SAT_YMIN) * M_FACTOR / SAT_H

# Course bounds (world meters around satellite image center)
BOUNDS = {"minX": -980.0, "maxX": 1120.0, "minZ": -740.0, "maxZ": 880.0}
PAD_M = 140.0
RES_M = 4.0
SEA_LEVEL_NAVD88 = 1.22


def world_to_3857(wx: np.ndarray, wz: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    mx = SAT_XC + wx / M_FACTOR
    my = SAT_YC - wz / M_FACTOR  # +Z is South in Three.js, +Y is North in EPSG:3857
    return mx, my


def fetch_dem_3857(min_x: float, max_x: float, min_z: float, max_z: float) -> tuple[np.ndarray, dict]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    tif_path = CACHE_DIR / "pebble_beach_3dep_3857.tif"
    meta_path = CACHE_DIR / "pebble_beach_3dep_3857.json"

    mx0, my1 = world_to_3857(np.array(min_x - 30), np.array(min_z - 30))
    mx1, my0 = world_to_3857(np.array(max_x + 30), np.array(max_z + 30))

    if tif_path.exists() and meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        ext = meta["extent"]
        if (
            ext["xmin"] <= float(mx0) + 1.0
            and ext["xmax"] >= float(mx1) - 1.0
            and ext["ymin"] <= float(my0) + 1.0
            and ext["ymax"] >= float(my1) - 1.0
        ):
            return tifffile.imread(tif_path), meta

    url = (
        "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
        f"?bbox={float(mx0):.2f},{float(my0):.2f},{float(mx1):.2f},{float(my1):.2f}"
        "&bboxSR=3857&imageSR=3857&size=1200,900&format=tiff&pixelType=F32&interpolation=RSP_Bilinear&f=json"
    )
    print(f"Fetching USGS 3DEP DEM: {url}")
    meta = json.loads(urllib.request.urlopen(url, timeout=60).read().decode("utf-8"))
    urllib.request.urlretrieve(meta["href"], tif_path)
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return tifffile.imread(tif_path), meta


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
    min_x = BOUNDS["minX"] - PAD_M
    max_x = BOUNDS["maxX"] + PAD_M
    min_z = BOUNDS["minZ"] - PAD_M
    max_z = BOUNDS["maxZ"] + PAD_M

    dem, meta = fetch_dem_3857(min_x, max_x, min_z, max_z)
    ext = meta["extent"]
    dh, dw = dem.shape

    cols = int(round((max_x - min_x) / RES_M)) + 1
    rows = int(round((max_z - min_z) / RES_M)) + 1
    xs = np.linspace(min_x, max_x, cols)
    zs = np.linspace(min_z, max_z, rows)
    gx, gz = np.meshgrid(xs, zs)

    mx, my = world_to_3857(gx, gz)
    dem_col = (mx - ext["xmin"]) / (ext["xmax"] - ext["xmin"]) * (dw - 1)
    dem_row = (ext["ymax"] - my) / (ext["ymax"] - ext["ymin"]) * (dh - 1)
    sampled = map_coordinates(dem, [dem_row, dem_col], order=1, mode="nearest").astype(np.float32)

    # Convert to relative height above sea level (0.0 m = NAVD88 1.22 m)
    rel_y = sampled - SEA_LEVEL_NAVD88
    # Light anti-alias smoothing only on land to remove tiny LiDAR bumps while preserving bluff rims
    land_mask = rel_y > 0.25
    smoothed = gaussian_filter(rel_y, sigma=0.75)
    rel_y = np.where(land_mask, smoothed, np.minimum(rel_y, 0.0))
    # Cap ocean bed cleanly and gently limit extreme far-hill height in Del Monte Forest
    rel_y = np.clip(rel_y, -4.5, 130.0)

    in_bounds = (
        (gx >= BOUNDS["minX"])
        & (gx <= BOUNDS["maxX"])
        & (gz >= BOUNDS["minZ"])
        & (gz <= BOUNDS["maxZ"])
    )
    print(
        f"Pebble Beach calibration: scaleX={SCALE_X:.5f} m/px, scaleZ={SCALE_Z:.5f} m/px, "
        f"grid={cols}x{rows} ({RES_M}m)"
    )
    print(
        f"Heights in bounds (rel sea level 0 m): min={rel_y[in_bounds].min():.2f} m, "
        f"max={rel_y[in_bounds].max():.2f} m, land_median={np.median(rel_y[in_bounds & land_mask]):.2f} m"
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
        "refElevationNhn": SEA_LEVEL_NAVD88,
        "resolutionM": RES_M,
        "source": "USGS 3DEP Elevation ImageServer (EPSG:3857, NAVD88 sea level 1.22 m)",
        "encoding": "pred2d-varint",
        "dataBase64": data_b64,
    }
    OUT_HEIGHTMAP.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    gz_kb = len(zlib.compress(encoded, level=9)) / 1024
    print(
        f"Wrote {OUT_HEIGHTMAP.name}: json={OUT_HEIGHTMAP.stat().st_size / 1024:.1f} KB, "
        f"zlib={gz_kb:.1f} KB, minY={min_y:.2f} m, maxY={max_y:.2f} m"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
