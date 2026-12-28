import {
  getOvalPoint,
  getPinPosition,
  isFieldAssetId,
  isShrubAssetId,
  isWoodlandAssetId,
  resolveZoneAssetId,
  sampleMacroTerrainHeight,
  sampleOrganicContour,
  type CourseDefinition,
  type HoleDefinition,
  type Vec2
} from '@golf2/golf-core';
import { formatDraftMetrics } from './EditorDraftTool';
import {
  getPolyCenter,
  type DraftMode,
  type EditorLayerFlags,
  type Selection,
  type ValidationIssue
} from './types';

export interface MapRenderState {
  course: CourseDefinition;
  hole: HoleDefinition;
  selection: Selection;
  camX: number;
  camZ: number;
  zoom: number;
  width: number;
  height: number;
  layers: EditorLayerFlags;
  outlineOnly: boolean;
  overlayId: string;
  overlayOpacity: number;
  overlayImages: Map<string, HTMLImageElement>;
  draftPoints?: Vec2[];
  draftMode: DraftMode;
  hoverInsert?: { insertIndex: number; point: Vec2 } | null;
  showTvRangeRing: boolean;
  issues: ValidationIssue[];
  onHeightStepLabel?: (text: string) => void;
  onMeasurement?: (at: Vec2, label: string) => void;
}

const ASSET_MAP_STYLE: Record<string, { fill: string; stroke: string }> = {
  woodland_summer: { fill: 'rgba(18, 92, 52, 0.62)', stroke: '#34d399' },
  woodland_pine: { fill: 'rgba(12, 73, 45, 0.68)', stroke: '#10b981' },
  shrub_hedge_coastal: { fill: 'rgba(54, 120, 62, 0.56)', stroke: '#86efac' },
  shrub_hedge_hydrangea: { fill: 'rgba(72, 128, 72, 0.58)', stroke: '#f472b6' },
  dune_fescue: { fill: 'rgba(191, 164, 82, 0.44)', stroke: '#fde047' },
  rough_tufts: { fill: 'rgba(132, 148, 76, 0.42)', stroke: '#bef264' },
  field_grain: { fill: 'rgba(180, 158, 96, 0.48)', stroke: '#facc15' },
  field_hay: { fill: 'rgba(143, 129, 78, 0.46)', stroke: '#d4b464' },
  field_meadow: { fill: 'rgba(88, 105, 63, 0.46)', stroke: '#a3e635' },
  field_marsh: { fill: 'rgba(74, 92, 57, 0.46)', stroke: '#6ee7b7' },
  water_pond: { fill: 'rgba(30, 108, 178, 0.56)', stroke: '#60a5fa' },
  play_surface: { fill: 'rgba(116, 184, 92, 0.45)', stroke: '#bef264' }
};

export function worldToScreen(
  wx: number,
  wz: number,
  camX: number,
  camZ: number,
  zoom: number,
  width: number,
  height: number
): { sx: number; sy: number } {
  return {
    sx: width * 0.5 + (wx - camX) * zoom,
    sy: height * 0.5 + (wz - camZ) * zoom
  };
}

export function screenToWorld(
  sx: number,
  sy: number,
  camX: number,
  camZ: number,
  zoom: number,
  width: number,
  height: number
): Vec2 {
  return {
    x: camX + (sx - width * 0.5) / zoom,
    z: camZ + (sy - height * 0.5) / zoom
  };
}

