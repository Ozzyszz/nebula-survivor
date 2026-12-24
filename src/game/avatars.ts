import * as THREE from 'three';
import type { PlayerStats } from './upgrades';
import { disposeObject3D } from '../utils/dispose';

export type AvatarId = 'viajante' | 'cavaleiro' | 'feiticeiro' | 'gato' | 'robo' | 'pinguim';

export type AvatarDef = {
  id: AvatarId;
  name: string;
  tagline: string;
  perk: string;
  accent: string;
  apply: (stats: PlayerStats) => void;
};

export const AVATARS: AvatarDef[] = [
  {
    id: 'viajante',
    name: 'Viajante',
    tagline: 'Astronauta cósmico',
    perk: 'Equilíbrio total',
    accent: '#7fe9ff',
    apply: () => {},
  },
  {
    id: 'cavaleiro',
    name: 'Cavaleiro Bolha',
    tagline: 'Muralha blindada',
    perk: '+25 vida · -8% velocidade',
    accent: '#ffd76b',
    apply: (stats) => {
      stats.maxHp += 25;
      stats.moveSpeedMul *= 0.92;
    },
  },
  {
    id: 'feiticeiro',
    name: 'Mago Cogumelo',
    tagline: 'Feiticeiro esporo',
    perk: '+15% de dano',
    accent: '#ff8ae0',
    apply: (stats) => {
      stats.damage *= 1.15;
    },
  },
  {
    id: 'gato',
    name: 'Gato Cósmico',
    tagline: 'Ágil e curioso',
    perk: '+12% velocidade · -10 vida',
    accent: '#ffb45e',
    apply: (stats) => {
      stats.maxHp -= 10;
      stats.moveSpeedMul *= 1.12;
    },
  },
  {
    id: 'robo',
    name: 'Robô Latinha',
    tagline: 'Lataria turbinada',
    perk: '-22% recarga do dash',
    accent: '#8fffe0',
    apply: (stats) => {
      stats.dashCooldown = Math.max(0.5, stats.dashCooldown * 0.78);
    },
  },
  {
    id: 'pinguim',
    name: 'Pinguim Polar',
    tagline: 'Explorador do gelo',
    perk: '+40% coleta · +10 vida',
    accent: '#9bd6ff',
    apply: (stats) => {
      stats.pickupRadius *= 1.4;
      stats.maxHp += 10;
    },
  },
];

export const DEFAULT_AVATAR_ID: AvatarId = 'viajante';

export function requireAvatar(id: string): AvatarDef {
  const avatar = AVATARS.find((candidate) => candidate.id === id);
  if (!avatar) throw new Error(`Unknown avatar: ${id}`);
  return avatar;
}

