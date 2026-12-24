import * as THREE from 'three';
import type { Enemy } from '../entities/Enemy';
import type { Geode } from '../entities/Geode';
import type { PlayerStats } from '../game/upgrades';
import {
  chainCooldown,
  chainDamage,
  chainJumpRange,
  chainRange,
  chainTargets,
  missileCount,
  missileDamage,
  missileInterval,
  missileSplash,
  missileSpeed,
  novaDamage,
  novaInterval,
  novaRadius,
  orbitalCount,
  orbitalDamage,
  orbitalRadius,
  orbitalSpeed,
} from '../game/weapons';
import type { AudioSystem } from './AudioSystem';
import type { ParticleSystem } from './Particles';

export type WeaponContext = {
  playerPosition: THREE.Vector3;
  stats: PlayerStats;
  enemies: Enemy[];
  geodes: Geode[];
  rng: () => number;
  reducedMotion: boolean;
  onGeodeBroken: (geode: Geode) => void;
  onShake?: (amount: number) => void;
};

type NovaRing = {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  life: number;
  radius: number;
};

type Missile = {
  mesh: THREE.Mesh;
  vx: number;
  vz: number;
  life: number;
  trailTimer: number;
};

type ChainPoint = { x: number; z: number };

const ORB_MAX = 5;
const NOVA_RING_MAX = 3;
const CHAIN_SEGMENT_MAX = 5;
const MAX_MISSILES = 14;
const ORBITAL_HIT_COOLDOWN = 0.34;
const NOVA_LIFE = 0.44;
const CHAIN_LIFE = 0.24;
const MISSILE_LIFE = 4.6;

const ORBITAL_COLOR = new THREE.Color('#5ff2ff');
const NOVA_COLOR = new THREE.Color('#ffb86b');
const CHAIN_COLOR = new THREE.Color('#c9a8ff');
const MISSILE_COLOR = new THREE.Color('#ff7fa6');
const AMBER_GLOW = new THREE.Color('#ffc15e');

const UP = new THREE.Vector3(0, 1, 0);
const segDir = new THREE.Vector3();
const segMid = new THREE.Vector3();
const segQuat = new THREE.Quaternion();

export class WeaponSystem {
  readonly group = new THREE.Group();

  private readonly orbs: THREE.Mesh[] = [];
  private readonly orbitalCooldowns = new Map<number, number>();
  private readonly novaRings: NovaRing[] = [];
  private readonly chainSegments: THREE.Mesh[] = [];
  private readonly chainMaterial: THREE.MeshBasicMaterial;
  private readonly missiles: Missile[] = [];
  private enemiesCache: Enemy[] = [];
  private geodesCache: Geode[] = [];

  private readonly orbGeometry: THREE.BufferGeometry;
  private readonly orbMaterial: THREE.MeshBasicMaterial;
  private readonly novaGeometry: THREE.BufferGeometry;
  private readonly chainGeometry: THREE.BufferGeometry;
  private readonly missileGeometry: THREE.BufferGeometry;
  private readonly missileMaterial: THREE.MeshBasicMaterial;

  private time = 0;
  private orbitalSfxTimer = 0;
  private novaCooldown = 1.1;
  private chainCooldown = 0.9;
  private chainLife = 0;
  private missileCooldown = 1.6;

