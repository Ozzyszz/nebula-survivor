import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Geode } from '../entities/Geode';
import { createSeededRandom } from '../utils/random';
import { disposeObject3D } from '../utils/dispose';
import {
  DEFAULT_DIMENSION_ID,
  DIMENSIONS,
  PORTAL_SLOTS,
  requireDimension,
  type DimensionDef,
  type DimensionId,
} from '../game/dimensions';

export type Collider = {
  x: number;
  z: number;
  r: number;
  active: boolean;
  geode?: boolean;
};

export type RegionId = 'core' | 'crystal' | 'observatory' | 'forge' | 'emerald' | 'abyss' | 'citadel' | 'mirage';
export type PropType = 'crystal' | 'boulder' | 'spire' | 'rock' | 'bloom' | 'obelisk';

export type RegionDef = {
  id: RegionId;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  accent: string;
  floor: string;
  propTypes: PropType[];
  geodeChance: number;
  props: [number, number];
  enemyWeights: { drifter: number; stalker: number; brute: number; spitter: number };
};

export type Sanctuary = {
  id: RegionId;
  name: string;
  x: number;
  z: number;
  core: boolean;
  active: boolean;
  triggerRadius: number;
};

export type PortalInfo = {
  x: number;
  z: number;
  target: DimensionId;
  targetName: string;
  accent: string;
};

export const WORLD_FLOOR_RADIUS = 520;
export const WORLD_PLAY_RADIUS = 496;
export const WORLD_WALL_RADIUS = 512;
export const SPAWN_X = 0;
export const SPAWN_Z = 3.8;
const CORE_RADIUS = 44;
const CHUNK_SIZE = 28;
const LOAD_DISTANCE = 48;
const UNLOAD_DISTANCE = 60;
const TEX_RADIUS = WORLD_FLOOR_RADIUS;
const DETAIL_TILE_WORLD_SIZE = 24;
const PORTAL_CLEARANCE = 8.5;

const PROP_RADIUS: Record<PropType, number> = {
  crystal: 1.0,
  boulder: 1.22,
  spire: 0.72,
  rock: 0.78,
  bloom: 0.84,
  obelisk: 0.72,
};

type RegionArchetype = Omit<RegionDef, 'name' | 'accent' | 'floor'>;

const REGION_ARCHETYPES: RegionArchetype[] = [
  {
    id: 'core',
    subtitle: 'O último farol antes do silêncio',
    x: 0,
    z: 0,
    propTypes: ['crystal', 'spire', 'rock', 'crystal'],
    geodeChance: 0.4,
    props: [4, 6],
    enemyWeights: { drifter: 1, stalker: 1, brute: 1, spitter: 1 },
  },
  {
    id: 'crystal',
    subtitle: 'Flores de luz quebradiça',
    x: 215,
    z: -110,
    propTypes: ['crystal', 'crystal', 'spire', 'crystal'],
    geodeChance: 0.85,
    props: [6, 9],
    enemyWeights: { drifter: 1.2, stalker: 1.25, brute: 0.35, spitter: 0.5 },
  },
  {
    id: 'observatory',
    subtitle: 'Ecos de um céu que já não existe',
    x: -245,
    z: -190,
    propTypes: ['spire', 'spire', 'rock', 'crystal'],
    geodeChance: 0.3,
    props: [5, 8],
    enemyWeights: { drifter: 1, stalker: 1.05, brute: 0.55, spitter: 2.2 },
  },
  {
    id: 'forge',
    subtitle: 'Onde o metal ainda sangra',
    x: 285,
    z: 225,
    propTypes: ['boulder', 'boulder', 'obelisk', 'crystal'],
    geodeChance: 0.2,
    props: [5, 8],
    enemyWeights: { drifter: 1.15, stalker: 0.7, brute: 2.4, spitter: 0.55 },
  },
  {
    id: 'emerald',
    subtitle: 'Poeira viva à deriva',
    x: -355,
    z: 120,
    propTypes: ['bloom', 'bloom', 'crystal', 'rock'],
    geodeChance: 0.35,
    props: [5, 8],
    enemyWeights: { drifter: 1.2, stalker: 1.4, brute: 0.35, spitter: 1.5 },
  },
  {
    id: 'abyss',
    subtitle: 'Nenhuma luz nasce aqui por acaso',
    x: 15,
    z: 415,
    propTypes: ['obelisk', 'obelisk', 'spire', 'rock'],
    geodeChance: 0.15,
    props: [5, 8],
    enemyWeights: { drifter: 0.9, stalker: 1.8, brute: 1.2, spitter: 0.8 },
  },
  {
    id: 'citadel',
    subtitle: 'Muralhas erguidas contra o vazio',
    x: -170,
    z: 340,
    propTypes: ['spire', 'obelisk', 'boulder', 'rock'],
    geodeChance: 0.3,
    props: [6, 9],
    enemyWeights: { drifter: 1, stalker: 1.1, brute: 1.5, spitter: 1 },
  },
  {
    id: 'mirage',
    subtitle: 'Um reflexo que insiste em existir',
    x: 405,
    z: -135,
    propTypes: ['crystal', 'bloom', 'spire', 'obelisk'],
    geodeChance: 0.5,
    props: [5, 8],
    enemyWeights: { drifter: 1.2, stalker: 1.3, brute: 0.5, spitter: 1.6 },
  },
];

const REGION_IDS: RegionId[] = REGION_ARCHETYPES.map((archetype) => archetype.id);

const STARTER_GEODES: Array<[number, number]> = [
  [6.4, 9.6],
  [-8.2, 6.2],
  [8.4, -2.4],
  [-5.8, -6.8],
];

type PropPrototype = {
  solid: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
};

type Chunk = {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  solid: THREE.Mesh | null;
  glow: THREE.Mesh | null;
  colliders: Collider[];
  geodes: Geode[];
};

type Landmark = {
  sanctuary: Sanctuary;
  group: THREE.Group;
  glowMat: THREE.MeshBasicMaterial;
  beacon: THREE.Object3D;
  beaconBaseY: number;
  spinners: Array<{ object: THREE.Object3D; speed: number }>;
  phase: number;
  activeMix: number;
  accent: THREE.Color;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
};

