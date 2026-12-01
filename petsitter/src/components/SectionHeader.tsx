import { View, Text, Pressable } from 'react-native';
import { useState } from 'react';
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
          <Text
            style={{
              transform: [{ rotate: expanded ? '90deg' : '0deg' }],
              color: COLORS.tanLight,
            }}
          >
            ›
          </Text>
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
      {expanded && <View className="p-4">{children}</View>}
    </View>
  );
}
