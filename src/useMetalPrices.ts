import { useEffect, useState } from "react";
import {
  areMetalPricesFresh,
  fetchMetalPrices,
  mergeMetalPrices,
  readCachedMetalPrices,
  writeCachedMetalPrices,
  type MetalPrices,
} from "./metalHoldings.ts";

/**
 * Live metal prices, fetched only while something needs them (a holding exists or the
 * editor is open) and kept for 15 minutes. A failed fetch keeps the last saved prices.
 */
export function useMetalPrices(enabled: boolean): {
  prices: MetalPrices | null;
  error: string;
  /** True once the prices are known to be current, not just the last ones saved. */
  fresh: boolean;
} {
  const [prices, setPrices] = useState<MetalPrices | null>(() => readCachedMetalPrices());
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState(() => areMetalPricesFresh(readCachedMetalPrices(), new Date()));
  useEffect(() => {
    if (!enabled) return;
    const cached = readCachedMetalPrices();
    if (areMetalPricesFresh(cached, new Date())) {
      setPrices(cached);
      setFresh(true);
      return;
    }
    let cancelled = false;
    fetchMetalPrices()
      .then((fetched) => {
        if (cancelled) return;
        const merged = mergeMetalPrices(readCachedMetalPrices(), fetched);
        writeCachedMetalPrices(merged);
        setPrices(merged);
        setFresh(true);
        setError("");
      })
      .catch(() => {
        if (!cancelled) setError("Live metal prices couldn't be loaded just now.");
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return { prices, error, fresh };
}
