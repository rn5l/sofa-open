import { getActiveHoles, type HoleDefinition, type TeeBoxCategory } from '@golf2/golf-core';

export interface PlayerRoundState {
  name: string;
  color: string;
  handicap: number;
  tee?: TeeBoxCategory;
  scores: Array<number | null>;
}

export function holeLabel(hole: HoleDefinition): string {
  return hole.name?.match(/^[ABC][1-9]\b/)?.[0] ?? String(hole.number);
}

export function stableford(player: PlayerRoundState, holes: HoleDefinition[]): number {
  // The A+C card assigns even indices to C, also when playing C first.
  const ca = holes.length === 18 && holes[0].number === 19 && holes[9].number === 1;
  // Nonstandard starts span three loops. Rank the 18 existing indices,
  // breaking ties in play order so every handicap stroke is assigned once.
  const mixed = holes.length === 18 && holes[0].number % 9 !== 1 &&
    /^[ABC][1-9]$/.test(holeLabel(holes[0]));
  const full = Math.floor(player.handicap / 18);
  const remainder = player.handicap % 18;
  return player.scores.reduce<number>((points, strokes, i) => {
    const hole = holes[i];
    if (strokes == null || !hole) return points;
    // Pair each odd stroke index with the following even one on the second lap.
    const repeat = i >= 9 && holes[i - 9].number === hole.number;
    const index = mixed
      ? 1 + holes.reduce((rank, h, j) => rank + Number(h.strokeIndex < hole.strokeIndex ||
          (h.strokeIndex === hole.strokeIndex && j < i)), 0)
      : hole.strokeIndex + Number(repeat || (ca && i < 9));
    const allowance = full + Number(index <= remainder);
    return points + Math.max(0, 2 + hole.par + allowance - strokes);
  }, 0);
}

