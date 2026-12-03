import { t } from '@/i18n';
import { useRef, useState } from "react";

export type UploadEntry = {
  key: string;
  file: File;
  state: "pending" | "uploading" | "done" | "failed";
  error?: string;
  result?: unknown;
};
export const fileKey = (file: File) =>
  `${file.name}:${file.size}:${file.lastModified}`;
/** Successful files remain completed; retry runs only pending or failed entries. */
export async function uploadPending(
  entries: UploadEntry[],
  upload: (file: File) => Promise<unknown>,
  changed?: (entry: UploadEntry) => void,
): Promise<UploadEntry[]> {
  const results: UploadEntry[] = [];
  for (const entry of entries) {
    if (entry.state === "done") {
      results.push(entry);
      continue;
    }
    changed?.({ ...entry, state: "uploading", error: undefined });
    let next: UploadEntry;
    try {
      next = {
        ...entry,
        state: "done",
        error: undefined,
        result: await upload(entry.file),
      };
    } catch (error) {
      next = {
        ...entry,
        state: "failed",
        error:
          error instanceof Error
            ? error.message
            : t("Upload mislukt. Probeer opnieuw."),
      };
    }
    results.push(next);
    changed?.(next);
  }
  return results;
}
export function useUploadQueue() {
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  function add(files: File[]) {
    setEntries((current) => {
      const known = new Set(current.map((item) => item.key));
      return [
        ...current,
        ...files
          .filter((file) => !known.has(fileKey(file)))
          .map((file): UploadEntry => ({
            key: fileKey(file),
            file,
            state: "pending",
          })),
      ];
    });
  }
  function remove(key: string) {
    if (!lock.current)
      setEntries((current) => current.filter((entry) => entry.key !== key));
  }
  async function run(upload: (file: File) => Promise<unknown>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const results = await uploadPending(entries, upload, (next) =>
        setEntries((current) =>
          current.map((entry) => (entry.key === next.key ? next : entry)),
        ),
      );
      return results.every((entry) => entry.state === "done");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {
    entries,
    add,
    remove,
    run,
    busy,
    pending: entries.filter((entry) => entry.state !== "done").length,
  };
}
