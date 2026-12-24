import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { disposeObject3D } from '../utils/dispose';

const tmpMatrix = new THREE.Matrix4();
const tmpPosition = new THREE.Vector3();
const tmpQuaternion = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpEuler = new THREE.Euler();

export class Geode {
  readonly group = new THREE.Group();
  readonly radius = 0.66;
  active = true;
  hp = 20;
  maxHp = 20;

  private readonly crystalMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly crystals: THREE.Mesh;
  private readonly phase: number;
  private hitFlash = 0;

  constructor(x: number, z: number, phase: number) {
    this.phase = phase;
    this.group.position.set(x, 0, z);

    this.crystalMat = new THREE.MeshStandardMaterial({
      color: '#5a3a12',
      emissive: '#ffcf6b',
      emissiveIntensity: 1.9,
      roughness: 0.2,
      metalness: 0.35,
      flatShading: true,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#1a1a2a',
      roughness: 0.85,
      metalness: 0.05,
      flatShading: true,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffc95c').multiplyScalar(1.5),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const baseGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const base = new THREE.Mesh(baseGeo, rockMat);
    base.position.y = 0.24;
    base.scale.set(1.15, 0.6, 1.15);
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    const specs: Array<{ h: number; y: number; rot: [number, number]; x: number; z: number }> = [
      { h: 1.5, y: 0.9, rot: [0.06, 0.2], x: 0, z: 0 },
      { h: 0.95, y: 0.6, rot: [0.35, 0.6], x: 0.26, z: 0.1 },
      { h: 0.8, y: 0.5, rot: [-0.42, -0.5], x: -0.24, z: 0.14 },
      { h: 0.7, y: 0.45, rot: [0.18, 1.1], x: 0.02, z: -0.26 },
    ];
    const unit = new THREE.OctahedronGeometry(0.19, 0);
    const parts: THREE.BufferGeometry[] = [];
    for (const spec of specs) {
      const part = unit.clone();
      tmpPosition.set(spec.x, spec.y, spec.z);
      tmpEuler.set(spec.rot[0], spec.rot[1], spec.rot[0] * 0.5);
      tmpQuaternion.setFromEuler(tmpEuler);
      tmpScale.set(1, spec.h / 0.38, 1);
      tmpMatrix.compose(tmpPosition, tmpQuaternion, tmpScale);
      part.applyMatrix4(tmpMatrix);
      parts.push(part);
    }
    unit.dispose();
    const crystalGeo = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!crystalGeo) throw new Error('Could not merge geode crystals.');
    this.crystals = new THREE.Mesh(crystalGeo, this.crystalMat);
    this.crystals.castShadow = true;
    this.crystals.receiveShadow = true;
    this.group.add(this.crystals);

    const ringGeo = new THREE.RingGeometry(0.52, 0.62, 28);
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.group.add(ring);
  }

  update(delta: number, elapsed: number): void {
    if (!this.active) return;
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - delta * 5);
    }
    this.crystalMat.emissiveIntensity = 1.7 + Math.sin(elapsed * 2.6 + this.phase) * 0.35 + this.hitFlash * 2.8;
    this.ringMat.opacity = 0.42 + Math.sin(elapsed * 2.2 + this.phase) * 0.16 + this.hitFlash * 0.3;
    this.crystals.rotation.y += delta * 0.48;
  }

  takeDamage(amount: number): boolean {
    if (!this.active) return false;
    this.hp -= amount;
    this.hitFlash = 1;
    if (this.hp <= 0) {
      this.hp = 0;
      this.active = false;
      this.group.visible = false;
      return true;
    }
    return false;
  }

  reset(): void {
    this.active = true;
    this.hp = this.maxHp;
    this.hitFlash = 0;
    this.group.visible = true;
    this.group.scale.setScalar(1);
    this.crystals.rotation.set(0, 0, 0);
  }

  stabilizeVisuals(): void {
    this.crystalMat.emissiveIntensity = 1.7;
    this.ringMat.opacity = 0.42;
    this.crystals.rotation.set(0, 0, 0);
  }

  dispose(): void {
    disposeObject3D(this.group);
  }
}
