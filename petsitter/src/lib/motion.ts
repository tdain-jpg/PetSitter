import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing, Platform } from 'react-native';

/**
 * Shared motion rules for the app.
 *
 * Motion here has one job: confirming that something the user did, or
 * something their sitter did, actually happened. Nothing animates for show.
 *
 * Every animation reads useReducedMotion() and, when the person has asked
 * their device for less motion, swaps movement and scaling for a short
 * fade. The fade stays: a tick that silently appears is still feedback,
 * one that silently does nothing is not.
 */

/** Confident arrival: fast start, long soft landing. No bounce. */
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

export const DURATION = {
  /** Acknowledging a tap. */
  feedback: 180,
  /** A state change on screen. */
  state: 260,
  /** Something new arriving (a check-in, the all-done card). */
  arrival: 420,
} as const;

/**
 * Web reads the CSS media query directly: react-native-web's
 * AccessibilityInfo answers it too, but only once, and a person who flips
 * the setting mid-session should not need a reload.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => setReduced(query.matches);
      query.addEventListener?.('change', onChange);
      return () => query.removeEventListener?.('change', onChange);
    }
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) setReduced(v);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return reduced;
}

/** Native drivers do not exist on web; asking for one there only logs a warning. */
export const NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * A value that holds for a moment and then clears: the "Copied" state on a
 * copy button. Feedback belongs on the control that was pressed, not in a
 * dialog that has to be dismissed before the person can paste.
 *
 * flash(key) sets it; it clears after `ms`. Flashing a different key moves
 * the state to that control and starts its own clock. Screen readers hear `announcement` because a changed label alone
 * is not reliably read out.
 */
export function useFlash<T>(ms = 2000) {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (value === null) return;
    const t = setTimeout(() => setValue(null), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  const flash = (next: T, announcement?: string) => {
    setValue(next);
    if (announcement) AccessibilityInfo.announceForAccessibility(announcement);
  };
  return [value, flash] as const;
}
