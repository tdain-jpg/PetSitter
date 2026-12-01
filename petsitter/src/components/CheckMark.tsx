import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { Icon } from './Icon';
import { COLORS } from '../constants';
import { DURATION, EASE_OUT, NATIVE_DRIVER, useReducedMotion } from '../lib/motion';

/**
 * The tick on a routine task: the single most repeated action in the app,
 * and the one the owner is waiting to see.
 *
 * It replaces two different stand-ins (a ✅/⬜ emoji pair on Today and a
 * ✓ glyph on the per-guide checklist), so both views now look and behave
 * the same.
 *
 * Checking fills the circle and the tick lands with a short scale-in that
 * settles, never overshoots. Unchecking is quicker than checking, because
 * undoing should not feel like an event. With reduced motion the tick
 * fades instead of scaling.
 */
export function CheckMark({ checked, size = 28 }: { checked: boolean; size?: number }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const first = useRef(true);

  useEffect(() => {
    // The first render shows the current state as-is: a list of
    // already-done tasks should not replay a tick on every one of them.
    if (first.current) {
      first.current = false;
      return;
    }
    Animated.timing(progress, {
      toValue: checked ? 1 : 0,
      duration: checked ? (reduced ? 120 : DURATION.state) : DURATION.feedback - 60,
      easing: EASE_OUT,
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [checked, reduced, progress]);

  const tickScale = reduced
    ? 1
    : progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: checked ? COLORS.primary : COLORS.borderDark,
        backgroundColor: COLORS.creamLight,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {/* The fill is its own layer so it can fade on the native driver;
          backgroundColor cannot animate there. */}
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: COLORS.primary,
          opacity: progress,
        }}
      />
      <Animated.View style={{ opacity: progress, transform: [{ scale: tickScale }] }}>
        <Icon name="check" size={size * 0.62} style={{ tintColor: COLORS.white }} />
      </Animated.View>
    </View>
  );
}
