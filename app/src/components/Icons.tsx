/**
 * Lightweight, cross-platform vector icons for Susam Kapital (51_astra_uiux.md).
 * Avoids emoji font variance across iOS/Android while keeping zero extra native dependencies.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { colors } from './theme';

export interface IconProps {
  size?: number;
  color?: string;
}

function safeSize(size: number, fallback: number): number {
  if (!Number.isFinite(size) || size <= 0) {
    return Math.max(8, fallback);
  }
  return Math.max(8, size);
}

export function CoinIcon({ size = 22, color }: IconProps) {
  const s = safeSize(size, 22);
  const fill = color ?? colors.gold;
  const stroke = Math.max(1, s * 0.075);
  const offset = Math.max(1, s * 0.09);
  const barH = Math.max(1.2, s * 0.09);
  return (
    <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          position: 'absolute',
          bottom: offset,
          width: s * 0.78,
          height: s * 0.56,
          borderRadius: s * 0.39,
          backgroundColor: colors.goldDark,
          borderWidth: stroke,
          borderColor: colors.outline,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: offset,
          width: s * 0.78,
          height: s * 0.58,
          borderRadius: s * 0.39,
          backgroundColor: fill,
          borderWidth: stroke,
          borderColor: colors.outline,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: s * 0.24,
            height: barH,
            borderRadius: barH / 2,
            backgroundColor: colors.outline,
          }}
        />
      </View>
    </View>
  );
}

export function DiamondIcon({ size = 20, color = colors.diamond }: IconProps) {
  const d = size * 0.68;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: d,
          height: d,
          borderRadius: 2,
          backgroundColor: color,
          borderWidth: 1.8,
          borderColor: colors.outline,
          transform: [{ rotate: '45deg' }],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: d * 0.38,
            height: d * 0.38,
            backgroundColor: '#7CE4F5',
            borderRadius: 1,
          }}
        />
      </View>
    </View>
  );
}

export function GearIcon({ size = 22, color = colors.text }: IconProps) {
  const ring = size * 0.62;
  const bar = size * 0.86;
  const thick = Math.max(3, size * 0.17);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      {[0, 45, 90, 135].map((deg) => (
        <View
          key={deg}
          style={{
            position: 'absolute',
            width: bar,
            height: thick,
            borderRadius: thick / 2,
            backgroundColor: color,
            transform: [{ rotate: `${deg}deg` }],
          }}
        />
      ))}
      <View
        style={{
          width: ring,
          height: ring,
          borderRadius: ring / 2,
          backgroundColor: colors.surface,
          borderWidth: Math.max(2.5, size * 0.14),
          borderColor: color,
        }}
      />
    </View>
  );
}

export function TargetIcon({ size = 20 }: IconProps) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.copper,
        borderWidth: 1.5,
        borderColor: colors.outline,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessible={false}
    >
      <View
        style={{
          width: size * 0.62,
          height: size * 0.62,
          borderRadius: (size * 0.62) / 2,
          backgroundColor: colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: size * 0.3,
            height: size * 0.3,
            borderRadius: (size * 0.3) / 2,
            backgroundColor: colors.copper,
          }}
        />
      </View>
    </View>
  );
}

export function LockIcon({ size = 16, color = colors.disabledText }: IconProps) {
  const s = safeSize(size, 16);
  const stroke = Math.max(1.3, s * 0.125);
  const shackleW = s * 0.54;
  const shackleH = s * 0.44;
  const bodyW = s * 0.78;
  const bodyH = s * 0.56;
  const bodyRadius = Math.max(2, s * 0.18);
  const keyholeW = Math.max(1.6, s * 0.15);
  const keyholeH = Math.max(2.5, bodyH * 0.36);
  const overlap = Math.max(1, stroke * 0.85);
  return (
    <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'flex-end' }} accessible={false}>
      <View
        style={{
          width: shackleW,
          height: shackleH,
          borderTopLeftRadius: shackleW / 2,
          borderTopRightRadius: shackleW / 2,
          borderWidth: stroke,
          borderBottomWidth: 0,
          borderColor: color,
          marginBottom: -overlap,
        }}
      />
      <View
        style={{
          width: bodyW,
          height: bodyH,
          borderRadius: bodyRadius,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: keyholeW,
            height: keyholeH,
            borderRadius: keyholeW / 2,
            backgroundColor: colors.surface,
          }}
        />
      </View>
    </View>
  );
}

export function CheckIcon({ size = 16, color = colors.success }: IconProps) {
  const s = safeSize(size, 16);
  const stroke = Math.max(1.8, s * 0.15);
  return (
    <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: s * 0.66,
          height: s * 0.36,
          borderLeftWidth: stroke,
          borderBottomWidth: stroke,
          borderColor: color,
          transform: [{ rotate: '-45deg' }, { translateY: -s * 0.08 }],
        }}
      />
    </View>
  );
}

export function ArrowUpIcon({ size = 14, color = colors.text }: IconProps) {
  const head = size * 0.5;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: head,
          height: head,
          borderTopWidth: 2.2,
          borderLeftWidth: 2.2,
          borderColor: color,
          transform: [{ rotate: '45deg' }, { translateY: size * 0.1 }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: 2.2,
          height: size * 0.62,
          backgroundColor: color,
          borderRadius: 1,
          top: size * 0.22,
        }}
      />
    </View>
  );
}

export function ClockIcon({ size = 14, color = colors.onPrimary }: IconProps) {
  const s = safeSize(size, 14);
  const stroke = Math.max(1.25, s * 0.125);
  const handW = Math.max(1.25, s * 0.125);
  const innerHalf = (s - stroke * 2) / 2;
  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: s / 2,
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessible={false}
    >
      <View
        style={{
          position: 'absolute',
          width: handW,
          height: s * 0.28,
          backgroundColor: color,
          bottom: innerHalf - handW / 2,
          borderRadius: handW / 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: s * 0.24,
          height: handW,
          backgroundColor: color,
          left: innerHalf - handW / 2,
          borderRadius: handW / 2,
        }}
      />
    </View>
  );
}

export function CloseIcon({ size = 18, color = colors.text }: IconProps) {
  const s = safeSize(size, 18);
  const barW = s * 0.8;
  const barH = Math.max(1.8, s * 0.13);
  return (
    <View style={{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          position: 'absolute',
          width: barW,
          height: barH,
          borderRadius: barH / 2,
          backgroundColor: color,
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: barW,
          height: barH,
          borderRadius: barH / 2,
          backgroundColor: color,
          transform: [{ rotate: '-45deg' }],
        }}
      />
    </View>
  );
}

/** Tab 1: İşletmeler — striped street-food awning & stall. */
export function AwningTabIcon({ size = 24, active }: { size?: number; active?: boolean }) {
  const op = active ? 1 : 0.72;
  return (
    <View style={{ width: size, height: size, opacity: op, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: size * 0.92,
          height: size * 0.38,
          borderTopLeftRadius: 5,
          borderTopRightRadius: 5,
          backgroundColor: colors.copper,
          borderWidth: 1.6,
          borderColor: colors.outline,
          flexDirection: 'row',
          overflow: 'hidden',
        }}
      >
        <View style={{ flex: 1, backgroundColor: colors.copper }} />
        <View style={{ flex: 1, backgroundColor: colors.surface }} />
        <View style={{ flex: 1, backgroundColor: colors.copper }} />
        <View style={{ flex: 1, backgroundColor: colors.surface }} />
        <View style={{ flex: 1, backgroundColor: colors.copper }} />
      </View>
      <View
        style={{
          width: size * 0.82,
          height: size * 0.46,
          backgroundColor: colors.surfaceAlt,
          borderLeftWidth: 1.6,
          borderRightWidth: 1.6,
          borderBottomWidth: 1.6,
          borderBottomLeftRadius: 3,
          borderBottomRightRadius: 3,
          borderColor: colors.outline,
          alignItems: 'center',
          justifyContent: 'flex-end',
          paddingBottom: 2,
        }}
      >
        <View
          style={{
            width: size * 0.4,
            height: size * 0.24,
            backgroundColor: colors.gold,
            borderRadius: 2,
            borderWidth: 1,
            borderColor: colors.outline,
          }}
        />
      </View>
    </View>
  );
}

