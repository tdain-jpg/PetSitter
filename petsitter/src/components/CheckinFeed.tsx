import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, Animated, AppState, Platform } from 'react-native';
import { Button } from './Button';
import { Card } from './Card';
import { Input } from './Input';
import { showAlert } from '../lib/showAlert';
import { showConfirm } from '../lib/dialogs';
import { useData } from '../contexts';
import { Checkin } from '../types';
import { personNameFromEmail } from '../utils';
import { COLORS } from '../constants';
import { DURATION, EASE_OUT, NATIVE_DRIVER, useReducedMotion } from '../lib/motion';
import { useLiveRows } from '../lib/useLiveRows';

/**
 * New check-ins arrive live over Supabase Realtime (useLiveRows, migration
 * 0053). The poll stays as a slow safety net for a dropped socket, a phone
 * that slept, or a network that blocks websockets.
 */
const POLL_MS = 120_000;

interface CheckinFeedProps {
  householdId: string;
  /** Hides the composer when false. Read-only viewers still see the feed. */
  canPost?: boolean;
}

export function CheckinFeed({ householdId, canPost = true }: CheckinFeedProps) {
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newNote, setNewNote] = useState('');
  const [posting, setPosting] = useState(false);
  const { getCheckins, addCheckin, deleteCheckin } = useData();
  // Ids already on screen. Anything outside this set on a later load is new
  // and arrives with an animation; the first load fills it silently, so
  // opening the feed does not animate every old update at once.
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  const loadCheckins = useCallback(
    async (quiet = false) => {
      try {
        if (!quiet) {
          setLoading(true);
          setError(null);
        }
        const data = await getCheckins(householdId);
        if (seen.current) {
          const known = seen.current;
          const arrived = data.filter((c) => !known.has(c.id)).map((c) => c.id);
          if (arrived.length) setFresh(new Set(arrived));
        }
        seen.current = new Set(data.map((c) => c.id));
        setCheckins(data);
      } catch (err) {
        // A failed background poll keeps what is already on screen; only a
        // load the person asked for reports the failure.
        if (!quiet) {
          setError('Could not load updates');
          console.error(err);
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [getCheckins, householdId]
  );

  useEffect(() => {
    seen.current = null;
    void loadCheckins();
  }, [loadCheckins]);

  useLiveRows({
    table: 'sitter_checkins',
    column: 'household_id',
    value: householdId,
    onChange: () => void loadCheckins(true),
    isKnownId: (id) => seen.current?.has(id) ?? false,
  });

  // Poll while the feed is open and the app is in front. A hidden tab or a
  // backgrounded phone asks nothing of the server.
  useEffect(() => {
    const visible = () =>
      Platform.OS === 'web'
        ? typeof document === 'undefined' || document.visibilityState === 'visible'
        : AppState.currentState === 'active';
    const timer = setInterval(() => {
      if (visible()) void loadCheckins(true);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [loadCheckins]);

  const handlePost = async () => {
    if (!newNote.trim()) {
      showAlert('Add a note', 'Please write something to share.');
      return;
    }

    try {
      setPosting(true);
      await addCheckin({
        householdId,
        note: newNote.trim(),
        guideId: null
      });
      setNewNote('');
      await loadCheckins(true);
    } catch (err) {
      showAlert('Could not post', (err as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const confirmed = await showConfirm({
      title: 'Delete this update?',
      message: 'It will disappear for everyone in the household.',
      confirmLabel: 'Delete',
      destructive: true
    });

    if (!confirmed) return;

    try {
      await deleteCheckin(id);
      await loadCheckins(true);
    } catch (err) {
      showAlert('Could not delete', (err as Error).message);
    }
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return 'just now';
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} minutes ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} hours ago`;

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'yesterday';

    return date.toLocaleDateString();
  };

  if (error) {
    return (
      <View className="p-4">
        <Text className="text-gray-700">{error}</Text>
        <View className="mt-2">
          <Button title="Try again" onPress={() => void loadCheckins()} />
        </View>
      </View>
    );
  }

  if (loading) {
    return (
      <View className="p-4">
        <Text className="text-tan-500">Loading updates...</Text>
      </View>
    );
  }

  return (
    <View className="flex-1">
      {canPost && (
        <Card className="mb-4 p-4">
          <Input
            value={newNote}
            onChangeText={setNewNote}
            placeholder="Fed Clark, all good"
            label="Add an update"
            multiline
            numberOfLines={3}
          />
          <View className="mt-2">
            <Button
              title="Post update"
              onPress={handlePost}
              loading={posting}
              disabled={posting}
            />
          </View>
        </Card>
      )}

      {checkins.length === 0 ? (
        <Text className="p-4 text-tan-500">
          {canPost 
            ? "No updates yet. Post one to let the household know how things are going." 
            : "No updates yet."}
        </Text>
      ) : (
        checkins.map(checkin => (
          <Arrival key={checkin.id} active={fresh.has(checkin.id)}>
          <Card className="mb-3 p-4">
            <Text className="text-gray-800">{checkin.note}</Text>
            <View className="flex-row justify-between items-center mt-2">
              <Text className="text-xs text-tan-500">
                {/* is_mine FIRST: seeing your own address quoted back at you
                    reads like somebody else wrote it.
                    Everyone else gets a NAME, not an address. This used to
                    print author_email raw, so an owner reading their sitter's
                    check-ins saw "tcdain+qasitter@gmail.com" — plus-addressing,
                    domain and all — where a person's name belongs. */}
                {checkin.is_mine
                  ? 'You'
                  : personNameFromEmail(checkin.author_email) ||
                    'Someone in this household'}
                {' '}
                • {formatTime(checkin.created_at)}
              </Text>
              {checkin.is_mine && (
                <Button
                  title="Delete"
                  onPress={() => handleDelete(checkin.id)}
                  variant="outline"
                />
              )}
            </View>
          </Card>
          </Arrival>
        ))
      )}
    </View>
  );
}

/**
 * A check-in that was not there a moment ago. It drops in from just above
 * and carries a teal ring that fades over a second and a half, so an owner
 * glancing back at the screen can tell which update is new. With reduced
 * motion there is no drop, only the ring.
 */
function Arrival({ active, children }: { active: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const enter = useRef(new Animated.Value(active ? 0 : 1)).current;
  const wash = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    if (!active) return;
    enter.setValue(0);
    wash.setValue(1);
    Animated.parallel([
      Animated.timing(enter, {
        toValue: 1,
        duration: DURATION.arrival,
        easing: EASE_OUT,
        useNativeDriver: NATIVE_DRIVER,
      }),
      Animated.timing(wash, {
        toValue: 0,
        duration: 1500,
        delay: DURATION.arrival,
        useNativeDriver: NATIVE_DRIVER,
      }),
    ]).start();
  }, [active, enter, wash]);

  const drop = reduced ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] });

  return (
    <Animated.View
      style={{ opacity: reduced ? 1 : enter, transform: [{ translateY: drop }] }}
      accessibilityLiveRegion={active ? 'polite' : 'none'}
    >
      {children}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 12,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: COLORS.primary,
          // A ring, not a fill: a tint laid over the card would wash out the
          // very note it is pointing at.
          opacity: wash,
        }}
      />
    </Animated.View>
  );
}
