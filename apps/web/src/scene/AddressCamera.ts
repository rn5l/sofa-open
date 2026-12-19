import type { TreeCollider } from '@golf2/golf-core';

interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Tests a sight line against a vertical cylinder without a mesh raycast. */
function intersectsCylinder(
  from: Point3,
  to: Point3,
  tree: TreeCollider,
  bottom: number,
  top: number,
  radius: number
): boolean {
  const dy = to.y - from.y;
  let first = 0;
  let last = 1;
  if (Math.abs(dy) < 1e-6) {
    if (from.y < bottom || from.y > top) return false;
  } else {
    const t0 = (bottom - from.y) / dy;
    const t1 = (top - from.y) / dy;
    first = Math.max(0, Math.min(t0, t1));
    last = Math.min(1, Math.max(t0, t1));
    if (first > last) return false;
  }
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSq = dx * dx + dz * dz;
  const projection = lengthSq > 1e-6
    ? ((tree.x - from.x) * dx + (tree.z - from.z) * dz) / lengthSq
    : first;
  const t = Math.max(first, Math.min(last, projection));
  const rx = from.x + t * dx - tree.x;
  const rz = from.z + t * dz - tree.z;
  return rx * rx + rz * rz <= radius * radius;
}

/** Approximate the silhouette of the game's instanced trees for the address camera. */
export function isAddressViewBlocked(
  camera: Point3,
  subject: Point3,
  trees: readonly TreeCollider[]
): boolean {
  const minX = Math.min(camera.x, subject.x);
  const maxX = Math.max(camera.x, subject.x);
  const minZ = Math.min(camera.z, subject.z);
  const maxZ = Math.max(camera.z, subject.z);
  const margin = 0.22;
  for (const tree of trees) {
    const h = tree.height;
    const canopyRadius = h * (tree.kind === 'bush' ? 0.75
      : tree.kind === 'pine' ? 0.28
      : tree.kind === 'poplar' ? 0.2 : 0.43) + margin;
    if (tree.x + canopyRadius < minX || tree.x - canopyRadius > maxX ||
        tree.z + canopyRadius < minZ || tree.z - canopyRadius > maxZ) continue;
    if (tree.kind === 'bush') {
      if (intersectsCylinder(camera, subject, tree, tree.baseY, tree.baseY + h * 1.12, canopyRadius)) return true;
      continue;
    }
    const trunkRadius = Math.max(0.32, h * 0.05) + margin;
    if (intersectsCylinder(camera, subject, tree, tree.baseY, tree.baseY + h * 0.58, trunkRadius)) return true;
    const crownStart = tree.kind === 'pine' || tree.kind === 'poplar' ? 0.2
      : tree.kind === 'cypress' ? 0.35 : 0.3;
    if (intersectsCylinder(camera, subject, tree, tree.baseY + h * crownStart,
        tree.baseY + h * 1.12, canopyRadius)) return true;
  }
  return false;
}

// Keep the full golfer in frame: try a modest zoom or side angle before moving very close.
const SIDE_ANGLES = [0.38, -0.38, 0.72, -0.72, 1.1, -1.1, Math.PI / 2, -Math.PI / 2];
const FAR_SIDE_ANGLES = [2.2, -2.2, Math.PI];

/** Returns true if the address camera had to move. The output reuses a caller-owned vector. */
export function resolveAddressCamera(
  desired: Point3,
  ball: Point3,
  avatar: Point3,
  trees: readonly TreeCollider[],
  output: Point3,
  groundHeight: (x: number, z: number) => number
): boolean {
  output.x = desired.x;
  output.y = desired.y;
  output.z = desired.z;
  if (!isAddressViewBlocked(output, avatar, trees) && !isAddressViewBlocked(output, ball, trees)) return false;

  const dx = desired.x - ball.x;
  const dz = desired.z - ball.z;
  const radius = Math.max(2.6, Math.hypot(dx, dz));
  const yaw = Math.atan2(dx, dz);
  const height = desired.y - ball.y;
  const candidate = (angle: number, scale: number, lift: number): void => {
    const distance = radius * scale;
    output.x = ball.x + Math.sin(yaw + angle) * distance;
    output.z = ball.z + Math.cos(yaw + angle) * distance;
    output.y = Math.max(ball.y + Math.max(1.25, height * scale + lift), groundHeight(output.x, output.z) + 1.1);
  };
  const clear = (): boolean => !isAddressViewBlocked(output, avatar, trees) && !isAddressViewBlocked(output, ball, trees);

  candidate(0, 0.82, 0.15);
  if (clear()) return true;
  for (const angle of SIDE_ANGLES) {
    for (const scale of [1, 0.8]) {
      candidate(angle, scale, 0.25);
      if (clear()) return true;
    }
  }
  for (const scale of [0.65, 0.5, 0.34]) {
    candidate(0, scale, 0.15);
    if (clear()) return true;
    for (const angle of SIDE_ANGLES) {
      candidate(angle, scale, 0.25);
      if (clear()) return true;
    }
  }
  for (const angle of FAR_SIDE_ANGLES) {
    candidate(angle, 0.75, 0.35);
    if (clear()) return true;
  }
  // When the stance itself overlaps foliage, prioritize keeping the ball and aiming area visible.
  for (const angle of SIDE_ANGLES) {
    candidate(angle, 0.34, 0.45);
    if (!isAddressViewBlocked(output, ball, trees)) return true;
  }
  candidate(Math.PI / 2, 0.3, 0.55);
  return true;
}
