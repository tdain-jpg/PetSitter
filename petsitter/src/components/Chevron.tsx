import { View } from 'react-native';

/**
 * A drawn chevron for Back and the day arrows.
 *
 * These used to be typed characters ("← Back"), which take the font's arrow:
 * a different shape and weight on every device, sitting on the text baseline
 * rather than centred, and thin beside the brand's semibold labels. Two
 * borders of a small rotated square give one consistent mark in the label's
 * own colour.
 */
export function Chevron({
  direction = 'left',
  color,
  size = 9,
}: {
  direction?: 'left' | 'right';
  color: string;
  size?: number;
}) {
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        borderRadius: 1,
        transform: [{ rotate: direction === 'left' ? '45deg' : '-135deg' }],
        // Rotation pulls the visual centre toward the point; nudge it back.
        marginLeft: direction === 'left' ? size * 0.3 : 0,
        marginRight: direction === 'right' ? size * 0.3 : 0,
      }}
    />
  );
}
