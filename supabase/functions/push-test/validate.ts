// Browser push services. push-test only sends to these hosts (or their
// subdomains), so a stored endpoint can't make the function call an internal
// or arbitrary address.
// shortcut: a fixed list; add a host here if a browser ships a new push service.
export const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com", // Chrome, Edge (Android), Brave, Opera, Samsung Internet
  "android.googleapis.com", // older Chrome subscriptions
  "push.services.mozilla.com", // Firefox (updates.push.services.mozilla.com)
  "push.apple.com", // Safari (web.push.apple.com)
  "notify.windows.com", // Edge on Windows (wns2-*.notify.windows.com)
];

export function isAllowedPushEndpoint(endpoint: unknown): boolean {
  // The URL parser silently drops tabs and newlines, so check the raw string.
  if (typeof endpoint !== "string" || endpoint.length > 2048 || /[^\x21-\x7e]/.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}
