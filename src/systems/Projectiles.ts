import * as THREE from 'three';

export type Projectile = {
  mesh: THREE.Mesh;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  life: number;
  pierce: number;
  isPlayer: boolean;
  color: string;
  dead: boolean;
  hitIds: number[];
};

export class ProjectileSystem {
  readonly group = new THREE.Group();
  readonly items: Projectile[] = [];

  private readonly playerGeometry = new THREE.OctahedronGeometry(0.17, 0);
  private readonly enemyGeometry = new THREE.OctahedronGeometry(0.2, 0);
  private readonly playerMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#a8f6ff').multiplyScalar(2.6),
  });
  private readonly enemyMaterials = new Map<string, THREE.MeshBasicMaterial>();

  spawnPlayer(x: number, y: number, z: number, dirX: number, dirZ: number, speed: number, damage: number, pierce: number): void {
    const mesh = new THREE.Mesh(this.playerGeometry, this.playerMaterial);
    mesh.scale.set(0.72, 0.72, 2.6);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.atan2(dirX, dirZ);
    this.group.add(mesh);
    this.items.push({
      mesh,
      vx: dirX * speed,
      vz: dirZ * speed,
      radius: 0.26,
      damage,
      life: 1.35,
      pierce,
      isPlayer: true,
      color: '#a8f6ff',
      dead: false,
      hitIds: [],
    });
  }

  spawnEnemy(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    speed: number,
    damage: number,
    radius: number,
    color: string,
  ): void {
    let material = this.enemyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(2.5),
      });
      this.enemyMaterials.set(color, material);
    }
    const mesh = new THREE.Mesh(this.enemyGeometry, material);
    mesh.scale.setScalar(radius / 0.2);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    this.items.push({
      mesh,
      vx: dirX * speed,
      vz: dirZ * speed,
      radius,
      damage,
      life: 3.4,
      pierce: 0,
      isPlayer: false,
      color,
      dead: false,
      hitIds: [],
    });
  }

  update(delta: number): void {
    for (const projectile of this.items) {
      if (projectile.dead) continue;
      projectile.life -= delta;
      if (projectile.life <= 0) {
        projectile.dead = true;
        continue;
      }
      const position = projectile.mesh.position;
      position.x += projectile.vx * delta;
      position.z += projectile.vz * delta;
      projectile.mesh.rotation.y += delta * 9;
    }
  }

  cleanup(): void {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const projectile = this.items[i];
      if (!projectile.dead) continue;
      this.group.remove(projectile.mesh);
      this.items.splice(i, 1);
    }
  }

  clear(): void {
    for (const projectile of this.items) {
      projectile.dead = true;
    }
    this.cleanup();
  }

  dispose(): void {
    this.clear();
    this.playerGeometry.dispose();
    this.enemyGeometry.dispose();
    this.playerMaterial.dispose();
    for (const material of this.enemyMaterials.values()) material.dispose();
    this.enemyMaterials.clear();
  }
}
