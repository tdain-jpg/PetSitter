import { View, Text, ScrollView, Image, Pressable, Linking, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Button, ScreenContainer } from '../components';
import { Icon, type IconName } from '../components/Icon';
import { HandoffCard } from '../components/HandoffCard';
import { COLORS } from '../constants';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../navigation/types';

// @ts-ignore
const logo = require('../../assets/logo.png');
// @ts-ignore
const wordmark = require('../../assets/wordmark.png');
// The cast's hand-off scene: Maya gives Priya the keys while Biscuit waits.
// Colour-matched to cream-200 so its empty left side reads as page, not photo.
// @ts-ignore
const heroArt = require('../../assets/hero-handoff.jpg');
const HERO_RATIO = 1344 / 768;

type Props = NativeStackScreenProps<AuthStackParamList, 'Landing'>;

// Three outcomes instead of nine feature cards. Every fact the old cards
// carried is still here, grouped by what the owner gets: it is written once,
// it reaches the sitter however suits them, and the owner can see it is done.
// The sitter side has its own section further down.
const OUTCOMES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'guide',
    title: 'Write it down once',
    body: 'A profile for every pet, with feeding, medications, vet details and a photo your sitter will recognize. Save your address, contacts and door codes once and every new trip guide starts with them filled in. Invite a partner or housemate to keep it all up to date with you.',
  },
  {
    icon: 'share-link',
    title: 'Hand it over any way',
    body: 'Send your sitter a read-only link they can open without an account, or the whole guide as a PDF. Every guide also gets a one-page cheat sheet for the fridge, written by AI from your guide, free with a PREVIEW watermark. Plus removes it.',
  },
  {
    icon: 'check',
    title: 'Know it got done',
    body: 'Your sitter ticks off each feeding, walk and medication as they go, and you can see it from wherever you are, without sending the "everything ok?" text.',
  },
];

// Public pages every visitor can reach without signing in. They live on the
// ROOT stack — see RootNavigator — because Stripe's reviewer reads them
// without an account, and because a footer that demands a login to explain
// your refund policy is not a footer anyone trusts.
const FOOTER_LINKS = [
  { route: 'About', label: 'About Us' },
  { route: 'FAQ', label: 'Q&A' },
  { route: 'Privacy', label: 'Privacy' },
  { route: 'Terms', label: 'Terms' },
  { route: 'Refund', label: 'Refunds' },
  { route: 'Install', label: 'Install the app' },
] as const;

function Outcome({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <View className="flex-row items-start" style={{ gap: 16 }}>
      <View className="w-14 h-14 rounded-2xl items-center justify-center bg-cream-50 border border-cream-300">
        <Icon name={icon} size={36} />
      </View>
      <View className="flex-1">
        <Text accessibilityRole="header" aria-level={2} className="text-xl font-bold text-secondary-600 mb-1">{title}</Text>
        <Text className="text-brown-700 text-base leading-6">{body}</Text>
      </View>
    </View>
  );
}

