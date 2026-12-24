import * as THREE from 'three';

export type PickupKind = 'xp' | 'heal';

const orbGeometry = new THREE.OctahedronGeometry(0.17, 0);
const ringGeometry = new THREE.TorusGeometry(0.3, 0.028, 6, 22);

const xpMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#7df7ff').multiplyScalar(2.2),
});
const healMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#9dff9a').multiplyScalar(2.3),
});
const healRingMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#9dff9a').multiplyScalar(1.5),
  transparent: true,
  opacity: 0.8,
});

export class Pickup {
  readonly group = new THREE.Group();
  active = true;
  age = 0;

  private readonly velocity = new THREE.Vector3();
  private readonly phase: number;
  private readonly core: THREE.Mesh;
  private readonly ring: THREE.Mesh | null = null;

  constructor(
    readonly kind: PickupKind,
    readonly value: number,
    x: number,
    z: number,
    rng: () => number,
  ) {
    this.phase = rng() * Math.PI * 2;
    const angle = rng() * Math.PI * 2;
    const speed = 1.1 + rng() * 1.9;
    this.velocity.set(Math.cos(angle) * speed, 0, Math.sin(angle) * speed);

    this.core = new THREE.Mesh(orbGeometry, kind === 'heal' ? healMaterial : xpMaterial);
    this.core.scale.setScalar(kind === 'heal' ? 1.35 : 1 + Math.min(value, 5) * 0.07);
    this.group.add(this.core);

    if (kind === 'heal') {
      this.ring = new THREE.Mesh(ringGeometry, healRingMaterial);
      this.ring.rotation.x = Math.PI / 2;
      this.group.add(this.ring);
    }

    this.group.position.set(x, 0.88, z);
  }

  update(delta: number, elapsed: number, playerPosition: THREE.Vector3, pickupRadius: number): boolean {
    if (!this.active) return false;
    this.age += delta;

    const pos = this.group.position;
    pos.x += this.velocity.x * delta;
    pos.z += this.velocity.z * delta;
    this.velocity.multiplyScalar(Math.exp(-5.5 * delta));

    const dx = playerPosition.x - pos.x;
    const dz = playerPosition.z - pos.z;
    const distance = Math.hypot(dx, dz);

    if (distance < pickupRadius && distance > 0.0001) {
      const magnetSpeed = 9 + Math.min(this.age, 2) * 6;
      const step = Math.min(distance, magnetSpeed * delta);
      pos.x += (dx / distance) * step;
      pos.z += (dz / distance) * step;
    }

    const bob = 0.88 + Math.sin(elapsed * 3.1 + this.phase) * 0.12;
    pos.y = bob;
    this.core.rotation.y += delta * 2.6;
    this.core.rotation.x += delta * 1.1;
    if (this.ring) {
      this.ring.rotation.z += delta * 1.8;
      this.ring.scale.setScalar(1 + Math.sin(elapsed * 4 + this.phase) * 0.12);
    }

    if (distance < 0.62) {
      this.active = false;
      this.group.visible = false;
      return true;
    }
    return false;
  }

  dispose(): void {
    this.group.removeFromParent();
  }
}
