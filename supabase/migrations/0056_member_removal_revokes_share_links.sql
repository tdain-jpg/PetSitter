-- 0056: removing a household member turns off the share links they made.
--
-- Security audit 2026-12-03 (run 1): share links are bearer links. resolve_share
-- (0007) hands anyone holding an active code the guide as it is NOW, including
-- door, alarm and wifi codes. Removing a member (or a member leaving) deleted
-- only the membership row, so links that member had created kept working,
-- and they kept seeing the household's current codes. The removal dialog
-- promises "They will lose access to the pets and guides shared in <household>".
--
-- This trigger deactivates, in the same transaction as the removal, every
-- active link the departing member created on that household's guides. It does
-- not touch links other members made: those may be in a sitter's hands right
-- now, and turning them off silently would break a trip in progress. An owner
-- who wants those rotated can still do it on the Share screen.
--
-- Account deletion already removes a user's links (share_links.user_id has
-- ON DELETE CASCADE), and deleting a household cascades its guides and links;
-- in both cases this trigger finds nothing left to update.

create or replace function public.revoke_share_links_of_removed_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.share_links sl
     set is_active = false
    from public.guides g
   where sl.guide_id = g.id
     and g.household_id = old.household_id
     and sl.user_id = old.user_id
     and sl.is_active;
  return old;
end;
$$;

revoke execute on function public.revoke_share_links_of_removed_member()
  from public, anon, authenticated;

drop trigger if exists household_members_revoke_share_links on public.household_members;
create trigger household_members_revoke_share_links
  after delete on public.household_members
  for each row execute function public.revoke_share_links_of_removed_member();
