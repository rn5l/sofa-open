import {
  getAssetDef,
  getAssetParamValue,
  getPinPosition,
  getRawGreenTerrainPreview,
  getSurfaceLabelDe,
  invalidateCoastlineCache,
  invalidateContourCache,
  listAssetsByCategory,
  resolveZoneAssetId,
  sampleHoleTerrain,
  sampleTerrainNormal,
  setRaceTrackConfig,
  setRawGreenTerrainPreview,
  type CourseDefinition,
  type ElevationNode,
  type GameQuality,
  type HoleDefinition,
  type SharedZoneSurface,
  type Vec2
} from '@golf2/golf-core';
import { evaluateZoneVegetation, type CullMode } from '../../scene/builders/AreaAssetBuilder';
import { CourseCullGuards } from '../../scene/builders/CourseCullGuards';
import { simplifyContour, smoothContour } from './EditorDraftTool';
import { getPolyCenter, type Selection } from './types';

export interface InspectorCallbacks {
  course: CourseDefinition;
  hole: HoleDefinition;
  selection: Selection;
  overlayId: string;
  quality: GameQuality;
  cullMode: CullMode;
  onMutate: (message: string, scope: 'hole' | 'course') => void;
  onSelect: (sel: Selection) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onFocusPoint: (pt: Vec2) => void;
  onToggleRawGreenPreview?: () => void;
  getElevationList: (scope: 'course' | 'hole' | 'green') => ElevationNode[];
}

let autoTargetSlopePct = 10;

function findOptimalTerrainWeightForMaxSlope(hole: HoleDefinition, targetMaxPct: number): number {
  const prevTw = hole.green.terrainWeight;
  const prevRaw = getRawGreenTerrainPreview();
  const evalAt = (tw: number) => {
    hole.green.terrainWeight = tw;
    setRawGreenTerrainPreview(false);
    return measureGreenMaxSlopePct(hole).current;
  };
  try {
    if (evalAt(1) <= targetMaxPct) return 1;
    if (evalAt(0) > targetMaxPct) return 0;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) * 0.5;
      if (evalAt(mid) <= targetMaxPct) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo * 100) / 100;
  } finally {
    hole.green.terrainWeight = prevTw;
    setRawGreenTerrainPreview(prevRaw);
  }
}

function measureGreenMaxSlopePct(hole: HoleDefinition): { current: number; raw: number } {
  const g = hole.green;
  const rx = Math.max(5, g.rx);
  const rz = Math.max(5, g.rz);
  const sampleMax = () => {
    let maxSlope = 0;
    const step = 1.5;
    for (let dx = -rx; dx <= rx; dx += step) {
      for (let dz = -rz; dz <= rz; dz += step) {
        const px = g.x + dx;
        const pz = g.z + dz;
        if (sampleHoleTerrain(hole, px, pz).surface !== 'green') continue;
        const n = sampleTerrainNormal(hole, px, pz);
        const s = (Math.hypot(n.nx, n.nz) / n.ny) * 100;
        if (s > maxSlope) maxSlope = s;
      }
    }
    return maxSlope;
  };
  const prev = getRawGreenTerrainPreview();
  try {
    setRawGreenTerrainPreview(false);
    const current = sampleMax();
    setRawGreenTerrainPreview(true);
    const raw = sampleMax();
    return { current, raw };
  } finally {
    setRawGreenTerrainPreview(prev);
  }
}

function movePointGroup(points: Vec2[], axis: keyof Vec2, delta: number): void {
  for (const p of points) p[axis] += delta;
}

