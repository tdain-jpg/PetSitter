import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ScreenContainer } from './ScreenContainer';
import { useAuth } from '../contexts/AuthContext';

/**
 * The one footer for every public page the app draws (home, About, Q&A,
 * Privacy, Terms, Refunds), matching the blog's footer in build-site.js
 * (FOOTER): the same links in the same order, the same contact line.
 *
 * Before this the home page, the trust pages and the blog each had their
 * own list, labelled and ordered differently, so moving between them felt
 * like crossing into another site.
 *
 * Imported directly, not through components/index.ts, for the same reason
 * PublicHeader is (the barrel re-exports useData consumers).
 */
const LINKS = [
  { route: 'Home', label: 'Home' },
  { route: 'Blog', label: 'Blog' },
  { route: 'About', label: 'About Us' },
  { route: 'FAQ', label: 'Q&A' },
  { route: 'Privacy', label: 'Privacy' },
  { route: 'Terms', label: 'Terms' },
  { route: 'Refund', label: 'Refunds' },
  { route: 'Install', label: 'Install the app' },
] as const;

const SUPPORT = 'support@pawstructions.com';

export function PublicFooter({ current }: { current?: string }) {
  const navigation = useNavigation<any>();
  const { isAuthenticated } = useAuth();

  const open = (route: string) => {
    if (route === 'Blog') {
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.assign('/blog/');
      else void Linking.openURL('https://pawstructions.com/blog/').catch(() => {});
    } else if (route === 'Home') {
      navigation.navigate(isAuthenticated ? 'Main' : 'Auth');
    } else {
      navigation.navigate(route);
    }
  };

  return (
    <View className="border-t border-tan-200 bg-cream-100 px-4 pt-5 pb-8">
      <ScreenContainer variant="wide">
        {/* flex-wrap: eight links do not fit one line on a phone. */}
        <View className="flex-row flex-wrap items-center" style={{ marginLeft: -8 }}>
          {LINKS.filter((l) => l.route !== current).map((link) => (
            <Pressable
              key={link.route}
              onPress={() => open(link.route)}
              accessibilityRole="link"
              hitSlop={4}
              style={{ minHeight: 44, justifyContent: 'center' }}
              className="px-2"
            >
              <Text className="text-primary-600 text-sm font-semibold">{link.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text className="text-brown-600 text-sm mt-2 leading-6">
          Pawstructions: everything anyone needs to know to care for your pet while you're away.
          Questions:{' '}
          <Text
            accessibilityRole="link"
            onPress={() => Linking.openURL(`mailto:${SUPPORT}?subject=Pawstructions`).catch(() => {})}
            className="text-primary-600 font-semibold"
          >
            {SUPPORT}
          </Text>
        </Text>
        <Text className="text-brown-600 text-xs mt-2">© 2026 Pawstructions</Text>
      </ScreenContainer>
    </View>
  );
}
