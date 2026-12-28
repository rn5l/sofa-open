import type { Vec2 } from '@golf2/golf-core';

export type Selection =
  | { kind: 'raceTrack' | 'outerTrack' }
  | { kind: 'structure'; index: number; pointIndex?: number }
  | { kind: 'obStrip'; index: number }
  | { kind: 'parkOuterOval' | 'perimeterTrees' | 'reference' }
  | { kind: 'coastline'; polyIndex: number; pointIndex?: number; beach?: boolean }
  | { kind: 'path'; index: number; pointIndex?: number }
  | { kind: 'sharedZone'; index: number; pointIndex?: number }
  | { kind: 'elevationNode'; scope: 'course' | 'hole' | 'green'; index: number }
  | { kind: 'teeMen' }
  | { kind: 'teeWomen' }
  | { kind: 'green'; pointIndex?: number }
  | { kind: 'pin' }
  | { kind: 'fairway'; index: number }
  | { kind: 'fairwayContour'; polyIndex: number; pointIndex?: number }
  | { kind: 'bunker'; index: number; pointIndex?: number }
  | { kind: 'water'; index: number; pointIndex?: number }
  | { kind: 'tree'; index: number }
  | { kind: 'courseTree'; index: number }
  | null;

export type FeatureCategory = 'all' | 'hole' | 'zones' | 'paths' | 'structures' | 'trees' | 'elevation';

export interface FeatureEntry {
  label: string;
  subtitle?: string;
  category: Exclude<FeatureCategory, 'all'>;
  selection: NonNullable<Selection>;
  center: Vec2;
}

export interface EditorLayerFlags {
  overlay: boolean;
  contours: boolean;
  playSurfaces: boolean;
  paths: boolean;
  zones: boolean;
  trees: boolean;
  structures: boolean;
  elevationNodes: boolean;
  labels: boolean;
  warnings: boolean;
}

export const DEFAULT_LAYER_FLAGS: EditorLayerFlags = {
  overlay: true,
  contours: false,
  playSurfaces: true,
  paths: true,
  zones: true,
  trees: true,
  structures: true,
  elevationNodes: true,
  labels: true,
  warnings: true
};

export type PreviewSizeMode = 'compact' | 'large' | 'full';
export type PreviewCameraPreset = 'top' | 'tee' | 'green' | 'focus';

export type DraftMode =
  | { kind: 'area'; assetId: string }
  | { kind: 'linear'; assetId: string }
  | null;

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  message: string;
  at?: Vec2;
  selection?: Selection;
}

export function featureKey(selection: Selection): string {
  if (!selection) return '';
  const { pointIndex: _pt, ...rest } = selection as NonNullable<Selection> & { pointIndex?: number };
  return JSON.stringify(rest);
}

export function getPolyCenter(pts: Vec2[]): Vec2 {
  if (pts.length === 0) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (const p of pts) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / pts.length, z: sz / pts.length };
}
