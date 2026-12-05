-- 0055: count-and-claim AI allowances in one locked step.
--
-- Security audit 2026-12-03 (run 1) confirmed two ways past the AI spending
-- limits by sending many requests at once:
--   * generate-pet-bio counted its 10-a-day bios in app_events but wrote its
--     own row only AFTER the paid call, so every request that started during a
--     generation saw the same count and was billed (40 of 40 admitted).
--   * generate-cheat-sheet claimed its free slot before the call (0014), but
--     the count read and the claim insert were separate round trips, so a
--     synchronized burst still got 2-5x the 8-an-hour limit.
--
-- Both now call one of these functions instead. Each takes a per-user
-- transaction advisory lock, counts the window(s), and inserts the claim only
-- if there is room, so concurrent requests for the same user queue up behind
-- the lock and each sees the claims before it. They return the new row's id
-- (the caller deletes it again if the paid call never happened) or null when
-- the user is at the limit. The limits stay in the Edge Functions, which pass
-- them in.
--
-- Service role only: called from Edge Functions, never from the app.

create or replace function public.claim_free_generation(
  p_user uuid,
  p_household uuid,
  p_guide uuid,
  p_burst_limit int,
  p_burst_window interval,
  p_daily_limit int,
  p_daily_window interval
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_user is null then
    raise exception 'claim_free_generation: user required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai_free_generations:' || p_user::text, 0));
  if (select count(*) from ai_free_generations
       where user_id = p_user and created_at > now() - p_burst_window) >= p_burst_limit
     or (select count(*) from ai_free_generations
       where user_id = p_user and created_at > now() - p_daily_window) >= p_daily_limit then
    return null;
  end if;
  insert into ai_free_generations (user_id, household_id, guide_id)
  values (p_user, p_household, p_guide)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.claim_ai_event(
  p_user uuid,
  p_event text,
  p_limit int,
  p_window interval,
  p_props jsonb default '{}'::jsonb
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  if p_user is null then
    raise exception 'claim_ai_event: user required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('app_events:' || p_event || ':' || p_user::text, 0));
  if (select count(*) from app_events
       where user_id = p_user and event = p_event and created_at > now() - p_window) >= p_limit then
    return null;
  end if;
  insert into app_events (user_id, event, props)
  values (p_user, p_event, coalesce(p_props, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.claim_free_generation(uuid, uuid, uuid, int, interval, int, interval) from public, anon, authenticated;
revoke all on function public.claim_ai_event(uuid, text, int, interval, jsonb) from public, anon, authenticated;
grant execute on function public.claim_free_generation(uuid, uuid, uuid, int, interval, int, interval) to service_role;
grant execute on function public.claim_ai_event(uuid, text, int, interval, jsonb) to service_role;

-- app_events counts by (user_id, event, created_at) now on every bio request;
-- the existing index is (event, created_at) only.
create index if not exists app_events_user_event_created_idx
  on public.app_events (user_id, event, created_at desc);
