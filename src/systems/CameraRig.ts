import * as THREE from 'three';

const TRAUMA_MAX = 1;
const TRAUMA_DECAY = 1.5;
const MAX_OFFSET = 0.55;
const MAX_ROLL = 0.09;

function pseudoNoise(t: number, seed: number): number {
  const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export class CameraRig {
  private readonly desiredPosition = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private trauma = 0;
  private time = 0;
  private fovPunch = 0;
  private reducedMotion = false;
  private readonly baseFov: number;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly offset = new THREE.Vector3(0, 5.7, 9.3),
  ) {
    this.baseFov = camera.fov;
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) {
      this.trauma = 0;
      this.fovPunch = 0;
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  addTrauma(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(TRAUMA_MAX, this.trauma + amount);
  }

  punchFov(degrees: number): void {
    if (this.reducedMotion) return;
    this.fovPunch = Math.min(10, this.fovPunch + degrees);
  }

  reset(): void {
    this.time = 0;
    this.trauma = 0;
    this.fovPunch = 0;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  snapTo(target: THREE.Vector3): void {
    this.desiredPosition.copy(target).add(this.offset);
    this.camera.position.copy(this.desiredPosition);
    this.lookTarget.set(target.x, 1.35, target.z - 1.6);
    this.camera.lookAt(this.lookTarget);
  }

  update(delta: number, target: THREE.Vector3, leadX: number, leadZ: number, lag: number): void {
    this.time += delta;

    this.desiredPosition.set(
      target.x + this.offset.x + leadX,
      this.offset.y,
      target.z + this.offset.z + leadZ,
    );
    const factor = 1 - Math.exp(-delta / Math.max(0.001, lag));
    this.camera.position.lerp(this.desiredPosition, factor);

    this.lookTarget.set(target.x + leadX * 0.4, 1.35, target.z + leadZ * 0.4 - 1.6);
    this.camera.lookAt(this.lookTarget);

    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY * delta);
    if (this.trauma > 0 && !this.reducedMotion) {
      const shake = this.trauma * this.trauma;
      const freq = this.time * 31;
      this.camera.position.x += MAX_OFFSET * shake * pseudoNoise(freq, 1);
      this.camera.position.y += MAX_OFFSET * shake * pseudoNoise(freq, 2);
      this.camera.position.z += MAX_OFFSET * 0.7 * shake * pseudoNoise(freq, 3);
      this.camera.rotation.z += MAX_ROLL * shake * pseudoNoise(freq, 4);
    }

    if (this.fovPunch > 0.001) {
      this.fovPunch *= Math.exp(-delta / 0.2);
      if (this.fovPunch < 0.001) this.fovPunch = 0;
    }
    const fov = this.baseFov + this.fovPunch;
    if (Math.abs(fov - this.camera.fov) > 0.001) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
