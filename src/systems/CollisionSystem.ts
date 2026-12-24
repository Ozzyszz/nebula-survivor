import * as THREE from 'three';
import type { Enemy } from '../entities/Enemy';
import type { Collider } from './World';

export class CollisionSystem {
  resolveWorld(position: THREE.Vector3, radius: number, colliders: Collider[], playRadius: number): void {
    for (const collider of colliders) {
      if (!collider.active) continue;
      const dx = position.x - collider.x;
      const dz = position.z - collider.z;
      const minDistance = radius + collider.r;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq >= minDistance * minDistance) continue;

      const distance = Math.sqrt(distanceSq);
      if (distance > 0.0001) {
        const push = minDistance - distance;
        position.x += (dx / distance) * push;
        position.z += (dz / distance) * push;
      } else {
        position.x += minDistance;
      }
    }

    const limit = playRadius - radius;
    const distance = Math.hypot(position.x, position.z);
    if (distance > limit && distance > 0.0001) {
      const scale = limit / distance;
      position.x *= scale;
      position.z *= scale;
    }
  }

  separateEnemies(enemies: Enemy[]): void {
    for (let i = 0; i < enemies.length; i += 1) {
      const a = enemies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < enemies.length; j += 1) {
        const b = enemies[j];
        if (!b.alive) continue;
        const dx = b.group.position.x - a.group.position.x;
        const dz = b.group.position.z - a.group.position.z;
        const minDistance = a.radius + b.radius;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq >= minDistance * minDistance) continue;

        if (distanceSq <= 0.000001) {
          const nudge = (a.id % 2 === 0 ? 1 : -1) * 0.08 * minDistance;
          a.group.position.x -= nudge;
          b.group.position.x += nudge;
          continue;
        }

        const distance = Math.sqrt(distanceSq);
        const overlap = minDistance - distance;
        const nx = dx / distance;
        const nz = dz / distance;
        const weightA = a.isBoss ? 0.12 : 1;
        const weightB = b.isBoss ? 0.12 : 1;
        const total = weightA + weightB;
        const moveA = (weightB / total) * overlap;
        const moveB = (weightA / total) * overlap;
        a.group.position.x -= nx * moveA;
        a.group.position.z -= nz * moveA;
        b.group.position.x += nx * moveB;
        b.group.position.z += nz * moveB;
      }
    }
  }
}
