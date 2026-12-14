-- Qadr baseline schema for Supabase Cloud.
-- Generated on 2026-12-07 from a structure-only export of the self-hosted instance
-- (the old homelab database), so it matched production at the time. It already includes the
-- multi-currency, SMS triage and user profile changes.

set check_function_bodies = off;

create extension if not exists "pgcrypto" with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- Tables
create table public.qadr_accounts (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "type" text default 'current'::text not null,
  "opening_balance" bigint default 0 not null,
  "opening_date" date default CURRENT_DATE not null,
  "color" text default ''::text not null,
  "emoji" text,
  "currency" text default 'AED'::text not null,
  "credit_limit" bigint,
  "statement_day" integer,
  "payment_due_day" integer,
  "apr_bps" integer,
  "minimum_payment" bigint,
  "household_id" uuid,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_budgets (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "category_id" uuid not null,
  "amount" bigint default 0 not null,
  "start_month" text not null,
  "end_month" text,
  "household_id" uuid,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_capture_tokens (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "token_hash" text not null,
  "token_preview" text default ''::text not null,
  "enabled" boolean default true not null,
  "default_account_id" uuid,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_captured_alerts (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "source" text default 'email'::text not null,
  "subject" text default ''::text not null,
  "raw_text" text default ''::text not null,
  "raw_hash" text,
  "parsed_type" text default 'unknown'::text not null,
  "parsed_amount" bigint default 0 not null,
  "parsed_date" date,
  "parsed_payee" text default ''::text not null,
  "parsed_notes" text default ''::text not null,
  "account_hint" text default ''::text not null,
  "status" text default 'pending'::text not null,
  "created_at_iso" text default to_char((now() AT TIME ZONE 'utc'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) not null,
  "account_id" uuid,
  "suggested_category_id" uuid,
  "confidence" numeric,
  "top_suggestions" jsonb default '[]'::jsonb not null,
  "sms_sender" text,
  "card_last4" text,
  "transaction_id" uuid,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null,
  "parsed_currency" text,
  "parsed_original_amount" bigint,
  "parsed_fx_rate" numeric(20,10),
  "parsed_fx_rate_date" date,
  "parsed_fx_source" text,
  "parsed_fx_status" text,
  "warnings" jsonb,
  "sms_hash" text,
  "batch_id" text,
  "merchant_key" text,
  "txn_type" text
);
create table public.qadr_categories (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "household_id" uuid,
  "name" text default ''::text not null,
  "description" text default ''::text not null,
  "color" text default ''::text not null,
  "emoji" text,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_csv_presets (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "name_key" text default ''::text not null,
  "config" jsonb default '{}'::jsonb not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_encrypted_sms_clusters (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "cluster_hash" text not null,
  "sender_norm" text default ''::text not null,
  "message_count" integer default 1 not null,
  "salt_b64" text not null,
  "iv_b64" text not null,
  "ciphertext_b64" text not null,
  "created_at" timestamp with time zone default now() not null,
  "expires_at" timestamp with time zone default (now() + '7 days'::interval) not null
);
create table public.qadr_fx_rates (
  "base" text not null,
  "quote" text not null,
  "rate_date" date not null,
  "rate" numeric(20,10) not null,
  "provider" text not null,
  "fetched_at" timestamp with time zone default now() not null
);
create table public.qadr_goal_contributions (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "goal_id" uuid not null,
  "amount" bigint not null,
  "date" date default CURRENT_DATE not null,
  "transaction_id" uuid,
  "notes" text default ''::text not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_goals (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "target_amount" bigint default 0 not null,
  "current_amount" bigint default 0 not null,
  "target_date" date,
  "account_id" uuid,
  "color" text default ''::text not null,
  "emoji" text,
  "kind" text default 'savings'::text not null,
  "status" text default 'active'::text not null,
  "notes" text default ''::text not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_household_members (
  "id" uuid default gen_random_uuid() not null,
  "household_id" uuid not null,
  "user_id" uuid,
  "role" text default 'editor'::text not null,
  "status" text default 'pending'::text not null,
  "invite_code" text,
  "member_email" text,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_households (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "owner_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_learned_templates (
  "id" text not null,
  "user_id" uuid not null,
  "template_version" integer default 1 not null,
  "sender_norm" text default ''::text not null,
  "skeleton_hash" text not null,
  "pattern" jsonb not null,
  "field_map" jsonb default '{}'::jsonb not null,
  "direction" text not null,
  "txn_type" text default 'other'::text not null,
  "bank_id" text,
  "created_at" timestamp with time zone default now() not null,
  "hits" integer default 0 not null,
  "last_hit_at" timestamp with time zone,
  "updated_at" timestamp with time zone default now() not null
);
create table public.qadr_ml_examples (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "merchant_text" text default ''::text not null,
  "payee" text default ''::text not null,
  "amount" bigint default 0 not null,
  "category_id" uuid,
  "source" text default 'manual'::text not null,
  "model_version" text default ''::text not null,
  "suggested_category" text default ''::text not null,
  "accepted" boolean default false not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_ml_settings (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "learn_consent" boolean default false not null,
  "share_consent" boolean default false not null,
  "consent_version" text default ''::text not null,
  "consent_at" timestamp with time zone,
  "category_map" jsonb default '{}'::jsonb not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_net_worth_items (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "kind" text default 'asset'::text not null,
  "category" text default 'other_asset'::text not null,
  "current_value" bigint default 0 not null,
  "as_of_date" date default CURRENT_DATE not null,
  "notes" text default ''::text not null,
  "color" text default ''::text not null,
  "emoji" text,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_net_worth_snapshots (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "item_id" uuid not null,
  "value" bigint default 0 not null,
  "date" date default CURRENT_DATE not null,
  "notes" text default ''::text not null,
  "revision" integer default 1 not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_notification_log (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "dedup_key" text not null,
  "channel" text default 'email'::text not null,
  "event_type" text default ''::text not null,
  "period_key" text default ''::text not null,
  "subject" text,
  "sent_at" timestamp with time zone default now(),
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_notification_prefs (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "email_enabled" boolean default false not null,
  "upcoming_bill_enabled" boolean default false not null,
  "upcoming_bill_days" integer default 3 not null,
  "overdue_enabled" boolean default false not null,
  "budget_80_enabled" boolean default false not null,
  "budget_100_enabled" boolean default false not null,
  "weekly_digest_enabled" boolean default false not null,
  "digest_day" text default 'sun'::text not null,
  "timezone" text default 'Asia/Dubai'::text not null,
  "channels" jsonb default '{"email": false}'::jsonb not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_operations (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "key" text not null,
  "kind" text not null,
  "request_hash" text not null,
  "result" jsonb,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_push_subscriptions (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "endpoint" text not null,
  "p256dh" text default ''::text not null,
  "auth" text default ''::text not null,
  "user_agent" text,
  "created_at_iso" text default to_char((now() AT TIME ZONE 'utc'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text),
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_recurring (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "type" text default 'expense'::text not null,
  "amount" bigint default 0 not null,
  "amount_type" text default 'fixed'::text not null,
  "account_id" uuid not null,
  "category_id" uuid,
  "frequency" text default 'monthly'::text not null,
  "start_date" date default CURRENT_DATE not null,
  "end_date" date,
  "status" text default 'active'::text not null,
  "notes" text default ''::text not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null,
  "currency" text
);
create table public.qadr_recurring_occurrences (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "recurring_id" uuid not null,
  "occurrence_date" date not null,
  "transaction_id" uuid,
  "match_source" text,
  "match_reason" text,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_recurring_prefs (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "auto_detect" text default 'on'::text not null,
  "auto_match" text default 'auto'::text not null,
  "dismissed_keys" text default '[]'::text not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_rules (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "name" text default ''::text not null,
  "enabled" boolean default true not null,
  "priority" integer default 0 not null,
  "match_field" text default 'payee'::text not null,
  "match_type" text default 'contains'::text not null,
  "pattern" text default ''::text not null,
  "min_amount" bigint,
  "max_amount" bigint,
  "set_category_id" uuid,
  "add_tags" jsonb default '[]'::jsonb not null,
  "set_payee" text default ''::text not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);
create table public.qadr_transactions (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "type" text not null,
  "amount" bigint not null,
  "account_id" uuid not null,
  "to_account_id" uuid,
  "category_id" uuid,
  "date" date not null,
  "payee" text default ''::text not null,
  "notes" text default ''::text not null,
  "tags" jsonb default '[]'::jsonb not null,
  "splits" jsonb default '[]'::jsonb not null,
  "receipt" text,
  "original_amount" numeric,
  "original_currency" text,
  "fx_rate" numeric,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null,
  "fx_rate_date" date,
  "fx_source" text,
  "fx_status" text default 'exact'::text not null,
  "to_amount" bigint
);
create table public.qadr_user_settings (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "reporting_currency" text default 'AED'::text not null,
  "confirm_foreign_mode" text default 'always'::text not null,
  "confirm_foreign_threshold" bigint default 5000 not null,
  "created" timestamp with time zone default now() not null,
  "updated" timestamp with time zone default now() not null
);

-- Keys and checks, then foreign keys
alter table public.qadr_accounts add constraint "qadr_accounts_pkey" PRIMARY KEY (id);
alter table public.qadr_budgets add constraint "qadr_budgets_pkey" PRIMARY KEY (id);
alter table public.qadr_capture_tokens add constraint "qadr_capture_tokens_pkey" PRIMARY KEY (id);
alter table public.qadr_capture_tokens add constraint "qadr_capture_tokens_token_hash_key" UNIQUE (token_hash);
alter table public.qadr_capture_tokens add constraint "qadr_capture_tokens_user_id_key" UNIQUE (user_id);
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_pkey" PRIMARY KEY (id);
alter table public.qadr_categories add constraint "qadr_categories_pkey" PRIMARY KEY (id);
alter table public.qadr_csv_presets add constraint "qadr_csv_presets_pkey" PRIMARY KEY (id);
alter table public.qadr_csv_presets add constraint "qadr_csv_presets_user_id_name_key_key" UNIQUE (user_id, name_key);
alter table public.qadr_encrypted_sms_clusters add constraint "qadr_encrypted_sms_clusters_pkey" PRIMARY KEY (id);
alter table public.qadr_encrypted_sms_clusters add constraint "qadr_encrypted_sms_clusters_user_id_cluster_hash_key" UNIQUE (user_id, cluster_hash);
alter table public.qadr_fx_rates add constraint "qadr_fx_rates_pkey" PRIMARY KEY (base, quote, rate_date);
alter table public.qadr_goal_contributions add constraint "qadr_goal_contributions_pkey" PRIMARY KEY (id);
alter table public.qadr_goals add constraint "qadr_goals_pkey" PRIMARY KEY (id);
alter table public.qadr_household_members add constraint "qadr_household_members_invite_code_key" UNIQUE (invite_code);
alter table public.qadr_household_members add constraint "qadr_household_members_pkey" PRIMARY KEY (id);
alter table public.qadr_households add constraint "qadr_households_pkey" PRIMARY KEY (id);
alter table public.qadr_learned_templates add constraint "qadr_learned_templates_pkey" PRIMARY KEY (user_id, id);
alter table public.qadr_ml_examples add constraint "qadr_ml_examples_pkey" PRIMARY KEY (id);
alter table public.qadr_ml_settings add constraint "qadr_ml_settings_pkey" PRIMARY KEY (id);
alter table public.qadr_ml_settings add constraint "qadr_ml_settings_user_id_key" UNIQUE (user_id);
alter table public.qadr_net_worth_items add constraint "qadr_net_worth_items_pkey" PRIMARY KEY (id);
alter table public.qadr_net_worth_snapshots add constraint "qadr_net_worth_snapshots_pkey" PRIMARY KEY (id);
alter table public.qadr_notification_log add constraint "qadr_notification_log_pkey" PRIMARY KEY (id);
alter table public.qadr_notification_log add constraint "qadr_notification_log_user_id_dedup_key_key" UNIQUE (user_id, dedup_key);
alter table public.qadr_notification_prefs add constraint "qadr_notification_prefs_pkey" PRIMARY KEY (id);
alter table public.qadr_notification_prefs add constraint "qadr_notification_prefs_user_id_key" UNIQUE (user_id);
alter table public.qadr_operations add constraint "qadr_operations_pkey" PRIMARY KEY (id);
alter table public.qadr_operations add constraint "qadr_operations_user_id_key_key" UNIQUE (user_id, key);
alter table public.qadr_push_subscriptions add constraint "qadr_push_subscriptions_endpoint_key" UNIQUE (endpoint);
alter table public.qadr_push_subscriptions add constraint "qadr_push_subscriptions_pkey" PRIMARY KEY (id);
alter table public.qadr_recurring add constraint "qadr_recurring_pkey" PRIMARY KEY (id);
alter table public.qadr_recurring_occurrences add constraint "qadr_recurring_occurrences_pkey" PRIMARY KEY (id);
alter table public.qadr_recurring_prefs add constraint "qadr_recurring_prefs_pkey" PRIMARY KEY (id);
alter table public.qadr_recurring_prefs add constraint "qadr_recurring_prefs_user_id_key" UNIQUE (user_id);
alter table public.qadr_rules add constraint "qadr_rules_pkey" PRIMARY KEY (id);
alter table public.qadr_transactions add constraint "qadr_transactions_pkey" PRIMARY KEY (id);
alter table public.qadr_user_settings add constraint "qadr_user_settings_pkey" PRIMARY KEY (id);
alter table public.qadr_user_settings add constraint "qadr_user_settings_user_id_key" UNIQUE (user_id);
alter table public.qadr_accounts add constraint "qadr_accounts_currency_iso_chk" CHECK ((currency ~ '^[A-Z]{3}$'::text));
alter table public.qadr_accounts add constraint "qadr_accounts_opening_balance_check" CHECK ((abs(opening_balance) <= '100000000000'::bigint));
alter table public.qadr_accounts add constraint "qadr_accounts_type_check" CHECK ((type = ANY (ARRAY['current'::text, 'savings'::text, 'credit_card'::text, 'cash'::text, 'other'::text])));
alter table public.qadr_budgets add constraint "qadr_budgets_amount_check" CHECK (((amount >= 0) AND (amount <= '100000000000'::bigint)));
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_parsed_type_check" CHECK ((parsed_type = ANY (ARRAY['expense'::text, 'income'::text, 'unknown'::text])));
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_source_check" CHECK ((source = ANY (ARRAY['email'::text, 'shortcut'::text, 'sms_native'::text])));
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'imported'::text, 'dismissed'::text])));
alter table public.qadr_encrypted_sms_clusters add constraint "qadr_encrypted_sms_clusters_message_count_check" CHECK ((message_count >= 1));
alter table public.qadr_fx_rates add constraint "qadr_fx_rates_base_check" CHECK ((base ~ '^[A-Z]{3}$'::text));
alter table public.qadr_fx_rates add constraint "qadr_fx_rates_quote_check" CHECK ((quote ~ '^[A-Z]{3}$'::text));
alter table public.qadr_fx_rates add constraint "qadr_fx_rates_rate_check" CHECK ((rate > (0)::numeric));
alter table public.qadr_goals add constraint "qadr_goals_current_amount_check" CHECK (((current_amount >= 0) AND (current_amount <= '100000000000'::bigint)));
alter table public.qadr_goals add constraint "qadr_goals_kind_check" CHECK ((kind = ANY (ARRAY['savings'::text, 'sinking_fund'::text])));
alter table public.qadr_goals add constraint "qadr_goals_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'paused'::text])));
alter table public.qadr_household_members add constraint "qadr_household_members_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'editor'::text, 'viewer'::text])));
alter table public.qadr_household_members add constraint "qadr_household_members_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'pending'::text])));
alter table public.qadr_learned_templates add constraint "qadr_learned_templates_direction_check" CHECK ((direction = ANY (ARRAY['debit'::text, 'credit'::text])));
alter table public.qadr_ml_examples add constraint "qadr_ml_examples_source_check" CHECK ((source = ANY (ARRAY['manual'::text, 'sms'::text, 'csv'::text])));
alter table public.qadr_net_worth_items add constraint "qadr_net_worth_items_kind_check" CHECK ((kind = ANY (ARRAY['asset'::text, 'liability'::text])));
alter table public.qadr_notification_prefs add constraint "qadr_notification_prefs_digest_day_check" CHECK ((digest_day = ANY (ARRAY['sun'::text, 'mon'::text, 'tue'::text, 'wed'::text, 'thu'::text, 'fri'::text, 'sat'::text])));
alter table public.qadr_recurring add constraint "qadr_recurring_amount_type_check" CHECK ((amount_type = ANY (ARRAY['fixed'::text, 'variable'::text])));
alter table public.qadr_recurring add constraint "qadr_recurring_currency_iso_chk" CHECK (((currency IS NULL) OR (currency ~ '^[A-Z]{3}$'::text)));
alter table public.qadr_recurring add constraint "qadr_recurring_frequency_check" CHECK ((frequency = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text, 'quarterly'::text, 'yearly'::text])));
alter table public.qadr_recurring add constraint "qadr_recurring_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text])));
alter table public.qadr_recurring add constraint "qadr_recurring_type_check" CHECK ((type = ANY (ARRAY['expense'::text, 'income'::text])));
alter table public.qadr_recurring_occurrences add constraint "qadr_recurring_occurrences_match_source_check" CHECK ((match_source = ANY (ARRAY['manual'::text, 'auto'::text])));
alter table public.qadr_recurring_prefs add constraint "qadr_recurring_prefs_auto_detect_check" CHECK ((auto_detect = ANY (ARRAY['on'::text, 'off'::text])));
alter table public.qadr_recurring_prefs add constraint "qadr_recurring_prefs_auto_match_check" CHECK ((auto_match = ANY (ARRAY['auto'::text, 'review'::text, 'off'::text])));
alter table public.qadr_rules add constraint "qadr_rules_match_field_check" CHECK ((match_field = ANY (ARRAY['payee'::text, 'notes'::text, 'either'::text])));
alter table public.qadr_rules add constraint "qadr_rules_match_type_check" CHECK ((match_type = ANY (ARRAY['contains'::text, 'starts_with'::text, 'exact'::text, 'regex'::text])));
alter table public.qadr_transactions add constraint "qadr_transactions_amount_check" CHECK (((amount >= 0) AND (amount <= '100000000000'::bigint)));
alter table public.qadr_transactions add constraint "qadr_transactions_fx_rate_chk" CHECK (((fx_rate IS NULL) OR (fx_rate > (0)::numeric)));
alter table public.qadr_transactions add constraint "qadr_transactions_fx_source_chk" CHECK (((fx_source IS NULL) OR (fx_source = ANY (ARRAY['same_currency'::text, 'bank_sms'::text, 'api_estimate'::text, 'user_confirmed'::text, 'statement_match'::text, 'manual_rate'::text]))));
alter table public.qadr_transactions add constraint "qadr_transactions_fx_status_chk" CHECK ((fx_status = ANY (ARRAY['exact'::text, 'estimated'::text])));
alter table public.qadr_transactions add constraint "qadr_transactions_original_amount_chk" CHECK (((original_amount IS NULL) OR (original_amount >= (0)::numeric)));
alter table public.qadr_transactions add constraint "qadr_transactions_original_currency_chk" CHECK (((original_currency IS NULL) OR (original_currency ~ '^[A-Z]{3}$'::text)));
alter table public.qadr_transactions add constraint "qadr_transactions_to_amount_chk" CHECK (((to_amount IS NULL) OR (to_amount >= 0)));
alter table public.qadr_transactions add constraint "qadr_transactions_type_check" CHECK ((type = ANY (ARRAY['expense'::text, 'income'::text, 'transfer'::text])));
alter table public.qadr_user_settings add constraint "qadr_user_settings_confirm_foreign_mode_check" CHECK ((confirm_foreign_mode = ANY (ARRAY['always'::text, 'above_threshold'::text, 'never'::text])));
alter table public.qadr_user_settings add constraint "qadr_user_settings_confirm_foreign_threshold_check" CHECK ((confirm_foreign_threshold >= 0));
alter table public.qadr_user_settings add constraint "qadr_user_settings_reporting_currency_check" CHECK ((reporting_currency ~ '^[A-Z]{3}$'::text));
alter table public.qadr_accounts add constraint "qadr_accounts_household_id_fkey" FOREIGN KEY (household_id) REFERENCES qadr_households(id) ON DELETE SET NULL;
alter table public.qadr_accounts add constraint "qadr_accounts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_budgets add constraint "qadr_budgets_category_id_fkey" FOREIGN KEY (category_id) REFERENCES qadr_categories(id) ON DELETE CASCADE;
alter table public.qadr_budgets add constraint "qadr_budgets_household_id_fkey" FOREIGN KEY (household_id) REFERENCES qadr_households(id) ON DELETE SET NULL;
alter table public.qadr_budgets add constraint "qadr_budgets_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_capture_tokens add constraint "qadr_capture_tokens_default_account_id_fkey" FOREIGN KEY (default_account_id) REFERENCES qadr_accounts(id) ON DELETE SET NULL;
alter table public.qadr_capture_tokens add constraint "qadr_capture_tokens_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_account_id_fkey" FOREIGN KEY (account_id) REFERENCES qadr_accounts(id) ON DELETE SET NULL;
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_suggested_category_id_fkey" FOREIGN KEY (suggested_category_id) REFERENCES qadr_categories(id) ON DELETE SET NULL;
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_transaction_id_fkey" FOREIGN KEY (transaction_id) REFERENCES qadr_transactions(id) ON DELETE SET NULL;
alter table public.qadr_captured_alerts add constraint "qadr_captured_alerts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_categories add constraint "qadr_categories_household_id_fkey" FOREIGN KEY (household_id) REFERENCES qadr_households(id) ON DELETE SET NULL;
alter table public.qadr_categories add constraint "qadr_categories_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_csv_presets add constraint "qadr_csv_presets_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_encrypted_sms_clusters add constraint "qadr_encrypted_sms_clusters_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_goal_contributions add constraint "qadr_goal_contributions_goal_id_fkey" FOREIGN KEY (goal_id) REFERENCES qadr_goals(id) ON DELETE CASCADE;
alter table public.qadr_goal_contributions add constraint "qadr_goal_contributions_transaction_id_fkey" FOREIGN KEY (transaction_id) REFERENCES qadr_transactions(id) ON DELETE SET NULL;
alter table public.qadr_goal_contributions add constraint "qadr_goal_contributions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_goals add constraint "qadr_goals_account_id_fkey" FOREIGN KEY (account_id) REFERENCES qadr_accounts(id) ON DELETE SET NULL;
alter table public.qadr_goals add constraint "qadr_goals_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_household_members add constraint "qadr_household_members_household_id_fkey" FOREIGN KEY (household_id) REFERENCES qadr_households(id) ON DELETE CASCADE;
alter table public.qadr_household_members add constraint "qadr_household_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_households add constraint "qadr_households_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_households add constraint "qadr_households_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_learned_templates add constraint "qadr_learned_templates_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_ml_examples add constraint "qadr_ml_examples_category_id_fkey" FOREIGN KEY (category_id) REFERENCES qadr_categories(id) ON DELETE SET NULL;
alter table public.qadr_ml_examples add constraint "qadr_ml_examples_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_ml_settings add constraint "qadr_ml_settings_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_net_worth_items add constraint "qadr_net_worth_items_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_net_worth_snapshots add constraint "qadr_net_worth_snapshots_item_id_fkey" FOREIGN KEY (item_id) REFERENCES qadr_net_worth_items(id) ON DELETE CASCADE;
alter table public.qadr_net_worth_snapshots add constraint "qadr_net_worth_snapshots_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_notification_log add constraint "qadr_notification_log_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_notification_prefs add constraint "qadr_notification_prefs_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_operations add constraint "qadr_operations_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_push_subscriptions add constraint "qadr_push_subscriptions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_recurring add constraint "qadr_recurring_account_id_fkey" FOREIGN KEY (account_id) REFERENCES qadr_accounts(id) ON DELETE CASCADE;
alter table public.qadr_recurring add constraint "qadr_recurring_category_id_fkey" FOREIGN KEY (category_id) REFERENCES qadr_categories(id) ON DELETE SET NULL;
alter table public.qadr_recurring add constraint "qadr_recurring_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_recurring_occurrences add constraint "qadr_recurring_occurrences_recurring_id_fkey" FOREIGN KEY (recurring_id) REFERENCES qadr_recurring(id) ON DELETE CASCADE;
alter table public.qadr_recurring_occurrences add constraint "qadr_recurring_occurrences_transaction_id_fkey" FOREIGN KEY (transaction_id) REFERENCES qadr_transactions(id) ON DELETE CASCADE;
alter table public.qadr_recurring_occurrences add constraint "qadr_recurring_occurrences_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_recurring_prefs add constraint "qadr_recurring_prefs_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_rules add constraint "qadr_rules_set_category_id_fkey" FOREIGN KEY (set_category_id) REFERENCES qadr_categories(id) ON DELETE SET NULL;
alter table public.qadr_rules add constraint "qadr_rules_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_transactions add constraint "qadr_transactions_account_id_fkey" FOREIGN KEY (account_id) REFERENCES qadr_accounts(id);
alter table public.qadr_transactions add constraint "qadr_transactions_category_id_fkey" FOREIGN KEY (category_id) REFERENCES qadr_categories(id);
alter table public.qadr_transactions add constraint "qadr_transactions_to_account_id_fkey" FOREIGN KEY (to_account_id) REFERENCES qadr_accounts(id);
alter table public.qadr_transactions add constraint "qadr_transactions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_user_settings add constraint "qadr_user_settings_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qadr_accounts enable row level security;
alter table public.qadr_budgets enable row level security;
alter table public.qadr_capture_tokens enable row level security;
alter table public.qadr_captured_alerts enable row level security;
alter table public.qadr_categories enable row level security;
alter table public.qadr_csv_presets enable row level security;
alter table public.qadr_encrypted_sms_clusters enable row level security;
alter table public.qadr_fx_rates enable row level security;
alter table public.qadr_goal_contributions enable row level security;
alter table public.qadr_goals enable row level security;
alter table public.qadr_household_members enable row level security;
alter table public.qadr_households enable row level security;
alter table public.qadr_learned_templates enable row level security;
alter table public.qadr_ml_examples enable row level security;
alter table public.qadr_ml_settings enable row level security;
alter table public.qadr_net_worth_items enable row level security;
alter table public.qadr_net_worth_snapshots enable row level security;
alter table public.qadr_notification_log enable row level security;
alter table public.qadr_notification_prefs enable row level security;
alter table public.qadr_operations enable row level security;
alter table public.qadr_push_subscriptions enable row level security;
alter table public.qadr_recurring enable row level security;
alter table public.qadr_recurring_occurrences enable row level security;
alter table public.qadr_recurring_prefs enable row level security;
alter table public.qadr_rules enable row level security;
alter table public.qadr_transactions enable row level security;
alter table public.qadr_user_settings enable row level security;

-- Indexes
CREATE INDEX qadr_accounts_user_id_idx ON public.qadr_accounts USING btree (user_id);
CREATE INDEX qadr_accounts_household_id_idx ON public.qadr_accounts USING btree (household_id);
CREATE INDEX qadr_budgets_user_id_idx ON public.qadr_budgets USING btree (user_id);
CREATE INDEX qadr_budgets_household_id_idx ON public.qadr_budgets USING btree (household_id);
CREATE INDEX qadr_captured_alerts_user_id_created_at_iso_idx ON public.qadr_captured_alerts USING btree (user_id, created_at_iso);
CREATE INDEX qadr_captured_alerts_user_id_raw_hash_idx ON public.qadr_captured_alerts USING btree (user_id, raw_hash);
CREATE UNIQUE INDEX idx_qadr_captured_alerts_user_sms_hash ON public.qadr_captured_alerts USING btree (user_id, sms_hash) WHERE ((sms_hash IS NOT NULL) AND (sms_hash <> ''::text));
CREATE INDEX idx_qadr_captured_alerts_user_status_merchant ON public.qadr_captured_alerts USING btree (user_id, status, merchant_key);
CREATE INDEX qadr_categories_user_id_idx ON public.qadr_categories USING btree (user_id);
CREATE INDEX qadr_categories_household_id_idx ON public.qadr_categories USING btree (household_id);
CREATE INDEX idx_qadr_encrypted_sms_clusters_user_expires ON public.qadr_encrypted_sms_clusters USING btree (user_id, expires_at DESC);
CREATE INDEX idx_qadr_fx_rates_pair_latest ON public.qadr_fx_rates USING btree (base, quote, rate_date DESC);
CREATE INDEX qadr_goal_contributions_user_id_idx ON public.qadr_goal_contributions USING btree (user_id);
CREATE INDEX qadr_goal_contributions_goal_id_idx ON public.qadr_goal_contributions USING btree (goal_id);
CREATE INDEX qadr_goals_user_id_idx ON public.qadr_goals USING btree (user_id);
CREATE INDEX qadr_household_members_household_id_idx ON public.qadr_household_members USING btree (household_id);
CREATE INDEX qadr_household_members_user_id_idx ON public.qadr_household_members USING btree (user_id);
CREATE UNIQUE INDEX qadr_household_members_one_per_user ON public.qadr_household_members USING btree (household_id, user_id) WHERE (user_id IS NOT NULL);
CREATE INDEX idx_qadr_learned_templates_user_sender ON public.qadr_learned_templates USING btree (user_id, sender_norm);
CREATE INDEX qadr_ml_examples_user_id_idx ON public.qadr_ml_examples USING btree (user_id);
CREATE INDEX qadr_net_worth_items_user_id_idx ON public.qadr_net_worth_items USING btree (user_id);
CREATE INDEX qadr_net_worth_snapshots_item_id_idx ON public.qadr_net_worth_snapshots USING btree (item_id);
CREATE INDEX qadr_push_subscriptions_user_id_idx ON public.qadr_push_subscriptions USING btree (user_id);
CREATE INDEX qadr_recurring_user_id_idx ON public.qadr_recurring USING btree (user_id);
CREATE INDEX qadr_recurring_occurrences_user_id_idx ON public.qadr_recurring_occurrences USING btree (user_id);
CREATE INDEX qadr_recurring_occurrences_recurring_id_idx ON public.qadr_recurring_occurrences USING btree (recurring_id);
CREATE INDEX qadr_recurring_occurrences_transaction_id_idx ON public.qadr_recurring_occurrences USING btree (transaction_id);
CREATE INDEX qadr_rules_user_id_idx ON public.qadr_rules USING btree (user_id);
CREATE INDEX qadr_transactions_user_id_idx ON public.qadr_transactions USING btree (user_id);
CREATE INDEX qadr_transactions_account_id_idx ON public.qadr_transactions USING btree (account_id);
CREATE INDEX qadr_transactions_to_account_id_idx ON public.qadr_transactions USING btree (to_account_id);
CREATE INDEX qadr_transactions_category_id_idx ON public.qadr_transactions USING btree (category_id);
CREATE INDEX idx_qadr_transactions_user_fx_estimated ON public.qadr_transactions USING btree (user_id, date DESC) WHERE (fx_status = 'estimated'::text);

-- Functions
CREATE OR REPLACE FUNCTION public.qadr_can_edit_account(aid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
                 and (a.user_id = auth.uid() or public.qadr_is_household_editor(a.household_id)))
$function$;

CREATE OR REPLACE FUNCTION public.qadr_can_edit_transaction(tid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.qadr_transactions t where t.id = tid
                 and (t.user_id = auth.uid() or public.qadr_can_edit_account(t.account_id)))
$function$;

CREATE OR REPLACE FUNCTION public.qadr_can_view_account(aid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
                 and (a.user_id = auth.uid() or public.qadr_is_household_member(a.household_id)))
$function$;

CREATE OR REPLACE FUNCTION public.qadr_can_view_transaction(tid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.qadr_transactions t where t.id = tid
                 and (t.user_id = auth.uid() or public.qadr_can_view_account(t.account_id)))
$function$;

CREATE OR REPLACE FUNCTION public.qadr_check_can_share(uid uuid, hid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if hid is null then return; end if;
  if not exists (select 1 from public.qadr_households h where h.id = hid) then
    raise exception 'Household not found.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.qadr_households h where h.id = hid and h.owner_id = uid)
     and not exists (select 1 from public.qadr_household_members m where m.household_id = hid and m.user_id = uid
                     and m.status = 'active' and m.role in ('owner','editor')) then
    raise exception 'Join this household as an editor before sharing.' using errcode = '42501';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_child_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'qadr_goal_contributions' and not exists (select 1 from public.qadr_goals g where g.id = new.goal_id and g.user_id = new.user_id) then
    raise exception 'Goal must belong to the same user' using errcode = '23514';
  elsif tg_table_name = 'qadr_net_worth_snapshots' and not exists (select 1 from public.qadr_net_worth_items i where i.id = new.item_id and i.user_id = new.user_id) then
    raise exception 'Item must belong to the same user' using errcode = '23514';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_contribute_goal(goal_id uuid, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); g public.qadr_goals; c public.qadr_goal_contributions;
  t public.qadr_transactions; amt bigint; nxt bigint; op_key text := payload->>'operation_key';
  op_hash text := public.qadr_hash(jsonb_build_object('record_id', $1, 'body', payload)); prev jsonb; res jsonb;
begin
  if op_key is not null then
    prev := public.qadr_op_lookup(uid, op_key, 'goal-contribute', op_hash);
    if prev is not null then return prev; end if;
  end if;
  select * into g from public.qadr_goals x where x.id = $1 for update;
  if not found or g.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  if jsonb_typeof(payload->'amount') <> 'number' or (payload->>'amount')::numeric <> trunc((payload->>'amount')::numeric)
     or (payload->>'amount')::numeric = 0 then
    raise exception 'Enter a nonzero integer contribution.' using errcode = '22023'; end if;
  amt := (payload->>'amount')::bigint;
  nxt := g.current_amount + amt;
  if nxt < 0 or nxt > 100000000000 then raise exception 'Contribution exceeds the supported goal balance.' using errcode = '22023'; end if;
  if jsonb_typeof(payload->'record_transaction') = 'object' then
    t := public.qadr_insert_transaction(uid, payload->'record_transaction');
  end if;
  insert into public.qadr_goal_contributions (user_id, goal_id, amount, date, notes, transaction_id)
  values (uid, g.id, amt, coalesce(nullif(payload->>'date','')::date, current_date), coalesce(payload->>'notes',''), t.id)
  returning * into c;
  update public.qadr_goals x set current_amount = nxt,
    status = case when nxt >= g.target_amount and g.status = 'active' then 'completed'
                  when nxt < g.target_amount and g.status = 'completed' then 'active' else g.status end
  where x.id = g.id returning * into g;
  res := jsonb_build_object('goal', to_jsonb(g), 'contribution', to_jsonb(c), 'transaction', case when t.id is null then 'null'::jsonb else to_jsonb(t) end);
  if op_key is not null then perform public.qadr_op_store(uid, op_key, 'goal-contribute', op_hash, res); end if;
  return res;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_delete_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid();
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  perform set_config('qadr.deleting_user', 'on', true);
  delete from storage.objects o where o.bucket_id = 'receipts'
    and (storage.foldername(o.name))[1] in (select t.id::text from public.qadr_transactions t where t.user_id = uid);
  delete from auth.users u where u.id = uid;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_delete_in_use_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if current_setting('qadr.deleting_user', true) = 'on'
     or not exists (select 1 from auth.users u where u.id = old.user_id) then return old; end if;
  if tg_table_name = 'qadr_accounts' and exists (select 1 from public.qadr_transactions t where t.account_id = old.id or t.to_account_id = old.id) then
    raise exception 'This account still has transactions. Move or delete them first.' using errcode = '23503';
  elsif tg_table_name = 'qadr_categories' and exists (select 1 from public.qadr_transactions t where t.category_id = old.id) then
    raise exception 'This category is still used by transactions. Reassign them first.' using errcode = '23503';
  end if;
  return old;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_delete_net_worth_snapshot(snapshot_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); s public.qadr_net_worth_snapshots;
  op_key text := 'net-worth-remove:' || $1::text; op_hash text := public.qadr_hash(jsonb_build_object('record_id', $1)); prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, op_key, 'net-worth-remove', op_hash);
  if prev is not null then return prev; end if;
  select * into s from public.qadr_net_worth_snapshots x where x.id = $1;
  if not found or s.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  perform 1 from public.qadr_net_worth_items x where x.id = s.item_id for update;
  if (select count(*) from public.qadr_net_worth_snapshots x where x.item_id = s.item_id) <= 1 then
    raise exception 'Keep at least one valuation for this item.' using errcode = '22023'; end if;
  delete from public.qadr_net_worth_snapshots x where x.id = s.id;
  return public.qadr_op_store(uid, op_key, 'net-worth-remove', op_hash, public.qadr_nw_sync(s.item_id));
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_hash(v jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$ select encode(extensions.digest(v::text, 'sha256'), 'hex') $function$;

CREATE OR REPLACE FUNCTION public.qadr_household_after_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.qadr_household_members (household_id, user_id, role, status, invite_code, member_email)
  values (new.id, new.owner_id, 'owner', 'active', null, (select u.email from auth.users u where u.id = new.owner_id))
  on conflict do nothing;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_household_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'Household owner cannot change' using errcode = '42501';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_household_invite(household_id uuid, role text DEFAULT 'editor'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); code text; m public.qadr_household_members;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  if not exists (select 1 from public.qadr_households h where h.id = $1) then
    raise exception 'Household not found.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.qadr_households h where h.id = $1 and h.owner_id = uid) then
    raise exception 'Only the household owner can create invites.' using errcode = '42501'; end if;
  loop
    code := '';
    for i in 1..8 loop code := code || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1); end loop;
    exit when not exists (select 1 from public.qadr_household_members x where x.invite_code = code);
  end loop;
  perform set_config('qadr.rpc', 'on', true);
  insert into public.qadr_household_members (household_id, user_id, role, status, invite_code, member_email)
  values ($1, null, case when $2 = 'viewer' then 'viewer' else 'editor' end, 'pending', code, '')
  returning * into m;
  return to_jsonb(m);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_household_join(code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); m public.qadr_household_members; h public.qadr_households; c text := upper(trim($1));
begin
  if c = '' then raise exception 'Invite code is required.' using errcode = '22023'; end if;
  select * into m from public.qadr_household_members x where x.invite_code = c and x.status = 'pending' for update;
  if not found then raise exception 'Invalid or expired invite code.' using errcode = 'P0002'; end if;
  select * into h from public.qadr_households x where x.id = m.household_id;
  if h.owner_id = uid then raise exception 'You are already the owner of this household.' using errcode = '22023'; end if;
  if exists (select 1 from public.qadr_household_members x where x.household_id = h.id and x.user_id = uid and x.status = 'active') then
    raise exception 'You are already a member of this household.' using errcode = '22023'; end if;
  perform set_config('qadr.rpc', 'on', true);
  update public.qadr_household_members x set user_id = uid, status = 'active', invite_code = null,
    member_email = coalesce((select u.email from auth.users u where u.id = uid), '')
  where x.id = m.id returning * into m;
  return jsonb_build_object('household', jsonb_build_object('id', h.id, 'name', h.name, 'owner_id', h.owner_id), 'member', to_jsonb(m));
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_import_captured_alert(alert_id uuid, transaction jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); a public.qadr_captured_alerts; t public.qadr_transactions;
  op_key text := 'alert-import:' || $1::text; op_hash text := public.qadr_hash(jsonb_build_object('record_id', $1)); prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, op_key, 'alert-import', op_hash);
  if prev is not null then return prev; end if;
  select * into a from public.qadr_captured_alerts x where x.id = $1 for update;
  if not found or a.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  if a.status <> 'pending' then
    if a.status = 'imported' and a.transaction_id is not null then
      select * into t from public.qadr_transactions x where x.id = a.transaction_id;
      if found then return to_jsonb(t); end if;
    end if;
    raise exception 'This alert is no longer pending.' using errcode = '22023';
  end if;
  t := public.qadr_insert_transaction(uid, $2);
  update public.qadr_captured_alerts x set status = 'imported', transaction_id = t.id where x.id = a.id;
  return public.qadr_op_store(uid, op_key, 'alert-import', op_hash, to_jsonb(t));
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_insert_transaction(uid uuid, v jsonb)
 RETURNS qadr_transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.qadr_transactions;
begin
  if v is null or jsonb_typeof(v) <> 'object' then raise exception 'Invalid transaction.' using errcode = '22023'; end if;
  insert into public.qadr_transactions (id, user_id, type, amount, account_id, to_account_id, category_id, date,
      payee, notes, tags, splits, original_amount, original_currency, fx_rate)
  values (coalesce(nullif(v->>'id','')::uuid, gen_random_uuid()), uid, v->>'type', (v->>'amount')::bigint,
      nullif(v->>'account_id','')::uuid, nullif(v->>'to_account_id','')::uuid, nullif(v->>'category_id','')::uuid,
      coalesce(nullif(v->>'date','')::date, current_date), coalesce(v->>'payee',''), coalesce(v->>'notes',''),
      coalesce(v->'tags','[]'::jsonb), coalesce(v->'splits','[]'::jsonb),
      nullif(v->>'original_amount','')::numeric, nullif(nullif(v->>'original_currency',''),'AED'), nullif(v->>'fx_rate','')::numeric)
  returning * into r;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_is_household_editor(hid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select hid is not null and (
    exists (select 1 from public.qadr_households h where h.id = hid and h.owner_id = auth.uid())
    or exists (select 1 from public.qadr_household_members m
               where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active'
                 and m.role in ('owner','editor')))
$function$;

CREATE OR REPLACE FUNCTION public.qadr_is_household_member(hid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select hid is not null and (
    exists (select 1 from public.qadr_households h where h.id = hid and h.owner_id = auth.uid())
    or exists (select 1 from public.qadr_household_members m
               where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active'))
$function$;

CREATE OR REPLACE FUNCTION public.qadr_is_household_owner(hid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.qadr_households h where h.id = hid and h.owner_id = auth.uid())
$function$;

CREATE OR REPLACE FUNCTION public.qadr_member_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_setting('qadr.rpc', true) = 'on' or auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.household_id <> old.household_id then raise exception 'household_id cannot change' using errcode='42501'; end if;
    if new.role = 'owner' and old.role <> 'owner' then raise exception 'Cannot make a member owner' using errcode='42501'; end if;
    if new.user_id is distinct from old.user_id then raise exception 'user_id cannot change' using errcode='42501'; end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_nw_add_snapshot(uid uuid, iid uuid, v bigint, d date, n text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.qadr_net_worth_snapshots (user_id, item_id, value, date, notes, revision)
  values (uid, iid, coalesce(v, 0), coalesce(d, current_date), coalesce(n, ''),
    coalesce((select max(s.revision) from public.qadr_net_worth_snapshots s where s.item_id = iid), 0) + 1);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_nw_sync(iid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.qadr_net_worth_items; latest public.qadr_net_worth_snapshots; snaps jsonb;
begin
  select * into latest from public.qadr_net_worth_snapshots s where s.item_id = iid order by s.date desc, s.revision desc, s.id desc limit 1;
  if not found then raise exception 'Keep at least one valuation for this item.' using errcode = '22023'; end if;
  update public.qadr_net_worth_items x set current_value = latest.value, as_of_date = latest.date where x.id = iid returning * into i;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.date desc, s.revision desc, s.id desc), '[]') into snaps
  from public.qadr_net_worth_snapshots s where s.item_id = iid;
  return jsonb_build_object('item', to_jsonb(i), 'snapshots', snaps);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_occurrence_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.qadr_recurring r where r.id = new.recurring_id and r.user_id = new.user_id) then
    raise exception 'Recurring schedule must belong to the same user' using errcode = '23514';
  end if;
  if new.transaction_id is not null and not exists (
      select 1 from public.qadr_transactions t join public.qadr_recurring r on r.id = new.recurring_id
      where t.id = new.transaction_id and t.user_id = new.user_id and t.type = r.type) then
    raise exception 'Transaction type must match the recurring schedule' using errcode = '23514';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_op_lookup(uid uuid, op_key text, op_kind text, op_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare prev public.qadr_operations;
begin
  if op_key is null or op_key = '' or length(op_key) > 128 then
    raise exception 'A valid operation key is required.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || op_key, 0));
  select * into prev from public.qadr_operations o where o.user_id = uid and o.key = op_key;
  if not found then return null; end if;
  if prev.kind <> op_kind or prev.request_hash <> op_hash then
    raise exception 'This operation key has already been used for different data.' using errcode = '22023';
  end if;
  return coalesce(prev.result, 'null'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_op_store(uid uuid, op_key text, op_kind text, op_hash text, op_result jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.qadr_operations (user_id, key, kind, request_hash, result) values (uid, op_key, op_kind, op_hash, op_result);
  select op_result;
$function$;

CREATE OR REPLACE FUNCTION public.qadr_receipt_tx_id(object_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
begin
  return (storage.foldername(object_name))[1]::uuid;
exception when others then return null;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_remove_goal_contribution(contribution_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); c public.qadr_goal_contributions; g public.qadr_goals; nxt bigint;
  op_key text := 'goal-remove:' || $1::text; op_hash text := public.qadr_hash(jsonb_build_object('record_id', $1)); prev jsonb; res jsonb;
begin
  prev := public.qadr_op_lookup(uid, op_key, 'goal-remove', op_hash);
  if prev is not null then return prev; end if;
  select * into c from public.qadr_goal_contributions x where x.id = $1;
  if not found or c.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  select * into g from public.qadr_goals x where x.id = c.goal_id for update;
  nxt := g.current_amount - c.amount;
  if nxt < 0 then raise exception 'Removing this contribution would make the goal negative.' using errcode = '22023'; end if;
  delete from public.qadr_goal_contributions x where x.id = c.id;
  update public.qadr_goals x set current_amount = nxt,
    status = case when nxt < g.target_amount and g.status = 'completed' then 'active' else g.status end
  where x.id = g.id returning * into g;
  res := to_jsonb(g);
  return public.qadr_op_store(uid, op_key, 'goal-remove', op_hash, res);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_rotate_capture_token()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); tok text; r public.qadr_capture_tokens;
begin
  tok := 'flc_' || left(regexp_replace(encode(extensions.gen_random_bytes(48), 'base64'), '[^A-Za-z0-9]', '', 'g'), 40);
  insert into public.qadr_capture_tokens (user_id, token_hash, token_preview, enabled)
  values (uid, encode(extensions.digest(tok, 'sha256'), 'hex'), left(tok, 8) || '…' || right(tok, 4), true)
  on conflict (user_id) do update set token_hash = excluded.token_hash, token_preview = excluded.token_preview, enabled = true
  returning * into r;
  return jsonb_build_object('id', r.id, 'token', tok, 'token_preview', r.token_preview, 'enabled', r.enabled, 'default_account_id', r.default_account_id);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_save_net_worth_item(draft jsonb, item_id uuid DEFAULT NULL::uuid, operation_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); d jsonb := coalesce($1, '{}'); i public.qadr_net_worth_items;
  op_hash text := public.qadr_hash(jsonb_build_object('body', jsonb_build_object('draft', d, 'id', $2))); prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, $3, 'net-worth-save', op_hash);
  if prev is not null then return prev; end if;
  if $2 is not null then
    select * into i from public.qadr_net_worth_items x where x.id = $2 for update;
    if not found or i.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
    update public.qadr_net_worth_items x set
      name = coalesce(d->>'name', x.name), kind = coalesce(d->>'kind', x.kind), category = coalesce(d->>'category', x.category),
      color = coalesce(d->>'color', x.color), emoji = case when d ? 'emoji' then nullif(d->>'emoji','') else x.emoji end,
      notes = coalesce(d->>'notes', x.notes)
    where x.id = i.id;
    if (d->>'current_value')::bigint is distinct from i.current_value or nullif(d->>'as_of_date','')::date is distinct from i.as_of_date then
      perform public.qadr_nw_add_snapshot(uid, i.id, (d->>'current_value')::bigint, nullif(d->>'as_of_date','')::date, 'Edited valuation');
    end if;
  else
    insert into public.qadr_net_worth_items (user_id, name, kind, category, color, emoji, notes, current_value, as_of_date)
    values (uid, coalesce(d->>'name',''), coalesce(d->>'kind','asset'), coalesce(d->>'category','other_asset'), coalesce(d->>'color',''),
      nullif(d->>'emoji',''), coalesce(d->>'notes',''), coalesce((d->>'current_value')::bigint, 0), coalesce(nullif(d->>'as_of_date','')::date, current_date))
    returning * into i;
    perform public.qadr_nw_add_snapshot(uid, i.id, i.current_value, i.as_of_date, 'Initial valuation');
  end if;
  return public.qadr_op_store(uid, $3, 'net-worth-save', op_hash, public.qadr_nw_sync(i.id));
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_save_net_worth_valuation(item_id uuid, value bigint, date text, notes text DEFAULT ''::text, operation_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); i public.qadr_net_worth_items;
  op_hash text := public.qadr_hash(jsonb_build_object('item_id', $1, 'value', $2, 'date', $3, 'notes', $4)); prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, $5, 'net-worth-value', op_hash);
  if prev is not null then return prev; end if;
  select * into i from public.qadr_net_worth_items x where x.id = $1 for update;
  if not found or i.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  perform public.qadr_nw_add_snapshot(uid, i.id, $2, nullif($3,'')::date, $4);
  return public.qadr_op_store(uid, $5, 'net-worth-value', op_hash, public.qadr_nw_sync(i.id));
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_share_account(account_id uuid, household_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); a public.qadr_accounts;
begin
  select * into a from public.qadr_accounts x where x.id = $1 for update;
  if not found or a.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  perform public.qadr_check_can_share(uid, $2);
  if $2 is not null then
    perform public.qadr_share_categories(uid, $2, array(
      select t.category_id from public.qadr_transactions t where t.account_id = a.id and t.category_id is not null
      union
      select (s->>'category_id')::uuid from public.qadr_transactions t, jsonb_array_elements(case when jsonb_typeof(t.splits)='array' then t.splits else '[]' end) s
      where t.account_id = a.id and coalesce(s->>'category_id','') <> ''));
  end if;
  update public.qadr_accounts x set household_id = $2 where x.id = a.id returning * into a;
  return to_jsonb(a);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_share_budget(budget_id uuid, household_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); b public.qadr_budgets;
begin
  select * into b from public.qadr_budgets x where x.id = $1 for update;
  if not found or b.user_id <> uid then raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  perform public.qadr_check_can_share(uid, $2);
  if $2 is not null then perform public.qadr_share_categories(uid, $2, array[b.category_id]); end if;
  update public.qadr_budgets x set household_id = $2 where x.id = b.id returning * into b;
  return to_jsonb(b);
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_share_categories(uid uuid, hid uuid, cat_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; c public.qadr_categories;
begin
  foreach cid in array coalesce(cat_ids, '{}') loop
    continue when cid is null;
    select * into c from public.qadr_categories x where x.id = cid;
    continue when not found or c.household_id = hid;
    if c.user_id <> uid or c.household_id is not null then
      raise exception 'A referenced category is private or shared with another household. Reassign it before sharing.' using errcode = '22023';
    end if;
    update public.qadr_categories x set household_id = hid where x.id = cid;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(new) ? 'user_id' and (to_jsonb(new)->>'user_id') is distinct from (to_jsonb(old)->>'user_id')
       and tg_table_name <> 'qadr_household_members' then
      raise exception 'user_id cannot change' using errcode = '42501';
    end if;
    new.created := old.created;
  end if;
  new.updated := now();
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_transaction_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := new.user_id;
begin
  if not exists (select 1 from public.qadr_accounts a where a.id = new.account_id
      and (a.user_id = uid or (a.household_id is not null and exists (
        select 1 from public.qadr_households h left join public.qadr_household_members m
          on m.household_id = h.id and m.user_id = uid and m.status = 'active' and m.role in ('owner','editor')
        where h.id = a.household_id and (h.owner_id = uid or m.id is not null))))) then
    raise exception 'Account must belong to the same user' using errcode = '23514';
  end if;
  if new.type = 'transfer' and (new.to_account_id is null or new.to_account_id = new.account_id or new.category_id is not null) then
    raise exception 'A transfer requires two different accounts and no category' using errcode = '23514';
  end if;
  if new.type <> 'transfer' and new.to_account_id is not null then
    raise exception 'Only a transfer has a receiving account' using errcode = '23514';
  end if;
  if new.to_account_id is not null and not exists (select 1 from public.qadr_accounts a where a.id = new.to_account_id
      and (a.user_id = uid or (a.household_id is not null and a.household_id = (select a2.household_id from public.qadr_accounts a2 where a2.id = new.account_id)))) then
    raise exception 'Receiving account must belong to the same user' using errcode = '23514';
  end if;
  if new.category_id is not null and not exists (select 1 from public.qadr_categories c where c.id = new.category_id
      and (c.user_id = uid or (c.household_id is not null and exists (
        select 1 from public.qadr_households h left join public.qadr_household_members m
          on m.household_id = h.id and m.user_id = uid and m.status = 'active'
        where h.id = c.household_id and (h.owner_id = uid or m.id is not null))))) then
    raise exception 'Category must belong to the same user' using errcode = '23514';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_transaction_receipts_cleanup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects o where o.bucket_id = 'receipts' and (storage.foldername(o.name))[1] = old.id::text;
  return old;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_uid()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  return uid;
end $function$;

CREATE OR REPLACE FUNCTION public.qadr_update_transactions(rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := public.qadr_uid(); v jsonb; t public.qadr_transactions; out jsonb := '[]';
begin
  if jsonb_typeof($1) <> 'array' then raise exception 'rows must be an array' using errcode = '22023'; end if;
  for v in select value from jsonb_array_elements($1) loop
    select * into t from public.qadr_transactions x where x.id = (v->>'id')::uuid for update;
    if not found then raise exception 'Transaction not found.' using errcode = 'P0002'; end if;
    if t.user_id <> uid and not public.qadr_can_edit_account(t.account_id) then
      raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
    update public.qadr_transactions x set
      type = coalesce(v->>'type', x.type),
      amount = coalesce((v->>'amount')::bigint, x.amount),
      account_id = coalesce(nullif(v->>'account_id','')::uuid, x.account_id),
      to_account_id = case when v ? 'to_account_id' then nullif(v->>'to_account_id','')::uuid else x.to_account_id end,
      category_id = case when v ? 'category_id' then nullif(v->>'category_id','')::uuid else x.category_id end,
      date = coalesce(nullif(v->>'date','')::date, x.date),
      payee = coalesce(v->>'payee', x.payee),
      notes = coalesce(v->>'notes', x.notes),
      tags = coalesce(v->'tags', x.tags),
      splits = coalesce(v->'splits', x.splits)
    where x.id = t.id returning * into t;
    out := out || jsonb_build_array(to_jsonb(t));
  end loop;
  return out;
end $function$;

-- Triggers
CREATE TRIGGER qadr_delete_in_use_guard BEFORE DELETE ON public.qadr_accounts FOR EACH ROW EXECUTE FUNCTION qadr_delete_in_use_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_accounts FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_budgets FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_capture_tokens FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_captured_alerts FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_delete_in_use_guard BEFORE DELETE ON public.qadr_categories FOR EACH ROW EXECUTE FUNCTION qadr_delete_in_use_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_categories FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_csv_presets FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_child_guard BEFORE INSERT OR UPDATE ON public.qadr_goal_contributions FOR EACH ROW EXECUTE FUNCTION qadr_child_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_goal_contributions FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_goals FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_member_guard BEFORE INSERT OR UPDATE ON public.qadr_household_members FOR EACH ROW EXECUTE FUNCTION qadr_member_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_household_members FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_household_after_insert AFTER INSERT ON public.qadr_households FOR EACH ROW EXECUTE FUNCTION qadr_household_after_insert();
CREATE TRIGGER qadr_household_guard BEFORE UPDATE ON public.qadr_households FOR EACH ROW EXECUTE FUNCTION qadr_household_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_households FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_ml_examples FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_ml_settings FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_net_worth_items FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_child_guard BEFORE INSERT OR UPDATE ON public.qadr_net_worth_snapshots FOR EACH ROW EXECUTE FUNCTION qadr_child_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_net_worth_snapshots FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_notification_log FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_notification_prefs FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_operations FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_push_subscriptions FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_recurring FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_occurrence_guard BEFORE INSERT OR UPDATE ON public.qadr_recurring_occurrences FOR EACH ROW EXECUTE FUNCTION qadr_occurrence_guard();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_recurring_occurrences FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_recurring_prefs FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_rules FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_touch BEFORE INSERT OR UPDATE ON public.qadr_transactions FOR EACH ROW EXECUTE FUNCTION qadr_touch();
CREATE TRIGGER qadr_transaction_guard BEFORE INSERT OR UPDATE ON public.qadr_transactions FOR EACH ROW EXECUTE FUNCTION qadr_transaction_guard();
CREATE TRIGGER qadr_transaction_receipts_cleanup AFTER DELETE ON public.qadr_transactions FOR EACH ROW EXECUTE FUNCTION qadr_transaction_receipts_cleanup();

-- Row-level security policies
create policy "shared_delete" on public.qadr_accounts as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "shared_insert" on public.qadr_accounts as permissive for insert to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND ((household_id IS NULL) OR qadr_is_household_editor(household_id))));
create policy "shared_select" on public.qadr_accounts as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_member(household_id)));
create policy "shared_update" on public.qadr_accounts as permissive for update to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_editor(household_id))) with check (((household_id IS NULL) OR (user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_editor(household_id)));
create policy "shared_delete" on public.qadr_budgets as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "shared_insert" on public.qadr_budgets as permissive for insert to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND ((household_id IS NULL) OR qadr_is_household_editor(household_id))));
create policy "shared_select" on public.qadr_budgets as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_member(household_id)));
create policy "shared_update" on public.qadr_budgets as permissive for update to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_editor(household_id))) with check (((household_id IS NULL) OR (user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_editor(household_id)));
create policy "own_delete" on public.qadr_capture_tokens as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_capture_tokens as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_capture_tokens as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_captured_alerts as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_captured_alerts as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_captured_alerts as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_captured_alerts as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "shared_delete" on public.qadr_categories as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "shared_insert" on public.qadr_categories as permissive for insert to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND ((household_id IS NULL) OR qadr_is_household_editor(household_id))));
create policy "shared_select" on public.qadr_categories as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_member(household_id)));
create policy "shared_update" on public.qadr_categories as permissive for update to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_editor(household_id))) with check (((household_id IS NULL) OR (user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_editor(household_id)));
create policy "own_delete" on public.qadr_csv_presets as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_csv_presets as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_csv_presets as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_csv_presets as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "qadr_encrypted_sms_clusters_owner_all" on public.qadr_encrypted_sms_clusters as permissive for all to authenticated using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "fx_rates_select_authenticated" on public.qadr_fx_rates as permissive for select to authenticated using (true);
create policy "own_delete" on public.qadr_goal_contributions as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_goal_contributions as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_goal_contributions as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_goal_contributions as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_goals as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_goals as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_goals as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_goals as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "hm_delete" on public.qadr_household_members as permissive for delete to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_owner(household_id)));
create policy "hm_insert" on public.qadr_household_members as permissive for insert to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND (role = 'owner'::text) AND (status = 'active'::text) AND qadr_is_household_owner(household_id)));
create policy "hm_select" on public.qadr_household_members as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_member(household_id)));
create policy "hm_update" on public.qadr_household_members as permissive for update to authenticated using (qadr_is_household_owner(household_id)) with check (qadr_is_household_owner(household_id));
create policy "hh_delete" on public.qadr_households as permissive for delete to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "hh_insert" on public.qadr_households as permissive for insert to authenticated with check (((owner_id = ( SELECT auth.uid() AS uid)) AND (user_id = ( SELECT auth.uid() AS uid))));
create policy "hh_select" on public.qadr_households as permissive for select to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) OR qadr_is_household_member(id)));
create policy "hh_update" on public.qadr_households as permissive for update to authenticated using ((owner_id = ( SELECT auth.uid() AS uid))) with check ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "qadr_learned_templates_owner_all" on public.qadr_learned_templates as permissive for all to authenticated using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "own_delete" on public.qadr_ml_examples as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_ml_examples as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_ml_examples as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_ml_examples as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_ml_settings as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_ml_settings as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_ml_settings as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_ml_settings as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_net_worth_items as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_net_worth_items as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_net_worth_items as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_net_worth_items as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_net_worth_snapshots as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_net_worth_snapshots as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_net_worth_snapshots as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_net_worth_snapshots as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_notification_log as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_notification_log as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_notification_prefs as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_notification_prefs as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_notification_prefs as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_notification_prefs as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_push_subscriptions as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_push_subscriptions as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_push_subscriptions as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_push_subscriptions as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_recurring as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_recurring as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_recurring as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_recurring as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_recurring_occurrences as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_recurring_occurrences as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_recurring_occurrences as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_recurring_occurrences as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_recurring_prefs as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_recurring_prefs as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_recurring_prefs as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_recurring_prefs as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_delete" on public.qadr_rules as permissive for delete to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_insert" on public.qadr_rules as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_select" on public.qadr_rules as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "own_update" on public.qadr_rules as permissive for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "tx_delete" on public.qadr_transactions as permissive for delete to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_can_edit_account(account_id)));
create policy "tx_insert" on public.qadr_transactions as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "tx_select" on public.qadr_transactions as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_can_view_account(account_id)));
create policy "tx_update" on public.qadr_transactions as permissive for update to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_can_edit_account(account_id))) with check (((user_id = ( SELECT auth.uid() AS uid)) OR qadr_can_edit_account(account_id)));
create policy "user_settings_delete_own" on public.qadr_user_settings as permissive for delete to authenticated using ((user_id = auth.uid()));
create policy "user_settings_insert_own" on public.qadr_user_settings as permissive for insert to authenticated with check ((user_id = auth.uid()));
create policy "user_settings_select_own" on public.qadr_user_settings as permissive for select to authenticated using ((user_id = auth.uid()));
create policy "user_settings_update_own" on public.qadr_user_settings as permissive for update to authenticated using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "qadr_receipts_delete" on storage.objects as permissive for delete to authenticated using (((bucket_id = 'receipts'::text) AND qadr_can_edit_transaction(qadr_receipt_tx_id(name))));
create policy "qadr_receipts_insert" on storage.objects as permissive for insert to authenticated with check (((bucket_id = 'receipts'::text) AND qadr_can_edit_transaction(qadr_receipt_tx_id(name))));
create policy "qadr_receipts_select" on storage.objects as permissive for select to authenticated using (((bucket_id = 'receipts'::text) AND qadr_can_view_transaction(qadr_receipt_tx_id(name))));
create policy "qadr_receipts_update" on storage.objects as permissive for update to authenticated using (((bucket_id = 'receipts'::text) AND qadr_can_edit_transaction(qadr_receipt_tx_id(name)))) with check (((bucket_id = 'receipts'::text) AND qadr_can_edit_transaction(qadr_receipt_tx_id(name))));

