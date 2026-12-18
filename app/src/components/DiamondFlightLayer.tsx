/**
 * Renders a single 320 ms diamond flight from the Quest banner to the HUD diamond icon
 * after a confirmed `claimQuest()` success (66_astra_neon1_denetim.md §4.2).
 * Visual-only, pointerEvents="none", disabled under Reduce Motion.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { DiamondIcon } from './Icons';
import { useReducedMotion } from './ui';
import { subscribeDiamondFlight, type DiamondFlightEvent } from './uiEvents';

interface ActiveFlight {
  id: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
}

const ICON_SIZE = 22;
const FLIGHT_MS = 320;

export function DiamondFlightLayer() {
  const reducedMotion = useReducedMotion();
  const [flight, setFlight] = useState<ActiveFlight | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const seqRef = useRef(0);

  useEffect(() => {
    return subscribeDiamondFlight((ev: DiamondFlightEvent) => {
      if (reducedMotion) return;
      const startX = ev.from.x + ev.from.width * 0.5 - ICON_SIZE / 2;
      const startY = ev.from.y + ev.from.height * 0.5 - ICON_SIZE / 2;
      const endX = ev.to.x + ev.to.width * 0.5 - ICON_SIZE / 2;
      const endY = ev.to.y + ev.to.height * 0.5 - ICON_SIZE / 2;
      const id = ++seqRef.current;

      progress.stopAnimation();
      progress.setValue(0);
      setFlight({ id, startX, startY, dx: endX - startX, dy: endY - startY });

      Animated.timing(progress, {
        toValue: 1,
        duration: FLIGHT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && seqRef.current === id) {
          setFlight(null);
        }
      });
    });
  }, [progress, reducedMotion]);

  if (!flight || reducedMotion) return null;

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, flight.dx],
  });
  const translateY = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, flight.dy * 0.5 - 14, flight.dy],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.25, 0.85, 1],
    outputRange: [0.85, 1.15, 1.0, 0.8],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.8, 1],
    outputRange: [1, 1, 0],
  });

  return (
    <View style={styles.layer} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={[
          styles.icon,
          {
            left: flight.startX,
            top: flight.startY,
            opacity,
            transform: [{ translateX }, { translateY }, { scale }],
          },
        ]}
      >
        <DiamondIcon size={ICON_SIZE} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
  },
  icon: {
    position: 'absolute',
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
