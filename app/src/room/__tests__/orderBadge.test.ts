import {
  buildOrderAccessibilityLabel,
  buildOrderBadgeDetailModel,
  computeCookRingAngles,
  resolveOrderDishVisual,
  shouldShowOrderBadge,
} from '../OrderBadge';
import { COUNTRY_THEMES } from '../themes';
import { RECIPE_SLOT_INDICES, type RecipeSlotIndex, type RoomOrderPhase } from '../v3Contract';

declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as { readFileSync(filePath: string, encoding: 'utf8'): string };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as {
  resolve(...segments: string[]): string;
  join(...segments: string[]): string;
};

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  Platform: {
    OS: 'ios',
    select: jest.fn((spec: Record<string, unknown>) =>
      'ios' in spec ? spec.ios : spec.default,
    ),
  },
  StyleSheet: {
    create: <T,>(styles: T): T => styles,
  },
}));

jest.mock('@shopify/react-native-skia', () => ({
  Skia: {
    Path: {
      Polygon: jest.fn(() => ({})),
    },
  },
}));

jest.mock('../../../assets/tur3/sources', () => {
  const manifest = require('../../../assets/tur3/manifest.json') as {
    version: 1;
    atlases: Record<string, { file: string }>;
  };
  const iconSources: Record<string, number> = {};
  let nextId = 2001;
  for (const key of Object.keys(manifest.atlases)) {
    iconSources[key] = nextId++;
  }
  return {
    ICON_SOURCES: iconSources,
  };
});

