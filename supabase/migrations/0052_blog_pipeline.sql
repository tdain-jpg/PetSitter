-- Blog pipeline: research topics, drafts awaiting Tim's approval, and what
-- was published. Written and read only by the blog-pipeline Edge Function
-- (service role) and, through it, the GitHub Actions schedule. RLS is on with
-- no policies: no app user can see or touch these rows.
--
-- Flow: research adds blog_topics (status 'new') -> draft picks one, writes a
-- blog_drafts row ('pending') and emails Tim -> Tim approves or rejects from
-- the email -> the Tue/Fri publish run takes the oldest 'approved' draft,
-- commits it to the repo and marks it 'published'.

create table public.blog_topics (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  angle text,
  pillar text not null check (pillar in ('plan', 'leave', 'take', 'fix')),
  cta text not null default 'plus' check (cta in ('plus', 'pro')),
  source_urls text[] not null default '{}',
  status text not null default 'new'
    check (status in ('new', 'drafted', 'used', 'rejected')),
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create index blog_topics_status_created on public.blog_topics (status, created_at);

create table public.blog_drafts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid references public.blog_topics (id) on delete set null,
  slug text not null unique,
  title text not null,
  description text not null,
  pillar text not null check (pillar in ('plan', 'leave', 'take', 'fix')),
  cta text not null check (cta in ('plus', 'pro')),
  tags text[] not null default '{}',
  body text not null,            -- Markdown, no frontmatter
  banner jsonb not null,         -- { headline, subline }
  social jsonb not null,         -- [{ format, headline, lines[], caption, first_comment, day }]
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'published')),
  token_hash text not null,      -- sha256 of the approve/reject link token
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  published_at timestamptz
);

create index blog_drafts_status_created on public.blog_drafts (status, created_at);

alter table public.blog_topics enable row level security;
alter table public.blog_drafts enable row level security;
