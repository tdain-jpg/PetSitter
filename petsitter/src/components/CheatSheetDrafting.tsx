import { useEffect, useRef } from 'react';
import { Animated, Text, View } from 'react-native';
import { Card } from './Card';
import { COLORS } from '../constants';
import { EASE_OUT, NATIVE_DRIVER, useReducedMotion } from '../lib/motion';

/**
 * What the cheat-sheet screen shows while the AI writes.
 *
 * It used to be a spinner inside a button that said "Generating...", for a
 * wait long enough to wonder whether anything was happening. This is a
 * blank sheet of paper being written: a heading line, then body lines that
 * draw in from the left one after another, then the page clears and starts
 * again. It says what is being made and that the work is moving, without
 * pretending to know how far along it is.
 *
 * Lines grow with scaleX from their left edge, so nothing reflows. With
 * reduced motion the lines sit still and the page breathes in opacity.
 */

// Widths of the pretend lines, as fractions of the page. Two short headings
// with body lines under each, like the real sheet.
const LINES: { w: number; heading?: boolean }[] = [
  { w: 0.45, heading: true },
  { w: 0.92 },
  { w: 0.84 },
  { w: 0.6 },
  { w: 0.38, heading: true },
  { w: 0.88 },
  { w: 0.72 },
];

const PER_LINE = 520; // ms each line takes to draw
const HOLD = 900; // ms the finished page holds before it clears

export function CheatSheetDrafting() {
  const reduced = useReducedMotion();
  const lines = useRef(LINES.map(() => new Animated.Value(0))).current;
  const page = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduced) {
      lines.forEach((l) => l.setValue(1));
      const breathe = Animated.loop(
        Animated.sequence([
          Animated.timing(page, { toValue: 0.55, duration: 1200, useNativeDriver: NATIVE_DRIVER }),
          Animated.timing(page, { toValue: 1, duration: 1200, useNativeDriver: NATIVE_DRIVER }),
        ])
      );
      breathe.start();
      return () => breathe.stop();
    }

    page.setValue(1);
    const write = Animated.loop(
      Animated.sequence([
        Animated.sequence(
          lines.map((l) =>
            Animated.timing(l, {
              toValue: 1,
              duration: PER_LINE,
              easing: EASE_OUT,
              useNativeDriver: NATIVE_DRIVER,
            })
          )
        ),
        Animated.delay(HOLD),
        Animated.timing(page, { toValue: 0, duration: 300, useNativeDriver: NATIVE_DRIVER }),
        // Reset out of sight, then bring the empty page back.
        Animated.parallel(
          lines.map((l) => Animated.timing(l, { toValue: 0, duration: 0, useNativeDriver: NATIVE_DRIVER }))
        ),
        Animated.timing(page, { toValue: 1, duration: 200, useNativeDriver: NATIVE_DRIVER }),
      ])
    );
    write.start();
    return () => write.stop();
  }, [reduced, lines, page]);

  return (
    <Card className="mb-4">
      <View accessibilityLiveRegion="polite" aria-live="polite">
        <Text className="text-lg font-bold text-secondary-600 text-center">Writing your cheat sheet</Text>
        <Text className="text-brown-700 text-center mt-1 mb-5">
          Reading your guide and putting the essentials on one page.
        </Text>
      </View>
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          opacity: page,
          alignSelf: 'center',
          width: '100%',
          maxWidth: 420,
          backgroundColor: COLORS.white,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: COLORS.borderDark,
          paddingHorizontal: 24,
          paddingVertical: 22,
          // A sheet resting on the card: soft offset shadow, not a halo.
          shadowColor: COLORS.secondary,
          shadowOpacity: 0.08,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
        }}
      >
        {LINES.map((line, i) => (
          <View
            key={i}
            style={{
              width: `${line.w * 100}%`,
              height: line.heading ? 12 : 8,
              marginTop: line.heading && i > 0 ? 18 : i === 0 ? 0 : 10,
              borderRadius: 4,
              overflow: 'hidden',
            }}
          >
            <Animated.View
              style={{
                flex: 1,
                backgroundColor: line.heading ? COLORS.secondary : COLORS.borderDark,
                borderRadius: 4,
                transformOrigin: 'left',
                transform: [{ scaleX: lines[i] }],
              }}
            />
          </View>
        ))}
      </Animated.View>
    </Card>
  );
}
