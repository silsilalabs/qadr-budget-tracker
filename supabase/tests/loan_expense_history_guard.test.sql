\set ON_ERROR_STOP 1
create function pg_temp.expect(ok boolean, label text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.fails(q text, code text, label text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then
       if sqlstate <> code then raise; end if;
       raise notice 'ok: %', label; return;
     end; raise exception 'FAILED: % (no error)', label; end $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a', 'owner@example.test'),
 ('00000000-0000-0000-0000-00000000000b', 'other@example.test');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
insert into public.qadr_accounts (id, name) values
 ('20000000-0000-0000-0000-0000000000a1', 'Fixture checking'),
 ('20000000-0000-0000-0000-0000000000a2', 'Fixture savings');
insert into public.qadr_recurring (id, name, type, account_id, amount, start_date)
values
 ('40000000-0000-0000-0000-000000000001','Loan expense','expense','20000000-0000-0000-0000-0000000000a1',5000,'2026-12-01'),
 ('40000000-0000-0000-0000-000000000002','Ordinary','expense','20000000-0000-0000-0000-0000000000a1',5000,'2026-12-01');
insert into public.qadr_transactions (id,type,amount,account_id,date,payee) values
 ('30000000-0000-0000-0000-000000000001','expense',5000,'20000000-0000-0000-0000-0000000000a1','2026-11-01','Fixture loan'),
 ('30000000-0000-0000-0000-000000000002','expense',5000,'20000000-0000-0000-0000-0000000000a1','2026-11-01','Ordinary expense'),
 ('30000000-0000-0000-0000-000000000003','expense',5000,'20000000-0000-0000-0000-0000000000a2','2026-11-01','Wrong account'),
 ('30000000-0000-0000-0000-000000000004','expense',5000,'20000000-0000-0000-0000-0000000000a1','2026-11-01','Already linked'),
 ('30000000-0000-0000-0000-000000000005','expense',5000,'20000000-0000-0000-0000-0000000000a1','2026-11-01','Concurrent case');
insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
select '40000000-0000-0000-0000-000000000002'::uuid,'2026-11-01'::date,'30000000-0000-0000-0000-000000000004'::uuid
from generate_series(1,2);
select pg_temp.expect((select count(*) from public.qadr_recurring_occurrences)=2, 'ordinary duplicate behavior is unchanged');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id,loan_history_link)
 values ('40000000-0000-0000-0000-000000000001','2026-11-03','30000000-0000-0000-0000-000000000001',true)$$,'23514','the server does not accept a date off the schedule cadence');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id,loan_history_link)
 values ('40000000-0000-0000-0000-000000000001','2026-11-01','30000000-0000-0000-0000-000000000004',true)$$,'23505','cannot claim an already-linked ordinary expense');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id,loan_history_link)
 values ('40000000-0000-0000-0000-000000000001','2026-11-01','30000000-0000-0000-0000-000000000003',true)$$,'23514','wrong account cannot become a historical payment');
insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id,loan_history_link)
 values ('40000000-0000-0000-0000-000000000001','2026-11-01','30000000-0000-0000-0000-000000000001',true);
select pg_temp.expect((select match_reason from public.qadr_recurring_occurrences where loan_history_link)='Linked from loan expense history','new historical link gets a durable backup marker');
update public.qadr_recurring_occurrences set loan_history_link=false,match_reason='Manual link' where loan_history_link;
select pg_temp.expect((select count(*) from public.qadr_recurring_occurrences where loan_history_link and match_reason='Linked from loan expense history')=1,'older client edits cannot drop a guarded claim');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
 values ('40000000-0000-0000-0000-000000000002','2026-12-01','30000000-0000-0000-0000-000000000001')$$,'23505','ordinary linker cannot take a protected transaction');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
 values ('40000000-0000-0000-0000-000000000001','2026-11-01','30000000-0000-0000-0000-000000000002')$$,'23505','ordinary linker cannot take a protected scheduled date');
select pg_temp.expect((select count(*) from public.qadr_transactions)=5,'guard adds no ledger transaction');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select pg_temp.expect(not exists(select from public.qadr_recurring_occurrences),'nonowner cannot read the link or loan history');
reset role;
