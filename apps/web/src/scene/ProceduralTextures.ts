import * as THREE from 'three';

export const COURSE_WORLD_BOUNDS = {
  minX: -620,
  maxX: 620,
  minZ: -260,
  maxZ: 260,
  width: 1240,
  depth: 520
};

/** Crisp tileable rough grass texture (olive-green SwingClub/Switch palette) */
export function createRoughTileTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4e7841';
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 134, 68, 0.22)' : 'rgba(58, 94, 48, 0.20)';
    ctx.fillRect(x, y, 1.8, 3.0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(110, 48);
  tex.anisotropy = 4;
  return tex;
}

/** Crisp tileable mowed fairway stripe texture (1 U-repeat = 9m = two 4.5m stripes) */
export function createFairwayStripeTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6c9c48';
  ctx.fillRect(0, 0, w / 2, h);
  ctx.fillStyle = '#77a851';
  ctx.fillRect(w / 2, 0, w / 2, h);

  let seed = 707;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(30, 60, 25, 0.05)';
    ctx.fillRect(rand() * w, rand() * h, 1.5, 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Crisp tileable putting green stripe texture (fine 1.8m bands) */
export function createGreenStripeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#86bb55';
  ctx.fillRect(0, 0, size / 2, size);
  ctx.fillStyle = '#92c65f';
  ctx.fillRect(size / 2, 0, size / 2, size);

  let seed = 3141;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(40, 80, 30, 0.04)';
    ctx.fillRect(rand() * size, rand() * size, 1.2, 1.6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  return tex;
}

/** Clean warm bunker sand texture with subtle natural ripples */
export function createSandTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e6c88c';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 12) {
    ctx.fillStyle = y % 24 === 0 ? 'rgba(202, 170, 108, 0.16)' : 'rgba(252, 240, 210, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 32) {
      ctx.lineTo(x, y + Math.sin((x / size) * Math.PI * 2) * 2.2);
    }
    ctx.lineTo(size, y + 5);
    ctx.lineTo(0, y + 5);
    ctx.closePath();
    ctx.fill();
  }

  let seed = 9001;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(176, 144, 88, 0.18)' : 'rgba(255, 250, 232, 0.22)';
    ctx.fillRect(rand() * size, rand() * size, 1.3, 1.3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/** Lightweight animated lake water texture */
export function createWaterTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4086b2';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(204, 236, 252, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 14; y < size; y += 26) {
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const wy = y + Math.sin((x / size) * Math.PI * 2 + y * 0.1) * 3.0;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/** Calm SwingClub-inspired sky dome with soft horizon haze */
export function createSkyDomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#2e7bc4');
  grad.addColorStop(0.32, '#5ba6e0');
  grad.addColorStop(0.58, '#9bd0ec');
  grad.addColorStop(0.75, '#cfe7ec');
  grad.addColorStop(0.88, '#e3eff0');
  grad.addColorStop(1.0, '#d6e7da');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 24; i++) {
    const cx = (i * 151) % 1024;
    const cy = 165 + ((i * 41) % 110);
    const rx = 56 + (i % 5) * 20;
    const ry = 12 + (i % 3) * 5;
    for (const offset of [-1024, 0, 1024]) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.ellipse(cx + offset, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createBallDimpleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  for (let y = 8; y < size; y += 16) {
    const offset = ((y / 16) % 2) * 8;
    for (let x = 8; x < size; x += 16) {
      const grad = ctx.createRadialGradient(x + offset, y, 1, x + offset, y, 5.5);
      grad.addColorStop(0, '#dde4ec');
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc((x + offset) % size, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}
