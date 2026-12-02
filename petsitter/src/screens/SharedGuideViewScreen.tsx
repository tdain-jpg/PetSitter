import { useState, useEffect, useMemo } from 'react';
import { TIME_BLOCKS, buildGeneratedTasks, formatTaskTime, sortRoutineTasks } from '../lib/routineTasks';
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Button, Card, SectionHeader, ContactCard, SensitiveValue, ScreenContainer, Icon, speciesIconName, IconLabel } from '../components';
import { friendlyError } from '../lib/errors';

// @ts-ignore
const wordmark = require('../../assets/wordmark.png');
import { useData } from '../contexts';
import { COLORS } from '../constants';
import { formatDate } from '../lib/dates';
import { displayablePhotoUrl } from '../lib/petPhotos';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import type { Guide, Pet } from '../types';
import { flightContactLine, flightTitle, formatFlightWhen } from '../lib/flights';

type Props = NativeStackScreenProps<RootStackParamList, 'SharedGuideView'>;

const dial = (phone: string) => {
  Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {});
};

export function SharedGuideViewScreen({ navigation, route }: Props) {
  const { code } = route.params;
  const { getSharedGuideBundle } = useData();

  const [guide, setGuide] = useState<Guide | null>(null);
  const [guidePets, setGuidePets] = useState<Pet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Why the guide did not load. 'gone' means the server answered and the
  // code resolves to nothing (switched off, replaced, mistyped). 'network'
  // means we never got an answer. They used to share one screen saying the
  // link had been turned off, so a sitter on one bar of signal at the door
  // was told to chase an owner who might be on a plane.
  const [failure, setFailure] = useState<'gone' | 'network' | null>(null);

  // Direct share-link visitors (the primary audience) land here as the only
  // screen in the stack, where goBack() would be a dead button.
  const canGoBack = navigation.canGoBack();

  useEffect(() => {
    loadSharedGuide();
  }, [code]);

  // The same routine the owner's checklist builds, from the same inputs, so
  // the sitter reading the link sees the day the owner wrote. Read-only here:
  // ticking needs an account, and the link deliberately does not.
  const routine = useMemo(() => {
    if (!guide) return [];
    const generated = buildGeneratedTasks(guide.id, guidePets, guide.daily_routine?.hidden_task_keys ?? []);
    const custom = guide.daily_routine?.tasks?.filter((t) => t.is_custom) ?? [];
    const tasks = sortRoutineTasks([...generated, ...custom]);
    return TIME_BLOCKS.map((block) => ({
      block,
      tasks: tasks.filter((t) => t.time_block === block.id),
    })).filter((g) => g.tasks.length > 0);
  }, [guide, guidePets]);

  const loadSharedGuide = async () => {
    setLoading(true);
    setError(null);
    setFailure(null);
    try {
      // Single RPC call for guide + pets — resolve_share increments the
      // link's view_count per invocation, so this must not be two calls.
      const bundle = await getSharedGuideBundle(code);

      if (!bundle) {
        setError('This share link is invalid or has expired.');
        setFailure('gone');
        return;
      }

      setGuide(bundle.guide);
      setGuidePets(bundle.pets);
    } catch (err: any) {
      setError(friendlyError(err, 'Check your connection.'));
      setFailure('network');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text className="text-brown-700 mt-4">Opening the care guide…</Text>
      </View>
    );
  }

  if (failure === 'network') {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200 px-6">
        <Icon name="share-link" size={60} style={{ marginBottom: 16 }} />
        <Text accessibilityRole="header" aria-level={1} className="text-xl text-secondary-600 font-bold text-center mb-2">
          Couldn't open the guide
        </Text>
        <Text className="text-brown-700 text-center leading-6 mb-6" style={{ maxWidth: 420 }}>
          The page didn't get an answer, which usually means a weak signal. Move somewhere with
          better reception or wifi, then try again.
        </Text>
        <Button title="Try again" onPress={() => void loadSharedGuide()} />
        <Text className="text-brown-600 text-sm text-center mt-4" style={{ maxWidth: 420 }}>
          Still not opening? Ask the person who sent it to check the link.
        </Text>
      </View>
    );
  }

  if (error || !guide) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200 px-6">
        <Icon name="share-link" size={60} style={{ marginBottom: 16 }} />
        {/* Whoever lands here is usually a sitter at the door, holding a
            link the owner switched off or replaced. The old screen said only
            "Link Not Available": true, and no help. It now says what the
            page was and the one thing that fixes it. */}
        <Text accessibilityRole="header" aria-level={1} className="text-xl text-secondary-600 font-bold text-center mb-2">
          This link has been turned off
        </Text>
        <Text className="text-brown-700 text-center leading-6 mb-2" style={{ maxWidth: 420 }}>
          It was a pet care guide shared through Pawstructions. Owners switch links off when a
          trip ends or when they send a new one.
        </Text>
        <Text className="text-brown-800 font-semibold text-center leading-6 mb-6" style={{ maxWidth: 420 }}>
          Ask the person who sent it for a fresh link. It takes them a few seconds.
        </Text>
        {error && !/invalid or has expired/i.test(error) ? (
          <Text className="text-brown-600 text-sm text-center mb-4">{error}</Text>
        ) : null}
        {canGoBack ? (
          <Button
            title="Go Back"
            onPress={() => navigation.goBack()}
            variant="outline"
          />
        ) : (
          <Image
            source={wordmark}
            style={{ width: 170, height: 35 }}
            resizeMode="contain"
            accessibilityLabel="Pawstructions"
          />
        )}
      </View>
    );
  }

  // The two numbers a sitter needs in a hurry, pinned above the scroll so
  // they never have to hunt: the primary emergency contact (or the first one
  // with a number) and the first vet on the guide.
  const contactWithPhone =
    guide.emergency_contacts.find((c) => c.is_primary && c.phone?.trim()) ??
    guide.emergency_contacts.find((c) => c.phone?.trim());
  const vetPhone = guidePets.map((p) => p.vet_info?.phone?.trim()).find(Boolean);
  const firstName = contactWithPhone?.name?.trim().split(/\s+/)[0];

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      {/* Header */}
      <View className="bg-cream-50 border-b border-tan-200 pt-8">
        <ScreenContainer variant="content">
          <View className="flex-row items-center px-4 py-3">
            {canGoBack ? (
              <Button title="Back" back onPress={() => navigation.goBack()} variant="outline" />
            ) : (
              <Image
                source={wordmark}
                style={{ width: 170, height: 35 }}
                resizeMode="contain"
                accessibilityLabel="Pawstructions"
              />
            )}
          </View>

          <View className="px-4 pb-4">
            <Text className="text-2xl font-bold text-brown-800">{guide.title}</Text>
            {/* Ternary, not `&&`. When both dates are empty strings the `&&`
                form evaluates to '' and React renders it as a bare text node
                inside a View — a console error on web, a throw on native. Any
                guard on a STRING field in this file needs the same shape; the
                `.length > 0` and `!= null` guards elsewhere are already
                booleans and are fine as they are. */}
            {(guide.start_date || guide.end_date) ? (
              <View className="flex-row items-center mt-1" style={{ gap: 6 }}>
                <Icon name="calendar" size={18} />
                <Text className="text-brown-700">
                  {formatDate(guide.start_date)}
                  {guide.end_date ? ` → ${formatDate(guide.end_date)}` : ''}
                </Text>
              </View>
            ) : null}
            {/* The privacy note, cut from a two-paragraph card that sat
                between the sitter and the guide to one line under the title. */}
            <View className="flex-row items-center mt-2" style={{ gap: 6 }}>
              <Icon name="privacy" size={20} />
              <Text className="text-brown-600 text-sm flex-1">
                Read-only. Codes stay hidden until you tap them, and the owner can turn this link off.
              </Text>
            </View>
          </View>

          {contactWithPhone || vetPhone ? (
            <View className="flex-row px-4 pb-4" style={{ gap: 10 }}>
              {contactWithPhone ? (
                <CallButton
                  label={`Call ${firstName || 'contact'}`}
                  a11y={`Call ${contactWithPhone.name} at ${contactWithPhone.phone}`}
                  icon="phone"
                  onPress={() => dial(contactWithPhone.phone)}
                  filled
                />
              ) : null}
              {vetPhone ? (
                <CallButton label="Call vet" a11y={`Call the vet at ${vetPhone}`} icon="vet" onPress={() => dial(vetPhone)} />
              ) : null}
            </View>
          ) : null}
        </ScreenContainer>
      </View>

      <ScrollView className="flex-1 p-4">
        <ScreenContainer variant="content">
          {/* Today's doses lead, for every pet at once: a missed or doubled
              dose is the mistake on this page that can hurt an animal, and
              the home page promises meds first. Then the routine, who to
              call, and the pets in detail (each still lists its own meds). */}
          {guidePets.some((p) => p.medications.length > 0) ? (
            <View className="mb-4 rounded-xl bg-warm-50 border border-warm-300 px-4 py-3">
              <IconLabel icon="medication" size={22} className="text-lg text-secondary-600 font-bold">
                Meds today
              </IconLabel>
              {guidePets
                .filter((p) => p.medications.length > 0)
                .map((pet) =>
                  pet.medications.map((med, idx) => (
                    <Text key={`${pet.id}-${idx}`} className="text-brown-800 mt-1 leading-6">
                      {`${pet.name}: `}<Text className="font-bold">{med.name}</Text>{medRest(med)}
                    </Text>
                  ))
                )}
            </View>
          ) : null}
          {routine.length > 0 ? (
            <SectionHeader title="Daily routine">
              {routine.map(({ block, tasks }) => (
                <View key={block.id} className="mb-3">
                  <View className="flex-row items-center mb-2" style={{ gap: 8 }}>
                    <Icon name={block.id} size={22} />
                    <Text className="text-base font-bold text-secondary-600">{block.label}</Text>
                  </View>
                  {tasks.map((task) => (
                    <View key={task.id} className="flex-row py-2 border-b border-tan-200">
                      <Text className="text-brown-600 w-20">{task.time ? formatTaskTime(task.time) : ''}</Text>
                      <View className="flex-1">
                        <Text className="text-brown-800 font-semibold">{task.title}</Text>
                        {task.description ? <Text className="text-brown-600 text-sm">{task.description}</Text> : null}
                        {task.notes ? <Text className="text-brown-600 text-sm italic">Note: {task.notes}</Text> : null}
                      </View>
                    </View>
                  ))}
                </View>
              ))}
            </SectionHeader>
          ) : null}

          {/* Emergency Contacts */}
          <SectionHeader title={`Emergency Contacts (${guide.emergency_contacts.length})`} >
            {guide.emergency_contacts.length === 0 ? (
              <Text className="text-tan-500">No emergency contacts added.</Text>
            ) : (
              guide.emergency_contacts.map((contact) => (
                <ContactCard key={contact.id} contact={contact} readOnly />
              ))
            )}
          </SectionHeader>

          {/* Pets Section */}
          <SectionHeader title={`Pets (${guidePets.length})`}>
            {guidePets.length === 0 ? (
              <Text className="text-tan-500">No pets in this guide.</Text>
            ) : (
              guidePets.map((pet) => (
                <Card key={pet.id} className="mb-3">
                  <View className="flex-row items-center">
                    {displayablePhotoUrl(pet.photo_url) ? (
                      <View
                        className="w-16 h-16 rounded-full bg-tan-200 mr-4 overflow-hidden"
                      >
                        <Image
                          source={{ uri: displayablePhotoUrl(pet.photo_url)! }}
                          className="w-full h-full"
                          resizeMode="cover"
                        />
                      </View>
                    ) : (
                      <View className="w-16 h-16 rounded-full bg-primary-100 items-center justify-center mr-4">
                        <Icon name={speciesIconName(pet.species)} size={40} />
                      </View>
                    )}
                    <View className="flex-1">
                      <Text className="text-lg font-semibold text-brown-800">{pet.name}</Text>
                      <Text className="text-tan-500 capitalize">{pet.species}</Text>
                      {pet.breed ? <Text className="text-tan-500 text-sm">{pet.breed}</Text> : null}
                    </View>
                  </View>

                  {/* Meds first. A missed or doubled dose is the mistake on
                      this page that can hurt the animal, so the day's doses
                      sit right under the pet's name, before anything else. */}
                  {pet.medications.length > 0 ? (
                    <View className="mt-3 rounded-xl bg-warm-50 border border-warm-300 px-3 py-2">
                      <IconLabel icon="medication" size={20} className="text-secondary-600 font-bold">
                        Meds today
                      </IconLabel>
                      {pet.medications.map((med, idx) => (
                        <Text key={idx} className="text-brown-800 mt-1 leading-6">
                          <Text className="font-bold">{med.name}</Text>{medRest(med)}
                        </Text>
                      ))}
                    </View>
                  ) : null}

                  {/* Pet Details */}
                  {(pet.age != null || pet.weight != null) && (
                    <View className="flex-row mt-3 gap-4">
                      {pet.age != null && (
                        <Text className="text-tan-600">Age: {pet.age} years</Text>
                      )}
                      {pet.weight != null && (
                        <Text className="text-tan-600">
                          Weight: {pet.weight} {pet.weight_unit}
                        </Text>
                      )}
                    </View>
                  )}

                  {/* Feeding Schedule */}
                  {pet.feeding_schedule.length > 0 && (
                    <View className="mt-3 pt-3 border-t border-tan-200">
                      <Text className="text-secondary-600 font-bold mb-2">Feeding</Text>
                      {pet.feeding_schedule.map((schedule, idx) => (
                        <View key={idx} className="flex-row items-center mb-2" style={{ gap: 10 }}>
                          {schedule.time ? <TimeChip>{formatTaskTime(schedule.time)}</TimeChip> : null}
                          <Text className="text-brown-800 flex-1">
                            {/* Joined from what exists: a blank amount used
                                to leave a trailing dash on the page a sitter
                                reads. */}
                            {[schedule.food_type?.trim(), schedule.amount?.trim()]
                              .filter(Boolean)
                              .join(' - ')}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Medications */}
                  {pet.medications.length > 0 && (
                    <View className="mt-3 pt-3 border-t border-tan-200">
                      <Text className="text-secondary-600 font-bold mb-2">Medications</Text>
                      {pet.medications.map((med, idx) => (
                        <View key={idx} className="mb-3">
                          <Text className="text-brown-800 font-bold text-base">{med.name}</Text>
                          {/* The dose was small secondary text: the faintest
                              type on the page carried the most dangerous fact. */}
                          <Text className="text-brown-800 font-semibold">
                            {[med.dosage?.trim(), med.frequency?.trim(), med.with_food ? 'with food' : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                          {med.times && med.times.filter(Boolean).length > 0 ? (
                            <View className="flex-row flex-wrap mt-1" style={{ gap: 6 }}>
                              {med.times.filter(Boolean).map((t, i) => (
                                <TimeChip key={i}>{formatTaskTime(t)}</TimeChip>
                              ))}
                            </View>
                          ) : null}
                          {med.notes ? (
                            <Text className="text-brown-700 text-sm mt-1">{med.notes}</Text>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Medical Notes */}
                  {pet.medical_notes ? (
                    <View className="mt-3 pt-3 border-t border-tan-200">
                      <Text className="text-brown-700 font-medium mb-1">Medical Notes</Text>
                      <Text className="text-tan-600">{pet.medical_notes}</Text>
                    </View>
                  ) : null}

                  {/* Special Instructions */}
                  {pet.special_instructions ? (
                    <View className="mt-3 pt-3 border-t border-tan-200">
                      <Text className="text-brown-700 font-medium mb-1">Special Instructions</Text>
                      <Text className="text-tan-600">{pet.special_instructions}</Text>
                    </View>
                  ) : null}

                  {/* Vet Info */}
                  {pet.vet_info ? (
                    <View className="mt-3 pt-3 border-t border-tan-200">
                      <Text className="text-brown-700 font-medium mb-2">Veterinarian</Text>
                      {pet.vet_info.name ? (
                        <Text className="text-brown-600">{pet.vet_info.name}</Text>
                      ) : null}
                      {pet.vet_info.clinic ? (
                        <Text className="text-tan-500">{pet.vet_info.clinic}</Text>
                      ) : null}
                      {pet.vet_info.phone ? (
                        <Pressable
                          onPress={() => dial(pet.vet_info!.phone!)}
                          accessibilityRole="link"
                          accessibilityLabel={`Call the vet at ${pet.vet_info.phone}`}
                          style={{ minHeight: 44, justifyContent: 'center' }}
                        >
                          <Text className="text-secondary-600 underline">{pet.vet_info.phone}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              ))
            )}
          </SectionHeader>

          {/* Home Info */}
          <SectionHeader title="Home Information" icon="home">
            <View className="gap-2">
              {guide.home_info.address ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Address:</Text>
                  <Text className="text-brown-800 flex-1">{guide.home_info.address}</Text>
                </View>
              ) : null}
              {guide.home_info.wifi_name ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">WiFi:</Text>
                  <Text className="text-brown-800 flex-1">{guide.home_info.wifi_name}</Text>
                </View>
              ) : null}
              {guide.home_info.wifi_password ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Password:</Text>
                  <View className="flex-1">
                    <SensitiveValue value={guide.home_info.wifi_password} label="WiFi password" />
                  </View>
                </View>
              ) : null}
              {guide.home_info.door_code ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Door Code:</Text>
                  <View className="flex-1">
                    <SensitiveValue value={guide.home_info.door_code} label="door code" />
                  </View>
                </View>
              ) : null}
              {guide.home_info.alarm_code ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Alarm Code:</Text>
                  <View className="flex-1">
                    <SensitiveValue value={guide.home_info.alarm_code} label="alarm code" />
                  </View>
                </View>
              ) : null}
              {/* Masked like the codes above it. It was plain text while the
                  door code four lines up sat behind a reveal tap — and both
                  facts open the same door. On the PUBLIC share view that gap
                  mattered most: a stranger holding the link paid one tap for
                  the code and nothing at all for "under the blue plant pot". */}
              {guide.home_info.spare_key_location ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Spare Key:</Text>
                  <View className="flex-1">
                    <SensitiveValue
                      value={guide.home_info.spare_key_location}
                      label="spare key location"
                    />
                  </View>
                </View>
              ) : null}
              {guide.home_info.trash_day ? (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Trash Day:</Text>
                  <Text className="text-brown-800 flex-1">{guide.home_info.trash_day}</Text>
                </View>
              ) : null}
              {guide.home_info.notes ? (
                <View className="mt-2">
                  <Text className="text-tan-500">Notes:</Text>
                  <Text className="text-brown-800">{guide.home_info.notes}</Text>
                </View>
              ) : null}
              {!guide.home_info.address &&
                !guide.home_info.wifi_name &&
                !guide.home_info.door_code && (
                  <Text className="text-tan-500">No home information added.</Text>
                )}
            </View>
          </SectionHeader>

          {/* Travel Itinerary */}
          {guide.travel_itinerary ? (
            <SectionHeader title="Travel Itinerary" icon="travel" defaultExpanded={false}>
              <View className="gap-2">
                {guide.travel_itinerary.destination ? (
                  <View className="flex-row">
                    <Text className="text-tan-500 w-28">Destination:</Text>
                    <Text className="text-brown-800 flex-1">
                      {guide.travel_itinerary.destination}
                    </Text>
                  </View>
                ) : null}
                {guide.travel_itinerary.contact_while_away ? (
                  <View className="flex-row">
                    <Text className="text-tan-500 w-28">Contact:</Text>
                    <Text className="text-brown-800 flex-1">
                      {guide.travel_itinerary.contact_while_away}
                    </Text>
                  </View>
                ) : null}
                {guide.travel_itinerary.flights.length > 0 && (
                  <View className="mt-2">
                    <Text className="text-tan-500 mb-2">Flights:</Text>
                    {guide.travel_itinerary.flights.map((flight) => (
                      <Card key={flight.id} className="mb-2">
                        <Text className="font-semibold text-brown-800">
                          {flight.type === 'departure' ? 'Departure' : 'Return'}
                        </Text>
                        <Text className="text-tan-600">{flightTitle(flight)}</Text>
                        {flight.departure_airport || flight.arrival_airport ? (
                          <Text className="text-tan-500 text-sm">
                            {flight.departure_airport} → {flight.arrival_airport}
                          </Text>
                        ) : null}
                        {formatFlightWhen(flight) ? (
                          <Text className="text-tan-500 text-sm">{formatFlightWhen(flight)}</Text>
                        ) : null}
                        {flight.traveler_phone?.trim() ? (
                          <Text
                            className="text-primary-600 text-sm underline"
                            accessibilityRole="link"
                            onPress={() =>
                              Linking.openURL(`tel:${flight.traveler_phone!.replace(/[^\d+]/g, '')}`).catch(() => {})
                            }
                          >
                            {flightContactLine(flight)}
                          </Text>
                        ) : null}
                      </Card>
                    ))}
                  </View>
                )}
              </View>
            </SectionHeader>
          ) : null}

          {/* Additional Notes */}
          {guide.additional_notes ? (
            <SectionHeader title="Additional Notes" icon="notes" defaultExpanded={false}>
              <Text className="text-brown-600">{guide.additional_notes}</Text>
            </SectionHeader>
          ) : null}

          {/* Footer, and the quiet invitation. Everyone reading a share link
              is a sitter or a relative minding someone's pets: exactly the
              people who might want one of their own. One link, no pressure,
              at the very end, after the guide has done its job. */}
          <View className="items-center py-8 mb-8">
            <Text className="text-tan-500 text-sm text-center">
              Shared via Pawstructions
            </Text>
            <Pressable
              onPress={() => {
                const url = 'https://pawstructions.com/?ref=share';
                if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.assign(url);
                else void Linking.openURL(url).catch(() => {});
              }}
              accessibilityRole="link"
              style={{ minHeight: 44 }}
              className="justify-center mt-1"
            >
              <Text className="text-primary-600 text-sm underline text-center">
                Have pets of your own? Make a guide like this, free.
              </Text>
            </Pressable>
          </View>
        </ScreenContainer>
      </ScrollView>
    </View>
  );
}

function CallButton({
  label,
  a11y,
  icon,
  onPress,
  filled = false,
}: {
  label: string;
  a11y: string;
  icon: 'phone' | 'vet';
  onPress: () => void;
  filled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={a11y}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: COLORS.secondary,
        backgroundColor: filled ? COLORS.secondary : COLORS.creamLight,
        opacity: pressed ? 0.85 : 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 12,
      })}
    >
      {/* The brand icons are two-tone, so on the navy button the icon sits
          on a small cream disc rather than being tinted flat white. */}
      {filled ? (
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.creamLight, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={22} />
        </View>
      ) : (
        <Icon name={icon} size={24} />
      )}
      <Text numberOfLines={1} style={{ color: filled ? COLORS.white : COLORS.secondary, fontSize: 16, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A time of day as a small tag, so times scan down the page at a glance. */
function TimeChip({ children }: { children: React.ReactNode }) {
  return (
    <View className="rounded-full bg-primary-50 border border-primary-200 px-2.5 py-0.5">
      <Text className="text-secondary-600 text-sm font-semibold">{children}</Text>
    </View>
  );
}

/** " 16mg at 8:00 AM, with food": a dose after its (bold) name, used twice above. */
function medRest(med: Pet['medications'][number]) {
  const times = med.times?.filter(Boolean) ?? [];
  return (
    (med.dosage ? ` ${med.dosage}` : '') +
    (times.length > 0 ? ` at ${times.map(formatTaskTime).join(' and ')}` : med.frequency ? `, ${med.frequency}` : '') +
    (med.with_food ? ', with food' : '')
  );
}