describe('OrderBadge pure helpers & visual contracts', () => {
  it('shouldShowOrderBadge is true only for pre-delivery phases and false for eating/null', () => {
    const shown: RoomOrderPhase[] = ['queued', 'cooking', 'ready', 'delivering'];
    for (const phase of shown) {
      expect(shouldShowOrderBadge(phase)).toBe(true);
    }
    expect(shouldShowOrderBadge('eating')).toBe(false);
    expect(shouldShowOrderBadge(null)).toBe(false);
  });

  it('resolveOrderDishVisual resolves real dish assets 0..5 for every city from its own set without cross-city fallback', () => {
    for (const slot of RECIPE_SLOT_INDICES) {
      const trVisual = resolveOrderDishVisual(0, slot);
      expect(trVisual.canonicalKey).toBe(`dish.tr.${slot}`);
      expect(trVisual.countryCode).toBe('tr');
      expect(trVisual.source).not.toBeNull();
      expect(trVisual.isRealAsset).toBe(true);
      expect(trVisual.assetStatus).toBe('ready');
    }

    // Every city bundles its own dish art: resolves real, and never to tr's source
    for (let cityIndex = 1; cityIndex <= 5; cityIndex++) {
      const expectedCc = COUNTRY_THEMES[cityIndex].countryCode;
      for (const slot of RECIPE_SLOT_INDICES) {
        const visual = resolveOrderDishVisual(cityIndex, slot);
        expect(visual.canonicalKey).toBe(`dish.${expectedCc}.${slot}`);
        expect(visual.countryCode).toBe(expectedCc);
        expect(visual.source).not.toBeNull();
        expect(visual.source).not.toBe(resolveOrderDishVisual(0, slot).source);
        expect(visual.isRealAsset).toBe(true);
        expect(visual.assetStatus).toBe('ready');
      }
    }

    // Explicit dishSources injected for Osaka (cityIndex 2, jp) slot 0 resolves as real
    const osakaSources = [99901, null, null, null, null, null] as const;
    const jp0 = resolveOrderDishVisual(2, 0, osakaSources);
    expect(jp0.canonicalKey).toBe('dish.jp.0');
    expect(jp0.source).toBe(99901);
    expect(jp0.isRealAsset).toBe(true);
    expect(jp0.assetStatus).toBe('ready');
  });

  it('computeCookRingAngles clamps edges/NaN and quantizes to 25% steps under reducedMotion', () => {
    expect(computeCookRingAngles(0)).toEqual({ rightDeg: 0, leftDeg: 0, progressPct: 0 });
    expect(computeCookRingAngles(0.5)).toEqual({ rightDeg: 180, leftDeg: 0, progressPct: 50 });
    expect(computeCookRingAngles(1)).toEqual({ rightDeg: 180, leftDeg: 180, progressPct: 100 });
    expect(computeCookRingAngles(-0.5)).toEqual({ rightDeg: 0, leftDeg: 0, progressPct: 0 });
    expect(computeCookRingAngles(1.8)).toEqual({ rightDeg: 180, leftDeg: 180, progressPct: 100 });
    expect(computeCookRingAngles(Number.NaN)).toEqual({ rightDeg: 0, leftDeg: 0, progressPct: 0 });

    // Reduced motion quantizes to nearest 0.25 step
    expect(computeCookRingAngles(0.18, true)).toEqual({
      rightDeg: 90,
      leftDeg: 0,
      progressPct: 25,
    });
    expect(computeCookRingAngles(0.62, true)).toEqual({
      rightDeg: 180,
      leftDeg: 0,
      progressPct: 50,
    });
    expect(computeCookRingAngles(0.88, true)).toEqual({
      rightDeg: 180,
      leftDeg: 180,
      progressPct: 100,
    });
  });

  it('buildOrderBadgeDetailModel & buildOrderAccessibilityLabel cover all 36 dishes and exact currencies', () => {
    const prices = [40, 1250, 1_250_000] as const;
    for (let cityIndex = 0; cityIndex < COUNTRY_THEMES.length; cityIndex++) {
      const theme = COUNTRY_THEMES[cityIndex];
      for (const slot of RECIPE_SLOT_INDICES) {
        const price = prices[slot % prices.length];
        const model = buildOrderBadgeDetailModel({
          seatId: 0,
          cityIndex,
          recipeSlot: slot as RecipeSlotIndex,
          phase: 'cooking',
          cookProgress: 0.5,
          remainingSec: 3.2,
          exactPrice: price,
          isPrioritized: true,
          canPrioritize: false,
        });
        expect(model.visible).toBe(true);
        expect(model.dishName).toBe(theme.recipes[slot]);
        expect(model.statusLabel).toBe('Öncelikli, pişiyor (%50)');
        expect(model.durationLabel).toBe('4 sn kaldı');
        expect(model.exactPriceLabel).toBe(
          price === 40 ? '₺40' : price === 1250 ? '₺1.250' : '₺1.250.000',
        );

        const label = buildOrderAccessibilityLabel({
          seatId: 0,
          cityIndex,
          recipeSlot: slot as RecipeSlotIndex,
          phase: 'cooking',
          cookProgress: 0.5,
          remainingSec: 3.2,
          exactPrice: price,
          isPrioritized: true,
          canPrioritize: false,
        });
        expect(label).toBe(model.accessibilityLabel);
        expect(label).toContain(theme.recipes[slot]);
        expect(label).toContain(model.exactPriceLabel!);
        expect(label).toContain('4 sn kaldı');
      }
    }

    // Priority reflected across all 4 pre-delivery phases
    expect(
      buildOrderBadgeDetailModel({
        seatId: 1,
        cityIndex: 0,
        recipeSlot: 0,
        phase: 'queued',
        isPrioritized: true,
      }).statusLabel,
    ).toBe('Öncelikli, sırada');
    expect(
      buildOrderBadgeDetailModel({
        seatId: 1,
        cityIndex: 0,
        recipeSlot: 0,
        phase: 'ready',
        isPrioritized: true,
      }).statusLabel,
    ).toBe('Öncelikli, hazır');
    expect(
      buildOrderBadgeDetailModel({
        seatId: 1,
        cityIndex: 0,
        recipeSlot: 0,
        phase: 'delivering',
        isPrioritized: true,
      }).statusLabel,
    ).toBe('Öncelikli, serviste');

    // Eating / null returns visible: false and empty label
    for (const hiddenPhase of ['eating', null] as const) {
      const hidden = buildOrderBadgeDetailModel({
        seatId: 2,
        cityIndex: 0,
        recipeSlot: 0,
        phase: hiddenPhase,
      });
      expect(hidden.visible).toBe(false);
      expect(hidden.accessibilityLabel).toBe('');
      expect(
        buildOrderAccessibilityLabel({
          seatId: 2,
          cityIndex: 0,
          recipeSlot: 0,
          phase: hiddenPhase,
        }),
      ).toBe('');
    }
  });

  it('enforces static source contracts (zero emojis, zero <Text> in OrderBadge, no Offerer cast, font scaling)', () => {
    const roomDir = path.resolve(__dirname, '..');
    const componentsDir = path.resolve(__dirname, '../../components');

    const orderBadgeSrc = fs.readFileSync(path.join(roomDir, 'OrderBadge.tsx'), 'utf8');
    const touchLayerSrc = fs.readFileSync(path.join(roomDir, 'RoomTouchLayerV3.tsx'), 'utf8');
    const tableLockSrc = fs.readFileSync(path.join(roomDir, 'TableLockBadge.tsx'), 'utf8');
    const iconsSrc = fs.readFileSync(path.join(componentsDir, 'Icons.tsx'), 'utf8');

    const forbiddenEmojis = ['🔒', '🔥', '🪙', '★', '✨', '🍽', '✓'];
    for (const [name, src] of [
      ['OrderBadge.tsx', orderBadgeSrc],
      ['RoomTouchLayerV3.tsx', touchLayerSrc],
      ['TableLockBadge.tsx', tableLockSrc],
      ['Icons.tsx', iconsSrc],
    ] as const) {
      for (const emoji of forbiddenEmojis) {
        expect({ file: name, emoji, present: src.includes(emoji) }).toEqual({
          file: name,
          emoji,
          present: false,
        });
      }
    }

    // Zero <Text inside OrderBadge.tsx (comment on line 4 mentions <Text>, strip comments first)
    const orderBadgeCode = orderBadgeSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(orderBadgeCode).not.toMatch(/<Text\b/);

    // Zero temporary OffererUiState cast in RoomTouchLayerV3.tsx
    expect(touchLayerSrc).not.toContain('as typeof scene.offererUi');

    // Dynamic font scaling readiness for order detail popover & start CTA
    expect(touchLayerSrc).toContain('allowFontScaling={true}');
    expect(touchLayerSrc).toContain('maxFontSizeMultiplier={2}');
  });
});
