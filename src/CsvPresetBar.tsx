import { translateText as uiText } from "./i18n";
import { useEffect, useState, type ReactNode } from "react";
import {
  presetKey,
  type CsvPreset,
  type MissingPresetColumn,
} from "./csvPresets";
import { Button } from "@silsilalabs/ui";

function PresetNameRow({
  label,
  initial,
  placeholder,
  submitLabel,
  submitVariant,
  onSubmit,
  onEdit,
  children,
}: {
  label: string;
  initial: string;
  placeholder?: string;
  submitLabel: (name: string) => string;
  submitVariant: "primary" | "secondary";
  onSubmit: (name: string) => void;
  onEdit: () => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState(initial);
  useEffect(() => setName(initial), [initial]);
  return (
    <div className="csv-preset-row">
      <label>
        {label}
        <input
          placeholder={placeholder}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            onEdit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSubmit(name);
            }
          }}
        />
      </label>
      <Button variant={submitVariant} type="button" onClick={() => onSubmit(name)}>
        {submitLabel(name)}
      </Button>
      {children}
    </div>
  );
}

export function CsvPresetBar({
  presets,
  presetsState,
  presetBusy,
  presetScope,
  activePreset,
  activePresetName,
  suggestedPreset,
  canSavePreset,
  renaming,
  presetError,
  presetStatus,
  activeMissing,
  missingNotice,
  onApplySuggested,
  onDismissSuggested,
  onSelectPreset,
  onStartRename,
  onCancelRename,
  onRenamePreset,
  onDeletePreset,
  onSavePreset,
  onClearPresetError,
  onRetryLoad,
}: {
  presets: CsvPreset[];
  presetsState: "loading" | "ready" | "failed";
  presetBusy: boolean;
  presetScope: "account" | "browser";
  activePreset: CsvPreset | null;
  activePresetName: string;
  suggestedPreset: CsvPreset | null;
  canSavePreset: boolean;
  renaming: boolean;
  presetError: string;
  presetStatus: string;
  activeMissing: MissingPresetColumn[];
  missingNotice: {
    presetName: string;
    missing: MissingPresetColumn[];
  } | null;
  onApplySuggested: (preset: CsvPreset) => void;
  onDismissSuggested: () => void;
  onSelectPreset: (name: string) => void;
  onStartRename: () => void;
  onCancelRename: () => void;
  onRenamePreset: (name: string) => void;
  onDeletePreset: () => void;
  onSavePreset: (name: string) => void;
  onClearPresetError: () => void;
  onRetryLoad: () => void;
}) {
  const presetsReady = presetsState === "ready";
  return (
    <div className="csv-presets">
      <fieldset disabled={presetBusy || !presetsReady}>
        {suggestedPreset && (
          <div role="status" className="notice csv-preset-banner">
            <span>
              {" "}
              {uiText("Matching preset found:")} <b>{suggestedPreset.name}</b>
            </span>
            <div className="csv-category-actions">
              <Button
                variant="primary"
                type="button"
                onClick={() => onApplySuggested(suggestedPreset)}
              >
                {" "}
                {uiText("Apply")}{" "}
              </Button>
              <Button variant="secondary" type="button" onClick={onDismissSuggested}>
                {" "}
                {uiText("Dismiss")}{" "}
              </Button>
            </div>
          </div>
        )}
        <div className="csv-preset-row">
          <label>
            {" "}
            {uiText("Mapping preset")}{" "}
            <select
              value={activePreset?.name ?? ""}
              onChange={(e) => onSelectPreset(e.target.value)}
            >
              <option value="">
                {presetsState === "loading"
                  ? uiText("Loading presets…")
                  : uiText("No preset")}
              </option>
              {presets.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {activePreset && !renaming && (
            <>
              <Button variant="secondary" type="button" onClick={onStartRename}>
                {" "}
                {uiText("Rename")}{" "}
              </Button>
              <Button variant="secondary" type="button" onClick={onDeletePreset}>
                {" "}
                {uiText("Delete")}{" "}
              </Button>
            </>
          )}
        </div>
        {activePreset && renaming && (
          <PresetNameRow
            label="New preset name"
            initial={activePreset.name}
            submitLabel={() => "Save name"}
            submitVariant="primary"
            onSubmit={onRenamePreset}
            onEdit={() => {
              if (presetError) onClearPresetError();
            }}
          >
            <Button variant="secondary" type="button" onClick={onCancelRename}>
              {" "}
              {uiText("Cancel")}{" "}
            </Button>
          </PresetNameRow>
        )}
        {canSavePreset && (
          <PresetNameRow
            label="Preset name"
            initial={activePresetName}
            placeholder={uiText("e.g. Emirates NBD")}
            submitLabel={(name) => {
              const match = name.trim()
                ? presets.find((p) => presetKey(p.name) === presetKey(name))
                : undefined;
              return match ? `Replace "${match.name}"` : "Save preset";
            }}
            submitVariant="secondary"
            onSubmit={onSavePreset}
            onEdit={() => {
              if (presetError) onClearPresetError();
            }}
          />
        )}
      </fieldset>
      {presetsReady && (
        <p className="muted small csv-preset-scope">
          {presetScope === "account"
            ? uiText(
                "Presets are saved to your account and available on every device.",
              )
            : uiText("Presets are saved in this browser only.")}
        </p>
      )}
      {presetError && (
        <p role="alert" className="error">
          {presetError}
        </p>
      )}
      {presetsState === "failed" && (
        <Button variant="secondary" type="button" onClick={onRetryLoad}>
          {" "}
          {uiText("Retry loading presets")}{" "}
        </Button>
      )}
      {presetStatus && (
        <p role="status" className="muted small">
          {presetStatus}
        </p>
      )}
      {activeMissing.length > 0 && missingNotice && (
        <p role="alert" className="notice">
          {" "}
          {uiText('Preset "')}
          {missingNotice.presetName}
          {uiText('" could not match')}{" "}
          {activeMissing.map((m) => `"${m.savedName}" (${m.label})`).join(", ")}{" "}
          {uiText(". Choose")}{" "}
          {activeMissing.length === 1 ? "a column" : "columns"}{" "}
          {uiText(
            "below; required columns must be mapped to import, and optional ones stay blank if left unmapped.",
          )}{" "}
        </p>
      )}
    </div>
  );
}
