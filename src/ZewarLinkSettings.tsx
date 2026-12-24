import { useState } from "react";
import { Gem, Link2, RefreshCw, Unlink } from "lucide-react";
import { confirmDialog } from "./dialogStore";
import { translateText as uiText } from "./i18n";
import type { ZewarLinkState } from "./useZewarLink";
import { normalizeZewarCode, zewarPieceCount } from "./zewarLink";
import { Button, TextField } from "@silsilalabs/ui";

/** Settings > Connect Zewar: show a Zewar portfolio (jewellery, investments, property) in Net Worth. */
export function ZewarLinkSettings({
  link,
  signedIn,
  valueText,
  movable,
  onMove,
  toReview = 0,
  unpriced = 0,
  onReview,
  onShowHidden,
}: {
  link: ZewarLinkState;
  signedIn: boolean;
  /** Today's value of everything in Zewar, formatted, or null while it can't be priced. */
  valueText: string | null;
  /** How many metal holdings here could move into Zewar. */
  movable: number;
  onMove: () => Promise<void>;
  /** New Zewar lines waiting to be looked at before they count. */
  toReview?: number;
  /** Shared lines with no price in Zewar yet. */
  unpriced?: number;
  onReview?: () => void;
  onShowHidden?: () => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const status = link.status;
  const connected = status?.connected === true ? status : null;
  const shares = connected?.shares ?? null;
  // An older Zewar doesn't say what it shares; it shares jewellery only.
  const sharedKinds = [
    !shares || shares.jewellery ? uiText("jewellery") : null,
    shares?.investments ? uiText("investments") : null,
    shares?.property ? uiText("property") : null,
  ].filter((kind): kind is string => kind !== null);
  const hiddenCount = connected?.hidden.length ?? 0;

  async function connect() {
    const normalized = normalizeZewarCode(code);
    if (!normalized) {
      setCodeError(uiText("Enter the code from Zewar, like ZW-ABCD-EFGH-JKMN."));
      return;
    }
    setCodeError("");
    if (await link.connect(normalized)) setCode("");
  }

  async function disconnect() {
    const ok = await confirmDialog({
      title: uiText("Disconnect Zewar?"),
      message: uiText(
        "Net Worth keeps the items from Zewar at their last values, and you can delete them. Everything stays in Zewar.",
      ),
      confirmLabel: uiText("Disconnect"),
      tone: "danger",
    });
    if (ok) await link.disconnect();
  }

  async function move() {
    const ok = await confirmDialog({
      title: uiText("Move your metal holdings into Zewar?"),
      message: uiText(
        "Each one becomes a piece in Zewar, with its weight, purity and what you paid. Once Zewar has it, it's removed here, so nothing is counted twice.",
      ),
      confirmLabel: uiText("Move them"),
    });
    if (ok) await onMove();
  }

  return (
    <section className="data-backup zewar-link-settings" aria-labelledby="zewar-link-heading">
      <div className="data-backup-head">
        <h3 id="zewar-link-heading">
          <Gem size={15} /> {uiText("Connect Zewar")}
        </h3>
        <p className="muted small">
          {uiText(
            "Zewar keeps a detailed record of your jewellery, investments and property. Connect it to count them in Net Worth: jewellery as one item at today's metal price, and each investment and property you share as its own item, at Zewar's value.",
          )}
        </p>
      </div>

      {!signedIn ? (
        <p className="muted small">{uiText("Sign in to connect Zewar.")}</p>
      ) : !link.available ? (
        <p className="muted small">{uiText("Connect Zewar isn't set up on this server yet.")}</p>
      ) : connected ? (
        <>
          <p className="small">
            <Link2 size={13} /> <b>{uiText("Connected to Zewar")}</b>
            {connected.ready ? (
              <>
                {" · "}
                {zewarPieceCount(connected.holdings)} {uiText("pieces")}
              </>
            ) : (
              <>
                {" · "}
                {uiText("waiting for Zewar's totals")}
              </>
            )}
            {valueText && (
              <>
                {" · "}
                {uiText("worth about")} {valueText}
              </>
            )}
          </p>
          {connected.ready && (
            <p className="muted small">
              {uiText("Zewar shares:")} {sharedKinds.join(uiText(", "))}.{" "}
              {uiText("Choose what to share in Zewar, under Connected apps.")}
            </p>
          )}
          {toReview > 0 && onReview && (
            <div className="data-backup-preview">
              <p className="small">
                {uiText("New lines from Zewar may already be counted here. They aren't counted until you look.")}
              </p>
              <div className="data-backup-actions">
                <Button variant="primary" type="button" disabled={link.busy} onClick={onReview}>
                  {uiText("Review")} ({toReview})
                </Button>
              </div>
            </div>
          )}
          {unpriced > 0 && (
            <p className="muted small">
              {unpriced === 1
                ? uiText("1 has no price in Zewar yet, so it isn't counted.")
                : uiText("{count} have no price in Zewar yet, so they aren't counted.").replace("{count}", String(unpriced))}
            </p>
          )}
          {hiddenCount > 0 && connected.canHide && onShowHidden && (
            <p className="muted small">
              {hiddenCount === 1
                ? uiText("You removed 1 line from Zewar here.")
                : uiText("You removed {count} lines from Zewar here.").replace("{count}", String(hiddenCount))}{" "}
              <Button variant="text" type="button" disabled={link.busy} onClick={() => void onShowHidden()}>
                {uiText("Show them again")}
              </Button>
            </p>
          )}
          {connected.stale && (
            <p className="muted small">
              {uiText("Zewar couldn't be reached just now, so these are the last totals it sent.")}
            </p>
          )}
          <div className="data-backup-actions">
            <Button
              variant="secondary"
              type="button"
              disabled={link.busy}
              onClick={() => void link.refresh(true)}
            >
              <RefreshCw size={14} /> {uiText("Update now")}
            </Button>
            <Button
              variant="secondary"
              type="button"
              disabled={link.busy}
              onClick={() => void disconnect()}
            >
              <Unlink size={14} /> {uiText("Disconnect")}
            </Button>
          </div>
          {movable > 0 &&
            (connected.canImport ? (
              <div className="data-backup-preview">
                <p className="small">
                  {uiText("You also have metal holdings here. Move them into Zewar so each piece is counted once.")}
                </p>
                <div className="data-backup-actions">
                  <Button
                    variant="primary"
                    type="button"
                    disabled={link.busy}
                    onClick={() => void move()}
                  >
                    {uiText("Move to Zewar")} ({movable})
                  </Button>
                </div>
              </div>
            ) : (
              <p className="muted small">
                {uiText(
                  "Your metal holdings here are counted as well as Zewar's. To move them into Zewar, get a new code in Zewar and connect again: moving is open for a day after connecting.",
                )}
              </p>
            ))}
        </>
      ) : (
        <>
          {status?.connected === false && status.ended && (
            <p className="muted small">{uiText("Zewar ended the link. Connect again to keep Net Worth up to date.")}</p>
          )}
          <p className="muted small">
            {uiText("In Zewar, open Account, then Connected apps, and choose Connect {app} to get a code.")}
          </p>
          <form
            className="data-backup-actions"
            onSubmit={(e) => {
              e.preventDefault();
              void connect();
            }}
          >
            <TextField
              aria-label={uiText("Code from Zewar")}
              placeholder="ZW-XXXX-XXXX-XXXX"
              value={code}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={30}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button variant="primary" type="submit" disabled={link.busy || !code.trim()}>
              {uiText("Connect")}
            </Button>
          </form>
          {codeError && <p className="error small">{codeError}</p>}
        </>
      )}
      {link.error && <p className="error small">{uiText(link.error)}</p>}
    </section>
  );
}
