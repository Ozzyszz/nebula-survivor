import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { InputController } from '../core/InputController';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { Enemy, ENEMY_STATS, type EnemyContext, type EnemyKind } from '../entities/Enemy';
import type { Geode } from '../entities/Geode';
import { Pickup, type PickupKind } from '../entities/Pickup';
import { Player } from '../entities/Player';
import { DEFAULT_AVATAR_ID, requireAvatar, type AvatarId } from '../game/avatars';
import {
  DEFAULT_DIMENSION_ID,
  requireDimension,
  type DimensionDef,
} from '../game/dimensions';
import {
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  requireDifficulty,
  type DifficultyDef,
  type DifficultyId,
} from '../game/difficulty';
import { createBaseStats, rollUpgrades, type PlayerStats, type Upgrade } from '../game/upgrades';
import { WEAPON_ORDER, type WeaponId } from '../game/weapons';
import { AudioSystem } from '../systems/AudioSystem';
import { CameraRig } from '../systems/CameraRig';
import { CollisionSystem } from '../systems/CollisionSystem';
import { DebugTools, type DebugTuning } from '../systems/DebugTools';
import { Hud, type HudWeapon } from '../systems/Hud';
import { Minimap } from '../systems/Minimap';
import { ParticleSystem } from '../systems/Particles';
import { ProjectileSystem } from '../systems/Projectiles';
import { WeaponSystem, type WeaponContext } from '../systems/WeaponSystem';
import { SPAWN_X, SPAWN_Z, World, type PortalInfo, type RegionDef } from '../systems/World';
import { createSeededRandom } from '../utils/random';

type GameState = 'menu' | 'playing' | 'levelup' | 'gameover' | 'paused';

const PLAYER_RADIUS = 0.52;
// Enemies halt just outside their own radius; contact must trigger from there.
const CONTACT_RADIUS = 0.78;
const DEFAULT_SEED = 1337;
const SPAWN_RING_MIN = 17;
const SPAWN_RING_MAX = 23;
const DESPAWN_DISTANCE = 70;
const REGION_DEBOUNCE = 0.35;
const SANCTUARY_HEAL = 28;
const MINIMAP_INTERVAL = 0.09;
const PORTAL_TRIGGER_RADIUS = 2.75;
const PORTAL_HINT_RADIUS = 6;
const PORTAL_COOLDOWN = 3.2;

const SHOT_CYAN = new THREE.Color('#9ff4ff');
const DASH_CYAN = new THREE.Color('#63e8ff');
const HIT_CYAN = new THREE.Color('#e6fcff');
const HEAL_GREEN = new THREE.Color('#a6ff9a');
const AMBER_GLOW = new THREE.Color('#ffc15e');
const SANCTUARY_GOLD = new THREE.Color('#ffd47a');
const CRIMSON = new THREE.Color('#ff4d70');

const ENEMY_DEATH_COLORS: Record<EnemyKind, THREE.Color> = {
  drifter: new THREE.Color('#b58cff'),
  stalker: new THREE.Color('#ff7a9f'),
  brute: new THREE.Color('#ffb057'),
  spitter: new THREE.Color('#a6ff6b'),
  warden: new THREE.Color('#ff5e9c'),
};

function formatWave(wave: number): string {
  return String(wave).padStart(2, '0');
}

function blurActiveElement(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}

