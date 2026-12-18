import React, { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radius, shadow } from './theme';
import { ArrowUpIcon, CheckIcon, CloseIcon, LockIcon } from './Icons';

// ---------------------------------------------------------------------------
// User feedback preferences (Haptics active; sound system not shipped yet)
// ---------------------------------------------------------------------------

let hapticsEnabled = true;

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}
export function setHapticsEnabled(on: boolean): void {
  hapticsEnabled = on;
}

export function haptic(kind: 'light' | 'medium' | 'success' = 'light') {
  if (!hapticsEnabled) return;
  if (kind === 'success') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } else {
    void Haptics.impactAsync(
      kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    ).catch(() => {});
  }
}

/** Respects system Reduce Motion setting (disables bounce, pulse, scale & flight). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        if (active) setReduced(Boolean(val));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (val) => {
      setReduced(Boolean(val));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

// ---------------------------------------------------------------------------
// Button (51_astra_uiux.md states, 3 pt dark bevel, 70ms/110ms press feel)
// ---------------------------------------------------------------------------

export type ButtonVariant =
  | 'primary'
  | 'affordable'
  | 'gold'
  | 'diamond'
  | 'ghost'
  | 'boost'
  | 'success'
  | 'completed'
  | 'locked';

interface ButtonProps {
  label: string;
  sublabel?: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: ButtonVariant;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  /** Optional 0..1 internal turquoise progress fill (used inside "Üret" button). */
  fillRatio?: number;
  /** Shows upward arrow next to label (affordable upgrade state per 51). */
  showArrow?: boolean;
  /** First-minute single-target guidance focus highlight. */
  highlighted?: boolean;
  /** Disable automatic press haptic (used by economic actions that fire a single haptic on confirmed success). */
  noHaptic?: boolean;
  accessibilityLabel?: string;
}

function variantPalette(variant: ButtonVariant, disabled?: boolean, pressed?: boolean) {
  if (variant === 'completed') {
    return {
      bg: colors.mint,
      borderBottom: colors.success,
      border: colors.success,
      fg: colors.success,
      subFg: colors.success,
    };
  }
  if (variant === 'locked' || disabled) {
    return {
      bg: colors.disabled,
      borderBottom: colors.disabledDark,
      border: colors.border,
      fg: colors.disabledText,
      subFg: colors.disabledText,
    };
  }
  if (variant === 'ghost') {
    return {
      bg: pressed ? colors.surfaceAlt : colors.surface,
      borderBottom: colors.border,
      border: colors.outline,
      fg: colors.text,
      subFg: colors.textMuted,
    };
  }
  if (variant === 'affordable' || variant === 'gold') {
    return {
      bg: pressed ? colors.primaryDark : colors.gold,
      borderBottom: pressed ? colors.primaryDark : colors.goldDark,
      border: colors.outline,
      fg: pressed ? colors.onPrimary : colors.text,
      subFg: pressed ? colors.onPrimary : colors.text,
    };
  }
  if (variant === 'diamond') {
    return {
      bg: pressed ? colors.diamondDark : colors.diamond,
      borderBottom: colors.diamondDark,
      border: colors.diamondDark,
      fg: colors.onPrimary,
      subFg: colors.onPrimary,
    };
  }
  if (variant === 'success') {
    return {
      bg: pressed ? colors.successDark : colors.success,
      borderBottom: colors.successDark,
      border: colors.successDark,
      fg: colors.onPrimary,
      subFg: colors.onPrimary,
    };
  }
  // primary & boost -> petrol teal (#00746E), pressed -> primaryDark (#004E4B)
  return {
    bg: pressed ? colors.primaryDark : colors.primary,
    borderBottom: colors.primaryDark,
    border: colors.primaryDark,
    fg: colors.onPrimary,
    subFg: colors.onPrimary,
  };
}

