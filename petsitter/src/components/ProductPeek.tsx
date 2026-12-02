import { Text, View } from 'react-native';
import { CheckMark } from './CheckMark';
import { Icon, type IconName } from './Icon';
import { IconLabel } from './IconLabel';
import { COLORS } from '../constants';

/**
 * Two small, honest previews of the product for the home page: the sitter's
 * Today list and the guide a sitter opens from a link.
 *
 * Built from the app's own parts (CheckMark, the brand icons, the Meds today
 * box) rather than screenshots, so they stay crisp at any size, follow the
 * fonts and tokens, and cannot drift into showing a screen the app no longer
 * has. The content is sample data and reads as such: the cast's pets.
 *
 * Decorative to screen readers as a whole; the caption under each says what
 * it shows.
 */

function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        backgroundColor: COLORS.creamLight,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
        overflow: 'hidden',
        shadowColor: COLORS.secondary,
        shadowOpacity: 0.08,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 },
      }}
    >
      <View className="px-4 py-3 border-b border-cream-300 bg-cream-50">
        <Text className="font-bold text-secondary-600" style={{ fontSize: 17 }}>
          {title}
        </Text>
      </View>
      <View className="px-4 py-3">{children}</View>
    </View>
  );
}

function Row({ title, house, time, done }: { title: string; house: string; time?: string; done?: boolean }) {
  return (
    <View
      className={`flex-row items-center rounded-xl border px-3 py-2 mb-2 ${
        done ? 'bg-primary-50 border-primary-200' : 'bg-cream-50 border-tan-200'
      }`}
      style={{ gap: 10 }}
    >
      <CheckMark checked={!!done} size={22} />
      <View className="flex-1">
        <Text className={done ? 'text-brown-600 line-through' : 'text-brown-800 font-semibold'}>{title}</Text>
        <Text className="text-primary-600 text-sm">{house}</Text>
      </View>
      {time ? <Text className="text-tan-500 text-sm">{time}</Text> : null}
    </View>
  );
}

function Block({ icon, label }: { icon: IconName; label: string }) {
  return (
    <IconLabel icon={icon} size={22} className="font-bold text-secondary-600" wrapClassName="mb-2 mt-1">
      {label}
    </IconLabel>
  );
}

export function TodayPeek() {
  return (
    <Sheet title="Today · 3 of 5 done">
      <View className="rounded-full bg-cream-300 overflow-hidden mb-3" style={{ height: 6 }}>
        <View style={{ height: 6, width: '60%', backgroundColor: COLORS.primary }} />
      </View>
      <Block icon="morning" label="Morning" />
      <Row title="Feed Biscuit" house="Torres household" time="7:30 AM" done />
      <Row title="Give Pepper her drops" house="Nguyen household" time="8:00 AM" done />
      <Row title="Morning walk" house="Torres household" done />
      <Block icon="evening" label="Evening" />
      <Row title="Feed Moose" house="Okafor household" time="6:00 PM" />
      <Row title="Bring Biscuit in" house="Torres household" time="8:30 PM" />
    </Sheet>
  );
}

export function GuidePeek() {
  return (
    <Sheet title="Biscuit · Dec 4 to 9">
      <View className="flex-row mb-3" style={{ gap: 8 }}>
        <View
          className="flex-1 flex-row items-center justify-center rounded-lg"
          style={{ minHeight: 40, backgroundColor: COLORS.secondary, gap: 6 }}
        >
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: COLORS.creamLight, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="phone" size={17} />
          </View>
          <Text style={{ color: COLORS.white, fontWeight: '600' }}>Call Maya</Text>
        </View>
        <View
          className="flex-1 flex-row items-center justify-center rounded-lg border-2"
          style={{ minHeight: 40, borderColor: COLORS.secondary, gap: 6 }}
        >
          <Icon name="vet" size={19} />
          <Text style={{ color: COLORS.secondary, fontWeight: '600' }}>Call vet</Text>
        </View>
      </View>
      <View className="rounded-xl bg-warm-50 border border-warm-300 px-3 py-2 mb-3">
        <IconLabel icon="medication" size={20} className="text-secondary-600 font-bold">
          Meds today
        </IconLabel>
        <Text className="text-brown-800 mt-1">
          <Text className="font-bold">Apoquel</Text> 16mg at 8:00 AM, with food
        </Text>
      </View>
      <Text className="text-secondary-600 font-bold mb-2">Feeding</Text>
      {[
        ['7:30 AM', '1 cup kibble'],
        ['6:00 PM', '1 cup kibble, warm water'],
      ].map(([t, food]) => (
        <View key={t} className="flex-row items-center mb-2" style={{ gap: 8 }}>
          <View className="rounded-full bg-primary-50 border border-primary-200 px-2.5 py-0.5">
            <Text className="text-secondary-600 text-sm font-semibold">{t}</Text>
          </View>
          <Text className="text-brown-800">{food}</Text>
        </View>
      ))}
      <View className="flex-row items-center mt-1" style={{ gap: 6 }}>
        <Icon name="key" size={18} />
        <Text className="text-brown-700">Door code</Text>
        <Text className="text-brown-800">••••••</Text>
        <Text className="text-brown-600 text-xs">Tap to show</Text>
      </View>
    </Sheet>
  );
}
