import * as THREE from 'three';
import type { Track } from './Track';

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.floor((seconds - Math.floor(seconds)) * 100);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
}

export class HUD {
  private speedValueEl = document.getElementById('speed-value')!;
  private rankEl = document.getElementById('rank')!;
  private lapEl = document.getElementById('lap')!;
  private laptimeEl = document.getElementById('laptime')!;
  private besttimeEl = document.getElementById('besttime')!;
  private countdownEl = document.getElementById('countdown')!;
  private minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement;
  private minimapCtx = this.minimapCanvas.getContext('2d')!;

  private minimapPoints: { x: number; y: number }[] = [];
  private minimapBounds = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

  constructor(track: Track) {
    this.buildMinimapOutline(track);
  }

  private buildMinimapOutline(track: Track): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of track.points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    this.minimapBounds = { minX, maxX, minZ, maxZ };

    const pad = 14;
    const w = this.minimapCanvas.width - pad * 2;
    const h = this.minimapCanvas.height - pad * 2;
    this.minimapPoints = track.points.map((p) => ({
      x: pad + ((p.x - minX) / (maxX - minX)) * w,
      y: pad + ((p.z - minZ) / (maxZ - minZ)) * h,
    }));
  }

  private worldToMinimap(pos: THREE.Vector3): { x: number; y: number } {
    const { minX, maxX, minZ, maxZ } = this.minimapBounds;
    const pad = 14;
    const w = this.minimapCanvas.width - pad * 2;
    const h = this.minimapCanvas.height - pad * 2;
    return {
      x: pad + ((pos.x - minX) / (maxX - minX)) * w,
      y: pad + ((pos.z - minZ) / (maxZ - minZ)) * h,
    };
  }

  updateSpeed(kmh: number): void {
    this.speedValueEl.textContent = Math.round(kmh).toString();
  }

  updateRank(rank: number, total: number): void {
    this.rankEl.textContent = `${rank} / ${total}`;
  }

  updateLap(current: number, total: number): void {
    this.lapEl.textContent = `LAP ${Math.min(current, total)} / ${total}`;
  }

  updateLapTime(seconds: number): void {
    this.laptimeEl.textContent = formatTime(seconds);
  }

  updateBest(seconds: number | null): void {
    this.besttimeEl.textContent = seconds === null ? 'BEST --:--.--' : `BEST ${formatTime(seconds)}`;
  }

  showCountdown(text: string): void {
    this.countdownEl.textContent = text;
  }

  clearCountdown(): void {
    this.countdownEl.textContent = '';
  }

  drawMinimap(dots: { position: THREE.Vector3; color: string; isPlayer: boolean }[]): void {
    const ctx = this.minimapCtx;
    const { width, height } = this.minimapCanvas;
    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    this.minimapPoints.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();

    for (const dot of dots) {
      const p = this.worldToMinimap(dot.position);
      ctx.beginPath();
      ctx.fillStyle = dot.color;
      ctx.arc(p.x, p.y, dot.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (dot.isPlayer) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
}