/** Tab 2: Yükseltme — ascending steps with growth accent. */
export function StepsTabIcon({ size = 24, active }: { size?: number; active?: boolean }) {
  const op = active ? 1 : 0.72;
  const barW = size * 0.22;
  return (
    <View
      style={{
        width: size,
        height: size,
        opacity: op,
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: 2,
        paddingBottom: 2,
      }}
      accessible={false}
    >
      <View
        style={{
          width: barW,
          height: size * 0.34,
          backgroundColor: colors.gold,
          borderWidth: 1.5,
          borderColor: colors.outline,
          borderRadius: 2,
        }}
      />
      <View
        style={{
          width: barW,
          height: size * 0.56,
          backgroundColor: colors.primary,
          borderWidth: 1.5,
          borderColor: colors.outline,
          borderRadius: 2,
        }}
      />
      <View
        style={{
          width: barW,
          height: size * 0.8,
          backgroundColor: colors.success,
          borderWidth: 1.5,
          borderColor: colors.outline,
          borderRadius: 2,
        }}
      />
    </View>
  );
}

/** Tab 3: Yeni Şehir — Ottoman arch & skyline. */
export function ArchTabIcon({ size = 24, active }: { size?: number; active?: boolean }) {
  const op = active ? 1 : 0.72;
  return (
    <View style={{ width: size, height: size, opacity: op, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 }} accessible={false}>
      <View
        style={{
          width: size * 0.82,
          height: size * 0.78,
          borderTopLeftRadius: size * 0.41,
          borderTopRightRadius: size * 0.41,
          backgroundColor: colors.diamond,
          borderWidth: 1.8,
          borderColor: colors.outline,
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <View
          style={{
            width: size * 0.42,
            height: size * 0.46,
            borderTopLeftRadius: size * 0.21,
            borderTopRightRadius: size * 0.21,
            backgroundColor: colors.bg,
            borderWidth: 1.4,
            borderBottomWidth: 0,
            borderColor: colors.outline,
          }}
        />
      </View>
    </View>
  );
}

/** Tab 4: Mağaza — gift bundle with ribbon. */
export function BundleTabIcon({ size = 24, active }: { size?: number; active?: boolean }) {
  const op = active ? 1 : 0.72;
  return (
    <View style={{ width: size, height: size, opacity: op, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 }} accessible={false}>
      <View style={{ flexDirection: 'row', gap: 1, marginBottom: -1 }}>
        <View
          style={{
            width: size * 0.26,
            height: size * 0.2,
            borderRadius: 4,
            backgroundColor: colors.copper,
            borderWidth: 1.4,
            borderColor: colors.outline,
          }}
        />
        <View
          style={{
            width: size * 0.26,
            height: size * 0.2,
            borderRadius: 4,
            backgroundColor: colors.copper,
            borderWidth: 1.4,
            borderColor: colors.outline,
          }}
        />
      </View>
      <View
        style={{
          width: size * 0.78,
          height: size * 0.62,
          borderRadius: 4,
          backgroundColor: colors.gold,
          borderWidth: 1.6,
          borderColor: colors.outline,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <View style={{ position: 'absolute', width: 4, height: '100%', backgroundColor: colors.copper }} />
        <View style={{ position: 'absolute', height: 4, width: '100%', backgroundColor: colors.copper }} />
      </View>
    </View>
  );
}

/** Single Skia canvas rendering 7 crisp 10 pt vector stars for the City Plaque. */
export function StarRow({ filled, total = 7, size = 10 }: { filled: number; total?: number; size?: number }) {
  const s = safeSize(size, 10);
  const gap = 2;
  const w = total * s + (total - 1) * gap + 2;
  const h = s + 2;

  const paths = useMemo(() => {
    const out: ReturnType<typeof Skia.Path.Polygon>[] = [];
    const rOuter = s * 0.48;
    const rInner = s * 0.21;
    for (let i = 0; i < total; i++) {
      const cx = 1 + i * (s + gap) + s / 2;
      const cy = 1 + s / 2;
      const pts: { x: number; y: number }[] = [];
      for (let k = 0; k < 10; k++) {
        const rad = (-Math.PI / 2) + (k * Math.PI) / 5;
        const r = k % 2 === 0 ? rOuter : rInner;
        pts.push({ x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r });
      }
      out.push(Skia.Path.Polygon(pts, true));
    }
    return out;
  }, [s, total]);

  return (
    <View style={styles.starWrap} pointerEvents="none" accessible={false}>
      <Canvas style={{ width: w, height: h }}>
        {paths.map((path, idx) => (
          <React.Fragment key={idx}>
            <Path
              path={path}
              color={idx < filled ? colors.gold : colors.surfaceAlt}
              style="fill"
            />
            <Path
              path={path}
              color={colors.outline}
              style="stroke"
              strokeWidth={1.1}
            />
          </React.Fragment>
        ))}
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  starWrap: { alignItems: 'center', justifyContent: 'center' },
});

/** Tab: Dünya — stylized globe with meridian lines (75). */
export function WorldTabIcon({ size = 24, active }: { size?: number; active?: boolean }) {
  const op = active ? 1 : 0.72;
  const d = size * 0.84;
  return (
    <View style={{ width: size, height: size, opacity: op, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: d,
          height: d,
          borderRadius: d / 2,
          backgroundColor: colors.cini,
          borderWidth: 1.8,
          borderColor: colors.outline,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <View style={{ position: 'absolute', width: '100%', height: 1.6, backgroundColor: colors.limestone }} />
        <View
          style={{
            width: d * 0.46,
            height: d,
            borderRadius: d * 0.23,
            borderWidth: 1.6,
            borderColor: colors.limestone,
          }}
        />
      </View>
    </View>
  );
}

/** Tab: Koleksiyon — copper/cini crate chest icon (73/75). */
export function CollectionTabIcon({ size = 24, active }: { size?: number; active?: boolean }) {
  const op = active ? 1 : 0.72;
  return (
    <View style={{ width: size, height: size, opacity: op, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: size * 0.86,
          height: size * 0.74,
          borderRadius: 5,
          backgroundColor: colors.copperAccent,
          borderWidth: 1.8,
          borderColor: colors.outline,
          overflow: 'hidden',
          justifyContent: 'center',
        }}
      >
        <View style={{ position: 'absolute', top: size * 0.26, left: 0, right: 0, height: 2, backgroundColor: colors.outline }} />
        <View
          style={{
            alignSelf: 'center',
            width: size * 0.24,
            height: size * 0.22,
            borderRadius: 2,
            backgroundColor: colors.gold,
            borderWidth: 1.4,
            borderColor: colors.outline,
          }}
        />
      </View>
    </View>
  );
}

/** Crate vector icon (copper or cini variant). */
export function CrateIcon({
  size = 28,
  variant = 'copper',
}: {
  size?: number;
  variant?: 'copper' | 'cini';
}) {
  const bodyColor = variant === 'cini' ? colors.cini : colors.copperAccent;
  const trimColor = variant === 'cini' ? colors.limestone : colors.sesame;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: size * 0.88,
          height: size * 0.78,
          borderRadius: 6,
          backgroundColor: bodyColor,
          borderWidth: 2,
          borderColor: colors.outline,
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
        }}
      >
        <View style={{ position: 'absolute', top: size * 0.28, left: 0, right: 0, height: 2.2, backgroundColor: colors.outline }} />
        <View
          style={{
            width: size * 0.28,
            height: size * 0.24,
            borderRadius: 3,
            backgroundColor: trimColor,
            borderWidth: 1.5,
            borderColor: colors.outline,
          }}
        />
      </View>
    </View>
  );
}

/** Key vector icon (copper or cini variant). */
export function KeyIcon({
  size = 18,
  variant = 'copper',
}: {
  size?: number;
  variant?: 'copper' | 'cini';
}) {
  const fill = variant === 'cini' ? colors.cini : colors.copperAccent;
  return (
    <View
      style={{ width: size, height: size, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
      accessible={false}
    >
      <View
        style={{
          width: size * 0.46,
          height: size * 0.46,
          borderRadius: size * 0.23,
          backgroundColor: fill,
          borderWidth: 1.8,
          borderColor: colors.outline,
        }}
      />
      <View
        style={{
          width: size * 0.42,
          height: Math.max(3, size * 0.18),
          backgroundColor: fill,
          borderWidth: 1.2,
          borderLeftWidth: 0,
          borderColor: colors.outline,
          marginLeft: -2,
        }}
      />
    </View>
  );
}

/** Mastery / skill star emblem. */
export function MasteryIcon({ size = 20, color = colors.sesame }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: size * 0.74,
          height: size * 0.74,
          borderRadius: 4,
          backgroundColor: color,
          borderWidth: 1.8,
          borderColor: colors.outline,
          transform: [{ rotate: '45deg' }],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: size * 0.26,
            height: size * 0.26,
            borderRadius: size * 0.13,
            backgroundColor: colors.surface,
          }}
        />
      </View>
    </View>
  );
}

/** Pet paw / wing emblem. */
export function PetIcon({ size = 20, color = colors.cini }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: size * 0.56,
          height: size * 0.44,
          borderRadius: size * 0.22,
          backgroundColor: color,
          borderWidth: 1.6,
          borderColor: colors.outline,
          marginTop: size * 0.22,
        }}
      />
      <View style={{ position: 'absolute', top: size * 0.12, flexDirection: 'row', gap: 2 }}>
        <View style={{ width: size * 0.18, height: size * 0.18, borderRadius: size * 0.09, backgroundColor: color, borderWidth: 1.2, borderColor: colors.outline }} />
        <View style={{ width: size * 0.18, height: size * 0.18, borderRadius: size * 0.09, backgroundColor: color, borderWidth: 1.2, borderColor: colors.outline }} />
        <View style={{ width: size * 0.18, height: size * 0.18, borderRadius: size * 0.09, backgroundColor: color, borderWidth: 1.2, borderColor: colors.outline }} />
      </View>
    </View>
  );
}

