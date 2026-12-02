import { View, Text, Image } from 'react-native';
import { Card } from '../components/Card';
import { Icon, type IconName } from '../components/Icon';
import { TrustPage, TrustSection, TrustText, TrustBullet } from '../components/TrustPage';
import type { AboutScreenProps } from '../navigation/types';
import { FREE_TRIPS, PLUS_PRICE, PRO_PRICE } from '../lib/pricing';

// Bump when the wording below changes.
const LAST_UPDATED = '2026-12-02';

// @ts-ignore
const familyPhoto = require('../../assets/team/family.jpg');
// @ts-ignore
const clarkPhoto = require('../../assets/team/clark.jpg');
// @ts-ignore
const lilleePhoto = require('../../assets/team/lillee.jpg');

/**
 * The staff are real — two dogs and two people — and the titles are the ones
 * they actually answer to around here. The whole team is in the family photo
 * at the top of the section; the dogs also get their own portraits, and the
 * people keep an icon from the commissioned set (Tim's call, 2026-12-02).
 */
const STAFF: { icon: IconName; photo?: number; name: string; title: string; bio: string }[] = [
  {
    icon: 'avatar-dog',
    photo: clarkPhoto,
    name: 'Clark',
    title: 'Chief Executive Pawficer',
    bio:
      'Clark sets strategy from the sunniest square of carpet in the building. Every feature has to pass the Clark test: would this actually help someone look after him properly while his people are away? He is the reason the app asks so many questions about medication times.',
  },
  {
    icon: 'avatar-dog',
    photo: lilleePhoto,
    name: 'Lillee',
    title: 'Marketing Megamut',
    bio:
      'Lillee greets everyone, whether they asked to be greeted or not. She owns first impressions, enthusiasm, and reminding the rest of the team what the whole thing is for: the moment you get home and everybody is fine.',
  },
  {
    icon: 'feeding',
    name: 'Dana',
    title: 'Head Caretaker',
    bio:
      'Dana is the one who knows when the meds are due, which bowl belongs to whom, and what the vet said last spring. Pawstructions exists because handing all of that to a sitter used to mean a page of scribbled notes and a hopeful text message from the airport.',
  },
  {
    icon: 'guide',
    name: 'Tim',
    title: 'Technical Orchestrator',
    bio:
      'Tim builds and runs the software: the app, the database rules that keep a household’s information inside that household, and the safeguards that keep your door codes away from the AI. When something breaks, he is the one fixing it.',
  },
];

function StaffCard({ icon, photo, name, title, bio }: (typeof STAFF)[number]) {
  return (
    <Card className="mb-3">
      <View className="flex-row items-start">
        {photo ? (
          <Image
            source={photo}
            accessibilityLabel={`${name}, smiling in the garden`}
            style={{ width: 72, height: 72, borderRadius: 36, marginRight: 16 }}
            resizeMode="cover"
          />
        ) : (
          <View
            className="rounded-xl bg-primary-50 items-center justify-center mr-4"
            style={{ width: 72, height: 72 }}
          >
            <Icon name={icon} size={44} />
          </View>
        )}
        <View className="flex-1">
          <Text className="text-lg font-semibold text-brown-800">{name}</Text>
          <Text className="text-primary-600 text-sm font-semibold mb-1">{title}</Text>
          <Text className="text-brown-700 leading-6">{bio}</Text>
        </View>
      </View>
    </Card>
  );
}

export function AboutScreen(_props: AboutScreenProps) {
  return (
    <TrustPage
      route="About"
      title="About Pawstructions"
      lastUpdated={LAST_UPDATED}
      intro="Pawstructions turns everything you know about looking after your pets into one guide you can hand to whoever is looking after them next."
    >
      <TrustSection heading="What Pawstructions is">
        <TrustText>
          Pawstructions is a web app for pet owners, at pawstructions.com. You enter your pets’
          details (feeding, medication, vet, routines, the small habits nobody thinks to write
          down) along with the practical facts about your home, and Pawstructions turns them
          into a care guide you can share.
        </TrustText>
        <TrustText>
          You can send that guide to a sitter as a link they open in any browser without making
          an account, or print it as a PDF and leave it on the counter. It runs in every modern
          browser and installs to a phone home screen like an app, with no app store involved.
        </TrustText>
      </TrustSection>

      {/* Short on purpose. The full terms live once, in the Q&A; this page
          used to repeat them in three long paragraphs. Numbers come from
          src/pricing.json. */}
      <TrustSection heading="What it costs">
        <TrustText>
          Pawstructions is free for pet owners, including the live sitter features on{' '}
          {FREE_TRIPS} trips a year. Plus, at {PLUS_PRICE} (USD) for the whole household, is for
          families who travel more. Pro is for independent sitters who bring in their own
          clients: first month free, then {PRO_PRICE}. Friends and family who sit for you are
          always free. The Q&A has the details.
        </TrustText>
      </TrustSection>

      <TrustSection heading="Who runs it">
        <TrustText>
          Pawstructions is an independent product built and run by a small family team. There is
          no advertising, no analytics scripts following you around, and nobody buying your pets’
          data. The software is paid for by Plus and Pro subscriptions, and that is the whole
          business model.
        </TrustText>
        <TrustText>
          For anything at all, whether a question, a bug, a refund or deleting your account, email
          support@pawstructions.com and a person will read it.
        </TrustText>
      </TrustSection>

      <TrustSection heading="The team">
        {/* Wrapper carries the ratio and the image fills it: react-native-web
            ignores aspectRatio on an Image itself in some layouts. */}
        <View
          className="mb-2 rounded-2xl overflow-hidden bg-cream-300"
          style={{ width: '100%', aspectRatio: 3 / 2 }}
        >
          <Image
            source={familyPhoto}
            accessibilityLabel="Dana and Tim kneeling in a rose garden at sunset with Clark and Lillee"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' }}
            resizeMode="cover"
          />
        </View>
        <Text className="text-brown-600 text-sm mb-4">Dana, Clark, Lillee and Tim.</Text>
        {STAFF.map((member) => (
          <StaffCard key={member.name} {...member} />
        ))}
      </TrustSection>

      <TrustSection heading="What we care about">
        <TrustBullet>
          A sitter should never have to guess. If it matters, it should be on the sheet in front
          of them.
        </TrustBullet>
        <TrustBullet>
          Your door codes and wifi password are yours. They are never sent to an AI provider.
          Our privacy policy explains exactly how that works.
        </TrustBullet>
        <TrustBullet>
          Your data should be easy to take with you. Settings has a one-tap export of everything.
        </TrustBullet>
      </TrustSection>
    </TrustPage>
  );
}