export type AvatarRig = {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  emissive: Array<{ material: THREE.MeshStandardMaterial; base: number }>;
};

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addMuzzle(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D {
  const muzzle = new THREE.Object3D();
  muzzle.position.set(x, y, z);
  parent.add(muzzle);
  return muzzle;
}

function buildViajante(emissive: AvatarRig['emissive']): AvatarRig {
  const group = new THREE.Group();
  const armor = new THREE.MeshStandardMaterial({ color: '#22305a', roughness: 0.4, metalness: 0.6, emissive: '#0c1730', emissiveIntensity: 0.5 });
  const armorLight = new THREE.MeshStandardMaterial({ color: '#3a4f8f', roughness: 0.34, metalness: 0.62, emissive: '#14204a', emissiveIntensity: 0.6 });
  const makeGlow = (color: string, glow: string, intensity: number, roughness = 0.28, metalness = 0.3) => {
    const material = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: intensity, roughness, metalness });
    emissive.push({ material, base: intensity });
    return material;
  };
  const trim = makeGlow('#0e3a44', '#52ecff', 1.6, 0.28, 0.35);
  const visor = makeGlow('#0b3844', '#a8fbff', 2.3, 0.15, 0.3);
  const blade = makeGlow('#0e4a55', '#9df8ff', 2.6, 0.16, 0.25);
  const flame = makeGlow('#0d3a44', '#5fe9ff', 2.2, 0.25, 0.3);

  for (const side of [-1, 1]) {
    addMesh(group, new THREE.CapsuleGeometry(0.12, 0.26, 4, 8), armor, side * 0.16, 0.52, 0);
    addMesh(group, new THREE.SphereGeometry(0.15, 12, 10), armorLight, side * 0.16, 0.33, 0.05, 0, 0, 0, 1, 0.7, 1.25);
  }
  addMesh(group, new THREE.CapsuleGeometry(0.33, 0.44, 8, 16), armor, 0, 0.98, 0);
  addMesh(group, new THREE.TorusGeometry(0.35, 0.045, 8, 24), trim, 0, 0.78, 0, Math.PI / 2, 0, 0);
  addMesh(group, new THREE.OctahedronGeometry(0.12, 0), visor, 0, 1.06, 0.29, 0, 0, 0, 0.8, 1.15, 0.6);
  addMesh(group, new THREE.SphereGeometry(0.24, 20, 14), armor, 0, 1.56, 0);
  addMesh(group, new THREE.SphereGeometry(0.2, 18, 12), visor, 0, 1.57, 0.11, 0, 0, 0, 1, 0.42, 0.72);
  addMesh(group, new THREE.ConeGeometry(0.07, 0.34, 6), trim, 0, 1.88, -0.05, -0.28, 0, 0);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.SphereGeometry(0.16, 14, 10), armorLight, side * 0.42, 1.32, 0);
    addMesh(group, new THREE.CapsuleGeometry(0.085, 0.34, 4, 8), armor, side * 0.46, 1.04, 0.04, 0, 0, side * 0.16);
    addMesh(group, new THREE.CylinderGeometry(0.09, 0.11, 0.42, 10), armorLight, side * 0.19, 1.02, -0.28, 0.12, 0, 0);
    addMesh(group, new THREE.ConeGeometry(0.095, 0.42, 10, 1, true), flame, side * 0.19, 0.72, -0.36, Math.PI + 0.14, 0, 0);
  }

  const staff = new THREE.Group();
  staff.position.set(0.56, 1.08, 0.1);
  staff.rotation.set(1.02, 0, -0.16);
  addMesh(staff, new THREE.CylinderGeometry(0.042, 0.058, 1.5, 8), armorLight);
  addMesh(staff, new THREE.TorusGeometry(0.13, 0.035, 8, 20), trim, 0, 0.7, 0, Math.PI / 2, 0, 0);
  addMesh(staff, new THREE.OctahedronGeometry(0.17, 0), blade, 0, 0.86, 0);
  group.add(staff);

  return { group, muzzle: addMuzzle(staff, 0, 0.88, 0), emissive };
}

