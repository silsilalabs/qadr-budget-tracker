import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { Button, Checkbox, TextField } from "@silsilalabs/ui";
import { API_ACCESS_CHOICES, API_SCOPE_CHOICES, type ApiKeyInfo, type ApiKeysBackend } from "./apiKeys";
import { MissingCollectionError } from "./backendTypes";
import { formatDate } from "./dates";
import { confirmDialog } from "./dialogStore";
import { errorMessage, uaeToday } from "./domain";
import { translateText as uiText } from "./i18n";
import type { ApiAccess, ApiScope } from "./publicApi";
import { SelectField } from "./ui/SelectField";

const day = (iso: string) => formatDate(uaeToday(new Date(iso)));

/** Settings > API keys: let a person's other programs read their data and add transactions. */
export function ApiKeysSettings({
  api,
  signedIn,
}: {
  /** Absent where the server has no API. */
  api: ApiKeysBackend | undefined;
  signedIn: boolean;
}) {
  const [keys, setKeys] = useState<ApiKeyInfo[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>([]);
  const [access, setAccess] = useState<ApiAccess>("read");
  const [expires, setExpires] = useState("0");
  const [made, setMade] = useState<{ id: string; key: string } | null>(null);
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    if (!api || !signedIn) return;
    setError("");
    try {
      setKeys(await api.list());
      setAvailable(true);
    } catch (e) {
      if (e instanceof MissingCollectionError) setAvailable(false);
      else setError(errorMessage(e));
    }
  }, [api, signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  function chooseAccess(next: ApiAccess) {
    setAccess(next);
    // Adding and editing answer with the transaction, so they need to read them.
    if (next !== "read") setScopes((list) => (list.includes("transactions") ? list : [...list, "transactions"]));
  }

  async function create() {
    if (!api || busy) return;
    if (!name.trim() || !scopes.length) {
      setError("Give the key a name and choose what it can read.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api.create({ name: name.trim(), scopes, access, expiresDays: Number(expires) || null });
      setMade({ id: result.info.id, key: result.key });
      setKeys((list) => [result.info, ...(list ?? [])]);
      setFormOpen(false);
      setName("");
      setScopes([]);
      setAccess("read");
      setExpires("0");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(key: ApiKeyInfo) {
    if (!api || busy) return;
    const ok = await confirmDialog({
      title: uiText("Turn off this key?"),
      message: uiText("Anything using {name} stops working at once. What it already read or added stays.").replace("{name}", () => key.name),
      confirmLabel: uiText("Turn off"),
      cancelLabel: uiText("Cancel"),
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await api.remove(key.id);
      setKeys((list) => (list ?? []).filter((k) => k.id !== key.id));
      if (made?.id === key.id) setMade(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function copy(what: string, value: string) {
    void navigator.clipboard?.writeText(value).then(
      () => setCopied(what),
      () => setError("Couldn't copy it. Select the text and copy it yourself."),
    );
  }

  const copyField = (what: string, label: string, value: string) => (
    <div className="security-inline-form">
      <TextField type="text" readOnly aria-label={label} value={value} dir="ltr" />
      <Button variant="secondary" type="button" onClick={() => copy(what, value)}>
        <Copy size={14} /> {copied === what ? uiText("Copied") : uiText("Copy")}
      </Button>
    </div>
  );

  return (
    <section className="data-backup api-keys-settings" aria-labelledby="api-keys-heading">
      <div className="data-backup-head">
        <h3 id="api-keys-heading">
          <KeyRound size={15} /> {uiText("API keys")}
        </h3>
        <p className="muted small">
          {uiText("Let your own programs read your data from {app}, or add transactions to it. Each key can only do what you choose, and none can delete anything.")}
        </p>
      </div>

      {!signedIn ? (
        <p className="muted small">{uiText("Sign in to make API keys.")}</p>
      ) : !api || !available ? (
        <p className="muted small">{uiText("API keys aren't set up on this server yet.")}</p>
      ) : (
        <>
          {made && (
            <div className="data-backup-preview" role="status">
              <b>{uiText("Copy your new key now. It won't be shown again.")}</b>
              {copyField("key", uiText("New API key"), made.key)}
              <p className="muted small">{uiText("Anyone with this key can do what you chose, so keep it like a password.")}</p>
              <div className="data-backup-actions">
                <Button variant="secondary" type="button" onClick={() => setMade(null)}>
                  {uiText("Done")}
                </Button>
              </div>
            </div>
          )}

          {keys?.map((key) => (
            <div className="security-row" key={key.id}>
              <div>
                <b>{key.name}</b> <span className="muted small" dir="ltr">{key.key_preview}</span>
                <p className="muted small">
                  {uiText(API_ACCESS_CHOICES.find((c) => c.access === key.access)!.label)}
                </p>
                <p className="muted small">
                  {key.scopes
                    .map((s) => uiText(API_SCOPE_CHOICES.find((c) => c.scope === s)?.label ?? s))
                    .join(" · ")}
                </p>
                <p className="muted small">
                  {key.last_used_at
                    ? uiText("Last used {date}").replace("{date}", day(key.last_used_at))
                    : uiText("Never used")}
                  {key.expires_at && (
                    <>
                      {" · "}
                      {uiText(Date.parse(key.expires_at) <= Date.now() ? "Ended {date}" : "Ends {date}").replace("{date}", day(key.expires_at))}
                    </>
                  )}
                </p>
              </div>
              <Button
                variant="secondary"
                type="button"
                disabled={busy}
                aria-label={uiText("Turn off {name}").replace("{name}", () => key.name)}
                onClick={() => void remove(key)}
              >
                <Trash2 size={14} /> {uiText("Turn off")}
              </Button>
            </div>
          ))}

          {formOpen ? (
            <form
              className="security-sub-form"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <TextField
                label={uiText("Name")}
                placeholder={uiText("What will use it, like My spreadsheet")}
                value={name}
                maxLength={60}
                autoComplete="off"
                onChange={(e) => setName(e.target.value)}
              />
              <SelectField
                label={uiText("What it can do")}
                value={access}
                onChange={(e) => chooseAccess(e.target.value as ApiAccess)}
              >
                {API_ACCESS_CHOICES.map((choice) => (
                  <option key={choice.access} value={choice.access}>{uiText(choice.label)}</option>
                ))}
              </SelectField>
              <div role="group" aria-label={uiText("What it can read")} className="data-backup-restore">
                <b className="small">{uiText("What it can read")}</b>
                {API_SCOPE_CHOICES.map((choice) => (
                  <Checkbox
                    key={choice.scope}
                    isSelected={scopes.includes(choice.scope)}
                    isDisabled={choice.scope === "transactions" && access !== "read"}
                    onChange={(on) =>
                      setScopes((list) => (on ? [...list, choice.scope] : list.filter((s) => s !== choice.scope)))}
                    label={`${uiText(choice.label)}: ${uiText(choice.hint)}`}
                    className="security-checkbox"
                  />
                ))}
              </div>
              <SelectField label={uiText("Works until")} value={expires} onChange={(e) => setExpires(e.target.value)}>
                <option value="0">{uiText("I turn it off")}</option>
                <option value="30">{uiText("30 days from now")}</option>
                <option value="90">{uiText("90 days from now")}</option>
                <option value="365">{uiText("A year from now")}</option>
              </SelectField>
              <p className="muted small">
                {uiText("Signing out or changing your password doesn't turn off your keys.")}
              </p>
              <div className="data-backup-actions">
                <Button variant="primary" type="submit" disabled={busy}>
                  {uiText("Make key")}
                </Button>
                <Button variant="secondary" type="button" disabled={busy} onClick={() => setFormOpen(false)}>
                  {uiText("Cancel")}
                </Button>
              </div>
            </form>
          ) : (
            keys && (
              <div className="data-backup-actions">
                <Button variant="secondary" type="button" disabled={busy || keys.length >= 10} onClick={() => setFormOpen(true)}>
                  <Plus size={14} /> {uiText("New key")}
                </Button>
              </div>
            )
          )}
          {!!keys?.length && (
            <div className="data-backup-restore">
              <span className="muted small">{uiText("Address for your programs")}</span>
              {copyField("address", uiText("Address for your programs"), api.address)}
            </div>
          )}
        </>
      )}
      {error && <p className="error small" role="alert">{uiText(error)}</p>}
    </section>
  );
}
