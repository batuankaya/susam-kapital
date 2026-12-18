/**
 * Country palettes, common Kadıköy signature colors, 36-recipe fallback labels,
 * and hire-order tint palettes (75_astra_tur3_nihai.md & 79_astra_3d_karar.md).
 *
 * First wave delivers full Turkey/Kadıköy visuals; cities 1..5 (for migrated legacy
 * saves) render with the shared room layout, local palette colors, and text dish labels.
 */

import type { ClothingSetId, PetId } from './atlasContract';

/** Core brand & Kadıköy palette (Warm Palette A). */
export const PALETTE = {
  cream: '#FFF3D6',
  cini: '#006D68',
  copper: '#E37932',
  sesame: '#FFB51B',
  ink: '#351B19',
  shadow: '#582619',
  shadowOpacity: 0.2,
  stoneFloor: '#F3C47B',
  stoneTileLine: '#DEAA64',
  woodWarm: '#AF5426',
  woodDark: '#7D3917',
  drapeCloth: '#CCAA83',
  drapeFold: '#B5926B',
  priorityGold: '#FFB51B',
  tipGreen: '#137344',
  offerTeal: '#008C91',
  terracotta: '#DA5734',
  amberLight: '#FFD384',
  error: '#AE3027',
  chefWhite: '#FFFDF0',
  chefFular: '#DD402B',
  waiterVest: '#20212A',
  waiterPants: '#203555',
  waiterSash: '#FFB51B',
  offererPurple: '#6A2E7A',
} as const;

export const ROOM_PALETTE_PRESETS = {
  A: PALETTE,
  B: {
    ...PALETTE,
    stoneFloor: '#FFDA96',
    terracotta: '#EF6538',
    amberLight: '#FFE1A6',
  },
} as const;

export interface CountryTheme {
  cityIndex: number;
  countryCode: 'tr' | 'us' | 'jp' | 'de' | 'es' | 'br';
  cityTitle: string;
  /** Letterbox & courtyard base fill color. */
  groundColor: string;
  /** Back wall fill color. */
  wallColor: string;
  /** Local border / trim accent (also echoed on default staff apron border). */
  borderAccent: string;
  /** Secondary architectural trim (range hood / awning / grill). */
  hoodAccent: string;
  /** Floor tile grout tint. */
  tileLineColor: string;
  /** 6 localized recipe names in slot order 0..5 (75 §36 tarif). */
  recipes: readonly [string, string, string, string, string, string];
  /** Short 1-word badge labels for compact room plaques / plates. */
  shortRecipes: readonly [string, string, string, string, string, string];
  /** 6 distinct dish swatch colors for procedural fallback plates. */
  dishColors: readonly [string, string, string, string, string, string];
}

