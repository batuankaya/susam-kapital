import { Platform } from 'react-native';

/**
 * Susam Kapital visual tokens (Warm Palette A, WCAG AA/AAA).
 * High-contrast warm cream/parchment, ink & walnut outlines, çini teal primary, sesame gold CTA.
 */
export const colors = {
  // Kâğıt ve çini
  bg: '#FFF3D6',
  surface: '#FFF9EC',
  surfaceAlt: '#F5E0B8',
  border: '#A66B3E',

  // Yazı ve kontur
  text: '#351B19',
  textMuted: '#6A4434',
  outline: '#7D3E20',
  onPrimary: '#FFFFFF',

  // Satın alma ve seçim
  primary: '#006D68',
  primaryDark: '#004D49',
  focus: '#005854',
  mint: '#D6EFE4',

  // Bakır ve ödül
  copper: '#A3421C',
  gold: '#FFB51B',
  goldDark: '#A86B08',
  diamond: '#00658A',
  diamondDark: '#004661',
  success: '#137344',
  successDark: '#0D5230',

  // Engel ve hata
  disabled: '#E8D5B7',
  disabledDark: '#CCAA83',
  disabledText: '#5C4032',
  error: '#AE3027',
  overlay: '#351B1980',

  // Compatibility alias for existing components
  boost: '#006D68',
  turquoise: '#008C91',

  // Tur 3 palette signatures (Warm Palette A)
  limestone: '#F3C47B',
  cini: '#006D68',
  copperAccent: '#E37932',
  sesame: '#FFB51B',
  ink: '#351B19',

  // Collection rarity badges
  rarityCommonBg: '#EFE0C4',
  rarityCommonText: '#4F3424',
  rarityRareBg: '#D4ECEA',
  rarityRareText: '#005652',
  rarityEpicBg: '#FCE2B6',
  rarityEpicText: '#8A3418',

  // Additive Palette A semantic tokens
  stone: '#F3C47B',
  grout: '#DEAA64',
  terracotta: '#DA5734',
  wood: '#AF5426',
  amberLight: '#FFD384',
  clothLocked: '#CCAA83',
  cta: '#FFB51B',
  ctaText: '#351B19',
  shadow: '#582619',
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 18,
  panel: 20,
  sheet: 24,
  pill: 999,
} as const;

export const fontFamily = {
  regular: Platform.select({ ios: 'System', android: 'sans-serif-medium', default: 'System' }),
  bold: Platform.select({ ios: 'System', android: 'sans-serif-bold', default: 'System' }),
} as const;

export const typography = {
  cash: { fontSize: 23, lineHeight: 26, fontWeight: '800' as const, fontVariant: ['tabular-nums' as const] },
  title: { fontSize: 18, lineHeight: 22, fontWeight: '800' as const },
  action: { fontSize: 16, lineHeight: 20, fontWeight: '700' as const },
  body: { fontSize: 14, lineHeight: 18, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const },
};

/** HUD and panel elevation shadow (#582619 at 20%, y3, blur 8, elevation 3). */
export const shadow = {
  shadowColor: '#582619',
  shadowOpacity: 0.2,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
};
