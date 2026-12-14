-- Connect Zewar: a person's link from this app to their Zewar jewellery portfolio.
--
-- Each signed-in person can hold one link. The zewar-link Edge Function keeps it: it trades
-- the one-time code from Zewar for a link token, stores the token here, and fetches the
-- totals of their Zewar pieces by metal and purity. The app values those totals with its own
-- live metal price and shows them as one read-only Net Worth item.
--
-- The token is only ever read by the Edge Function with the service role. The browser has no
-- access to this table at all, so the token can't leak to a page script.
--
-- Additive only: one new table. Safe to run once; it stops at the first statement if it was
-- run before.
--
-- Rollback (after rolling back the UI and the zewar-link function):
--   drop table if exists public.qadr_zewar_links;

begin;

create table public.qadr_zewar_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- Zewar's link token. Zewar keeps only a hash of it.
  token text not null check (token ~ '^zwt_[A-Za-z0-9_-]{20,100}$'),
  -- The Net Worth item that shows the Zewar total.
  item_id uuid references public.qadr_net_worth_items(id) on delete set null,
  -- The last totals Zewar sent: [{ metal, fineness, pieceCount, weightMg, stonesFils, costFils }].
  summary jsonb not null default '[]'::jsonb check (jsonb_typeof(summary) = 'array'),
  -- True for a day after linking, while Zewar accepts holdings moved over from this app.
  can_import boolean not null default false,
  synced_at timestamptz,
  created_at timestamptz not null default now()
);

create index qadr_zewar_links_item_id_idx on public.qadr_zewar_links (item_id);

-- No policies: signed-in people can't read or change this table directly.
alter table public.qadr_zewar_links enable row level security;

revoke all on public.qadr_zewar_links from anon, authenticated;
grant select, insert, update, delete on public.qadr_zewar_links to service_role;

commit;