export const COUNTRY_THEMES: readonly CountryTheme[] = [
  {
    cityIndex: 0,
    countryCode: 'tr',
    cityTitle: 'İstanbul · Kadıköy',
    groundColor: '#F3C47B',
    wallColor: '#FFF3D6',
    borderAccent: '#006D68',
    hoodAccent: '#E37932',
    tileLineColor: '#DEAA64',
    recipes: ['Simit', 'Midye dolma', 'Döner dürüm', 'Lahmacun', 'Baklava', 'İskender kebap'],
    shortRecipes: ['Simit', 'Midye', 'Döner', 'Lahmacun', 'Baklava', 'İskender'],
    dishColors: ['#D98E32', '#3B4A59', '#B96030', '#C44B2F', '#4E8F52', '#A8382B'],
  },
  {
    cityIndex: 1,
    countryCode: 'us',
    cityTitle: 'New York · Brooklyn',
    groundColor: '#E6D3BC',
    wallColor: '#BD5E44',
    borderAccent: '#3C546E',
    hoodAccent: '#6E7A85',
    tileLineColor: '#CEB69A',
    recipes: [
      'Pretzel',
      'Krem peynirli bagel',
      'Hot dog',
      'Dilim pizza',
      'Cheeseburger',
      'Füme etli pastrami sandviç',
    ],
    shortRecipes: ['Pretzel', 'Bagel', 'Hot dog', 'Pizza', 'Burger', 'Pastrami'],
    dishColors: ['#B66E2E', '#E3C696', '#C94D33', '#D95A2B', '#A34824', '#8B352A'],
  },
  {
    cityIndex: 2,
    countryCode: 'jp',
    cityTitle: 'Osaka · Namba',
    groundColor: '#E6D9C2',
    wallColor: '#F7ECD6',
    borderAccent: '#2C496B',
    hoodAccent: '#9A6942',
    tileLineColor: '#CEBE9F',
    recipes: ['Onigiri', 'Takoyaki', 'Gyoza', 'Kitsune udon', 'Okonomiyaki', 'Tonkatsu'],
    shortRecipes: ['Onigiri', 'Takoyaki', 'Gyoza', 'Udon', 'Okonomi', 'Tonkatsu'],
    dishColors: ['#EAE5DA', '#B66335', '#D6B06C', '#C98A42', '#7C5336', '#B56B2B'],
  },
  {
    cityIndex: 3,
    countryCode: 'de',
    cityTitle: 'Berlin · Kreuzberg',
    groundColor: '#E8D8BE',
    wallColor: '#F6ECDA',
    borderAccent: '#376B59',
    hoodAccent: '#A6623B',
    tileLineColor: '#D1BE9D',
    recipes: [
      'Brezel',
      'Kartoffelpuffer',
      'Currywurst',
      'Frikadelle',
      'Käsespätzle',
      'Sauerbraten',
    ],
    shortRecipes: ['Brezel', 'Kartoffel', 'Currywurst', 'Frikadelle', 'Spätzle', 'Sauerbraten'],
    dishColors: ['#9E5C2A', '#D6A44B', '#C4452C', '#7F4A30', '#E1BC58', '#6B3427'],
  },
  {
    cityIndex: 4,
    countryCode: 'es',
    cityTitle: 'Madrid · La Latina',
    groundColor: '#ECC798',
    wallColor: '#FAF0DA',
    borderAccent: '#2A699C',
    hoodAccent: '#BD5834',
    tileLineColor: '#D6AC78',
    recipes: [
      'Churros',
      'Pan con tomate',
      'Patatas bravas',
      'Tortilla española',
      'Bocadillo de calamares',
      'Cocido madrileño',
    ],
    shortRecipes: ['Churros', 'Tomate', 'Bravas', 'Tortilla', 'Calamares', 'Cocido'],
    dishColors: ['#C88A38', '#C94432', '#D46632', '#E0B84F', '#CE9F56', '#A14629'],
  },
  {
    cityIndex: 5,
    countryCode: 'br',
    cityTitle: 'São Paulo · Bixiga',
    groundColor: '#EAD9B7',
    wallColor: '#F8EED8',
    borderAccent: '#2B8564',
    hoodAccent: '#DF9F32',
    tileLineColor: '#D3BE95',
    recipes: [
      'Pão de queijo',
      'Coxinha',
      'Pastel de queijo',
      'Tapioca com coco',
      'Bauru',
      'Feijoada',
    ],
    shortRecipes: ['Pão', 'Coxinha', 'Pastel', 'Tapioca', 'Bauru', 'Feijoada'],
    dishColors: ['#E2B95F', '#CA7E2F', '#D9A045', '#EFEAE0', '#B85A33', '#493632'],
  },
];

export function getCountryTheme(cityIndex: number): CountryTheme {
  'worklet';
  const clamped = Math.max(0, Math.min(COUNTRY_THEMES.length - 1, Math.floor(cityIndex)));
  return COUNTRY_THEMES[clamped];
}

/**
 * Distinct hire-order tint accents for chefs/waiters sharing the same atlas (79 §Karakter).
 * Index 0 is the canonical base palette (no tint mask); indices 1..3 apply subtle distinct accents.
 */
export const HIRE_ORDER_TINTS: readonly (string | null)[] = [
  null,
  '#006D68', // çini teal accent
  '#E37932', // bakır copper accent
  '#FFB51B', // susam gold accent
];

/** Clothing set swatch colors for procedural fallback & badges. */
export const CLOTHING_SET_COLORS: Readonly<Record<ClothingSetId, string>> = {
  susam: '#FFB51B',
  lale: '#DA5734',
  bogaz: '#006D68',
};

/** Pet swatch colors for procedural fallback. */
export const PET_COLORS: Readonly<Record<PetId, { body: string; accent: string }>> = {
  serce: { body: '#AF5426', accent: '#FFF3D6' },
  tekir: { body: '#E37932', accent: '#582619' },
  marti: { body: '#FFFDF0', accent: '#FFB51B' },
};

/**
 * Shared customer outfit swatches (unrelated to skin/hair/face — 79 §Karakter).
 * Local country difference is echoed via the theme's borderAccent trim.
 */
export const CUSTOMER_OUTFIT_COLORS: readonly string[] = [
  '#DF5742',
  '#E8A524',
  '#5B2E52',
  '#2E6E3E',
  '#DA5734',
  '#7A3B5E',
];
