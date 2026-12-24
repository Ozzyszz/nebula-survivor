import type { EnemyKind } from '../entities/Enemy';
import type { RegionDef, Sanctuary } from './World';

export type MinimapState = {
  playerX: number;
  playerZ: number;
  facing: number;
  enemies: Array<{ x: number; z: number; kind: EnemyKind }>;
  geodes: Array<{ x: number; z: number; active: boolean }>;
  portals: Array<{ x: number; z: number; color: string }>;
  regions: RegionDef[];
  sanctuaries: Sanctuary[];
  worldRadius: number;
  playRadius: number;
};

const ENEMY_COLORS: Record<EnemyKind, string> = {
  drifter: '#b58cff',
  stalker: '#ff7a9f',
  brute: '#ffb057',
  spitter: '#a6ff6b',
  warden: '#ff5e9c',
};

export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create minimap context.');
    this.ctx = ctx;
  }

  draw(state: MinimapState): void {
    const size = this.canvas.clientWidth;
    if (size < 8) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.round(size * dpr);
    if (this.canvas.width !== pixels || this.canvas.height !== pixels) {
      this.canvas.width = pixels;
      this.canvas.height = pixels;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const center = size / 2;
    const radius = size / 2 - 4;
    const scale = radius / state.worldRadius;

    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.clip();

    const backdrop = ctx.createRadialGradient(center, center, radius * 0.1, center, center, radius);
    backdrop.addColorStop(0, 'rgba(12, 20, 46, 0.9)');
    backdrop.addColorStop(1, 'rgba(4, 7, 18, 0.86)');
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, size, size);

    for (const region of state.regions) {
      const x = center + region.x * scale;
      const y = center + region.z * scale;
      const glowRadius = (region.id === 'core' ? 34 : 44) * scale;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
      glow.addColorStop(0, hexToRgba(region.accent, 0.32));
      glow.addColorStop(0.5, hexToRgba(region.accent, 0.12));
      glow.addColorStop(1, hexToRgba(region.accent, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(140, 170, 255, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(center, center, 28 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(140, 170, 255, 0.16)';
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.arc(center, center, radius * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const geode of state.geodes) {
      if (!geode.active) continue;
      ctx.fillStyle = 'rgba(255, 201, 92, 0.95)';
      ctx.beginPath();
      ctx.arc(center + geode.x * scale, center + geode.z * scale, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const portal of state.portals) {
      const x = center + portal.x * scale;
      const y = center + portal.z * scale;
      ctx.save();
      ctx.shadowColor = portal.color;
      ctx.shadowBlur = 8;
      ctx.fillStyle = 'rgba(5, 9, 22, 0.92)';
      ctx.beginPath();
      ctx.arc(x, y, 5.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(portal.color, 0.95);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#f4faff';
      ctx.beginPath();
      ctx.arc(x, y, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const sanctuary of state.sanctuaries) {
      const region = state.regions.find((candidate) => candidate.id === sanctuary.id);
      const accent = region?.accent ?? '#7fe9ff';
      const x = center + sanctuary.x * scale;
      const y = center + sanctuary.z * scale;
      const half = sanctuary.active ? 4.4 : 3.4;
      if (sanctuary.active) {
        ctx.fillStyle = hexToRgba(accent, 0.22);
        ctx.beginPath();
        ctx.arc(x, y, 7.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(x, y - half);
      ctx.lineTo(x + half, y);
      ctx.lineTo(x, y + half);
      ctx.lineTo(x - half, y);
      ctx.closePath();
      if (sanctuary.active) {
        ctx.fillStyle = hexToRgba(accent, 0.95);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(x, y, 1.25, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(6, 10, 26, 0.85)';
        ctx.fill();
        ctx.strokeStyle = hexToRgba(accent, 0.9);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    for (const enemy of state.enemies) {
      const x = center + enemy.x * scale;
      const y = center + enemy.z * scale;
      const color = ENEMY_COLORS[enemy.kind];
      const dot = enemy.kind === 'warden' ? 3.7 : enemy.kind === 'brute' ? 2.7 : 2.1;
      if (enemy.kind === 'warden') {
        ctx.fillStyle = 'rgba(255, 94, 156, 0.25)';
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, dot, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = center + state.playerX * scale;
    const py = center + state.playerZ * scale;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI - state.facing);
    ctx.shadowColor = '#6ee7ff';
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#d7fbff';
    ctx.beginPath();
    ctx.moveTo(0, -5.6);
    ctx.lineTo(3.9, 4.2);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-3.9, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    ctx.strokeStyle = 'rgba(140, 170, 255, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.stroke();

    const accent = ctx.createLinearGradient(0, 0, size, size);
    accent.addColorStop(0, 'rgba(110, 231, 255, 0.55)');
    accent.addColorStop(1, 'rgba(167, 139, 250, 0.55)');
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(center, center, radius - 2.4, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const value = parseInt(hex.replace('#', ''), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
