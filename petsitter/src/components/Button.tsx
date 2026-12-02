import { Text, ActivityIndicator, Pressable, View } from 'react-native';
import { COLORS } from '../constants';
import { Icon, type IconName } from './Icon';
import { Chevron } from './Chevron';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  /**
   * A second line under the title, saying what the button is FOR.
   *
   * Deliberately not a tooltip. This ships as a PWA, so most taps come from a
   * phone where hover does not exist — a hover-only explanation is an
   * explanation most users never see. It also joins the accessible name, so a
   * screen reader hears the purpose rather than just the label.
   */
  subtitle?: string;
  /**
   * A brand icon before the title. Replaces the emoji that used to be typed
   * into titles ("✨ See Plus"), which rendered differently on every device
   * and ignored the commissioned icon set.
   *
   * The icons are two-tone navy and teal, so on a filled button they sit on
   * a small cream disc; on an outline button they sit on the page as-is.
   */
  icon?: IconName;
  /** A drawn back chevron before the title, for Back-style buttons. */
  back?: boolean;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  subtitle,
  icon,
  back = false,
}: ButtonProps) {
  const isDisabled = disabled || loading;

  const bgColor = {
    primary: COLORS.primary,
    secondary: COLORS.secondary,
    outline: 'transparent',
    danger: COLORS.error,
  }[variant];

  const textColor = variant === 'outline' ? COLORS.primaryDark : COLORS.white;
  const borderColor = variant === 'outline' ? COLORS.primary : variant === 'danger' ? COLORS.error : COLORS.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      // Pressed and hovered states. A tap used to change nothing until the
      // next screen arrived, which on a slow connection reads as a missed
      // tap. Pressed dims and settles the button a touch; hover (web, mouse
      // only) tints it. No movement beyond a 2% scale, so nothing near it
      // shifts. hovered comes from react-native-web; native ignores it.
      style={(state: any) => ({
        backgroundColor:
          state.hovered && !isDisabled && variant === 'outline' ? COLORS.primary50 : bgColor,
        transform: [{ scale: state.pressed && !isDisabled ? 0.98 : 1 }],
        paddingVertical: 12,
        paddingHorizontal: 24,
        // 12 + 12 + a 19px line box lands on 43 — one pixel under every
        // accessible-tap-target guideline there is, on EVERY button in the app.
        // A floor is the fix rather than more padding, because padding stops
        // being right the moment the text scales.
        minHeight: 44,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: isDisabled ? 0.5 : state.pressed ? 0.85 : state.hovered && variant !== 'outline' ? 0.92 : 1,
        borderWidth: variant === 'outline' ? 2 : 0,
        borderColor: borderColor,
      })}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {back ? <Chevron color={textColor} /> : null}
            {icon ? (
              variant === 'outline' ? (
                <Icon name={icon} size={22} />
              ) : (
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: COLORS.creamLight,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name={icon} size={19} />
                </View>
              )
            ) : null}
            <Text style={{ color: textColor, fontSize: 16, fontWeight: '600' }}>{title}</Text>
          </View>
          {subtitle ? (
            <Text
              style={{ color: textColor, fontSize: 12, opacity: 0.85, marginTop: 2, textAlign: 'center' }}
            >
              {subtitle}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}
