import { Alert } from "@silsilalabs/ui";
import { translateText as uiText } from "./i18n";
import type { BackendKind } from "./backendTypes";
import { formatMissingCollections, type SchemaStatus } from "./schemaStatus";

export function SchemaBanner({
  status,
  dismissed,
  onDismiss,
  backendKind = "pocketbase",
}: {
  status: SchemaStatus | null;
  dismissed: boolean;
  onDismiss: () => void;
  backendKind?: BackendKind;
}) {
  if (!status || !status.checked || status.ok || dismissed) return null;
  const isSupabase = backendKind === "supabase";
  const noun = isSupabase
    ? status.missing.length === 1
      ? "table"
      : "tables"
    : status.missing.length === 1
      ? "collection"
      : "collections";
  return (
    <Alert tone="danger" onDismiss={onDismiss}>
      <strong>{uiText("Server migration needed:")}</strong>{" "}
      {isSupabase ? uiText("missing Supabase") : uiText("missing PocketBase")}{" "}
      {noun} ({formatMissingCollections(status.missing)}
      {uiText("). Apply the latest migrations in")}{" "}
      <code>
        {isSupabase ? "supabase/migrations" : "pocketbase/pb_migrations"}
      </code>
      .
    </Alert>
  );
}