export function renderEditorInspector(container: HTMLElement, cb: InspectorCallbacks): void {
  const { course, hole, selection: sel } = cb;
  container.innerHTML = '';

  if (!sel) {
    container.innerHTML =
      '<h2>Keine Auswahl</h2><p class="muted-note">Klicke auf der Karte auf ein Element oder wähle es oben über die Suche aus. Doppelklick auf eine Kante fügt einen neuen Punkt ein.</p>';
    return;
  }

  const title = document.createElement('h2');
  container.appendChild(title);

  const addInfo = (text: string, tone: 'neutral' | 'ok' | 'warn' = 'neutral') => {
    const el = document.createElement('div');
    el.className = `inspector-badge tone-${tone}`;
    el.textContent = text;
    container.appendChild(el);
  };

  const addNumber = (label: string, value: number, step: number, onChange: (v: number) => void, scope: 'hole' | 'course' = 'hole') => {
    const row = document.createElement('label');
    row.className = 'field';
    const span = document.createElement('span');
    span.textContent = label;
    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(step);
    input.value = String(Math.round(value * 1000) / 1000);
    input.addEventListener('change', () => {
      const parsed = Number(input.value);
      if (Number.isFinite(parsed)) {
        onChange(parsed);
        cb.onMutate(`${label} aktualisiert`, scope);
      }
    });
    row.append(span, input);
    container.appendChild(row);
  };

  const addSlider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    unit: string,
    onChange: (v: number) => void,
    scope: 'hole' | 'course' = 'course'
  ) => {
    const row = document.createElement('label');
    row.className = 'field field-slider';
    const span = document.createElement('span');
    span.textContent = label;
    const wrap = document.createElement('div');
    wrap.className = 'slider-wrap';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    const valEl = document.createElement('output');
    valEl.textContent = `${Math.round(value * 100) / 100}${unit}`;
    input.addEventListener('input', () => {
      valEl.textContent = `${Math.round(Number(input.value) * 100) / 100}${unit}`;
    });
    input.addEventListener('change', () => {
      onChange(Number(input.value));
      cb.onMutate(`${label} aktualisiert`, scope);
    });
    wrap.append(input, valEl);
    row.append(span, wrap);
    container.appendChild(row);
  };

  const addText = (label: string, value: string, onChange: (v: string) => void, scope: 'hole' | 'course' = 'course') => {
    const row = document.createElement('label');
    row.className = 'field';
    const span = document.createElement('span');
    span.textContent = label;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = value;
    input.addEventListener('change', () => {
      onChange(input.value.trim());
      cb.onMutate(`${label} aktualisiert`, scope);
    });
    row.append(span, input);
    container.appendChild(row);
  };

  const addSelect = (
    label: string,
    value: string,
    options: Array<{ value: string; label: string; group?: string }>,
    onChange: (v: string) => void,
    scope: 'hole' | 'course' = 'course'
  ) => {
    const row = document.createElement('label');
    row.className = 'field';
    const span = document.createElement('span');
    span.textContent = label;
    const selEl = document.createElement('select');
    const grouped = new Map<string, HTMLOptGroupElement>();
    for (const opt of options) {
      const optionEl = new Option(opt.label, opt.value);
      if (opt.group) {
        let g = grouped.get(opt.group);
        if (!g) {
          g = document.createElement('optgroup');
          g.label = opt.group;
          grouped.set(opt.group, g);
          selEl.add(g);
        }
        g.append(optionEl);
      } else {
        selEl.add(optionEl);
      }
    }
    selEl.value = value;
    selEl.addEventListener('change', () => {
      onChange(selEl.value);
      cb.onMutate(`${label} geändert`, scope);
    });
    row.append(span, selEl);
    container.appendChild(row);
  };

  const addPosition = (pt: Vec2, prefix = '', scope: 'hole' | 'course' = 'hole', onMove?: (axis: keyof Vec2, d: number) => void) => {
    addNumber(`${prefix}X (m)`, pt.x, 0.5, (v) => {
      const d = v - pt.x;
      pt.x = Number(v.toFixed(2));
      onMove?.('x', d);
    }, scope);
    addNumber(`${prefix}Z (m)`, pt.z, 0.5, (v) => {
      const d = v - pt.z;
      pt.z = Number(v.toFixed(2));
      onMove?.('z', d);
    }, scope);
  };

  const addContourTools = (
    pts: Vec2[],
    closed: boolean,
    changed: () => void,
    scope: 'hole' | 'course' = 'course',
    replacePoints?: (next: Vec2[]) => void
  ) => {
    const row = document.createElement('div');
    row.className = 'btn-row';
    const scalePoly = (factor: number) => {
      const c = getPolyCenter(pts);
      for (const p of pts) {
        p.x = Number((c.x + (p.x - c.x) * factor).toFixed(1));
        p.z = Number((c.z + (p.z - c.z) * factor).toFixed(1));
      }
      changed();
      cb.onMutate('Größe angepasst', scope);
    };
    const mkBtn = (text: string, onClick: () => void, cls?: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (cls) b.className = cls;
      b.addEventListener('click', onClick);
      return b;
    };
    const insertMidpoint = (afterIdx: number) => {
      const a = pts[afterIdx];
      const b = pts[(afterIdx + 1) % pts.length];
      if (!a || !b) return;
      const mid = {
        x: Number(((a.x + b.x) * 0.5).toFixed(1)),
        z: Number(((a.z + b.z) * 0.5).toFixed(1))
      };
      const insIdx = afterIdx + 1;
      pts.splice(insIdx, 0, mid);
      changed();
      cb.onSelect({ ...(sel as NonNullable<Selection>), pointIndex: insIdx } as Selection);
      cb.onMutate('Konturpunkt eingefügt', scope);
    };
    row.append(
      mkBtn('−10 %', () => scalePoly(0.9)),
      mkBtn('+10 %', () => scalePoly(1.1))
    );
    if (replacePoints) {
      row.append(
        mkBtn('Glätten', () => {
          replacePoints(smoothContour(pts, closed));
          changed();
          cb.onMutate('Kontur geglättet', scope);
        }),
        mkBtn('Vereinfachen', () => {
          replacePoints(simplifyContour(pts, 1.8, closed));
          changed();
          cb.onMutate('Kontur vereinfacht', scope);
        })
      );
    }
    const selPt = (sel as { pointIndex?: number }).pointIndex;
    if (selPt !== undefined && pts[selPt]) {
      addInfo(`Punkt #${selPt + 1} von ${pts.length} · Klick auf „+“ an Kante fügt Punkt ein`);
      addPosition(pts[selPt], 'Punkt ', scope, () => changed());
      if (closed || selPt > 0) {
        row.append(
          mkBtn('+ Punkt davor', () => insertMidpoint((selPt - 1 + pts.length) % pts.length))
        );
      }
      if (closed || selPt < pts.length - 1) {
        row.append(mkBtn('+ Punkt danach', () => insertMidpoint(selPt)));
      }
      if (pts.length > (closed ? 3 : 2)) {
        row.append(
          mkBtn('Punkt löschen', () => {
            pts.splice(selPt, 1);
            changed();
            const { pointIndex: _p, ...rest } = sel as { pointIndex?: number } & NonNullable<Selection>;
            cb.onSelect(rest as Selection);
            cb.onMutate('Konturpunkt gelöscht', scope);
          })
        );
      }
    } else if (pts.length >= 2) {
      addInfo('Tipp: Auf das „+“ an einer Kante klicken oder doppelklicken, um einen Punkt einzufügen.');
      row.append(mkBtn('+ Punkt einfügen', () => insertMidpoint(0)));
    }
    container.appendChild(row);
  };

  const addActionRow = (opts: { canDuplicate?: boolean; canDelete?: boolean; deleteLabel?: string }) => {
    const row = document.createElement('div');
    row.className = 'btn-row';
    if (opts.canDuplicate) {
      const dup = document.createElement('button');
      dup.type = 'button';
      dup.textContent = 'Duplizieren (Strg+D)';
      dup.addEventListener('click', () => cb.onDuplicate());
      row.appendChild(dup);
    }
    if (opts.canDelete) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'danger';
      del.textContent = opts.deleteLabel ?? 'Löschen (Entf)';
      del.addEventListener('click', () => cb.onDelete());
      row.appendChild(del);
    }
    if (row.children.length > 0) container.appendChild(row);
  };

  if (sel.kind === 'sharedZone' && course.sharedZones?.[sel.index]) {
    const sz = course.sharedZones[sel.index];
    const effAssetId = resolveZoneAssetId(sz, course);
    const effAsset = getAssetDef(effAssetId);
    title.textContent = `Fläche: ${sz.id} (${sz.contour.length} Pkt.)`;

    // Live instance evaluation matching 3D rendering 1:1
    const pin = getPinPosition(hole);
    const route = [hole.teeMen, hole.teeWomen, ...hole.fairwayPath, pin];
    const report = evaluateZoneVegetation(sz, course, route, cb.quality, cb.cullMode, new CourseCullGuards(course));
    if (effAsset?.fieldColors) {
      addInfo('Geländeangepasstes 18-m-Feld (ohne Flackern)', 'ok');
    } else if (effAssetId === 'water_pond' || effAssetId === 'play_surface') {
      addInfo(`Spielfläche: ${getSurfaceLabelDe(sz.surface)}`, 'ok');
    } else if (report.culledByDistance) {
      addInfo('Aktuell außerhalb der TV-Reichweite (im Editor-Modus sichtbar)', 'warn');
    } else if (report.totalCount === 0) {
      addInfo(`0 Elemente — ${report.blockedByBufferCount}× durch Puffer verdeckt oder zu schmal`, 'warn');
    } else {
      const parts: string[] = [];
      if (report.woodlandCount > 0) parts.push(`${report.woodlandCount} Bäume`);
      if (report.shrubCount > 0) parts.push(`${report.shrubCount} Büsche`);
      if (report.bloomCount > 0) parts.push(`${report.bloomCount} Hortensien`);
      if (report.tuftCount > 0) parts.push(`${report.tuftCount} Grasbüschel`);
      if (report.usedFallbackSample) parts.push('Fallback aktiv');
      addInfo(`Vorschau: ${parts.join(' · ')}`, 'ok');
    }

    addText('ID', sz.id, (v) => {
      if (v) sz.id = v;
    });

    // Separate Physics Role vs Visual Asset!
    const surfaces: SharedZoneSurface[] = [
      'kulisse',
      'deep_rough',
      'ob',
      'water',
      'fairway',
      'green',
      'bunker',
      'driving_range',
      'forest'
    ];
    addSelect(
      'Funktion (Physik)',
      sz.surface,
      surfaces.map((s) => ({ value: s, label: getSurfaceLabelDe(s) })),
      (v) => {
        delete sz.woodland;
        sz.surface = v as SharedZoneSurface;
      }
    );

    const areaAssets = listAssetsByCategory('area');
    addSelect(
      'Asset (Optik)',
      effAssetId,
      areaAssets.map((a) => ({ value: a.id, label: a.labelDe, group: a.groupDe })),
      (v) => {
        sz.asset = v;
        const chosen = getAssetDef(v);
        if (chosen?.defaultSurface && !chosen.allowedSurfaces?.includes(sz.surface)) {
          sz.surface = chosen.defaultSurface;
        }
      }
    );

    if (effAsset?.hintDe) addInfo(effAsset.hintDe);

    // Dynamic parameter sliders driven by ASSET_REGISTRY
    if (effAsset) {
      for (const param of effAsset.params) {
        const cur = param.key === 'depth' ? (sz.depth ?? param.defaultValue) : getAssetParamValue(sz, effAsset, param.key);
        addSlider(param.labelDe, cur, param.min, param.max, param.step, param.unit ?? '', (val) => {
          if (param.key === 'depth') {
            sz.depth = val;
          } else {
            sz.assetParams = { ...(sz.assetParams ?? {}), [param.key]: val };
          }
        });
      }
    }

    const changed = () => invalidateContourCache(sz.contour);
    addContourTools(sz.contour, true, changed, 'course', (next) => {
      sz.contour = next;
    });
    addActionRow({ canDuplicate: true, canDelete: true, deleteLabel: 'Fläche löschen (Entf)' });
  } else if (sel.kind === 'structure' && course.structures?.[sel.index]) {
    const st = course.structures[sel.index];
    const asset = getAssetDef(st.kind);
    title.textContent = st.id ?? asset?.labelDe ?? st.kind;
    addText('ID', st.id ?? '', (v) => {
      if (v) st.id = v;
      else delete st.id;
    });
    addPosition(st, '', 'course', (axis, d) => movePointGroup(st.points ?? [], axis, d));
    addSlider('Skalierung', st.scale ?? st.params?.scale ?? 1, 0.35, 3, 0.05, '×', (v) => {
      st.scale = v;
    });
    if (st.kind !== 'seawall' && st.kind !== 'practice_flag') {
      const deg = Math.round(((st.yaw ?? (st.kind === 'greenkeeper' ? 0.28 : 0)) * 180) / Math.PI);
      addSlider('Drehung', deg, -180, 180, 1, '°', (v) => {
        st.yaw = (v * Math.PI) / 180;
      });
    }
    if (st.kind === 'abschlaghaus_arc') addNumber('Bogenradius (m)', st.radius ?? 64, 0.5, (v) => { st.radius = Math.max(1, v); }, 'course');
    if (st.kind === 'lighthouse' || st.kind === 'sea_rock') {
      addNumber('Radius (m)', st.radius ?? 4.2, 0.5, (v) => { st.radius = Math.max(0.5, v); }, 'course');
      addNumber('Höhe (m)', st.height ?? 38, 1, (v) => { st.height = Math.max(1, v); }, 'course');
    }
    if (st.kind === 'clubhouse' || st.kind === 'lodge' || st.kind === 'sylt_hangar' || st.kind === 'brick_bridge' || st.kind === 'flower_bed' || st.kind === 'villa' || st.kind === 'tennis_court') {
      addNumber('Breite (m)', st.width ?? 16, 0.5, (v) => { st.width = Math.max(1, v); }, 'course');
      addNumber('Tiefe (m)', st.depth ?? 12, 0.5, (v) => { st.depth = Math.max(1, v); }, 'course');
      if (st.kind !== 'brick_bridge' && st.kind !== 'flower_bed' && st.kind !== 'tennis_court') {
        addNumber('Höhe (m)', st.height ?? 9, 0.5, (v) => { st.height = Math.max(1, v); }, 'course');
      }
    }
    if (st.points?.length) {
      addContourTools(st.points, false, () => {}, 'course', (next) => {
        st.points = next;
      });
    }
    addActionRow({ canDuplicate: true, canDelete: true, deleteLabel: 'Objekt löschen (Entf)' });
  } else if (sel.kind === 'path' && course.environment?.paths?.[sel.index]) {
    const path = course.environment.paths[sel.index];
    const effSurface = path.surface ?? (path.width >= 5.2 ? 'dark_gravel' : 'gravel');
    const surfaceLabel: Record<string, string> = {
      gravel: 'Kiesweg (hell)',
      dark_gravel: 'Schotter (dunkel)',
      asphalt: 'Asphaltstraße',
      sand: 'Sandweg'
    };
    title.textContent = `Weg #${sel.index + 1} · ${surfaceLabel[effSurface] ?? effSurface}`;
    addSelect(
      'Belag',
      effSurface,
      [
        { value: 'gravel', label: 'Kiesweg (hell)' },
        { value: 'dark_gravel', label: 'Schotterweg (dunkel)' },
        { value: 'asphalt', label: 'Asphaltstraße' },
        { value: 'sand', label: 'Sandweg' }
      ],
      (v) => {
        path.surface = v as typeof path.surface;
      }
    );
    addSelect(
      'Koppelzaun',
      path.fence ?? 'none',
      [
        { value: 'none', label: 'Kein Zaun' },
        { value: 'left', label: 'Links (in Zeichenrichtung)' },
        { value: 'right', label: 'Rechts (in Zeichenrichtung)' },
        { value: 'both', label: 'Beidseitig' }
      ],
      (v) => {
        if (v === 'none') {
          delete path.fence;
          delete path.fenceMinX;
        } else {
          path.fence = v as typeof path.fence;
        }
      }
    );
    addSlider('Breite', path.width, 1, 20, 0.25, ' m', (v) => {
      path.width = v;
    });
    addContourTools(path.points, false, () => {}, 'course', (next) => {
      path.points = next;
    });
    addActionRow({ canDuplicate: true, canDelete: true, deleteLabel: 'Weg löschen (Entf)' });
  } else if (sel.kind === 'tree' || sel.kind === 'courseTree') {
    const list = sel.kind === 'courseTree' ? (course.trees ?? []) : hole.trees;
    const t = list[sel.index];
    if (!t) return;
    title.textContent = `${t.kind === 'bush' ? 'Einzelbusch' : 'Einzelbaum'} #${sel.index + 1}`;
    addPosition(t, '', sel.kind === 'courseTree' ? 'course' : 'hole');
    addSelect(
      'Asset-Typ',
      t.kind ?? 'deciduous',
      [
        { value: 'deciduous', label: 'Laubbaum' },
        { value: 'pine', label: 'Kiefer' },
        { value: 'cypress', label: 'Zypresse' },
        { value: 'poplar', label: 'Pappel' },
        { value: 'bush', label: 'Einzelbusch' }
      ],
      (v) => {
        t.kind = v as typeof t.kind;
      },
      sel.kind === 'courseTree' ? 'course' : 'hole'
    );
    addSlider('Skalierung', t.scale ?? 1, 0.35, 3, 0.05, '×', (v) => {
      t.scale = v;
    }, sel.kind === 'courseTree' ? 'course' : 'hole');
    addActionRow({ canDuplicate: true, canDelete: true, deleteLabel: 'Entfernen (Entf)' });
  } else if (sel.kind === 'bunker' && hole.bunkers[sel.index]) {
    const b = hole.bunkers[sel.index];
    title.textContent = `Bunker #${sel.index + 1}`;
    addPosition(b, '', 'hole', (axis, d) => movePointGroup(b.contour ?? [], axis, d));
    addNumber('Tiefe (m)', b.depth ?? 0.72, 0.05, (v) => { b.depth = Math.max(0.1, v); });
    if (b.contour) {
      addContourTools(b.contour, true, () => invalidateContourCache(b.contour!), 'hole', (next) => {
        b.contour = next;
      });
    }
    addActionRow({ canDuplicate: true, canDelete: true, deleteLabel: 'Bunker löschen (Entf)' });
  } else if (sel.kind === 'water' && hole.water[sel.index]) {
    const w = hole.water[sel.index];
    title.textContent = `Wasserhindernis #${sel.index + 1}`;
    addPosition(w, '', 'hole', (axis, d) => movePointGroup(w.contour ?? [], axis, d));
    addNumber('Tiefe (m)', w.depth ?? 0.35, 0.05, (v) => { w.depth = Math.max(0.1, v); });
    if (w.contour) {
      addContourTools(w.contour, true, () => invalidateContourCache(w.contour!), 'hole', (next) => {
        w.contour = next;
      });
    }
    addActionRow({ canDuplicate: true, canDelete: true, deleteLabel: 'Wasser löschen (Entf)' });
  } else if (sel.kind === 'green') {
    title.textContent = `Loch ${hole.number} · Grün`;
    const isRawPreview = getRawGreenTerrainPreview();
    const slopes = measureGreenMaxSlopePct(hole);
    const curPct = slopes.current.toFixed(1).replace('.', ',');
    const rawPct = slopes.raw.toFixed(1).replace('.', ',');
    if (isRawPreview) {
      addInfo(`Original-Ansicht aktiv (ohne Glättung — nicht gespeichert) · Gefälle: ${rawPct} %`, 'warn');
    } else {
      addInfo(
        `Max. Gefälle: ${curPct} % (Original: ${rawPct} %)`,
        slopes.current <= 6 ? 'ok' : slopes.current <= 10 ? 'neutral' : 'warn'
      );
    }
    addPosition(hole.green, '', 'hole', (axis, d) => movePointGroup(hole.green.contour ?? [], axis, d));
    addNumber('Höhe (m)', hole.green.elevation, 0.1, (v) => { hole.green.elevation = v; });
    addNumber('Neigung X', hole.green.slopeX, 0.005, (v) => { hole.green.slopeX = v; });
    addNumber('Neigung Z', hole.green.slopeZ, 0.005, (v) => { hole.green.slopeZ = v; });
    const currentTw = hole.green.terrainWeight !== undefined ? hole.green.terrainWeight : (course.heightmap ? 1 : 0);
    addSlider(
      'Geländetreue (Original)',
      Math.round(currentTw * 100),
      0,
      100,
      1,
      ' %',
      (pct) => {
        hole.green.terrainWeight = Number((pct / 100).toFixed(2));
      },
      'hole'
    );
    const gRow = document.createElement('div');
    gRow.className = 'btn-row';
    if (cb.onToggleRawGreenPreview) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.textContent = isRawPreview ? 'Glättung zeigen' : 'Original vergleichen';
      toggleBtn.addEventListener('click', () => cb.onToggleRawGreenPreview?.());
      gRow.appendChild(toggleBtn);
    }
    const applyAllBtn = document.createElement('button');
    applyAllBtn.type = 'button';
    applyAllBtn.textContent = 'Auf alle Grüns';
    applyAllBtn.addEventListener('click', () => {
      const tw = hole.green.terrainWeight !== undefined ? hole.green.terrainWeight : (course.heightmap ? 1 : 0);
      for (const h of course.holes) {
        h.green.terrainWeight = tw;
      }
      cb.onMutate(`Geländetreue (${Math.round(tw * 100)} %) auf alle Grüns angewendet`, 'course');
    });
    gRow.appendChild(applyAllBtn);
    container.appendChild(gRow);

    // Auto-Glättung: maximales Original-Gelände unterhalb eines Ziel-Gefälles (z. B. 6 %)
    const autoRow = document.createElement('label');
    autoRow.className = 'field';
    const autoSpan = document.createElement('span');
    autoSpan.textContent = 'Auto-Ziel max. (%)';
    const autoInput = document.createElement('input');
    autoInput.type = 'number';
    autoInput.min = '1';
    autoInput.max = '30';
    autoInput.step = '0.5';
    autoInput.value = String(autoTargetSlopePct);
    autoInput.addEventListener('change', () => {
      const v = Number(autoInput.value);
      if (Number.isFinite(v)) autoTargetSlopePct = Math.max(1, Math.min(30, v));
    });
    autoRow.append(autoSpan, autoInput);
    container.appendChild(autoRow);

    const autoBtnRow = document.createElement('div');
    autoBtnRow.className = 'btn-row';
    const autoOneBtn = document.createElement('button');
    autoOneBtn.type = 'button';
    autoOneBtn.textContent = 'Auto (Grün)';
    autoOneBtn.addEventListener('click', () => {
      const opt = findOptimalTerrainWeightForMaxSlope(hole, autoTargetSlopePct);
      hole.green.terrainWeight = opt;
      cb.onMutate(`Auto-Glättung Loch ${hole.number}: ${Math.round(opt * 100)} % Original (Ziel ≤ ${autoTargetSlopePct} %)`, 'hole');
    });
    const autoAllBtn = document.createElement('button');
    autoAllBtn.type = 'button';
    autoAllBtn.textContent = 'Auto (alle Grüns)';
    autoAllBtn.addEventListener('click', () => {
      for (const h of course.holes) {
        h.green.terrainWeight = findOptimalTerrainWeightForMaxSlope(h, autoTargetSlopePct);
      }
      cb.onMutate(`Auto-Glättung auf alle Grüns angewendet (Ziel ≤ ${autoTargetSlopePct} %)`, 'course');
    });
    autoBtnRow.append(autoOneBtn, autoAllBtn);
    container.appendChild(autoBtnRow);

    if (course.heightmap) {
      addSlider(
        'Höhenverstärkung (Kurs)',
        course.environment?.verticalScale ?? 1.0,
        0.5,
        2.5,
        0.05,
        '×',
        (v) => {
          if (course.environment) {
            course.environment.verticalScale = Number(v.toFixed(2));
          }
        },
        'course'
      );
    }
    if (hole.green.contour) {
      addContourTools(hole.green.contour, true, () => invalidateContourCache(hole.green.contour!), 'hole', (next) => {
        hole.green.contour = next;
      });
    }
  } else if (sel.kind === 'fairwayContour' && hole.fairwayContours?.[sel.polyIndex]) {
    const fc = hole.fairwayContours[sel.polyIndex];
    title.textContent = `Fairway-Fläche #${sel.polyIndex + 1} (${fc.length} Pkt.)`;
    addContourTools(fc, true, () => invalidateContourCache(fc), 'hole', (next) => {
      hole.fairwayContours![sel.polyIndex] = next;
    });
    addActionRow({ canDelete: (hole.fairwayContours?.length ?? 0) > 1, deleteLabel: 'Fairway-Fläche löschen' });
  } else if (sel.kind === 'fairway' && hole.fairwayPath[sel.index]) {
    const fp = hole.fairwayPath[sel.index];
    title.textContent = `Fairway-Punkt #${sel.index + 1}`;
    addPosition(fp, '', 'hole');
    addNumber('Halbe Breite (m)', fp.halfWidth, 0.5, (v) => { fp.halfWidth = Math.max(4, v); });
    addActionRow({ canDelete: hole.fairwayPath.length > 2, deleteLabel: 'Punkt löschen' });
  } else if (sel.kind === 'teeMen' || sel.kind === 'teeWomen' || sel.kind === 'pin') {
    title.textContent = sel.kind === 'pin' ? 'Fahnenposition' : sel.kind === 'teeMen' ? 'Abschlag Herren (Gelb)' : 'Abschlag Damen (Rot)';
    const pt = sel.kind === 'pin' ? getPinPosition(hole) : sel.kind === 'teeMen' ? hole.teeMen : hole.teeWomen;
    addPosition(pt, '', 'hole', (axis) => {
      if (sel.kind === 'pin') hole.green.pinOffset[axis] = pt[axis] - hole.green[axis];
    });
    if (sel.kind !== 'pin') {
      const tee = hole[sel.kind];
      addNumber('Radius X (m)', tee.rx ?? 4.8, 0.25, (v) => { tee.rx = Math.max(0.5, v); });
      addNumber('Radius Z (m)', tee.rz ?? 3.6, 0.25, (v) => { tee.rz = Math.max(0.5, v); });
    }
  } else if (sel.kind === 'elevationNode') {
    const list = cb.getElevationList(sel.scope);
    const node = list[sel.index];
    if (!node) return;
    title.textContent = `Höhenpunkt (${sel.scope === 'course' ? 'Platz' : sel.scope === 'hole' ? 'Loch' : 'Grün'} #${sel.index + 1})`;
    addPosition(node, '', sel.scope === 'course' ? 'course' : 'hole');
    addNumber('Höhe ± (m)', node.deltaY, sel.scope === 'green' ? 0.01 : 0.1, (v) => { node.deltaY = v; }, sel.scope === 'course' ? 'course' : 'hole');
    addNumber('Radius (m)', node.radius, 2, (v) => { node.radius = Math.max(2, v); }, sel.scope === 'course' ? 'course' : 'hole');
    addSelect(
      'Form',
      node.shape ?? 'smooth',
      [
        { value: 'smooth', label: 'Weich' },
        { value: 'plateau', label: 'Plateau' },
        { value: 'ridge', label: 'Rücken' }
      ],
      (v) => { node.shape = v as 'smooth' | 'plateau' | 'ridge'; },
      sel.scope === 'course' ? 'course' : 'hole'
    );
    addActionRow({ canDelete: true, deleteLabel: 'Höhenpunkt löschen (Entf)' });
  } else if (sel.kind === 'raceTrack' || sel.kind === 'outerTrack') {
    const track = course.environment?.[sel.kind];
    if (!track) return;
    title.textContent = sel.kind === 'raceTrack' ? 'Innenbahn' : 'Außenbahn';
    addNumber('Zentrum X (m)', track.centerX, 1, (v) => { track.centerX = v; if (sel.kind === 'raceTrack') setRaceTrackConfig(track); }, 'course');
    addNumber('Zentrum Z (m)', track.centerZ, 1, (v) => { track.centerZ = v; if (sel.kind === 'raceTrack') setRaceTrackConfig(track); }, 'course');
    addNumber('Gerade halbe Länge (m)', track.straightHalfLen, 1, (v) => { track.straightHalfLen = Math.max(0, v); }, 'course');
    addNumber('Kurvenradius (m)', track.radius, 1, (v) => { track.radius = Math.max(track.halfWidth + 1, v); }, 'course');
    addNumber('Halbe Breite (m)', track.halfWidth, 0.25, (v) => { track.halfWidth = Math.max(0.25, v); }, 'course');
  } else if (sel.kind === 'coastline' && course.environment?.coastline) {
    const coast = course.environment.coastline;
    const poly = (sel.beach ? coast.beachContours : coast.landPolygons)?.[sel.polyIndex];
    title.textContent = sel.beach ? 'Strand-Kontur' : 'Küstenlinie';
    if (!sel.beach) {
      addNumber('Meeresspiegel (m)', coast.seaLevelY, 0.5, (v) => {
        coast.seaLevelY = v;
        invalidateCoastlineCache(coast);
      }, 'course');
      addNumber('Klippenhöhe (m)', coast.cliffHeightM, 1, (v) => { coast.cliffHeightM = Math.max(0, v); }, 'course');
      addNumber('Übergang (m)', coast.cliffTransitionM, 1, (v) => { coast.cliffTransitionM = Math.max(6, v); }, 'course');
    }
    if (poly) {
      addContourTools(poly, true, () => {
        invalidateContourCache(poly);
        invalidateCoastlineCache(coast);
      }, 'course');
    }
  } else if (sel.kind === 'reference') {
    title.textContent = 'Referenzkarte ausrichten';
    const ov = course.environment?.referenceOverlays?.find((e) => e.id === cb.overlayId);
    if (!ov) {
      addInfo('Bitte zuerst links eine Referenzkarte auswählen.');
      return;
    }
    addNumber('Ursprung X (m)', ov.originX, 0.5, (v) => { ov.originX = v; }, 'course');
    addNumber('Ursprung Z (m)', ov.originZ, 0.5, (v) => { ov.originZ = v; }, 'course');
    addNumber('Skalierung X', ov.scaleX, 0.005, (v) => { ov.scaleX = Math.max(0.001, v); }, 'course');
    addNumber('Skalierung Z', ov.scaleZ, 0.005, (v) => { ov.scaleZ = Math.max(0.001, v); }, 'course');
    addNumber('Drehung (°)', (ov.rotationRad * 180) / Math.PI, 0.1, (v) => { ov.rotationRad = (v * Math.PI) / 180; }, 'course');
  } else if (sel.kind === 'obStrip' && hole.obStrips?.[sel.index]) {
    const area = hole.obStrips[sel.index];
    title.textContent = `OB-Streifen #${sel.index + 1}`;
    addPosition(area, '', 'hole');
    addNumber('Halbe Breite (m)', area.rx, 0.5, (v) => { area.rx = Math.max(0.25, v); });
    addNumber('Halbe Tiefe (m)', area.rz, 0.5, (v) => { area.rz = Math.max(0.25, v); });
  }
}