/** Lightning / priority boost icon. */
export function BoltIcon({ size = 16, color = colors.gold }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: size * 0.5,
          height: size * 0.78,
          backgroundColor: color,
          borderWidth: 1.4,
          borderColor: colors.outline,
          borderRadius: 2,
          transform: [{ skewX: '-16deg' }],
        }}
      />
    </View>
  );
}

/** Framed architectural recipe lock plate (distinct from LockIcon). */
export function RecipeLockIcon({ size = 16, color = colors.copper }: IconProps) {
  const s = safeSize(size, 16);
  const frameStroke = Math.max(1.2, s * 0.095);
  const cornerSize = Math.max(2, s * 0.16);
  const shackleStroke = Math.max(1.2, s * 0.095);
  const shackleW = s * 0.34;
  const shackleH = s * 0.22;
  const bodyW = s * 0.48;
  const bodyH = s * 0.34;
  const keyholeW = Math.max(1.4, s * 0.1);
  const keyholeH = Math.max(1.8, bodyH * 0.4);

  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: Math.max(2, s * 0.22),
        borderWidth: frameStroke,
        borderColor: color,
        backgroundColor: colors.surfaceAlt,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessible={false}
    >
      <View
        style={{
          position: 'absolute',
          top: Math.max(1, s * 0.08),
          right: Math.max(1, s * 0.08),
          width: cornerSize,
          height: cornerSize,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: shackleW,
          height: shackleH,
          borderTopLeftRadius: shackleW / 2,
          borderTopRightRadius: shackleW / 2,
          borderWidth: shackleStroke,
          borderBottomWidth: 0,
          borderColor: colors.ink,
          marginBottom: -Math.max(0.8, shackleStroke * 0.6),
        }}
      />
      <View
        style={{
          width: bodyW,
          height: bodyH,
          borderRadius: Math.max(1.5, s * 0.1),
          backgroundColor: colors.ink,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: keyholeW,
            height: keyholeH,
            borderRadius: keyholeW / 2,
            backgroundColor: colors.surface,
          }}
        />
      </View>
    </View>
  );
}