export function LandingScreen({ navigation }: Props) {
  // The footer targets sit on the ROOT stack, so they are absent from
  // AuthStackParamList. React Navigation resolves an unhandled route name on
  // the parent navigator at runtime; the cast only satisfies the child stack's
  // typing, which cannot see its parent's routes.
  const openRootScreen = (name: string) => {
    (navigation as any).navigate(name);
  };

  const navigateToLogin = () => {
    navigation.navigate('Login');
  };

  const navigateToSignUp = () => {
    navigation.navigate('SignUp');
  };

  // One breakpoint: side by side once the art has room to sit beside the
  // headline, stacked below that.
  const { width } = useWindowDimensions();
  const wide = width >= 860;

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      {/* Header: the logo lives here now, at header size, instead of being the
          hero. Sign In keeps its accessibility label; returning users and the
          QA scripts both find it by that name. */}
      <View className="px-4 py-2 bg-cream-50 border-b border-cream-300">
        <ScreenContainer variant="wide" className="flex-row items-center justify-between">
          <View className="flex-row items-center">
            <Image source={logo} style={{ width: 44, height: 44, marginRight: 8 }} resizeMode="contain" />
            <Image
              source={wordmark}
              style={{ width: 142, height: 29 }}
              resizeMode="contain"
              accessibilityLabel="Pawstructions"
            />
          </View>
          <Pressable
            onPress={navigateToLogin}
            accessibilityRole="button"
            accessibilityLabel="Sign in to existing account"
            // minHeight 44, not vertical padding: padding has to be recomputed
            // every time the font size changes, and this is the one control a
            // returning user reaches for on a phone.
            style={{ minHeight: 44 }}
            className="px-3 justify-center"
          >
            <Text className="text-base font-semibold text-secondary-600">Sign In</Text>
          </Pressable>
        </ScreenContainer>
      </View>

      <ScrollView className="flex-1">
        {/* Hero. The headline is the same sentence as the static page's H1
            (build-site.js HOME_TEXT), so nothing changes under the visitor
            when the app mounts over the crawler copy. */}
        <View className="bg-cream-200 px-4" style={{ paddingTop: wide ? 40 : 28, paddingBottom: wide ? 48 : 32 }}>
          <ScreenContainer variant="wide">
            <View style={wide ? { flexDirection: 'row', alignItems: 'center', gap: 32 } : { gap: 24 }}>
              <View style={wide ? { flex: 5 } : undefined}>
                <Text
                  accessibilityRole="header"
                  aria-level={1}
                  className="font-extrabold text-secondary-600"
                  style={{ fontSize: wide ? 52 : 36, lineHeight: wide ? 58 : 42, letterSpacing: -0.5 }}
                >
                  Pet care instructions your sitter will love
                </Text>
                <Text
                  className="text-brown-700"
                  style={{ fontSize: wide ? 21 : 18, lineHeight: wide ? 31 : 27, marginTop: 16, maxWidth: 520 }}
                >
                  Write it all down once, from feeding and medications to door codes and the
                  vet&apos;s number. The sitter you already trust has every answer, without an
                  anxious phone call.
                </Text>
                <View className="w-full" style={{ maxWidth: 360, marginTop: 24 }}>
                  <Button title="Get Started Free" onPress={navigateToSignUp} variant="secondary" />
                  <Pressable
                    onPress={() => navigation.navigate('SignUp', { role: 'sitter' })}
                    accessibilityRole="button"
                    style={{ minHeight: 44 }}
                    className="justify-center items-center mt-2"
                  >
                    <Text className="font-semibold underline text-secondary-600">I&apos;m a pet sitter</Text>
                  </Pressable>
                </View>
              </View>
              <View style={wide ? { flex: 7 } : undefined}>
                {/* The ratio sits on a wrapper View: react-native-web ignores
                    aspectRatio on an Image inside a flex row and stretched it,
                    cropping the sitter out of her own hand-off. */}
                <View>
                  <View style={{ width: '100%', aspectRatio: HERO_RATIO, borderRadius: 20, overflow: 'hidden' }}>
                    <Image
                      source={heroArt}
                      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
                      resizeMode="cover"
                      accessibilityLabel="An illustrated pet owner hands her house keys to a pet sitter at the front door while a golden retriever looks up at them."
                    />
                  </View>
                  {/* In the flow under the picture, pulled up 16px so it tucks
                      over the bottom edge only. Positioned this way its own
                      height can never push it over the cast, at any width or
                      text size. */}
                  <View style={{ alignSelf: 'flex-end', marginTop: -16, marginRight: wide ? -12 : 10 }}>
                    <HandoffCard compact={!wide} />
                  </View>
                </View>
              </View>
            </View>
          </ScreenContainer>
        </View>

        {/* Not a marketplace: who this is for, said once, before the features. */}
        <View className="px-6 py-8 bg-cream-50 border-y border-cream-300">
          <ScreenContainer variant="content">
            <Text accessibilityRole="header" aria-level={2} className="text-2xl font-bold text-secondary-600 text-center mb-3">
              For the people you already rely on
            </Text>
            <Text className="text-brown-700 text-center text-base leading-6">
              Pawstructions isn&apos;t a marketplace for hiring strangers. It&apos;s for the family
              member, neighbor or sitter you already trust with your pets and your keys.
            </Text>
          </ScreenContainer>
        </View>

        {/* Three outcomes */}
        <View className="px-6 py-10 bg-cream-200">
          <ScreenContainer variant="content">
            <View style={{ gap: 28 }}>
              {OUTCOMES.map((o) => (
                <Outcome key={o.title} {...o} />
              ))}
            </View>
            {/* tan-500 on cream-200 measured about 4:1; brown-700 clears 4.5 */}
            <Text className="text-brown-700 text-center text-base mt-8">
              Free for pet owners. Travel more than twice a year? Plus is $3 a month.
            </Text>
          </ScreenContainer>
        </View>

        {/* How It Works */}
        <View className="px-6 py-10 bg-cream-50 border-y border-cream-300">
          <ScreenContainer variant="content">
          <Text accessibilityRole="header" aria-level={2} className="text-2xl font-bold text-secondary-600 text-center mb-6">
            How it works
          </Text>

          <View className="gap-6">
            <View className="flex-row items-start">
              <View
                style={{ backgroundColor: COLORS.primary }}
                className="w-10 h-10 rounded-full items-center justify-center mr-4"
              >
                <Text className="text-white font-bold">1</Text>
              </View>
              <View className="flex-1">
                <Text className="text-lg font-semibold text-brown-800">Add Your Pets</Text>
                <Text className="text-tan-600">Enter pet profiles with feeding schedules, medications, and care details.</Text>
              </View>
            </View>

            <View className="flex-row items-start">
              <View
                style={{ backgroundColor: COLORS.primary }}
                className="w-10 h-10 rounded-full items-center justify-center mr-4"
              >
                <Text className="text-white font-bold">2</Text>
              </View>
              <View className="flex-1">
                <Text className="text-lg font-semibold text-brown-800">Create a Guide</Text>
                <Text className="text-tan-600">Add home info, emergency contacts, and trip details to your guide.</Text>
              </View>
            </View>

            <View className="flex-row items-start">
              <View
                style={{ backgroundColor: COLORS.primary }}
                className="w-10 h-10 rounded-full items-center justify-center mr-4"
              >
                <Text className="text-white font-bold">3</Text>
              </View>
              <View className="flex-1">
                <Text className="text-lg font-semibold text-brown-800">Share with Your Sitter</Text>
                <Text className="text-tan-600">Send a link, a PDF or a printed cheat sheet. They get everything they need, even offline.</Text>
              </View>
            </View>
          </View>
          </ScreenContainer>
        </View>

        {/* The "why it exists" card that sat here repeated the hero sentence
            for sentence, so it went when the hero took over that job. Its
            slot is still the place for a REAL customer quote, with their name
            and permission, once one exists. Never an invented one. */}
        {/* Sitters get their own section, not just a feature card. They arrive
              here from an invitation email with a different question ("what am I
              being asked to sign up to?"), and the answer to that is not the
              owner pitch above. */}
        <View className="px-6 py-10 bg-cream-200">
          <ScreenContainer variant="content">
            <Text accessibilityRole="header" aria-level={2} className="text-2xl font-bold text-secondary-600 text-center mb-4">
              Run your own pet-sitting business
            </Text>
            <Text className="text-brown-700 text-center font-semibold mb-3">
              No marketplace in the middle. You keep 100% of what you charge.
            </Text>
            <Text className="text-tan-600 text-center leading-6 mb-4">
              Pawstructions has a side built for you. Every client household in one list, with
              their pets, routines and emergency contacts already written down by the person who
              knows them best. Tick tasks off as you go and the owner can see what has been done,
              without either of you sending the "everything ok?" text.
            </Text>
            <Text className="text-tan-600 text-center leading-6">
              Sitting for families who invite you is always free. To bring in your own clients,
              Pro starts with a free month, then $9 a month or $79 a year. Cancel anytime.
            </Text>
            {/* This section spoke to sitters and its only button created an
                OWNER account, which dropped a professional sitter on a
                dashboard asking them to add their own pets. Its own door now,
                with the role preselected. */}
            <View className="w-full max-w-sm self-center mt-5">
              <Button
                title="Sign Up as a Sitter"
                onPress={() => navigation.navigate('SignUp', { role: 'sitter' })}
                variant="secondary"
              />
            </View>
          </ScreenContainer>
        </View>

        {/* CTA Section */}
        <View
          style={{ backgroundColor: COLORS.primary }}
          className="px-6 py-8"
        >
          <ScreenContainer variant="content">
          <View className="items-center">
            <Text style={{ color: COLORS.cream }} className="text-2xl font-bold text-center mb-2">
              Ready to Travel with Peace of Mind?
            </Text>
            <Text style={{ color: COLORS.white }} className="text-center mb-6">
              Create your first pet care guide in minutes. It's free to get started.
            </Text>
            <View className="w-full max-w-sm">
              <Button
                title="Create Your Free Account"
                onPress={navigateToSignUp}
                variant="secondary"
              />
            </View>
            <View className="flex-row items-center justify-center mt-4">
              <Text style={{ color: COLORS.white }}>Already have an account? </Text>
              <Pressable
                onPress={navigateToLogin}
                accessibilityRole="button"
                accessibilityLabel="Sign in to existing account"
                // This was bare text: a 17px-tall target at the very bottom of
                // the page, which is exactly where someone who scrolled the
                // whole landing page is going to be tapping.
                style={{ minHeight: 44 }}
                className="px-2 justify-center"
              >
                <Text style={{ color: COLORS.white }} className="font-semibold underline">
                  Sign in
                </Text>
              </Pressable>
            </View>
          </View>
          </ScreenContainer>
        </View>

        {/* Footer */}
        <View className="px-6 py-6 bg-cream-100">
          <ScreenContainer variant="content" className="items-center">
            {/* flex-wrap: five links do not fit on one line on a 375px phone,
                and a footer that runs off the edge is a footer nobody reads. */}
            <View className="flex-row flex-wrap items-center justify-center">
              {FOOTER_LINKS.map((link) => (
                <Pressable
                  key={link.route}
                  onPress={() => openRootScreen(link.route)}
                  accessibilityRole="button"
                  accessibilityLabel={link.label}
                  hitSlop={8}
                  style={{ minHeight: 44 }}
                  className="px-3 justify-center"
                >
                  <Text className="text-primary-600 text-sm font-semibold">{link.label}</Text>
                </Pressable>
              ))}
              {/* A person reads this inbox; it forwards to the founder. */}
              <Pressable
                onPress={() => Linking.openURL('mailto:support@pawstructions.com?subject=Pawstructions').catch(() => {})}
                accessibilityRole="link"
                accessibilityLabel="Contact us at support@pawstructions.com"
                hitSlop={8}
                style={{ minHeight: 44 }}
                className="px-3 justify-center"
              >
                <Text className="text-primary-600 text-sm font-semibold">Contact us</Text>
              </Pressable>
            </View>
            <Text className="text-brown-600 text-sm mt-2">© 2026 Pawstructions</Text>
            <Text className="text-brown-600 text-xs mt-1">
              Made with love for pets, their people, and the sitters who care for them
            </Text>
          </ScreenContainer>
        </View>
      </ScrollView>
    </View>
  );
}