function digitIndex(code: string): number {
  if (code === 'Digit1' || code === 'Numpad1') return 0;
  if (code === 'Digit2' || code === 'Numpad2') return 1;
  if (code === 'Digit3' || code === 'Numpad3') return 2;
  if (code === 'Digit4' || code === 'Numpad4') return 3;
  return -1;
}

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly world: World;
  private readonly camera = new THREE.PerspectiveCamera(46, 1, 0.5, 260);
  private readonly scene = new THREE.Scene();
  private readonly cameraRig: CameraRig;
  private readonly input: InputController;
  private readonly player = new Player();
  private readonly projectiles = new ProjectileSystem();
  private readonly particles = new ParticleSystem();
  private readonly audio = new AudioSystem();
  private readonly weapons = new WeaponSystem(this.particles, this.audio);
  private readonly collision = new CollisionSystem();
  private readonly hud = new Hud();
  private readonly minimap: Minimap;
  private readonly hemiLight = new THREE.HemisphereLight('#c9fff0', '#173228', 0.62);
  private readonly keyLight = new THREE.DirectionalLight('#fff6dc', 2.2);
  private readonly rimLight = new THREE.DirectionalLight('#46ffd0', 1.0);
  private readonly pauseButton: HTMLButtonElement;
  private readonly debugTools: DebugTools;
  private readonly loop: Loop;

  private readonly tuning: DebugTuning = {
    speed: 5.8,
    dashMultiplier: 1.85,
    acceleration: 13,
    cameraLag: 0.16,
    exposure: 0.95,
    maxDpr: 1.5,
  };

  private readonly muzzle = new THREE.Vector3();

  private frame = 0;
  private state: GameState = 'menu';
  private pausedForScreenshot = false;
  private reducedMotion = false;
  private composerWidth = -1;
  private composerHeight = -1;
  private composerDpr = -1;

  private seedValue = DEFAULT_SEED;
  private rng = createSeededRandom(DEFAULT_SEED);

  private difficulty: DifficultyDef = requireDifficulty(DEFAULT_DIFFICULTY);
  private selectedDifficulty: DifficultyId = DEFAULT_DIFFICULTY;
  private selectedAvatar: AvatarId = DEFAULT_AVATAR_ID;
  private currentDimension: DimensionDef = requireDimension(DEFAULT_DIMENSION_ID);
  private currentRegion!: RegionDef;
  private regionCandidate!: RegionDef;
  private regionTimer = 0;
  private minimapTimer = 0;
  private portalCooldown = 0;

  private stats: PlayerStats = createBaseStats();
  private xp = 0;
  private level = 1;
  private pendingLevelUps = 0;
  private currentChoices: Upgrade[] = [];
  private kills = 0;
  private elapsed = 0;
  private animElapsed = 0;

  private wave = 1;
  private waveActive = false;
  private pendingSpawns: EnemyKind[] = [];
  private spawnTimer = 0;
  private intermission = 0;

  private readonly enemies: Enemy[] = [];
  private readonly pickups: Pickup[] = [];

  private shotCooldown = 0.3;
  private pickupStreak = 0;
  private pickupStreakTimer = 0;
  private lastEnemyShotSfx = -1;
  private hintHidden = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.info.autoReset = false;
    this.renderer.toneMappingExposure = this.tuning.exposure;

    this.cameraRig = new CameraRig(this.camera);
    this.pauseButton = this.getElement('#pause-button') as HTMLButtonElement;
    this.minimap = new Minimap(this.getElement('#minimap') as HTMLCanvasElement);
    this.input = new InputController(
      this.getElement('#touch-stick'),
      this.getElement('#touch-knob'),
      this.getElement('#dash-button'),
    );
    this.debugTools = new DebugTools(this.tuning, () => {
      this.renderer.toneMappingExposure = this.tuning.exposure;
      this.syncRendererSize();
    });

    this.world = new World();
    this.currentDimension = this.world.dimension;
    this.scene.fog = new THREE.FogExp2('#061a1c', 0.0105);
    this.scene.add(
      this.world.group,
      this.player.group,
      this.projectiles.group,
      this.weapons.group,
      this.particles.points,
    );

    this.setupLights();
    this.applyDimensionLook(this.currentDimension);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.48, 0.9);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.loop = new Loop(
      (delta) => this.update(delta),
      () => this.render(),
    );

    window.addEventListener('keydown', this.onKeyDown);
    this.pauseButton.addEventListener('click', this.onPauseClick);

    this.enterMenu();
    this.syncRendererSize();
    this.installTestHooks();
    this.publishDiagnostics();
  }

  start(): void {
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    window.removeEventListener('keydown', this.onKeyDown);
    this.pauseButton.removeEventListener('click', this.onPauseClick);
    this.input.dispose();
    this.audio.dispose();
    this.debugTools.dispose();
    this.clearEnemies();
    this.clearPickups();
    this.projectiles.dispose();
    this.weapons.dispose();
    this.particles.dispose();
    this.player.dispose();
    this.world.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  // ---------------------------------------------------------------- update

  private update(delta: number): void {
    this.frame += 1;
    if (this.pausedForScreenshot) return;
    if (this.state === 'playing') {
      this.step(delta);
    } else if (this.state === 'menu' || this.state === 'gameover') {
      this.updateAmbient(delta);
    }
  }

  private updateAmbient(delta: number): void {
    if (this.reducedMotion) return;
    this.animElapsed += delta;
    const position = this.player.group.position;
    this.particles.update(delta);
    this.world.update(delta, this.animElapsed, position.x, position.z);
    this.updateKeyLight(position);
    if (this.state === 'menu') {
      const driftX = Math.sin(this.animElapsed * 0.22) * 1.1;
      const driftZ = Math.cos(this.animElapsed * 0.17) * 0.5;
      this.cameraRig.update(delta, position, driftX, driftZ, 0.5);
    } else {
      this.cameraRig.update(delta, position, 0, 0, this.tuning.cameraLag);
    }
    this.advanceMinimap(delta);
  }

  private step(delta: number): void {
    if (this.state !== 'playing') return;

    this.elapsed += delta;
    this.animElapsed += delta;
    const animDelta = this.reducedMotion ? 0 : delta;
    const animTime = this.reducedMotion ? 0 : this.animElapsed;

    this.shotCooldown = Math.max(0, this.shotCooldown - delta);
    this.portalCooldown = Math.max(0, this.portalCooldown - delta);
    if (this.pickupStreakTimer > 0) {
      this.pickupStreakTimer -= delta;
      if (this.pickupStreakTimer <= 0) this.pickupStreak = 0;
    }

    const player = this.player;
    const position = player.group.position;

    // Player movement, dash and world collision.
    const dashStarted = player.update(delta, animTime, this.input, this.tuning, this.stats);
    if (dashStarted) {
      this.audio.dash();
      this.cameraRig.punchFov(3.2);
      this.cameraRig.addTrauma(0.14);
      if (!this.reducedMotion) {
        this.particles.spawnBurst(position.x, 0.35, position.z, DASH_CYAN, 12, 1.4, 4.4, 0.18, 0.45, this.rng, 1.7, 1.0, 0.35, 1.8);
      }
    }
    this.world.update(animDelta, animTime, position.x, position.z);
    this.collision.resolveWorld(position, PLAYER_RADIUS, this.world.colliders, this.world.playRadius);

    if (!this.hintHidden && (this.elapsed > 8 || Math.hypot(position.x - SPAWN_X, position.z - SPAWN_Z) > 3.6)) {
      this.hintHidden = true;
      this.hud.hideHint();
    }

    this.updateRegion(delta);
    this.updatePortalHint();
    if (this.portalCooldown <= 0 && this.tryPortalTravel()) return;
    this.updateWaves(delta);

    // Enemies chase, shoot and body-block the player.
    const ctx: EnemyContext = {
      playerPosition: position,
      rng: () => this.rng(),
      fireBolt: (ox, oy, oz, dirX, dirZ, speed, damage, radius, color) => {
        this.onEnemyBolt(ox, oy, oz, dirX, dirZ, speed, damage, radius, color);
      },
      spawnAdd: (kind, x, z) => {
        this.onSpawnAdd(kind, x, z);
      },
    };

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      enemy.update(delta, animTime, ctx);
    }

    this.collision.separateEnemies(this.enemies);
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const ep = enemy.group.position;
      this.collision.resolveWorld(ep, enemy.radius, this.world.colliders, this.world.playRadius);
      const dx = ep.x - position.x;
      const dz = ep.z - position.z;
      const reach = enemy.radius + CONTACT_RADIUS;
      if (dx * dx + dz * dz <= reach * reach) {
        this.hurtPlayer(enemy.contactDamage, ep.x, ep.z);
        if (this.state !== 'playing') {
          this.syncHud();
          return;
        }
      }
    }
    this.despawnFarEnemies(position);

    this.updateAutoFire();

    this.projectiles.update(delta);
    this.resolveProjectiles();
    if (this.state !== 'playing') {
      this.syncHud();
      return;
    }

    const weaponCtx: WeaponContext = {
      playerPosition: position,
      stats: this.stats,
      enemies: this.enemies,
      geodes: this.world.geodes,
      rng: () => this.rng(),
      reducedMotion: this.reducedMotion,
      onGeodeBroken: (geode) => this.onGeodeBroken(geode),
      onShake: (amount) => this.cameraRig.addTrauma(amount),
    };
    this.weapons.update(delta, weaponCtx);
    this.reapEnemies();
    this.checkSanctuaries();

    this.updatePickups(delta, animTime);
    if (this.pendingLevelUps > 0 && this.state === 'playing') {
      this.beginLevelUp();
    }

    this.particles.update(delta);
    this.advanceMinimap(delta);

    const leadX = THREE.MathUtils.clamp(player.velocity.x * 0.1, -0.7, 0.7);
    const leadZ = THREE.MathUtils.clamp(player.velocity.z * 0.1, -0.7, 0.7);
    this.cameraRig.update(delta, position, leadX, leadZ, this.tuning.cameraLag);
    this.updateKeyLight(position);

    this.syncHud();
  }

  private render(): void {
    this.syncRendererSize();
    this.renderer.info.reset();
    this.composer.render();
    this.publishDiagnostics();
  }

  private syncRendererSize(): void {
    resizeRenderer(this.renderer, this.camera, this.tuning.maxDpr);
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const dpr = this.renderer.getPixelRatio();
    if (width === this.composerWidth && height === this.composerHeight && dpr === this.composerDpr) return;
    this.composerWidth = width;
    this.composerHeight = height;
    this.composerDpr = dpr;
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
  }

  // ---------------------------------------------------------------- scene

  private setupLights(): void {
    this.scene.add(this.hemiLight);

    const key = this.keyLight;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -24;
    key.shadow.camera.right = 24;
    key.shadow.camera.top = 24;
    key.shadow.camera.bottom = -24;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 72;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.035;
    key.shadow.camera.updateProjectionMatrix();
    this.scene.add(key, key.target);

    this.rimLight.position.set(-9, 6, -10);
    this.scene.add(this.rimLight);
  }

  private applyDimensionLook(dimension: DimensionDef): void {
    const theme = dimension.theme;
    this.scene.background = this.world.skyTexture;
    this.scene.backgroundIntensity = theme.backgroundIntensity;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(theme.fog);
      this.scene.fog.density = theme.fogDensity;
    }
    this.hemiLight.color.set(theme.hemiSky);
    this.hemiLight.groundColor.set(theme.hemiGround);
    this.hemiLight.intensity = 0.64;
    this.keyLight.color.set(theme.keyLight);
    this.rimLight.color.set(theme.rimLight);
  }

  private updateKeyLight(target: THREE.Vector3): void {
    this.keyLight.position.set(target.x + 8, 16, target.z + 6);
    this.keyLight.target.position.set(target.x, 0, target.z);
    this.keyLight.target.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- world traversal

  private updateRegion(delta: number): void {
    const position = this.player.group.position;
    const region = this.world.getRegionAt(position.x, position.z);
    if (region.id !== this.regionCandidate.id) {
      this.regionCandidate = region;
      this.regionTimer = REGION_DEBOUNCE;
      return;
    }
    this.regionTimer = Math.max(0, this.regionTimer - delta);
    if (this.regionTimer <= 0 && region.id !== this.currentRegion.id) {
      this.currentRegion = region;
      this.hud.showBanner(region.name, region.subtitle, 'region');
      this.audio.regionEnter();
    }
  }

  private nearestPortal(maxDistance: number): PortalInfo | null {
    const position = this.player.group.position;
    let nearest: PortalInfo | null = null;
    let best = maxDistance * maxDistance;
    for (const portal of this.world.portals) {
      const dx = position.x - portal.x;
      const dz = position.z - portal.z;
      const distance = dx * dx + dz * dz;
      if (distance <= best) {
        best = distance;
        nearest = portal;
      }
    }
    return nearest;
  }

  private updatePortalHint(): void {
    const portal =
      this.state === 'playing' && this.player.alive && this.portalCooldown <= 0
        ? this.nearestPortal(PORTAL_HINT_RADIUS)
        : null;
    this.hud.setPortalHint(portal?.targetName ?? null, portal?.accent);
  }

  private tryPortalTravel(): boolean {
    if (!this.player.alive) return false;
    const portal = this.nearestPortal(PORTAL_TRIGGER_RADIUS);
    if (!portal) return false;
    this.travelToDimension(requireDimension(portal.target));
    return true;
  }

  private travelToDimension(target: DimensionDef, announce = true): void {
    if (target.id === this.currentDimension.id) return;
    const previous = this.currentDimension;
    this.world.applyDimension(target);
    this.currentDimension = target;
    this.applyDimensionLook(target);
    const arrival = this.world.getArrivalPoint(previous.id);

    this.clearEnemies();
    this.clearPickups();
    this.projectiles.clear();
    this.particles.clear();
    this.pendingSpawns = [];
    this.waveActive = false;
    this.spawnTimer = 0;
    this.intermission = 1.6;

    this.world.reset(this.seedValue, arrival.x, arrival.z);
    const yaw = Math.atan2(-arrival.x, -arrival.z);
    this.player.teleport(arrival.x, arrival.z, yaw);
    this.player.grantInvulnerability(1.4);
    this.cameraRig.reset();
    this.cameraRig.snapTo(this.player.group.position);
    this.cameraRig.punchFov(4.2);
    this.updateKeyLight(this.player.group.position);

    this.currentRegion = this.world.getRegionAt(arrival.x, arrival.z);
    this.regionCandidate = this.currentRegion;
    this.regionTimer = 0;
    this.hintHidden = true;
    this.hud.hideHint();
    this.portalCooldown = PORTAL_COOLDOWN;

    if (announce) {
      this.audio.portal();
      this.cameraRig.addTrauma(0.32);
      this.hud.flashPortal(target.accent);
      this.hud.showDimensionBanner(target.name, target.subtitle, target.accent);
      if (!this.reducedMotion) {
        this.particles.spawnBurst(
          arrival.x,
          1.0,
          arrival.z,
          new THREE.Color(target.accent),
          30,
          2.0,
          6.2,
          0.32,
          0.8,
          this.rng,
          2.1,
          1.3,
          0.7,
          1.5,
        );
      }
    }
    this.hud.setPortalHint(null);
    this.syncHud();
    this.drawMinimap();
  }

  private checkSanctuaries(): void {
    const position = this.player.group.position;
    for (const sanctuary of this.world.sanctuaries) {
      if (sanctuary.active) continue;
      const dx = position.x - sanctuary.x;
      const dz = position.z - sanctuary.z;
      if (dx * dx + dz * dz > sanctuary.triggerRadius * sanctuary.triggerRadius) continue;

      this.world.activateSanctuary(sanctuary);
      this.pendingLevelUps += 1;
      this.player.heal(SANCTUARY_HEAL);
      this.audio.sanctuary();
      this.hud.showBanner('Santuário desperto', `${sanctuary.name} · +1 bênção`, 'sanctuary');
      this.cameraRig.addTrauma(0.22);
      if (!this.reducedMotion) {
        const accent = this.world.regions.find((region) => region.id === sanctuary.id)?.accent ?? '#ffe0a0';
        this.particles.spawnBurst(position.x, 0.8, position.z, new THREE.Color(accent), 28, 2.2, 6.2, 0.3, 0.7, this.rng, 2.0, 0.8, 0.5, 1.8);
        this.particles.spawnBurst(sanctuary.x, 1.2, sanctuary.z, SANCTUARY_GOLD, 22, 1.8, 5.2, 0.3, 0.65, this.rng, 2.0, 1.0, 0.6, 1.8);
      }
    }
  }

  private despawnFarEnemies(position: THREE.Vector3): void {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (!enemy.alive) continue;
      const ep = enemy.group.position;
      const dx = ep.x - position.x;
      const dz = ep.z - position.z;
      if (dx * dx + dz * dz <= DESPAWN_DISTANCE * DESPAWN_DISTANCE) continue;
      this.enemies.splice(i, 1);
      enemy.dispose();
      if (this.pendingSpawns.length < 90) this.pendingSpawns.push(enemy.kind);
    }
  }

  // ---------------------------------------------------------------- waves

  private startWave(wave: number, announce: boolean): void {
    this.wave = wave;
    this.waveActive = true;
    this.pendingSpawns = this.buildWaveComposition(wave);
    this.spawnTimer = 0.45;
    this.intermission = 0;
    if (!announce) return;

    if (wave % 5 === 0) {
      this.hud.showBanner('Guardião', `Onda ${formatWave(wave)} · chefe`, 'boss');
      this.audio.bossWarn();
    } else {
      this.hud.showBanner(`Onda ${formatWave(wave)}`, `${this.pendingSpawns.length} ameaças`, 'wave');
      this.audio.waveStart();
    }
  }

  private buildWaveComposition(wave: number): EnemyKind[] {
    const list: EnemyKind[] = [];
    const countMul = this.difficulty.countMul;
    const scale = (count: number, min = 1) => Math.max(min, Math.round(count * countMul));

    if (wave % 5 === 0) {
      const adds = scale(4 + Math.floor(wave / 5) * 2, 2);
      for (let i = 0; i < adds; i += 1) list.push('drifter');
      if (wave >= 10) {
        const spitters = scale(Math.min(2 + Math.floor((wave - 10) / 5), 4), 1);
        for (let i = 0; i < spitters; i += 1) list.push('spitter');
      }
      this.shuffle(list);
      list.unshift('warden');
      return list;
    }

    const drifters = scale(5 + Math.min(wave * 2, 16), 2);
    const stalkers = wave >= 2 ? scale(Math.min(wave, 8), 1) : 0;
    const brutes = wave >= 3 ? scale(Math.min(1 + Math.floor((wave - 3) / 2), 5), 1) : 0;
    const spitters = wave >= 4 ? scale(Math.min(1 + Math.floor((wave - 4) / 3), 4), 1) : 0;
    for (let i = 0; i < drifters; i += 1) list.push('drifter');
    for (let i = 0; i < stalkers; i += 1) list.push('stalker');
    for (let i = 0; i < brutes; i += 1) list.push('brute');
    for (let i = 0; i < spitters; i += 1) list.push('spitter');
    this.shuffle(list);
    return list;
  }

  private shuffle<T>(list: T[]): void {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }

  private spawnInterval(): number {
    const base = Math.max(0.27, 0.62 - this.wave * 0.022);
    return Math.max(0.16, base * this.difficulty.spawnIntervalMul);
  }

  private updateWaves(delta: number): void {
    if (!this.waveActive) {
      this.intermission = Math.max(0, this.intermission - delta);
      if (this.intermission <= 0) this.startWave(this.wave + 1, true);
      return;
    }

    if (this.pendingSpawns.length > 0) {
      this.spawnTimer -= delta;
      let spawned = 0;
      while (this.spawnTimer <= 0 && this.pendingSpawns.length > 0 && spawned < 5) {
        const kind = this.pendingSpawns.shift();
        if (kind) this.spawnEnemyAtEdge(kind);
        this.spawnTimer += this.spawnInterval();
        spawned += 1;
      }
      return;
    }

    if (this.enemies.length === 0) {
      this.waveActive = false;
      this.onWaveCleared();
    }
  }

  private onWaveCleared(): void {
    this.audio.waveCleared();
    this.hud.showBanner('Setor limpo', `Onda ${formatWave(this.wave)} concluída`, 'clear');
    const position = this.player.group.position;
    this.player.heal(12);
    if (!this.reducedMotion) {
      this.particles.spawnBurst(position.x, 0.9, position.z, HEAL_GREEN, 14, 1.2, 3.4, 0.35, 0.8, this.rng, 1.6, 1.2, 1.1, 1.4);
    }
    this.intermission = 1.75;
  }

  private spawnEnemyAtEdge(kind: EnemyKind): void {
    const position = this.player.group.position;
    const limit = this.world.playRadius - 2.5;
    let x = position.x;
    let z = position.z;
    let placed = false;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const angle = this.rng() * Math.PI * 2;
      const radius = SPAWN_RING_MIN + this.rng() * (SPAWN_RING_MAX - SPAWN_RING_MIN);
      let tx = position.x + Math.cos(angle) * radius;
      let tz = position.z + Math.sin(angle) * radius;
      const distanceFromCenter = Math.hypot(tx, tz);
      if (distanceFromCenter > limit) {
        const scale = limit / distanceFromCenter;
        tx *= scale;
        tz *= scale;
      }
      const dx = tx - position.x;
      const dz = tz - position.z;
      if (dx * dx + dz * dz < 64) continue;
      // Keep the top-center of the screen clear (ahead of the camera).
      if (dz < -4 && Math.abs(dx) < 14) continue;
      x = tx;
      z = tz;
      placed = true;
      break;
    }

    if (!placed) {
      const angle = Math.PI / 2 + (this.rng() - 0.5) * 0.9;
      let tx = position.x + Math.cos(angle) * SPAWN_RING_MIN;
      let tz = position.z + Math.sin(angle) * SPAWN_RING_MIN;
      const distanceFromCenter = Math.hypot(tx, tz);
      if (distanceFromCenter > limit) {
        const scale = limit / distanceFromCenter;
        tx *= scale;
        tz *= scale;
      }
      x = tx;
      z = tz;
    }

    this.spawnEnemy(kind, x, z);
  }

  private spawnEnemy(kind: EnemyKind, x: number, z: number): Enemy {
    const hpMultiplier = (1 + (this.wave - 1) * 0.1) * this.difficulty.enemyHp;
    const enemy = new Enemy(kind, x, z, this.rng, hpMultiplier, {
      damage: this.difficulty.enemyDamage,
      speed: this.difficulty.enemySpeed,
      xp: this.difficulty.xpMul,
    });
    this.scene.add(enemy.group);
    this.enemies.push(enemy);
    return enemy;
  }

  private onSpawnAdd(kind: EnemyKind, x: number, z: number): void {
    const radius = ENEMY_STATS[kind].radius;
    const limit = this.world.playRadius - radius - 0.3;
    const distance = Math.hypot(x, z);
    let ax = x;
    let az = z;
    if (distance > limit && distance > 0.0001) {
      const scale = limit / distance;
      ax *= scale;
      az *= scale;
    }
    this.spawnEnemy(kind, ax, az);
  }

  private onEnemyBolt(
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    speed: number,
    damage: number,
    radius: number,
    color: string,
  ): void {
    const length = Math.hypot(dirX, dirZ) || 1;
    this.projectiles.spawnEnemy(
      originX,
      originY,
      originZ,
      dirX / length,
      dirZ / length,
      speed,
      damage * this.difficulty.enemyDamage,
      radius,
      color,
    );
    if (this.elapsed - this.lastEnemyShotSfx > 0.09) {
      this.lastEnemyShotSfx = this.elapsed;
      if (color === '#ff5e9c') this.audio.wardenBlast();
      else this.audio.enemyShoot();
    }
  }

  // ---------------------------------------------------------------- combat

  private updateAutoFire(): void {
    const player = this.player;
    const position = player.group.position;

    let targetEnemy: Enemy | null = null;
    let bestDistance = Infinity;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const ep = enemy.group.position;
      const dx = ep.x - position.x;
      const dz = ep.z - position.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < bestDistance) {
        bestDistance = distanceSq;
        targetEnemy = enemy;
      }
    }

    if (targetEnemy) player.faceToward(targetEnemy.group.position);
    if (this.shotCooldown > 0) return;

    let targetX: number;
    let targetZ: number;
    if (targetEnemy) {
      targetX = targetEnemy.group.position.x;
      targetZ = targetEnemy.group.position.z;
    } else {
      let targetGeode: Geode | null = null;
      let geodeBest = Infinity;
      for (const geode of this.world.geodes) {
        if (!geode.active) continue;
        const gp = geode.group.position;
        const dx = gp.x - position.x;
        const dz = gp.z - position.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq < geodeBest) {
          geodeBest = distanceSq;
          targetGeode = geode;
        }
      }
      if (!targetGeode) return;
      targetX = targetGeode.group.position.x;
      targetZ = targetGeode.group.position.z;
      player.faceToward(targetGeode.group.position);
    }

    const dx = targetX - position.x;
    const dz = targetZ - position.z;
    const length = Math.hypot(dx, dz) || 1;
    const baseAngle = Math.atan2(dx / length, dz / length);
    const muzzle = player.getMuzzlePosition(this.muzzle);
    const count = Math.max(1, this.stats.projectileCount);
    const spread = 0.16;
    const start = (-(count - 1) * spread) / 2;

    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + start + i * spread;
      this.projectiles.spawnPlayer(
        muzzle.x,
        muzzle.y,
        muzzle.z,
        Math.sin(angle),
        Math.cos(angle),
        17.5,
        this.stats.damage,
        this.stats.pierce,
      );
    }

    this.shotCooldown = this.stats.fireInterval;
    this.audio.shoot();
    if (!this.reducedMotion) {
      this.particles.spawnBurst(muzzle.x, muzzle.y, muzzle.z, SHOT_CYAN, 3, 0.8, 2.4, 0.08, 0.2, this.rng, 1.8, 0, 0.25, 2.2);
    }
  }

  private resolveProjectiles(): void {
    const items = this.projectiles.items;
    const colliders = this.world.colliders;
    const position = this.player.group.position;

    for (const projectile of items) {
      if (projectile.dead) continue;
      const pos = projectile.mesh.position;

      if (Math.hypot(pos.x, pos.z) > this.world.radius + 1.6) {
        projectile.dead = true;
        continue;
      }

      if (projectile.isPlayer) {
        const speed = Math.hypot(projectile.vx, projectile.vz) || 1;
        const dirX = projectile.vx / speed;
        const dirZ = projectile.vz / speed;

        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          const ep = enemy.group.position;
          const reach = enemy.radius + projectile.radius;
          const dx = ep.x - pos.x;
          const dz = ep.z - pos.z;
          if (dx * dx + dz * dz > reach * reach) continue;
          if (projectile.hitIds.includes(enemy.id)) continue;

          enemy.takeDamage(projectile.damage, dirX, dirZ);
          projectile.hitIds.push(enemy.id);
          this.audio.hitEnemy();
          if (!this.reducedMotion) {
            this.particles.spawnBurst(ep.x, 0.95, ep.z, HIT_CYAN, 5, 1.2, 3.6, 0.15, 0.4, this.rng, 1.9, 2.0, 0.6, 1.8);
          }
          if (projectile.pierce > 0) {
            projectile.pierce -= 1;
          } else {
            projectile.dead = true;
            break;
          }
        }
        if (projectile.dead) continue;

        for (const geode of this.world.geodes) {
          if (!geode.active) continue;
          const gp = geode.group.position;
          const reach = geode.radius + projectile.radius;
          const dx = gp.x - pos.x;
          const dz = gp.z - pos.z;
          if (dx * dx + dz * dz > reach * reach) continue;
          const broken = geode.takeDamage(projectile.damage);
          projectile.dead = true;
          this.audio.geodeHit();
          if (!this.reducedMotion) {
            this.particles.spawnBurst(gp.x, 0.9, gp.z, AMBER_GLOW, 6, 1.5, 4, 0.2, 0.5, this.rng, 2.2, 3.0, 0.7, 1.5);
          }
          if (broken) this.onGeodeBroken(geode);
          break;
        }
        if (projectile.dead) continue;

        for (const collider of colliders) {
          if (!collider.active || collider.geode) continue;
          const reach = collider.r * 0.92 + projectile.radius;
          const dx = pos.x - collider.x;
          const dz = pos.z - collider.z;
          if (dx * dx + dz * dz <= reach * reach) {
            projectile.dead = true;
            if (!this.reducedMotion) {
              this.particles.spawnBurst(pos.x, pos.y, pos.z, HIT_CYAN, 3, 0.8, 2.6, 0.1, 0.3, this.rng, 1.6, 1.5, 0.4, 2);
            }
            break;
          }
        }
      } else {
        const dx = pos.x - position.x;
        const dz = pos.z - position.z;
        const reach = PLAYER_RADIUS + projectile.radius;
        if (dx * dx + dz * dz <= reach * reach) {
          if (this.hurtPlayer(projectile.damage, pos.x, pos.z)) {
            projectile.dead = true;
            if (this.state !== 'playing') break;
            continue;
          }
        }

        for (const collider of colliders) {
          if (!collider.active || collider.geode) continue;
          const hitReach = collider.r * 0.92 + projectile.radius;
          const cx = pos.x - collider.x;
          const cz = pos.z - collider.z;
          if (cx * cx + cz * cz <= hitReach * hitReach) {
            projectile.dead = true;
            break;
          }
        }
      }
    }

    this.projectiles.cleanup();
  }

  private hurtPlayer(amount: number, fromX: number, fromZ: number): boolean {
    const player = this.player;
    if (!player.alive) return false;
    if (!player.applyDamage(amount, fromX, fromZ)) return false;

    this.audio.hurt();
    this.cameraRig.addTrauma(0.55);
    this.hud.flashDamage('hurt');
    if (!this.reducedMotion) {
      const position = player.group.position;
      this.particles.spawnBurst(position.x, 0.95, position.z, CRIMSON, 10, 1.5, 4.5, 0.25, 0.55, this.rng, 1.7, 2.4, 0.7, 1.4);
    }
    if (player.hp <= 0) this.onPlayerDeath();
    return true;
  }

  private onPlayerDeath(): void {
    this.state = 'gameover';
    this.audio.gameOver();
    this.hud.hideUpgradeChoices();
    this.hud.hideMenu();
    this.hud.flashDamage('death');
    this.cameraRig.addTrauma(0.9);
    const position = this.player.group.position;
    if (!this.reducedMotion) {
      this.particles.spawnBurst(position.x, 0.9, position.z, CRIMSON, 34, 2, 7.5, 0.4, 1.0, this.rng, 2.2, 2.8, 0.8, 1.3);
      this.particles.spawnBurst(position.x, 0.9, position.z, DASH_CYAN, 22, 1.6, 6, 0.35, 0.9, this.rng, 2.0, 2.2, 0.8, 1.3);
    }
    this.hud.showGameOver(
      {
        wave: this.wave,
        kills: this.kills,
        level: this.level,
        elapsed: this.elapsed,
        difficultyName: this.difficulty.name,
        regionName: this.placeLabel(),
        sanctuaries: `${this.activeSanctuaryCount()}/${this.world.sanctuaries.length}`,
      },
      () => this.restart(),
      () => this.enterMenu(),
    );
    this.hud.setPortalHint(null);
    this.syncHud();
    this.drawMinimap();
  }

  private placeLabel(): string {
    return `${this.currentDimension.name} · ${this.currentRegion.name}`;
  }

  private onGeodeBroken(geode: Geode): void {
    this.world.markGeodeBroken(geode);
    const gp = geode.group.position;
    this.cameraRig.addTrauma(0.22);
    this.audio.geodeBreak();
    if (!this.reducedMotion) {
      this.particles.spawnBurst(gp.x, 1.0, gp.z, AMBER_GLOW, 26, 2, 6.5, 0.35, 0.85, this.rng, 2.3, 2.6, 0.9, 1.4);
    }
    for (let i = 0; i < 5; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      this.spawnPickup('xp', 2, gp.x + Math.cos(angle) * 0.4, gp.z + Math.sin(angle) * 0.4);
    }
    this.spawnPickup('heal', 14, gp.x, gp.z);
  }

  private reapEnemies(): void {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (enemy.alive) continue;
      this.enemies.splice(i, 1);
      const ep = enemy.group.position;
      this.kills += 1;
      this.audio.enemyDeath(enemy.isBoss);
      this.cameraRig.addTrauma(enemy.isBoss ? 0.8 : 0.09);
      if (!this.reducedMotion) {
        this.particles.spawnBurst(
          ep.x,
          0.9,
          ep.z,
          ENEMY_DEATH_COLORS[enemy.kind],
          enemy.isBoss ? 46 : 12 + Math.round(enemy.radius * 10),
          1.6,
          enemy.isBoss ? 8 : 5,
          0.3,
          0.75,
          this.rng,
          2.1,
          2.6,
          0.7,
          1.4,
        );
      }
      this.dropXp(ep.x, ep.z, enemy.xpValue);
      if (enemy.isBoss) {
        for (const projectile of this.projectiles.items) {
          if (!projectile.isPlayer) projectile.dead = true;
        }
        this.spawnPickup('heal', 24, ep.x + 0.5, ep.z);
        this.spawnPickup('heal', 24, ep.x - 0.5, ep.z);
      } else if (this.rng() < 0.12) {
        this.spawnPickup('heal', 14, ep.x, ep.z);
      }
      enemy.dispose();
    }
  }

  private dropXp(x: number, z: number, total: number): void {
    const count = total >= 10 ? 5 : total >= 4 ? 2 : 1;
    const base = Math.floor(total / count);
    let remainder = total - base * count;
    for (let i = 0; i < count; i += 1) {
      const value = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder -= 1;
      const angle = this.rng() * Math.PI * 2;
      this.spawnPickup('xp', value, x + Math.cos(angle) * 0.28, z + Math.sin(angle) * 0.28);
    }
  }

  private spawnPickup(kind: PickupKind, value: number, x: number, z: number): void {
    const pickup = new Pickup(kind, value, x, z, this.rng);
    this.scene.add(pickup.group);
    this.pickups.push(pickup);
  }

  // ---------------------------------------------------------------- pickups & progression

  private updatePickups(delta: number, animTime: number): void {
    const position = this.player.group.position;
    let collectedXp = false;

    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const pickup = this.pickups[i];
      const collected = pickup.update(delta, animTime, position, this.stats.pickupRadius);
      if (!collected) continue;

      if (pickup.kind === 'xp') {
        this.xp += pickup.value;
        this.pickupStreak = Math.min(this.pickupStreak + 1, 12);
        this.pickupStreakTimer = 0.8;
        this.audio.pickup(this.pickupStreak);
        collectedXp = true;
      } else {
        this.player.heal(pickup.value);
        this.audio.heal();
        if (!this.reducedMotion) {
          this.particles.spawnBurst(position.x, 0.95, position.z, HEAL_GREEN, 10, 1.2, 3.4, 0.3, 0.65, this.rng, 1.7, 1.4, 0.9, 1.4);
        }
      }
      pickup.dispose();
      this.pickups.splice(i, 1);
    }

    if (collectedXp) this.hud.pulsePickup();

    while (this.xp >= this.xpToNext()) {
      this.xp -= this.xpToNext();
      this.level += 1;
      this.pendingLevelUps += 1;
    }
  }

  private xpToNext(): number {
    return 4 + (this.level - 1) * 4;
  }

  private beginLevelUp(): void {
    if (this.state !== 'playing' || this.pendingLevelUps <= 0) return;
    this.state = 'levelup';
    this.pendingLevelUps -= 1;
    this.currentChoices = rollUpgrades(this.rng, this.stats, 3);
    this.hud.pulseLevelUp();
    this.hud.showUpgradeChoices(this.level, this.currentChoices, (index) => this.chooseUpgrade(index));
    this.audio.levelUp();
    this.syncHud();
  }

  private chooseUpgrade(index: number): void {
    if (this.state !== 'levelup') return;
    const upgrade = this.currentChoices[index];
    if (!upgrade) return;

    upgrade.apply(this.stats, (amount) => {
      this.player.maxHp = this.stats.maxHp;
      this.player.heal(amount);
    });
    this.player.maxHp = this.stats.maxHp;
    this.player.hp = Math.min(this.player.hp, this.player.maxHp);

    this.currentChoices = [];
    this.hud.hideUpgradeChoices();
    if (upgrade.kind === 'weapon') this.audio.weaponUnlock();
    else this.audio.pickup(5);
    blurActiveElement();

    this.state = 'playing';
    this.input.consumeDashPress();
    if (this.pendingLevelUps > 0) this.beginLevelUp();
    this.syncHud();
  }

  // ---------------------------------------------------------------- flow

  private pauseGame(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.hud.showPause(
      () => this.resumeGame(),
      () => this.enterMenu(),
    );
    this.syncHud();
  }

  private resumeGame(): void {
    if (this.state !== 'paused') return;
    this.hud.hidePause();
    blurActiveElement();
    this.state = 'playing';
    this.input.consumeDashPress();
  }

  private restart(): void {
    blurActiveElement();
    this.resetRun(true);
    this.syncHud();
  }

  private enterMenu(): void {
    blurActiveElement();
    const menuDimension = requireDimension(DEFAULT_DIMENSION_ID);
    if (this.currentDimension.id !== menuDimension.id || this.world.dimension.id !== menuDimension.id) {
      this.currentDimension = menuDimension;
      this.world.applyDimension(menuDimension);
      this.applyDimensionLook(menuDimension);
    }
    this.resetRun(false);
    this.waveActive = false;
    this.pendingSpawns = [];
    this.intermission = 0;
    this.elapsed = 0;
    this.hud.hideBanner();
    this.hud.setPortalHint(null);
    this.state = 'menu';
    this.input.consumeDashPress();
    this.hud.showMenu(
      this.selectedDifficulty,
      this.selectedAvatar,
      (id) => {
        this.selectedDifficulty = id;
      },
      (id) => {
        this.selectedAvatar = id;
        this.player.setAvatar(id);
        this.syncHud();
      },
      () => this.startRun(this.selectedDifficulty),
    );
    this.minimapTimer = 0;
    this.drawMinimap();
    this.syncHud();
  }

  private startRun(id: DifficultyId): void {
    if (this.state !== 'menu') return;
    const difficulty = requireDifficulty(id);
    this.difficulty = difficulty;
    this.selectedDifficulty = difficulty.id;
    this.hud.hideMenu();
    blurActiveElement();
    this.resetRun(true);
    this.syncHud();
    this.drawMinimap();
  }

  private resetRun(announce: boolean): void {
    this.clearEnemies();
    this.clearPickups();
    this.projectiles.clear();
    this.particles.clear();
    this.weapons.reset();
    this.world.reset(this.seedValue, SPAWN_X, SPAWN_Z);

    this.rng = createSeededRandom(this.seedValue);
    this.stats = createBaseStats();
    requireAvatar(this.selectedAvatar).apply(this.stats);
    this.player.setAvatar(this.selectedAvatar);
    this.player.maxHp = this.stats.maxHp;
    this.player.reset(SPAWN_X, SPAWN_Z, Math.PI);
    this.cameraRig.reset();
    this.cameraRig.snapTo(this.player.group.position);
    this.updateKeyLight(this.player.group.position);

    this.state = 'playing';
    this.xp = 0;
    this.level = 1;
    this.pendingLevelUps = 0;
    this.currentChoices = [];
    this.kills = 0;
    this.elapsed = 0;
    this.animElapsed = 0;
    this.shotCooldown = 0.3;
    this.pickupStreak = 0;
    this.pickupStreakTimer = 0;
    this.lastEnemyShotSfx = -1;
    this.hintHidden = false;

    this.wave = 1;
    this.waveActive = false;
    this.pendingSpawns = [];
    this.spawnTimer = 0;
    this.intermission = 0;

    this.currentRegion = this.world.getRegionAt(SPAWN_X, SPAWN_Z);
    this.regionCandidate = this.currentRegion;
    this.regionTimer = 0;
    this.minimapTimer = 0;
    this.portalCooldown = 0;

    this.hud.hideMenu();
    this.hud.setPortalHint(null);
    this.hud.hideUpgradeChoices();
    this.hud.hideGameOver();
    this.hud.hidePause();
    this.hud.hideBanner();
    this.hud.showHint();
    this.input.consumeDashPress();

    this.startWave(1, announce);
    this.syncHud();
  }

  private clearEnemies(): void {
    for (const enemy of this.enemies) enemy.dispose();
    this.enemies.length = 0;
  }

  private clearPickups(): void {
    for (const pickup of this.pickups) pickup.dispose();
    this.pickups.length = 0;
  }

  private activeSanctuaryCount(): number {
    return this.world.sanctuaries.reduce((count, sanctuary) => count + (sanctuary.active ? 1 : 0), 0);
  }

  private weaponChips(): HudWeapon[] {
    const chips: HudWeapon[] = [];
    for (const id of WEAPON_ORDER) {
      const level = this.stats.weapons[id];
      if (level > 0) chips.push({ id, level });
    }
    return chips;
  }

  private syncHud(): void {
    const dashMax = Math.max(0.1, this.stats.dashCooldown);
    const dashFraction = this.player.getDashCooldownFraction(dashMax);
    this.hud.update({
      hp: this.player.hp,
      maxHp: this.stats.maxHp,
      xp: this.xp,
      xpToNext: this.xpToNext(),
      level: this.level,
      wave: this.wave,
      kills: this.kills,
      elapsed: this.elapsed,
      threatsRemaining: this.enemies.length + this.pendingSpawns.length,
      dashFraction,
      dashReady: dashFraction >= 0.999 && this.player.alive,
      regionName: this.currentRegion.name,
      sanctuaryActive: this.activeSanctuaryCount(),
      sanctuaryTotal: this.world.sanctuaries.length,
      dimensionName: this.currentDimension.name,
      dimensionAccent: this.currentDimension.accent,
      weapons: this.weaponChips(),
    });
  }

  private advanceMinimap(delta: number): void {
    this.minimapTimer -= delta;
    if (this.minimapTimer > 0) return;
    this.minimapTimer = MINIMAP_INTERVAL;
    this.drawMinimap();
  }

  private drawMinimap(): void {
    const position = this.player.group.position;
    this.minimap.draw({
      playerX: position.x,
      playerZ: position.z,
      facing: this.player.facingYaw,
      enemies: this.enemies
        .filter((enemy) => enemy.alive)
        .map((enemy) => ({ x: enemy.group.position.x, z: enemy.group.position.z, kind: enemy.kind })),
      geodes: this.world.geodes.map((geode) => ({
        x: geode.group.position.x,
        z: geode.group.position.z,
        active: geode.active,
      })),
      portals: this.world.portals.map((portal) => ({ x: portal.x, z: portal.z, color: portal.accent })),
      regions: this.world.regions,
      sanctuaries: this.world.sanctuaries,
      worldRadius: this.world.wallRadius,
      playRadius: this.world.playRadius,
    });
  }

  // ---------------------------------------------------------------- input & hooks

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;

    if (this.state === 'menu') {
      const index = digitIndex(event.code);
      if (index >= 0 && index < DIFFICULTIES.length) {
        event.preventDefault();
        const id = DIFFICULTIES[index].id;
        this.selectedDifficulty = id;
        this.hud.selectDifficulty(id);
        return;
      }
      if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        event.preventDefault();
        this.startRun(this.selectedDifficulty);
      }
      return;
    }

    if (this.state === 'levelup') {
      const index = digitIndex(event.code);
      if (index >= 0 && index < this.currentChoices.length) {
        event.preventDefault();
        this.chooseUpgrade(index);
      }
      return;
    }

    if (this.state === 'gameover') {
      if (event.code === 'KeyR' || event.code === 'Enter' || event.code === 'NumpadEnter') {
        event.preventDefault();
        this.restart();
      }
      return;
    }

    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (this.state === 'playing') {
        event.preventDefault();
        this.pauseGame();
      } else if (this.state === 'paused') {
        event.preventDefault();
        this.resumeGame();
      }
    }
  };

  private readonly onPauseClick = (): void => {
    if (this.state === 'playing') this.pauseGame();
    else if (this.state === 'paused') this.resumeGame();
  };

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.seedValue = value;
        this.rng = createSeededRandom(value);
      },
      setState: (name: string) => {
        this.applyTestState(name);
        this.syncHud();
        this.drawMinimap();
        this.render();
        return { state: name };
      },
      setDifficulty: (id: string) => {
        const difficulty = requireDifficulty(id);
        this.difficulty = difficulty;
        this.selectedDifficulty = difficulty.id;
        if (this.state === 'menu') {
          this.hud.selectDifficulty(difficulty.id);
        } else {
          this.resetRun(false);
        }
        this.syncHud();
        this.drawMinimap();
        this.render();
        return { difficulty: difficulty.id };
      },
      setAvatar: (id: string) => {
        const avatar = requireAvatar(id);
        this.selectedAvatar = avatar.id;
        this.player.setAvatar(avatar.id);
        if (this.state === 'menu') {
          this.hud.selectAvatar(avatar.id);
        } else {
          this.resetRun(false);
        }
        this.syncHud();
        this.drawMinimap();
        this.render();
        return { avatar: avatar.id };
      },
      setDimension: (id: string) => {
        const target = requireDimension(id);
        if (target.id !== this.currentDimension.id) this.travelToDimension(target);
        this.syncHud();
        this.drawMinimap();
        this.render();
        return { dimension: target.id };
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.pausedForScreenshot = paused;
      },
      setReducedMotion: (enabled: boolean) => {
        this.reducedMotion = enabled;
        this.cameraRig.setReducedMotion(enabled);
        if (enabled) {
          this.player.stabilizeVisuals();
          this.world.stabilizeVisuals();
          this.weapons.stabilizeVisuals();
          this.particles.clear();
        }
        this.render();
      },
      hideDebugUi: (hidden: boolean) => {
        this.debugTools.setHidden(hidden);
      },
    };
  }

  private applyTestState(name: string): void {
    if (name === 'menu') {
      this.enterMenu();
      return;
    }

    if (name === 'active-play' || name === 'playing') {
      this.resetRun(false);
      this.state = 'playing';
      this.warmUp(1.6);
      const px = this.player.group.position.x;
      const pz = this.player.group.position.z;
      this.spawnEnemy('drifter', px + 5.2, pz - 4.6);
      this.spawnEnemy('stalker', px - 6.2, pz - 3.4);
      this.spawnEnemy('brute', px + 2.2, pz + 6.4);
      this.spawnEnemy('spitter', px - 4.8, pz + 3.2);
      this.shotCooldown = Math.max(this.shotCooldown, 0.6);
      this.warmUp(0.45);
      this.elapsed = 0;
      this.pendingLevelUps = 0;
      this.currentChoices = [];
      this.hud.hideUpgradeChoices();
      this.state = 'playing';
      this.syncHud();
      return;
    }

    if (name === 'levelup') {
      this.resetRun(false);
      this.state = 'playing';
      this.warmUp(1.5);
      this.pendingLevelUps = 0;
      this.currentChoices = [];
      this.hud.hideUpgradeChoices();
      this.state = 'playing';
      this.level = 3;
      this.xp = 6;
      this.pendingLevelUps = 1;
      this.beginLevelUp();
      return;
    }

    if (name === 'gameover' || name === 'complete') {
      this.resetRun(false);
      this.state = 'playing';
      this.warmUp(1.2);
      this.pendingLevelUps = 0;
      this.currentChoices = [];
      this.hud.hideUpgradeChoices();
      this.state = 'playing';
      this.kills = 27;
      this.level = 4;
      this.xp = 5;
      this.wave = 3;
      this.elapsed = 104.2;
      this.player.hp = 0;
      this.player.alive = false;
      this.player.velocity.set(0, 0, 0);
      this.state = 'gameover';
      this.hud.showGameOver(
        {
          wave: this.wave,
          kills: this.kills,
          level: this.level,
          elapsed: this.elapsed,
          difficultyName: this.difficulty.name,
          regionName: this.placeLabel(),
          sanctuaries: `${this.activeSanctuaryCount()}/${this.world.sanctuaries.length}`,
        },
        () => this.restart(),
        () => this.enterMenu(),
      );
      this.syncHud();
      return;
    }

    if (name === 'boss') {
      this.resetRun(false);
      this.state = 'playing';
      this.warmUp(1.0);
      this.startWave(5, false);
      this.warmUp(4.0);
      this.elapsed = 0;
      this.pendingLevelUps = 0;
      this.currentChoices = [];
      this.hud.hideUpgradeChoices();
      this.state = 'playing';
      this.syncHud();
      return;
    }

    if (name === 'paused') {
      this.resetRun(false);
      this.state = 'playing';
      this.warmUp(1.2);
      this.elapsed = 0;
      this.pendingLevelUps = 0;
      this.hud.hideUpgradeChoices();
      this.state = 'paused';
      this.hud.showPause(
        () => this.resumeGame(),
        () => this.enterMenu(),
      );
      this.syncHud();
      return;
    }

    throw new Error(`Unknown test state: ${name}`);
  }

  private warmUp(seconds: number): void {
    const step = 1 / 30;
    const steps = Math.round(seconds / step);
    for (let i = 0; i < steps && this.state === 'playing'; i += 1) {
      this.step(step);
    }
  }

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    const position = this.player.group.position;
    window.__THREE_GAME_DIAGNOSTICS__ = {
      frame: this.frame,
      elapsed: this.elapsed,
      score: this.kills,
      targetScore: this.kills,
      complete: this.state === 'gameover',
      player: {
        position: {
          x: position.x,
          y: position.y,
          z: position.z,
        },
        speed: this.player.velocity.length(),
      },
      renderer: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: this.renderer.getPixelRatio(),
      },
      state: this.state,
      wave: this.wave,
      level: this.level,
      hp: this.player.hp,
      maxHp: this.stats.maxHp,
      kills: this.kills,
      enemies: this.enemies.length,
      geodes: this.world.geodes.reduce((count, geode) => count + (geode.active ? 1 : 0), 0),
      difficulty: this.difficulty.id,
      dimension: this.currentDimension.id,
      avatar: this.selectedAvatar,
      region: this.currentRegion.id,
      sanctuaries: {
        active: this.activeSanctuaryCount(),
        total: this.world.sanctuaries.length,
      },
      weapons: { ...this.stats.weapons } as Record<WeaponId, number>,
    };
  }

  private getElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing element: ${selector}`);
    return element;
  }
}
