-- Seed legacy duplicates before the name integrity migration.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'name-a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'name-b@example.test');
insert into public.qadr_accounts (id, user_id, name) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', U&'Caf\00E9'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', U&' CAFE\0301 ');
