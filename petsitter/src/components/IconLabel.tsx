import { Text, View } from 'react-native';
import { Icon, type IconName } from './Icon';

/**
 * A line of text led by a brand icon: "📍 Garage shelf" becomes the pin icon
 * and the words. One component so the gap and alignment are the same
 * everywhere the emoji used to sit in front of a label.
 *
 * `className` styles the text; `wrapClassName` takes the margins and
 * alignment that used to sit on the Text, so spacing is unchanged.
 */
export function IconLabel({
  icon,
  size = 20,
  className = '',
  wrapClassName = '',
  center = false,
  children,
}: {
  icon: IconName;
  size?: number;
  className?: string;
  wrapClassName?: string;
  center?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View
      className={`flex-row items-center ${center ? 'justify-center' : ''} ${wrapClassName}`}
      style={{ gap: Math.round(size * 0.4) }}
    >
      <Icon name={icon} size={size} />
      <Text className={center ? `${className}` : `flex-shrink ${className}`}>{children}</Text>
    </View>
  );
}
