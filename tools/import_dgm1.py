#!/usr/bin/env python3
"""Offline-Import von Geobasis-NRW DGM1-GeoTIFFs (EPSG:25832) in kompakte golf-core Heightmaps.

Nutzt ausschließlich Python-Stdlib + numpy + scipy (keine GDAL/rasterio/PIL-Abhängigkeit).
Verwendung:
    python3 tools/import_dgm1.py tools/dgm1/dortmund.gcp.json [--cache-dir .cache/dgm1]
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
import re
import struct
import sys
import urllib.request
import zlib
from pathlib import Path
from typing import Any

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

NRW_DGM1_BASE_URL = "https://www.opengeodata.nrw.de/produkte/geobasis/hm/dgm1_tiff/dgm1_tiff/"
NRW_DGM1_INDEX_URL = NRW_DGM1_BASE_URL + "index.json"


# ---------------------------------------------------------------------------
# WGS84 -> UTM Zone 32N (EPSG:25832 / GRS80, Zentralmeridian 9°E)
# ---------------------------------------------------------------------------
def wgs84_to_utm32n(lat_deg: float, lon_deg: float) -> tuple[float, float]:
    a = 6378137.0
    f = 1.0 / 298.257223563
    k0 = 0.9996
    e2 = f * (2.0 - f)
    ep2 = e2 / (1.0 - e2)
    lon0 = math.radians(9.0)
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)

    sin_l = math.sin(lat)
    cos_l = math.cos(lat)
    tan_l = math.tan(lat)

    n = a / math.sqrt(1.0 - e2 * sin_l * sin_l)
    t = tan_l * tan_l
    c = ep2 * cos_l * cos_l
    aa = cos_l * (lon - lon0)

    m = a * (
        (1.0 - e2 / 4.0 - 3.0 * e2**2 / 64.0 - 5.0 * e2**3 / 256.0) * lat
        - (3.0 * e2 / 8.0 + 3.0 * e2**2 / 32.0 + 45.0 * e2**3 / 1024.0) * math.sin(2.0 * lat)
        + (15.0 * e2**2 / 256.0 + 45.0 * e2**3 / 1024.0) * math.sin(4.0 * lat)
        - (35.0 * e2**3 / 3072.0) * math.sin(6.0 * lat)
    )

    easting = (
        k0
        * n
        * (
            aa
            + (1.0 - t + c) * aa**3 / 6.0
            + (5.0 - 18.0 * t + t * t + 72.0 * c - 58.0 * ep2) * aa**5 / 120.0
        )
        + 500000.0
    )
    northing = k0 * (
        m
        + n
        * tan_l
        * (
            aa**2 / 2.0
            + (5.0 - t + 9.0 * c + 4.0 * c * c) * aa**4 / 24.0
            + (61.0 - 58.0 * t + t * t + 600.0 * c - 330.0 * ep2) * aa**6 / 720.0
        )
    )
    return easting, northing


# ---------------------------------------------------------------------------
# GCP-Transformationsfit: course (x, z) -> UTM32N (E, N)
# ---------------------------------------------------------------------------
def fit_transform(
    gcps: list[dict[str, Any]], mode: str = "similarity"
) -> tuple[dict[str, Any], list[dict[str, Any]], float]:
    xs = np.array([float(g["x"]) for g in gcps], dtype=np.float64)
    zs = np.array([float(g["z"]) for g in gcps], dtype=np.float64)
    es = np.array([float(g["e"]) for g in gcps], dtype=np.float64)
    ns = np.array([float(g["n"]) for g in gcps], dtype=np.float64)

    n_pts = len(gcps)
    if mode == "similarity":
        if n_pts < 2:
            raise ValueError("Mindestens 2 Passpunkte für Similarity-Fit erforderlich.")
        # E =  a*x + b*z + tE
        # N =  b*x - a*z + tN
        mat = np.zeros((2 * n_pts, 4), dtype=np.float64)
        rhs = np.zeros(2 * n_pts, dtype=np.float64)
        for i in range(n_pts):
            mat[2 * i] = [xs[i], zs[i], 1.0, 0.0]
            rhs[2 * i] = es[i]
            mat[2 * i + 1] = [-zs[i], xs[i], 0.0, 1.0]
            rhs[2 * i + 1] = ns[i]
        params, *_ = np.linalg.lstsq(mat, rhs, rcond=None)
        a, b, t_e, t_n = (float(v) for v in params)
        transform = {
            "mode": "similarity",
            "a": a,
            "b": b,
            "c": b,
            "d": -a,
            "tE": t_e,
            "tN": t_n,
            "scale": math.hypot(a, b),
            "rotationDeg": math.degrees(math.atan2(b, a)),
        }
    elif mode == "affine":
        if n_pts < 3:
            raise ValueError("Mindestens 3 Passpunkte für Affine-Fit erforderlich.")
        mat = np.zeros((2 * n_pts, 6), dtype=np.float64)
        rhs = np.zeros(2 * n_pts, dtype=np.float64)
        for i in range(n_pts):
            mat[2 * i] = [xs[i], zs[i], 1.0, 0.0, 0.0, 0.0]
            rhs[2 * i] = es[i]
            mat[2 * i + 1] = [0.0, 0.0, 0.0, xs[i], zs[i], 1.0]
            rhs[2 * i + 1] = ns[i]
        params, *_ = np.linalg.lstsq(mat, rhs, rcond=None)
        a, b, t_e, c, d, t_n = (float(v) for v in params)
        sx = math.hypot(a, c)
        sz = math.hypot(b, d)
        transform = {
            "mode": "affine",
            "a": a,
            "b": b,
            "c": c,
            "d": d,
            "tE": t_e,
            "tN": t_n,
            "scale": 0.5 * (sx + sz),
            "scaleX": sx,
            "scaleZ": sz,
            "rotationDeg": math.degrees(math.atan2(c, a)),
        }
    else:
        raise ValueError(f"Unbekannter transformMode: {mode!r}")

    residuals: list[dict[str, Any]] = []
    sq_sum = 0.0
    for g in gcps:
        pe, pn = apply_transform(transform, float(g["x"]), float(g["z"]))
        de = float(pe - g["e"])
        dn = float(pn - g["n"])
        dist = math.hypot(de, dn)
        sq_sum += dist * dist
        residuals.append(
            {
                "id": g.get("id", "?"),
                "dE": de,
                "dN": dn,
                "dist": dist,
            }
        )
    rmse = math.sqrt(sq_sum / max(1, n_pts))
    return transform, residuals, rmse


def apply_transform(tr: dict[str, Any], x: float | np.ndarray, z: float | np.ndarray):
    e = tr["a"] * x + tr["b"] * z + tr["tE"]
    n = tr["c"] * x + tr["d"] * z + tr["tN"]
    return e, n


def invert_transform(tr: dict[str, Any], e: float | np.ndarray, n: float | np.ndarray):
    det = tr["a"] * tr["d"] - tr["b"] * tr["c"]
    de = e - tr["tE"]
    dn = n - tr["tN"]
    x = (tr["d"] * de - tr["b"] * dn) / det
    z = (-tr["c"] * de + tr["a"] * dn) / det
    return x, z


# ---------------------------------------------------------------------------
# Reiner Python GeoTIFF-LZW-Decoder (Float32, Strip-basiert, Predictor=1)
# ---------------------------------------------------------------------------
def decode_lzw_tiff(data: bytes) -> bytes:
    out = bytearray()
    bit_pos = 0
    total_bits = len(data) * 8
    code_size = 9
    next_code = 258
    table: list[bytes] = [bytes([i]) for i in range(256)] + [b"", b""]
    n_bytes = len(data)

    old_entry: bytes | None = None
    while bit_pos + code_size <= total_bits:
        byte_idx = bit_pos >> 3
        bit_off = bit_pos & 7
        val = data[byte_idx] << 16
        if byte_idx + 1 < n_bytes:
            val |= data[byte_idx + 1] << 8
        if byte_idx + 2 < n_bytes:
            val |= data[byte_idx + 2]
        code = (val >> (24 - bit_off - code_size)) & ((1 << code_size) - 1)
        bit_pos += code_size

        if code == 257:  # EOI
            break
        if code == 256:  # Clear
            table = [bytes([i]) for i in range(256)] + [b"", b""]
            code_size = 9
            next_code = 258
            old_entry = None
            continue

        if code < len(table):
            entry = table[code]
        elif code == len(table) and old_entry is not None:
            entry = old_entry + old_entry[:1]
        else:
            raise ValueError(f"Ungültiger LZW-Code {code} (Tabellengröße {len(table)})")

        out.extend(entry)
        if old_entry is not None:
            table.append(old_entry + entry[:1])
            next_code += 1
            if next_code == 511:
                code_size = 10
            elif next_code == 1023:
                code_size = 11
            elif next_code == 2047:
                code_size = 12
        old_entry = entry

    return bytes(out)


def read_geotiff_float32(path: Path) -> tuple[np.ndarray, float, float, float, float, float | None]:
    raw = path.read_bytes()
    if raw[:2] == b"II":
        endian = "<"
    elif raw[:2] == b"MM":
        endian = ">"
    else:
        raise ValueError(f"Keine gültige TIFF-Datei: {path}")

    magic, ifd_off = struct.unpack(endian + "HI", raw[2:8])
    if magic != 42:
        raise ValueError(f"Nicht unterstütztes TIFF-Magic {magic} in {path}")

    num_entries = struct.unpack(endian + "H", raw[ifd_off : ifd_off + 2])[0]
    type_size = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8}
    type_fmt = {1: "B", 3: "H", 4: "I", 6: "b", 8: "h", 9: "i", 11: "f", 12: "d"}

    tags: dict[int, Any] = {}
    pos = ifd_off + 2
    for _ in range(num_entries):
        tag, typ, cnt, val_off = struct.unpack(endian + "HHII", raw[pos : pos + 12])
        pos += 12
        sz = type_size.get(typ, 1) * cnt
        vb = raw[pos - 4 : pos - 4 + sz] if sz <= 4 else raw[val_off : val_off + sz]
        if typ == 2:
            tags[tag] = vb.decode("ascii", "ignore").rstrip("\x00")
        elif typ in type_fmt:
            vals = struct.unpack(endian + type_fmt[typ] * cnt, vb)
            tags[tag] = vals[0] if cnt == 1 else vals

    if 322 in tags or 324 in tags:
        raise ValueError(f"Tiled GeoTIFF wird nicht unterstützt: {path}")

    w = int(tags[256])
    h = int(tags[257])
    bits = tags.get(258, 32)
    comp = int(tags.get(259, 1))
    predictor = int(tags.get(317, 1))
    sample_fmt = int(tags.get(339, 3))

    if bits != 32 or sample_fmt != 3:
        raise ValueError(f"Erwarte IEEE Float32 GeoTIFF (bits={bits}, fmt={sample_fmt}): {path}")
    if predictor != 1:
        raise ValueError(f"TIFF Predictor={predictor} wird nicht unterstützt: {path}")

    offsets = tags[273]
    counts = tags[279]
    if isinstance(offsets, int):
        offsets = (offsets,)
    if isinstance(counts, int):
        counts = (counts,)

    chunks: list[bytes] = []
    for off, cnt in zip(offsets, counts):
        chunk = raw[off : off + cnt]
        if comp == 1:
            chunks.append(chunk)
        elif comp == 5:
            chunks.append(decode_lzw_tiff(chunk))
        else:
            raise ValueError(f"Nicht unterstützte TIFF-Kompression {comp} in {path}")

    arr = np.frombuffer(b"".join(chunks), dtype=endian + "f4").copy().reshape((h, w))
    scale = tags.get(33550, (1.0, 1.0, 0.0))
    tie = tags.get(33922, (0.0, 0.0, 0.0, 0.0, 0.0, 0.0))
    nodata_str = tags.get(42113)
    nodata: float | None = None
    if nodata_str is not None:
        try:
            nodata = float(str(nodata_str).strip())
        except ValueError:
            nodata = None

    return arr, float(tie[3]), float(tie[4]), float(scale[0]), float(scale[1]), nodata


# ---------------------------------------------------------------------------
# Download & Caching von NRW DGM1 Kacheln
# ---------------------------------------------------------------------------
def load_nrw_index(cache_dir: Path) -> dict[tuple[int, int], str]:
    cache_dir.mkdir(parents=True, exist_ok=True)
    idx_path = cache_dir / "index.json"
    if not idx_path.exists():
        print(f"Lade NRW DGM1 Index: {NRW_DGM1_INDEX_URL} ...")
        data = urllib.request.urlopen(NRW_DGM1_INDEX_URL, timeout=60).read()
        idx_path.write_bytes(data)
    else:
        data = idx_path.read_bytes()

    parsed = json.loads(data)
    pat = re.compile(r"_32_(\d+)_(\d+)_1_nw")
    tile_map: dict[tuple[int, int], str] = {}
    for ds in parsed.get("datasets", []):
        for f in ds.get("files", []):
            name = f.get("name", "")
            m = pat.search(name)
            if m:
                key = (int(m.group(1)), int(m.group(2)))
                tile_map[key] = name
    return tile_map


def ensure_tiles(
    needed: list[tuple[int, int]], cache_dir: Path
) -> list[tuple[tuple[int, int], Path]]:
    tile_map = load_nrw_index(cache_dir)
    result: list[tuple[tuple[int, int], Path]] = []
    for key in sorted(needed):
        if key not in tile_map:
            raise FileNotFoundError(
                f"NRW DGM1-Kachel {key[0]}_{key[1]} nicht im opengeodata-Index gefunden."
            )
        fname = tile_map[key]
        fpath = cache_dir / fname
        if not fpath.exists():
            url = NRW_DGM1_BASE_URL + fname
            print(f"Lade Kachel {fname} ...")
            fpath.write_bytes(urllib.request.urlopen(url, timeout=120).read())
        else:
            print(f"Cache-Hit: {fname}")
        result.append((key, fpath))
    return result


# ---------------------------------------------------------------------------
# Reines Python PNG (RGB uint8) + einfache Zeichenprimitiven
# ---------------------------------------------------------------------------
def write_png_rgb(path: Path, img: np.ndarray) -> None:
    h, w, c = img.shape
    assert c == 3 and img.dtype == np.uint8
    raw_rows = bytearray()
    for r in range(h):
        raw_rows.append(0)  # Filter type None
        raw_rows.extend(img[r].tobytes())
    compressed = zlib.compress(bytes(raw_rows), level=6)

    def chunk(tag: bytes, payload: bytes) -> bytes:
        return (
            struct.pack(">I", len(payload))
            + tag
            + payload
            + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", compressed) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def _draw_segment(
    img: np.ndarray,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    color: tuple[int, int, int],
    thickness: int = 1,
) -> None:
    h, w, _ = img.shape
    steps = max(1, int(math.ceil(max(abs(x1 - x0), abs(y1 - y0)))))
    ts = np.linspace(0.0, 1.0, steps + 1)
    xs = np.round(x0 + (x1 - x0) * ts).astype(np.int32)
    ys = np.round(y0 + (y1 - y0) * ts).astype(np.int32)
    rad = max(0, thickness // 2)
    for dy in range(-rad, rad + 1):
        for dx in range(-rad, rad + 1):
            px = xs + dx
            py = ys + dy
            mask = (px >= 0) & (px < w) & (py >= 0) & (py < h)
            img[py[mask], px[mask]] = color


def _draw_polyline(
    img: np.ndarray,
    pts: list[tuple[float, float]],
    color: tuple[int, int, int],
    closed: bool = False,
    thickness: int = 1,
) -> None:
    if len(pts) < 2:
        return
    count = len(pts) if closed else len(pts) - 1
    for i in range(count):
        a = pts[i]
        b = pts[(i + 1) % len(pts)]
        _draw_segment(img, a[0], a[1], b[0], b[1], color, thickness)


def _draw_oval_track(
    img: np.ndarray,
    to_px,
    cx: float,
    cz: float,
    straight_half_len: float,
    radius: float,
    half_width: float,
    color: tuple[int, int, int],
    east_curve_scale: float = 1.0,
) -> None:
    for r_off in (-half_width, half_width):
        r = radius + r_off
        pts: list[tuple[float, float]] = []
        # Bottom straight
        pts.append(to_px(cx - straight_half_len, cz + r))
        pts.append(to_px(cx + straight_half_len, cz + r))
        # East arc
        for k in range(1, 33):
            a = math.pi / 2.0 - (k / 32.0) * math.pi
            pts.append(
                to_px(cx + straight_half_len + math.cos(a) * r * east_curve_scale, cz + math.sin(a) * r)
            )
        # Top straight
        pts.append(to_px(cx - straight_half_len, cz - r))
        # West arc
        for k in range(1, 32):
            a = -math.pi / 2.0 - (k / 32.0) * math.pi
            pts.append(to_px(cx - straight_half_len + math.cos(a) * r, cz + math.sin(a) * r))
        _draw_polyline(img, pts, color, closed=True, thickness=2 if half_width > 4 else 1)


def _draw_ellipse_outline(
    img: np.ndarray,
    to_px,
    cx: float,
    cz: float,
    rx: float,
    rz: float,
    rot: float,
    color: tuple[int, int, int],
    thickness: int = 1,
) -> None:
    cos_r = math.cos(rot)
    sin_r = math.sin(rot)
    pts: list[tuple[float, float]] = []
    for k in range(36):
        a = (k / 36.0) * 2.0 * math.pi
        lx = math.cos(a) * rx
        lz = math.sin(a) * rz
        wx = cx + lx * cos_r - lz * sin_r
        wz = cz + lx * sin_r + lz * cos_r
        pts.append(to_px(wx, wz))
    _draw_polyline(img, pts, color, closed=True, thickness=thickness)


def _draw_cross(
    img: np.ndarray, px: float, py: float, color: tuple[int, int, int], size: int = 8
) -> None:
    _draw_segment(img, px - size, py, px + size, py, color, 2)
    _draw_segment(img, px, py - size, px, py + size, color, 2)
    # Small white halo box for legibility
    h, w, _ = img.shape
    ix, iy = int(round(px)), int(round(py))
    for d in (-size - 1, size + 1):
        if 0 <= ix + d < w and 0 <= iy < h:
            img[iy, ix + d] = (255, 255, 255)
        if 0 <= ix < w and 0 <= iy + d < h:
            img[iy + d, ix] = (255, 255, 255)


def render_overlay_png(
    out_path: Path,
    raw_elev: np.ndarray,
    min_x: float,
    max_x: float,
    min_z: float,
    max_z: float,
    course: dict[str, Any],
    gcps: list[dict[str, Any]],
) -> None:
    rows, cols = raw_elev.shape
    step_x = (max_x - min_x) / max(1, cols - 1)
    step_z = (max_z - min_z) / max(1, rows - 1)

    # Hillshade from NW (azimuth 315°, altitude 35°)
    gy, gx = np.gradient(raw_elev, step_z, step_x)
    az = math.radians(315.0)
    alt = math.radians(35.0)
    lx = -math.sin(az) * math.cos(alt)
    ly = math.cos(az) * math.cos(alt)
    lz = math.sin(alt)
    inv_len = 1.0 / np.sqrt(gx * gx + gy * gy + 1.0)
    # Exaggerate slope slightly so subtle park embankments stand out clearly
    exag = 3.0
    nx = -gx * exag
    ny = -gy * exag
    nz = np.ones_like(raw_elev)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
    shade = np.clip((nx * lx + ny * ly + nz * lz) / nlen, 0.15, 1.0)
    _ = inv_len

    # Hypsometric ramp (robust p2..p98)
    lo = float(np.percentile(raw_elev, 2))
    hi = float(np.percentile(raw_elev, 98))
    span = max(0.5, hi - lo)
    t = np.clip((raw_elev - lo) / span, 0.0, 1.0)

    # Blue-slate low -> sage mid -> warm ochre high
    r_ch = np.interp(t, [0.0, 0.35, 0.7, 1.0], [70, 118, 178, 212])
    g_ch = np.interp(t, [0.0, 0.35, 0.7, 1.0], [108, 148, 166, 152])
    b_ch = np.interp(t, [0.0, 0.35, 0.7, 1.0], [146, 118, 112, 116])

    rgb = np.stack([r_ch * shade, g_ch * shade, b_ch * shade], axis=-1)

    # 1m minor and 5m major contour lines
    c1 = np.floor(raw_elev).astype(np.int32)
    minor = np.zeros_like(c1, dtype=bool)
    minor[:, 1:] |= c1[:, 1:] != c1[:, :-1]
    minor[1:, :] |= c1[1:, :] != c1[:-1, :]
    c5 = np.floor(raw_elev / 5.0).astype(np.int32)
    major = np.zeros_like(c5, dtype=bool)
    major[:, 1:] |= c5[:, 1:] != c5[:, :-1]
    major[1:, :] |= c5[1:, :] != c5[:-1, :]
    rgb[minor] = rgb[minor] * 0.74
    rgb[major] = rgb[major] * 0.42

    img = np.clip(rgb, 0, 255).astype(np.uint8)

    def to_px(wx: float, wz: float) -> tuple[float, float]:
        return ((wx - min_x) / (max_x - min_x) * (cols - 1), (wz - min_z) / (max_z - min_z) * (rows - 1))

    env = course.get("environment", {})
    bounds = env.get("bounds")
    if bounds:
        bpts = [
            to_px(bounds["minX"], bounds["minZ"]),
            to_px(bounds["maxX"], bounds["minZ"]),
            to_px(bounds["maxX"], bounds["maxZ"]),
            to_px(bounds["minX"], bounds["maxZ"]),
        ]
        _draw_polyline(img, bpts, (200, 200, 200), closed=True, thickness=1)

    # Tracks
    rt = env.get("raceTrack") or course.get("raceTrack")
    if rt:
        _draw_oval_track(
            img,
            to_px,
            rt["centerX"],
            rt["centerZ"],
            rt["straightHalfLen"],
            rt["radius"],
            rt["halfWidth"],
            (255, 255, 255),
        )
    ot = env.get("outerTrack")
    if ot:
        _draw_oval_track(
            img,
            to_px,
            ot["centerX"],
            ot["centerZ"],
            ot["straightHalfLen"],
            ot["radius"],
            ot["halfWidth"],
            (255, 225, 90),
            east_curve_scale=float(ot.get("eastCurveScale", 1.0)),
        )

    # Shared zones
    for sz in course.get("sharedZones", []):
        contour = sz.get("contour", [])
        if len(contour) < 3:
            continue
        pts = [to_px(p["x"], p["z"]) for p in contour]
        surf = sz.get("surface", "")
        if surf == "water":
            _draw_polyline(img, pts, (0, 235, 255), closed=True, thickness=2)
        elif surf == "green":
            _draw_polyline(img, pts, (60, 255, 95), closed=True, thickness=2)
        elif surf == "bunker":
            _draw_polyline(img, pts, (255, 230, 80), closed=True, thickness=1)
        elif surf == "driving_range":
            _draw_polyline(img, pts, (180, 255, 160), closed=True, thickness=1)
        elif surf == "fairway":
            _draw_polyline(img, pts, (120, 230, 120), closed=True, thickness=1)

    # Holes
    for hole in course.get("holes", []):
        fp = hole.get("fairwayPath", [])
        if len(fp) >= 2:
            _draw_polyline(img, [to_px(p["x"], p["z"]) for p in fp], (125, 245, 125), thickness=2)
        for fc in hole.get("fairwayContours", []):
            if len(fc) >= 3:
                _draw_polyline(img, [to_px(p["x"], p["z"]) for p in fc], (125, 245, 125), closed=True, thickness=1)
        for w in hole.get("water", []):
            if w.get("contour"):
                _draw_polyline(
                    img, [to_px(p["x"], p["z"]) for p in w["contour"]], (0, 235, 255), closed=True, thickness=2
                )
            else:
                _draw_ellipse_outline(
                    img, to_px, w["x"], w["z"], w["rx"], w["rz"], w.get("rotation", 0.0), (0, 235, 255), 2
                )
        for b in hole.get("bunkers", []):
            if b.get("contour"):
                _draw_polyline(
                    img, [to_px(p["x"], p["z"]) for p in b["contour"]], (255, 230, 80), closed=True, thickness=1
                )
            else:
                _draw_ellipse_outline(
                    img, to_px, b["x"], b["z"], b["rx"], b["rz"], b.get("rotation", 0.0), (255, 230, 80), 1
                )
        g = hole["green"]
        if g.get("contour"):
            _draw_polyline(
                img, [to_px(p["x"], p["z"]) for p in g["contour"]], (40, 255, 95), closed=True, thickness=2
            )
        else:
            _draw_ellipse_outline(
                img, to_px, g["x"], g["z"], g["rx"], g["rz"], g.get("rotation", 0.0), (40, 255, 95), 2
            )
        for tee_key in ("teeMen", "teeWomen"):
            tee = hole.get(tee_key)
            if tee:
                px, py = to_px(tee["x"], tee["z"])
                _draw_segment(img, px - 2, py, px + 2, py, (255, 255, 255), 2)

    # Structures
    for st in course.get("structures", []):
        px, py = to_px(st["x"], st["z"])
        _draw_cross(img, px, py, (255, 145, 25), size=4)

    # GCPs (on top, bold red)
    for g in gcps:
        px, py = to_px(float(g["x"]), float(g["z"]))
        _draw_cross(img, px, py, (255, 30, 30), size=9)

    write_png_rgb(out_path, img)


# ---------------------------------------------------------------------------
# Hauptablauf
# ---------------------------------------------------------------------------
def main() -> int:
    parser = argparse.ArgumentParser(description="Importiere NRW-DGM1 GeoTIFFs als golf-core Heightmap.")
    parser.add_argument("config", type=Path, help="Pfad zur GCP-Konfigurationsdatei (z. B. tools/dgm1/dortmund.gcp.json)")
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache/dgm1"), help="Cache-Verzeichnis für GeoTIFFs")
    args = parser.parse_args()

    repo_root = Path.cwd()
    cfg = json.loads(args.config.read_text(encoding="utf-8"))
    course_path = repo_root / cfg["courseJson"]
    course = json.loads(course_path.read_text(encoding="utf-8"))
    env = course.get("environment", {})
    bounds = env["bounds"]
    base_elev = float(env.get("baseElevation", 0.0))

    # GCPs normalisieren (e/n direkt oder WGS84 lat/lon konvertieren)
    gcps: list[dict[str, Any]] = []
    for raw_g in cfg["gcps"]:
        g = dict(raw_g)
        if "e" not in g or "n" not in g:
            e, n = wgs84_to_utm32n(float(g["lat"]), float(g["lon"]))
            g["e"], g["n"] = e, n
        gcps.append(g)

    mode = cfg.get("transformMode", "similarity")
    transform, residuals, rmse = fit_transform(gcps, mode=mode)
    print(f"\n=== Transformationsfit ({mode}) für '{course['id']}' ===")
    print(f"  scale       = {transform['scale']:.5f}")
    if mode == "affine":
        print(f"  scaleX/Z    = {transform['scaleX']:.5f} / {transform['scaleZ']:.5f}")
    print(f"  rotationDeg = {transform['rotationDeg']:.3f}° (+x nördlich von Ost)")
    print(f"  origin(0,0) = E {transform['tE']:.2f}, N {transform['tN']:.2f}")
    print(f"  RMSE        = {rmse:.3f} m")
    for r in residuals:
        print(f"    GCP {r['id']:20s}: dE={r['dE']:+6.2f} m, dN={r['dN']:+6.2f} m, dist={r['dist']:5.2f} m")

    pad = float(cfg.get("paddingMeters", 140.0))
    res_m = float(cfg.get("resolutionMeters", 2.0))
    smooth_sigma_m = float(cfg.get("smoothSigmaMeters", 1.6))

    min_x = float(bounds["minX"]) - pad
    max_x = float(bounds["maxX"]) + pad
    min_z = float(bounds["minZ"]) - pad
    max_z = float(bounds["maxZ"]) + pad

    # 4 Ecken nach UTM transformieren -> benötigte 1×1-km-Kacheln bestimmen
    corners_utm = [
        apply_transform(transform, cx, cz)
        for cx in (min_x, max_x)
        for cz in (min_z, max_z)
    ]
    safety = 25.0
    min_e = min(c[0] for c in corners_utm) - safety
    max_e = max(c[0] for c in corners_utm) + safety
    min_n = min(c[1] for c in corners_utm) - safety
    max_n = max(c[1] for c in corners_utm) + safety

    e_km_min = int(math.floor(min_e / 1000.0))
    e_km_max = int(math.floor(max_e / 1000.0))
    n_km_min = int(math.floor(min_n / 1000.0))
    n_km_max = int(math.floor(max_n / 1000.0))
    needed_tiles = [
        (ek, nk)
        for ek in range(e_km_min, e_km_max + 1)
        for nk in range(n_km_min, n_km_max + 1)
    ]
    print(f"\nBenötigte NRW DGM1-Kacheln ({len(needed_tiles)}): {[f'{e}_{n}' for e, n in needed_tiles]}")

    tile_files = ensure_tiles(needed_tiles, args.cache_dir)

    # 1-m-Mosaik aufbauen (Row 0 = originN, Col 0 = originE)
    mosaic_w = (e_km_max - e_km_min + 1) * 1000
    mosaic_h = (n_km_max - n_km_min + 1) * 1000
    origin_e = e_km_min * 1000.0
    origin_n = (n_km_max + 1) * 1000.0
    mosaic = np.full((mosaic_h, mosaic_w), np.nan, dtype=np.float32)

    for (ek, nk), fpath in tile_files:
        arr, tie_e, tie_n, sx, sy, nodata = read_geotiff_float32(fpath)
        if abs(sx - 1.0) > 1e-6 or abs(sy - 1.0) > 1e-6:
            raise ValueError(f"Unerwartete Pixelweite ({sx}, {sy}) in {fpath}")
        if nodata is not None:
            arr = np.where(np.isclose(arr, nodata, atol=1.0) | (arr < -1000.0), np.nan, arr)
        else:
            arr = np.where(arr < -1000.0, np.nan, arr)
        col0 = int(round(tie_e - origin_e))
        row0 = int(round(origin_n - tie_n))
        mosaic[row0 : row0 + arr.shape[0], col0 : col0 + arr.shape[1]] = arr

    # GCP-Höhencheck gegen Roh-DGM1
    print("\nHöhencheck an Passpunkten (DGM1 vs. TIM-online):")
    for g in gcps:
        mc = int(round(float(g["e"]) - origin_e))
        mr = int(round(origin_n - float(g["n"])))
        dgm_h = float(mosaic[mr, mc])
        ref_str = f" vs. TIM={float(g['nhn']):.2f} m (diff={dgm_h - float(g['nhn']):+.2f} m)" if "nhn" in g else ""
        print(f"  {g.get('id', '?'):20s}: DGM1={dgm_h:.2f} m ü. NHN{ref_str}")

    # NoData-Lücken im Mosaik (falls vorhanden) per Nearest-Valid füllen
    invalid = ~np.isfinite(mosaic)
    if np.any(invalid):
        print(f"Fülle {int(invalid.sum())} NoData-Pixel per Nearest-Neighbor ...")
        _, idx = distance_transform_edt(invalid, return_distances=True, return_indices=True)
        mosaic[invalid] = mosaic[tuple(idx[:, invalid])]

    # Bilineares Resampling ins Kurs-Raster
    cols = int(round((max_x - min_x) / res_m)) + 1
    rows = int(round((max_z - min_z) / res_m)) + 1
    xs = np.linspace(min_x, max_x, cols)
    zs = np.linspace(min_z, max_z, rows)
    gx, gz = np.meshgrid(xs, zs)
    ue, un = apply_transform(transform, gx, gz)
    m_cols = ue - origin_e
    m_rows = origin_n - un

    sampled = map_coordinates(mosaic, [m_rows, m_cols], order=1, mode="nearest").astype(np.float32)

    # Leichte Gauß-Glättung gegen Laserscan-Rauschen
    sigma_px = max(0.0, smooth_sigma_m / res_m)
    if sigma_px > 0.0:
        smoothed = gaussian_filter(sampled, sigma=sigma_px)
    else:
        smoothed = sampled.copy()

    # Referenzhöhe (ü. NHN): explizit oder Median innerhalb der spielbaren Bounds
    in_bounds = (
        (gx >= float(bounds["minX"]))
        & (gx <= float(bounds["maxX"]))
        & (gz >= float(bounds["minZ"]))
        & (gz <= float(bounds["maxZ"]))
    )
    if "refElevationNhn" in cfg and cfg["refElevationNhn"] is not None:
        ref_nhn = float(cfg["refElevationNhn"])
    else:
        ref_nhn = round(float(np.median(smoothed[in_bounds])) * 20.0) / 20.0

    raw_in_min = float(smoothed[in_bounds].min())
    raw_in_max = float(smoothed[in_bounds].max())
    print(
        f"\nKurs-Höhen (innerhalb bounds): min={raw_in_min:.2f} m, max={raw_in_max:.2f} m, "
        f"span={raw_in_max - raw_in_min:.2f} m, refElevationNhn={ref_nhn:.2f} m ü. NHN"
    )

    rel_y = (smoothed - ref_nhn) + base_elev

    # Äußeres Rand-Feathering (105..140 m außerhalb bounds -> nahtlos zu baseElevation)
    dx_out = np.maximum(0.0, np.maximum(float(bounds["minX"]) - gx, gx - float(bounds["maxX"])))
    dz_out = np.maximum(0.0, np.maximum(float(bounds["minZ"]) - gz, gz - float(bounds["maxZ"])))
    d_out = np.hypot(dx_out, dz_out)
    feather_start = max(0.0, pad - 35.0)
    t_f = np.clip((d_out - feather_start) / max(1e-3, pad - feather_start), 0.0, 1.0)
    w_f = t_f * t_f * (3.0 - 2.0 * t_f)
    rel_y = rel_y * (1.0 - w_f) + base_elev * w_f

    # Quantisierung mit 2D-Prädiktor + Zigzag-LEB128-Varint + Base64
    min_y = math.floor(float(rel_y.min()) * 100.0) / 100.0
    max_y = float(rel_y.max())
    span_y = max(1e-3, max_y - min_y)
    scale_y = float(cfg.get("quantizationMeters", 0.01))
    if span_y / scale_y > 65535.0:
        scale_y = span_y / 65535.0
    q = np.round((rel_y - min_y) / scale_y).astype(np.int32)
    pred = np.zeros_like(q)
    pred[0, 1:] = q[0, :-1]
    pred[1:, 0] = q[:-1, 0]
    pred[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    res = q - pred
    zz = np.where(res >= 0, res * 2, (-res) * 2 - 1).ravel()
    varint_buf = bytearray()
    for v in zz.tolist():
        while v >= 0x80:
            varint_buf.append((v & 0x7F) | 0x80)
            v >>= 7
        varint_buf.append(v)
    encoded_bytes = bytes(varint_buf)
    data_b64 = base64.b64encode(encoded_bytes).decode("ascii")

    out_json_path = repo_root / cfg["outputHeightmap"]
    out_json_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "minX": min_x,
        "maxX": max_x,
        "minZ": min_z,
        "maxZ": max_z,
        "cols": cols,
        "rows": rows,
        "minY": min_y,
        "scaleY": round(scale_y, 7),
        "refElevationNhn": ref_nhn,
        "resolutionM": res_m,
        "source": f"Geobasis NRW DGM1 (dl-zero-de/2.0), Kacheln: {', '.join(f'{e}_{n}' for e, n in needed_tiles)}",
        "encoding": "pred2d-varint",
        "dataBase64": data_b64,
    }
    out_json_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    raw_bytes = len(encoded_bytes)
    gz_bytes = len(zlib.compress(encoded_bytes, level=9))
    print(
        f"Exportiert: {out_json_path} ({cols}x{rows}, pred2d-varint, minY={min_y:.2f} m, scaleY={scale_y:.5f} m, "
        f"raw={raw_bytes / 1024:.1f} KB, zlib={gz_bytes / 1024:.1f} KB, json={out_json_path.stat().st_size / 1024:.1f} KB)"
    )

    # Kontroll-PNG in 1 m/px Auflösung rendern (ungefiedertes Relief + Kurs-Overlay)
    ov_res = 1.0
    ov_cols = int(round((max_x - min_x) / ov_res)) + 1
    ov_rows = int(round((max_z - min_z) / ov_res)) + 1
    ov_xs = np.linspace(min_x, max_x, ov_cols)
    ov_zs = np.linspace(min_z, max_z, ov_rows)
    ogx, ogz = np.meshgrid(ov_xs, ov_zs)
    oue, oun = apply_transform(transform, ogx, ogz)
    ov_elev = map_coordinates(mosaic, [origin_n - oun, oue - origin_e], order=1, mode="nearest").astype(np.float32)

    out_png_path = repo_root / cfg.get("outputOverlay", f"tools/dgm1/out/{course['id']}_overlay.png")
    render_overlay_png(out_png_path, ov_elev, min_x, max_x, min_z, max_z, course, gcps)
    print(f"Overlay-PNG: {out_png_path} ({ov_cols}x{ov_rows} px)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
