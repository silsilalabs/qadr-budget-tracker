-- Seed legacy duplicate category names before the name integrity migration.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'cat-a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'cat-b@example.test');
insert into public.qadr_categories (id, user_id, name) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Food'),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', ' food ');
