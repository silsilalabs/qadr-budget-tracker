const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True only for a real calendar date written as YYYY-MM-DD. */
export function isIsoCalendarDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * Resolves the signed-in user for a request's Authorization header, or null.
 * `getUser` is supabase-js `admin.auth.getUser`; an anon key or a bad token
 * comes back without a user.
 */
export async function authenticatedUserId(
  authorization: string | null,
  getUser: (jwt: string) => Promise<{ data: { user: { id: string } | null } | null; error: unknown }>,
): Promise<string | null> {
  const jwt = (authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return null;
  try {
    const { data, error } = await getUser(jwt);
    return error || !data?.user?.id ? null : data.user.id;
  } catch {
    return null;
  }
}
