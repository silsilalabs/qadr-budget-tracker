import type { ApiAccess, ApiScope } from "./publicApi.ts";

/** A key as the list in Settings shows it. The key itself is only ever shown once, when made. */
export interface ApiKeyInfo {
  id: string;
  name: string;
  key_preview: string;
  scopes: string[];
  access: ApiAccess;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface NewApiKey {
  name: string;
  scopes: ApiScope[];
  access: ApiAccess;
  /** Null for a key without an end date. */
  expiresDays: number | null;
}

export interface ApiKeysBackend {
  /** Where programs send their requests. */
  readonly address: string;
  list(): Promise<ApiKeyInfo[]>;
  create(value: NewApiKey): Promise<{ key: string; info: ApiKeyInfo }>;
  remove(id: string): Promise<void>;
}

export const API_KEY_COLUMNS = "id, name, key_preview, scopes, access, expires_at, last_used_at, created_at";

export function normalizeApiKey(row: Record<string, unknown>): ApiKeyInfo {
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    key_preview: String(row.key_preview ?? ""),
    scopes: Array.isArray(row.scopes) ? row.scopes.filter((s): s is string => typeof s === "string") : [],
    access: row.access === "add" || row.access === "edit" ? row.access : "read",
    expires_at: text(row.expires_at),
    last_used_at: text(row.last_used_at),
    created_at: text(row.created_at) ?? "",
  };
}

/** The permissions a person can tick, in the order shown. Phrases go through uiText. */
export const API_SCOPE_CHOICES: readonly { scope: ApiScope; label: string; hint: string }[] = [
  { scope: "days", label: "Daily totals", hint: "Spending and income per day and category." },
  { scope: "net_worth", label: "Net worth", hint: "One figure for each day." },
  { scope: "accounts", label: "Accounts", hint: "Names, types and balances." },
  { scope: "transactions", label: "Transactions", hint: "Dates, amounts, payees and categories, without notes." },
  { scope: "household", label: "Household totals", hint: "Daily totals of your households, including what other members spent." },
];

/** What a key can do with transactions, from least to most. */
export const API_ACCESS_CHOICES: readonly { access: ApiAccess; label: string }[] = [
  { access: "read", label: "Read only" },
  { access: "add", label: "Read, and add transactions" },
  { access: "edit", label: "Read, add and edit transactions" },
];
