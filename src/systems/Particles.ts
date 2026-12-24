import * as THREE from 'three';

type Particle = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
};

export class ParticleSystem {
  readonly points: THREE.Points;

  private readonly particles: Particle[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private cursor = 0;

  constructor(maxParticles = 620) {
    this.positions = new Float32Array(maxParticles * 3);
    this.colors = new Float32Array(maxParticles * 3);

    for (let i = 0; i < maxParticles; i += 1) {
      this.particles.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        r: 0,
        g: 0,
        b: 0,
        gravity: 0,
        drag: 0,
      });
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.material = new THREE.PointsMaterial({
      size: 0.36,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  spawnBurst(
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    count: number,
    speedMin: number,
    speedMax: number,
    lifeMin: number,
    lifeMax: number,
    rng: () => number,
    intensity = 1.8,
    gravity = 3.2,
    upBias = 0.6,
    drag = 1.6,
  ): void {
    const count2 = Math.min(count, this.particles.length);
    for (let i = 0; i < count2; i += 1) {
      const particle = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.particles.length;

      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const speed = speedMin + (speedMax - speedMin) * rng();
      const sinPhi = Math.sin(phi);

      particle.x = x + (rng() - 0.5) * 0.22;
      particle.y = y + (rng() - 0.5) * 0.22;
      particle.z = z + (rng() - 0.5) * 0.22;
      particle.vx = Math.cos(theta) * sinPhi * speed;
      particle.vy = Math.cos(phi) * speed * 0.7 + upBias * speed;
      particle.vz = Math.sin(theta) * sinPhi * speed;
      particle.maxLife = lifeMin + (lifeMax - lifeMin) * rng();
      particle.life = particle.maxLife;
      particle.r = color.r * intensity;
      particle.g = color.g * intensity;
      particle.b = color.b * intensity;
      particle.gravity = gravity;
      particle.drag = drag;
    }
  }

  update(delta: number): void {
    const count = this.particles.length;
    for (let i = 0; i < count; i += 1) {
      const particle = this.particles[i];
      const offset = i * 3;
      if (particle.life <= 0) {
        this.colors[offset] = 0;
        this.colors[offset + 1] = 0;
        this.colors[offset + 2] = 0;
        continue;
      }

      particle.life -= delta;
      if (particle.life <= 0) {
        particle.life = 0;
        this.colors[offset] = 0;
        this.colors[offset + 1] = 0;
        this.colors[offset + 2] = 0;
        continue;
      }

      particle.vy -= particle.gravity * delta;
      const damping = Math.exp(-particle.drag * delta);
      particle.vx *= damping;
      particle.vz *= damping;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.z += particle.vz * delta;

      const fade = particle.life / particle.maxLife;
      const energy = fade * fade;
      this.positions[offset] = particle.x;
      this.positions[offset + 1] = particle.y;
      this.positions[offset + 2] = particle.z;
      this.colors[offset] = particle.r * energy;
      this.colors[offset + 1] = particle.g * energy;
      this.colors[offset + 2] = particle.b * energy;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }

  clear(): void {
    this.cursor = 0;
    for (const particle of this.particles) particle.life = 0;
    this.colors.fill(0);
    this.geometry.attributes.color.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
