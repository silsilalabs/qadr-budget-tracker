import assert from "node:assert/strict";
import test from "node:test";
import { oweLine, overpaidLine } from "../src/householdPhrases.ts";

const names: Record<string, string> = { me: "Dana", u1: "Sam", u2: "Lee" };
const name = (id: string) => names[id] ?? "A former member";

test("the owe verb agrees with who owes", () => {
  assert.equal(oweLine("me", "u1", "me", name), "You owe Sam");
  assert.equal(oweLine("u1", "me", "me", name), "Sam owes you");
  assert.equal(oweLine("u1", "u2", "me", name), "Sam owes Lee");
  assert.equal(oweLine("gone", "u2", "me", name), "A former member owes Lee");
});

test("owe lines never show a (s) placeholder", () => {
  for (const [from, to] of [["me", "u1"], ["u1", "me"], ["u1", "u2"]]) {
    assert.doesNotMatch(oweLine(from, to, "me", name), /\(s\)/);
  }
});

test("owe lines go through the translator as whole phrases", () => {
  const ar: Record<string, string> = {
    "You owe {whom}": "أنت مدين لـ {whom}",
    "{who} owes you": "{who} مدين لك",
    "{who} owes {whom}": "{who} مدين لـ {whom}",
  };
  const t = (s: string) => ar[s] ?? s;
  assert.equal(oweLine("me", "u1", "me", name, t), "أنت مدين لـ Sam");
  assert.equal(oweLine("u1", "me", "me", name, t), "Sam مدين لك");
  assert.equal(oweLine("u1", "u2", "me", name, t), "Sam مدين لـ Lee");
});

test("a name with $ or braces is kept as written", () => {
  const odd = (id: string) => (id === "u1" ? "$& {whom}" : name(id));
  assert.equal(oweLine("u1", "u2", "me", odd), "$& {whom} owes Lee");
});

test("overpaid lines say were for you and was for others", () => {
  assert.equal(overpaidLine("me", "me", name), "You were paid back");
  assert.equal(overpaidLine("u1", "me", name), "Sam was paid back");
});
