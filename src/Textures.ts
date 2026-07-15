import * as THREE from 'three';

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

/** One repeating tile of asphalt with a dashed centerline and solid edge lines baked in. */
export function createAsphaltTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);

  ctx.fillStyle = '#3a3a3e';
  ctx.fillRect(0, 0, size, size);

  // subtle noise speckles
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const shade = Math.random() * 30 - 15;
    ctx.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${Math.abs(shade) / 60})`;
    ctx.fillRect(x, y, 4, 4);
  }

  // solid edge lines
  ctx.fillStyle = '#e8e2c8';
  ctx.fillRect(0, 0, size * 0.035, size);
  ctx.fillRect(size * (1 - 0.035), 0, size * 0.035, size);

  // dashed centerline: this tile repeats along road length, so one dash + gap per tile
  ctx.fillStyle = '#e8c84a';
  ctx.fillRect(size / 2 - size * 0.02, size * 0.12, size * 0.04, size * 0.45);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  return tex;
}

export function createGrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);

  ctx.fillStyle = '#3f8f3f';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 700; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const g = 100 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgba(30,${g},40,0.35)`;
    ctx.fillRect(x, y, 5, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  return tex;
}
