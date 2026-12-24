# API for your own programs

A read-only API for a person's own data: spreadsheets, dashboards, home servers. It needs the Supabase backend.

## Keys

In the app, open Settings, then **API keys**, then **New key**. Give it a name, tick what it may read, and choose until when it works. The key is shown once. The server keeps only a SHA-256 hash of it and a short preview.

A person can have 10 keys. Turning one off takes effect with the next request. Signing out or changing the password doesn't turn keys off.

| Permission | What it reads |
| --- | --- |
| `days` | Spending and income per day and category, on the person's own accounts |
| `net_worth` | Net worth at the end of each day |
| `accounts` | Names, types and today's balances of the person's own accounts |
| `transactions` | Transactions on the person's own accounts, without notes, tags or receipts |
| `household` | Daily totals of the households the person is in. These include what other members spent. |

## Requests

The address is shown under the keys in Settings. It looks like `https://<project>.supabase.co/functions/v1/api/v1`. Send the key in a header, never in the address:

```sh
curl -H "Authorization: Bearer sfk_..." \
  "https://<project>.supabase.co/functions/v1/api/v1/days?from=2026-12-01&to=2026-12-31"
```

| Request | Permission | Returns |
| --- | --- | --- |
| `GET /me` | any | The key's name, permissions and end date, the main currency, today's date, and the households with `household` |
| `GET /days?from&to` | `days` | Totals for each day |
| `GET /days?from&to&household=<id>` | `household` | The same for one household |
| `GET /net-worth?from&to` | `net_worth` | Net worth for each day |
| `GET /accounts` | `accounts` | Accounts with today's balances |
| `GET /transactions?from&to&limit&cursor` | `transactions` | Transactions, oldest first, 100 at a time (`limit` up to 500) |

- Dates are `YYYY-MM-DD`, both ends included, at most 366 days. Days are counted in Dubai time, like in the app. An answer never goes past today; its `to` says where it stops.
- Amounts are whole minor units. `decimals` says how many digits are after the point: `12345` with `decimals: 2` is 123.45.
- For the next page of transactions, send `next_cursor` back as `cursor`. It is `null` on the last page.
- 60 requests a minute per key.

### Days

```json
{
  "currency": "AED", "decimals": 2, "from": "2026-12-01", "to": "2026-12-01",
  "days": [{
    "date": "2026-12-01", "spending": 12500, "income": 0,
    "categories": [{ "id": "…", "name": "Groceries", "spending": 12500, "income": 0 }],
    "estimated": false, "incomplete": false
  }]
}
```

These are the numbers the app shows. Transfers and off-budget accounts don't count. Without `household`, the part of an expense shared with a household is left out, and it counts in that household's days instead. So adding a person's days to their household's days counts nothing twice.

A day with nothing on it is listed with zeros. `estimated` means an exchange rate was used or an amount isn't confirmed yet. `incomplete` means there was no rate for something, so the real total differs. Past days change when someone edits or adds a transaction, so programs that keep a copy should read recent days again.

### Net worth

```json
{ "date": "2026-12-01", "net_worth": 750000, "assets": 900000, "liabilities": 150000, "estimated": false, "incomplete": false }
```

This follows the Net Worth page for the person's own accounts. Account balances for past days are worked out from the transactions. A tracked item, such as a car or gold, counts at the last value saved on or before that day; metal prices are only saved on days the app was opened.

### Transactions

```json
{
  "id": "…", "date": "2026-12-01", "type": "expense", "amount": 12500, "currency": "AED", "payee": "Example Market",
  "account_id": "…", "to_account_id": null,
  "categories": [{ "id": "…", "name": "Groceries", "amount": 12500 }],
  "household_amount": 0
}
```

`amount` is in the account's currency. Transfers between two of the person's accounts also have `to_amount` and `to_currency`. An account that isn't the person's own is given as `null`. `household_amount` is the part shared with a household.

### Errors

`{ "error": { "code": "…", "message": "…" } }`

| Status | Codes |
| --- | --- |
| 400 | `bad_request` |
| 401 | `missing_key`, `invalid_key`, `expired_key` |
| 403 | `missing_permission` |
| 404 | `not_found` |
| 405 | `method_not_allowed` |
| 429 | `rate_limited` (wait for `Retry-After` seconds) |
| 500, 503 | `server_error`, `unavailable` (try again later) |

Within `/v1`, new fields and requests may be added. Nothing is renamed or removed.

## How it works

`supabase/functions/api` takes the request. `src/publicApi.ts` decides what the key may read and works out the answer with the same functions the app's pages use. The function runs with the service role, which skips row level security, so it reads only through the `qadr_api_*` database functions. Each takes the key owner's id and returns only what that person may see. `supabase/tests/api_keys.test.sql` checks this with several people.

## Turning it on

1. Apply `supabase/migrations/20261230000100_api_keys.sql`.
2. From the repository's root, run `supabase functions deploy api`. It imports code from `src/`, so it must be deployed from a full checkout. `supabase/config.toml` turns off the JWT check, because the function checks the API key itself.
3. Release the web app. Until steps 1 and 2 are done, Settings says API keys aren't set up yet.

Deploy the function again after changing how `src/` works out totals, or the API keeps the old way.
