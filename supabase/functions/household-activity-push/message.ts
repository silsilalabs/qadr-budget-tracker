// Pure helpers for household-activity-push, kept apart so tests can run them
// without Deno.

export type ActivityRow = {
  id: string;
  household_id: string;
  actor_id: string | null;
  kind: string;
  subject_id: string | null;
  details: Record<string, unknown> | null;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Minor units to "AED 45.00", using the currency's usual decimals. */
export function formatMinor(amount: unknown, currency: unknown): string {
  const code = /^[A-Z]{3}$/.test(str(currency)) ? str(currency) : "AED";
  const n = Math.trunc(Number(amount));
  const value = Number.isFinite(n) ? n : 0;
  try {
    const f = new Intl.NumberFormat("en", { style: "currency", currency: code });
    const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
    return f.format(value / 10 ** digits).replace(/\u00a0/g, " ");
  } catch {
    return `${code} ${(value / 100).toFixed(2)}`;
  }
}

const ROLE: Record<string, string> = { owner: "an owner", editor: "an editor", viewer: "a viewer" };

/**
 * The push text one member gets for one activity row, or null when they
 * shouldn't get one (they did it themselves). `name` gives a member's display
 * name; `recipient` is the member being notified.
 */
export function pushFor(
  row: ActivityRow,
  householdName: string,
  recipient: string,
  name: (userId: string | null) => string,
): { title: string; body: string; url: string; tag: string } | null {
  if (row.actor_id && row.actor_id === recipient) return null;
  const d = row.details ?? {};
  const who = (id: string | null) => (id && id === recipient ? "you" : name(id));
  const Who = (id: string | null) => (id && id === recipient ? "You" : name(id));
  const subject = str(d.user_id) || row.subject_id;
  let body: string;
  switch (row.kind) {
    case "expense_shared":
      body = `${name(row.actor_id)} shared ${str(d.payee) || "an expense"}: ${formatMinor(d.amount, d.currency)}`;
      break;
    case "settled":
      body = d.from_user
        ? `${Who(str(d.from_user))} paid ${who(str(d.to_user))} ${formatMinor(d.amount, d.currency)}`
        : `${householdName} paid ${who(str(d.to_user))} ${formatMinor(d.amount, d.currency)}`;
      break;
    case "member_joined":
      body = `${name(subject)} joined the household`;
      break;
    case "member_left":
      body = `${name(subject)} left the household`;
      break;
    case "member_removed":
      body = `${name(row.actor_id)} removed ${name(subject)}`;
      break;
    case "role_changed": {
      const role = ROLE[str(d.to)] ?? "a member";
      body = subject === recipient ? `You're now ${role}` : `${name(subject)} is now ${role}`;
      break;
    }
    default:
      return null;
  }
  return {
    title: householdName || "Your household",
    body,
    url: "/",
    tag: `qadr-household-${row.id}`,
  };
}

/** Same length and content, compared without leaking where they differ. */
export function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