  constructor(
    private readonly particles: ParticleSystem,
    private readonly audio: AudioSystem,
  ) {
    this.orbGeometry = new THREE.OctahedronGeometry(0.25, 0);
    this.orbMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#5ff2ff').multiplyScalar(2.3),
    });
    for (let i = 0; i < ORB_MAX; i += 1) {
      const orb = new THREE.Mesh(this.orbGeometry, this.orbMaterial);
      orb.scale.set(0.82, 1.28, 0.82);
      orb.visible = false;
      this.group.add(orb);
      this.orbs.push(orb);
    }

    this.novaGeometry = new THREE.RingGeometry(0.86, 1.0, 64);
    for (let i = 0; i < NOVA_RING_MAX; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffb86b').multiplyScalar(2.1),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.novaGeometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.14;
      mesh.visible = false;
      this.group.add(mesh);
      this.novaRings.push({ mesh, material, life: 0, radius: 1 });
    }

    this.chainGeometry = new THREE.CylinderGeometry(0.065, 0.065, 1, 6, 1);
    this.chainMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#c9a8ff').multiplyScalar(2.4),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < CHAIN_SEGMENT_MAX; i += 1) {
      const segment = new THREE.Mesh(this.chainGeometry, this.chainMaterial);
      segment.visible = false;
      this.group.add(segment);
      this.chainSegments.push(segment);
    }

    this.missileGeometry = new THREE.OctahedronGeometry(0.16, 0);
    this.missileMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff86ac').multiplyScalar(2.3),
    });
  }

  reset(): void {
    this.time = 0;
    this.orbitalSfxTimer = 0;
    this.novaCooldown = 1.1;
    this.chainCooldown = 0.9;
    this.chainLife = 0;
    this.missileCooldown = 1.6;
    this.orbitalCooldowns.clear();
    for (const orb of this.orbs) orb.visible = false;
    for (const ring of this.novaRings) {
      ring.life = 0;
      ring.mesh.visible = false;
      ring.material.opacity = 0;
    }
    for (const segment of this.chainSegments) segment.visible = false;
    this.chainMaterial.opacity = 0;
    for (const missile of this.missiles) this.group.remove(missile.mesh);
    this.missiles.length = 0;
  }

  stabilizeVisuals(): void {
    this.time = 0;
    this.chainLife = 0;
    for (const ring of this.novaRings) {
      ring.life = 0;
      ring.mesh.visible = false;
      ring.material.opacity = 0;
    }
    for (const segment of this.chainSegments) segment.visible = false;
    this.chainMaterial.opacity = 0;
    for (const missile of this.missiles) this.group.remove(missile.mesh);
    this.missiles.length = 0;
  }

  dispose(): void {
    this.reset();
    this.group.removeFromParent();
    this.orbGeometry.dispose();
    this.orbMaterial.dispose();
    this.novaGeometry.dispose();
    for (const ring of this.novaRings) ring.material.dispose();
    this.chainGeometry.dispose();
    this.chainMaterial.dispose();
    this.missileGeometry.dispose();
    this.missileMaterial.dispose();
  }

  // ---------------------------------------------------------------- update

  update(delta: number, ctx: WeaponContext): void {
    this.enemiesCache = ctx.enemies;
    this.geodesCache = ctx.geodes;
    this.time += delta;
    this.orbitalSfxTimer = Math.max(0, this.orbitalSfxTimer - delta);
    this.updateOrbitals(delta, ctx);
    this.updateNova(delta, ctx);
    this.updateChain(delta, ctx);
    this.updateMissiles(delta, ctx);
    this.updateTransientVisuals(delta);
  }

  // ---------------------------------------------------------------- orbitals

  private updateOrbitals(delta: number, ctx: WeaponContext): void {
    const level = ctx.stats.weapons.orbitals;
    const count = level > 0 ? orbitalCount(level) : 0;
    const position = ctx.playerPosition;

    for (let [id, remaining] of this.orbitalCooldowns) {
      remaining -= delta;
      if (remaining <= 0) this.orbitalCooldowns.delete(id);
      else this.orbitalCooldowns.set(id, remaining);
    }
    if (this.orbitalCooldowns.size > 160) this.orbitalCooldowns.clear();

    if (count <= 0) {
      for (const orb of this.orbs) orb.visible = false;
      return;
    }

    const radius = orbitalRadius(level);
    const speed = orbitalSpeed(level);
    for (let i = 0; i < ORB_MAX; i += 1) {
      const orb = this.orbs[i];
      if (i >= count) {
        orb.visible = false;
        continue;
      }
      orb.visible = true;
      const angle = this.time * speed + (i / count) * Math.PI * 2;
      orb.position.set(
        position.x + Math.sin(angle) * radius,
        1.02 + Math.sin(this.time * 2.6 + i * 1.3) * 0.16,
        position.z + Math.cos(angle) * radius,
      );
      orb.rotation.set(Math.sin(this.time * 1.7 + i) * 0.35, this.time * 2.2 + i, 0.18);
    }

    const damage = ctx.stats.damage * orbitalDamage(level);
    const hitRadius = 0.52;
    for (const enemy of ctx.enemies) {
      if (!enemy.alive) continue;
      if (this.orbitalCooldowns.has(enemy.id)) continue;
      const ep = enemy.group.position;
      for (let i = 0; i < count; i += 1) {
        const orb = this.orbs[i];
        const dx = ep.x - orb.position.x;
        const dz = ep.z - orb.position.z;
        const reach = enemy.radius + hitRadius;
        if (dx * dx + dz * dz > reach * reach) continue;
        const length = Math.hypot(dx, dz) || 1;
        enemy.takeDamage(damage, dx / length, dz / length);
        this.orbitalCooldowns.set(enemy.id, ORBITAL_HIT_COOLDOWN);
        if (this.orbitalSfxTimer <= 0) {
          this.orbitalSfxTimer = 0.075;
          this.audio.orbital();
        }
        if (!ctx.reducedMotion) {
          this.particles.spawnBurst(ep.x, 0.95, ep.z, ORBITAL_COLOR, 4, 1.0, 2.8, 0.1, 0.24, ctx.rng, 2.0, 2.4, 0.5, 1.8);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- nova

  private updateNova(delta: number, ctx: WeaponContext): void {
    const level = ctx.stats.weapons.nova;
    if (level <= 0) {
      this.novaCooldown = 0;
      return;
    }

    this.novaCooldown -= delta;
    if (this.novaCooldown > 0) return;

    const radius = novaRadius(level);
    const position = ctx.playerPosition;
    let targetInRange = false;
    for (const enemy of ctx.enemies) {
      if (!enemy.alive) continue;
      if (Math.hypot(enemy.group.position.x - position.x, enemy.group.position.z - position.z) <= radius + enemy.radius) {
        targetInRange = true;
        break;
      }
    }
    if (!targetInRange) {
      for (const geode of ctx.geodes) {
        if (!geode.active) continue;
        if (Math.hypot(geode.group.position.x - position.x, geode.group.position.z - position.z) <= radius + geode.radius) {
          targetInRange = true;
          break;
        }
      }
    }
    if (!targetInRange) {
      this.novaCooldown = 0.25;
      return;
    }

    this.novaCooldown = novaInterval(level);
    const damage = ctx.stats.damage * novaDamage(level);
    for (const enemy of ctx.enemies) {
      if (!enemy.alive) continue;
      const ep = enemy.group.position;
      const dx = ep.x - position.x;
      const dz = ep.z - position.z;
      if (dx * dx + dz * dz > (radius + enemy.radius) * (radius + enemy.radius)) continue;
      const length = Math.hypot(dx, dz) || 1;
      enemy.takeDamage(damage, dx / length, dz / length);
    }
    for (const geode of ctx.geodes) {
      if (!geode.active) continue;
      const gp = geode.group.position;
      const dx = gp.x - position.x;
      const dz = gp.z - position.z;
      if (dx * dx + dz * dz > (radius + geode.radius) * (radius + geode.radius)) continue;
      const broken = geode.takeDamage(damage);
      this.audio.geodeHit();
      if (broken) ctx.onGeodeBroken(geode);
    }

    this.activateNovaRing(position.x, position.z, radius);
    this.audio.nova();
    ctx.onShake?.(0.16);
    if (!ctx.reducedMotion) {
      this.particles.spawnBurst(position.x, 0.55, position.z, NOVA_COLOR, 26, 3.0, 7.0, 0.24, 0.52, ctx.rng, 2.1, 0.7, 0.12, 2.5);
    }
  }

  private activateNovaRing(x: number, z: number, radius: number): void {
    let ring = this.novaRings.find((candidate) => candidate.life <= 0);
    if (!ring) {
      ring = this.novaRings[0];
      for (const candidate of this.novaRings) {
        if (candidate.life < ring.life) ring = candidate;
      }
    }
    ring.life = NOVA_LIFE;
    ring.radius = radius;
    ring.mesh.position.x = x;
    ring.mesh.position.z = z;
    ring.mesh.visible = true;
    ring.mesh.scale.setScalar(radius * 0.3);
    ring.material.opacity = 0.95;
  }

  // ---------------------------------------------------------------- chain

  private updateChain(delta: number, ctx: WeaponContext): void {
    const level = ctx.stats.weapons.chain;
    if (level <= 0) {
      this.chainCooldown = 0;
      return;
    }

    this.chainCooldown -= delta;
    if (this.chainCooldown > 0) return;

    const position = ctx.playerPosition;
    const range = chainRange(level);
    const maxTargets = chainTargets(level);
    const jumpRange = chainJumpRange(level);
    const firstEnemy = this.nearestEnemy(position.x, position.z, range);
    const firstGeode = firstEnemy ? null : this.nearestGeode(position.x, position.z, range);
    const first = firstEnemy ?? firstGeode;
    if (!first) {
      this.chainCooldown = 0.25;
      return;
    }

    this.chainCooldown = chainCooldown(level);
    const baseDamage = ctx.stats.damage * chainDamage(level);
    const hitEnemies = new Set<number>();
    const hitGeodes = new Set<Geode>();
    const points: ChainPoint[] = [{ x: position.x, z: position.z }];
    let originX = position.x;
    let originZ = position.z;
    let nextEnemy: Enemy | null = firstEnemy;
    let nextGeode: Geode | null = firstGeode;

    for (let jump = 0; jump < maxTargets; jump += 1) {
      const targetEnemy = nextEnemy;
      const targetGeode = nextGeode;
      if (!targetEnemy && !targetGeode) break;
      const tx = targetEnemy ? targetEnemy.group.position.x : targetGeode!.group.position.x;
      const tz = targetEnemy ? targetEnemy.group.position.z : targetGeode!.group.position.z;
      const dx = tx - originX;
      const dz = tz - originZ;
      const length = Math.hypot(dx, dz) || 1;
      const dirX = dx / length;
      const dirZ = dz / length;
      const damage = baseDamage * Math.pow(0.88, jump);

      if (targetEnemy) {
        if (!targetEnemy.alive) break;
        targetEnemy.takeDamage(damage, dirX, dirZ);
        hitEnemies.add(targetEnemy.id);
        if (!ctx.reducedMotion) {
          this.particles.spawnBurst(tx, 0.95, tz, CHAIN_COLOR, 4, 1.2, 3.0, 0.1, 0.22, ctx.rng, 2.1, 1.0, 0.4, 2.2);
        }
      } else if (targetGeode) {
        if (!targetGeode.active) break;
        const broken = targetGeode.takeDamage(damage);
        this.audio.geodeHit();
        hitGeodes.add(targetGeode);
        if (broken) ctx.onGeodeBroken(targetGeode);
        if (!ctx.reducedMotion) {
          this.particles.spawnBurst(tx, 0.9, tz, AMBER_GLOW, 4, 1.2, 2.8, 0.1, 0.22, ctx.rng, 2.0, 1.2, 0.4, 2.2);
        }
      }

      points.push({ x: tx, z: tz });
      originX = tx;
      originZ = tz;

      nextEnemy = this.nearestEnemy(originX, originZ, jumpRange, hitEnemies);
      nextGeode = nextEnemy ? null : this.nearestGeode(originX, originZ, jumpRange, hitGeodes);
    }

    this.showChain(points);
    this.audio.zap();
  }

  private nearestEnemy(x: number, z: number, maxDistance: number, exclude?: Set<number>): Enemy | null {
    let best: Enemy | null = null;
    let bestDistance = maxDistance * maxDistance;
    for (const enemy of this.enemiesCache) {
      if (!enemy.alive) continue;
      if (exclude?.has(enemy.id)) continue;
      const dx = enemy.group.position.x - x;
      const dz = enemy.group.position.z - z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < bestDistance) {
        bestDistance = distanceSq;
        best = enemy;
      }
    }
    return best;
  }

  private nearestGeode(x: number, z: number, maxDistance: number, exclude?: Set<Geode>): Geode | null {
    let best: Geode | null = null;
    let bestDistance = maxDistance * maxDistance;
    for (const geode of this.geodesCache) {
      if (!geode.active) continue;
      if (exclude?.has(geode)) continue;
      const dx = geode.group.position.x - x;
      const dz = geode.group.position.z - z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < bestDistance) {
        bestDistance = distanceSq;
        best = geode;
      }
    }
    return best;
  }

  private showChain(points: ChainPoint[]): void {
    const segmentCount = Math.min(CHAIN_SEGMENT_MAX, points.length - 1);
    for (let i = 0; i < CHAIN_SEGMENT_MAX; i += 1) {
      const segment = this.chainSegments[i];
      if (i >= segmentCount) {
        segment.visible = false;
        continue;
      }
      const a = points[i];
      const b = points[i + 1];
      const ay = i === 0 ? 1.15 : 1.0;
      const by = 1.0;
      segDir.set(b.x - a.x, by - ay, b.z - a.z);
      const length = segDir.length() || 0.01;
      segMid.set((a.x + b.x) / 2, (ay + by) / 2, (a.z + b.z) / 2);
      segDir.divideScalar(length);
      segQuat.setFromUnitVectors(UP, segDir);
      segment.position.copy(segMid);
      segment.quaternion.copy(segQuat);
      segment.scale.set(1, length, 1);
      segment.visible = true;
    }
    this.chainLife = CHAIN_LIFE;
  }

  // ---------------------------------------------------------------- missiles

  private updateMissiles(delta: number, ctx: WeaponContext): void {
    const level = ctx.stats.weapons.missiles;

    if (level > 0) {
      this.missileCooldown -= delta;
      if (this.missileCooldown <= 0) {
        this.missileCooldown = 0.25;
        const position = ctx.playerPosition;
        const firstTarget =
          this.nearestEnemy(position.x, position.z, 30) ?? this.nearestGeode(position.x, position.z, 30);
        if (firstTarget) {
          this.missileCooldown = missileInterval(level);
          const targetPos = firstTarget.group.position;
          const baseAngle = Math.atan2(targetPos.x - position.x, targetPos.z - position.z);
          const count = missileCount(level);
          const speed = missileSpeed(level);
          let launched = 0;
          for (let i = 0; i < count; i += 1) {
            if (this.missiles.length >= MAX_MISSILES) break;
            const offset = (i - (count - 1) / 2) * 0.4;
            const angle = baseAngle + offset;
            const sx = position.x + Math.sin(angle) * 0.5;
            const sz = position.z + Math.cos(angle) * 0.5;
            const mesh = new THREE.Mesh(this.missileGeometry, this.missileMaterial);
            mesh.position.set(sx, 1.05, sz);
            mesh.scale.set(0.85, 0.85, 2.5);
            mesh.rotation.y = angle;
            this.group.add(mesh);
            this.missiles.push({
              mesh,
              vx: Math.sin(angle) * speed,
              vz: Math.cos(angle) * speed,
              life: MISSILE_LIFE,
              trailTimer: 0,
            });
            launched += 1;
          }
          if (launched > 0) {
            this.audio.missile();
            if (!ctx.reducedMotion) {
              this.particles.spawnBurst(position.x, 1.0, position.z, MISSILE_COLOR, 8, 1.2, 3.4, 0.12, 0.28, ctx.rng, 1.9, 1.0, 0.4, 2.2);
            }
          }
        }
      }
    }

    for (let i = this.missiles.length - 1; i >= 0; i -= 1) {
      const missile = this.missiles[i];
      missile.life -= delta;
      const mesh = missile.mesh;
      const pos = mesh.position;

      const enemyTarget = this.nearestEnemy(pos.x, pos.z, 26);
      const geodeTarget = enemyTarget ? null : this.nearestGeode(pos.x, pos.z, 26);
      const target = enemyTarget ?? geodeTarget;
      if (target) {
        const desired = Math.atan2(target.group.position.x - pos.x, target.group.position.z - pos.z);
        const current = Math.atan2(missile.vx, missile.vz);
        let diff = desired - current;
        diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        const turn = (5.2 + level * 0.35) * delta;
        const next = current + THREE.MathUtils.clamp(diff, -turn, turn);
        const speed = Math.hypot(missile.vx, missile.vz) || missileSpeed(Math.max(1, level));
        missile.vx = Math.sin(next) * speed;
        missile.vz = Math.cos(next) * speed;
      }

      pos.x += missile.vx * delta;
      pos.z += missile.vz * delta;
      pos.y = 1.05 + Math.sin(this.time * 8 + i) * 0.05;
      mesh.rotation.y = Math.atan2(missile.vx, missile.vz);

      if (!ctx.reducedMotion) {
        missile.trailTimer -= delta;
        if (missile.trailTimer <= 0) {
          missile.trailTimer = 0.045;
          this.particles.spawnBurst(pos.x, pos.y, pos.z, MISSILE_COLOR, 2, 0.2, 0.9, 0.12, 0.26, ctx.rng, 1.7, 0.4, 0.1, 2.0);
        }
      }

      let hit = false;
      if (enemyTarget) {
        const dx = enemyTarget.group.position.x - pos.x;
        const dz = enemyTarget.group.position.z - pos.z;
        const reach = enemyTarget.radius + 0.34;
        if (dx * dx + dz * dz <= reach * reach) hit = true;
      }
      if (!hit && geodeTarget) {
        const dx = geodeTarget.group.position.x - pos.x;
        const dz = geodeTarget.group.position.z - pos.z;
        const reach = geodeTarget.radius + 0.34;
        if (dx * dx + dz * dz <= reach * reach) hit = true;
      }
      if (hit || missile.life <= 0) {
        this.explodeMissile(i, ctx, level);
      }
    }
  }

  private explodeMissile(index: number, ctx: WeaponContext, level: number): void {
    const missile = this.missiles[index];
    if (!missile) return;
    const position = missile.mesh.position;
    const mx = position.x;
    const mz = position.z;
    const splash = missileSplash(level);
    const damage = ctx.stats.damage * missileDamage(level);

    for (const enemy of ctx.enemies) {
      if (!enemy.alive) continue;
      const ep = enemy.group.position;
      const dx = ep.x - mx;
      const dz = ep.z - mz;
      const reach = splash + enemy.radius;
      if (dx * dx + dz * dz > reach * reach) continue;
      const length = Math.hypot(dx, dz) || 1;
      enemy.takeDamage(damage, dx / length, dz / length);
    }
    for (const geode of ctx.geodes) {
      if (!geode.active) continue;
      const gp = geode.group.position;
      const dx = gp.x - mx;
      const dz = gp.z - mz;
      const reach = splash + geode.radius;
      if (dx * dx + dz * dz > reach * reach) continue;
      const broken = geode.takeDamage(damage);
      this.audio.geodeHit();
      if (broken) ctx.onGeodeBroken(geode);
    }

    this.audio.explosion();
    ctx.onShake?.(0.08);
    if (!ctx.reducedMotion) {
      this.particles.spawnBurst(mx, 1.0, mz, MISSILE_COLOR, 16, 2.0, 6.0, 0.2, 0.44, ctx.rng, 2.1, 1.6, 0.4, 1.8);
    }
    this.group.remove(missile.mesh);
    this.missiles.splice(index, 1);
  }

  // ---------------------------------------------------------------- visuals

  private updateTransientVisuals(delta: number): void {
    for (const ring of this.novaRings) {
      if (ring.life <= 0) continue;
      ring.life = Math.max(0, ring.life - delta);
      const progress = 1 - ring.life / NOVA_LIFE;
      const ease = 1 - (1 - progress) * (1 - progress);
      ring.mesh.scale.setScalar(ring.radius * (0.28 + 0.72 * ease));
      ring.material.opacity = (1 - progress) * 0.9;
      if (ring.life <= 0) ring.mesh.visible = false;
    }

    if (this.chainLife > 0) {
      this.chainLife = Math.max(0, this.chainLife - delta);
      this.chainMaterial.opacity = (this.chainLife / CHAIN_LIFE) * 0.95;
      if (this.chainLife <= 0) {
        for (const segment of this.chainSegments) segment.visible = false;
      }
    }
  }
}
