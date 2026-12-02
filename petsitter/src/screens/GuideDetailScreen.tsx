import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { safeGoBack } from '../lib/goBack';
import { Button, Card, SectionHeader, ContactCard, PetCard, SensitiveValue, ScreenContainer , MissingPetsNotice, IconLabel } from '../components';
import { useData } from '../contexts';
import { useGuideWithPets } from '../hooks';
import { COLORS } from '../constants';
import { showAlert, showConfirm } from '../lib/dialogs';
import { formatDate } from '../lib/dates';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../navigation/types';
import { friendlyError } from '../lib/errors';
import { flightContactLine, flightTitle, formatFlightWhen } from '../lib/flights';
import { TripSitterCard } from '../components/TripSitterCard';

type Props = NativeStackScreenProps<MainStackParamList, 'GuideDetail'>;

export function GuideDetailScreen({ navigation, route }: Props) {
  const { guideId } = route.params;
  const { deleteGuide, duplicateGuide } = useData();

  /**
   * A CONNECTED SITTER can reach this screen — the sitter household view links
   * straight here, and RLS lets them read a client's guides. They are not a
   * household member, so every write below is refused ("household member can
   * crud"). Showing them Edit, Duplicate and Delete offers buttons that can
   * only ever produce a permission error, and Delete Guide is an alarming thing
   * to dangle in front of someone looking after your animals.
   *
   * Both the guide and its pets come from useGuideWithPets rather than from the
   * context arrays directly. Those arrays hold only the caller's OWN
   * households, so this screen used to answer "Guide not found" to every sitter
   * — which also meant canEdit's own not-found branch defaulted them to
   * editable. Resolving first and deciding second fixes both halves.
   */
  const { guide, pets: guidePets, loading, canEdit } = useGuideWithPets(guideId);

  const handleEdit = () => {
    (navigation as any).navigate('GuideForm', { mode: 'edit', guideId });
  };

  const handleDelete = async () => {
    const ok = await showConfirm({
      title: 'Delete Guide',
      message: `Are you sure you want to delete "${guide?.title}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await deleteGuide(guideId);
    safeGoBack(navigation);
  };

  const handleDuplicate = async () => {
    try {
      const newGuide = await duplicateGuide(guideId);
      (navigation as any).navigate('GuideDetail', { guideId: newGuide.id });
    } catch (error: any) {
      showAlert('Error', friendlyError(error, 'Failed to duplicate guide'));
    }
  };

  const handleShare = () => {
    (navigation as any).navigate('ShareGuide', { guideId });
  };

  const handleExportPDF = () => {
    (navigation as any).navigate('PDFPreview', { guideId });
  };

  const handleAICheatSheet = () => {
    (navigation as any).navigate('AICheatSheet', { guideId });
  };

  const handleDailyRoutine = () => {
    (navigation as any).navigate('DailyRoutine', { guideId });
  };

  const handleHomeCare = () => {
    (navigation as any).navigate('HomeCare', { guideId });
  };

  // The hook holds `loading` true until the context load AND the by-id
  // fallback have both had their turn, so "not found" below is a real answer
  // rather than a race.
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <ActivityIndicator size="large" color={COLORS.secondary} />
      </View>
    );
  }

  if (!guide) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <Text className="text-xl text-tan-500 mb-4">Guide not found</Text>
        <Button title="Go Back" onPress={() => safeGoBack(navigation)} variant="outline" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      {/* Header */}
      <View className="bg-cream-50 border-b border-tan-200">
        <ScreenContainer variant="content">
          <View className="flex-row items-center justify-between px-4 pt-12 pb-4">
            <View className="flex-row items-center" style={{ gap: 16 }}>
              <Button title="Back" back onPress={() => safeGoBack(navigation)} variant="outline" />
              <Button title="Home" onPress={() => navigation.navigate('Home')} variant="outline" />
            </View>
            {canEdit ? <Button title="Edit" onPress={handleEdit} variant="primary" /> : null}
          </View>

          <View className="px-4 pb-4">
            <Text className="text-2xl font-bold text-brown-800">{guide.title}</Text>
            {(guide.start_date || guide.end_date) ? (
              <IconLabel icon="calendar" size={18} className="text-brown-600" wrapClassName="mt-1">
                {formatDate(guide.start_date)}
                {guide.end_date ? ` → ${formatDate(guide.end_date)}` : ''}
              </IconLabel>
            ) : null}
          </View>
        </ScreenContainer>
      </View>

      <ScrollView className="flex-1 p-4">
        <ScreenContainer variant="content">
          {/* A pet in this household that never made it onto this guide. Says
              so rather than fixing it silently: a trip can legitimately cover
              some animals and not others. */}
          <MissingPetsNotice guide={guide} canEdit={canEdit} />

          {/* Owner only: who is covering this trip (0034). */}
          {canEdit ? <TripSitterCard guide={guide} /> : null}

          {/* Pets Section */}
          <SectionHeader
            title={`Pets (${guidePets.length})`}
            icon="paw"
            rightAction={
                canEdit ? { label: 'Edit Pets', onPress: handleEdit } : undefined
            }
          >
            {guidePets.length === 0 ? (
              <Text className="text-tan-500">No pets assigned to this guide.</Text>
            ) : (
              guidePets.map((pet) => (
                <PetCard
                  key={pet.id}
                  pet={pet}
                  onPress={() => (navigation as any).navigate('PetDetail', { petId: pet.id })}
                />
              ))
            )}
          </SectionHeader>

          {/* Emergency Contacts */}
          <SectionHeader
            title={`Emergency Contacts (${guide.emergency_contacts.length})`}
            icon="emergency"
            rightAction={
                canEdit ? { label: 'Edit', onPress: handleEdit } : undefined
            }
          >
            {guide.emergency_contacts.length === 0 ? (
              <Text className="text-tan-500">No emergency contacts added.</Text>
            ) : (
              guide.emergency_contacts.map((contact) => (
                <ContactCard key={contact.id} contact={contact} readOnly />
              ))
            )}
          </SectionHeader>

          {/* Home Info */}
          <SectionHeader
            title="Home Information"
            icon="home"
            rightAction={
                canEdit ? { label: 'Edit', onPress: handleEdit } : undefined
            }
          >
            <View className="gap-2">
              {guide.home_info.address && (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Address:</Text>
                  <Text className="text-brown-800 flex-1">{guide.home_info.address}</Text>
                </View>
              )}
              {guide.home_info.wifi_name && (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">WiFi:</Text>
                  <Text className="text-brown-800 flex-1">{guide.home_info.wifi_name}</Text>
                </View>
              )}
              {guide.home_info.wifi_password && (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Password:</Text>
                  <View className="flex-1">
                    <SensitiveValue value={guide.home_info.wifi_password} label="WiFi password" />
                  </View>
                </View>
              )}
              {guide.home_info.door_code && (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Door Code:</Text>
                  <View className="flex-1">
                    <SensitiveValue value={guide.home_info.door_code} label="door code" />
                  </View>
                </View>
              )}
              {guide.home_info.alarm_code && (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Alarm Code:</Text>
                  <View className="flex-1">
                    <SensitiveValue value={guide.home_info.alarm_code} label="alarm code" />
                  </View>
                </View>
              )}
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
              {guide.home_info.trash_day && (
                <View className="flex-row">
                  <Text className="text-tan-500 w-28">Trash Day:</Text>
                  <Text className="text-brown-800 flex-1">{guide.home_info.trash_day}</Text>
                </View>
              )}
              {guide.home_info.notes && (
                <View className="mt-2">
                  <Text className="text-tan-500">Notes:</Text>
                  <Text className="text-brown-800">{guide.home_info.notes}</Text>
                </View>
              )}
              {!guide.home_info.address &&
                !guide.home_info.wifi_name &&
                !guide.home_info.door_code && (
                  <Text className="text-tan-500">No home information added.</Text>
                )}
            </View>
          </SectionHeader>

          {/* Travel Itinerary */}
          {guide.travel_itinerary && (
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
          )}

          {/* Additional Notes, EXPANDED.
              This section only renders when there is something in it, so
              collapsing it hid content that was known to exist. It matters
              because Quick Trip Setup writes the sitter's arrival and departure
              times in here as a sentence — the guide has no field of its own
              for them — so an owner finishing the wizard landed on a guide
              showing no evidence those times had been saved at all. */}
          {guide.additional_notes && (
            <SectionHeader title="Additional Notes" icon="notes">
              <Text className="text-brown-600">{guide.additional_notes}</Text>
            </SectionHeader>
          )}

          {/* Quick Actions */}
          <View className="gap-3 mt-4">
            <Button title="Daily Routine Checklist" icon="guide" onPress={handleDailyRoutine} variant="primary" />
            <Button title="Home Care Details" icon="home" onPress={handleHomeCare} variant="outline" />
            {/* Deliberately available to BOTH roles. For an owner it answers
                "has anyone been in since Tuesday" without having to ask; for a
                sitter it is the record of work they did, which is the half that
                matters if it is ever questioned. */}
            <Button
              title="Visit History" icon="calendar"
              onPress={() => (navigation as any).navigate('VisitHistory', { guideId })}
              variant="outline"
            />
          </View>

          {/* Action Buttons */}
          <View className="gap-3 mt-6 mb-8">
            {/* Same button, honest label. A sitter can now READ the sheet
                (migration 0023) but never commissions one, so promising them
                "Generate" was promising something the screen refuses. */}
            {/* Where cheat sheets live now that Home has no button for them:
                a sheet always belongs to one guide, so it is reached from that
                guide. The subtitle says what it is FOR, which the old
                "Generate AI Cheat Sheet" did not: paper that works when the
                sitter's phone has no signal. */}
            <Button
              title="Printable Cheat Sheet" icon="print"
              subtitle={
                canEdit
                  ? 'One page for the fridge or counter. Works when your sitter has no internet.'
                  : 'The one-page version of this guide'
              }
              onPress={handleAICheatSheet}
              variant="primary"
            />
            {/* Share is owner-only. It mints a PUBLIC, unauthenticated URL to
                the household's pet data and retires the guide's existing links
                — not something to offer the person you hired to feed the cat.
                RLS refuses it either way, but only after the screen has already
                started writing. Export as PDF stays: it is read-only, and a
                sitter wanting the guide on paper is the whole point. */}
            {canEdit ? <Button title="Share Guide" icon="share-link" onPress={handleShare} variant="outline" /> : null}
            <Button
              title="Export as PDF" icon="document"
              subtitle="The whole guide, every page"
              onPress={handleExportPDF}
              variant="outline"
            />
            {canEdit ? (
              <>
                <Button title="Duplicate Guide" icon="guide" onPress={handleDuplicate} variant="secondary" />
                <Button title="Delete Guide" icon="delete" onPress={handleDelete} variant="outline" />
              </>
            ) : null}
          </View>
        </ScreenContainer>
      </ScrollView>
    </View>
  );
}
