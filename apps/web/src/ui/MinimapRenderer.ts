import {
  getPinPosition,
  getTeePosition,
  sampleOrganicContour,
  type HoleDefinition,
  type TeeBoxCategory,
  type Vec2
} from '@golf2/golf-core';
import { STYLE_PACKS, type HudThemeId, type StylePackDefinition } from '../packs/stylePacks';

export class MinimapRenderer {
  private readonly background = document.createElement('canvas');
  private cachedHole?: HoleDefinition;
  private cachedTee?: TeeBoxCategory;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private theme: StylePackDefinition = STYLE_PACKS['golden-hour'];
  private hudTheme: HudThemeId = 'clubhouse';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to create 2D minimap context');
    this.ctx = ctx;
  }

  public setTheme(theme: StylePackDefinition, hudTheme: HudThemeId): void {
    this.cachedHole = undefined;
    this.theme = theme;
    this.hudTheme = hudTheme;
  }

  public render(
    hole: HoleDefinition,
    teeCat: TeeBoxCategory,
    ballX: number,
    ballZ: number,
    aimYawRad: number,
    clubMaxMeters: number,
    landing?: Vec2 | null
  ): void {
    const m = this.theme.minimap;
    const isLandscape = m.layout === 'landscape';
    const targetW = isLandscape ? 228 : 90;
    const targetH = isLandscape ? 78 : 206;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxW = Math.round(targetW * dpr);
    const pxH = Math.round(targetH * dpr);
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }
    this.canvas.style.width = `${targetW}px`;
    this.canvas.style.height = `${targetH}px`;

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, targetW, targetH);

    const tee = getTeePosition(hole, teeCat);
    const pin = getPinPosition(hole);
    const dx = pin.x - tee.x;
    const dz = pin.z - tee.z;
    const dist = Math.hypot(dx, dz) || 1;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const perpX = -dirZ;
    const perpZ = dirX;

    // Local coordinates before landscape/portrait mapping:
    // u = along hole from tee (0) to pin (dist), v = lateral offset
    const toLocal = (wx: number, wz: number): { u: number; v: number } => {
      const rx = wx - tee.x;
      const rz = wz - tee.z;
      return {
        u: rx * dirX + rz * dirZ,
        v: rx * perpX + rz * perpZ
      };
    };

    const marginU = 22;
    let minU = -marginU;
    let maxU = dist + marginU;
    let maxAbsV = 34;

    const inspectPt = (wx: number, wz: number, extraV = 12) => {
      const l = toLocal(wx, wz);
      minU = Math.min(minU, l.u - 16);
      maxU = Math.max(maxU, l.u + 16);
      maxAbsV = Math.max(maxAbsV, Math.abs(l.v) + extraV);
    };
    for (const pt of hole.fairwayPath) inspectPt(pt.x, pt.z, pt.halfWidth + 16);
    if (hole.fairwayContours) {
      for (const poly of hole.fairwayContours) {
        for (const pt of poly) inspectPt(pt.x, pt.z, 14);
      }
    }
    for (const b of hole.bunkers) inspectPt(b.x, b.z, Math.max(b.rx, b.rz) + 12);
    for (const w of hole.water) inspectPt(w.x, w.z, Math.max(w.rx, w.rz) + 14);
    inspectPt(hole.green.x, hole.green.z, Math.max(hole.green.rx, hole.green.rz) + 14);

    const spanU = maxU - minU;
    const padX = isLandscape ? 12 : 8;
    const padY = isLandscape ? 8 : 10;
    const availAlong = isLandscape ? targetW - padX * 2 : targetH - padY * 2;
    const availCross = isLandscape ? targetH - padY * 2 : targetW - padX * 2;
    const scale = Math.min(availAlong / spanU, availCross / (maxAbsV * 2));
    const crossOffset = isLandscape ? targetH * 0.5 : targetW * 0.5;
    const startAlong = isLandscape
      ? padX + (availAlong - spanU * scale) * 0.5
      : targetH - padY - (availAlong - spanU * scale) * 0.5;

    const toPx = (wx: number, wz: number): [number, number] => {
      const { u, v } = toLocal(wx, wz);
      if (isLandscape) {
        const px = startAlong + (u - minU) * scale;
        const py = crossOffset - v * scale;
        return [px, py];
      }
      // Portrait: Tee at bottom, Green at top
      const py = startAlong - (u - minU) * scale;
      const px = crossOffset + v * scale;
      return [px, py];
    };

    if (!m.lineArtOnly && this.cachedHole === hole && this.cachedTee === teeCat &&
        this.background.width === pxW && this.background.height === pxH) {
      ctx.drawImage(this.background, 0, 0, targetW, targetH);
    } else {
      const drawZonePolygon = (
        x: number,
        z: number,
        rx: number,
        rz: number,
        rot = 0,
        contour?: Vec2[],
        expandScale = 1
      ) => {
        ctx.beginPath();
        if (contour && contour.length >= 3) {
          const sampled = sampleOrganicContour(contour, 3);
          sampled.forEach((pt, idx) => {
            const sx = x + (pt.x - x) * expandScale;
            const sz = z + (pt.z - z) * expandScale;
            const [px, py] = toPx(sx, sz);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
        } else {
          const segs = 22;
          for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            const lx = Math.cos(a) * rx * expandScale;
            const lz = Math.sin(a) * rz * expandScale;
            const wx = x + lx * Math.cos(rot) - lz * Math.sin(rot);
            const wz = z + lx * Math.sin(rot) + lz * Math.cos(rot);
            const [px, py] = toPx(wx, wz);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
      };

      const strokeCorridor = (extraWidthM: number, strokeStyle: string, fillStyle?: string) => {
        if (hole.fairwayContours && hole.fairwayContours.length > 0) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (const poly of hole.fairwayContours) {
            if (poly.length < 3) continue;
            const sampled = sampleOrganicContour(poly, 3);
            ctx.beginPath();
            sampled.forEach((pt, idx) => {
              const [px, py] = toPx(pt.x, pt.z);
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.closePath();
            if (fillStyle) {
              ctx.fillStyle = fillStyle;
              ctx.fill();
            }
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = Math.max(2, extraWidthM * 2 * scale);
            ctx.stroke();
          }
          // Connect tee smoothly into the outer rough silhouette
          const firstTarget = hole.fairwayPath[0] ?? hole.green;
          const [tx0, ty0] = toPx(tee.x, tee.z);
          const [tx1, ty1] = toPx(firstTarget.x, firstTarget.z);
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = Math.max(4, (10 + extraWidthM) * 2 * scale);
          ctx.beginPath();
          ctx.moveTo(tx0, ty0);
          ctx.lineTo(tx1, ty1);
          ctx.stroke();
          if (fillStyle) {
            drawZonePolygon(
              hole.green.x,
              hole.green.z,
              hole.green.rx + extraWidthM * 0.8,
              hole.green.rz + extraWidthM * 0.8,
              hole.green.rotation,
              hole.green.contour,
              1.25
            );
            ctx.fillStyle = fillStyle;
            ctx.fill();
          }
          return;
        }

        const spine: Vec2[] = [tee, ...hole.fairwayPath, { x: hole.green.x, z: hole.green.z }];
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < spine.length - 1; i++) {
          const a = spine[i];
          const b = spine[i + 1];
          const wa = ('halfWidth' in a ? (a as { halfWidth: number }).halfWidth : 10) + extraWidthM;
          const wb = ('halfWidth' in b ? (b as { halfWidth: number }).halfWidth : 10) + extraWidthM;
          const [ax, ay] = toPx(a.x, a.z);
          const [bx, by] = toPx(b.x, b.z);
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = Math.max(4, (wa + wb) * scale);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        if (fillStyle) {
          drawZonePolygon(
            hole.green.x,
            hole.green.z,
            hole.green.rx + extraWidthM * 0.8,
            hole.green.rz + extraWidthM * 0.8,
            hole.green.rotation,
            hole.green.contour,
            1.25
          );
          ctx.fillStyle = fillStyle;
          ctx.fill();
        }
      };

      if (m.lineArtOnly) {
        // Nordic architectural topographic schematic — fine delicate strokes, zero box fill
        strokeCorridor(10, 'rgba(44, 58, 68, 0.42)');
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        strokeCorridor(8.4, '#000000');
        ctx.restore();

        ctx.strokeStyle = m.border;
        ctx.lineWidth = 1.1;
        for (const w of hole.water) {
          drawZonePolygon(w.x, w.z, w.rx, w.rz, w.rotation, w.contour, 1);
          ctx.fillStyle = m.water;
          ctx.fill();
          ctx.stroke();
        }
        for (const b of hole.bunkers) {
          drawZonePolygon(b.x, b.z, b.rx, b.rz, b.rotation, b.contour, 1);
          ctx.stroke();
        }
        drawZonePolygon(hole.green.x, hole.green.z, hole.green.rx, hole.green.rz, hole.green.rotation, hole.green.contour, 1);
        ctx.fillStyle = m.green;
        ctx.fill();
        ctx.stroke();

        // Subtle centerline sight dash
        const [bx, by] = toPx(ballX, ballZ);
        const [px, py] = toPx(pin.x, pin.z);
        ctx.strokeStyle = 'rgba(44, 58, 68, 0.55)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.setLineDash([]);

        // Ball & Pin dots
        ctx.fillStyle = '#2c3a44';
        ctx.beginPath();
        ctx.arc(bx, by, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 2.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Standard Golden-Hour (dark capsule inside card) or Sunlit (contoured frameless island with crisp white rim)
      if (m.strokeOutline) {
        // Sunlit white outer island contour outline + deep green outer rough silhouette
        strokeCorridor(11.5, m.strokeOutline, m.strokeOutline);
        for (const w of hole.water) {
          drawZonePolygon(w.x, w.z, w.rx + 4, w.rz + 4, w.rotation, w.contour, 1.15);
          ctx.fillStyle = m.strokeOutline;
          ctx.fill();
        }
      }

      // Outer contoured rough silhouette inside island/card
      strokeCorridor(8.5, m.rough, m.rough);

      // Fairway ribbon / sculpted contours
      if (hole.fairwayContours && hole.fairwayContours.length > 0) {
        ctx.fillStyle = m.fairway;
        for (const poly of hole.fairwayContours) {
          if (poly.length < 3) continue;
          const sampled = sampleOrganicContour(poly, 3);
          ctx.beginPath();
          sampled.forEach((pt, idx) => {
            const [px, py] = toPx(pt.x, pt.z);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const fwPts = hole.fairwayPath;
        if (fwPts.length >= 2) {
          for (let i = 0; i < fwPts.length - 1; i++) {
            const a = fwPts[i];
            const b = fwPts[i + 1];
            const [ax, ay] = toPx(a.x, a.z);
            const [bx, by] = toPx(b.x, b.z);
            ctx.strokeStyle = m.fairway;
            ctx.lineWidth = Math.max(3.5, (a.halfWidth + b.halfWidth) * scale);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
        }
      }

      // Water ponds
      for (const w of hole.water) {
        drawZonePolygon(w.x, w.z, w.rx, w.rz, w.rotation, w.contour, 1);
        ctx.fillStyle = m.water;
        ctx.fill();
      }

      // Bunkers
      for (const b of hole.bunkers) {
        drawZonePolygon(b.x, b.z, b.rx, b.rz, b.rotation, b.contour, 1);
        ctx.fillStyle = m.bunker;
        ctx.fill();
      }

      // Green & fringe
      drawZonePolygon(hole.green.x, hole.green.z, hole.green.rx, hole.green.rz, hole.green.rotation, hole.green.contour, 1.15);
      ctx.fillStyle = m.fairway;
      ctx.fill();

      drawZonePolygon(hole.green.x, hole.green.z, hole.green.rx, hole.green.rz, hole.green.rotation, hole.green.contour, 1);
      ctx.fillStyle = m.green;
      ctx.fill();

      // Tee dot
      const [tx, ty] = toPx(tee.x, tee.z);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
      ctx.fill();

      this.background.width = pxW;
      this.background.height = pxH;
      this.background.getContext('2d')!.drawImage(this.canvas, 0, 0);
      this.cachedHole = hole;
      this.cachedTee = teeCat;
    }

    // Aim trajectory & landing circle
    const landX = landing?.x ?? ballX + Math.sin(aimYawRad) * Math.min(clubMaxMeters, 235);
    const landZ = landing?.z ?? ballZ + Math.cos(aimYawRad) * Math.min(clubMaxMeters, 235);
    const [bx, by] = toPx(ballX, ballZ);
    const [lx, ly] = toPx(landX, landZ);
    const [px, py] = toPx(pin.x, pin.z);

    ctx.strokeStyle = m.line;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = m.line;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
    ctx.stroke();

    // Pin flag & dot
    ctx.fillStyle = m.pin;
    ctx.beginPath();
    ctx.arc(px, py, 2.7, 0, Math.PI * 2);
    ctx.fill();

    // Ball position
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = this.hudTheme === 'sunlit' ? '#13263a' : '#111812';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}
