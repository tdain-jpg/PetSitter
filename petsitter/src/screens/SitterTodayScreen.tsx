import { useCallback, useEffect, useRef, useState } from 'react';
import { safeGoBack } from '../lib/goBack';
import { View, Text, ScrollView, Pressable, RefreshControl, Animated } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, ScreenContainer, ListSkeleton } from '../components';
import { CheckMark } from '../components/CheckMark';
import { Icon } from '../components/Icon';
import { IconLabel } from '../components/IconLabel';
import { DURATION, EASE_OUT, NATIVE_DRIVER, useReducedMotion } from '../lib/motion';
import { useData } from '../contexts';
import { dataService } from '../services';
import { friendlyError } from '../lib/errors';
import { toLocalDateKey } from '../lib/dates';
import { formatTaskTime } from '../lib/routineTasks';
import { COLORS } from '../constants';
import type { SitterTodayGroup, SitterTodayRow } from '../types';
import type { SitterTodayScreenProps } from '../navigation/types';

/**
 * Everything due today, across every client, in one list.
 *
 * The per-guide checklist answers "what does this household need". A sitter
 * with four clients had to open four guides to answer the question they
 * actually have, which is "what is next". This is that question.
 *
 * GROUPED BY TIME BLOCK, NOT BY HOUSEHOLD. Standing in somebody's kitchen at
 * 7am, the sitter needs the morning — all of it, from every house — not a
 * directory of houses. The household name rides on every row instead, because
 * without it "Feed Juno" is ambiguous the moment two clients own a Juno.
 *
 * Ticking here writes the same completion row the per-guide screen writes,
 * through the same adapter call, so the two views cannot disagree about what
 * has been done. `completed_by` is not sent from either: migration 0026 pins it
 * server-side from auth.uid(), and the person with the most reason to misreport
 * who fed the dog is the person who was supposed to.
 */
