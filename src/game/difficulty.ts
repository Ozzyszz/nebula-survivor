export type DifficultyId = 'passeio' | 'deriva' | 'caos' | 'pesadelo';

export type DifficultyDef = {
  id: DifficultyId;
  name: string;
  tagline: string;
  description: string;
  accent: string;
  enemyHp: number;
  enemyDamage: number;
  enemySpeed: number;
  spawnIntervalMul: number;
  countMul: number;
  xpMul: number;
};

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'passeio',
    name: 'Passeio',
    tagline: 'Turismo entre estrelas',
    description: 'Inimigos mais lentos e frágeis. Feito para explorar as seis regiões sem pressa.',
    accent: '#7fe9b0',
    enemyHp: 0.8,
    enemyDamage: 0.75,
    enemySpeed: 0.92,
    spawnIntervalMul: 1.15,
    countMul: 0.82,
    xpMul: 1.2,
  },
  {
    id: 'deriva',
    name: 'Deriva',
    tagline: 'O equilíbrio do silêncio',
    description: 'A experiência pensada: pressão crescente e cada erro cobra caro.',
    accent: '#7fe9ff',
    enemyHp: 1,
    enemyDamage: 1,
    enemySpeed: 1,
    spawnIntervalMul: 1,
    countMul: 1,
    xpMul: 1,
  },
  {
    id: 'caos',
    name: 'Caos',
    tagline: 'O céu está caindo',
    description: 'Hordas maiores, mais rápidas e mais violentas. Santuários viram prioridade.',
    accent: '#ffb86b',
    enemyHp: 1.35,
    enemyDamage: 1.3,
    enemySpeed: 1.08,
    spawnIntervalMul: 0.82,
    countMul: 1.25,
    xpMul: 1.1,
  },
  {
    id: 'pesadelo',
    name: 'Pesadelo',
    tagline: 'Ninguém sai daqui inteiro',
    description: 'Tudo escala ao extremo. Só sobrevive quem domina o mundo e as armas.',
    accent: '#ff6f9f',
    enemyHp: 1.8,
    enemyDamage: 1.6,
    enemySpeed: 1.16,
    spawnIntervalMul: 0.66,
    countMul: 1.5,
    xpMul: 1.25,
  },
];

export const DEFAULT_DIFFICULTY: DifficultyId = 'deriva';

export function getDifficulty(id: string): DifficultyDef | undefined {
  return DIFFICULTIES.find((difficulty) => difficulty.id === id);
}

export function requireDifficulty(id: string): DifficultyDef {
  const difficulty = getDifficulty(id);
  if (!difficulty) throw new Error(`Unknown difficulty: ${id}`);
  return difficulty;
}
