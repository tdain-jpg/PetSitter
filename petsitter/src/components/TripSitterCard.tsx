import { IconLabel } from './IconLabel';
import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Image, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Card } from './Card';
import { Button } from './Button';
import { useData } from '../contexts';
import { dataService } from '../services';
import { showAlert, showConfirm } from '../lib/dialogs';
import { friendlyError } from '../lib/errors';
import { COLORS } from '../constants';
import type { Guide, HouseholdSitter } from '../types';
import { FREE_TRIPS, PLUS_PRICE } from '../lib/pricing';

/**
 * "Pet sitter for this trip", on the owner's view of a guide.
 *
 * A sitter connection covers the whole household, open-ended, so until 0034
 * there was no way to ask "will you take THIS trip", and nowhere for a sitter
 * to see what they had agreed to. Here the owner picks one of the household's
 * sitters; the sitter is emailed, answers in the app, and the owner sees the
 * answer here (and by email).
 *
 * Status is read from the guide, and kept locally after a change until the
 * refreshed guide arrives, so the card answers the tap immediately.
 */
const STATUS_TEXT: Record<string, string> = {
  requested: 'Asked. Waiting for their answer.',
  accepted: 'Accepted. They are covering this trip.',
  declined: "Declined. They can't take this one.",
};

export function TripSitterCard({ guide }: { guide: Guide }) {
  const navigation = useNavigation<any>();
  const { refreshGuides } = useData();
  // Every connection row, live or not, so the card can tell "removed" (a
  // revoked row) from "couldn't read it" (no row at all). Pickable sitters are
  // the live ones.
  const [allRows, setAllRows] = useState<HouseholdSitter[] | null>(null);
  const sitters = allRows?.filter((r) => r.status === 'invited' || r.status === 'active') ?? null;
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<{ id: string | null; status: string | null } | null>(null);

  const connectionId = local ? local.id : guide.sitter_connection_id ?? null;
  const status = local ? local.status : guide.sitter_status ?? null;

  useEffect(() => {
    // The refreshed guide has caught up with what we set; drop the override.
    if (local && guide.sitter_connection_id === local.id && (guide.sitter_status ?? null) === local.status) {
      setLocal(null);
    }
  }, [guide.sitter_connection_id, guide.sitter_status, local]);

  const load = useCallback(async () => {
    if (!guide.household_id) return;
    try {
      setAllRows(await dataService.getHouseholdSitters(guide.household_id));
    } catch {
      setAllRows([]);
    }
  }, [guide.household_id]);

  useEffect(() => {
    void load();
  }, [load]);

  const assigned = sitters?.find((s) => s.connection_id === connectionId) ?? null;
  const removed = !assigned && !!allRows?.some((r) => r.connection_id === connectionId);

  const choose = async (row: HouseholdSitter) => {
    setBusy(true);
    try {
      await dataService.setTripSitter(guide.id, row.connection_id);
      setLocal({ id: row.connection_id, status: 'requested' });
      setPicking(false);
      void refreshGuides();
      showAlert(
        'Request sent',
        row.status === 'invited'
          ? `We're emailing ${row.email}. Once they accept your sitter invitation, this trip will be waiting for them to accept.`
          : `We're emailing ${row.email}. You'll see their answer here, and we'll email you too.`
      );
    } catch (error: any) {
      // Free households get live-sitter trips for 2 trips a year (0045). The
      // limit is the server's; this only turns its refusal into an offer.
      if (String(error?.message ?? '').includes('owner_plan_required')) {
        const seePlus = await showConfirm({
          title: `You've used this year's ${FREE_TRIPS} free sitter trips`,
          message:
            `Plus gives your household a sitter on every trip, plus unlimited AI cheat sheets: ${PLUS_PRICE}. Share links and PDFs stay free either way.`,
          confirmLabel: 'See Plus',
          cancelLabel: 'Not now',
        });
        if (seePlus) navigation.navigate('UnlockCrown');
        return;
      }
      showAlert("Couldn't ask that sitter", friendlyError(error?.message, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    const ok = await showConfirm({
      title: 'Remove the sitter from this trip?',
      message: 'The trip will no longer show on their list. They keep access to your household until you remove them under Pet Sitters.',
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await dataService.setTripSitter(guide.id, null);
      setLocal({ id: null, status: null });
      void refreshGuides();
    } catch (error: any) {
      showAlert("Couldn't remove the sitter", friendlyError(error?.message, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-4">
      <IconLabel icon="paw" size={22} className="text-lg font-semibold text-brown-800" wrapClassName="mb-1">Pet sitter for this trip</IconLabel>

      {sitters === null ? (
        <View className="py-3">
          <ActivityIndicator color={COLORS.primary} />
        </View>
      ) : connectionId && !picking ? (
        <>
          <View className="flex-row items-center mb-1">
            {assigned?.photo_url ? (
              <Image source={{ uri: assigned.photo_url }} className="w-12 h-12 rounded-full mr-3" resizeMode="cover" />
            ) : null}
            <View className="flex-1">
              <Text className="text-brown-800 font-medium">
                {assigned?.sitter_name ?? assigned?.email ?? (removed ? 'A sitter no longer connected' : 'Your sitter')}
              </Text>
              {assigned?.business_name ? (
                <Text className="text-tan-600 text-sm">{assigned.business_name}</Text>
              ) : null}
              {assigned?.sitter_phone ? (
                <Text
                  className="text-primary-600 text-sm underline"
                  accessibilityRole="link"
                  onPress={() =>
                    Linking.openURL(`tel:${assigned.sitter_phone!.replace(/[^\d+]/g, '')}`).catch(() => {})
                  }
                >
                  {assigned.sitter_phone}
                </Text>
              ) : null}
            </View>
          </View>
          <Text
            className={`text-sm mb-3 ${status === 'accepted' ? 'text-primary-700' : 'text-tan-600'}`}
          >
            {assigned
              ? STATUS_TEXT[status ?? 'requested']
              : removed
                ? 'They were removed from your household, so this trip needs a new sitter.'
                : "We couldn't load their details just now. Try again in a moment."}
          </Text>
          <View className="flex-row flex-wrap" style={{ gap: 8 }}>
            <Button title="Choose someone else" onPress={() => setPicking(true)} variant="outline" disabled={busy} />
            <Button title="Remove" onPress={clear} variant="outline" disabled={busy} />
          </View>
        </>
      ) : sitters.length === 0 ? (
        <>
          <Text className="text-tan-600 mb-3">
            Invite your sitter first. They'll get an email, and then you can ask them to cover this trip.
          </Text>
          <Button title="Invite a sitter" onPress={() => navigation.navigate('Sitters')} variant="outline" />
        </>
      ) : (
        <>
          <Text className="text-tan-600 mb-3">
            Ask one of your sitters to cover this trip. They'll get an email, and it switches on their live
            checklist and check-ins for the trip. Your share link works for anyone either way.
          </Text>
          {sitters.map((s) => (
            <Pressable
              key={s.connection_id}
              onPress={() => choose(s)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`Ask ${s.email} to cover this trip`}
              style={{ minHeight: 48, opacity: busy ? 0.6 : 1 }}
              className="border border-primary-300 rounded-lg px-3 py-2 mb-2 justify-center"
            >
              <Text className="text-primary-700 font-medium">{s.sitter_name ?? s.email}</Text>
              {s.status === 'invited' ? (
                <Text className="text-tan-500 text-xs">Hasn't accepted your sitter invitation yet</Text>
              ) : null}
            </Pressable>
          ))}
          {picking ? (
            <Button title="Cancel" onPress={() => setPicking(false)} variant="outline" disabled={busy} />
          ) : null}
        </>
      )}
    </Card>
  );
}