/** Double-coin tip emblem with bright gleam spark. */
export function TipIcon({ size = 14, color = colors.gold }: IconProps) {
  const s = safeSize(size, 14);
  const stroke = Math.max(1, s * 0.08);
  const backD = s * 0.6;
  const frontD = s * 0.64;
  const gleamSize = Math.max(2.4, s * 0.22);

  return (
    <View style={{ width: s, height: s }} accessible={false}>
      <View
        style={{
          position: 'absolute',
          top: Math.max(0.5, s * 0.06),
          left: Math.max(0.5, s * 0.06),
          width: backD,
          height: backD,
          borderRadius: backD / 2,
          backgroundColor: colors.goldDark,
          borderWidth: stroke,
          borderColor: colors.outline,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: Math.max(0.5, s * 0.06),
          right: Math.max(0.5, s * 0.08),
          width: frontD,
          height: frontD,
          borderRadius: frontD / 2,
          backgroundColor: color,
          borderWidth: stroke,
          borderColor: colors.outline,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: Math.max(1.4, s * 0.12),
            height: Math.max(2.4, s * 0.24),
            borderRadius: 1,
            backgroundColor: colors.outline,
          }}
        />
      </View>
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: gleamSize,
          height: gleamSize,
          borderRadius: 1,
          backgroundColor: colors.surface,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}

/** Upward double-chevron priority emblem. */
export function PriorityIcon({ size = 14, color = colors.gold }: IconProps) {
  const s = safeSize(size, 14);
  const stroke = Math.max(1.6, s * 0.14);
  const chev = s * 0.44;

  return (
    <View style={{ width: s, height: s, alignItems: 'center' }} accessible={false}>
      <View
        style={{
          position: 'absolute',
          top: s * 0.18,
          width: chev,
          height: chev,
          borderTopWidth: stroke,
          borderLeftWidth: stroke,
          borderColor: color,
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: s * 0.46,
          width: chev,
          height: chev,
          borderTopWidth: stroke,
          borderLeftWidth: stroke,
          borderColor: color,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}

/** Crisp plus/sparkle emblem inside a rounded frame for unlockable stands. */
export function UnlockSparkIcon({ size = 14, color = colors.ink }: IconProps) {
  const s = safeSize(size, 14);
  const stroke = Math.max(1.2, s * 0.1);
  const barLen = s * 0.54;
  const barThick = Math.max(1.5, s * 0.14);
  const core = barThick * 1.45;

  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: Math.max(2.5, s * 0.3),
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessible={false}
    >
      <View
        style={{
          position: 'absolute',
          width: barThick,
          height: barLen,
          borderRadius: barThick / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: barLen,
          height: barThick,
          borderRadius: barThick / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: core,
          height: core,
          borderRadius: 0.5,
          backgroundColor: color,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}
