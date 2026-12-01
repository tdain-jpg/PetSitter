import { Image, Linking, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ScreenContainer } from './ScreenContainer';
import { Button } from './Button';
import { useAuth } from '../contexts/AuthContext';

// @ts-ignore
const logo = require('../../assets/logo.png');
// @ts-ignore
const wordmark = require('../../assets/wordmark.png');

/**
 * The one header for every public page the app draws: the home page, the
 * trust pages (About, Q&A, Privacy, Terms, Refunds) and Install.
 *
 * It mirrors the blog's header (build-site.js HEADER): logo home, Blog, Q&A,
 * one action. Before this the blog and the app-drawn pages were two different
 * sites, and nothing app-drawn linked to the blog at all.
 *
 * Imported directly rather than through components/index.ts for the same
 * reason TrustPage is: the barrel re-exports useData consumers, and
 * DataContext imports from this folder.
 */
export function PublicHeader({ action }: { action: 'signin' | 'start' }) {
  const navigation = useNavigation<any>();
  const { isAuthenticated } = useAuth();
  const { width } = useWindowDimensions();
  // Logo + Blog + Q&A + a button does not fit a 375px phone; Q&A gives way
  // first (it is also in every footer).
  const showQA = width >= 480;

  const goHome = () => navigation.navigate(isAuthenticated ? 'Main' : 'Auth');
  const openBlog = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.assign('/blog/');
    else void Linking.openURL('https://pawstructions.com/blog/').catch(() => {});
  };
  const startFree = () => {
    if (isAuthenticated) navigation.navigate('Main');
    else navigation.navigate('Auth', { screen: 'SignUp' });
  };

  return (
    <View className="px-4 pt-8 pb-2 bg-cream-50 border-b border-cream-300">
      <ScreenContainer variant="wide" className="flex-row items-center justify-between">
        <Pressable
          onPress={goHome}
          accessibilityRole="link"
          accessibilityLabel="Pawstructions home"
          className="flex-row items-center"
          style={{ minHeight: 44 }}
        >
          <Image source={logo} style={{ width: 36, height: 36, marginRight: 6 }} resizeMode="contain" />
          <Image source={wordmark} style={{ width: 112, height: 23 }} resizeMode="contain" />
        </Pressable>

        <View className="flex-row items-center" style={{ gap: 4 }}>
          <NavLink label="Blog" onPress={openBlog} />
          {showQA ? <NavLink label="Q&A" onPress={() => navigation.navigate('FAQ')} /> : null}
          {action === 'signin' ? (
            <Pressable
              onPress={() => navigation.navigate('Login')}
              accessibilityRole="button"
              // Returning users and the QA scripts both find this by name.
              accessibilityLabel="Sign in to existing account"
              style={{ minHeight: 44 }}
              className="px-3 justify-center"
            >
              <Text className="text-base font-semibold text-secondary-600">Sign In</Text>
            </Pressable>
          ) : (
            <View style={{ marginLeft: 4 }}>
              <Button title={isAuthenticated ? 'Open the app' : 'Start free'} onPress={startFree} variant="secondary" />
            </View>
          )}
        </View>
      </ScreenContainer>
    </View>
  );
}

function NavLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={{ minHeight: 44 }}
      className="px-2 justify-center"
    >
      <Text className="text-base font-semibold text-secondary-600">{label}</Text>
    </Pressable>
  );
}
