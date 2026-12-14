import { useEffect, useState } from "react";
import { errorMessage, money, type HouseholdActivity } from "./domain";
import { translateText as uiText } from "./i18n";
import { describeActivity } from "./householdActivity";

/** The last 30 things that happened in one household, newest first. */
export function HouseholdActivityFeed({
  householdId,
  memberLabel,
  onLoad,
  refreshKey,
}: {
  householdId: string;
  memberLabel: (userId: string | null) => string;
  onLoad: (householdId: string) => Promise<HouseholdActivity[] | null>;
  /** Change it to load the feed again, e.g. after a settle-up. */
  refreshKey?: unknown;
}) {
  const [items, setItems] = useState<HouseholdActivity[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    onLoad(householdId)
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [householdId, onLoad, refreshKey]);

  // Older servers have no feed; show nothing rather than an error.
  if (items === null && !error) return null;
  return (
    <div className="household-activity">
      <h4>{uiText("Recent activity")}</h4>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {items && items.length === 0 && (
        <p className="muted small">{uiText("Nothing has happened here yet.")}</p>
      )}
      {items && items.length > 0 && (
        <ul className="household-activity-list">
          {items.map((a) => (
            <li key={a.id} className="household-activity-item">
              <span>{describeActivity(a, memberLabel, money, uiText)}</span>
              <time className="muted small" dateTime={a.created}>
                {new Date(a.created).toLocaleDateString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
