export type DimensionId = 'terra' | 'marte' | 'jupiter' | 'saturno' | 'netuno' | 'lua';

export type DimensionTheme = {
  skyTop: string;
  skyMid: string;
  skyLow: string;
  nebulas: [string, string, string, string];
  fog: string;
  fogDensity: number;
  backgroundIntensity: number;
  hemiSky: string;
  hemiGround: string;
  keyLight: string;
  rimLight: string;
  floorTint: string;
  rockTint: string;
  wall: string;
  wallRing: string;
};

export type DimensionDef = {
  id: DimensionId;
  name: string;
  subtitle: string;
  accent: string;
  theme: DimensionTheme;
  regionNames: [string, string, string, string, string, string, string, string];
  regionAccents: [string, string, string, string, string, string, string, string];
  portalTargets: [DimensionId, DimensionId, DimensionId];
};

export type PortalSlot = {
  x: number;
  z: number;
};

export const PORTAL_SLOTS: [PortalSlot, PortalSlot, PortalSlot] = [
  { x: -78, z: 30 },
  { x: 86, z: 22 },
  { x: 6, z: 88 },
];

export const DEFAULT_DIMENSION_ID: DimensionId = 'terra';

export const DIMENSION_LIST: DimensionDef[] = [
  {
    id: 'terra',
    name: 'Terra',
    subtitle: 'O berço verde entre as estrelas',
    accent: '#7dffd4',
    theme: {
      skyTop: '#020c14',
      skyMid: '#072330',
      skyLow: '#0c3a34',
      nebulas: ['#3fe8c0', '#2f9bff', '#7dff8f', '#e8ffb0'],
      fog: '#061a1c',
      fogDensity: 0.0105,
      backgroundIntensity: 0.92,
      hemiSky: '#c9fff0',
      hemiGround: '#173228',
      keyLight: '#fff6dc',
      rimLight: '#46ffd0',
      floorTint: '#8fd6b8',
      rockTint: '#bfe6d6',
      wall: '#3fe8c0',
      wallRing: '#b0ffe8',
    },
    regionNames: [
      'Praça do Amanhecer',
      'Jardins de Orvalho',
      'Torre do Mirante',
      'Forja de Lava',
      'Bosque Esmeralda',
      'Abismo Verdejante',
      'Cidadela das Nuvens',
      'Miragem do Mar',
    ],
    regionAccents: ['#8fffe0', '#5fffc2', '#a8ff9a', '#ffb45e', '#7dffc9', '#ff7ad9', '#ffd76b', '#6ecbff'],
    portalTargets: ['marte', 'lua', 'jupiter'],
  },
  {
    id: 'marte',
    name: 'Marte',
    subtitle: 'Areias vermelhas de um deus morto',
    accent: '#ff8257',
    theme: {
      skyTop: '#160504',
      skyMid: '#421209',
      skyLow: '#6a240c',
      nebulas: ['#ff6a3d', '#ffb06b', '#c93a5e', '#ffe0a8'],
      fog: '#240b07',
      fogDensity: 0.012,
      backgroundIntensity: 0.9,
      hemiSky: '#ffd3b0',
      hemiGround: '#3a1a12',
      keyLight: '#ffe2bd',
      rimLight: '#ff6b3d',
      floorTint: '#c98a6a',
      rockTint: '#e8b092',
      wall: '#ff5c2e',
      wallRing: '#ffd0a1',
    },
    regionNames: [
      'Acampamento Ares',
      'Cânions de Ferro',
      'Estação Fobos',
      'Forjas de Olympus',
      'Oásis de Óxido',
      'Cratera do Silêncio',
      'Cidadela Vermelha',
      'Espelho de Poeira',
    ],
    regionAccents: ['#ffb07a', '#ff6b4a', '#ffd0a1', '#ff9b54', '#ffcf7a', '#ff5e9c', '#ffd76b', '#ff8a6b'],
    portalTargets: ['terra', 'lua', 'saturno'],
  },
  {
    id: 'jupiter',
    name: 'Júpiter',
    subtitle: 'Tempestades do tamanho de mundos',
    accent: '#ffc46b',
    theme: {
      skyTop: '#170d06',
      skyMid: '#3d220c',
      skyLow: '#643814',
      nebulas: ['#ffb35c', '#ffe1a8', '#ff8f5e', '#d97a9c'],
      fog: '#2a1a0c',
      fogDensity: 0.0125,
      backgroundIntensity: 0.9,
      hemiSky: '#ffe8c8',
      hemiGround: '#3d2414',
      keyLight: '#fff0d0',
      rimLight: '#ffa04d',
      floorTint: '#d9ae76',
      rockTint: '#f0cfa0',
      wall: '#ff9e3d',
      wallRing: '#ffe0a1',
    },
    regionNames: [
      'Porto das Nuvens',
      'Grande Mancha',
      'Estação Galileu',
      'Caldeirões de Amônia',
      'Jardins de Hélio',
      'Abismo das Tormentas',
      'Cidadela Cintilante',
      'Miragem Gasosa',
    ],
    regionAccents: ['#ffd08a', '#ffb35c', '#ffe3b0', '#ff8f5e', '#f2e0a0', '#ff7ad9', '#ffc46b', '#ffb3d1'],
    portalTargets: ['saturno', 'netuno', 'terra'],
  },
  {
    id: 'saturno',
    name: 'Saturno',
    subtitle: 'Anéis de gelo e silêncio',
    accent: '#f2e2b0',
    theme: {
      skyTop: '#0b0a13',
      skyMid: '#1d1a2c',
      skyLow: '#3a3142',
      nebulas: ['#f2e2b0', '#b9a5ff', '#ffe9c2', '#8fd6ff'],
      fog: '#151220',
      fogDensity: 0.0115,
      backgroundIntensity: 0.92,
      hemiSky: '#f2ebff',
      hemiGround: '#2a2430',
      keyLight: '#fff7e4',
      rimLight: '#d7b0ff',
      floorTint: '#c9bfa0',
      rockTint: '#e8dfc2',
      wall: '#d7c27a',
      wallRing: '#fff2c9',
    },
    regionNames: [
      'Anel de Encontro',
      'Geleiras de Titã',
      'Observatório de Gelo',
      'Forja de Metano',
      'Mares de Éter',
      'Abismo dos Anéis',
      'Cidadela Flutuante',
      'Miragem de Hélio',
    ],
    regionAccents: ['#efe2b8', '#d9c48a', '#fff2c9', '#e8b87a', '#d7e2ff', '#c79bff', '#f5e6b0', '#a9c7ff'],
    portalTargets: ['jupiter', 'netuno', 'marte'],
  },
  {
    id: 'netuno',
    name: 'Netuno',
    subtitle: 'Ventos de azul profundo',
    accent: '#6fb7ff',
    theme: {
      skyTop: '#010814',
      skyMid: '#051c42',
      skyLow: '#0a3266',
      nebulas: ['#3d8bff', '#6fe0ff', '#5a6dff', '#a9f0ff'],
      fog: '#04112a',
      fogDensity: 0.012,
      backgroundIntensity: 0.9,
      hemiSky: '#c2e2ff',
      hemiGround: '#0c203a',
      keyLight: '#e8f2ff',
      rimLight: '#3d8bff',
      floorTint: '#6f9ee0',
      rockTint: '#a9c8f0',
      wall: '#3d7dff',
      wallRing: '#9bd6ff',
    },
    regionNames: [
      'Porto Azul',
      'Recifes de Gelo',
      'Estação Tristão',
      'Forja das Profundezas',
      'Jardins de Metano',
      'Abismo Uivante',
      'Cidadela Submersa',
      'Miragem de Netuno',
    ],
    regionAccents: ['#7fc4ff', '#4f8dff', '#9be8ff', '#6fb7ff', '#7dffd6', '#b39cff', '#a9d8ff', '#5a7dff'],
    portalTargets: ['jupiter', 'saturno', 'lua'],
  },
  {
    id: 'lua',
    name: 'Lua',
    subtitle: 'O espelho prateado da Terra',
    accent: '#dfe8ff',
    theme: {
      skyTop: '#010208',
      skyMid: '#04060f',
      skyLow: '#0b0f1c',
      nebulas: ['#8fa8ff', '#cfd9ff', '#6f7fae', '#b0c4ff'],
      fog: '#060910',
      fogDensity: 0.0105,
      backgroundIntensity: 0.95,
      hemiSky: '#edf1ff',
      hemiGround: '#151a26',
      keyLight: '#ffffff',
      rimLight: '#8fa8ff',
      floorTint: '#a8b0c2',
      rockTint: '#d2d8e6',
      wall: '#9fb4ff',
      wallRing: '#e6ecff',
    },
    regionNames: [
      'Base Selene',
      'Crateras de Prata',
      'Observatório Lunar',
      'Forja de Regolito',
      'Jardins de Poeira',
      'Abismo das Sombras',
      'Cidadela Mare',
      'Miragem de Sódio',
    ],
    regionAccents: ['#dfe8ff', '#b9c8f2', '#ffffff', '#cfd9ff', '#c8e6ff', '#b39cff', '#e6ecff', '#a7b9e8'],
    portalTargets: ['terra', 'marte', 'netuno'],
  },
];

export const DIMENSIONS: Record<DimensionId, DimensionDef> = Object.fromEntries(
  DIMENSION_LIST.map((dimension) => [dimension.id, dimension]),
) as Record<DimensionId, DimensionDef>;

export function requireDimension(id: string): DimensionDef {
  const dimension = DIMENSIONS[id as DimensionId];
  if (!dimension) throw new Error(`Unknown dimension: ${id}`);
  return dimension;
}

export function nextPortalTarget(dimension: DimensionDef): DimensionDef {
  return requireDimension(dimension.portalTargets[0]);
}
