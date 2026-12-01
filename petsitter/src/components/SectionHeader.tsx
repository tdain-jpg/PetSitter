import { View, Text, Pressable, Animated } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { DURATION, EASE_OUT, NATIVE_DRIVER, useReducedMotion } from '../lib/motion';
import { COLORS } from '../constants';
import { Icon, type IconName } from './Icon';
import type { ReactNode } from 'react';

interface SectionHeaderProps {
  title: string;
  /** A brand icon beside the title (emoji are no longer accepted here). */
  icon?: IconName;
  children: ReactNode;
  defaultExpanded?: boolean;
  rightAction?: {
    label: string;
    onPress: () => void;
    /** Spoken name when the visible label alone is ambiguous ("Edit"). */
    accessibilityLabel?: string;
  };
}

export function SectionHeader({
  title,
  icon,
  children,
  defaultExpanded = true,
  rightAction,
}: SectionHeaderProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const reduced = useReducedMotion();
  // 0 = closed, 1 = open. Drives the chevron's turn and the body's fade-in,
  // so opening a section reads as unfolding rather than content popping in.
  // Height is not animated: measuring it costs a layout pass per frame on
  // web, and the fade carries the change on its own.
  const open = useRef(new Animated.Value(defaultExpanded ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(open, {
      toValue: expanded ? 1 : 0,
      duration: reduced ? 0 : expanded ? DURATION.state : DURATION.feedback,
      easing: EASE_OUT,
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [expanded, reduced, open]);
  const turn = open.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });

  return (
    <View className="bg-cream-50 rounded-xl mb-4 shadow-sm border border-tan-200 overflow-hidden">
      <View
        className={`flex-row justify-between items-center ${
          expanded ? 'border-b border-tan-200' : ''
        }`}
      >
        <Pressable
          onPress={() => setExpanded(!expanded)}
          accessibilityRole="button"
          accessibilityLabel={`${title} section`}
          accessibilityState={{ expanded }}
          className="flex-1 flex-row items-center gap-2 p-4"
        >
          <Animated.Text
            style={{
              transform: [{ rotate: turn }],
              color: COLORS.secondary,
              fontSize: 18,
              width: 12,
              textAlign: 'center',
            }}
          >
            ›
          </Animated.Text>
          {icon ? <Icon name={icon} size={22} /> : null}
          <Text className="text-base font-semibold text-brown-800">{title}</Text>
        </Pressable>
        {rightAction && (
          <Pressable
            onPress={rightAction.onPress}
            accessibilityRole="button"
            accessibilityLabel={rightAction.accessibilityLabel ?? rightAction.label}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{ minHeight: 44 }}
            className="bg-primary-50 px-3 rounded mr-4 justify-center"
          >
            <Text className="text-primary-600 text-xs">{rightAction.label}</Text>
          </Pressable>
        )}
      </View>
      {expanded ? (
        <Animated.View
          className="p-4"
          style={{
            opacity: open,
            transform: reduced ? [] : [{ translateY: open.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] }) }],
          }}
        >
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}
