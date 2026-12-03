import { t, useLanguage } from '@/i18n';
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import type { UploadEntry } from "./uploadQueue";
export function UploadQueuePanel({
  entries,
  onAdd,
  onRemove,
  busy,
  accept,
  camera = false,
}: {
  entries: UploadEntry[];
  onAdd: (files: File[]) => void;
  onRemove: (key: string) => void;
  busy: boolean;
  accept?: string;
  camera?: boolean;
}) {
  useLanguage();
  return (
    <div className="wi-stack">
      <label className="wi-field">
        <span>
          <Upload size={15} />{" "}
          {camera ? t("Foto’s toevoegen") : t("Bestanden toevoegen")}
        </span>
        <span className="wi-file-picker">
          <span aria-hidden="true">
            {camera ? t("Foto’s kiezen") : t("Bestanden kiezen")}
          </span>
          <input
            type="file"
            accept={accept}
            capture={camera ? "environment" : undefined}
            multiple
            aria-label={camera ? t("Foto’s toevoegen") : t("Bestanden toevoegen")}
            disabled={busy}
            onChange={(event) => {
              onAdd(Array.from(event.target.files || []));
              event.target.value = "";
            }}
          />
        </span>
        <small>{t("Per bestand zie je of de upload is gelukt. Alleen mislukte of nieuwe bestanden worden opnieuw verstuurd.")}</small>
      </label>
      <div aria-live="polite">
        {entries.map((entry) => (
          <div className="wi-file-row" key={entry.key}>
            <div>
              <strong>{entry.file.name}</strong>
              <small className="wi-muted">
                {" "}
                · {Math.ceil(entry.file.size / 1024)}{t(" kB")}</small>
              {entry.error ? <p role="alert">{entry.error}</p> : null}
            </div>
            <Badge
              tone={
                entry.state === "done"
                  ? "success"
                  : entry.state === "failed"
                    ? "danger"
                    : "neutral"
              }
            >
              {
                {
                  pending: t("Klaar voor upload"),
                  uploading: t("Uploaden…"),
                  done: t("Opgeslagen"),
                  failed: t("Opnieuw proberen"),
                }[entry.state]
              }
            </Badge>
            {entry.state !== "done" ? (
              <Button
                variant="ghost"
                disabled={busy}
                aria-label={t("{value0} uit uploadlijst verwijderen", { value0: entry.file.name })}
                onClick={() => onRemove(entry.key)}
              >
                <X size={15} />
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
