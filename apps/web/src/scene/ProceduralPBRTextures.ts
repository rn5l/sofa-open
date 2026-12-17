import * as THREE from 'three';

let cachedGrassNormal: THREE.CanvasTexture | null = null;
let cachedGrassRoughness: THREE.CanvasTexture | null = null;
let cachedClothNormal: THREE.CanvasTexture | null = null;

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Converts a tileable scalar height array (w*h) into a tangent-space normal CanvasTexture via 3x3 Sobel. */
function heightFieldToNormalTexture(
  heightField: Float32Array,
  size: number,
  strength: number,
  anisotropy = 8
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightField[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

/** Tileable 512x512 fine overlapping grass blade tangent-space normal map. */
export function getGrassNormalMap(): THREE.CanvasTexture {
  if (cachedGrassNormal) return cachedGrassNormal;

  const size = 512;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;
  const rng = seededRng(55213);

  hCtx.fillStyle = 'rgb(112, 112, 112)';
  hCtx.fillRect(0, 0, size, size);
  hCtx.lineCap = 'round';

  // Draw wrapped grass blade height strokes so edges tile seamlessly
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const ang = rng() * Math.PI * 2;
    const len = 6 + rng() * 14;
    const val = Math.round(90 + rng() * 155);
    hCtx.strokeStyle = `rgb(${val},${val},${val})`;
    hCtx.lineWidth = 1.1 + rng() * 1.4;

    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -18 || px > size + 18 || py < -18 || py > size + 18) continue;
        hCtx.beginPath();
        hCtx.moveTo(px, py);
        hCtx.lineTo(px + dx, py + dy);
        hCtx.stroke();
      }
    }
  }

  const raw = hCtx.getImageData(0, 0, size, size).data;
  const field = new Float32Array(size * size);
  for (let i = 0; i < field.length; i++) {
    field[i] = raw[i * 4] / 255;
  }

  cachedGrassNormal = heightFieldToNormalTexture(field, size, 0.42, 8);
  return cachedGrassNormal;
}

/** Tileable 512x512 organic turf roughness map (0.78..0.96) for natural golden specular sheen. */
export function getGrassRoughnessMap(): THREE.CanvasTexture {
  if (cachedGrassRoughness) return cachedGrassRoughness;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRng(88341);

  ctx.fillStyle = 'rgb(224, 224, 224)'; // ~0.88 roughness base
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 16 + rng() * 34;
    const g = Math.round(198 + rng() * 48); // 0.78 .. 0.96
    ctx.fillStyle = `rgba(${g},${g},${g},0.22)`;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -r || px > size + r || py < -r || py > size + r) continue;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cachedGrassRoughness = tex;
  return tex;
}

/** Tileable 128x128 woven textile tangent-space normal map for polo shirt and trousers. */
export function getClothNormalMap(): THREE.CanvasTexture {
  if (cachedClothNormal) return cachedClothNormal;

  const size = 128;
  const field = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin(x * Math.PI * 0.5) * 0.28;
      const weft = Math.cos(y * Math.PI * 0.5) * 0.28;
      const twill = Math.sin((x + y) * 0.4) * 0.12;
      field[y * size + x] = 0.5 + warp + weft + twill;
    }
  }

  const tex = heightFieldToNormalTexture(field, size, 0.75, 4);
  tex.repeat.set(6, 6);
  cachedClothNormal = tex;
  return tex;
}
