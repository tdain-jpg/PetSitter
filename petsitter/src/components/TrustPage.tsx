import type { ReactNode } from 'react';
import { safeGoBack } from '../lib/goBack';
import { View, Text, Pressable, ScrollView, Image } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenContainer } from './ScreenContainer';
import { Button } from './Button';

// @ts-ignore
const logo = require('../../assets/logo.png');
// @ts-ignore
const wordmark = require('../../assets/wordmark.png');
import { formatDate } from '../lib/dates';
import { useAuth } from '../contexts/AuthContext';
import type { RootStackParamList } from '../navigation/types';

/**
 * Shared chrome for the four public trust pages (About, Privacy, Terms,
 * Refund).
 *
 * They are ordinary reading screens, but they carry two constraints the rest
 * of the app does not:
 *
 *  1. They must render for a signed-OUT visitor who arrived by typing the URL,
 *     because Stripe's reviewer has no login. So "go back" cannot be assumed —
 *     see goHome below.
 *  2. Each of them cross-links to the other three. Someone checking whether a
 *     $5 charge is safe reads all four, and making them hunt through the
 *     footer of a marketing page between each one is a bad way to earn trust.
 *
 * Imported directly rather than through components/index.ts: DataContext pulls
 * SessionExpiredNotice out of this folder, and routing that through the barrel
 * (which re-exports JourneyCards, a useData consumer) would close an import
 * cycle.
 */

type TrustRoute = 'About' | 'FAQ' | 'Privacy' | 'Terms' | 'Refund';

// Insertion order is the order the cross-links render in.
const PAGE_LABELS: Record<TrustRoute, string> = {
  About: 'About Us',
  FAQ: 'Q & A',
  Privacy: 'Privacy',
  Terms: 'Terms',
  Refund: 'Refunds',
};

// Policy dates read better spelled out than in the app's default weekday-first
// format: "August 15, 2026", not "Fri, Aug 15, 2026".
const LAST_UPDATED_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
};

interface TrustPageProps {
  /** Which page this is — excluded from its own cross-link row. */
  route: TrustRoute;
  title: string;
  /** Lead paragraph under the title. */
  intro?: string;
  /** 'YYYY-MM-DD' — the day this page's wording last changed. */
  lastUpdated: string;
  children: ReactNode;
}

export function TrustPage({ route, title, intro, lastUpdated, children }: TrustPageProps) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isAuthenticated } = useAuth();
  const canGoBack = navigation.canGoBack();

  // A visitor who typed /privacy has nothing to go back TO, and a dead-end is
  // exactly the wrong impression for a page whose job is reassurance. Send
  // them into the app instead: the signed-out stack opens on the marketing
  // page, the signed-in one on their dashboard.
  const goHome = () => {
    if (isAuthenticated) navigation.navigate('Main');
    else navigation.navigate('Auth');
  };

  // The one action these pages lead to. A signed-out reader who came to
  // check the refund policy or the price is deciding whether to sign up, so
  // the door is in the header and again at the end, instead of only a
  // "back" link that went nowhere for anyone who arrived by URL.
  const startFree = () => {
    if (isAuthenticated) navigation.navigate('Main');
    else (navigation as any).navigate('Auth', { screen: 'SignUp' });
  };

  const otherPages = (Object.keys(PAGE_LABELS) as TrustRoute[]).filter((r) => r !== route);

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />
      {/* The same slim header as the home page: the logo goes home, and the
          one action sits on the right. */}
      <View className="px-4 pt-8 pb-2 bg-cream-50 border-b border-cream-300">
        <ScreenContainer variant="content" className="flex-row items-center justify-between">
          <Pressable
            onPress={goHome}
            accessibilityRole="link"
            accessibilityLabel="Pawstructions home"
            className="flex-row items-center"
            style={{ minHeight: 44 }}
          >
            <Image source={logo} style={{ width: 36, height: 36, marginRight: 6 }} resizeMode="contain" />
            <Image source={wordmark} style={{ width: 122, height: 25 }} resizeMode="contain" />
          </Pressable>
          <View style={{ minWidth: 120 }}>
            <Button
              title={isAuthenticated ? 'Open the app' : 'Start free'}
              onPress={startFree}
              variant="secondary"
            />
          </View>
        </ScreenContainer>
      </View>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingTop: 20 }}>
        <ScreenContainer variant="content">
          {canGoBack && (
            <Pressable
              onPress={() => safeGoBack(navigation)}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              className="py-2 mb-2 self-start"
            >
              <Text className="text-secondary-600 text-sm">← Back</Text>
            </Pressable>
          )}

          <Text accessibilityRole="header" aria-level={1} className="text-3xl font-bold text-secondary-600 mb-1">
            {title}
          </Text>
          {/* tan-500 measured about 4:1 on cream-200; brown-600 clears 4.5 */}
          <Text className="text-brown-600 text-sm mb-4">
            Last updated {formatDate(lastUpdated, LAST_UPDATED_FORMAT)}
          </Text>

          {intro ? <Text className="text-brown-700 leading-6 mb-6">{intro}</Text> : null}

          {children}

          {/* The end of every trust page: whoever read this far has the
              answer they came for, so offer the next step once more. */}
          {!isAuthenticated ? (
            <View className="bg-cream-50 border border-cream-300 rounded-2xl px-5 py-6 mt-2 mb-6 items-center">
              <Text accessibilityRole="header" aria-level={2} className="text-xl font-bold text-secondary-600 text-center">
                Free for pet owners
              </Text>
              <Text className="text-brown-700 text-center leading-6 mt-1 mb-4">
                Write your pets&apos; care down once and share it with your sitter by link or PDF.
              </Text>
              <View className="w-full" style={{ maxWidth: 320 }}>
                <Button title="Start free" onPress={startFree} variant="secondary" />
              </View>
            </View>
          ) : null}

          {/* Cross-links + a way home, on every page. */}
          <View className="border-t border-tan-200 mt-2 pt-5 pb-8">
            <View className="flex-row flex-wrap items-center">
              {otherPages.map((page) => (
                <Pressable
                  key={page}
                  onPress={() => navigation.navigate(page)}
                  accessibilityRole="button"
                  accessibilityLabel={`Read ${PAGE_LABELS[page]}`}
                  hitSlop={8}
                  style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}
                  className="mr-4 mb-2"
                >
                  <Text className="text-primary-600 text-sm font-semibold">
                    {PAGE_LABELS[page]}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={goHome}
                accessibilityRole="button"
                accessibilityLabel="Back to Pawstructions"
                hitSlop={8}
                style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}
                className="mr-4 mb-2"
              >
                <Text className="text-primary-600 text-sm font-semibold">
                  Back to Pawstructions
                </Text>
              </Pressable>
            </View>
            <Text className="text-brown-600 text-xs mt-1">© 2026 Pawstructions</Text>
          </View>
        </ScreenContainer>
      </ScrollView>
    </View>
  );
}

/** A titled block of prose. */
export function TrustSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View className="mb-6">
      <Text accessibilityRole="header" aria-level={2} className="text-xl font-bold text-secondary-600 mb-2">
        {heading}
      </Text>
      {children}
    </View>
  );
}

/** A paragraph inside a TrustSection. */
export function TrustText({ children }: { children: ReactNode }) {
  return <Text className="text-brown-700 leading-6 mb-3">{children}</Text>;
}

/** A bullet inside a TrustSection. */
export function TrustBullet({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row mb-2">
      <Text className="text-primary-500 mr-2 leading-6">•</Text>
      <Text className="flex-1 text-brown-700 leading-6">{children}</Text>
    </View>
  );
}
