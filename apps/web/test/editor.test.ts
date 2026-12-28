import { strict as assert } from 'node:assert';
import test from 'node:test';
import { setActiveCourse, getActiveCourse } from '@golf2/golf-core';
import { EditorHistory } from '../src/editors/editor/EditorHistory';
import {
  computePolygonAreaM2,
  computePolylineLengthM,
  findClosestSegmentInsertIndex,
  simplifyContour,
  smoothContour
} from '../src/editors/editor/EditorDraftTool';
import { validateCourseForEditor } from '../src/editors/editor/EditorValidation';
import { evaluateZoneVegetation } from '../src/scene/builders/AreaAssetBuilder';
import { CourseCullGuards } from '../src/scene/builders/CourseCullGuards';

test('EditorHistory tracks dirty state, undo, redo, and caps stack', () => {
  const course = setActiveCourse('dortmund');
  const clone = JSON.parse(JSON.stringify({ ...course, heightmap: undefined }));
  const history = new EditorHistory();
  history.initCourse(clone);
  assert.equal(history.isDirty(), false);
  assert.equal(history.canUndo(), false);

  clone.name = 'Dortmund Test';
  assert.equal(history.commit(clone), true);
  assert.equal(history.isDirty(), true);
  assert.equal(history.canUndo(), true);
  // Identical commit is a no-op
  assert.equal(history.commit(clone), false);

  const undone = history.undo();
  assert.ok(undone);
  assert.notEqual(JSON.parse(undone).name, 'Dortmund Test');
  assert.equal(history.isDirty(), false);
  assert.equal(history.canRedo(), true);

  const redone = history.redo();
  assert.ok(redone);
  assert.equal(JSON.parse(redone).name, 'Dortmund Test');

  // Verify bounded stack cap (35 entries)
  for (let i = 0; i < 45; i++) {
    clone.name = `Name ${i}`;
    history.commit(clone);
  }
  assert.ok(history.getUndoCount() <= 35, `Undo count ${history.getUndoCount()} must be capped at 35`);
});

test('EditorDraftTool computes area, length, segment insert, smooth, and simplify', () => {
  const square = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 10 },
    { x: 0, z: 10 }
  ];
  assert.equal(computePolygonAreaM2(square), 100);
  assert.equal(computePolylineLengthM(square, true), 40);
  assert.equal(computePolylineLengthM(square, false), 30);

  const insert = findClosestSegmentInsertIndex(square, 5, 0.5, true, 2);
  assert.ok(insert);
  assert.equal(insert.insertIndex, 1);
  assert.equal(insert.point.x, 5);

  const smoothed = smoothContour(square, true);
  assert.equal(smoothed.length, 8);
  const simplified = simplifyContour(
    [
      { x: 0, z: 0 },
      { x: 5, z: 0.1 },
      { x: 10, z: 0 },
      { x: 10, z: 10 },
      { x: 0, z: 10 }
    ],
    1,
    true
  );
  assert.equal(simplified.length, 4);
});

test('Narrow hedgerow fallback sampling guarantees visible shrubs even between 7.5m TV lattice points', () => {
  const morsum = setActiveCourse('morsum');
  const guards = new CourseCullGuards(morsum);
  // Thin 2.2 m × 12 m strip far outside any play surface/path
  const thinHedge = {
    id: 'test-thin-hedge',
    surface: 'kulisse' as const,
    asset: 'shrub_hedge_hydrangea',
    contour: [
      { x: 920, z: -810 },
      { x: 932, z: -810 },
      { x: 932, z: -807.8 },
      { x: 920, z: -807.8 }
    ]
  };
  const report = evaluateZoneVegetation(thinHedge, morsum, [{ x: 925, z: -809 }], 'tv', 'course-wide', guards);
  assert.ok(report.shrubCount >= 1, `Narrow hedge must render >= 1 shrub (got ${report.shrubCount})`);
});

test('EditorValidation catches duplicate zone IDs and swallowed zones', () => {
  const morsum = setActiveCourse('morsum');
  const copy = JSON.parse(JSON.stringify({ ...getActiveCourse(), heightmap: undefined }));
  const h = copy.holes[0];
  copy.sharedZones.push({
    id: 'dup-id',
    surface: 'kulisse',
    asset: 'shrub_hedge_coastal',
    contour: [
      { x: h.green.x - 2, z: h.green.z - 2 },
      { x: h.green.x + 2, z: h.green.z - 2 },
      { x: h.green.x + 2, z: h.green.z + 2 },
      { x: h.green.x - 2, z: h.green.z + 2 }
    ]
  });
  copy.sharedZones.push({
    id: 'dup-id',
    surface: 'kulisse',
    asset: 'shrub_hedge_coastal',
    contour: [
      { x: 800, z: 800 },
      { x: 820, z: 800 },
      { x: 820, z: 820 }
    ]
  });
  const issues = validateCourseForEditor(copy, h, 'high', 'course-wide');
  assert.ok(issues.some((i) => i.code === 'duplicate-zone-id'), 'Should flag duplicate zone ID');
  assert.ok(issues.some((i) => i.code === 'swallowed-zone'), 'Should flag zone swallowed by green buffer');
});