function buildCavaleiro(emissive: AvatarRig['emissive']): AvatarRig {
  const group = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#9fb0c8', roughness: 0.34, metalness: 0.78, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: '#46526a', roughness: 0.48, metalness: 0.65, flatShading: true });
  const cape = new THREE.MeshStandardMaterial({ color: '#e0455a', roughness: 0.82, metalness: 0.05 });
  const gold = new THREE.MeshStandardMaterial({ color: '#7a5212', emissive: '#ffcf6b', emissiveIntensity: 1.2, roughness: 0.35, metalness: 0.7 });
  emissive.push({ material: gold, base: 1.2 });
  const visor = new THREE.MeshStandardMaterial({ color: '#5a4a18', emissive: '#ffe9a8', emissiveIntensity: 2.0, roughness: 0.2, metalness: 0.3 });
  emissive.push({ material: visor, base: 2.0 });
  const blade = new THREE.MeshStandardMaterial({ color: '#dfeaff', emissive: '#bfe4ff', emissiveIntensity: 0.7, roughness: 0.24, metalness: 0.85, flatShading: true });
  emissive.push({ material: blade, base: 0.7 });

  addMesh(group, new THREE.BoxGeometry(0.8, 1.1, 0.1), cape, 0, 1.05, -0.42, 0.16, 0, 0);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.CapsuleGeometry(0.16, 0.22, 4, 8), dark, side * 0.2, 0.5, 0);
    addMesh(group, new THREE.BoxGeometry(0.3, 0.24, 0.44), dark, side * 0.2, 0.2, 0.06);
    addMesh(group, new THREE.CapsuleGeometry(0.42, 0.46, 8, 12), steel, 0, 1.0, 0, 0, 0, 0, 1, 1, 0.82);
  }
  addMesh(group, new THREE.BoxGeometry(0.68, 0.46, 0.14), dark, 0, 1.12, 0.33);
  addMesh(group, new THREE.OctahedronGeometry(0.15, 0), gold, 0, 1.14, 0.43, 0, 0, 0, 1, 1.2, 0.5);
  addMesh(group, new THREE.CylinderGeometry(0.3, 0.34, 0.44, 8), steel, 0, 1.72, 0);
  addMesh(group, new THREE.BoxGeometry(0.42, 0.09, 0.1), visor, 0, 1.72, 0.31);
  addMesh(group, new THREE.ConeGeometry(0.16, 0.55, 6), cape, 0, 2.12, -0.14, -0.5, 0, 0, 1, 1, 0.6);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.SphereGeometry(0.27, 14, 10), steel, side * 0.58, 1.44, 0, 0, 0, 0, 1.1, 0.82, 1.1);
    addMesh(group, new THREE.SphereGeometry(0.1, 10, 8), gold, side * 0.6, 1.64, 0.02);
    addMesh(group, new THREE.CapsuleGeometry(0.12, 0.34, 4, 8), steel, side * 0.58, 1.12, 0.06, 0, 0, side * 0.24);
    addMesh(group, new THREE.SphereGeometry(0.15, 12, 10), dark, side * 0.63, 0.86, 0.08);
  }
  // Escudo
  addMesh(group, new THREE.CylinderGeometry(0.46, 0.46, 0.13, 10), dark, 0.8, 1.08, 0.22, Math.PI / 2, 0, 0);
  addMesh(group, new THREE.TorusGeometry(0.46, 0.055, 6, 24), gold, 0.8, 1.08, 0.3);
  addMesh(group, new THREE.SphereGeometry(0.15, 12, 10), gold, 0.8, 1.08, 0.34, 0, 0, 0, 1, 1, 0.6);
  // Espada
  const sword = new THREE.Group();
  sword.position.set(-0.74, 1.08, 0.34);
  sword.rotation.set(0.14, 0, 0.18);
  addMesh(sword, new THREE.CylinderGeometry(0.05, 0.06, 0.36, 8), dark, 0, -0.1, 0);
  addMesh(sword, new THREE.BoxGeometry(0.5, 0.09, 0.14), gold, 0, 0.12, 0);
  addMesh(sword, new THREE.BoxGeometry(0.19, 1.28, 0.07), blade, 0, 0.78, 0);
  addMesh(sword, new THREE.ConeGeometry(0.135, 0.34, 4), blade, 0, 1.58, 0, 0, Math.PI / 4, 0, 1, 1, 0.4);
  group.add(sword);

  return { group, muzzle: addMuzzle(sword, 0, 1.7, 0), emissive };
}

