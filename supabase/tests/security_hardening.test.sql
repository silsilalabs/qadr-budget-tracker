-- Table privileges for the API roles and push endpoint validation.
\set ON_ERROR_STOP 1
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- anon has no table privileges at all.
select pg_temp.expect(not exists (
  select 1 from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and table_name like 'qadr\_%'),
  'anon has no privileges on any qadr table');
select pg_temp.expect(not has_table_privilege('anon', 'public.' || t, p), 'anon has no ' || p || ' on ' || t)
  from unnest(array['qadr_encrypted_sms_clusters', 'qadr_fx_rates', 'qadr_learned_templates', 'qadr_user_settings']) t,
       unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES']) p;

-- authenticated never gets TRUNCATE, TRIGGER or REFERENCES.
select pg_temp.expect(not exists (
  select 1 from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema = 'public' and table_name like 'qadr\_%'
     and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')),
  'authenticated has no TRUNCATE, TRIGGER or REFERENCES on qadr tables');
select pg_temp.expect((select array_agg(privilege_type::text) from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema = 'public' and table_name = 'qadr_fx_rates') = array['SELECT'],
  'authenticated can only read qadr_fx_rates');
select pg_temp.expect(has_table_privilege('authenticated', 'public.qadr_transactions', 'SELECT, INSERT, UPDATE, DELETE'),
  'authenticated keeps normal access to transactions');
select pg_temp.expect(has_table_privilege('service_role', 'public.qadr_fx_rates', 'INSERT, UPDATE, DELETE, TRUNCATE'),
  'service_role keeps its grants on qadr_fx_rates');

-- Push endpoints.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select pg_temp.fails(format('insert into public.qadr_push_subscriptions (endpoint) values (%L)', e), 'rejects push endpoint ' || e)
  from unnest(array[
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://127.0.0.1/push',
    'https://169.254.169.254/latest/meta-data',
    'https://localhost/push',
    'https://api.localhost/push',
    'https://10.0.0.5/push',
    'https://172.16.0.1/push',
    'https://192.168.1.1/push',
    'https://[::1]/push',
    'https://2130706433/push',
    'https://0x7f.0.0.1/push',
    'https://printer.local/push',
    'https://metadata.google.internal/push',
    'https://user:pass@fcm.googleapis.com/fcm/send/abc',
    'https://evil.example.com@127.0.0.1/push',
    'https://fcm.googleapis.com/fcm/send/a b',
    'https://fcm.googleapis.com/fcm/send/a' || chr(10) || 'b',
    'https://intranet/push',
    'ftp://fcm.googleapis.com/x'
  ]) e;
insert into public.qadr_push_subscriptions (endpoint) select e from unnest(array[
  'https://fcm.googleapis.com/fcm/send/abc123:APA91b-x_y',
  'https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB',
  'https://web.push.apple.com/QGx1Zr3_example',
  'https://wns2-par02p.notify.windows.com/w/?token=BQYAAA%3d%3d',
  'https://push.example.com/1'
]) e;
select pg_temp.expect((select count(*) from public.qadr_push_subscriptions) = 5, 'accepts real browser push endpoints');
select pg_temp.fails($$update public.qadr_push_subscriptions set endpoint = 'https://127.0.0.1/x' where endpoint = 'https://push.example.com/1'$$,
  'rejects changing an endpoint to a loopback address');
reset role;
\echo ALL SECURITY HARDENING CHECKS PASSED
