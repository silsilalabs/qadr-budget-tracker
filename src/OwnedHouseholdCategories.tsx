import { useEffect, useState } from "react";
import { errorMessage, type Category } from "./domain";
import type { QadrBackend } from "./backendTypes";
import { translateText as uiText } from "./i18n";
import { Button, TextField } from "@silsilalabs/ui";

export type OwnedCategoryBackend = Pick<QadrBackend, "loadOwnedCategories" | "saveOwnedCategory">;
type Capability = NonNullable<Awaited<ReturnType<NonNullable<QadrBackend["loadOwnedCategories"]>>>>;

export function OwnedHouseholdCategories({ backend, householdId }: {
  backend: OwnedCategoryBackend;
  householdId: string;
}) {
  const [data, setData] = useState<Capability | null>(null);
  const [target, setTarget] = useState<Category | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setData(null);
    setTarget(null);
    setError("");
    if (backend.loadOwnedCategories) {
      backend.loadOwnedCategories(householdId)
        .then((value) => { if (active) setData(value); })
        .catch((err) => { if (active) setError(errorMessage(err)); });
    }
    return () => { active = false; };
  }, [backend, householdId]);

  // With the gate off, a clean legacy workspace is unchanged. Any existing
  // owned rows remain listed read-only rather than disappearing on rollback.
  if (!data?.enabled && !data?.categories.length) {
    return error ? <p role="status">{error}</p> : null;
  }

  const canWrite = data.enabled && data.can_write && !!backend.saveOwnedCategory;
  return (
    <section aria-label={uiText("Household-owned categories")}>
      <div className="household-section-label">{uiText("Owned by this household")}</div>
      <p className="muted small">
        {uiText("These categories belong to this household, not to a member. Use them for household accounts or household expenses paid on your personal card.")}
      </p>
      {canWrite && (
        <Button
          variant="secondary"
          type="button"
          disabled={busy}
          onClick={() => { setTarget("new"); setError(""); }}
        >
          {uiText("Create household category")}
        </Button>
      )}
      {data.categories.map((category) => (
        <div className="household-share-item" key={category.id}>
          <span>{category.name}</span>
          {canWrite && (
            <Button
              variant="text"
              type="button"
              disabled={busy}
              aria-label={`${uiText("Rename household category")}: ${category.name}`}
              onClick={() => { setTarget(category); setError(""); }}
            >
              {uiText("Rename")}
            </Button>
          )}
        </div>
      ))}
      {canWrite && target && (
        <form key={target === "new" ? "new" : target.id} onSubmit={async (event) => {
          event.preventDefault();
          const field = new FormData(event.currentTarget).get("name");
          const name = String(field ?? "").trim().normalize("NFC");
          const id = target === "new" ? undefined : target.id;
          if (!name || name.length > 80) { setError(uiText("Enter a category name up to 80 characters.")); return; }
          if (data.categories.some((c) => c.id !== id && c.name.trim().normalize("NFC").toLowerCase() === name.toLowerCase())) {
            setError(uiText("A category in this household already has that name."));
            return;
          }
          setBusy(true);
          setError("");
          try {
            const saved = await backend.saveOwnedCategory!(householdId, name, id);
            setData((current) => current && ({
              ...current, categories: [...current.categories.filter((c) => c.id !== saved.id), saved]
                .sort((a, b) => a.name.localeCompare(b.name)),
            }));
            setTarget(null);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}>
          <TextField
            label={uiText("Category name")}
            name="name"
            maxLength={80}
            required
            defaultValue={target === "new" ? "" : target.name}
          />
          <Button variant="primary" type="submit" disabled={busy}>{uiText("Save category")}</Button>
          <Button
            variant="secondary"
            type="button"
            disabled={busy}
            onClick={() => { setTarget(null); setError(""); }}
          >{uiText("Cancel")}</Button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
