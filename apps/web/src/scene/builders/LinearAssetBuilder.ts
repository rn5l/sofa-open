import type * as THREE from 'three';
import type { CourseDefinition, GameQuality } from '@golf2/golf-core';
import { buildCoursePaths } from '../PathNetwork';

export interface BuildLinearPathsOptions {
  course: CourseDefinition;
  quality: GameQuality;
  vergeColorTop: string;
  vergeColorBottom: string;
  sampleHeight: (x: number, z: number) => number;
}

/**
 * Clean facade for linear path assets (`path_gravel` < 6 m, `path_asphalt` >= 6 m).
 * Linear structures (`seawall`, `pier`) are rendered via `PointAssetBuilder` so
 * they share structure batching and `glbUrl` hooks.
 */
export function buildLinearCoursePaths(opts: BuildLinearPathsOptions): THREE.Group | null {
  const paths = opts.course.environment?.paths;
  if (!paths || paths.length === 0) return null;
  return buildCoursePaths({
    paths,
    sampleHeight: opts.sampleHeight,
    tv: opts.quality !== 'high',
    vergeColorTop: opts.vergeColorTop,
    vergeColorBottom: opts.vergeColorBottom
  });
}
