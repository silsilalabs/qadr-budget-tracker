// Exchange rates for the API: the shared qadr_fx_rates cache first, then the same public
// sources the app uses. Only currency codes and dates are ever sent to them.
import {
  CompositeRateProvider,
  FawazAhmedProvider,
  FrankfurterProvider,
  FxRateService,
  MemoryFxRateStore,
  type RateProvider,
} from "../../../src/fxRates.ts";
import { addDaysIso } from "../../../src/domain.ts";
import type { RateLookupFn } from "../../../src/multiCurrency.ts";
import type { RateNeed } from "../../../src/publicApi.ts";

export interface CachedRate {
  base: string;
  quote: string;
  rate_date: string;
  rate: number;
  provider: string;
}

/** Most look-ups to other sites in one request. Days past it use the nearest known rate. */
export const MAX_FETCHES = 12;
/** A known rate up to this many days older is close enough not to ask for another. */
const NEAR_DAYS = 7;

export function publicRateProvider(timeoutMs = 4000): RateProvider {
  const fetcher: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  return new CompositeRateProvider([new FawazAhmedProvider(fetcher), new FrankfurterProvider(fetcher)]);
}

export async function prepareRates(
  needs: readonly RateNeed[],
  cached: (pairs: { from: string; to: string }[], since: string, until: string) => Promise<CachedRate[]>,
  provider: RateProvider | null,
): Promise<RateLookupFn> {
  const service = new FxRateService({ provider, store: new MemoryFxRateStore() });
  const unique = [...new Map(needs.map((n) => [`${n.from}|${n.to}|${n.date}`, n])).values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  if (unique.length) {
    const pairs = [...new Map(unique.map((n) => [`${n.from}|${n.to}`, { from: n.from, to: n.to }])).values()];
    const known = await cached(pairs, addDaysIso(unique[0].date, -NEAR_DAYS), unique[unique.length - 1].date);
    service.seed(known.map((r) => ({ base: r.base, quote: r.quote, rateDate: r.rate_date, rate: Number(r.rate), provider: r.provider })));

    const dates = new Map<string, string[]>();
    for (const r of known) {
      const key = `${r.base}|${r.quote}`;
      dates.set(key, [...(dates.get(key) ?? []), r.rate_date]);
    }
    const missing: RateNeed[] = [];
    for (const n of unique) {
      const key = `${n.from}|${n.to}`;
      const have = dates.get(key) ?? [];
      const oldest = addDaysIso(n.date, -NEAR_DAYS);
      if (have.some((d) => d <= n.date && d >= oldest)) continue;
      missing.push(n);
      dates.set(key, [...have, n.date]);
    }
    // Too many to fetch: spread them over the whole range rather than only its start.
    const step = Math.max(1, missing.length / MAX_FETCHES);
    const chosen = missing.filter((_, i) => Math.floor(i / step) !== Math.floor((i - 1) / step)).slice(0, MAX_FETCHES);
    await service.prefetchPairs(chosen);
  }
  return (from, to, date) => {
    const found = service.getCachedRateSync(from, to, date);
    return { rate: found.rate, estimated: found.status === "estimated" };
  };
}
