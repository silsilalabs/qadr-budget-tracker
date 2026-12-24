import assert from "node:assert/strict";
import test from "node:test";
import { addDaysIso } from "../src/domain.ts";
import type { RateProvider } from "../src/fxRates.ts";
import { MAX_FETCHES, prepareRates } from "../supabase/functions/api/rates.ts";

function provider(rate: number | null) {
  const asked: string[] = [];
  const p: RateProvider = {
    name: "test",
    async getRate(from, to, date) {
      asked.push(`${from}|${to}|${date}`);
      return rate === null ? null : { from, to, rate, rateDate: date, provider: "test" };
    },
  };
  return { p, asked };
}
const need = (date: string, from = "EUR") => ({ from, to: "AED", date });

test("a rate the server already has, up to a week older, isn't fetched again", async () => {
  const { p, asked } = provider(4.1);
  const lookup = await prepareRates([need("2026-03-05"), need("2026-03-20")],
    async () => [{ base: "EUR", quote: "AED", rate_date: "2026-03-01", rate: 4, provider: "cache" }], p);
  assert.deepEqual(asked, ["EUR|AED|2026-03-20"]);
  assert.equal(lookup("EUR", "AED", "2026-03-05").rate, 4);
  assert.deepEqual(lookup("EUR", "AED", "2026-03-20"), { rate: 4.1, estimated: true });
});

test("a year of missing days asks for a few rates spread over it", async () => {
  const { p, asked } = provider(4.1);
  const days = Array.from({ length: 366 }, (_, i) => addDaysIso("2025-03-01", i));
  const lookup = await prepareRates(days.map((d) => need(d)), async () => [], p);
  assert.ok(asked.length <= MAX_FETCHES && asked.length > MAX_FETCHES / 2, String(asked.length));
  assert.ok(asked.at(-1)! > "EUR|AED|2026-01", "the end of the range is covered too");
  assert.ok(days.every((d) => lookup("EUR", "AED", d).rate === 4.1));
});

test("without any rate, the amount is unavailable rather than guessed", async () => {
  const lookup = await prepareRates([need("2026-03-05")], async () => [], provider(null).p);
  assert.equal(lookup("EUR", "AED", "2026-03-05").rate, null);
  assert.deepEqual(lookup("AED", "AED", "2026-03-05"), { rate: 1, estimated: false });
});

test("nothing is asked for when there's nothing to convert", async () => {
  const { p, asked } = provider(4.1);
  await prepareRates([], async () => assert.fail("no cache read"), p);
  assert.deepEqual(asked, []);
});
