import { MAX_WEAPON_LEVEL, UNLOCKABLE_WEAPONS, WEAPON_DEFS, type WeaponId } from './weapons';

export type PlayerStats = {
  maxHp: number;
  damage: number;
  fireInterval: number;
  projectileCount: number;
  pickupRadius: number;
  pierce: number;
  dashCooldown: number;
  moveSpeedMul: number;
  weapons: Record<WeaponId, number>;
};

export type UpgradeKind = 'stat' | 'weapon';

export type Upgrade = {
  id: string;
  kind: UpgradeKind;
  name: string;
  description: string;
  glyph: string;
  tag?: string;
  accent?: string;
  weaponId?: WeaponId;
  apply: (stats: PlayerStats, heal: (amount: number) => void) => void;
};

export function createBaseStats(): PlayerStats {
  return {
    maxHp: 100,
    damage: 13,
    fireInterval: 0.42,
    projectileCount: 1,
    pickupRadius: 2.7,
    pierce: 0,
    dashCooldown: 1.15,
    moveSpeedMul: 1,
    weapons: {
      blaster: 1,
      orbitals: 0,
      nova: 0,
      chain: 0,
      missiles: 0,
    },
  };
}

function statUpgrade(upgrade: Omit<Upgrade, 'kind'>): Upgrade {
  return { ...upgrade, kind: 'stat' };
}

export const UPGRADE_POOL: Upgrade[] = [
  statUpgrade({
    id: 'starblade',
    name: 'Lâmina Estelar',
    glyph: '✦',
    description: '+28% de dano em todas as armas.',
    apply: (stats) => {
      stats.damage *= 1.28;
    },
  }),
  statUpgrade({
    id: 'cadence',
    name: 'Cadência Cósmica',
    glyph: '»',
    description: '+22% de velocidade do blaster.',
    apply: (stats) => {
      stats.fireInterval = Math.max(0.13, stats.fireInterval * 0.78);
    },
  }),
  statUpgrade({
    id: 'comet',
    name: 'Pernas de Cometa',
    glyph: '↑',
    description: '+12% de velocidade de movimento.',
    apply: (stats) => {
      stats.moveSpeedMul *= 1.12;
    },
  }),
  statUpgrade({
    id: 'vitality',
    name: 'Núcleo Vital',
    glyph: '+',
    description: '+25 de vida máxima e cura 25.',
    apply: (stats, heal) => {
      stats.maxHp += 25;
      heal(25);
    },
  }),
  statUpgrade({
    id: 'fission',
    name: 'Fissão Estelar',
    glyph: '≡',
    description: '+1 projétil por rajada (máximo 5).',
    apply: (stats) => {
      stats.projectileCount = Math.min(5, stats.projectileCount + 1);
    },
  }),
  statUpgrade({
    id: 'magnet',
    name: 'Ímã Gravitacional',
    glyph: '◎',
    description: '+45% no raio de coleta de essência.',
    apply: (stats) => {
      stats.pickupRadius *= 1.45;
    },
  }),
  statUpgrade({
    id: 'phase',
    name: 'Escudo de Fóton',
    glyph: '◈',
    description: '-22% na recarga do dash.',
    apply: (stats) => {
      stats.dashCooldown = Math.max(0.42, stats.dashCooldown * 0.78);
    },
  }),
  statUpgrade({
    id: 'pierce',
    name: 'Perfuração',
    glyph: '→',
    description: 'Seus disparos atravessam +1 inimigo.',
    apply: (stats) => {
      stats.pierce += 1;
    },
  }),
];

export function weaponUpgrade(id: WeaponId, currentLevel: number): Upgrade {
  const def = WEAPON_DEFS[id];
  const nextLevel = Math.min(MAX_WEAPON_LEVEL, currentLevel + 1);
  return {
    id: `weapon:${id}:${nextLevel}`,
    kind: 'weapon',
    weaponId: id,
    name: def.name,
    glyph: def.glyph,
    accent: def.accent,
    tag: currentLevel <= 0 ? 'Nova arma' : `Nível ${nextLevel}`,
    description: def.levels[nextLevel - 1],
    apply: (stats) => {
      stats.weapons[id] = nextLevel;
    },
  };
}

export function rollUpgrades(rng: () => number, stats: PlayerStats, count = 3): Upgrade[] {
  const pool: Upgrade[] = [...UPGRADE_POOL];
  for (const id of UNLOCKABLE_WEAPONS) {
    const level = stats.weapons[id];
    if (level < MAX_WEAPON_LEVEL) pool.push(weaponUpgrade(id, level));
  }

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picks = pool.slice(0, Math.min(count, pool.length));
  if (picks.length > 0 && !picks.some((upgrade) => upgrade.kind === 'weapon')) {
    const weaponPick = pool.slice(picks.length).find((upgrade) => upgrade.kind === 'weapon');
    if (weaponPick) picks[picks.length - 1] = weaponPick;
  }
  return picks;
}
