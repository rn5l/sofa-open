#!/usr/bin/env python3
"""Rebuild Castrop from the editor's 2346 x 1728 satellite reference.

Requires numpy and opencv-python. Run from the repository root with
python3 tools/refine_castrop_course.py. This replaces the traced geometry.
Use --check to compare without writing the course, or --inspect to view
current editor changes without regenerating the geometry. The inspection sheets
are always written to tools/dgm1/out/castrop/.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import cv2 as cv
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
COURSE = ROOT / 'packages/golf-core/src/course/castrop.course.json'
OUT = ROOT / 'tools/dgm1/out/castrop'
SC = 55 / 69
CX, CY = 1173, 864

# Pixel coordinates (east, south). Each entry has a line of play ending at
# the cup, a list of separate mowing outlines, and one seed per sand trap.
# The opening point determines direction, not distance. Short approaches
# are deliberately disconnected from the tees, especially across roads.
TRACES = {
    'A1': (
        '1025,475 1066,355 1098,270',
        ['1055,355 1058,319 1074,283 1086,279 1088,291 1094,314 1084,363 1075,375 1061,371'],
        '1109,296'),
    'A2': (
        '1132,187 1268,276 1354,336 1360,403 1358,530',
        ['1253,275 1261,259 1282,265 1334,296 1366,322 1380,347 1385,395 1379,417 1358,429 1340,416 1337,374 1323,338 1290,308',
         '1333,480 1338,469 1354,467 1364,473 1361,489 1348,497 1336,492'],
        '1338,514'),
    'A3': (
        '1395,591 1614,645 1770,662 1910,626 2007,711',
        ['1588,650 1603,633 1638,644 1680,652 1767,648 1812,644 1873,622 1919,612 1940,620 1966,649 1988,704 1972,724 1941,713 1914,660 1890,652 1827,678 1776,687 1695,694 1645,685 1598,669'],
        '1871,669 1895,670 1914,677 2004,682 2023,725'),
    'A4': (
        '2152,892 2140,734 2044,561 2035,489',
        ['2035,506 2048,499 2059,527 2073,554 2089,582 2107,616 2120,651 2144,708 2143,738 2131,757 2115,744 2106,704 2088,658 2061,613 2040,561'],
        '2025,514 2097,692'),
    'A5': (
        '1850,489 1719,476 1546,416 1478,420',
        ['1491,419 1523,406 1564,411 1619,426 1678,443 1729,457 1738,479 1726,487 1653,479 1604,464 1556,452 1516,441 1495,432'],
        '1471,441'),
    'A6': (
        '1401,323 1584,366 1734,410 1827,437',
        ['1544,361 1555,347 1599,354 1664,371 1716,383 1767,401 1781,417 1771,434 1744,434 1681,417 1621,400 1572,389 1548,380'],
        '1797,430 1817,404'),
    'A7': (
        '1741,342 1554,290 1392,239 1234,165 1148,133',
        ['1160,133 1179,142 1207,136 1244,150 1325,186 1391,209 1456,240 1515,269 1582,278 1594,294 1587,308 1550,307 1493,288 1435,286 1392,265 1334,243 1291,223 1235,184 1180,157 1161,148'],
        '1124,131 1190,120 1229,195 1256,211 1440,227 1470,234 1500,247 1530,261 1555,263 1394,286 1492,302'),
    'A8': (
        '1312,130 1206,85 1148,53',
        ['1158,63 1177,57 1216,74 1244,90 1241,105 1210,94 1171,82'],
        '1176,46'),
    'A9': (
        '1057,124 1016,321 975,445 928,500',
        ['1016,227 1028,212 1045,215 1050,229 1041,264 1030,343 1014,379 984,456 971,479 952,480 943,462 950,434 978,394 992,342 1001,275'],
        '949,508'),
    'B1': (
        '922,575 1060,717 1199,836 1286,899',
        ['977,633 986,620 1007,624 1062,666 1117,720 1167,763 1221,807 1215,843 1226,864 1240,862 1249,844 1264,835 1271,850 1268,867 1252,877 1234,885 1206,871 1180,848 1122,804 1090,773 1070,735 1023,705'],
        '1045,729 1109,799 1232,836 1252,896 1292,870'),
    'B2': (
        '1480,936 1610,963 1696,965',
        ['1569,968 1582,946 1625,944 1654,951 1667,973 1653,990 1594,987 1573,982'],
        '1680,948 1724,966 1688,987'),
    'B3': (
        '1530,886 1702,850 1871,828 2020,885 2073,913',
        ['1684,856 1719,842 1754,818 1811,816 1882,819 1927,827 1976,851 2044,873 2042,897 2011,905 1973,888 1939,861 1914,865 1868,841 1837,852 1740,862 1689,866'],
        '1823,875 1856,853 1880,869 1940,871 2039,908 2068,890 2086,886'),
    'B4': (
        '2215,1074 2209,979 2222,922',
        ['2199,1047 2197,1000 2194,959 2207,953 2222,955 2226,976 2217,1022 2220,1045'],
        '2204,943 2239,949'),
    'B5': (
        '2077,855 2011,792 1943,782',
        ['1970,795 1986,786 2028,799 2050,816 2041,831 2010,824 1982,811'],
        '1964,773'),
    'B6': (
        '1923,743 1745,751 1642,743 1500,673 1368,627',
        ['1381,636 1419,637 1461,640 1526,667 1598,706 1683,730 1748,734 1792,732 1803,749 1790,764 1718,767 1655,765 1616,749 1553,722 1490,691 1443,670 1399,656'],
        '1395,622 1364,657'),
    'B7': (
        '1209,548 1237,413 1237,338',
        ['1216,401 1225,380 1234,373 1242,379 1261,386 1264,410 1249,427 1224,422'],
        '1219,359 1254,359'),
    'B8': (
        '1130,373 1198,580 1243,709 1320,804',
        ['1163,535 1171,515 1187,514 1196,533 1207,571 1202,598 1181,605 1170,581',
         '1190,627 1203,612 1224,620 1246,653 1257,677 1260,708 1274,735 1303,750 1314,767 1298,783 1274,782 1240,751 1227,709 1199,665'],
        '1271,706 1300,793 1292,815'),
    'B9': (
        '1228,801 1134,680 1106,594 998,560',
        ['1040,516 1054,507 1090,522 1121,554 1142,589 1134,610 1104,620 1092,578 1070,544 1048,536'],
        '1024,559 1061,568 1117,709'),
    'C1': (
        '505,814 396,958 320,1016 277,1046 187,1091',
        ['207,1074 219,1055 263,1033 317,1016 335,1000 344,977 376,947 405,918 427,918 436,930 409,964 375,999 333,1026 286,1064 247,1074 214,1086'],
        '321,996 243,1087 205,1104'),
    'C2': (
        '135,1198 321,1218 408,1230 541,1191',
        ['257,1211 273,1197 347,1200 390,1206 420,1228 411,1248 389,1254 324,1240 279,1232',
         '460,1219 469,1199 493,1197 506,1212 500,1231 476,1237'],
        '446,1252 509,1181 528,1209'),
    'C3': (
        '597,1214 450,1311 365,1341 356,1452 383,1535',
        ['492,1271 504,1289 470,1322 439,1345 392,1341 368,1354 371,1399 366,1438 381,1485 372,1505 345,1494 339,1451 346,1380 337,1344 351,1324 397,1310 442,1293'],
        '379,1362 399,1364 396,1489 366,1522'),
    'C4': (
        '245,1523 314,1582 358,1652',
        ['303,1579 318,1570 338,1588 344,1612 329,1627 311,1616'],
        '365,1634'),
    'C5': (
        '426,1655 648,1627 799,1597 1012,1592',
        ['555,1645 567,1633 607,1628 685,1617 764,1594 838,1582 927,1570 984,1586 973,1599 931,1606 837,1616 777,1620 711,1638 610,1657 568,1658'],
        '724,1643 989,1609'),
    'C6': (
        '1136,1575 935,1429 903,1333 860,1240 874,1195',
        ['983,1491 934,1464 901,1436 884,1395 877,1345 845,1280 838,1245 859,1213 870,1214 866,1247 877,1273 906,1328 919,1377 936,1417 983,1451 1008,1477 1004,1493'],
        ''),
    'C7': (
        '811,1180 806,1391 788,1466 674,1510 475,1569',
        ['787,1313 801,1295 820,1301 826,1321 815,1383 811,1423 788,1427 785,1412 796,1372',
         '491,1564 498,1544 559,1528 630,1505 671,1489 707,1466 736,1462 750,1481 737,1498 680,1519 626,1537 549,1561 519,1570'],
        '776,1439 741,1448 499,1576'),
    'C8': (
        '460,1510 610,1460 710,1384 749,1260 755,1193',
        ['590,1443 604,1446 626,1423 666,1392 694,1367 712,1363 728,1375 719,1398 659,1440 607,1476 583,1468',
         '716,1311 736,1257 735,1227 748,1214 764,1225 759,1264 746,1327 728,1336'],
        '707,1346 741,1367 742,1177 773,1211'),
    'C9': (
        '665,1191 728,1008 751,908 787,787',
        ['705,1042 718,985 725,921 744,887 762,887 768,901 760,945 761,991 749,1034 727,1063 710,1058'],
        '763,789 808,777'),
}

# Dark water and adjacent woodland have similar RGB values. Follow the
# visible banks, using the course sketch to distinguish ponds from shadows.
PONDS = {
    'B3': '1753,954 1765,935 1790,928 1829,938 1814,957 1770,971',
    'C6': '881,1223 896,1177 906,1178 909,1234 902,1272 884,1252',
    'C7': '820,1298 826,1280 842,1273 849,1290 833,1306',
    'C9': '770,943 777,913 790,926 816,984 818,1001 801,1013 778,1009',
}


def points(text):
    return [tuple(map(int, pair.split(','))) for pair in text.split()]


def px_to_world(px: float, py: float) -> tuple[float, float]:
    return (round((px - CX) * SC, 2), round((py - CY) * SC, 2))


def world_to_px(wx: float, wz: float) -> tuple[float, float]:
    return (wx / SC + CX, wz / SC + CY)


def poly_world(pts_px: list[tuple[float, float]]) -> list[dict[str, float]]:
    return [{"x": x, "z": z} for x, z in (px_to_world(px, py) for px, py in pts_px)]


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
    add_struct("uebungsgruen-flag", "practice_flag", 791, 703)
    add_struct("chipping-flag-e", "practice_flag", 957, 917)

    shared_zones: list[dict[str, Any]] = [
        {
            "id": "driving-range",
            "surface": "driving_range",
            "contour": poly_world([(562, 755), (590, 708), (675, 695), (694, 747), (689, 875), (669, 1004), (640, 1019), (559, 1003), (548, 942), (544, 833)]),
        },
        {
            "id": "uebungsgruen",
            "surface": "green",
            "contour": poly_world([(780, 681), (788, 678), (803, 682), (805, 711), (799, 730), (784, 731), (777, 720)]),
        },
        {
            "id": "chipping-green-east",
            "surface": "green",
            "contour": poly_world([(944, 904), (952, 899), (965, 905), (971, 920), (964, 932), (949, 925)]),
        },
        {
            "id": "practice-bunker",
            "surface": "bunker",
            "depth": 0.55,
            "contour": poly_world([(928, 915), (935, 911), (939, 927), (930, 927)]),
        },
        {
            "id": "pond-a1-a9",
            "surface": "water",
            "depth": 0.45,
            "contour": poly_world([(885, 450), (905, 430), (921, 426), (930, 440), (926, 452), (929, 478), (911, 483), (892, 500)]),
        },
    ]
    return structures, shared_zones


def pixel(point):
    return tuple(round(v) for v in world_to_px(point['x'], point['z']))


def polygon(zone):
    return np.array([pixel(p) for p in zone['contour']], dtype=np.int32)


def outline(points_px, center=None):
    xy = np.array(points_px)
    mid = (xy.min(0) + xy.max(0)) / 2 if center is None else np.array(center)
    rx, rz = np.abs(xy - mid).max(0) * SC
    x, z = px_to_world(*mid)
    return dict(x=float(x), z=float(z), rx=round(float(rx), 2), rz=round(float(rz), 2),
                contour=poly_world(xy.tolist()))


def components(mask):
    contours, _ = cv.findContours(mask.astype('uint8'), cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    return [c for c in contours if cv.contourArea(c) > 16]


# A few very narrow lips cross over when interpolated through every
# detected corner. Follow their two banks separately at these locations.
SAND_BANKS = {
    (1440, 227): '1421,225 1428,219 1453,220 1456,226 1450,239 1443,238 1438,232 1424,231',
    (1500, 247): '1481,247 1492,236 1506,244 1517,246 1520,252 1515,255 1499,257 1493,247 1484,251',
    (1724, 966): '1711,948 1723,956 1730,971 1725,975 1719,959',
    (2025, 514): '2017,507 2021,506 2031,513 2032,528 2028,525 2026,516 2018,511',
    (2023, 725): '2022,702 2026,704 2030,719 2023,728 2020,726 2025,717',
}


# Some greens blend into their apron or are partially shaded.
GREEN_EDGES = {
    'A4': '2023,485 2026,477 2037,474 2045,481 2045,496 2039,504 2027,501',
    'A7': '1134,123 1141,114 1155,116 1164,127 1165,139 1155,150 1142,151 1135,142',
    'A8': '1133,47 1136,41 1148,42 1159,49 1165,58 1158,66 1147,65 1137,57',
    'B2': '1679,962 1686,955 1694,952 1708,956 1713,967 1707,977 1695,978 1680,972',
    'B8': '1307,803 1314,792 1326,789 1335,797 1333,809 1325,817 1311,817',
}


def trace_component(contours, seed, tolerance):
    if seed in SAND_BANKS:
        return points(SAND_BANKS[seed])
    contour = max(contours, key=lambda c: cv.pointPolygonTest(c, seed, True))
    if cv.pointPolygonTest(contour, seed, True) < -6:
        raise ValueError(f'No component near {seed}')
    return cv.approxPolyDP(contour, tolerance, True)[:, 0].tolist()


def fit_mowing_edge(vertices, contrast, key):
    # No reliable edge in the shade or on these very short approaches.
    if key in ('A4', 'A8', 'B4', 'B5', 'C4'):
        return vertices
    poly = np.array(vertices, np.int32)
    x, y, w, h = cv.boundingRect(poly)
    origin = np.array([x - 15, y - 15])
    patch = contrast[y-15:y+h+15, x-15:x+w+15]
    support = cv.fillPoly(np.zeros(patch.shape, 'uint8'), [poly - origin], 1)
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (15, 15))
    limit = cv.dilate(support, kernel)
    core = cv.erode(support, kernel)
    bright = ((patch > 79) & (patch < 265)).astype('uint8')
    mask = (limit & bright) | core
    mask = cv.morphologyEx(mask, cv.MORPH_CLOSE, kernel)
    mask = cv.morphologyEx(mask, cv.MORPH_OPEN, kernel)
    smooth = cv.GaussianBlur(mask.astype('float32'), (13, 13), 3)
    candidates = components(smooth > .5)
    if not candidates:
        return vertices
    curve = max(candidates, key=cv.contourArea)
    if cv.contourArea(curve) < cv.contourArea(poly) * .68:
        return vertices
    return (cv.approxPolyDP(curve, 2.5, True)[:, 0] + origin).tolist()


# Some forward tees sit on a separate clearing. Fit their own bearing
# to the first waypoint while retaining both scorecard yardages.
FORWARD_TEES = {
    'A3': (1456, 598), 'A4': (2152, 844), 'A5': (1810, 489),
    'B4': (2237, 1061), 'B5': (2075, 828), 'B9': (1191, 765),
    'C1': (467, 864), 'C5': (534, 1646), 'C7': (808, 1249),
}


def trace_holes(image, holes):
    b, g, r = cv.split(image.astype('int16'))
    sand = components((r > 171) & (r >= g - 2) & (g > b + 6))
    grass = (g >= 179) & (g > r + 16) & (g > b + 39)
    putting = components(cv.morphologyEx(grass.astype('uint8'), cv.MORPH_OPEN,
                                         cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))))
    # Grass on a maintained strip is brighter and greener than surrounding
    # rough. Only follow those edges close to manually identified features.
    contrast = (g - 135) * 5 + (g - r) * 2 - 35
    contrast[g - r < 11] = 0
    for h in holes:
        key = h['name'][:2]
        route, fairways, seeds = TRACES[key]
        line = points(route)
        cup = line[-1]
        path = [px_to_world(*p) for p in line]
        for tee, length in [('teeMen', 'distanceMen'), ('teeWomen', 'distanceWomen')]:
            if tee == 'teeWomen' and key in FORWARD_TEES:
                path[0] = px_to_world(*FORWARD_TEES[key])
            x, z = fit_tee_to_distance(path, h[length])
            h[tee] = dict(x=x, z=z)
        path[0] = (h['teeMen']['x'], h['teeMen']['z'])
        h['fairwayPath'] = [
            dict(x=x, z=z, halfWidth=6 if i == 0 else 11 if i == len(path)-1 else 16)
            for i, (x, z) in enumerate(path)
        ]
        h['fairwayContours'] = [poly_world(fit_mowing_edge(points(f), contrast, key)) for f in fairways]
        green = points(GREEN_EDGES[key]) if key in GREEN_EDGES else trace_component(putting, cup, 1.4)
        h['green'].update(outline(green, cup), rotation=0, pinOffset=dict(x=0, z=0))
        h['bunkers'] = [outline(trace_component(sand, seed, 1.25)) for seed in points(seeds)]
        h['water'] = [dict(outline(points(PONDS[key])), depth=0.45)] if key in PONDS else []
        print(key, pixel(h['teeMen']), pixel(h['teeWomen']), len(green),
              h['green']['rx'], h['green']['rz'], len(h['bunkers']))


# Centre lines visible on the reference. Widths are estimates in metres.
PATHS = [
    (9, '590,213 683,356 789,486 862,608 959,787 1048,894 1212,1034 1318,1124'),
    (7, '105,1030 307,891 625,674 813,546'),
    (4, '816,599 844,648 886,752 911,796'),
    (3, '831,620 863,613 922,737 938,767 886,790 843,802'),
    (3, '819,655 870,800 862,888 840,974 805,1073 732,1158'),
    (3, '859,533 931,565 990,602 1067,643 1100,653 1129,651 1264,574 1317,570 1426,578 1564,599 1641,603 1714,618 1838,591 1887,562 1935,575 2019,613'),
    (3, '1030,0 1105,194 1187,416 1237,506 1295,615 1409,796 1451,915 1463,986 1516,1033 1621,1059 1697,1077 1913,1049 1960,1004 2013,971 2127,959 2226,873 2345,858'),
    (3.5, '1220,1036 1290,950 1367,854 1410,800 1518,768 1572,728 1615,766 1665,794 1833,794 1890,801 1967,824 2058,854 2080,868 2095,870 2107,895 2118,961'),
    (2, '1452,926 1526,914 1553,901 1572,860 1664,816 1665,794'),
    (2, '1038,42 1119,14 1178,18 1244,55 1318,59 1408,91 1500,175 1627,231 1678,276 1761,313 1827,355 1907,383 1984,471 2019,613 2081,798 2095,870 2118,961'),
    (2.5, '1984,471 2059,444 2119,570 2197,728 2305,864'),
    (2, '2059,444 2084,303 2069,37'),
    (2, '1208,1024 1113,1055 1046,1066 950,1035 899,981 850,959'),
    (2.5, '109,1186 218,1159 303,1110 399,1091 536,1071 578,1148 670,1235 724,1167'),
    (2.5, '670,1235 583,1314 512,1384 451,1471 414,1586'),
    (3, '242,1687 203,1513 220,1501 310,1501 348,1569 407,1597 486,1611 662,1564 835,1518 965,1518 1013,1536 1112,1587 1190,1610 1204,1668'),
    (2, '107,1186 109,1254 309,1263 308,1501'),
    (2, '850,959 913,1044 951,1100 976,1186 980,1260 1036,1343 1110,1405 1280,1554 1426,1638'),
]


# Peripheral tree cover is decorative. Add after the playable tree pass
# so these editor polygons neither create hazards nor move existing trunks.
SCENERY = {
    'Hainfriedhof': '2068,35 2160,55 2210,269 2326,394 2329,827 2219,839 2150,646 2094,440',
    'Nordsaum': '1048,3 1091,-52 1260,-64 1361,15 1444,87 1336,50 1230,34 1160,11 1090,19',
    'Hellweg': '31,903 164,781 304,474 416,384 345,490 215,743 140,868 37,963',
    'Frohlinde': '908,1029 995,1097 1041,1277 1181,1413 1420,1588 1439,1662 1235,1551 1084,1412 1002,1364 941,1192',
    'Industriepark': '158,1279 188,1287 185,1450 205,1548 216,1662 178,1648 150,1500',
    'Suedsaum': '583,1716 729,1672 942,1650 1007,1671 1175,1700 1353,1759 1028,1764 753,1758',
}

# Outer Out-of-Bounds perimeter polygon (world coordinates in metres) traced along
# the inner edges of perimeter tree rows, roads, and woodland boundaries.
PLAYABLE_BOUNDS = [
    (-118, -678), (40, -676), (145, -628), (260, -565), (445, -475),
    (650, -362), (720, -315), (755, -225), (815, -48), (855, 18),
    (882, 65), (868, 210), (775, 210), (740, 72), (615, 145),
    (410, 175), (220, 152), (135, 142), (30, 110), (-115, 70),
    (-188, 118), (-140, 335), (48, 582), (122, 635), (-460, 654),
    (-670, 658), (-775, 565), (-785, 350), (-862, 272), (-875, 178),
    (-760, 92), (-512, -102), (-475, -148), (-338, -198), (-262, -315),
    (-215, -415), (-162, -585),
]


def woodland(image, course):
    """Sample individual dark crowns and continuous stands, avoiding roads and town."""
    b, g, r = cv.split(image.astype('float32'))
    grey = cv.cvtColor(image, cv.COLOR_BGR2GRAY).astype('float32')
    texture = cv.blur((grey - cv.blur(grey, (11, 11))) ** 2, (11, 11))
    canopy = (g > r + 5) & (g < 130) & (g - b < 26) & (texture > 24)
    mask = np.zeros(g.shape, 'uint8')
    # Exclude buildings, fields and the major roads outside the play area.
    margins = [
        '849,516 1010,58 1090,2 2039,2 2053,324 2120,346 2220,746 2340,851 2340,1085 2185,1085 2111,959 1730,1064 1430,1051 1150,939',
        '55,1094 540,690 803,568 1040,873 1070,995 865,1022 967,1240 1184,1570 1180,1661 565,1721 232,1718 163,1382 224,1260 27,1244',
    ]
    for margin in margins:
        cv.fillPoly(mask, [np.array(points(margin))], 1)
    for path in course['environment']['paths']:
        line = np.array(list(map(pixel, path['points'])))
        cv.polylines(mask, [line], False, 0, round(path['width'] / SC) + 10)
    for region in ['835,666 871,669 962,784 914,836 875,776',
                   '1375,692 1494,707 1593,763 1588,844 1467,861']:
        cv.fillPoly(mask, [np.array(points(region))], 0)

    def protect(poly, width):
        cv.fillPoly(mask, [poly], 0)
        cv.polylines(mask, [poly], True, 0, width)

    for h in course['holes']:
        for f in h['fairwayContours']:
            protect(polygon({'contour': f}), 14)
        # Clear the carry as well, including gaps between mown patches.
        cv.polylines(mask, [np.array(list(map(pixel, h['fairwayPath'])))], False, 0, 26)
        for t in ['teeMen', 'teeWomen']:
            start = pixel(h[t])
            cv.circle(mask, start, 20, 0, -1)
            cv.line(mask, start, pixel(h['fairwayPath'][1]), 0, 30)
        for zone in [h['green'], *h['water'], *h['bunkers']]:
            protect(polygon(zone), 14)
    for zone in course['sharedZones']:
        protect(polygon(zone), 10)
    for st in course['structures']:
        cv.circle(mask, pixel(st), 22, 0, -1)

    # Only continuous canopy well away from play qualifies as deep rough.
    cover = cv.blur(canopy.astype('float32'), (37, 37))
    dense = mask & (cover > .61)
    dense = cv.morphologyEx(dense, cv.MORPH_OPEN, cv.getStructuringElement(cv.MORPH_ELLIPSE, (31, 31)))
    # Keep the southern boundary strip playable and trace the northern wood
    # separately where the aerial image cuts off the canopy.
    spacing_mask = dense.copy()
    dense[1615:] = 0
    dense[:355, 1300:] = 0
    north = points("1385,24 1560,26 1710,65 1844,34 1998,33 2017,183 2002,354 1938,356 1841,313 1712,258 1590,171 1517,151")
    course["sharedZones"].append(dict(id="wald-nord", surface="deep_rough", woodland=True, contour=poly_world(north)))
    for c in components(cv.erode(dense, np.ones((13, 13), "uint8"))):
        if cv.contourArea(c) < 1550:
            continue
        outline = cv.approxPolyDP(c, 4, True)[:, 0]
        if len(outline) < 5:
            continue
        x, y, _, _ = cv.boundingRect(c)
        zone = dict(id=f'wald-{x}-{y}', surface='deep_rough', woodland=True, contour=poly_world(outline.tolist()))
        # Reject any smoothed boundary that encloses a protected clearing.
        inside = cv.fillPoly(np.zeros_like(mask), [smooth(zone)], 1)
        if not cv.countNonZero(inside & (1-mask)):
            course['sharedZones'].append(zone)

    # Narrow the crown spacing only in dense stands.
    density = cv.blur(canopy.astype('float32'), (9, 9))
    rng = np.random.default_rng(27)
    ys, xs = np.where((mask == 1) & canopy & (density > .42))
    scores = density[ys, xs] + rng.random(len(xs)) * .45
    # The isolated tree on the left of the second C8 landing strip is
    # particularly distinct. Preserve it before thinning adjacent stands.
    trees = []
    for x, y in [(610, 1432)]:
        if mask[y, x] and canopy[y, x]:
            wx, wz = px_to_world(x, y)
            trees.append(dict(x=wx, z=wz, kind='deciduous', scale=.85))
            cv.circle(mask, (x, y), 20 if spacing_mask[y, x] else 27, 0, -1)
    for i in np.argsort(-scores):
        x, y = int(xs[i]), int(ys[i])
        if not mask[y, x]:
            continue
        cv.circle(mask, (x, y), 20 if spacing_mask[y, x] else 27, 0, -1)
        wx, wz = px_to_world(x, y)
        kind = 'bush' if density[y, x] < .55 else rng.choice(['pine', 'deciduous', 'deciduous'])
        trees.append(dict(x=wx, z=wz, kind=str(kind), scale=round(rng.uniform(.72, 1.16), 2)))
    return trees


def smooth(zone):
    # Same closed Catmull-Rom interpolation as the editor and terrain sampler.
    p = np.array([[v['x'], v['z']] for v in zone['contour']]) / SC + [CX, CY]
    a, b, c = (np.roll(p, i, axis=0) for i in (1, -1, -2))
    t = np.arange(4)[None, :, None] / 4
    linear = (b-a)[:, None]
    quadratic = (2*a - 5*p + 4*b - c)[:, None]
    cubic = (-a + 3*p - 3*b + c)[:, None]
    samples = p[:, None] + t * (linear + t * (quadratic + t*cubic)) / 2
    return np.rint(samples.reshape(-1, 2)).astype('int32')


def inspect(image, course):
    """One labelled diagnostic crop per hole. Leave the reference untouched."""
    OUT.mkdir(parents=True, exist_ok=True)
    view = image.copy()
    for zone in course['sharedZones']:
        if zone['surface'] in ('deep_rough', 'forest'):
            cv.polylines(view, [smooth(zone)], True, (62, 207, 123), 2, cv.LINE_AA)
            continue
        cv.polylines(view, [smooth(zone)], True, (255, 170, 95), 1, cv.LINE_AA)
    for path in course['environment'].get('paths', []):
        cv.polylines(view, [np.array(list(map(pixel, path['points'])))], False, (180, 203, 220), 1, cv.LINE_AA)
    playable = course['environment'].get('playableBounds', [])
    if len(playable) >= 3:
        cv.polylines(view, [np.array(list(map(pixel, playable)))], True, (255, 255, 255), 2, cv.LINE_AA)
    for tree in course['trees']:
        cv.circle(view, pixel(tree), 3, (87, 190, 94), 1, cv.LINE_AA)
    for h in course['holes']:
        for f in h['fairwayContours']:
            cv.polylines(view, [smooth({'contour': f})], True, (255, 246, 30), 1, cv.LINE_AA)
        for zones, color in [([h['green']], (20, 255, 229)), (h['bunkers'], (70, 80, 255)),
                             (h['water'], (255, 146, 60))]:
            cv.polylines(view, [smooth(z) for z in zones], True, color, 1, cv.LINE_AA)
        for tee, color in [('teeMen', (0, 230, 255)), ('teeWomen', (0, 45, 255))]:
            cv.circle(view, pixel(h[tee]), 4, color, -1)
    labels = []
    for h in course['holes']:
        key = h['name'][:2]
        labels.append(key)
        route = np.array(list(map(pixel, h['fairwayPath'])))
        x, y = np.maximum(0, route.min(0) - 68)
        right, bottom = route.max(0) + 68
        panel = view[y:bottom, x:right].copy()
        cv.imwrite(str(OUT / f'{key}-sat.png'), image[y:bottom, x:right])
        cv.polylines(panel, [route - [x, y]], False, (255, 255, 255), 1, cv.LINE_AA)
        cv.imwrite(str(OUT / f'{key}.png'), panel)
    for h in course['holes']:
        x, y = pixel(h['green'])
        for colour, thickness in [((12, 31, 25), 4), ((247, 252, 248), 1)]:
            cv.putText(view, h['name'][:2], (x-12, y-21), cv.FONT_HERSHEY_SIMPLEX,
                       .65, colour, thickness, cv.LINE_AA)
    cv.imwrite(str(OUT / 'overview.png'), view)
    cv.imwrite(str(OUT / 'overview-sat.png'), image)
    template = (ROOT / 'tools/castrop-inspect.html').read_text()
    (OUT / 'index.html').write_text(template.replace('/*LOOPS*/[]', json.dumps(labels)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--check', action='store_true')
    modes.add_argument('--inspect', action='store_true')
    args = parser.parse_args()
    course = json.loads(COURSE.read_text())
    reference = next(o for o in course['environment']['referenceOverlays'] if o['id'] == 'satellite')
    image = cv.imread(str(ROOT / 'apps/web/public' / reference['src'].lstrip('/')))
    if image.shape[:2] != (1728, 2346) or any(
        reference[k] != v for k, v in dict(imgCenterX=CX, imgCenterY=CY, originX=0,
                                          originZ=0, rotationRad=0, scaleX=SC, scaleZ=SC).items()
    ):
        raise ValueError('Satellite calibration changed, review tracing coordinates first.')
    if args.inspect:
        inspect(image, course)
        return
    trace_holes(image, course['holes'])
    course['structures'], course['sharedZones'] = build_assets()
    course['environment']['paths'] = [dict(width=w, points=poly_world(points(line))) for w, line in PATHS]
    course['environment']['playableBounds'] = [dict(x=x, z=z) for x, z in PLAYABLE_BOUNDS]
    course['trees'] = woodland(image, course)
    for name, line in SCENERY.items():
        course['sharedZones'].append(dict(id='Wald ' + name, surface='forest', contour=poly_world(points(line))))
    inspect(image, course)
    print(len(course['trees']), 'trees,', sum(len(h['bunkers']) for h in course['holes']), 'bunkers')
    if args.check:
        if course != json.loads(COURSE.read_text()):
            raise SystemExit('Course differs from traced geometry.')
    else:
        COURSE.write_text(json.dumps(course, indent=2) + '\n')


if __name__ == '__main__':
    main()
