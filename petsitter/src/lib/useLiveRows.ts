import { useEffect, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * Calls `onChange` when rows in `table` change, over Supabase Realtime, so a
 * screen can refetch the moment a sitter ticks a task or posts a check-in
 * instead of waiting for a reload or the next poll.
 *
 * The table must be in the supabase_realtime publication (migration 0053).
 * Realtime checks each INSERT/UPDATE against the reader's RLS select policy,
 * so nobody hears about another household's rows.
 *
 * DELETE is the exception. Postgres cannot test RLS on a row that is gone,
 * so Realtime sends every delete on the table to every listener, carrying
 * only the primary key, and a column filter cannot apply to it. `isKnownId`
 * keeps those to the ones that matter: a delete fires `onChange` only when
 * its id is one this screen is showing.
 *
 * The callback is the payload's hint, not the data: callers refetch through
 * their normal path, which keeps names, joins and ordering in one place.
 */
export function useLiveRows({
  table,
  column,
  value,
  onChange,
  isKnownId,
}: {
  table: 'task_completions' | 'sitter_checkins';
  /** Column the INSERT/UPDATE filter matches, e.g. guide_id. */
  column: string;
  /** Value to match; nothing subscribes while it is empty. */
  value: string | null | undefined;
  onChange: () => void;
  isKnownId: (id: string) => boolean;
}) {
  // Latest callbacks without resubscribing on every render.
  const onChangeRef = useRef(onChange);
  const knownRef = useRef(isKnownId);
  onChangeRef.current = onChange;
  knownRef.current = isKnownId;

  useEffect(() => {
    if (!value) return;
    const channel = supabase
      .channel(`live:${table}:${value}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table, filter: `${column}=eq.${value}` },
        () => onChangeRef.current()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table, filter: `${column}=eq.${value}` },
        () => onChangeRef.current()
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table },
        (payload: RealtimePostgresChangesPayload<{ id: string }>) => {
          const id = (payload.old as { id?: string } | undefined)?.id;
          if (id && knownRef.current(id)) onChangeRef.current();
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [table, column, value]);
}
