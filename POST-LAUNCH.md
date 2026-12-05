# Pawstructions post-launch tracker

One item at a time. Tim ticks; Claude keeps this file up to date.
Started 2026-12-05.

## Doing now

- [ ] **Meta business verification:** SUBMITTED 2026-12-05 (sole proprietor Timathy C Dain, DBA Pawstructions; EIN letter uploaded; confirmed via support@pawstructions.com). Meta reviews in about 2 business days; Claude checks the status, then builds automatic Facebook and Instagram posting.
- [ ] **Blogs post on their own** (Claude, built 2026-12-05, waiting for "ship"): clean drafts publish automatically on Tue/Fri with a "Blog posted" email; drafts the voice check flags still come to Tim for approval.

## Tim's items

- [ ] **Live ticks check:** owner on one device, sitter on another; a ticked task should appear on the owner's screen within seconds.
- [ ] **Supabase sign-in protection:** turn on the "are you human" check (CAPTCHA) and email rate limits (Claude gives the clicks, then wires the app to it).
- [ ] **Pillowfort game, Sitter Rush:** first version building. Then the follow-up prompts, one at a time:
  - [ ] Shop between days (faster shoes, treat pouch, bike, van)
  - [ ] A client with no care guide (hidden quirks until they make one)
  - [ ] Hiring junior sitters (better at houses with a guide)
  - [ ] New neighborhood and a family that adopts a puppy

## Waiting on a date (Claude checks)

- [ ] **First article with the new art:** next publish day (Tue or Fri) after a draft is written.
- [ ] **Jan 5, 2027:** the test Plus subscription ends; confirm the household drops back to free.
- [ ] **First real sitter Pro trial:** the last paid path not yet proven with a real customer.

## Claude's queue (security audit leads, report in ~/security-audit-skill/PetSitter/run-1)

- [ ] Cap sitter invite and trip-request emails per recipient (anyone can currently send unlimited invite emails)
- [ ] Revoke two sitter helper functions that show other sitters' plan and client count
- [ ] Free-trip limit counted from a permanent record, not editable trip dates
- [ ] Billing portal opens only for the member who pays
- [ ] Pet photos stored per household, so a removed member can't replace them
- [ ] Safer sign-in links (PKCE) and the unverified-signup password question
- [ ] Cheat-sheet prompt size cap (cost)
- [ ] Website security headers (CSP, frame protection)
- [ ] Pin server package versions; tighten GitHub workflow permissions

## Social

- [ ] **Automatic Facebook and Instagram posting** from each blog post (after Meta verification): the Facebook posts and images already come with every article; next is posting them on schedule without Tim.
- [ ] Threads (separate setup, later)

## Parked ideas

- Live updates as a Plus feature (free gets daily summaries, Plus gets live)
- Biscuit cut-out art
- Home page wording: ticks show up as they happen
- Awin affiliate links (on hold per Tim, 2026-12-02)

## Done

- [x] 2026-12-03 Blog art drawn on Tim's Mac and built into the automatic blog (0fdb926)
- [x] 2026-12-05 Late blog art alert email (721ceab)
- [x] 2026-12-05 Whole-app security audit and its 4 fixes: blog links, AI limits, share links on member removal, old Crown grant (721ceab)
- [x] 2026-12-05 First real Plus purchase and cancel, both worked
- [x] 2026-12-05 Character drawings backed up in the repo (3fe101c)
