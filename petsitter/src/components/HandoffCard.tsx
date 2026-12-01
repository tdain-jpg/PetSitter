import { useEffect, useRef, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import { CheckMark } from './CheckMark';
import { COLORS } from '../constants';
import { DURATION, EASE_OUT, NATIVE_DRIVER, useReducedMotion } from '../lib/motion';

/**
 * The home page's one authored moment.
 *
 * The hero shows Maya handing Priya the keys. This card is the other half of
 * that hand-off: Biscuit's day, arriving on the picture and ticking itself
 * off, which is the whole product in two seconds. Card slides in from the
 * headline side, then the three tasks tick one after another, using the same
 * tick the app uses. It plays once per visit and then holds still.
 *
 * With reduced motion the card is simply there, all three tasks done.
 * Decorative for screen readers: the headline already says what it shows.
 */
const ROWS = ['Breakfast, 7:30 AM', 'Morning walk', 'Evening meds'];

export function HandoffCard({ compact = false }: { compact?: boolean }) {
  const reduced = useReducedMotion();
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const [ticked, setTicked] = useState(reduced ? ROWS.length : 0);

  useEffect(() => {
    if (reduced) {
      enter.setValue(1);
      setTicked(ROWS.length);
      return;
    }
    const slide = Animated.timing(enter, {
      toValue: 1,
      duration: DURATION.arrival + 120,
      delay: 450,
      easing: EASE_OUT,
      useNativeDriver: NATIVE_DRIVER,
    });
    slide.start();
    const timers = ROWS.map((_, i) => setTimeout(() => setTicked(i + 1), 1250 + i * 330));
    return () => {
      slide.stop();
      timers.forEach(clearTimeout);
    };
  }, [reduced, enter]);

  const slideX = enter.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] });

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        opacity: enter,
        transform: [{ translateX: slideX }],
        width: compact ? 196 : 228,
        backgroundColor: COLORS.creamLight,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: COLORS.border,
        paddingHorizontal: 14,
        paddingVertical: 12,
        shadowColor: COLORS.secondary,
        shadowOpacity: 0.14,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
      }}
    >
      <Text className="font-bold text-secondary-600" style={{ fontSize: 15, marginBottom: 6 }}>
        Biscuit&apos;s day
      </Text>
      {ROWS.map((row, i) => {
        const done = i < ticked;
        return (
          <View key={row} className="flex-row items-center" style={{ gap: 8, paddingVertical: 3 }}>
            <CheckMark checked={done} size={20} />
            <Text
              style={{
                fontSize: 14,
                color: done ? COLORS.textLight : COLORS.text,
                textDecorationLine: done ? 'line-through' : 'none',
              }}
            >
              {row}
            </Text>
          </View>
        );
      })}
    </Animated.View>
  );
}
