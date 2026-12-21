import { useEffect, useMemo, useState } from "react";
import { ChevronDown, HandCoins, Receipt, Users } from "lucide-react";
import { errorMessage, money, type HouseholdActivity } from "./domain";
import { formatLocalizedDate, translateText as uiText, useLocale } from "./i18n";
import {
  groupActivity,
  localDay,
  type ActivityGroup,
  type ActivityLine,
  type ActivityTone,
} from "./householdActivity";
import { Button } from "@silsilalabs/ui";

/** Rows shown before "Show all". */
const FIRST_ROWS = 6;

const ICONS: Record<ActivityTone, typeof Receipt> = {
  share: Receipt,
  settle: HandCoins,
  member: Users,
};

function LineBody({ line }: { line: ActivityLine }) {
  const Icon = ICONS[line.tone];
  return (
    <>
      <span className={`household-activity-icon is-${line.tone}`} aria-hidden="true">
        <Icon size={14} />
      </span>
      <span className="household-activity-body">
        <span className="household-activity-text">{line.text}</span>
        {line.note && (
          <span className="household-activity-note">{line.note}</span>
        )}
      </span>
      {line.amount && (
        <span className={`num household-activity-amount is-${line.tone}`}>
          {line.amount}
        </span>
      )}
    </>
  );
}

function Row({ group }: { group: ActivityGroup }) {
  if (!group.items.length) {
    return (
      <li className="household-activity-item">
        <LineBody line={group} />
      </li>
    );
  }
  return (
    <li className="household-activity-folded">
      <details>
        <summary className="household-activity-item">
          <LineBody line={group} />
          <ChevronDown size={16} className="household-activity-chevron" aria-hidden="true" />
        </summary>
        <ul className="household-activity-sublist">
          {group.items.map((line) => (
            <li key={line.id} className="household-activity-subitem">
              <span className="household-activity-text">{line.text}</span>
              {line.amount && <span className="num">{line.amount}</span>}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** The last 30 things that happened in one household, newest first, by day. */
export function HouseholdActivityFeed({
  householdId,
  householdName,
  selfId,
  memberLabel,
  liveSettlementIds,
  onLoad,
  refreshKey,
}: {
  householdId: string;
  householdName: string;
  /** The signed-in member, shown as "You". */
  selfId?: string | null;
  memberLabel: (userId: string | null) => string;
  /** Settle-ups that still exist; ones undone since are left out. */
  liveSettlementIds?: ReadonlySet<string>;
  onLoad: (householdId: string) => Promise<HouseholdActivity[] | null>;
  /** Change it to load the feed again, e.g. after a settle-up. */
  refreshKey?: unknown;
}) {
  const { locale } = useLocale();
  const [items, setItems] = useState<HouseholdActivity[] | null>(null);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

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

  const days = useMemo(
    () =>
      groupActivity(
        items ?? [],
        { label: memberLabel, selfId, householdName, fmt: money, t: uiText },
        liveSettlementIds,
      ),
    // locale: the words change with the language.
    [items, memberLabel, selfId, householdName, liveSettlementIds, locale],
  );

  // Older servers have no feed; show nothing rather than an error.
  if (items === null && !error) return null;

  const rowCount = days.reduce((n, d) => n + d.groups.length, 0);
  let left = showAll ? Infinity : FIRST_ROWS;
  const shown = days
    .map((d) => {
      const groups = d.groups.slice(0, Math.max(0, left));
      left -= groups.length;
      return { ...d, groups };
    })
    .filter((d) => d.groups.length);
  const todayKey = localDay(new Date().toISOString());
  const yesterdayKey = localDay(new Date(Date.now() - 86_400_000).toISOString());
  const dayLabel = (day: string) =>
    day === todayKey
      ? uiText("Today")
      : day === yesterdayKey
        ? uiText("Yesterday")
        : formatLocalizedDate(day, locale, {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          });

  return (
    <div className="household-activity">
      <div className="household-section-label household-subhead">
        {uiText("Recent activity")}
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {items && rowCount === 0 && (
        <p className="muted small">{uiText("Nothing has happened here yet.")}</p>
      )}
      {shown.length > 0 && (
        <div className="household-activity-card">
          {shown.map((d) => (
            <section key={d.day} className="household-activity-day">
              <h5 className="household-activity-date">{dayLabel(d.day)}</h5>
              <ul className="household-activity-list">
                {d.groups.map((g) => (
                  <Row key={g.id} group={g} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {rowCount > FIRST_ROWS && (
        <Button
          variant="text"
          className="household-activity-more"
          type="button"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll
            ? uiText("Show less")
            : uiText("Show all {count}").replace("{count}", String(rowCount))}
        </Button>
      )}
    </div>
  );
}
