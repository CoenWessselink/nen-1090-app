import { t, useLanguage } from '@/i18n';
import { useAccess } from "@/hooks/useAccess";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, downloadUrlAsBlob } from "@/api/client";
import { deleteAttachment } from "@/api/documents";
import { getWeldAttachments } from "@/api/welds";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import {
  Message,
  ResourceState,
  useSupportReadScope,
} from "@/features/mobile/WorkflowUI";
export type WeldAttachment = {
  id: string;
  filename: string;
  mime_type?: string;
  kind?: string;
  size_bytes?: number;
};
export function attachmentRows(payload: unknown): WeldAttachment[] {
  const record =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(record.items)
      ? record.items
      : [];
  return rows
    .map((raw) => {
      const item = raw as Record<string, unknown>;
      return {
        id: String(item.id || item.attachment_id || ""),
        filename: String(
          item.filename ||
            item.file_name ||
            item.title ||
            item.name ||
            t("Bestand"),
        ),
        mime_type: String(item.mime_type || item.content_type || ""),
        kind: String(item.kind || ""),
        size_bytes: Number(item.size_bytes || 0),
      };
    })
    .filter((item) => item.id);
}
export function WeldEvidencePanel({
  projectId,
  weldId,
  selected,
  onSelect,
  allowDelete = false,
  onlySelected = false,
}: {
  projectId: string;
  weldId: string;
  selected?: string[];
  onSelect?: (ids: string[]) => void;
  allowDelete?: boolean;
  onlySelected?: boolean;
}) {
  useLanguage();
  const writable = useAccess("welds.write");
  const support = useSupportReadScope();
  const query = useQuery({
    queryKey: ["weld-attachments", projectId, weldId],
    queryFn: async () =>
      attachmentRows(
        await (support
          ? apiRequest(`/welds/${weldId}/attachments`)
          : getWeldAttachments(projectId, weldId)),
      ),
    enabled: Boolean(weldId),
  });
  const [preview, setPreview] = useState<{
    url: string;
    type: string;
    name: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [remove, setRemove] = useState<WeldAttachment | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  async function open(item: WeldAttachment, download = false) {
    if (support) return;
    setBusy(item.id);
    setError("");
    try {
      const { blob } = await downloadUrlAsBlob(
        `/projects/${projectId}/welds/${weldId}/attachments/${item.id}/download`,
      );
      const url = URL.createObjectURL(blob);
      if (download) {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = item.filename;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else
        setPreview({
          url,
          type: blob.type || item.mime_type || "",
          name: item.filename,
        });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Bestand openen mislukt."));
    } finally {
      setBusy("");
    }
  }
  async function deleteFile() {
    if (!writable || !remove || busy) return;
    setBusy(remove.id);
    try {
      await deleteAttachment(remove.id);
      onSelect?.((selected || []).filter((id) => id !== remove.id));
      setRemove(null);
      await query.refetch();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Verwijderen mislukt."));
    } finally {
      setBusy("");
    }
  }
  const visible = onlySelected ? query.data?.filter(item => selected?.includes(item.id)) : query.data;
  return (
    <div className="wi-stack">
      {error ? <Message tone="error">{error}</Message> : null}
      <ResourceState
        loading={query.isPending}
        error={query.error}
        onRetry={() => query.refetch()}
        empty={
          !visible?.length
            ? onlySelected ? t("Niet vastgelegd") : t("Nog geen bewijsbestanden bij deze las.")
            : undefined
        }
      >
        <div>
          {visible?.map((item) => (
            <div className="wi-file-row" key={item.id}>
              <div>
                {onSelect ? (
                  <label className="wi-checkbox">
                    <input
                      type="checkbox"
                      checked={selected?.includes(item.id) || false}
                      onChange={(e) =>
                        onSelect(
                          e.target.checked
                            ? [...(selected || []), item.id]
                            : (selected || []).filter((id) => id !== item.id),
                        )
                      }
                    />
                    <strong>{item.filename}</strong>
                  </label>
                ) : (
                  <strong>{item.filename}</strong>
                )}
              </div>
              {!support ? (
                <div className="wi-actions">
                  <Button
                    variant="ghost"
                    disabled={Boolean(busy)}
                    onClick={() => open(item)}
                  >{t("Bekijken")}</Button>
                  <Button
                    variant="ghost"
                    disabled={Boolean(busy)}
                    onClick={() => open(item, true)}
                  >{t("Downloaden")}</Button>
                  {allowDelete && writable ? (
                    <Button
                      variant="ghost"
                      disabled={Boolean(busy)}
                      onClick={() => setRemove(item)}
                    >{t("Verwijderen")}</Button>
                  ) : null}
                </div>
              ) : (
                <small>{t("Bestand openen valt buiten de meekijksessie")}</small>
              )}
            </div>
          ))}
        </div>
      </ResourceState>
      {preview ? (
        <div className="wi-stack">
          <div className="wi-actions">
            <strong>{preview.name}</strong>
            <Button variant="secondary" onClick={() => setPreview(null)}>{t("Voorbeeld sluiten")}</Button>
          </div>
          {preview.type.startsWith("image/") ? (
            <img className="wi-photo" src={preview.url} alt={preview.name} />
          ) : preview.type === "application/pdf" ? (
            <iframe
              className="wi-preview"
              src={preview.url}
              title={preview.name}
            />
          ) : (
            <Message>{t("Dit bestand heeft geen ingebouwd voorbeeld. Gebruik Downloaden om het te openen.")}</Message>
          )}
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(remove)}
        title={t("Bewijsbestand verwijderen")}
        description={t("Wil je {value0} verwijderen? Gekoppelde inspecties kunnen hierdoor bewijs missen.", { value0: remove?.filename || t("dit bestand") })}
        confirmLabel={t("Verwijderen")}
        danger
        onConfirm={deleteFile}
        onClose={() => !busy && setRemove(null)}
      />
    </div>
  );
}
