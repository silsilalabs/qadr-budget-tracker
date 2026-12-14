# Household activity and push notifications

Each household keeps a short history of what happened in it: a shared
expense added, a settle-up, someone joining, leaving or being removed, and
role changes. Members see the latest 30 under **Recent activity** on the
Household page. The other members can also get a Web Push for each one.

## Turning it on

1. Apply `supabase/migrations/20261218001000_household_activity.sql`. The feed
   works from here; pushes need the next steps.
2. Pick a long random secret and save it as the Edge Function secret
   `HOUSEHOLD_PUSH_SECRET`. The `VAPID_*` secrets that `push-test` uses must
   already be set.
3. Deploy the function: `supabase functions deploy household-activity-push`
   (`verify_jwt = false` comes from `supabase/config.toml`).
4. In the Supabase dashboard, open **Database > Webhooks** and add a webhook:
   table `public.qadr_household_activity`, event **Insert**, type **Supabase
   Edge Functions**, function `household-activity-push`, method POST, and an
   HTTP header `x-webhook-secret` set to the same secret.

## Who gets a push

The household's active members, except whoever did it, who have push turned
on (`qadr_notification_prefs.channels.push`) and haven't turned off
**Household activity** (`channels.household = false`). Each person gets at most
one push per activity row, logged in `qadr_notification_log` as
`household:<activity id>`, so webhook retries don't send twice.

The function only takes the activity id from the webhook body and reads the
row again with the service role, so a forged request can't make it send text
of its own. Pushes are in English for now.

## Turning it off

Delete the webhook, or remove the `HOUSEHOLD_PUSH_SECRET` secret (the function
then refuses every call). The feed keeps working either way.