type PortalVisual = {
  info: PortalInfo;
  group: THREE.Group;
  swirl: THREE.Mesh;
  rings: THREE.Mesh[];
  beacon: THREE.Mesh;
  beaconBaseY: number;
  phase: number;
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashSeed(seed: number, cx: number, cz: number): number {
  let h = (seed | 0) ^ Math.imul(cx | 0, 374761393) ^ Math.imul(cz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

function hexToRgba(hex: string, alpha: number): string {
  const value = parseInt(hex.replace('#', ''), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return `#${ca.lerp(cb, t).getHexString()}`;
}

function darkenHex(color: string, factor: number): string {
  const c = new THREE.Color(color);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

function buildRegions(dimension: DimensionDef): RegionDef[] {
  return REGION_ARCHETYPES.map((archetype, index) => {
    const accent = dimension.regionAccents[index];
    const floor = darkenHex(mixHex(dimension.theme.floorTint, accent, 0.36), 0.48);
    return {
      ...archetype,
      name: dimension.regionNames[index],
      accent,
      floor,
    };
  });
}

// ---------------------------------------------------------------- geometry helpers

function paintGeometry(geometry: THREE.BufferGeometry, shade: number, r = 1, g = 1, b = 1): THREE.BufferGeometry {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = r * shade;
    colors[i * 3 + 1] = g * shade;
    colors[i * 3 + 2] = b * shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const tmpMatrix = new THREE.Matrix4();
const tmpPosition = new THREE.Vector3();
const tmpQuaternion = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpEuler = new THREE.Euler();

function part(
  geometry: THREE.BufferGeometry,
  shade: number,
  color: [number, number, number],
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  tmpEuler.set(rx, ry, rz);
  tmpQuaternion.setFromEuler(tmpEuler);
  tmpPosition.set(x, y, z);
  tmpScale.set(sx, sy, sz);
  tmpMatrix.compose(tmpPosition, tmpQuaternion, tmpScale);
  g.applyMatrix4(tmpMatrix);
  paintGeometry(g, shade, color[0], color[1], color[2]);
  return g;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge world geometry parts.');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

const ROCK_COLOR: [number, number, number] = [0.5, 0.6, 0.8];
const GLOW_COLOR: [number, number, number] = [1, 1, 1];

function buildPropPrototype(type: PropType): PropPrototype {
  const solidParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];

  if (type === 'crystal') {
    solidParts.push(part(new THREE.DodecahedronGeometry(0.62, 0), 0.26, ROCK_COLOR, 0, 0.22, 0, 1.25, 0.55, 1.25));
    solidParts.push(part(new THREE.IcosahedronGeometry(0.3, 0), 0.22, ROCK_COLOR, 0.62, 0.16, -0.34, 1, 0.8, 1));
    solidParts.push(part(new THREE.IcosahedronGeometry(0.26, 0), 0.24, ROCK_COLOR, -0.55, 0.14, 0.42, 1, 0.75, 1));

    const crystalGeo = new THREE.OctahedronGeometry(0.3, 0);
    const specs: Array<[number, number, number, number, number, number, number]> = [
      [0, 1.25, 0, 1.05, 4.3, 1.05, 0.04],
      [0.34, 0.86, 0.14, 0.78, 3.0, 0.78, 0.42],
      [-0.32, 0.76, 0.16, 0.72, 2.7, 0.72, -0.46],
      [0.06, 0.66, -0.34, 0.68, 2.2, 0.68, 1.08],
    ];
    specs.forEach(([x, y, z, sx, sy, sz, tilt], i) => {
      glowParts.push(
        part(crystalGeo, 1.15 + (i % 2) * 0.25, GLOW_COLOR, x, y, z, sx, sy, sz, tilt * 0.35, i * 0.9, tilt),
      );
    });
    crystalGeo.dispose();
  } else if (type === 'boulder') {
    solidParts.push(part(new THREE.DodecahedronGeometry(1.0, 0), 0.34, ROCK_COLOR, 0, 0.66, 0, 1.05, 0.86, 1));
    solidParts.push(part(new THREE.IcosahedronGeometry(0.48, 0), 0.28, ROCK_COLOR, 0.76, 0.34, 0.34, 1, 0.8, 1, 0.3, 0.6, 0.2));
    solidParts.push(part(new THREE.IcosahedronGeometry(0.38, 0), 0.3, ROCK_COLOR, -0.66, 0.28, -0.32, 1, 0.78, 1, 0.2, 1.4, 0.3));
    glowParts.push(part(new THREE.OctahedronGeometry(0.22, 0), 1.45, GLOW_COLOR, -0.18, 1.5, 0.22, 1, 2.1, 1, 0.4, 0.6, 0.5));
    glowParts.push(part(new THREE.OctahedronGeometry(0.16, 0), 1.3, GLOW_COLOR, 0.52, 1.22, -0.18, 1, 1.6, 1, 0.6, 1.2, -0.4));
  } else if (type === 'spire') {
    solidParts.push(part(new THREE.CylinderGeometry(0.34, 0.72, 0.5, 7), 0.3, ROCK_COLOR, 0, 0.25, 0, 1, 1, 1));
    solidParts.push(part(new THREE.CylinderGeometry(0.18, 0.5, 3.1, 6), 0.36, ROCK_COLOR, 0, 1.9, 0, 1, 1, 1, 0.04, 0.4, 0.08));
    solidParts.push(part(new THREE.IcosahedronGeometry(0.28, 0), 0.26, ROCK_COLOR, 0.42, 0.2, 0.18, 1, 0.8, 1));
    glowParts.push(part(new THREE.TorusGeometry(0.46, 0.055, 6, 20), 1.85, GLOW_COLOR, 0.03, 1.62, 0, 1, 1, 1, Math.PI / 2, 0.2, 0.05));
    glowParts.push(part(new THREE.TorusGeometry(0.42, 0.05, 6, 20), 1.5, GLOW_COLOR, 0.06, 2.34, 0, 1, 1, 1, Math.PI / 2, 0.35, 0.08));
    glowParts.push(part(new THREE.OctahedronGeometry(0.2, 0), 2.1, GLOW_COLOR, 0.12, 3.2, -0.06, 1, 1.9, 1, 0.08, 0.5, 0.1));
  } else if (type === 'rock') {
    solidParts.push(part(new THREE.IcosahedronGeometry(0.72, 0), 0.3, ROCK_COLOR, 0, 0.38, 0, 0.95, 0.78, 0.95, 0.3, 0.5, 0.2));
    solidParts.push(part(new THREE.IcosahedronGeometry(0.32, 0), 0.26, ROCK_COLOR, 0.56, 0.18, 0.26, 1, 0.8, 1));
    glowParts.push(part(new THREE.OctahedronGeometry(0.18, 0), 1.5, GLOW_COLOR, 0.2, 0.92, 0.14, 1, 2.0, 1, 0.2, 0.6, -0.3));
  } else if (type === 'bloom') {
    solidParts.push(part(new THREE.CylinderGeometry(0.26, 0.6, 0.44, 7), 0.26, ROCK_COLOR, 0, 0.22, 0));
    solidParts.push(part(new THREE.CylinderGeometry(0.1, 0.2, 1.5, 6), 0.4, ROCK_COLOR, 0, 1.0, 0, 1, 1, 1, 0.06, 0, 0.05));
    solidParts.push(part(new THREE.ConeGeometry(0.22, 0.9, 5), 0.34, ROCK_COLOR, 0.32, 0.72, 0.08, 1, 1, 0.5, 0, 0, -0.8));
    solidParts.push(part(new THREE.ConeGeometry(0.22, 0.9, 5), 0.34, ROCK_COLOR, -0.32, 0.68, -0.06, 1, 1, 0.5, 0, 0, 0.8));
    const petal = new THREE.IcosahedronGeometry(0.36, 0);
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2;
      glowParts.push(
        part(
          petal,
          1.35 + (i % 2) * 0.2,
          GLOW_COLOR,
          Math.cos(angle) * 0.42,
          1.78 + Math.sin(angle) * 0.1,
          Math.sin(angle) * 0.42,
          0.85,
          0.42,
          1.15,
          0.35,
          -angle,
          0.25,
        ),
      );
    }
    glowParts.push(part(new THREE.SphereGeometry(0.24, 12, 10), 2.0, GLOW_COLOR, 0, 1.85, 0, 1, 1, 1));
    petal.dispose();
  } else {
    // obelisk
    solidParts.push(part(new THREE.CylinderGeometry(0.46, 0.82, 0.46, 4), 0.26, ROCK_COLOR, 0, 0.23, 0, 1, 1, 1, 0, Math.PI / 4, 0));
    solidParts.push(part(new THREE.CylinderGeometry(0.24, 0.56, 2.9, 4), 0.32, ROCK_COLOR, 0, 1.9, 0, 1, 1, 1, 0.03, Math.PI / 4, 0.05));
    solidParts.push(part(new THREE.ConeGeometry(0.24, 0.6, 4), 0.28, ROCK_COLOR, 0, 3.5, 0, 1, 1, 1, 0.03, Math.PI / 4, 0.05));
    glowParts.push(part(new THREE.BoxGeometry(0.12, 1.7, 0.08), 1.9, GLOW_COLOR, 0.02, 2.0, 0.43, 1, 1, 1, 0, 0, 0.03));
    glowParts.push(part(new THREE.OctahedronGeometry(0.2, 0), 1.5, GLOW_COLOR, -0.02, 3.72, 0, 1, 1.6, 1, 0, 0.4, 0));
  }

  return { solid: mergeParts(solidParts), glow: mergeParts(glowParts) };
}

// ---------------------------------------------------------------- world

export class World {
  readonly group = new THREE.Group();
  readonly radius = WORLD_FLOOR_RADIUS;
  readonly playRadius = WORLD_PLAY_RADIUS;
  readonly wallRadius = WORLD_WALL_RADIUS;
  readonly geodes: Geode[] = [];
  readonly colliders: Collider[] = [];
  skyTexture!: THREE.CanvasTexture;
  regions: RegionDef[] = [];
  sanctuaries: Sanctuary[] = [];
  portals: PortalInfo[] = [];
  dimension: DimensionDef = DIMENSIONS[DEFAULT_DIMENSION_ID];

  private readonly chunkRoot = new THREE.Group();
  private readonly landmarkRoot = new THREE.Group();
  private readonly starterRoot = new THREE.Group();
  private readonly portalRoot = new THREE.Group();
  private readonly chunks = new Map<string, Chunk>();
  private readonly landmarks: Landmark[] = [];
  private readonly portalVisuals: PortalVisual[] = [];
  private readonly propPrototypes: Record<PropType, PropPrototype>;
  private readonly solidMaterial: THREE.MeshStandardMaterial;
  private readonly glowMaterials = new Map<RegionId, THREE.MeshBasicMaterial>();
  private readonly geodeInfo = new WeakMap<Geode, { key: string; collider: Collider }>();
  private readonly starterEntries: Array<{ geode: Geode; collider: Collider; key: string }> = [];
  private readonly brokenGeodes = new Set<string>();
  private readonly floorMaterial: THREE.MeshStandardMaterial;
  private readonly floorOverlayMaterial: THREE.MeshBasicMaterial;
  private readonly floorGeometry: THREE.CircleGeometry;
  private readonly floorOverlayGeometry: THREE.CircleGeometry;
  private readonly wallGeometry: THREE.CylinderGeometry;
  private readonly wallRingGeometry: THREE.TorusGeometry;
  private readonly wallMat: THREE.MeshBasicMaterial;
  private readonly wallRingMat: THREE.MeshBasicMaterial;
  private detailTexture: THREE.CanvasTexture | null = null;
  private macroTexture: THREE.CanvasTexture | null = null;
  private seed = 1337;

  constructor() {
    this.solidMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.14,
      flatShading: true,
    });

    this.propPrototypes = {
      crystal: buildPropPrototype('crystal'),
      boulder: buildPropPrototype('boulder'),
      spire: buildPropPrototype('spire'),
      rock: buildPropPrototype('rock'),
      bloom: buildPropPrototype('bloom'),
      obelisk: buildPropPrototype('obelisk'),
    };
    for (const id of REGION_IDS) {
      this.glowMaterials.set(id, new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true }));
    }

    // Floor: tiled detail stone + transparent macro decal (regions, roads, sigils).
    this.floorMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0.14,
    });
    this.floorGeometry = new THREE.CircleGeometry(WORLD_FLOOR_RADIUS, 128);
    const floor = new THREE.Mesh(this.floorGeometry, this.floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    this.floorOverlayMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(0.92, 0.92, 0.92),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.floorOverlayGeometry = new THREE.CircleGeometry(WORLD_FLOOR_RADIUS, 128);
    const overlay = new THREE.Mesh(this.floorOverlayGeometry, this.floorOverlayMaterial);
    overlay.rotation.x = -Math.PI / 2;
    overlay.position.y = 0.015;
    overlay.renderOrder = 1;
    this.group.add(overlay);

    this.wallMat = new THREE.MeshBasicMaterial({
      color: '#6f5cff',
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wallRingMat = new THREE.MeshBasicMaterial({
      color: '#93f2ff',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wallGeometry = new THREE.CylinderGeometry(WORLD_WALL_RADIUS, WORLD_WALL_RADIUS, 18, 128, 1, true);
    const wall = new THREE.Mesh(this.wallGeometry, this.wallMat);
    wall.position.y = 8;
    this.group.add(wall);
    this.wallRingGeometry = new THREE.TorusGeometry(WORLD_WALL_RADIUS, 0.28, 8, 160);
    const ring = new THREE.Mesh(this.wallRingGeometry, this.wallRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    this.group.add(ring);

    this.group.add(this.landmarkRoot, this.portalRoot, this.starterRoot, this.chunkRoot);

    this.buildStarterGeodes();
    this.applyDimension(DIMENSIONS[DEFAULT_DIMENSION_ID]);
  }

  // ---------------------------------------------------------------- dimensions

  applyDimension(dimension: DimensionDef): void {
    this.dimension = dimension;
    this.regions = buildRegions(dimension);
    this.sanctuaries = this.regions.map((region) => ({
      id: region.id,
      name: region.name,
      x: region.x,
      z: region.z,
      core: region.id === 'core',
      active: region.id === 'core',
      triggerRadius: 5.4,
    }));

    for (const region of this.regions) {
      const material = this.glowMaterials.get(region.id);
      material?.color.set(region.accent).multiplyScalar(0.72);
    }
    this.solidMaterial.color.set(darkenHex(dimension.theme.rockTint, 0.6));
    this.wallMat.color.set(dimension.theme.wall);
    this.wallRingMat.color.set(dimension.theme.wallRing).multiplyScalar(1.35);
    this.floorMaterial.color.set(darkenHex(dimension.theme.floorTint, 0.44));

    this.clearLandmarks();
    this.clearPortals();
    this.disposeThemedTextures();
    this.createThemedTextures(dimension);

    if (this.detailTexture) {
      this.detailTexture.repeat.set((WORLD_FLOOR_RADIUS * 2) / DETAIL_TILE_WORLD_SIZE, (WORLD_FLOOR_RADIUS * 2) / DETAIL_TILE_WORLD_SIZE);
      this.floorMaterial.map = this.detailTexture;
    }
    if (this.macroTexture) this.floorOverlayMaterial.map = this.macroTexture;
    this.floorMaterial.needsUpdate = true;
    this.floorOverlayMaterial.needsUpdate = true;

    this.buildLandmarks();
    this.buildPortals(dimension);
  }

  private createThemedTextures(dimension: DimensionDef): void {
    this.skyTexture = this.createSkyTexture(dimension);
    this.detailTexture = this.createDetailTexture();
    this.macroTexture = this.createMacroTexture(dimension);
  }

  private disposeThemedTextures(): void {
    this.skyTexture?.dispose();
    this.detailTexture?.dispose();
    this.macroTexture?.dispose();
    this.detailTexture = null;
    this.macroTexture = null;
  }

  getArrivalPoint(fromDimension: DimensionId): { x: number; z: number } {
    const portal = this.portals.find((candidate) => candidate.target === fromDimension);
    if (!portal) return { x: SPAWN_X, z: SPAWN_Z };
    const length = Math.hypot(portal.x, portal.z) || 1;
    const radius = Math.max(0, length - 12);
    return { x: (portal.x / length) * radius, z: (portal.z / length) * radius };
  }

  getRegionAt(x: number, z: number): RegionDef {
    if (Math.hypot(x, z) < CORE_RADIUS) return this.regions[0];
    let best = this.regions[1];
    let bestDistance = Infinity;
    for (let i = 1; i < this.regions.length; i += 1) {
      const region = this.regions[i];
      const dx = x - region.x;
      const dz = z - region.z;
      const distance = dx * dx + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = region;
      }
    }
    return best;
  }

  reset(seed: number, playerX: number, playerZ: number): void {
    this.seed = seed;
    this.brokenGeodes.clear();

    for (const key of [...this.chunks.keys()]) this.unloadChunk(key);
    for (const sanctuary of this.sanctuaries) sanctuary.active = sanctuary.core;
    for (const landmark of this.landmarks) {
      landmark.activeMix = landmark.sanctuary.core ? 1 : 0;
      this.applyLandmarkLook(landmark);
    }
    for (const entry of this.starterEntries) {
      entry.geode.reset();
      entry.collider.active = true;
      entry.geode.group.visible = true;
    }
    this.geodes.length = 0;
    for (const entry of this.starterEntries) this.geodes.push(entry.geode);
    this.updateChunks(playerX, playerZ);
    this.rebuildColliders();
    this.update(0, 0, playerX, playerZ);
  }

  markGeodeBroken(geode: Geode): void {
    const info = this.geodeInfo.get(geode);
    if (!info) return;
    this.brokenGeodes.add(info.key);
    info.collider.active = false;
  }

  activateSanctuary(sanctuary: Sanctuary): void {
    if (sanctuary.active) return;
    sanctuary.active = true;
  }

  update(delta: number, elapsed: number, playerX: number, playerZ: number): void {
    this.updateChunks(playerX, playerZ);

    for (const geode of this.geodes) {
      if (geode.active) geode.update(delta, elapsed);
    }

    for (const landmark of this.landmarks) {
      const target = landmark.sanctuary.active ? 1 : 0;
      if (delta > 0) {
        landmark.activeMix += (target - landmark.activeMix) * (1 - Math.exp(-3.5 * delta));
      }
      landmark.beacon.rotation.y = elapsed * (0.55 + landmark.activeMix * 0.9) + landmark.phase;
      landmark.beacon.position.y = landmark.beaconBaseY + Math.sin(elapsed * 1.5 + landmark.phase) * 0.16;
      for (const spinner of landmark.spinners) {
        spinner.object.rotation.y = elapsed * spinner.speed + landmark.phase;
      }
      this.applyLandmarkLook(landmark, elapsed);
    }

    for (const visual of this.portalVisuals) {
      visual.swirl.rotation.z = elapsed * 0.9 + visual.phase;
      if (visual.rings[0]) visual.rings[0].rotation.z = -elapsed * 0.45 + visual.phase;
      if (visual.rings[1]) visual.rings[1].rotation.z = elapsed * 0.62;
      visual.beacon.rotation.y = elapsed * 1.4 + visual.phase;
      visual.beacon.position.y = visual.beaconBaseY + Math.sin(elapsed * 1.8 + visual.phase) * 0.16;
    }

    const wallPulse = 0.06 + Math.sin(elapsed * 1.1) * 0.018;
    this.wallMat.opacity = wallPulse;
    this.wallRingMat.opacity = 0.55 + Math.sin(elapsed * 2.0) * 0.2;
  }

  stabilizeVisuals(): void {
    for (const geode of this.geodes) {
      if (geode.active) geode.stabilizeVisuals();
    }
    for (const landmark of this.landmarks) {
      this.applyLandmarkLook(landmark, 0);
    }
    for (const visual of this.portalVisuals) {
      visual.swirl.rotation.z = visual.phase;
      if (visual.rings[0]) visual.rings[0].rotation.z = visual.phase;
      if (visual.rings[1]) visual.rings[1].rotation.z = 0;
      visual.beacon.rotation.y = visual.phase;
      visual.beacon.position.y = visual.beaconBaseY;
    }
    this.wallMat.opacity = 0.06;
    this.wallRingMat.opacity = 0.55;
  }

  dispose(): void {
    for (const key of [...this.chunks.keys()]) this.unloadChunk(key);
    for (const entry of this.starterEntries) entry.geode.dispose();
    this.starterEntries.length = 0;
    this.clearLandmarks();
    this.clearPortals();
    this.disposeThemedTextures();
    this.floorGeometry.dispose();
    this.floorOverlayGeometry.dispose();
    this.wallGeometry.dispose();
    this.wallRingGeometry.dispose();
    this.floorMaterial.dispose();
    this.floorOverlayMaterial.dispose();
    this.wallMat.dispose();
    this.wallRingMat.dispose();
    for (const material of this.glowMaterials.values()) material.dispose();
    this.glowMaterials.clear();
    this.solidMaterial.dispose();
    for (const proto of Object.values(this.propPrototypes)) {
      proto.solid?.dispose();
      proto.glow?.dispose();
    }
  }

  // ---------------------------------------------------------------- chunks

  private updateChunks(playerX: number, playerZ: number): void {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);
    const wanted = new Set<string>();
    const range = Math.ceil((LOAD_DISTANCE + CHUNK_SIZE) / CHUNK_SIZE);

    for (let dz = -range; dz <= range; dz += 1) {
      for (let dx = -range; dx <= range; dx += 1) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const minX = cx * CHUNK_SIZE;
        const minZ = cz * CHUNK_SIZE;
        const maxX = minX + CHUNK_SIZE;
        const maxZ = minZ + CHUNK_SIZE;
        const closestX = THREE.MathUtils.clamp(playerX, minX, maxX);
        const closestZ = THREE.MathUtils.clamp(playerZ, minZ, maxZ);
        const distance = Math.hypot(closestX - playerX, closestZ - playerZ);
        if (distance > LOAD_DISTANCE) continue;
        const centerX = minX + CHUNK_SIZE / 2;
        const centerZ = minZ + CHUNK_SIZE / 2;
        if (Math.hypot(centerX, centerZ) > this.playRadius + CHUNK_SIZE * 0.45) continue;
        wanted.add(`${cx},${cz}`);
      }
    }

    let changed = false;
    for (const key of wanted) {
      if (this.chunks.has(key)) continue;
      const [cxStr, czStr] = key.split(',');
      this.loadChunk(Number(cxStr), Number(czStr));
      changed = true;
    }

    for (const [key, chunk] of [...this.chunks]) {
      if (wanted.has(key)) continue;
      const minX = chunk.cx * CHUNK_SIZE;
      const minZ = chunk.cz * CHUNK_SIZE;
      const closestX = THREE.MathUtils.clamp(playerX, minX, minX + CHUNK_SIZE);
      const closestZ = THREE.MathUtils.clamp(playerZ, minZ, minZ + CHUNK_SIZE);
      const distance = Math.hypot(closestX - playerX, closestZ - playerZ);
      if (distance > UNLOAD_DISTANCE) {
        this.unloadChunk(key);
        changed = true;
      }
    }

    if (changed) this.rebuildColliders();
  }

  private rebuildColliders(): void {
    this.colliders.length = 0;
    for (const entry of this.starterEntries) this.colliders.push(entry.collider);
    for (const landmark of this.landmarks) {
      const meta = landmark.group.userData.colliders as Collider[] | undefined;
      if (meta) this.colliders.push(...meta);
    }
    for (const chunk of this.chunks.values()) this.colliders.push(...chunk.colliders);
  }

  private loadChunk(cx: number, cz: number): void {
    const key = `${cx},${cz}`;
    const minX = cx * CHUNK_SIZE;
    const minZ = cz * CHUNK_SIZE;
    const centerX = minX + CHUNK_SIZE / 2;
    const centerZ = minZ + CHUNK_SIZE / 2;
    const region = this.getRegionAt(centerX, centerZ);
    const rng = createSeededRandom(hashSeed(this.seed, cx, cz));
    const group = new THREE.Group();
    group.name = `chunk:${key}`;

    const colliders: Collider[] = [];
    const geodes: Geode[] = [];
    const geoPositions: Array<{ x: number; z: number; r: number }> = [];
    const solidGeos: THREE.BufferGeometry[] = [];
    const glowGeos: THREE.BufferGeometry[] = [];

    const clearOfRegionCenter = (x: number, z: number, radius: number) => {
      for (const regionDef of this.regions) {
        if (Math.hypot(x - regionDef.x, z - regionDef.z) < radius) return false;
      }
      return true;
    };
    const clearOfStarterGeodes = (x: number, z: number, radius: number) => {
      for (const [sx, sz] of STARTER_GEODES) {
        if (Math.hypot(x - sx, z - sz) < radius) return false;
      }
      return true;
    };
    const clearOfPortals = (x: number, z: number, radius: number) => {
      for (const portal of this.portals) {
        if (Math.hypot(x - portal.x, z - portal.z) < radius) return false;
      }
      return true;
    };

    // Procedural geodes
    const geodeRoll = rng();
    let geodeCount = geodeRoll < region.geodeChance ? 1 : 0;
    if (region.id === 'crystal' && geodeRoll < region.geodeChance * 0.35) geodeCount = 2;
    for (let i = 0; i < geodeCount; i += 1) {
      let placed = false;
      for (let attempt = 0; attempt < 8 && !placed; attempt += 1) {
        const x = minX + 3 + rng() * (CHUNK_SIZE - 6);
        const z = minZ + 3 + rng() * (CHUNK_SIZE - 6);
        if (!clearOfRegionCenter(x, z, 9)) continue;
        if (!clearOfStarterGeodes(x, z, 4.5)) continue;
        if (!clearOfPortals(x, z, PORTAL_CLEARANCE)) continue;
        if (this.brokenGeodes.has(`${key}:g${i}`)) {
          placed = true;
          break;
        }
        const geode = new Geode(x, z, rng() * 6.28);
        const collider: Collider = { x, z, r: geode.radius, active: true, geode: true };
        group.add(geode.group);
        geodes.push(geode);
        colliders.push(collider);
        this.geodeInfo.set(geode, { key: `${key}:g${i}`, collider });
        geoPositions.push({ x, z, r: 2.1 });
        placed = true;
      }
    }

    // Props
    const propCount = region.props[0] + Math.floor(rng() * (region.props[1] - region.props[0] + 1));
    const placedProps: Array<{ x: number; z: number; r: number }> = [];
    for (let i = 0; i < propCount; i += 1) {
      const type = region.propTypes[Math.floor(rng() * region.propTypes.length)];
      const radius = PROP_RADIUS[type];
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const x = minX + 2.5 + rng() * (CHUNK_SIZE - 5);
        const z = minZ + 2.5 + rng() * (CHUNK_SIZE - 5);
        if (Math.hypot(x, z) > this.playRadius + 14) continue;
        if (!clearOfRegionCenter(x, z, type === 'crystal' ? 8.5 : 7)) continue;
        if (!clearOfStarterGeodes(x, z, 2.6)) continue;
        if (!clearOfPortals(x, z, PORTAL_CLEARANCE)) continue;
        let clash = false;
        for (const other of geoPositions) {
          if (Math.hypot(x - other.x, z - other.z) < radius * 0.8 + other.r) {
            clash = true;
            break;
          }
        }
        if (clash) continue;
        for (const other of placedProps) {
          if (Math.hypot(x - other.x, z - other.z) < radius + other.r + 0.45) {
            clash = true;
            break;
          }
        }
        if (clash) continue;

        const rotY = rng() * Math.PI * 2;
        const scale = 0.82 + rng() * 0.6;
        const proto = this.propPrototypes[type];
        tmpEuler.set(0, rotY, 0);
        tmpQuaternion.setFromEuler(tmpEuler);
        tmpPosition.set(x, 0, z);
        tmpScale.set(scale, scale, scale);
        tmpMatrix.compose(tmpPosition, tmpQuaternion, tmpScale);
        if (proto.solid) {
          const g = proto.solid.clone();
          g.applyMatrix4(tmpMatrix);
          solidGeos.push(g);
        }
        if (proto.glow) {
          const g = proto.glow.clone();
          g.applyMatrix4(tmpMatrix);
          glowGeos.push(g);
        }
        placedProps.push({ x, z, r: radius * scale });
        colliders.push({ x, z, r: radius * scale, active: true });
        break;
      }
    }

    const solidGeo = mergeParts(solidGeos);
    let solidMesh: THREE.Mesh | null = null;
    if (solidGeo) {
      solidMesh = new THREE.Mesh(solidGeo, this.solidMaterial);
      solidMesh.castShadow = false;
      solidMesh.receiveShadow = true;
      group.add(solidMesh);
    }
    const glowGeo = mergeParts(glowGeos);
    let glowMesh: THREE.Mesh | null = null;
    if (glowGeo) {
      glowMesh = new THREE.Mesh(glowGeo, this.glowMaterials.get(region.id) ?? this.glowMaterials.get('core')!);
      group.add(glowMesh);
    }
    this.chunks.set(key, {
      key,
      cx,
      cz,
      group,
      solid: solidMesh,
      glow: glowMesh,
      colliders,
      geodes,
    });

    this.chunkRoot.add(group);
    for (const geode of geodes) this.geodes.push(geode);
  }

  private unloadChunk(key: string): void {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.chunks.delete(key);
    for (const geode of chunk.geodes) {
      geode.group.removeFromParent();
      geode.dispose();
      const index = this.geodes.indexOf(geode);
      if (index >= 0) this.geodes.splice(index, 1);
    }
    chunk.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry !== this.floorGeometry && mesh.geometry !== this.floorOverlayGeometry) {
        mesh.geometry.dispose();
      }
    });
    chunk.group.removeFromParent();
  }

  // ---------------------------------------------------------------- starter + landmarks

  private buildStarterGeodes(): void {
    STARTER_GEODES.forEach(([x, z], index) => {
      const geode = new Geode(x, z, index * 1.3 + 0.4);
      const collider: Collider = { x, z, r: geode.radius, active: true, geode: true };
      const key = `starter:${index}`;
      this.starterRoot.add(geode.group);
      this.starterEntries.push({ geode, collider, key });
      this.geodeInfo.set(geode, { key, collider });
      this.geodes.push(geode);
    });
  }

  private clearLandmarks(): void {
    for (const landmark of this.landmarks) {
      landmark.group.removeFromParent();
      for (const geometry of landmark.geometries) geometry.dispose();
      for (const material of landmark.materials) material.dispose();
    }
    this.landmarks.length = 0;
    this.landmarkRoot.clear();
  }

  private buildLandmarks(): void {
    this.sanctuaries.forEach((sanctuary, index) => {
      const region = this.regions.find((r) => r.id === sanctuary.id) ?? this.regions[0];
      const accent = new THREE.Color(region.accent);
      const solidParts: THREE.BufferGeometry[] = [];
      const glowParts: THREE.BufferGeometry[] = [];
      const solidColor: [number, number, number] = [0.42, 0.52, 0.78];

      // Dais
      solidParts.push(part(new THREE.CylinderGeometry(4.5, 4.8, 0.24, 28), 0.2, solidColor, 0, 0.12, 0));
      solidParts.push(part(new THREE.CylinderGeometry(3.9, 4.1, 0.22, 28), 0.26, solidColor, 0, 0.34, 0));
      solidParts.push(part(new THREE.CylinderGeometry(1.55, 2.0, 0.75, 12), 0.32, solidColor, 0, 0.8, 0));

      // Pillars at diagonals
      for (let i = 0; i < 4; i += 1) {
        const angle = Math.PI / 4 + (i / 4) * Math.PI * 2;
        const px = Math.cos(angle) * 3.75;
        const pz = Math.sin(angle) * 3.75;
        solidParts.push(part(new THREE.CylinderGeometry(0.28, 0.44, 1.9, 6), 0.28, solidColor, px, 1.3, pz));
        solidParts.push(part(new THREE.DodecahedronGeometry(0.4, 0), 0.24, solidColor, px, 0.24, pz, 1.2, 0.7, 1.2));
        glowParts.push(part(new THREE.OctahedronGeometry(0.24, 0), 1.8, GLOW_COLOR, px, 2.55, pz, 1, 1.7, 1, 0, i, 0));
      }

      let beaconGeo: THREE.BufferGeometry;
      let beaconBaseY = 3.3;
      let beaconScale: [number, number, number] = [1, 1, 1];

      if (region.id === 'core') {
        for (let i = 0; i < 4; i += 1) {
          const angle = (i / 4) * Math.PI * 2 + 0.3;
          const px = Math.cos(angle) * 1.75;
          const pz = Math.sin(angle) * 1.75;
          glowParts.push(part(new THREE.CylinderGeometry(0.14, 0.3, 2.2, 4), 1.35, GLOW_COLOR, px, 2.15, pz, 1, 1, 1, 0, angle, 0.06));
        }
        glowParts.push(part(new THREE.TorusGeometry(2.4, 0.07, 6, 44), 1.4, GLOW_COLOR, 0, 0.62, 0, 1, 1, 1, Math.PI / 2, 0, 0));
        beaconGeo = new THREE.OctahedronGeometry(0.52, 0);
        beaconScale = [0.8, 2.0, 0.8];
        beaconBaseY = 3.5;
      } else if (region.id === 'crystal') {
        for (let i = 0; i < 5; i += 1) {
          const angle = (i / 5) * Math.PI * 2;
          const dist = i === 0 ? 0 : 1.15;
          const height = i === 0 ? 3.6 : 2.2 + (i % 2) * 0.8;
          glowParts.push(
            part(
              new THREE.OctahedronGeometry(0.42, 0),
              1.3 + (i % 2) * 0.3,
              GLOW_COLOR,
              Math.cos(angle) * dist,
              1.4 + height * 0.35,
              Math.sin(angle) * dist,
              0.9,
              height / 0.84,
              0.9,
              0.18 * Math.cos(angle),
              angle,
              0.18 * Math.sin(angle),
            ),
          );
        }
        beaconGeo = new THREE.OctahedronGeometry(0.46, 0);
        beaconScale = [0.9, 1.7, 0.9];
        beaconBaseY = 3.9;
      } else if (region.id === 'observatory') {
        solidParts.push(part(new THREE.TorusGeometry(2.55, 0.24, 8, 36, Math.PI * 1.15), 0.32, solidColor, 0.35, 2.4, 0, 1, 1, 1, 0.12, 0.15, 0.35));
        solidParts.push(part(new THREE.TorusGeometry(2.05, 0.12, 6, 30, Math.PI * 0.85), 0.3, solidColor, 0.15, 2.3, 0.3, 1, 1, 1, 0.12, 0.15, 1.4));
        glowParts.push(part(new THREE.TorusGeometry(2.35, 0.06, 6, 40, Math.PI * 1.05), 1.6, GLOW_COLOR, 0.4, 2.42, 0, 1, 1, 1, 0.12, 0.15, 0.45));
        glowParts.push(part(new THREE.TorusGeometry(1.25, 0.06, 6, 32), 1.4, GLOW_COLOR, 0.15, 1.3, 0, 1, 1, 1, Math.PI / 2, 0, 0.2));
        beaconGeo = new THREE.IcosahedronGeometry(0.52, 1);
        beaconBaseY = 3.6;
      } else if (region.id === 'forge') {
        solidParts.push(part(new THREE.BoxGeometry(2.3, 0.75, 1.3), 0.34, solidColor, 0, 1.5, 0, 1, 1, 1, 0, 0.25, 0));
        solidParts.push(part(new THREE.BoxGeometry(1.3, 0.6, 1.3), 0.26, solidColor, 0, 1.0, 0, 1, 1, 1, 0, 0.25, 0));
        solidParts.push(part(new THREE.ConeGeometry(0.42, 1.5, 6), 0.32, solidColor, 1.55, 1.55, 0.25, 1, 1, 1, 0, 0, -Math.PI / 2 + 0.1));
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI * 2;
          solidParts.push(part(new THREE.ConeGeometry(0.2, 1.1, 4), 0.24, solidColor, Math.cos(angle) * 2.2, 0.76, Math.sin(angle) * 2.2, 1, 1, 1, 0.25 * Math.sin(angle), 0, -0.25 * Math.cos(angle)));
        }
        glowParts.push(part(new THREE.TorusGeometry(1.45, 0.09, 6, 34), 1.7, GLOW_COLOR, 0, 2.0, 0, 1, 1, 1, Math.PI / 2, 0, 0));
        glowParts.push(part(new THREE.BoxGeometry(2.05, 0.1, 0.1), 1.9, GLOW_COLOR, 0, 1.52, 0.62, 1, 1, 1, 0, 0.25, 0));
        glowParts.push(part(new THREE.BoxGeometry(0.12, 1.2, 0.12), 1.6, GLOW_COLOR, 0, 1.1, -0.62, 1, 1, 1));
        beaconGeo = new THREE.OctahedronGeometry(0.48, 0);
        beaconScale = [1.1, 1.15, 1.1];
        beaconBaseY = 3.4;
      } else if (region.id === 'emerald') {
        solidParts.push(part(new THREE.CylinderGeometry(0.42, 0.95, 4.2, 7), 0.26, solidColor, 0, 2.45, 0, 1, 1, 1, 0.04, 0, 0.05));
        for (let i = 0; i < 4; i += 1) {
          const angle = (i / 4) * Math.PI * 2 + 0.5;
          solidParts.push(part(new THREE.ConeGeometry(0.55, 2.0, 5), 0.3, solidColor, Math.cos(angle) * 1.25, 1.85, Math.sin(angle) * 1.25, 1, 1, 0.45, 0.55 * Math.sin(angle), -angle, -0.55 * Math.cos(angle)));
        }
        const petal = new THREE.IcosahedronGeometry(1.0, 0);
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI * 2;
          glowParts.push(
            part(
              petal,
              1.35 + (i % 2) * 0.3,
              GLOW_COLOR,
              Math.cos(angle) * 1.3,
              4.0 + Math.sin(angle * 2) * 0.18,
              Math.sin(angle) * 1.3,
              1.0,
              0.42,
              1.55,
              0.4,
              -angle,
              0.2,
            ),
          );
        }
        petal.dispose();
        glowParts.push(part(new THREE.TorusGeometry(2.6, 0.07, 6, 40), 1.3, GLOW_COLOR, 0, 1.1, 0, 1, 1, 1, Math.PI / 2, 0.2, 0));
        beaconGeo = new THREE.SphereGeometry(0.46, 16, 12);
        beaconBaseY = 4.55;
      } else {
        solidParts.push(part(new THREE.CylinderGeometry(0.72, 1.15, 4.4, 4), 0.2, solidColor, 0, 2.8, 0, 1, 1, 1, 0.02, Math.PI / 4, 0.03));
        solidParts.push(part(new THREE.ConeGeometry(0.72, 1.2, 4), 0.24, solidColor, 0, 5.6, 0, 1, 1, 1, 0.02, Math.PI / 4, 0.03));
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI * 2 + 0.25;
          solidParts.push(part(new THREE.ConeGeometry(0.26, 2.0, 4), 0.22, solidColor, Math.cos(angle) * 2.1, 1.25, Math.sin(angle) * 2.1, 1, 1, 1, 0.42 * Math.sin(angle), angle, -0.42 * Math.cos(angle)));
        }
        glowParts.push(part(new THREE.BoxGeometry(0.16, 2.6, 0.12), 1.8, GLOW_COLOR, 0, 3.0, 0.82, 1, 1, 1, 0, 0, 0.03));
        glowParts.push(part(new THREE.TorusGeometry(2.05, 0.07, 6, 36), 1.3, GLOW_COLOR, 0, 0.85, 0, 1, 1, 1, Math.PI / 2, 0, 0));
        beaconGeo = new THREE.OctahedronGeometry(0.42, 0);
        beaconScale = [1.4, 0.86, 0.35];
        beaconBaseY = 4.35;
      }

      const group = new THREE.Group();
      group.position.set(sanctuary.x, 0, sanctuary.z);
      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];

      const solidGeo = mergeParts(solidParts);
      if (solidGeo) {
        const solidMesh = new THREE.Mesh(solidGeo, this.solidMaterial);
        solidMesh.receiveShadow = true;
        group.add(solidMesh);
        geometries.push(solidGeo);
      }
      const glowMat = new THREE.MeshBasicMaterial({
        color: accent.clone().multiplyScalar(0.5),
        vertexColors: true,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      materials.push(glowMat);
      const glowGeo = mergeParts(glowParts);
      if (glowGeo) {
        const glowMesh = new THREE.Mesh(glowGeo, glowMat);
        group.add(glowMesh);
        geometries.push(glowGeo);
      }

      const beaconMat = new THREE.MeshBasicMaterial({
        color: accent.clone().multiplyScalar(1.25),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      materials.push(beaconMat);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = beaconBaseY;
      beacon.scale.set(beaconScale[0], beaconScale[1], beaconScale[2]);
      group.add(beacon);
      geometries.push(beaconGeo);

      const spinners: Landmark['spinners'] = [];
      if (region.id === 'core' || region.id === 'crystal' || region.id === 'abyss' || region.id === 'citadel' || region.id === 'mirage') {
        const ringGeo = new THREE.TorusGeometry(region.id === 'core' ? 2.0 : 1.55, 0.05, 6, 40);
        geometries.push(ringGeo);
        for (let i = 0; i < 2; i += 1) {
          const ring = new THREE.Mesh(ringGeo, glowMat);
          ring.rotation.x = Math.PI / 2 + (i === 0 ? 0.25 : -0.32);
          ring.rotation.z = i * 0.7;
          ring.position.y = beaconBaseY;
          group.add(ring);
          spinners.push({ object: ring, speed: (i === 0 ? 1 : -1) * 0.75 });
        }
      }

      const colliders: Collider[] = [{ x: sanctuary.x, z: sanctuary.z, r: 1.75, active: true }];
      for (let i = 0; i < 4; i += 1) {
        const angle = Math.PI / 4 + (i / 4) * Math.PI * 2;
        colliders.push({ x: sanctuary.x + Math.cos(angle) * 3.75, z: sanctuary.z + Math.sin(angle) * 3.75, r: 0.5, active: true });
      }
      group.userData.colliders = colliders;

      this.landmarkRoot.add(group);
      this.landmarks.push({
        sanctuary,
        group,
        glowMat,
        beacon,
        beaconBaseY,
        spinners,
        phase: index * 1.17,
        activeMix: sanctuary.active ? 1 : 0,
        accent,
        geometries,
        materials,
      });
    });
  }

  private applyLandmarkLook(landmark: Landmark, elapsed = 0): void {
    const mix = landmark.activeMix;
    landmark.glowMat.opacity = 0.14 + mix * 0.34 + Math.sin(elapsed * 2 + landmark.phase) * 0.025;
    landmark.glowMat.color.copy(landmark.accent).multiplyScalar(0.42 + mix * 0.34);
    landmark.beacon.rotation.y = elapsed * (0.55 + mix * 0.9) + landmark.phase;
  }

  // ---------------------------------------------------------------- portals

  private clearPortals(): void {
    for (const visual of this.portalVisuals) {
      visual.group.removeFromParent();
      disposeObject3D(visual.group);
    }
    this.portalVisuals.length = 0;
    this.portals = [];
    this.portalRoot.clear();
  }

  private buildPortals(dimension: DimensionDef): void {
    this.portals = [];
    dimension.portalTargets.forEach((targetId, index) => {
      const slot = PORTAL_SLOTS[index];
      const target = requireDimension(targetId);
      const info: PortalInfo = {
        x: slot.x,
        z: slot.z,
        target: target.id,
        targetName: target.name,
        accent: target.accent,
      };
      this.portals.push(info);

      const group = new THREE.Group();
      group.position.set(info.x, 0, info.z);
      group.rotation.y = Math.atan2(-info.x, -info.z);
      const color = new THREE.Color(info.accent);

      const frameMat = new THREE.MeshStandardMaterial({ color: '#141a30', roughness: 0.5, metalness: 0.6, flatShading: true });
      const glowMat = new THREE.MeshBasicMaterial({
        color: color.clone().multiplyScalar(1.25),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const softMat = new THREE.MeshBasicMaterial({
        color: color.clone().multiplyScalar(0.95),
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      // Base dais + pillars (local space, portal faces the map core)
      const dais = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.26, 28), frameMat);
      dais.position.y = 0.13;
      dais.receiveShadow = true;
      group.add(dais);
      const daisRing = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.09, 6, 40), glowMat);
      daisRing.rotation.x = Math.PI / 2;
      daisRing.position.y = 0.3;
      group.add(daisRing);
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.4, 6), frameMat);
        pillar.position.set(side * 2.85, 1.5, 0);
        pillar.castShadow = true;
        group.add(pillar);
        const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), glowMat);
        cap.position.set(side * 2.85, 2.95, 0);
        group.add(cap);
      }

      // Portal ring + swirling membrane
      const outer = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.16, 8, 44), glowMat);
      outer.position.y = 2.55;
      group.add(outer);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.06, 6, 48), softMat);
      inner.position.y = 2.55;
      group.add(inner);
      const swirlMat = new THREE.MeshBasicMaterial({
        map: createPortalSwirlTexture(info.accent),
        color: color.clone().multiplyScalar(1.0),
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const swirl = new THREE.Mesh(new THREE.CircleGeometry(2.05, 40), swirlMat);
      swirl.position.set(0, 2.55, 0.02);
      group.add(swirl);

      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowMat);
      beacon.position.set(0, 5.15, 0);
      group.add(beacon);

      const beamMat = new THREE.MeshBasicMaterial({
        color: color.clone().multiplyScalar(0.85),
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 18, 12, 1, true), beamMat);
      beam.position.y = 9;
      group.add(beam);

      // Floating label
      const spriteMat = new THREE.SpriteMaterial({
        map: createPortalLabelTexture(target.name, info.accent),
        transparent: true,
        depthWrite: false,
        depthTest: true,
        fog: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(0, 4.1, 0.1);
      sprite.scale.set(4.4, 1.24, 1);
      sprite.renderOrder = 5;
      group.add(sprite);

      this.portalRoot.add(group);
      this.portalVisuals.push({
        info,
        group,
        swirl,
        rings: [outer, inner],
        beacon,
        beaconBaseY: 5.15,
        phase: index * 2.1 + hashString(dimension.id) * 0.0001,
      });
    });
  }

  // ---------------------------------------------------------------- textures

  private createSkyTexture(dimension: DimensionDef): THREE.CanvasTexture {
    const width = 2048;
    const height = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create sky canvas context.');
    const theme = dimension.theme;

    const base = ctx.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, theme.skyTop);
    base.addColorStop(0.42, theme.skyMid);
    base.addColorStop(0.72, theme.skyLow);
    base.addColorStop(1, darkenHex(theme.skyTop, 0.7));
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);

    const rng = createSeededRandom(2024 + (hashString(dimension.id) % 5000));
    const nebulaColors = theme.nebulas.map((hex) => hexToRgba(hex, 1).replace(/,\s*1\)$/, ','));
    for (let i = 0; i < 18; i += 1) {
      const cx = rng() * width;
      const cy = height * 0.2 + rng() * height * 0.6;
      const radius = 150 + rng() * 380;
      const color = nebulaColors[i % nebulaColors.length];
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      gradient.addColorStop(0, `${color}${(0.14 + rng() * 0.16).toFixed(3)})`);
      gradient.addColorStop(0.55, `${color}0.05)`);
      gradient.addColorStop(1, `${color}0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }

    const bandGradient = ctx.createLinearGradient(0, height * 0.35, width, height * 0.8);
    bandGradient.addColorStop(0, hexToRgba(theme.nebulas[1], 0));
    bandGradient.addColorStop(0.35, hexToRgba(theme.nebulas[1], 0.1));
    bandGradient.addColorStop(0.5, hexToRgba(theme.nebulas[3], 0.14));
    bandGradient.addColorStop(0.65, hexToRgba(theme.nebulas[2], 0.08));
    bandGradient.addColorStop(1, hexToRgba(theme.nebulas[2], 0));
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-0.28);
    ctx.translate(-width / 2, -height / 2);
    ctx.fillStyle = bandGradient;
    ctx.fillRect(0, height * 0.25, width, height * 0.5);
    ctx.restore();

    for (let i = 0; i < 1500; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const size = Math.pow(rng(), 3) * 2.6 + 0.4;
      const alpha = 0.35 + rng() * 0.65;
      const tint = rng();
      ctx.fillStyle =
        tint > 0.85
          ? `rgba(255,224,180,${alpha.toFixed(2)})`
          : tint > 0.68
            ? hexToRgba(theme.nebulas[2], Number(alpha.toFixed(2)))
            : `rgba(240,244,255,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 22; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const radius = 6 + rng() * 14;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, hexToRgba(theme.keyLight, 0.9));
      glow.addColorStop(0.25, hexToRgba(theme.nebulas[0], 0.35));
      glow.addColorStop(1, hexToRgba(theme.nebulas[0], 0));
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.needsUpdate = true;
    return texture;
  }

  private createDetailTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create floor detail context.');
    const rng = createSeededRandom(5150);

    ctx.fillStyle = '#626878';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 240; i += 1) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 6 + rng() * 34;
      const shade = rng();
      ctx.fillStyle =
        shade > 0.5
          ? `rgba(200, 210, 235, ${(0.03 + rng() * 0.07).toFixed(3)})`
          : `rgba(20, 24, 40, ${(0.06 + rng() * 0.14).toFixed(3)})`;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Cracks
    ctx.strokeStyle = 'rgba(14, 16, 28, 0.5)';
    for (let c = 0; c < 12; c += 1) {
      let x = rng() * size;
      let y = rng() * size;
      ctx.lineWidth = 1 + rng() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s += 1) {
        x += (rng() - 0.5) * 70;
        y += (rng() - 0.5) * 70;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Glints
    for (let i = 0; i < 420; i += 1) {
      ctx.fillStyle = `rgba(255, 245, 225, ${(0.1 + rng() * 0.35).toFixed(2)})`;
      ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }

  private createMacroTexture(dimension: DimensionDef): THREE.CanvasTexture {
    const size = 2048;
    const center = size / 2;
    const scale = size / (2 * TEX_RADIUS);
    const tx = (x: number) => center + x * scale;
    const ty = (z: number) => center + z * scale;
    const rng = createSeededRandom(31337 + (hashString(dimension.id) % 1000));

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create floor decal context.');
    ctx.clearRect(0, 0, size, size);

    // Region colour washes
    for (const region of this.regions) {
      const radius = (region.id === 'core' ? 110 : 150) * scale;
      const cx = tx(region.x);
      const cy = ty(region.z);
      const wash = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      wash.addColorStop(0, hexToRgba(region.floor, 0.72));
      wash.addColorStop(0.5, hexToRgba(region.floor, 0.36));
      wash.addColorStop(1, hexToRgba(region.floor, 0));
      ctx.fillStyle = wash;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      const rim = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius);
      rim.addColorStop(0, hexToRgba(region.accent, 0));
      rim.addColorStop(0.8, hexToRgba(region.accent, 0.14));
      rim.addColorStop(1, hexToRgba(region.accent, 0));
      ctx.fillStyle = rim;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }

    // Roads from core to each outer region
    const outerRegions = this.regions.filter((r) => r.id !== 'core');
    for (const region of outerRegions) {
      const startX = tx(0);
      const startY = ty(0);
      const endX = tx(region.x);
      const endY = ty(region.z);
      const bend = 0.14;
      const midX = (startX + endX) / 2 + (endY - startY) * bend;
      const midY = (startY + endY) / 2 - (endX - startX) * bend;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(midX, midY, endX, endY);
      ctx.strokeStyle = 'rgba(4, 7, 16, 0.5)';
      ctx.lineWidth = 11 * scale;
      ctx.stroke();
      ctx.strokeStyle = hexToRgba(region.accent, 0.45);
      ctx.lineWidth = 1.4 * scale;
      ctx.setLineDash([9 * scale, 12 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    // World rings
    const rings: Array<[number, string, number, number[]]> = [
      [CORE_RADIUS, 'rgba(140, 210, 255, 0.32)', 5, []],
      [CORE_RADIUS + 3.5, 'rgba(180, 170, 255, 0.22)', 2, [14, 10]],
      [140, 'rgba(130, 170, 255, 0.16)', 3, []],
      [250, 'rgba(140, 180, 255, 0.15)', 3, [22, 16]],
      [360, 'rgba(160, 140, 255, 0.14)', 3, [16, 22]],
      [468, hexToRgba(dimension.accent, 0.28), 6, []],
      [WORLD_PLAY_RADIUS, hexToRgba(dimension.theme.wallRing, 0.22), 3, [8, 12]],
    ];
    for (const [worldRadius, color, width, dash] of rings) {
      ctx.beginPath();
      ctx.arc(center, center, worldRadius * scale, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Tick marks on big rings
    for (const worldRadius of [250, 468]) {
      for (let i = 0; i < 96; i += 1) {
        if (i % 3 !== 0) continue;
        const angle = (i / 96) * Math.PI * 2;
        const inner = worldRadius - (i % 6 === 0 ? 5.2 : 3.2);
        ctx.beginPath();
        ctx.moveTo(center + Math.cos(angle) * inner * scale, center + Math.sin(angle) * inner * scale);
        ctx.lineTo(center + Math.cos(angle) * worldRadius * scale, center + Math.sin(angle) * worldRadius * scale);
        ctx.strokeStyle = 'rgba(165, 230, 255, 0.38)';
        ctx.lineWidth = i % 6 === 0 ? 3 : 1.5;
        ctx.stroke();
      }
    }

    // Radial spokes near the core
    for (let i = 0; i < 20; i += 1) {
      const angle = (i / 20) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(center + Math.cos(angle) * 18 * scale, center + Math.sin(angle) * 18 * scale);
      ctx.lineTo(center + Math.cos(angle) * CORE_RADIUS * scale, center + Math.sin(angle) * CORE_RADIUS * scale);
      ctx.strokeStyle = 'rgba(150, 215, 255, 0.2)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Sanctuary sigils
    for (const region of this.regions) {
      const cx = tx(region.x);
      const cy = ty(region.z);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = hexToRgba(region.accent, 0.42);
      ctx.shadowColor = region.accent;
      ctx.shadowBlur = 16;
      for (const [worldR, width, dash] of [
        [5.4, 4, []],
        [6.4, 2, [12, 9]],
        [9.2, 2, []],
      ] as Array<[number, number, number[]]>) {
        ctx.beginPath();
        ctx.arc(0, 0, worldR * scale, 0, Math.PI * 2);
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const px = Math.cos(angle) * 7.2 * scale;
        const py = Math.sin(angle) * 7.2 * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * 8.2 * scale, Math.sin(angle) * 8.2 * scale, 4, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(region.accent, 0.55);
        ctx.fill();
      }
      ctx.restore();
    }

    // Ground glints
    for (let i = 0; i < 2600; i += 1) {
      const angle = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * (WORLD_PLAY_RADIUS - 4) * scale;
      const x = center + Math.cos(angle) * rr;
      const y = center + Math.sin(angle) * rr;
      const alpha = 0.12 + rng() * 0.4;
      ctx.fillStyle = rng() > 0.7 ? `rgba(255, 232, 200, ${alpha.toFixed(2)})` : hexToRgba(dimension.theme.wallRing, Number(alpha.toFixed(2)));
      ctx.fillRect(x, y, 2, 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
}

function createPortalSwirlTexture(accent: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create portal swirl context.');
  const center = size / 2;
  ctx.clearRect(0, 0, size, size);

  const core = ctx.createRadialGradient(center, center, 0, center, center, center);
  core.addColorStop(0, hexToRgba(accent, 0.85));
  core.addColorStop(0.35, hexToRgba(accent, 0.35));
  core.addColorStop(0.8, hexToRgba(accent, 0.08));
  core.addColorStop(1, hexToRgba(accent, 0));
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  ctx.lineCap = 'round';
  for (let arm = 0; arm < 6; arm += 1) {
    const offset = (arm / 6) * Math.PI * 2;
    ctx.beginPath();
    for (let step = 0; step <= 40; step += 1) {
      const t = step / 40;
      const angle = offset + t * Math.PI * 2.4;
      const radius = 12 + t * (center - 18);
      const x = center + Math.cos(angle) * radius;
      const y = center + Math.sin(angle) * radius;
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.42 - arm * 0.03).toFixed(2)})`;
    ctx.lineWidth = 5 - arm * 0.4;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.stroke();
  }
  for (let ring = 0; ring < 3; ring += 1) {
    ctx.beginPath();
    ctx.arc(center, center, center * (0.35 + ring * 0.22), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.28 - ring * 0.06})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([10 + ring * 4, 14]);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPortalLabelTexture(targetName: string, accent: string): THREE.CanvasTexture {
  const width = 512;
  const height = 144;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create portal label context.');
  ctx.clearRect(0, 0, width, height);

  const radius = 34;
  ctx.beginPath();
  ctx.roundRect(10, 18, width - 20, height - 36, radius);
  ctx.fillStyle = 'rgba(5, 9, 22, 0.9)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 34px Rajdhani, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(200, 220, 255, 0.78)';
  ctx.fillText('PORTAL', width / 2, 48);
  ctx.font = '900 56px Rajdhani, "Segoe UI", sans-serif';
  ctx.fillStyle = '#f4faff';
  ctx.fillText(`→ ${targetName.toUpperCase()}`, width / 2, 96);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