function buildFeiticeiro(emissive: AvatarRig['emissive']): AvatarRig {
  const group = new THREE.Group();
  const robe = new THREE.MeshStandardMaterial({ color: '#7a2b5e', roughness: 0.74, metalness: 0.08, flatShading: true });
  const robeDark = new THREE.MeshStandardMaterial({ color: '#43183a', roughness: 0.8, metalness: 0.06 });
  const skin = new THREE.MeshStandardMaterial({ color: '#ffe6c8', roughness: 0.62, metalness: 0.04 });
  const cap = new THREE.MeshStandardMaterial({ color: '#e0457a', roughness: 0.56, metalness: 0.1 });
  const spots = new THREE.MeshStandardMaterial({ color: '#fff5ec', roughness: 0.5, metalness: 0.04, emissive: '#ffe6f2', emissiveIntensity: 0.35 });
  const gold = new THREE.MeshStandardMaterial({ color: '#6a4a12', emissive: '#ffd76b', emissiveIntensity: 1.2, roughness: 0.35, metalness: 0.65 });
  emissive.push({ material: gold, base: 1.2 });
  const eyes = new THREE.MeshStandardMaterial({ color: '#2a1430', emissive: '#fff0ff', emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.1 });
  emissive.push({ material: eyes, base: 1.6 });
  const orb = new THREE.MeshStandardMaterial({ color: '#5a2a4e', emissive: '#ff9be6', emissiveIntensity: 2.4, roughness: 0.2, metalness: 0.2 });
  emissive.push({ material: orb, base: 2.4 });

  addMesh(group, new THREE.CylinderGeometry(0.26, 0.62, 1.12, 10), robe, 0, 0.62, 0);
  addMesh(group, new THREE.TorusGeometry(0.56, 0.05, 6, 22), gold, 0, 0.12, 0, Math.PI / 2, 0, 0);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.CapsuleGeometry(0.1, 0.32, 4, 8), robeDark, side * 0.42, 0.9, 0.08, 0, 0, side * 0.55);
    addMesh(group, new THREE.SphereGeometry(0.11, 12, 10), skin, side * 0.56, 0.76, 0.16);
  }
  addMesh(group, new THREE.SphereGeometry(0.32, 18, 14), skin, 0, 1.42, 0);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.SphereGeometry(0.075, 12, 10), eyes, side * 0.12, 1.47, 0.28, 0, 0, 0, 1, 1.2, 0.6);
    addMesh(group, new THREE.SphereGeometry(0.085, 10, 8), spots, side * 0.3, 1.98, 0.16, 0, 0, 0, 1, 0.4, 1);
  }
  // Chapéu de cogumelo
  addMesh(group, new THREE.CylinderGeometry(0.6, 0.46, 0.14, 16), spots, 0, 1.63, 0);
  addMesh(group, new THREE.SphereGeometry(0.64, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), cap, 0, 1.66, 0, 0, 0, 0, 1, 0.74, 1);
  addMesh(group, new THREE.SphereGeometry(0.13, 12, 8), spots, 0, 2.16, 0, 0, 0, 0, 1, 0.35, 1);
  addMesh(group, new THREE.SphereGeometry(0.1, 10, 8), spots, 0.3, 2.04, 0.3, 0.4, 0, -0.3, 1, 0.35, 1);
  addMesh(group, new THREE.SphereGeometry(0.09, 10, 8), spots, -0.36, 1.98, 0.18, 0, 0, 0.4, 1, 0.35, 1);
  addMesh(group, new THREE.SphereGeometry(0.08, 10, 8), spots, 0.06, 2.08, -0.36, -0.5, 0, 0, 1, 0.35, 1);
  // Cajado
  const staff = new THREE.Group();
  staff.position.set(0.56, 1.02, 0.16);
  staff.rotation.set(0.96, 0, -0.2);
  addMesh(staff, new THREE.CylinderGeometry(0.04, 0.055, 1.48, 8), robeDark, 0, 0.05, 0);
  addMesh(staff, new THREE.TorusGeometry(0.22, 0.04, 6, 20), gold, 0, 0.82, 0, Math.PI / 2, 0, 0);
  addMesh(staff, new THREE.SphereGeometry(0.2, 16, 12), orb, 0, 0.84, 0);
  group.add(staff);

  return { group, muzzle: addMuzzle(staff, 0, 1.0, 0), emissive };
}

