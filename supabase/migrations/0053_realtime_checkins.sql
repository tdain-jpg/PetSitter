-- Live check-ins: the owner sees a sitter's ticks and notes as they happen.
--
-- Adds the two tables the owner watches to Supabase Realtime's publication.
-- Realtime runs each INSERT/UPDATE through the subscriber's RLS select
-- policy before sending it, so the existing policies decide who hears what:
--   task_completions: household members (0007) and connected sitters (0020)
--   sitter_checkins:  household members and connected sitters (0017)
--
-- Replica identity stays default on purpose. A DELETE then carries only the
-- primary key, which is all Realtime may send for a row whose RLS it cannot
-- test, and is all the app uses (useLiveRows matches it against ids already
-- on screen and refetches).
--
-- Nothing else changes: no columns, no policies, no triggers.

alter publication supabase_realtime add table public.task_completions, public.sitter_checkins;