export function Button({
  label,
  sublabel,
  onPress,
  disabled,
  variant = 'primary',
  style,
  compact,
  fillRatio,
  showArrow,
  highlighted,
  noHaptic,
  accessibilityLabel,
}: ButtonProps) {
  const reducedMotion = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const [anim] = useState(() => new Animated.Value(0));
  const isLocked = variant === 'locked';
  const isCompleted = variant === 'completed';
  const isDisabled = Boolean(disabled || isLocked || isCompleted);
  const pal = variantPalette(variant, isDisabled, pressed);

  const onPressIn = () => {
    if (isDisabled) return;
    setPressed(true);
    if (!reducedMotion) {
      Animated.timing(anim, { toValue: 1, duration: 70, useNativeDriver: true }).start();
    }
  };

  const onPressOut = () => {
    setPressed(false);
    if (!reducedMotion) {
      Animated.timing(anim, { toValue: 0, duration: 110, useNativeDriver: true }).start();
    }
  };

  const scale = reducedMotion
    ? 1
    : anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] });
  const translateY = reducedMotion
    ? 0
    : anim.interpolate({ inputRange: [0, 1], outputRange: [0, 2] });

  const pct =
    fillRatio !== undefined && Number.isFinite(fillRatio)
      ? Math.max(0, Math.min(1, fillRatio)) * 100
      : null;

  return (
    <Animated.View style={[{ transform: [{ scale }, { translateY }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? (sublabel ? `${label}, ${sublabel}` : label)}
        accessibilityState={{ disabled: isDisabled }}
        disabled={isDisabled}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onPress={() => {
          if (!noHaptic) haptic('light');
          onPress();
        }}
        style={[
          styles.btn,
          compact && styles.btnCompact,
          {
            backgroundColor: pal.bg,
            borderColor: highlighted ? colors.focus : pal.border,
            borderBottomColor: pal.borderBottom,
          },
          highlighted && styles.btnHighlight,
        ]}
      >
        {pct !== null && pct > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.fillOverlay,
              { width: `${pct}%`, backgroundColor: colors.turquoise },
            ]}
          />
        ) : null}
        <View style={styles.btnContent}>
          {isLocked ? <LockIcon size={13} color={pal.fg} /> : null}
          {isCompleted ? <CheckIcon size={14} color={pal.fg} /> : null}
          {showArrow && !isDisabled && !isCompleted ? <ArrowUpIcon size={13} color={pal.fg} /> : null}
          <Text
            style={[styles.btnLabel, compact && styles.btnLabelCompact, { color: pal.fg }]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
        {sublabel ? (
          <Text
            style={[styles.btnSub, { color: pal.subFg }]}
            numberOfLines={1}
          >
            {sublabel}
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ProgressBar({
  ratio,
  color = colors.gold,
  height = 6,
  glowing,
  trackColor,
}: {
  ratio: number;
  color?: string;
  height?: number;
  glowing?: boolean;
  trackColor?: string;
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0)) * 100;
  return (
    <View
      style={[
        styles.track,
        { height, borderRadius: height / 2 },
        trackColor ? { backgroundColor: trackColor } : null,
      ]}
    >
      <View
        style={{
          width: `${glowing ? 100 : pct}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: color,
          opacity: glowing ? 0.9 : 1,
        }}
      />
    </View>
  );
}

/** Modal card: width min(W-32, 400), max 85% H, r24, inner padding 20 (51). */
export function Sheet({
  visible,
  onClose,
  children,
  dismissable = true,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  dismissable?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(Math.max(280, width - 32), 400);
  const maxH = Math.round(height * 0.85);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismissable ? onClose : () => {}}>
      <Pressable style={styles.backdrop} onPress={dismissable ? onClose : undefined}>
        <Pressable
          style={[styles.sheet, { width: cardW, maxHeight: maxH }]}
          onPress={() => {}}
          accessibilityViewIsModal
        >
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * Single overlay bottom sheet placed above the live room (covering room + panel)
 * while keeping top Cash HUD and bottom TabBar visible and interactive (51).
 * Closes on backdrop tap, X button, hardware back button, or downward swipe on header.
 */
export function OverlayPage({
  title,
  onClose,
  maxHeight,
  children,
}: {
  title: string;
  onClose: () => void;
  maxHeight: number;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gs) => gs.dy > 10 && Math.abs(gs.dy) > Math.abs(gs.dx),
        onPanResponderRelease: (_, gs) => {
          if (gs.dy > 48 || gs.vy > 0.6) {
            haptic('light');
            onClose();
          }
        },
      }),
    [onClose],
  );

  return (
    <View style={styles.overlayRoot} accessibilityViewIsModal>
      <Pressable
        style={styles.overlayDim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Sayfayı kapat"
      />
      <View style={[styles.overlaySheet, { maxHeight }]}>
        <View {...panResponder.panHandlers}>
          <View style={styles.overlayHandleWrap}>
            <View style={styles.overlayHandle} />
          </View>
          <View style={styles.overlayHeader}>
            <Text style={styles.overlayTitle} numberOfLines={1}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kapat"
              onPress={() => {
                haptic('light');
                onClose();
              }}
              style={styles.overlayClose}
            >
              <CloseIcon size={18} color={colors.text} />
            </Pressable>
          </View>
        </View>
        <View style={styles.overlayBody}>{children}</View>
      </View>
    </View>
  );
}

export function Badge({ text, variant = 'gold' }: { text: string; variant?: 'gold' | 'primary' | 'copper' }) {
  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'copper'
        ? colors.copper
        : colors.gold;
  const fg = variant === 'gold' ? colors.text : colors.onPrimary;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    overflow: 'hidden',
  },
  btnCompact: { paddingVertical: 5, paddingHorizontal: 8, minHeight: 44 },
  btnHighlight: {
    borderWidth: 2.5,
    borderBottomWidth: 3.5,
  },
  fillOverlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    opacity: 0.45,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  btnLabel: { fontSize: 15, lineHeight: 19, fontWeight: '800' },
  btnLabelCompact: { fontSize: 13, lineHeight: 16 },
  btnSub: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '700',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    ...shadow,
  },
  track: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    width: '100%',
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.sheet,
    padding: 20,
    borderWidth: 1.5,
    borderColor: colors.outline,
    ...shadow,
  },
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
  },
  overlayDim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
  },
  overlaySheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: 2,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: colors.outline,
    overflow: 'hidden',
    flexShrink: 1,
    ...shadow,
  },
  overlayHandleWrap: { alignItems: 'center', paddingTop: 6 },
  overlayHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  overlayHeader: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  overlayTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, flex: 1 },
  overlayClose: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
  overlayBody: { flexShrink: 1 },
  badge: {
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.outline,
  },
  badgeText: { fontSize: 11, fontWeight: '800' },
});
