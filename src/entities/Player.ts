import * as THREE from 'three';
import type { InputController } from '../core/InputController';
import { buildAvatar, DEFAULT_AVATAR_ID, requireAvatar, type AvatarId, type AvatarRig } from '../game/avatars';
import type { PlayerStats } from '../game/upgrades';
import { disposeObject3D } from '../utils/dispose';

export type PlayerTuning = {
  speed: number;
  dashMultiplier: number;
  acceleration: number;
};

const DASH_DURATION = 0.16;
const DASH_INVULN = 0.3;
const HIT_INVULN = 0.72;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class Player {
  readonly group = new THREE.Group();
  readonly velocity = new THREE.Vector3();

  hp = 100;
  maxHp = 100;
  alive = true;

  private readonly move = new THREE.Vector2();
  private readonly targetVelocity = new THREE.Vector3();
  private readonly dashDir = new THREE.Vector3();
  private readonly knockback = new THREE.Vector3();

  private readonly figure = new THREE.Group();
  private rig!: AvatarRig;
  private avatarId: AvatarId = DEFAULT_AVATAR_ID;
  private accent = new THREE.Color('#7fe9ff');

  private readonly ringMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#7df3ff').multiplyScalar(1.9),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly glowLight = new THREE.PointLight('#4fe6ff', 6, 7, 2);
  private readonly ring = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.72, 44), this.ringMaterial);

  private invulnTimer = 0;
  private dashTimer = 0;
  private dashCooldownTimer = 0;
  private hitFlash = 0;
  private facing = 0;
  private aimYaw = 0;
  private aimTimer = 0;

  constructor() {
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.035;
    this.group.add(this.ring, this.figure);
    this.glowLight.position.set(0, 1.2, 0.2);
    this.group.add(this.glowLight);
    this.setAvatar(DEFAULT_AVATAR_ID);
  }

  setAvatar(id: AvatarId): void {
    if (this.rig && this.avatarId === id) return;
    if (this.rig) {
      this.figure.remove(this.rig.group);
      disposeObject3D(this.rig.group);
    }
    const def = requireAvatar(id);
    this.avatarId = id;
    this.accent.set(def.accent);
    this.rig = buildAvatar(def);
    this.figure.add(this.rig.group);
    this.ringMaterial.color.copy(this.accent).multiplyScalar(2.6);
    this.glowLight.color.copy(this.accent);
    this.stabilizeVisuals();
  }

  get avatar(): AvatarId {
    return this.avatarId;
  }

  update(delta: number, elapsed: number, input: InputController, tuning: PlayerTuning, stats: PlayerStats): boolean {
    this.invulnTimer = Math.max(0, this.invulnTimer - delta);
    this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - delta);
    if (this.aimTimer > 0) this.aimTimer = Math.max(0, this.aimTimer - delta);

    input.readMovement(this.move);
    let dashStarted = false;

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - delta);
    }

    if (this.alive && this.dashTimer <= 0 && this.dashCooldownTimer <= 0 && input.consumeDashPress()) {
      if (this.move.lengthSq() > 0.01) {
        this.dashDir.set(this.move.x, 0, this.move.y).normalize();
      } else {
        this.dashDir.set(Math.sin(this.facing), 0, Math.cos(this.facing)).normalize();
      }
      this.dashTimer = DASH_DURATION;
      this.dashCooldownTimer = stats.dashCooldown;
      this.invulnTimer = Math.max(this.invulnTimer, DASH_INVULN);
      dashStarted = true;
    }

    const moveSpeed = tuning.speed * stats.moveSpeedMul;

    if (this.dashTimer > 0) {
      this.velocity.copy(this.dashDir).multiplyScalar(moveSpeed * tuning.dashMultiplier);
    } else if (this.alive) {
      this.targetVelocity.set(this.move.x, 0, this.move.y).multiplyScalar(moveSpeed);
      const smoothing = 1 - Math.exp(-tuning.acceleration * delta);
      this.velocity.lerp(this.targetVelocity, smoothing);
    } else {
      this.velocity.multiplyScalar(Math.exp(-6 * delta));
    }

    this.group.position.addScaledVector(this.velocity, delta);
    this.group.position.addScaledVector(this.knockback, delta);
    this.knockback.multiplyScalar(Math.exp(-8 * delta));

    // Facing: movement wins; otherwise turn toward last aim target.
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (planarSpeed > 0.9) {
      const yaw = Math.atan2(this.velocity.x, this.velocity.z);
      this.facing = lerpAngle(this.facing, yaw, 1 - Math.exp(-16 * delta));
    } else if (this.aimTimer > 0) {
      this.facing = lerpAngle(this.facing, this.aimYaw, 1 - Math.exp(-12 * delta));
    }
    this.group.rotation.y = this.facing;

    // Model animation (elapsed is zeroed under reduced-motion).
    const speedNorm = Math.min(planarSpeed / Math.max(moveSpeed, 0.001), 1.6);
    const dashing = this.dashTimer > 0;
    this.figure.position.y = 0.06 + Math.sin(elapsed * 3.2) * 0.06 + speedNorm * 0.02;
    this.figure.rotation.x = THREE.MathUtils.clamp(speedNorm * 0.09, 0, 0.2) + (dashing ? 0.22 : 0);
    this.figure.rotation.z = THREE.MathUtils.lerp(this.figure.rotation.z, -this.move.x * 0.12, 1 - Math.exp(-10 * delta));

    for (let i = 0; i < this.rig.emissive.length; i += 1) {
      const entry = this.rig.emissive[i];
      const pulse = Math.sin(elapsed * 4.2 + i * 0.7) * 0.35 * entry.base;
      entry.material.emissiveIntensity = entry.base + pulse + this.hitFlash * 2.6;
    }

    this.ringMaterial.opacity = 0.5 + Math.sin(elapsed * 2.4) * 0.14 + (dashing ? 0.35 : 0);
    this.glowLight.intensity = 5.6 + Math.sin(elapsed * 3.1) * 0.8 + (dashing ? 2.4 : 0);

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - delta * 4.5);
    }

    if (dashing) this.ringMaterial.color.copy(this.accent).multiplyScalar(3.8);
    else this.ringMaterial.color.copy(this.accent).multiplyScalar(2.5);

    return dashStarted;
  }

  faceToward(target: THREE.Vector3): void {
    this.aimYaw = Math.atan2(target.x - this.group.position.x, target.z - this.group.position.z);
    this.aimTimer = 0.45;
  }

  applyDamage(amount: number, fromX: number, fromZ: number): boolean {
    if (!this.alive || this.invulnTimer > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = HIT_INVULN;
    this.hitFlash = 1;
    const dx = this.group.position.x - fromX;
    const dz = this.group.position.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    this.knockback.set((dx / len) * 7, 0, (dz / len) * 7);
    if (this.hp <= 0) this.alive = false;
    return true;
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  getDashCooldownFraction(maxCooldown: number): number {
    if (maxCooldown <= 0) return 1;
    return 1 - THREE.MathUtils.clamp(this.dashCooldownTimer / maxCooldown, 0, 1);
  }

  get isDashing(): boolean {
    return this.dashTimer > 0;
  }

  get isInvulnerable(): boolean {
    return this.invulnTimer > 0;
  }

  get facingYaw(): number {
    return this.facing;
  }

  getMuzzlePosition(target: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.rig.muzzle.getWorldPosition(target);
  }

  private resetMotion(x: number, z: number, facing: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, facing, 0);
    this.velocity.set(0, 0, 0);
    this.knockback.set(0, 0, 0);
    this.move.set(0, 0);
    this.targetVelocity.set(0, 0, 0);
    this.invulnTimer = 0;
    this.dashTimer = 0;
    this.dashCooldownTimer = 0;
    this.hitFlash = 0;
    this.facing = facing;
    this.aimYaw = facing;
    this.aimTimer = 0;
  }

  reset(x = 0, z = 0, facing = Math.PI): void {
    this.hp = this.maxHp;
    this.alive = true;
    this.resetMotion(x, z, facing);
    this.stabilizeVisuals();
  }

  teleport(x: number, z: number, facing = Math.PI): void {
    this.resetMotion(x, z, facing);
    this.stabilizeVisuals();
  }

  grantInvulnerability(seconds: number): void {
    this.invulnTimer = Math.max(this.invulnTimer, seconds);
  }

  stabilizeVisuals(): void {
    this.figure.position.y = 0.06;
    this.figure.rotation.set(0, 0, 0);
    this.ringMaterial.opacity = 0.55;
    this.ringMaterial.color.copy(this.accent).multiplyScalar(2.5);
    this.glowLight.intensity = 5.6;
    for (const entry of this.rig.emissive) {
      entry.material.emissiveIntensity = entry.base;
    }
  }

  dispose(): void {
    disposeObject3D(this.group);
  }
}