-- Table privileges for API roles
revoke all on public.qadr_accounts from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_accounts to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_accounts to service_role;
revoke all on public.qadr_budgets from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_budgets to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_budgets to service_role;
revoke all on public.qadr_capture_tokens from anon, authenticated;
grant DELETE, REFERENCES, SELECT, TRIGGER, TRUNCATE on public.qadr_capture_tokens to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_capture_tokens to service_role;
revoke all on public.qadr_captured_alerts from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_captured_alerts to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_captured_alerts to service_role;
revoke all on public.qadr_categories from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_categories to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_categories to service_role;
revoke all on public.qadr_csv_presets from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_csv_presets to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_csv_presets to service_role;
revoke all on public.qadr_encrypted_sms_clusters from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_encrypted_sms_clusters to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_encrypted_sms_clusters to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_encrypted_sms_clusters to service_role;
revoke all on public.qadr_fx_rates from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_fx_rates to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_fx_rates to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_fx_rates to service_role;
revoke all on public.qadr_goal_contributions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_goal_contributions to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_goal_contributions to service_role;
revoke all on public.qadr_goals from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_goals to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_goals to service_role;
revoke all on public.qadr_household_members from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_household_members to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_household_members to service_role;
revoke all on public.qadr_households from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_households to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_households to service_role;
revoke all on public.qadr_learned_templates from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_learned_templates to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_learned_templates to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_learned_templates to service_role;
revoke all on public.qadr_ml_examples from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_ml_examples to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_ml_examples to service_role;
revoke all on public.qadr_ml_settings from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_ml_settings to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_ml_settings to service_role;
revoke all on public.qadr_net_worth_items from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_net_worth_items to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_net_worth_items to service_role;
revoke all on public.qadr_net_worth_snapshots from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_net_worth_snapshots to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_net_worth_snapshots to service_role;
revoke all on public.qadr_notification_log from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_notification_log to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_notification_log to service_role;
revoke all on public.qadr_notification_prefs from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_notification_prefs to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_notification_prefs to service_role;
revoke all on public.qadr_operations from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_operations to service_role;
revoke all on public.qadr_push_subscriptions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_push_subscriptions to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_push_subscriptions to service_role;
revoke all on public.qadr_recurring from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_recurring to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_recurring to service_role;
revoke all on public.qadr_recurring_occurrences from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_recurring_occurrences to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_recurring_occurrences to service_role;
revoke all on public.qadr_recurring_prefs from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_recurring_prefs to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_recurring_prefs to service_role;
revoke all on public.qadr_rules from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_rules to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_rules to service_role;
revoke all on public.qadr_transactions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_transactions to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_transactions to service_role;
revoke all on public.qadr_user_settings from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_user_settings to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_user_settings to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.qadr_user_settings to service_role;

-- Function privileges: only what the instance granted
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'qadr\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    if r.proname = 'qadr_can_edit_account' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_can_edit_transaction' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_can_view_account' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_can_view_transaction' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_contribute_goal' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_delete_account' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_delete_net_worth_snapshot' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_household_invite' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_household_join' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_import_captured_alert' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_is_household_editor' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_is_household_member' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_is_household_owner' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_receipt_tx_id' then execute format('grant execute on function %s to anon, authenticated', r.sig); end if;
    if r.proname = 'qadr_remove_goal_contribution' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_rotate_capture_token' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_save_net_worth_item' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_save_net_worth_valuation' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_share_account' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_share_budget' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_uid' then execute format('grant execute on function %s to authenticated', r.sig); end if;
    if r.proname = 'qadr_update_transactions' then execute format('grant execute on function %s to authenticated', r.sig); end if;
  end loop;
end $$;

-- Storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) on conflict (id) do nothing;

reset check_function_bodies;