export function SitterTodayScreen({ navigation }: SitterTodayScreenProps) {
  const { markTaskComplete, markTaskIncomplete } = useData();
  const [groups, setGroups] = useState<SitterTodayGroup[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Taps in flight, keyed guideId:taskId, holding the state the sitter just
  // asked for. The row shows THIS immediately instead of greying out for a
  // round trip; if the write fails the entry is dropped and the row falls
  // back to what the server last said.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState(false);
  // A tick that did not save, said on the row itself. It used to be a modal
  // alert: a sitter mid-round, one-handed, had to stop and dismiss a dialog,
  // and once it was gone nothing showed WHICH task had not saved.
  const [saveError, setSaveError] = useState<{ key: string; reason: string } | null>(null);

  const today = toLocalDateKey(new Date());

  const load = useCallback(async () => {
    try {
      setGroups(await dataService.getSitterToday(today));
      setFailed(false);
    } catch {
      // A failed read must not render as "nothing to do today". That reads as
      // a finished day, and a sitter who believes it does not feed anybody.
      setGroups(null);
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [today]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const isDone = (row: SitterTodayRow) => pending[`${row.guideId}:${row.task.id}`] ?? row.completed;

  const toggle = async (row: SitterTodayRow) => {
    const key = `${row.guideId}:${row.task.id}`;
    if (key in pending) return; // one write per task at a time
    const want = !row.completed;
    setPending((p) => ({ ...p, [key]: want }));
    setSaveError((e) => (e?.key === key ? null : e));
    try {
      if (!want) {
        await markTaskIncomplete(row.guideId, row.task.id, today);
      } else {
        await markTaskComplete({
          task_id: row.task.id,
          guide_id: row.guideId,
          date: today,
          completed_at: new Date().toISOString(),
        });
      }
      // Flip locally rather than refetching: a refetch here costs a read per
      // client household, and the answer is already known.
      setGroups((prev) =>
        prev?.map((group) => ({
          ...group,
          rows: group.rows.map((r) =>
            r.guideId === row.guideId && r.task.id === row.task.id ? { ...r, completed: want } : r
          ),
        })) ?? prev
      );
    } catch (error: any) {
      setSaveError({ key, reason: friendlyError(error, 'Check your connection.') });
    } finally {
      setPending((p) => {
        const { [key]: _drop, ...rest } = p;
        return rest;
      });
    }
  };

  const total = groups?.reduce((n, g) => n + g.rows.length, 0) ?? 0;
  const done = groups?.reduce((n, g) => n + g.rows.filter(isDone).length, 0) ?? 0;
  const allDone = total > 0 && done === total;

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      <View className="px-4 pt-12 pb-4 bg-cream-50 border-b border-tan-200">
        <ScreenContainer variant="content">
          <View className="flex-row items-center justify-between">
            <Button title="Back" back onPress={() => safeGoBack(navigation)} variant="outline" />
            <Button
              title="My Clients"
              onPress={() => navigation.navigate('SitterHome')}
              variant="outline"
            />
          </View>
          <View className="mt-4">
            <Text className="text-2xl font-bold text-brown-800">Today</Text>
            {/* The finish lands HERE, in the header that never scrolls. The
                all-done card sits at the top of the list, which is exactly
                where a sitter who just ticked the last task near the bottom
                is not looking. */}
            {allDone ? (
              <View accessibilityLiveRegion="polite" aria-live="polite">
                <IconLabel icon="celebration" size={24} className="text-secondary-600 font-bold">
                  {`All ${total} done for today`}
                </IconLabel>
              </View>
            ) : (
              <Text className="text-tan-500">
                {loading || total === 0 ? 'Across all your clients' : `${done} of ${total} done`}
              </Text>
            )}
            {!loading && total > 0 ? <DayProgress done={done} total={total} /> : null}
          </View>
        </ScreenContainer>
      </View>

      <ScrollView
        className="flex-1 p-4"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={COLORS.secondary}
          />
        }
      >
        <ScreenContainer variant="content">
          {loading ? (
            <View className="pt-2" accessibilityLabel="Loading" aria-busy>
              <ListSkeleton count={4} />
            </View>
          ) : failed ? (
            /* Distinct from "nothing due": silence here would be a lie with
               consequences. */
            <Card className="mb-4">
              <Text className="text-lg font-semibold text-brown-800 mb-1">
                Could not load today
              </Text>
              <Text className="text-brown-700 leading-6 mb-4">
                Your list is not showing because the app could not reach the server. It is not
                that there is nothing to do. Pull down to try again.
              </Text>
              <Button title="Try again" onPress={() => void load()} />
            </Card>
          ) : total === 0 ? (
            <Card className="mb-4">
              <Text className="text-lg font-semibold text-brown-800 mb-1">
                Nothing scheduled today
              </Text>
              <Text className="text-brown-700 leading-6">
                None of your clients have a guide covering today. When an owner sets trip dates
                that include today, their routine appears here automatically.
              </Text>
            </Card>
          ) : (
            <>
              {allDone ? <AllDone total={total} /> : null}

              {groups?.map((group) => (
                <View key={group.block} className="mb-5">
                  {/* Time-of-day icons from the brand set (block ids match the icon names). */}
                  <IconLabel icon={group.block} size={24} className="text-lg font-bold text-secondary-600" wrapClassName="mb-2">
                    {group.label}
                  </IconLabel>
                  {group.rows.map((row) => {
                    const key = `${row.guideId}:${row.task.id}`;
                    const checked = isDone(row);
                    return (
                      <Pressable
                        key={key}
                        onPress={() => void toggle(row)}
                        accessibilityRole="checkbox"
                        aria-checked={checked}
                        accessibilityState={{ checked }}
                        accessibilityLabel={`${row.task.title}, for ${row.householdName}${
                          checked ? ', done' : ''
                        }${saveError?.key === key ? ", didn't save" : ''}`}
                        style={{ minHeight: 44 }}
                        className={`border rounded-xl px-4 py-3 mb-2 flex-row items-center ${
                          checked ? 'bg-primary-50 border-primary-200' : 'bg-cream-50 border-tan-200'
                        }`}
                      >
                        <View className="mr-3">
                          <CheckMark checked={checked} />
                        </View>
                        <View className="flex-1">
                          <Text
                            className={
                              checked
                                ? 'text-brown-600 line-through'
                                : 'text-brown-800 font-semibold'
                            }
                          >
                            {row.task.title}
                          </Text>
                          {/* The household is the disambiguator, so it is never
                              truncated away — two clients can own a Juno. */}
                          <Text className="text-primary-600 text-sm">{row.householdName}</Text>
                          {row.task.description ? (
                            <Text className="text-tan-500 text-sm">{row.task.description}</Text>
                          ) : null}
                          {saveError?.key === key ? (
                            <Text
                              accessibilityLiveRegion="polite"
                              aria-live="polite"
                              className="text-accent-600 text-sm font-semibold mt-1"
                            >
                              {`Didn't save. ${saveError.reason} Tap to try again.`}
                            </Text>
                          ) : null}
                        </View>
                        {row.task.time ? (
                          <Text className="text-tan-500 text-sm ml-2">{formatTaskTime(row.task.time)}</Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </>
          )}

          <View className="mb-8" />
        </ScreenContainer>
      </ScrollView>
    </View>
  );
}

/**
 * A thin bar under "3 of 8 done". The count says where the day stands; the
 * bar lets a sitter see it from arm's length with a lead in one hand.
 * Animated with scaleX from the left edge, so nothing reflows.
 */
function DayProgress({ done, total }: { done: number; total: number }) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(total ? done / total : 0)).current;
  useEffect(() => {
    Animated.timing(value, {
      toValue: total ? done / total : 0,
      duration: reduced ? 0 : DURATION.state,
      easing: EASE_OUT,
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [done, total, reduced, value]);
  return (
    <View
      className="mt-3 rounded-full bg-cream-300 overflow-hidden"
      style={{ height: 6 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={{
          height: 6,
          width: '100%',
          backgroundColor: COLORS.primary,
          transformOrigin: 'left',
          transform: [{ scaleX: value }],
        }}
      />
    </View>
  );
}

/**
 * The end of the day. It arrives instead of appearing, because finishing
 * every task across every client is the moment this screen exists for.
 * One short rise and fade; with reduced motion, the fade alone.
 */
function AllDone({ total }: { total: number }) {
  const reduced = useReducedMotion();
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: DURATION.arrival,
      easing: EASE_OUT,
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [enter]);
  const rise = reduced ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  return (
    <Animated.View
      style={{ opacity: enter, transform: [{ translateY: rise }] }}
    >
      <Card className="mb-4 bg-primary-50 border border-primary-200">
        <View className="flex-row items-center" style={{ gap: 12 }}>
          <Icon name="celebration" size={40} />
          <View className="flex-1">
            <Text className="text-lg font-bold text-secondary-600">Everything is done</Text>
            <Text className="text-brown-700 leading-6">
              All {total} tasks across your clients are ticked off. Nice work.
            </Text>
          </View>
        </View>
      </Card>
    </Animated.View>
  );
}