export function formatRelativeToPar(diff: number): string {
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

export function getScoreLabel(strokes: number, par: number): { label: string; className: string } {
  if (strokes === 1) return { label: 'HOLE IN ONE!', className: 'eagle' };
  const diff = strokes - par;
  if (diff <= -2) return { label: 'EAGLE!', className: 'eagle' };
  if (diff === -1) return { label: 'BIRDIE!', className: 'birdie' };
  if (diff === 0) return { label: 'PAR', className: 'par' };
  if (diff === 1) return { label: 'BOGEY', className: 'bogey' };
  if (diff === 2) return { label: 'DOUBLE BOGEY', className: 'double' };
  return { label: `+${diff}`, className: 'double' };
}

function renderNineSection(
  holesSlice: HoleDefinition[],
  offset: number,
  subtotalLabel: string,
  players: PlayerRoundState[],
  teeCategory: TeeBoxCategory,
  activeHoleIdx: number,
  includeGrandTotal: boolean,
  allHoles: HoleDefinition[]
): string {
  const finalSection = includeGrandTotal || allHoles.length <= 9;
  const hasMen = players.some((p) => (p.tee ?? teeCategory) === 'men');
  const hasWomen = players.some((p) => (p.tee ?? teeCategory) === 'women');
  const mixedTees = hasMen && hasWomen;
  const subPar = holesSlice.reduce((sum, h) => sum + h.par, 0);
  const subDistMen = holesSlice.reduce((sum, h) => sum + h.distanceMen, 0);
  const subDistWomen = holesSlice.reduce((sum, h) => sum + h.distanceWomen, 0);
  const totalPar = allHoles.reduce((sum, h) => sum + h.par, 0);
  const totalDistMen = allHoles.reduce((sum, h) => sum + h.distanceMen, 0);
  const totalDistWomen = allHoles.reduce((sum, h) => sum + h.distanceWomen, 0);

  const headCells = holesSlice
    .map((h, i) => `<th${offset + i === activeHoleIdx ? ' style="color:#38d375"' : ''}>${holeLabel(h)}</th>`)
    .join('');
  const distCellsMen = holesSlice.map((h) => `<td>${h.distanceMen}</td>`).join('');
  const distCellsWomen = holesSlice.map((h) => `<td>${h.distanceWomen}</td>`).join('');
  const parCells = holesSlice.map((h) => `<td>${h.par}</td>`).join('');

  const playerRows = players
    .map((p) => {
      let subStrokes = 0;
      const cells = holesSlice
        .map((h, i) => {
          const s = p.scores[offset + i];
          if (s === null || s === undefined) return '<td>—</td>';
          subStrokes += s;
          const { className } = getScoreLabel(s, h.par);
          return `<td><span class="score-cell ${className}" style="padding:2px 6px">${s}</span></td>`;
        })
        .join('');

      let totalCell = '';
      if (includeGrandTotal) {
        let playedPar = 0;
        let playedStrokes = 0;
        p.scores.forEach((s, idx) => {
          if (s !== null && allHoles[idx]) {
            playedPar += allHoles[idx].par;
            playedStrokes += s;
          }
        });
        const rel = playedStrokes > 0 ? formatRelativeToPar(playedStrokes - playedPar) : 'E';
        totalCell = `<td><strong>${playedStrokes || '—'}</strong> <small style="opacity:0.75">(${rel})</small></td>`;
      }

      const pTee = p.tee ?? teeCategory;
      const teeTag = mixedTees
        ? ` <small style="color:${pTee === 'women' ? '#f87171' : '#facc15'};font-weight:700">${pTee === 'women' ? 'R' : 'G'}</small>`
        : '';
      return `
        <tr>
          <td><span style="color:${p.color}">●</span> ${p.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}${teeTag}</td>
          ${cells}
          <td><strong>${subStrokes || '—'}</strong></td>
          ${totalCell}
          ${finalSection ? `<td>${stableford(p, allHoles)}</td>` : ''}
        </tr>
      `;
    })
    .join('');

  return `
    <thead>
      <tr>
        <th>${allHoles.length > 9 ? (offset ? '10–18' : '1–9') : 'Loch'}</th>
        ${headCells}
        <th>${subtotalLabel}</th>
        ${includeGrandTotal ? '<th>Total</th>' : ''}
        ${finalSection ? '<th>Stableford<br>netto</th>' : ''}
      </tr>
    </thead>
    <tbody>
      ${mixedTees ? `
      <tr>
        <td>Meter (Gelb)</td>
        ${distCellsMen}
        <td><strong>${subDistMen} m</strong></td>
        ${includeGrandTotal ? `<td><strong>${totalDistMen} m</strong></td>` : ''}
        ${finalSection ? '<td rowspan="3"></td>' : ''}
      </tr>
      <tr>
        <td>Meter (Rot)</td>
        ${distCellsWomen}
        <td><strong>${subDistWomen} m</strong></td>
        ${includeGrandTotal ? `<td><strong>${totalDistWomen} m</strong></td>` : ''}
      </tr>` : `
      <tr>
        <td>Meter (${teeCategory === 'women' ? 'Rot' : 'Gelb'})</td>
        ${teeCategory === 'women' ? distCellsWomen : distCellsMen}
        <td><strong>${teeCategory === 'women' ? subDistWomen : subDistMen} m</strong></td>
        ${includeGrandTotal ? `<td><strong>${teeCategory === 'women' ? totalDistWomen : totalDistMen} m</strong></td>` : ''}
        ${finalSection ? '<td rowspan="2"></td>' : ''}
      </tr>`}
      <tr>
        <td>Par</td>
        ${parCells}
        <td><strong>${subPar}</strong></td>
        ${includeGrandTotal ? `<td><strong>${totalPar}</strong></td>` : ''}
      </tr>
      ${playerRows}
    </tbody>
  `;
}

export function renderScorecardTable(
  tableEl: HTMLTableElement,
  players: PlayerRoundState[],
  teeCategory: TeeBoxCategory,
  activeHoleIdx: number,
  holes: HoleDefinition[] = getActiveHoles()
): void {
  if (holes.length <= 9) {
    tableEl.innerHTML = renderNineSection(holes, 0, 'Gesamt', players, teeCategory, activeHoleIdx, false, holes);
    return;
  }
  const front = holes.slice(0, 9);
  const back = holes.slice(9);
  tableEl.innerHTML =
    renderNineSection(front, 0, 'Out', players, teeCategory, activeHoleIdx, false, holes) +
    renderNineSection(back, 9, 'In', players, teeCategory, activeHoleIdx, true, holes);
}
