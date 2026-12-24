export type WeaponId = 'blaster' | 'orbitals' | 'nova' | 'chain' | 'missiles';

export const MAX_WEAPON_LEVEL = 4;

export type WeaponDef = {
  id: WeaponId;
  name: string;
  short: string;
  glyph: string;
  accent: string;
  blurb: string;
  levels: string[];
};

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  blaster: {
    id: 'blaster',
    name: 'Blaster Estelar',
    short: 'Blaster',
    glyph: '✦',
    accent: '#9ff4ff',
    blurb: 'Disparo automático no alvo mais próximo.',
    levels: ['Disparo automático no alvo mais próximo.'],
  },
  orbitals: {
    id: 'orbitals',
    name: 'Órbitos de Íon',
    short: 'Órbitos',
    glyph: '◉',
    accent: '#5ff2ff',
    blurb: 'Esferas de plasma que giram ao seu redor.',
    levels: [
      '2 órbitos de íon orbitam você e ferem quem tocam.',
      '3 órbitos, mais dano e órbita mais ampla.',
      '4 órbitos, mais dano e rotação mais rápida.',
      '5 órbitos de íon com dano máximo.',
    ],
  },
  nova: {
    id: 'nova',
    name: 'Nova Pulsar',
    short: 'Nova',
    glyph: '✺',
    accent: '#ffb86b',
    blurb: 'Pulsos de energia em área ao seu redor.',
    levels: [
      'Pulso de nova a cada ~3,9s ao seu redor.',
      'Pulso 14% maior, mais frequente e mais forte.',
      'Pulso ainda maior; atinge mais longe e quebra geodos.',
      'Nova máxima: raio de 5,2 e recarga curta.',
    ],
  },
  chain: {
    id: 'chain',
    name: 'Corrente Estelar',
    short: 'Corrente',
    glyph: '↯',
    accent: '#b68cff',
    blurb: 'Relâmpagos que saltam entre inimigos.',
    levels: [
      'Raio em cadeia salta entre até 3 inimigos.',
      'Salta entre até 4 inimigos com mais dano.',
      'Salta entre até 5 inimigos; recarga menor.',
      'Cadeia de 6 alvos com dano máximo.',
    ],
  },
  missiles: {
    id: 'missiles',
    name: 'Enxame de Mísseis',
    short: 'Mísseis',
    glyph: '➤',
    accent: '#ff6f9f',
    blurb: 'Mísseis teleguiados com explosão em área.',
    levels: [
      '2 mísseis teleguiados a cada ~3s que explodem em área.',
      '3 mísseis por salva, explosões maiores.',
      '4 mísseis por salva, mais dano e alcance.',
      '5 mísseis por salva com explosão máxima.',
    ],
  },
};

export const WEAPON_ORDER: WeaponId[] = ['blaster', 'orbitals', 'nova', 'chain', 'missiles'];
export const UNLOCKABLE_WEAPONS: WeaponId[] = ['orbitals', 'nova', 'chain', 'missiles'];

export function orbitalCount(level: number): number {
  return level + 1;
}

export function orbitalRadius(level: number): number {
  return 2.0 + level * 0.16;
}

export function orbitalSpeed(level: number): number {
  return 1.8 + level * 0.16;
}

export function orbitalDamage(level: number): number {
  return 0.55 + level * 0.13;
}

export function novaInterval(level: number): number {
  return Math.max(2.1, 4.4 - level * 0.55);
}

export function novaRadius(level: number): number {
  return 3.0 + level * 0.55;
}

export function novaDamage(level: number): number {
  return 0.75 + level * 0.15;
}

export function chainCooldown(level: number): number {
  return Math.max(0.55, 1.55 - level * 0.2);
}

export function chainTargets(level: number): number {
  return 2 + level;
}

export function chainRange(level: number): number {
  return 8.5 + level * 0.5;
}

export function chainJumpRange(level: number): number {
  return 5.0 + level * 0.3;
}

export function chainDamage(level: number): number {
  return 0.55 + level * 0.11;
}

export function missileInterval(level: number): number {
  return Math.max(1.35, 3.5 - level * 0.4);
}

export function missileCount(level: number): number {
  return level + 1;
}

export function missileDamage(level: number): number {
  return 0.8 + level * 0.15;
}

export function missileSplash(level: number): number {
  return 1.7 + level * 0.12;
}

export function missileSpeed(level: number): number {
  return 10.5 + level * 0.4;
}