export function renderEditorMap(ctx: CanvasRenderingContext2D, state: MapRenderState): void {
  const {
    course,
    hole,
    selection,
    camX,
    camZ,
    zoom,
    width,
    height,
    layers,
    outlineOnly,
    overlayId,
    overlayOpacity,
    overlayImages,
    draftPoints,
    draftMode,
    showTvRangeRing,
    issues
  } = state;

  const w2s = (wx: number, wz: number) => worldToScreen(wx, wz, camX, camZ, zoom, width, height);
  const drawPoly = (pts: Vec2[], closed = true) => {
    if (pts.length === 0) return;
    ctx.beginPath();
    const s0 = w2s(pts[0].x, pts[0].z);
    ctx.moveTo(s0.sx, s0.sy);
    for (let i = 1; i < pts.length; i++) {
      const si = w2s(pts[i].x, pts[i].z);
      ctx.lineTo(si.sx, si.sy);
    }
    if (closed) ctx.closePath();
  };

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = course.environment?.coastline ? '#0e283b' : '#122119';
  ctx.fillRect(0, 0, width, height);

  // Subtle meter grid
  const gridStep = zoom > 4 ? 10 : zoom > 1.2 ? 25 : 100;
  const tl = screenToWorld(0, 0, camX, camZ, zoom, width, height);
  const br = screenToWorld(width, height, camX, camZ, zoom, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(tl.x / gridStep) * gridStep; x <= br.x; x += gridStep) {
    const sx = w2s(x, 0).sx;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let z = Math.floor(tl.z / gridStep) * gridStep; z <= br.z; z += gridStep) {
    const sy = w2s(0, z).sy;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  // Reference overlay image
  if (layers.overlay && overlayId !== 'none') {
    const ov = course.environment?.referenceOverlays?.find((o) => o.id === overlayId);
    const img = ov ? overlayImages.get(ov.src) : undefined;
    if (ov && img && img.complete && img.naturalWidth > 0) {
      const origin = w2s(ov.originX, ov.originZ);
      ctx.save();
      ctx.globalAlpha = overlayOpacity;
      ctx.translate(origin.sx, origin.sy);
      ctx.rotate(ov.rotationRad);
      ctx.scale(ov.scaleX * zoom, ov.scaleZ * zoom);
      ctx.drawImage(img, -ov.imgCenterX, -ov.imgCenterY);
      ctx.restore();
    }
  }

  // Coastline
  const coast = course.environment?.coastline;
  if (coast) {
    for (const land of coast.landPolygons) {
      if (land.length < 3) continue;
      drawPoly(land, true);
      if (!outlineOnly) {
        ctx.fillStyle = 'rgba(54, 92, 54, 0.36)';
        ctx.fill();
      }
      ctx.strokeStyle = selection?.kind === 'coastline' ? '#38bdf8' : 'rgba(228, 213, 175, 0.72)';
      ctx.lineWidth = selection?.kind === 'coastline' ? 2.4 : 1.5;
      ctx.stroke();
    }
    for (const beach of coast.beachContours ?? []) {
      if (beach.length < 3) continue;
      drawPoly(beach, true);
      if (!outlineOnly) {
        ctx.fillStyle = 'rgba(232, 214, 168, 0.32)';
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(244, 224, 174, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // Race tracks & park oval
  const env = course.environment;
  if (env?.outerTrack) {
    const ot = env.outerTrack;
    const pts: Vec2[] = [];
    for (let i = 0; i < 64; i++) {
      pts.push(getOvalPoint(i / 64, ot.centerX, ot.straightHalfLen, ot.radius, ot.centerZ, ot.eastCurveScale ?? 1));
    }
    drawPoly(pts, true);
    ctx.strokeStyle = selection?.kind === 'outerTrack' ? '#38bdf8' : 'rgba(245, 243, 232, 0.55)';
    ctx.lineWidth = selection?.kind === 'outerTrack' ? 2.4 : 1.1;
    ctx.stroke();
  }
  if (env?.raceTrack) {
    const rt = env.raceTrack;
    const pts: Vec2[] = [];
    for (let i = 0; i < 64; i++) {
      pts.push(getOvalPoint(i / 64, rt.centerX, rt.straightHalfLen, rt.radius, rt.centerZ));
    }
    drawPoly(pts, true);
    ctx.strokeStyle = selection?.kind === 'raceTrack' ? '#38bdf8' : 'rgba(245, 243, 232, 0.72)';
    ctx.lineWidth = selection?.kind === 'raceTrack' ? 2.4 : 1.3;
    ctx.stroke();
  }

  // Shared zones (color-coded by effective visual asset!)
  if (layers.zones) {
    const hasZoneFocus = selection?.kind === 'sharedZone';
    (course.sharedZones ?? []).forEach((sz, idx) => {
      if (sz.contour.length < 3) return;
      const assetId = resolveZoneAssetId(sz, course);
      const style = ASSET_MAP_STYLE[assetId] ?? ASSET_MAP_STYLE.play_surface;
      const isSelected = selection?.kind === 'sharedZone' && selection.index === idx;
      const boundary = sz.surface === 'deep_rough' || sz.surface === 'ob' || isWoodlandAssetId(assetId) || isShrubAssetId(assetId);
      const smooth = isFieldAssetId(assetId) ? sz.contour : sampleOrganicContour(sz.contour, 4);

      ctx.save();
      if (hasZoneFocus && !isSelected) ctx.globalAlpha = 0.42;
      drawPoly(smooth, true);
      if (!outlineOnly || !boundary) {
        ctx.fillStyle = style.fill;
        ctx.fill();
      }
      ctx.strokeStyle = isSelected ? '#ffffff' : style.stroke;
      ctx.lineWidth = isSelected ? 2.6 : boundary ? 1.5 : 1.1;
      if (sz.surface === 'deep_rough' || sz.surface === 'ob') ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (layers.labels && (zoom >= 0.75 || isSelected)) {
        const c = getPolyCenter(sz.contour);
        const sc = w2s(c.x, c.z);
        if (sc.sx > -40 && sc.sx < width + 40 && sc.sy > -20 && sc.sy < height + 20) {
          ctx.font = isSelected ? '700 11px system-ui' : '600 10px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(11,20,26,0.72)';
          const label = sz.surface === 'driving_range' ? `Range: ${sz.id}` : sz.id;
          const tw = ctx.measureText(label).width;
          if (zoom >= 1.4 || isSelected || isFieldAssetId(assetId)) {
            ctx.fillRect(sc.sx - tw * 0.5 - 3, sc.sy - 7, tw + 6, 14);
            ctx.fillStyle = isSelected ? '#ffffff' : style.stroke;
            ctx.fillText(label, sc.sx, sc.sy);
          }
        }
      }
      ctx.restore();
    });
  }

  // Background holes (dimmed) + Active hole play surfaces
  if (layers.playSurfaces) {
    for (const h of course.holes) {
      const isActive = h.number === hole.number;
      ctx.save();
      ctx.globalAlpha = isActive ? 1 : 0.45;
      for (let pi = 0; pi < (h.fairwayContours?.length ?? 0); pi++) {
        const fc = h.fairwayContours![pi];
        if (fc.length < 3) continue;
        drawPoly(sampleOrganicContour(fc, 4), true);
        if (!outlineOnly) {
          ctx.fillStyle = isActive ? 'rgba(98, 176, 86, 0.55)' : 'rgba(98, 176, 86, 0.25)';
          ctx.fill();
        }
        const selFc = isActive && selection?.kind === 'fairwayContour' && selection.polyIndex === pi;
        ctx.strokeStyle = selFc ? '#ffffff' : isActive ? '#b6e369' : '#7ea85a';
        ctx.lineWidth = selFc ? 2.5 : isActive ? 1.6 : 1;
        ctx.stroke();
      }
      // Fairway spine on active hole
      if (isActive && h.fairwayPath.length >= 2) {
        ctx.beginPath();
        h.fairwayPath.forEach((fp, i) => {
          const s = w2s(fp.x, fp.z);
          if (i === 0) ctx.moveTo(s.sx, s.sy);
          else ctx.lineTo(s.sx, s.sy);
        });
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // Bunkers
      h.bunkers.forEach((b, bi) => {
        const selB = isActive && selection?.kind === 'bunker' && selection.index === bi;
        if (b.contour && b.contour.length >= 3) {
          drawPoly(sampleOrganicContour(b.contour, 4), true);
        } else {
          const sc = w2s(b.x, b.z);
          ctx.beginPath();
          ctx.ellipse(sc.sx, sc.sy, b.rx * zoom, b.rz * zoom, b.rotation ?? 0, 0, Math.PI * 2);
        }
        if (!outlineOnly) {
          ctx.fillStyle = 'rgba(232, 213, 152, 0.72)';
          ctx.fill();
        }
        ctx.strokeStyle = selB ? '#ffffff' : '#f6d887';
        ctx.lineWidth = selB ? 2.4 : 1.3;
        ctx.stroke();
      });
      // Water
      h.water.forEach((w, wi) => {
        const selW = isActive && selection?.kind === 'water' && selection.index === wi;
        if (w.contour && w.contour.length >= 3) {
          drawPoly(sampleOrganicContour(w.contour, 4), true);
        } else {
          const sc = w2s(w.x, w.z);
          ctx.beginPath();
          ctx.ellipse(sc.sx, sc.sy, w.rx * zoom, w.rz * zoom, w.rotation ?? 0, 0, Math.PI * 2);
        }
        if (!outlineOnly) {
          ctx.fillStyle = 'rgba(56, 146, 224, 0.62)';
          ctx.fill();
        }
        ctx.strokeStyle = selW ? '#ffffff' : '#60a5fa';
        ctx.lineWidth = selW ? 2.4 : 1.3;
        ctx.stroke();
      });
      // Green
      const selG = isActive && selection?.kind === 'green';
      if (h.green.contour && h.green.contour.length >= 3) {
        drawPoly(sampleOrganicContour(h.green.contour, 4), true);
      } else {
        const sc = w2s(h.green.x, h.green.z);
        ctx.beginPath();
        ctx.ellipse(sc.sx, sc.sy, h.green.rx * zoom, h.green.rz * zoom, h.green.rotation ?? 0, 0, Math.PI * 2);
      }
      if (!outlineOnly) {
        ctx.fillStyle = isActive ? 'rgba(128, 224, 128, 0.62)' : 'rgba(128, 224, 128, 0.3)';
        ctx.fill();
      }
      ctx.strokeStyle = selG ? '#ffffff' : '#a3e635';
      ctx.lineWidth = selG ? 2.5 : isActive ? 1.8 : 1;
      ctx.stroke();

      // Active hole pin & tees
      if (isActive) {
        const pin = getPinPosition(h);
        const sp = w2s(pin.x, pin.z);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, selection?.kind === 'pin' ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        const sm = w2s(h.teeMen.x, h.teeMen.z);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(sm.sx, sm.sy, selection?.kind === 'teeMen' ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const sw = w2s(h.teeWomen.x, h.teeWomen.z);
        ctx.fillStyle = '#f87171';
        ctx.beginPath();
        ctx.arc(sw.sx, sw.sy, selection?.kind === 'teeWomen' ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Fairway path nodes
        h.fairwayPath.forEach((fp, i) => {
          const sf = w2s(fp.x, fp.z);
          const sel = selection?.kind === 'fairway' && selection.index === i;
          ctx.fillStyle = sel ? '#ffffff' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(sf.sx, sf.sy, sel ? 6 : 4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      if (layers.labels && isActive) {
        const sg = w2s(h.green.x, h.green.z);
        ctx.font = '700 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#eaffc2';
        ctx.fillText(`L${h.number}`, sg.sx, sg.sy - 11);
      }
      ctx.restore();
    }
  }

  // Paths / roads (colored by explicit surface type + subtle fence dashes)
  if (layers.paths) {
    (course.environment?.paths ?? []).forEach((path, idx) => {
      if (path.points.length < 2) return;
      const isSelected = selection?.kind === 'path' && selection.index === idx;
      const effSurf = path.surface ?? (path.width >= 5.2 ? 'dark_gravel' : 'gravel');
      const color =
        effSurf === 'asphalt'
          ? 'rgba(110, 118, 128, 0.9)'
          : effSurf === 'sand'
            ? 'rgba(222, 198, 146, 0.9)'
            : effSurf === 'dark_gravel'
              ? 'rgba(148, 154, 160, 0.88)'
              : 'rgba(222, 208, 178, 0.88)';
      drawPoly(path.points, false);
      ctx.strokeStyle = isSelected ? '#38bdf8' : color;
      ctx.lineWidth = Math.max(2, path.width * zoom);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      // Subtle brown dashed lines showing configured Koppelzaun edges
      if (path.fence && path.fence !== 'none') {
        const sides = path.fence === 'both' ? [-1, 1] : path.fence === 'left' ? [-1] : [1];
        const off = (path.width ?? 3) * 0.5 + 1.35;
        ctx.save();
        ctx.strokeStyle = '#d6a46c';
        ctx.lineWidth = Math.max(1.5, zoom * 0.35);
        ctx.setLineDash([4, 4]);
        for (const side of sides) {
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < path.points.length; i++) {
            const pPrev = path.points[Math.max(0, i - 1)];
            const pCurr = path.points[i];
            const pNext = path.points[Math.min(path.points.length - 1, i + 1)];
            const tx = pNext.x - pPrev.x;
            const tz = pNext.z - pPrev.z;
            const tl = Math.hypot(tx, tz) || 1;
            const fx = pCurr.x + (-tz / tl) * side * off;
            const fz = pCurr.z + (tx / tl) * side * off;
            if (path.fenceMinX != null && fx < path.fenceMinX) continue;
            const sp = w2s(fx, fz);
            if (!started) {
              ctx.moveTo(sp.sx, sp.sy);
              started = true;
            } else {
              ctx.lineTo(sp.sx, sp.sy);
            }
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    });
  }

  // Trees & bushes
  if (layers.trees) {
    const drawTreeDot = (t: { x: number; z: number; scale?: number; kind?: string }, selected: boolean, courseLevel: boolean) => {
      const s = w2s(t.x, t.z);
      ctx.fillStyle =
        t.kind === 'bush' ? '#4ade80' : t.kind === 'cypress' ? '#0f5132' : t.kind === 'pine' ? '#1e4620' : '#2d6a30';
      const r = Math.max(2.6, (t.kind === 'bush' ? 2.8 : 4.2) * (t.scale ?? 1) * (zoom * 0.4));
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, selected ? r + 2 : r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffffff' : courseLevel ? 'rgba(167,243,208,0.6)' : 'rgba(0,0,0,0.5)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.stroke();
    };
    (course.trees ?? []).forEach((t, i) => drawTreeDot(t, selection?.kind === 'courseTree' && selection.index === i, true));
    hole.trees.forEach((t, i) => drawTreeDot(t, selection?.kind === 'tree' && selection.index === i, false));
  }

  // Structures
  if (layers.structures) {
    (course.structures ?? []).forEach((st, idx) => {
      const isSelected = selection?.kind === 'structure' && selection.index === idx;
      if (st.points && st.points.length >= 2) {
        drawPoly(st.points, false);
        ctx.strokeStyle = isSelected ? '#38bdf8' : '#c084fc';
        ctx.lineWidth = isSelected ? 4 : 2.5;
        ctx.stroke();
      }
      const s = w2s(st.x, st.z);
      ctx.fillStyle = isSelected ? '#38bdf8' : '#c084fc';
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, isSelected ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b141a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (layers.labels && (zoom >= 0.85 || isSelected)) {
        ctx.font = '600 10px system-ui';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#e9d5ff';
        ctx.fillText(st.id ?? st.kind, s.sx + 9, s.sy + 3);
      }
    });
  }

  // Elevation nodes
  if (layers.elevationNodes) {
    for (const [scope, list] of [
      ['course', course.elevationNodes],
      ['hole', hole.elevationNodes],
      ['green', hole.green.elevationNodes]
    ] as const) {
      (list ?? []).forEach((node, idx) => {
        const s = w2s(node.x, node.z);
        const sel = selection?.kind === 'elevationNode' && selection.scope === scope && selection.index === idx;
        ctx.fillStyle = node.deltaY >= 0 ? '#f59e0b' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(s.sx, s.sy, sel ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = sel ? '#ffffff' : '#0b141a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    }
  }

  // Topographic contour isolines
  if (layers.contours) {
    drawTopographicContours(ctx, state);
  }

  // TV Culling Range Ring overlay
  if (showTvRangeRing) {
    const pin = getPinPosition(hole);
    const mid = w2s((hole.teeMen.x + pin.x) * 0.5, (hole.teeMen.z + pin.z) * 0.5);
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(mid.sx, mid.sy, 260 * zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 10.5px system-ui';
    ctx.fillStyle = '#fed7aa';
    ctx.textAlign = 'center';
    ctx.fillText('TV-Reichweite (~260 m)', mid.sx, mid.sy - 260 * zoom - 6);
    ctx.restore();
  }

  // Active selection vertex handles
  const drawHandles = (pts: Vec2[], activePt?: number) => {
    pts.forEach((p, idx) => {
      const s = w2s(p.x, p.z);
      const isAct = activePt === idx;
      ctx.fillStyle = isAct ? '#38bdf8' : '#fef08a';
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, isAct ? 6.2 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b141a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });
  };
  if (selection?.kind === 'sharedZone' && course.sharedZones?.[selection.index]) {
    drawHandles(course.sharedZones[selection.index].contour, selection.pointIndex);
  } else if (selection?.kind === 'path' && course.environment?.paths?.[selection.index]) {
    drawHandles(course.environment.paths[selection.index].points, selection.pointIndex);
  } else if (selection?.kind === 'structure' && course.structures?.[selection.index]?.points) {
    drawHandles(course.structures[selection.index].points!, selection.pointIndex);
  } else if (selection?.kind === 'fairwayContour' && hole.fairwayContours?.[selection.polyIndex]) {
    drawHandles(hole.fairwayContours[selection.polyIndex], selection.pointIndex);
  } else if (selection?.kind === 'green' && hole.green.contour) {
    drawHandles(hole.green.contour, selection.pointIndex);
  } else if (selection?.kind === 'bunker' && hole.bunkers[selection.index]?.contour) {
    drawHandles(hole.bunkers[selection.index].contour!, selection.pointIndex);
  } else if (selection?.kind === 'water' && hole.water[selection.index]?.contour) {
    drawHandles(hole.water[selection.index].contour!, selection.pointIndex);
  } else if (selection?.kind === 'coastline' && coast) {
    const poly = (selection.beach ? coast.beachContours : coast.landPolygons)?.[selection.polyIndex];
    if (poly) drawHandles(poly, selection.pointIndex);
  }

  // Hover `+` preview dot for inserting a vertex on the closest edge of the selected contour
  if (state.hoverInsert && !draftPoints) {
    const sh = w2s(state.hoverInsert.point.x, state.hoverInsert.point.z);
    ctx.save();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(sh.sx, sh.sy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0b141a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+', sh.sx, sh.sy + 0.5);
    ctx.restore();
  }

  // Live draft polygon / path
  if (draftPoints && draftPoints.length > 0) {
    const closed = draftMode?.kind === 'area';
    ctx.save();
    drawPoly(draftPoints, closed && draftPoints.length >= 3);
    if (closed && draftPoints.length >= 3) {
      ctx.fillStyle = 'rgba(182, 227, 105, 0.24)';
      ctx.fill();
    }
    ctx.strokeStyle = '#b6e369';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawHandles(draftPoints, draftPoints.length - 1);
    const label = formatDraftMetrics(draftPoints, closed);
    if (label) {
      const last = draftPoints[draftPoints.length - 1];
      const sl = w2s(last.x, last.z);
      ctx.font = '700 11px system-ui';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(11, 20, 26, 0.88)';
      ctx.fillRect(sl.sx + 10, sl.sy - 24, tw + 12, 20);
      ctx.fillStyle = '#b6e369';
      ctx.textAlign = 'left';
      ctx.fillText(label, sl.sx + 16, sl.sy - 11);
    }
    ctx.restore();
  }

  // Validation warning badges
  if (layers.warnings && issues.length > 0) {
    for (const issue of issues) {
      if (issue.severity === 'info' || !issue.at) continue;
      const s = w2s(issue.at.x, issue.at.z);
      if (s.sx < -20 || s.sx > width + 20 || s.sy < -20 || s.sy > height + 20) continue;
      ctx.fillStyle = issue.severity === 'error' ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b141a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#0b141a';
      ctx.font = '900 10px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(issue.severity === 'error' ? '!' : '?', s.sx, s.sy + 0.5);
    }
  }
}

function drawTopographicContours(ctx: CanvasRenderingContext2D, state: MapRenderState): void {
  const { width, height, camX, camZ, zoom, course, hole, onHeightStepLabel, onMeasurement } = state;
  const step = 12;
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.ceil(height / step) + 1;
  const grid = new Float64Array(cols * rows);
  const interval = zoom > 8 ? 0.1 : zoom > 2.2 ? 0.5 : 2;
  onMeasurement?.(getPinPosition(hole), 'Fahne');
  onHeightStepLabel?.(`Höhenlinien alle ${interval} m`);
  const ref = course.heightmap?.refElevationNhn ?? 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const w = screenToWorld(c * step, r * step, camX, camZ, zoom, width, height);
      grid[r * cols + c] = sampleMacroTerrainHeight(w.x, w.z) + ref;
    }
  }
  ctx.save();
  ctx.beginPath();
  const triangle = (x: number, y: number, size: number, a: number, b: number, c: number) => {
    const top = Math.max(a, b, c);
    for (let i = Math.floor(Math.min(a, b, c) / interval) + 1; i * interval <= top; i++) {
      const level = i * interval;
      const ab = (a < level) !== (b < level);
      const ac = (a < level) !== (c < level);
      if (ab) ctx.moveTo(x + (size * (level - a)) / (b - a), y);
      if (ac) {
        const sy = y + (size * (level - a)) / (c - a);
        if (ab) ctx.lineTo(x, sy);
        else ctx.moveTo(x, sy);
      }
      if (ab !== ac) {
        const u = (level - b) / (c - b);
        ctx.lineTo(x + size * (1 - u), y + size * u);
      }
    }
  };
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const k = r * cols + c;
      const x = c * step;
      const y = r * step;
      triangle(x, y, step, grid[k], grid[k + 1], grid[k + cols]);
      triangle(x + step, y + step, -step, grid[k + cols + 1], grid[k + cols], grid[k + 1]);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,.46)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.shadowColor = '#001014';
  ctx.shadowBlur = 3;
  ctx.lineWidth = 2;
  for (let r = 2; r < rows - 1; r += 4) {
    for (let c = 2; c < cols - 1; c += 4) {
      const k = r * cols + c;
      const dx = grid[k - 1] - grid[k + 1];
      const dz = grid[k - cols] - grid[k + cols];
      const grade = (Math.hypot(dx, dz) * zoom * 50) / step;
      if (grade < 0.1) continue;
      ctx.save();
      ctx.translate(c * step, r * step);
      ctx.rotate(Math.atan2(dz, dx));
      ctx.strokeStyle = grade <= 2 ? '#90f4c5' : grade <= 4 ? '#ffdc75' : '#ff9087';
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.moveTo(2, -4);
      ctx.lineTo(7, 0);
      ctx.lineTo(2, 4);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}
