import assert from "node:assert/strict";
import test from "node:test";
import { authenticatedUserId, isIsoCalendarDate } from "../supabase/functions/fx-rate/validate.ts";
import { isAllowedPushEndpoint } from "../supabase/functions/push-test/validate.ts";

test("push-test sends only to known browser push services", () => {
  for (const ok of [
    "https://fcm.googleapis.com/fcm/send/abc123:APA91b-x_y",
    "https://android.googleapis.com/gcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB",
    "https://web.push.apple.com/QGx1Zr3_example",
    "https://wns2-par02p.notify.windows.com/w/?token=BQYAAA%3d%3d",
    "https://fcm.googleapis.com:443/fcm/send/abc",
  ]) {
    assert.equal(isAllowedPushEndpoint(ok), true, ok);
  }
  for (const bad of [
    "",
    null,
    42,
    "not a url",
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://127.0.0.1/push",
    "https://169.254.169.254/latest/meta-data",
    "https://localhost/push",
    "https://10.0.0.5/push",
    "https://192.168.1.1/push",
    "https://[::1]/push",
    "https://0x7f.0.0.1/push",
    "https://metadata.google.internal/push",
    "https://push.example.com/1",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilfcm.googleapis.com.example/x",
    "https://notfcm.googleapis.co/x",
    "https://user:pass@fcm.googleapis.com/fcm/send/abc",
    "https://evil.example@fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://fcm.googleapis.com/fcm/send/a b",
    "https://fcm.googleapis.com/fcm/send/a\nb",
    "https://fcm.googleapis.com/fcm/send/a\tb",
    `https://fcm.googleapis.com/${"a".repeat(2100)}`,
  ]) {
    assert.equal(isAllowedPushEndpoint(bad), false, String(bad));
  }
});

test("fx-rate accepts only real calendar dates", () => {
  for (const ok of ["2026-01-01", "2026-12-31", "2024-02-29", "2000-02-29"]) {
    assert.equal(isIsoCalendarDate(ok), true, ok);
  }
  for (const bad of [
    "2026-99-99",
    "2026-02-30",
    "2026-02-29",
    "1900-02-29",
    "2026-13-01",
    "2026-00-10",
    "2026-04-31",
    "2026-01-00",
    "2026-1-01",
    "26-01-01",
    "2026-01-01T00:00",
    "",
  ]) {
    assert.equal(isIsoCalendarDate(bad), false, bad);
  }
});

test("fx-rate requires a signed-in user", async () => {
  const seen: string[] = [];
  const getUser = async (jwt: string) => {
    seen.push(jwt);
    if (jwt === "user-jwt") return { data: { user: { id: "u1" } }, error: null };
    // supabase-js answers the anon key (no `sub`) and bad tokens with an error.
    return { data: { user: null }, error: new Error("invalid claim: missing sub claim") };
  };
  assert.equal(await authenticatedUserId("Bearer user-jwt", getUser), "u1");
  assert.equal(await authenticatedUserId("bearer user-jwt", getUser), "u1");
  assert.equal(await authenticatedUserId("Bearer anon-key", getUser), null);
  assert.equal(await authenticatedUserId("Bearer expired", getUser), null);
  assert.equal(
    await authenticatedUserId("Bearer x", async () => ({ data: { user: { id: "u1" } }, error: new Error("x") })),
    null,
  );
  assert.equal(
    await authenticatedUserId("Bearer x", async () => {
      throw new Error("network");
    }),
    null,
  );
  const before = seen.length;
  assert.equal(await authenticatedUserId(null, getUser), null);
  assert.equal(await authenticatedUserId("", getUser), null);
  assert.equal(await authenticatedUserId("Bearer ", getUser), null);
  assert.equal(seen.length, before, "no lookup without a token");
});
