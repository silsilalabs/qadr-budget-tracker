/**
 * Who-owes-whom wording for household balances, so the verb agrees with
 * its subject ("You owe Sam", "Sam owes you", "Sam owes Lee").
 * `name` labels another member by user id, `t` translates a phrase.
 */
type Translate = (english: string) => string;
const same: Translate = (s) => s;

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(who|whom)\}/g, (_, key: string) => vars[key] ?? "");
}

export function oweLine(
  from: string,
  to: string,
  me: string,
  name: (userId: string) => string,
  t: Translate = same,
): string {
  if (from === me) return fill(t("You owe {whom}"), { whom: name(to) });
  if (to === me) return fill(t("{who} owes you"), { who: name(from) });
  return fill(t("{who} owes {whom}"), { who: name(from), whom: name(to) });
}

/** The start of the line for someone the household paid back too much. */
export function overpaidLine(
  userId: string,
  me: string,
  name: (userId: string) => string,
  t: Translate = same,
): string {
  return userId === me
    ? t("You were paid back")
    : `${name(userId)} ${t("was paid back")}`;
}
