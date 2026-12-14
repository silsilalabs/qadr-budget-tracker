import { useId, useMemo, useState } from "react";
import type { HomeNetWorthPoint } from "./homeNetWorth";
import { useLocale } from "./i18n";

const W = 540;
const H = 95;
const INSET = 5;

export function HomeNetWorthChart({
  points,
  formatAmount,
}: {
  points: HomeNetWorthPoint[];
  formatAmount: (amount: number) => string;
}) {
  const id = useId();
  const { t, locale } = useLocale();
  const [selected, setSelected] = useState<number | undefined>();
  const rtl = locale === "ar";
  const baseLocale = rtl ? "ar-AE" : "en-AE";
  const dates = useMemo(
    () => ({
      full: new Intl.DateTimeFormat(baseLocale, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      short: new Intl.DateTimeFormat(baseLocale, {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    }),
    [baseLocale],
  );
  const coords = useMemo(() => {
    let min = points[0]?.amount ?? 0;
    let max = min;
    const last = points.length - 1;
    for (const p of points) {
      min = Math.min(min, p.amount);
      max = Math.max(max, p.amount);
    }
    return points.map((p, i) => ({
      x: !last
        ? W / 2
        : INSET + (W - INSET * 2) * (rtl ? 1 - i / last : i / last),
      y: max === min ? H / 2 : 86 - ((p.amount - min) / (max - min)) * 76,
    }));
  }, [points, rtl]);
  const line = useMemo(
    () => coords.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" "),
    [coords],
  );
  if (!points.length) return null;
  const last = points.length - 1;
  const index = selected === undefined ? last : Math.min(selected, last);
  const point = points[index];
  const mark = coords[index];
  const date = (iso: string, year = false) =>
    dates[year ? "full" : "short"].format(new Date(`${iso}T00:00:00Z`));
  const amount = (v: HomeNetWorthPoint) =>
    v.unavailable
      ? `${formatAmount(v.amount)} (${t("home.partialFx")})`
      : v.estimated
        ? `≈ ${formatAmount(v.amount)}`
        : formatAmount(v.amount);
  const describe = (v: HomeNetWorthPoint) =>
    `${date(v.date, true)} · ${amount(v)}`;
  return (
    <figure className="home-worth-trend" aria-label={t("home.trend")}>
      <div className="home-worth-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path className="home-worth-grid" d="M0 15H540 M0 51H540 M0 90H540" />
          <polyline className="home-worth-line" points={line} />
          <line
            className="home-worth-guide"
            x1={mark.x}
            x2={mark.x}
            y1="4"
            y2="91"
          />
          <circle className="home-worth-dot" cx={mark.x} cy={mark.y} r="4" />
        </svg>
        {last > 0 && (
          <input
            type="range"
            className="home-worth-scrubber"
            min="0"
            max={last}
            step="1"
            value={index}
            aria-label={t("home.trend")}
            aria-valuetext={describe(point)}
            aria-describedby={id}
            onChange={(event) => setSelected(Number(event.currentTarget.value))}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse" || event.buttons) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const position = (event.clientX - rect.left) / rect.width;
              setSelected(
                Math.max(
                  0,
                  Math.min(
                    last,
                    Math.round((rtl ? 1 - position : position) * last),
                  ),
                ),
              );
            }}
            onPointerLeave={(event) => {
              if (
                event.pointerType === "mouse" &&
                !event.currentTarget.matches(":focus-visible")
              )
                setSelected(undefined);
            }}
          />
        )}
      </div>
      <figcaption>
        {last > 0 && <span aria-hidden>{date(points[0].date)}</span>}
        <output id={id} aria-live="off">
          <bdi>{describe(point)}</bdi>
        </output>
        {last > 0 && <span aria-hidden>{date(points[last].date)}</span>}
      </figcaption>
    </figure>
  );
}
