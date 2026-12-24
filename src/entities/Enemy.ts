import * as THREE from 'three';

export type EnemyKind = 'drifter' | 'stalker' | 'brute' | 'spitter' | 'warden';

export type EnemyStats = {
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  xp: number;
  isBoss: boolean;
  hover: number;
};

export const ENEMY_STATS: Record<EnemyKind, EnemyStats> = {
  drifter: { hp: 16, speed: 2.75, radius: 0.55, damage: 11, xp: 1, isBoss: false, hover: 0.06 },
  stalker: { hp: 11, speed: 4.6, radius: 0.45, damage: 13, xp: 1, isBoss: false, hover: 0.1 },
  brute: { hp: 62, speed: 1.9, radius: 0.95, damage: 22, xp: 4, isBoss: false, hover: 0.04 },
  spitter: { hp: 22, speed: 1.8, radius: 0.6, damage: 12, xp: 3, isBoss: false, hover: 0.32 },
  warden: { hp: 280, speed: 1.65, radius: 1.5, damage: 26, xp: 25, isBoss: true, hover: 0.24 },
};

export type EnemyModifiers = {
  damage?: number;
  speed?: number;
  xp?: number;
};

export type EnemyContext = {
  playerPosition: THREE.Vector3;
  rng: () => number;
  fireBolt: (
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    speed: number,
    damage: number,
    radius: number,
    color: string,
  ) => void;
  spawnAdd: (kind: EnemyKind, x: number, z: number) => void;
};

const geometryCache = new Map<string, THREE.BufferGeometry>();

function cachedGeo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let geometry = geometryCache.get(key) as T | undefined;
  if (!geometry) {
    geometry = make();
    geometryCache.set(key, geometry);
  }
  return geometry;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

let nextEnemyId = 1;
const SPAWN_TIME = 0.42;

export class Enemy {
  readonly id = nextEnemyId++;
  readonly kind: EnemyKind;
  readonly group = new THREE.Group();
  readonly radius: number;
  readonly isBoss: boolean;
  readonly contactDamage: number;
  readonly xpValue: number;

  hp: number;
  maxHp: number;
  alive = true;

  private readonly speed: number;
  private readonly hover: number;
  private readonly phase: number;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly spinners: Array<{ object: THREE.Object3D; speed: number }> = [];
  private readonly knockback = new THREE.Vector3();

  private spawnTimer = SPAWN_TIME;
  private hitFlash = 0;
  private shootTimer: number;
  private telegraphTimer = 0;
  private radialTimer = 3.2;
  private radialCharge = 0;
  private summonTimer = 5.5;
  private strafeDir = 1;

  constructor(kind: EnemyKind, x: number, z: number, rng: () => number, hpMultiplier = 1, mods?: EnemyModifiers) {
    this.kind = kind;
    this.phase = rng() * Math.PI * 2;
    const stats = ENEMY_STATS[kind];
    this.radius = stats.radius;
    this.isBoss = stats.isBoss;
    this.contactDamage = Math.max(1, Math.round(stats.damage * (mods?.damage ?? 1)));
    this.xpValue = Math.max(1, Math.round(stats.xp * (mods?.xp ?? 1)));
    this.speed = stats.speed * (mods?.speed ?? 1);
    this.hover = stats.hover;
    this.maxHp = Math.max(1, Math.round(stats.hp * hpMultiplier));
    this.hp = this.maxHp;
    this.shootTimer = 1.2 + rng() * 1.6;
    this.strafeDir = rng() > 0.5 ? 1 : -1;
    this.group.position.set(x, this.hover, z);
    this.buildModel(kind);
  }