function buildGato(emissive: AvatarRig['emissive']): AvatarRig {
  const group = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: '#ff9a4d', roughness: 0.66, metalness: 0.05, flatShading: true });
  const cream = new THREE.MeshStandardMaterial({ color: '#ffe6c2', roughness: 0.7, metalness: 0.04, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: '#b85a22', roughness: 0.7, metalness: 0.04 });
  const nose = new THREE.MeshStandardMaterial({ color: '#ff6f91', roughness: 0.4, metalness: 0.1 });
  const eyes = new THREE.MeshStandardMaterial({ color: '#243a12', emissive: '#d4ff6b', emissiveIntensity: 1.9, roughness: 0.2, metalness: 0.1 });
  emissive.push({ material: eyes, base: 1.9 });
  const collar = new THREE.MeshStandardMaterial({ color: '#0e3a44', emissive: '#7fe9ff', emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.4 });
  emissive.push({ material: collar, base: 1.5 });

  addMesh(group, new THREE.SphereGeometry(0.38, 18, 14), fur, 0, 0.72, 0, 0, 0, 0, 1, 1.08, 0.92);
  addMesh(group, new THREE.SphereGeometry(0.27, 16, 12), cream, 0, 0.66, 0.26, 0, 0, 0, 0.9, 1, 0.55);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.CapsuleGeometry(0.1, 0.15, 4, 8), fur, side * 0.2, 0.24, 0.18);
    addMesh(group, new THREE.CapsuleGeometry(0.1, 0.15, 4, 8), fur, side * 0.2, 0.24, -0.14);
    addMesh(group, new THREE.SphereGeometry(0.12, 12, 10), cream, side * 0.2, 0.12, 0.24, 0, 0, 0, 1, 0.8, 1.2);
    addMesh(group, new THREE.ConeGeometry(0.16, 0.38, 4), fur, side * 0.27, 1.86, 0.02, 0, 0, side * -0.28);
    addMesh(group, new THREE.ConeGeometry(0.085, 0.24, 4), nose, side * 0.27, 1.84, 0.09, 0, 0, side * -0.28, 1, 1, 0.5);
    addMesh(group, new THREE.SphereGeometry(0.095, 14, 12), eyes, side * 0.17, 1.52, 0.36, 0, 0, 0, 1, 1.15, 0.55);
    addMesh(group, new THREE.SphereGeometry(0.038, 10, 8), new THREE.MeshStandardMaterial({ color: '#101820', roughness: 0.2 }), side * 0.17, 1.52, 0.43, 0, 0, 0, 0.8, 1.4, 0.5);
  }
  addMesh(group, new THREE.SphereGeometry(0.4, 18, 14), fur, 0, 1.46, 0, 0, 0, 0, 1.06, 0.92, 0.96);
  addMesh(group, new THREE.SphereGeometry(0.2, 14, 12), cream, 0, 1.36, 0.34, 0, 0, 0, 1.1, 0.72, 0.6);
  addMesh(group, new THREE.SphereGeometry(0.055, 10, 8), nose, 0, 1.43, 0.54);
  for (const side of [-1, 1]) {
    addMesh(group, new THREE.BoxGeometry(0.26, 0.014, 0.014), cream, side * 0.34, 1.4, 0.44, 0, 0, side * 0.14);
    addMesh(group, new THREE.BoxGeometry(0.26, 0.014, 0.014), cream, side * 0.34, 1.33, 0.44, 0, 0, side * -0.12);
    addMesh(group, new THREE.BoxGeometry(0.1, 0.22, 0.02), dark, side * 0.1, 1.8, 0.1, 0.2, 0, 0);
  }
  addMesh(group, new THREE.TorusGeometry(0.3, 0.055, 6, 20), collar, 0, 1.12, 0.02, Math.PI / 2 - 0.16, 0, 0);
  // Cauda em três segmentos
  addMesh(group, new THREE.CapsuleGeometry(0.085, 0.34, 4, 8), fur, -0.34, 0.78, -0.38, 0.85, 0, 0.35);
  addMesh(group, new THREE.CapsuleGeometry(0.075, 0.3, 4, 8), fur, -0.52, 1.08, -0.56, 0.55, 0, 0.55);
  addMesh(group, new THREE.SphereGeometry(0.11, 12, 10), cream, -0.64, 1.34, -0.62);

  return { group, muzzle: addMuzzle(group, 0.02, 1.2, 0.58), emissive };
}

