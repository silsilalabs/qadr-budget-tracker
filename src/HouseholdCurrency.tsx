import { useRef, useState } from "react";
import { CurrencyPicker } from "./CurrencyPicker";
import { errorMessage } from "./domain";
import { fxRateService, type ResolvedRate } from "./fxRates";
import { translateText as uiText } from "./i18n";

/**
 * Lets a household owner change the household's currency. Budgets the
 * household owns are converted at the rate shown here, and only once the
 * owner confirms. Shared expenses keep the currency they were recorded in.
 */
export function HouseholdCurrency({
  currency,
  disabled,
  onChange,
}: {
  currency: string;
  disabled: boolean;
  /** Rate is major units of the new currency per one of the old, or null. */
  onChange: (next: string, rate: number | null) => Promise<void>;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const [rate, setRate] = useState<ResolvedRate | null>(null);
  const [loadingRate, setLoadingRate] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  // Only the newest rate request may set the rate shown and used.
  const request = useRef(0);

  async function pick(next: string) {
    setError("");
    setStatus("");
    if (next === currency) {
      setTarget(null);
      return;
    }
    const id = ++request.current;
    setTarget(next);
    setRate(null);
    setLoadingRate(true);
    try {
      const resolved = await fxRateService.getRate(currency, next);
      if (id === request.current) setRate(resolved);
    } finally {
      if (id === request.current) setLoadingRate(false);
    }
  }

  // The rate must be for exactly this change, or none is sent.
  const rateForTarget =
    rate && target && rate.from === currency && rate.to === target
      ? rate.rate
      : null;

  function cancel() {
    request.current++;
    setLoadingRate(false);
    setTarget(null);
  }

  async function confirm() {
    if (!target || loadingRate) return;
    setError("");
    setWorking(true);
    try {
      await onChange(target, rateForTarget);
      setStatus(
        uiText("The household currency is now {currency}.").replace(
          "{currency}",
          target,
        ),
      );
      setTarget(null);
    } catch (err) {
      setError(uiText(errorMessage(err)));
    } finally {
      setWorking(false);
    }
  }

  const busy = disabled || working;

  return (
    <div className="household-currency">
      <div className="household-section-label">
        {uiText("Household currency")}
      </div>
      <p className="muted small">
        {uiText(
          "Shared expenses keep the currency they were recorded in. Balances and settle-ups are shown in the household currency.",
        )}
      </p>
      <CurrencyPicker
        value={target ?? currency}
        ariaLabel={uiText("Household currency")}
        disabled={busy || loadingRate}
        onChange={(next) => void pick(next)}
      />
      {target && (
        <div className="household-leave-panel" role="status">
          <p>
            <strong>
              {uiText("Change from {from} to {to}?")
                .replace("{from}", currency)
                .replace("{to}", target)}
            </strong>
          </p>
          <p className="muted small">
            {loadingRate
              ? uiText("Getting today's exchange rate…")
              : rate && rateForTarget
                ? uiText(
                    "Budgets this household owns will be converted at 1 {from} = {rate} {to}, the rate for {date}.",
                  )
                    .replace("{from}", currency)
                    .replace("{to}", target)
                    .replace("{rate}", formatRate(rateForTarget))
                    .replace("{date}", rate.rateDate)
                : uiText(
                    "No exchange rate is available right now. A household with budgets keeps its currency until a rate is available.",
                  )}
          </p>
          <div className="household-inline-form">
            <button
              type="button"
              disabled={busy || loadingRate}
              onClick={() => void confirm()}
            >
              {uiText("Change currency")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={working}
              onClick={cancel}
            >
              {uiText("Cancel")}
            </button>
          </div>
        </div>
      )}
      {status && <p className="muted small">{status}</p>}
      {error && (
        <p className="error-text small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function formatRate(rate: number): string {
  return Number(rate.toPrecision(6)).toString();
}