  private material(color: string, emissive: string, intensity: number, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: intensity,
      roughness: 0.5,
      metalness: 0.28,
      ...extra,
    });
    material.userData.baseEmissive = intensity;
    this.materials.push(material);
    return material;
  }

  private accent(color: string, emissive: string, intensity: number, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const material = this.material(color, emissive, intensity, extra);
    material.userData.charge = true;
    return material;
  }

  private addMesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private buildModel(kind: EnemyKind): void {
    if (kind === 'drifter') {
      const bodyMat = this.material('#2a1550', '#5b1f9a', 0.85, { roughness: 0.55, flatShading: true });
      const coreMat = this.accent('#4b1a7a', '#c46bff', 2.1);
      const eyeMat = this.accent('#5c2a8a', '#ffd9ff', 2.8);

      const body = this.addMesh(cachedGeo('drifter-body', () => new THREE.IcosahedronGeometry(0.52, 0)), bodyMat, 0, 0.6, 0);
      body.scale.set(1, 0.82, 1.06);

      const core = this.addMesh(cachedGeo('drifter-core', () => new THREE.IcosahedronGeometry(0.2, 0)), coreMat, 0, 0.62, 0.26);
      core.rotation.y = 0.6;

      for (const side of [-1, 1]) {
        const eye = this.addMesh(cachedGeo('drifter-eye', () => new THREE.SphereGeometry(0.075, 10, 8)), eyeMat, side * 0.18, 0.74, 0.37);
        eye.scale.set(1, 1.2, 0.7);
      }

      const spikeGeo = cachedGeo('drifter-spike', () => new THREE.ConeGeometry(0.14, 0.52, 6));
      const spikeAngles = [Math.PI * 0.72, Math.PI, Math.PI * 1.28];
      for (const angle of spikeAngles) {
        const spike = this.addMesh(spikeGeo, bodyMat, Math.sin(angle) * 0.44, 0.5, Math.cos(angle) * 0.44);
        spike.rotation.set(Math.cos(angle) * -0.9, 0, Math.sin(angle) * 0.9);
      }
      return;
    }

    if (kind === 'stalker') {
      const bodyMat = this.material('#3a0f2e', '#8f1d64', 0.8, { roughness: 0.4, flatShading: true });
      const bladeMat = this.accent('#5a1140', '#ff5edb', 2.2);
      const eyeMat = this.accent('#5c1146', '#ffe2fb', 2.9);

      const body = this.addMesh(cachedGeo('stalker-body', () => new THREE.OctahedronGeometry(0.42, 0)), bodyMat, 0, 0.52, 0);
      body.scale.set(0.78, 0.56, 1.62);

      const head = this.addMesh(cachedGeo('stalker-head', () => new THREE.OctahedronGeometry(0.26, 0)), bladeMat, 0, 0.56, 0.6);
      head.scale.set(0.9, 0.55, 1.1);

      for (const side of [-1, 1]) {
        const eye = this.addMesh(cachedGeo('stalker-eye', () => new THREE.SphereGeometry(0.06, 8, 6)), eyeMat, side * 0.13, 0.66, 0.8);
        eye.scale.set(0.9, 1, 1.2);
        const fin = this.addMesh(cachedGeo('stalker-fin', () => new THREE.ConeGeometry(0.14, 0.7, 4)), bladeMat, side * 0.46, 0.58, -0.05);
        fin.rotation.z = side * -1.1;
        fin.rotation.x = 0.25;
        fin.scale.set(1, 1, 0.35);
      }

      const tail = this.addMesh(cachedGeo('stalker-tail', () => new THREE.ConeGeometry(0.16, 0.9, 4)), bladeMat, 0, 0.56, -0.78);
      tail.rotation.x = -Math.PI / 2;
      tail.scale.set(1, 1, 0.4);
      return;
    }

    if (kind === 'brute') {
      const rockMat = this.material('#2c1020', '#7a1b33', 0.62, { roughness: 0.72, metalness: 0.18, flatShading: true });
      const armorMat = this.material('#3d1626', '#93213d', 0.5, { roughness: 0.6, metalness: 0.3, flatShading: true });
      const coreMat = this.accent('#5a1530', '#ff5a7a', 2.4);
      const hornMat = this.accent('#4a1228', '#ff7a55', 2.0);

      const body = this.addMesh(cachedGeo('brute-body', () => new THREE.DodecahedronGeometry(0.92, 0)), rockMat, 0, 0.98, 0);
      body.scale.set(1.05, 0.9, 1);
      body.rotation.set(0.2, 0.5, 0.1);

      for (const side of [-1, 1]) {
        const shoulder = this.addMesh(cachedGeo('brute-shoulder', () => new THREE.IcosahedronGeometry(0.4, 0)), armorMat, side * 0.74, 1.28, 0.02);
        shoulder.rotation.set(0.4, side * 0.7, 0.2);
        const fist = this.addMesh(cachedGeo('brute-fist', () => new THREE.IcosahedronGeometry(0.3, 0)), armorMat, side * 0.68, 0.62, 0.38);
        fist.rotation.set(0.3, 0.8, 0.1);
        const horn = this.addMesh(cachedGeo('brute-horn', () => new THREE.ConeGeometry(0.13, 0.68, 6)), hornMat, side * 0.4, 1.72, 0.32);
        horn.rotation.set(0.55, 0, side * -0.42);
        this.addMesh(cachedGeo('brute-eye', () => new THREE.SphereGeometry(0.075, 10, 8)), coreMat, side * 0.2, 1.25, 0.78);
      }

      const chestCore = this.addMesh(cachedGeo('brute-core', () => new THREE.OctahedronGeometry(0.3, 0)), coreMat, 0, 1.0, 0.72);
      chestCore.scale.set(0.9, 1.15, 0.55);
      return;
    }

    if (kind === 'spitter') {
      const bodyMat = this.material('#123a2a', '#1e7a4d', 0.85, { roughness: 0.34, metalness: 0.22 });
      const eyeMat = this.accent('#2a5a36', '#c2ff7a', 2.5);
      const ringMat = this.accent('#1c4a34', '#7dffb2', 1.9);

      const body = this.addMesh(cachedGeo('spitter-body', () => new THREE.SphereGeometry(0.46, 18, 14)), bodyMat, 0, 0.98, 0);
      body.scale.set(1, 1.05, 1);

      const eye = this.addMesh(cachedGeo('spitter-eye', () => new THREE.SphereGeometry(0.21, 14, 10)), eyeMat, 0, 1.02, 0.34);
      eye.scale.set(1, 1, 0.55);

      const ring = this.addMesh(cachedGeo('spitter-ring', () => new THREE.TorusGeometry(0.68, 0.04, 8, 30)), ringMat, 0, 0.95, 0);
      ring.rotation.x = Math.PI / 2 - 0.18;
      this.spinners.push({ object: ring, speed: 1.6 });

      const tendrilGeo = cachedGeo('spitter-tendril', () => new THREE.ConeGeometry(0.1, 0.46, 6));
      for (let i = 0; i < 3; i += 1) {
        const angle = (i / 3) * Math.PI * 2;
        const tendril = this.addMesh(tendrilGeo, bodyMat, Math.cos(angle) * 0.24, 0.5, Math.sin(angle) * 0.24);
        tendril.rotation.x = Math.PI + Math.sin(angle) * 0.25;
        tendril.rotation.z = Math.cos(angle) * 0.25;
      }
      return;
    }

    // warden (boss)
    const rockMat = this.material('#260a1c', '#6a0f33', 0.72, { roughness: 0.62, metalness: 0.25, flatShading: true });
    const armorMat = this.material('#3a0f28', '#8f1440', 0.75, { roughness: 0.5, metalness: 0.35, flatShading: true });
    const coreMat = this.accent('#6a1240', '#ff4d8d', 2.7);
    const crownMat = this.accent('#5a1038', '#ff6a9c', 2.0);
    const eyeMat = this.accent('#6a1240', '#fff0f8', 3.0);

    const body = this.addMesh(cachedGeo('warden-body', () => new THREE.DodecahedronGeometry(1.34, 0)), rockMat, 0, 1.72, 0);
    body.scale.set(1.04, 0.92, 1);
    body.rotation.set(0.18, 0.4, 0.08);

    const core = this.addMesh(cachedGeo('warden-core', () => new THREE.OctahedronGeometry(0.5, 0)), coreMat, 0, 1.8, 1.02);
    core.scale.set(0.85, 1.2, 0.5);

    for (const side of [-1, 1]) {
      const shoulder = this.addMesh(cachedGeo('warden-shoulder', () => new THREE.IcosahedronGeometry(0.58, 0)), armorMat, side * 1.12, 2.1, 0);
      shoulder.rotation.set(0.3, side * 0.6, 0.1);
      const arm = this.addMesh(cachedGeo('warden-arm', () => new THREE.IcosahedronGeometry(0.44, 0)), armorMat, side * 1.36, 1.15, 0.42);
      arm.rotation.set(0.2, 0.9, 0.2);

      const horn = this.addMesh(cachedGeo('warden-horn', () => new THREE.ConeGeometry(0.2, 1.25, 6)), crownMat, side * 0.62, 2.98, 0.18);
      horn.rotation.set(0.32, 0, side * -0.5);
      const eye = this.addMesh(cachedGeo('warden-eye', () => new THREE.SphereGeometry(0.1, 10, 8)), eyeMat, side * 0.34, 2.12, 1.12);
      eye.scale.set(1.1, 1.3, 0.7);
    }

    for (let i = 0; i < 5; i += 1) {
      const angle = -0.9 + (i / 4) * 1.8;
      const spike = this.addMesh(cachedGeo('warden-spike', () => new THREE.ConeGeometry(0.14, 0.95, 5)), crownMat, Math.sin(angle) * 0.95, 2.72, Math.cos(angle) * 0.42);
      spike.rotation.set(0.42, 0, -Math.sin(angle) * 0.35);
    }

    const thirdEye = this.addMesh(cachedGeo('warden-eye3', () => new THREE.SphereGeometry(0.14, 10, 8)), eyeMat, 0, 2.42, 1.08);
    thirdEye.scale.set(1, 1.25, 0.7);

    const ringA = this.addMesh(cachedGeo('warden-ring-a', () => new THREE.TorusGeometry(1.85, 0.07, 8, 44)), crownMat, 0, 1.72, 0);
    ringA.rotation.x = Math.PI / 2 - 0.22;
    this.spinners.push({ object: ringA, speed: 0.9 });

    const ringB = this.addMesh(cachedGeo('warden-ring-b', () => new THREE.TorusGeometry(2.2, 0.05, 8, 44)), coreMat, 0, 1.6, 0);
    ringB.rotation.x = Math.PI / 2 + 0.26;
    ringB.rotation.z = 0.4;
    this.spinners.push({ object: ringB, speed: -0.65 });
  }

  update(delta: number, elapsed: number, ctx: EnemyContext): void {
    if (this.spawnTimer > 0) this.spawnTimer = Math.max(0, this.spawnTimer - delta);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - delta * 5);

    const pos = this.group.position;
    let dx = ctx.playerPosition.x - pos.x;
    let dz = ctx.playerPosition.z - pos.z;
    const distance = Math.hypot(dx, dz) || 0.0001;
    const toPlayerX = dx / distance;
    const toPlayerZ = dz / distance;

    let moveX = 0;
    let moveZ = 0;
    let charge = 0;

    if (this.kind === 'spitter') {
      if (this.telegraphTimer > 0) {
        this.telegraphTimer = Math.max(0, this.telegraphTimer - delta);
        charge = this.telegraphTimer / 0.55;
        if (this.telegraphTimer <= 0) {
          ctx.fireBolt(pos.x, 1.05, pos.z, toPlayerX, toPlayerZ, 7.6, 14, 0.32, '#a6ff6b');
          this.shootTimer = 2.3 + ctx.rng() * 0.9;
        }
      } else {
        this.shootTimer -= delta;
        if (this.shootTimer <= 0 && distance < 12.5) {
          this.telegraphTimer = 0.55;
        }
      }

      if (distance > 8.6) {
        moveX = toPlayerX;
        moveZ = toPlayerZ;
      } else if (distance < 5.8) {
        moveX = -toPlayerX;
        moveZ = -toPlayerZ;
      } else {
        moveX = -toPlayerZ * this.strafeDir;
        moveZ = toPlayerX * this.strafeDir;
      }
    } else if (this.kind === 'warden') {
      if (this.radialCharge > 0) {
        this.radialCharge = Math.max(0, this.radialCharge - delta);
        charge = this.radialCharge / 0.75;
        if (this.radialCharge <= 0) {
          const offset = ctx.rng() * Math.PI * 2;
          const count = 12;
          for (let i = 0; i < count; i += 1) {
            const angle = offset + (i / count) * Math.PI * 2;
            ctx.fireBolt(pos.x, 1.5, pos.z, Math.sin(angle), Math.cos(angle), 6.4, 15, 0.34, '#ff5e9c');
          }
          this.radialTimer = 4.3;
        }
      } else {
        this.radialTimer -= delta;
        if (this.radialTimer <= 0) this.radialCharge = 0.75;
      }

      this.summonTimer -= delta;
      if (this.summonTimer <= 0) {
        this.summonTimer = 7.5;
        const offset = ctx.rng() * Math.PI * 2;
        for (let i = 0; i < 3; i += 1) {
          const angle = offset + (i / 3) * Math.PI * 2;
          ctx.spawnAdd('drifter', pos.x + Math.sin(angle) * 2.3, pos.z + Math.cos(angle) * 2.3);
        }
      }

      moveX = toPlayerX;
      moveZ = toPlayerZ;
    } else {
      moveX = toPlayerX;
      moveZ = toPlayerZ;
      if (this.kind === 'stalker') {
        const weave = Math.sin(elapsed * 5 + this.phase) * 0.45;
        moveX += -toPlayerZ * weave;
        moveZ += toPlayerX * weave;
      }
      if (distance < this.radius + 0.7) {
        moveX = 0;
        moveZ = 0;
      }
    }

    const moveLength = Math.hypot(moveX, moveZ);
    if (moveLength > 1) {
      moveX /= moveLength;
      moveZ /= moveLength;
    }

    pos.x += (moveX * this.speed + this.knockback.x) * delta;
    pos.z += (moveZ * this.speed + this.knockback.z) * delta;
    this.knockback.multiplyScalar(Math.exp(-6.5 * delta));

    // Face the player strongly, otherwise face travel direction.
    const yawTarget = Math.atan2(dx, dz);
    let yawDelta = yawTarget - this.group.rotation.y;
    yawDelta = ((yawDelta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    this.group.rotation.y += yawDelta * (1 - Math.exp(-9 * delta));

    // Spawn-in pop + telegraph swell.
    const spawnT = THREE.MathUtils.clamp(1 - this.spawnTimer / SPAWN_TIME, 0, 1);
    const spawnScale = spawnT >= 1 ? 1 : Math.max(0.05, easeOutBack(spawnT));
    this.group.scale.setScalar(spawnScale * (1 + charge * 0.24));

    // Bob + spinner animation (elapsed is frozen under reduced motion).
    pos.y = this.hover + Math.sin(elapsed * 2.8 + this.phase) * 0.1 + (this.spawnTimer > 0 ? (1 - spawnT) * 0.5 : 0);
    for (const spinner of this.spinners) {
      spinner.object.rotation.z += spinner.speed * delta;
    }

    // Material flash + telegraph glow.
    for (const material of this.materials) {
      const base = material.userData.baseEmissive as number;
      const extra = material.userData.charge ? charge * 1.4 : 0;
      material.emissiveIntensity = base * (1 + extra) + this.hitFlash * 2.8;
    }
  }

  takeDamage(amount: number, dirX: number, dirZ: number): boolean {
    if (!this.alive) return false;
    this.hp -= amount;
    this.hitFlash = 1;
    const resist = 1 / (1 + this.radius * 1.4);
    this.knockback.x += dirX * 4.5 * resist;
    this.knockback.z += dirZ * 4.5 * resist;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      return true;
    }
    return false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) material.dispose();
    });
  }
}