function buildRobo(emissive: AvatarRig['emissive']): AvatarRig {
  const group = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#b9c6d8', roughness: 0.36, metalness: 0.72, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: '#3b4a63', roughness: 0.48, metalness: 0.62, flatShading: true });
  const screen = new THREE.MeshStandardMaterial({ color: '#081018', emissive: '#0a2a3a', emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.3 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0b3844', emissive: '#7ff4ff', emissiveIntensity: 2.3, roughness: 0.2, metalness: 0.1 });
  emissive.push({ material: eyeMat, base: 2.3 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: '#3a2a08', emissive: '#ffd76b', emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.1 });
  emissive.push({ material: mouthMat, base: 1.6 });
  const antennaMat = new THREE.MeshStandardMaterial({ color: '#4a1218', emissive: '#ff6b6b', emissiveIntensity: 2.0, roughness: 0.25, metalness: 0.1 });
  emissive.push({ material: antennaMat, base: 2.0 });

  for (const side of [-1, 1]) {
    addMesh(group, new THREE.CylinderGeometry(0.1, 0.12, 0.32, 8), dark, side * 0.18, 0.32, 0);
    addMesh(group, new THREE.BoxGeometry(0.28, 0.16, 0.42), dark, side * 0.18, 0.1, 0.06);
    addMesh(group, new THREE.CylinderGeometry(0.07, 0.07, 0.44, 8), dark, side * 0.52, 1.0, 0.04, 0, 0, side * 0.28);
    addMesh(group, new THREE.BoxGeometry(0.18, 0.14, 0.2), dark, side * 0.62, 0.76, 0.08);
    addMesh(group, new THREE.BoxGeometry(0.07, 0.2, 0.1), steel, side * 0.68, 0.68, 0.12, 0, 0, side * 0.2);
    addMesh(group, new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), dark, side * 0.36, 1.56, 0, 0, 0, Math.PI / 2);
  }
  addMesh(group, new THREE.CylinderGeometry(0.34, 0.4, 0.74, 10), steel, 0, 0.9, 0);
  addMesh(group, new THREE.BoxGeometry(0.36, 0.28, 0.08), dark, 0, 0.94, 0.36);
  addMesh(group, new THREE.BoxGeometry(0.26, 0.055, 0.05), eyeMat, 0, 1.03, 0.41);
  addMesh(group, new THREE.BoxGeometry(0.16, 0.05, 0.05), mouthMat, 0, 0.87, 0.41);
  const head = new THREE.Group();
  head.position.set(0, 1.58, 0);
  addMesh(head, new THREE.BoxGeometry(0.66, 0.52, 0.54), steel, 0, 0, 0);
  addMesh(head, new THREE.BoxGeometry(0.5, 0.28, 0.08), screen, 0, 0.02, 0.28);
  addMesh(head, new THREE.BoxGeometry(0.11, 0.14, 0.06), eyeMat, -0.14, 0.04, 0.34);
  addMesh(head, new THREE.BoxGeometry(0.11, 0.14, 0.06), eyeMat, 0.14, 0.04, 0.34);
  addMesh(head, new THREE.BoxGeometry(0.28, 0.045, 0.06), mouthMat, 0, -0.13, 0.34);
  addMesh(head, new THREE.CylinderGeometry(0.028, 0.028, 0.26, 8), dark, 0, 0.38, 0);
  addMesh(head, new THREE.SphereGeometry(0.085, 12, 10), antennaMat, 0, 0.54, 0);
  addMesh(head, new THREE.BoxGeometry(0.2, 0.08, 0.06), dark, -0.36, 0.04, 0);
  addMesh(head, new THREE.BoxGeometry(0.2, 0.08, 0.06), dark, 0.36, 0.04, 0);
  group.add(head);

  return { group, muzzle: addMuzzle(head, 0, 0.02, 0.46), emissive };
}

function buildPinguim(emissive: AvatarRig['emissive']): AvatarRig {
  const group = new THREE.Group();
  const feather = new THREE.MeshStandardMaterial({ color: '#1d2a44', roughness: 0.62, metalness: 0.12, flatShading: true });
  const belly = new THREE.MeshStandardMaterial({ color: '#f2f8ff', roughness: 0.66, metalness: 0.04 });
  const beak = new THREE.MeshStandardMaterial({ color: '#ff9e3d', roughness: 0.42, metalness: 0.1 });
  const eye = new THREE.MeshStandardMaterial({ color: '#0a0f1a', roughness: 0.15, metalness: 0.2 });
  const scarf = new THREE.MeshStandardMaterial({ color: '#ff5e6b', roughness: 0.7, metalness: 0.06, emissive: '#5a1218', emissiveIntensity: 0.4 });

  for (const side of [-1, 1]) {
    addMesh(group, new THREE.BoxGeometry(0.22, 0.09, 0.36), beak, side * 0.19, 0.06, 0.16, 0, side * 0.12, 0);
    addMesh(group, new THREE.CapsuleGeometry(0.1, 0.34, 4, 8), feather, side * 0.48, 0.94, 0.02, 0, 0, side * 0.55);
    addMesh(group, new THREE.SphereGeometry(0.065, 12, 10), eye, side * 0.115, 1.56, 0.38, 0, 0, 0, 1, 1.25, 0.6);
    addMesh(group, new THREE.SphereGeometry(0.025, 8, 8), belly, side * 0.135, 1.6, 0.42);
  }
  addMesh(group, new THREE.CapsuleGeometry(0.4, 0.56, 8, 14), feather, 0, 0.8, 0);
  addMesh(group, new THREE.SphereGeometry(0.34, 16, 12), belly, 0, 0.78, 0.28, 0, 0, 0, 0.86, 1.16, 0.52);
  addMesh(group, new THREE.SphereGeometry(0.31, 16, 12), feather, 0, 1.5, 0);
  addMesh(group, new THREE.SphereGeometry(0.26, 14, 10), belly, 0, 1.48, 0.2, 0, 0, 0, 1, 1.02, 0.6);
  addMesh(group, new THREE.ConeGeometry(0.13, 0.3, 6), beak, 0, 1.42, 0.46, Math.PI / 2, 0, 0);
  addMesh(group, new THREE.TorusGeometry(0.3, 0.075, 8, 22), scarf, 0, 1.27, 0.01, Math.PI / 2 - 0.1, 0, 0);
  addMesh(group, new THREE.BoxGeometry(0.14, 0.46, 0.07), scarf, -0.26, 1.04, -0.26, 0.28, 0, 0.22);
  addMesh(group, new THREE.SphereGeometry(0.08, 10, 8), scarf, -0.32, 0.82, -0.32);

  return { group, muzzle: addMuzzle(group, 0.02, 1.34, 0.55), emissive };
}

export function buildAvatar(def: AvatarDef): AvatarRig {
  const emissive: AvatarRig['emissive'] = [];
  let rig: AvatarRig;
  switch (def.id) {
    case 'cavaleiro':
      rig = buildCavaleiro(emissive);
      break;
    case 'feiticeiro':
      rig = buildFeiticeiro(emissive);
      break;
    case 'gato':
      rig = buildGato(emissive);
      break;
    case 'robo':
      rig = buildRobo(emissive);
      break;
    case 'pinguim':
      rig = buildPinguim(emissive);
      break;
    default:
      rig = buildViajante(emissive);
      break;
  }
  rig.group.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) {
      object.castShadow = true;
    }
  });
  return rig;
}

export function createAvatarPreviews(size = 176): Map<AvatarId, string> {
  const previews = new Map<AvatarId, string>();
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 20);
    camera.position.set(1.15, 1.9, 5.7);
    camera.lookAt(0, 1.12, 0);
    scene.add(new THREE.HemisphereLight('#dbe8ff', '#1a1f33', 1.35));
    const key = new THREE.DirectionalLight('#fff4e0', 2.6);
    key.position.set(2.6, 4.6, 4.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#7fe9ff', 1.4);
    rim.position.set(-3.2, 2.6, -3);
    scene.add(rim);

    for (const def of AVATARS) {
      const rig = buildAvatar(def);
      scene.add(rig.group);
      const accentLight = new THREE.PointLight(new THREE.Color(def.accent), 2.2, 5, 2);
      accentLight.position.set(0, 1.2, 2.4);
      scene.add(accentLight);
      renderer.render(scene, camera);
      previews.set(def.id, renderer.domElement.toDataURL('image/png'));
      scene.remove(rig.group, accentLight);
      disposeObject3D(rig.group);
    }
  } catch {
    // Portraits fall back to the avatar initial when WebGL preview fails.
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  return previews;
}
