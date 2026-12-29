import { isAppPreview } from '@/lib/publicSite';
import { t } from '@/i18n';
import { ApiError, apiRequest } from "./client";
import { useSupportSessionStore } from "@/features/superadmin/customers/supportSessionStore";

const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024;

const BLOCKED_EXTENSIONS = [
  ".exe",
  ".bat",
  ".cmd",
  ".scr",
  ".com",
  ".js",
  ".msi",
  ".vbs",
  ".ps1",
  ".sh",
];
const ALLOWED_MIME_PREFIXES = ["image/", "application/pdf", "text/"];

function trimTrailingSlash(value: string): string {
  return String(value || "").replace(/\/+$/, "");
}

function resolveDirectUploadOrigin(): string {
  if (isAppPreview()) return '';
  return trimTrailingSlash(
    import.meta.env.VITE_DIRECT_UPLOAD_API_ORIGIN ||
      import.meta.env.VITE_AZURE_API_ORIGIN ||
      "",
  );
}

function toApiPath(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith("/api/")) return path;
  if (path.startsWith("/")) return `/api/v1${path}`;
  return `/api/v1/${path}`;
}

function uploadUrl(path: string): string {
  const apiPath = toApiPath(path);
  if (/^https?:\/\//i.test(apiPath)) return apiPath;

  const directOrigin = resolveDirectUploadOrigin();
  if (directOrigin) return `${directOrigin}${apiPath}`;

  return path;
}

export function validateFile(file: File): void {
  if (!(file instanceof File) || file.size <= 0) {
    throw new ApiError(t("Geen bestand geselecteerd voor upload."), 400);
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new ApiError(t("Bestand is groter dan 25MB."), 413);
  }

  const lowerName = file.name.toLowerCase();

  if (BLOCKED_EXTENSIONS.some((extension) => lowerName.endsWith(extension))) {
    console.error("[upload] blocked dangerous extension", lowerName);
    throw new ApiError(t("Bestandstype niet toegestaan."), 415);
  }

  const mimeAllowed = ALLOWED_MIME_PREFIXES.some((prefix) =>
    file.type.startsWith(prefix),
  );

  if (!mimeAllowed) {
    console.error("[upload] blocked mime type", file.type);
    throw new ApiError(t("Ongeldig bestandstype."), 415);
  }
}

function dedupeFiles(files: File[]): File[] {
  const out: File[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    const marker = `${file.name}|${file.size}|${file.lastModified}|${file.type}`;
    if (seen.has(marker)) {
      console.warn("[upload] duplicate file skipped", marker);
      continue;
    }

    seen.add(marker);
    out.push(file);
  }

  return out;
}

export function filesFromInput(input: FormData | File | File[]): File[] {
  if (input instanceof File) {
    validateFile(input);
    return [input];
  }

  if (Array.isArray(input)) {
    return dedupeFiles(
      input.filter(
        (item): item is File => item instanceof File && item.size > 0,
      ),
    );
  }

  const files: File[] = [];

  for (const value of input.values()) {
    if (value instanceof File && value.size > 0) {
      validateFile(value);
      files.push(value);
    }
  }

  return dedupeFiles(files);
}

export async function uploadOne<T = unknown>(
  path: string,
  file: File,
  extra?: Record<string, string | number | boolean | null | undefined>,
): Promise<T> {
  if (useSupportSessionStore.getState().session) {
    throw new ApiError(
      t("Deze meekijksessie is alleen-lezen. Beëindig de sessie voordat je bestanden uploadt."),
      403,
    );
  }
  validateFile(file);

  const formData = new FormData();
  formData.append("file", file, file.name);

  if (extra) {
    Object.entries(extra).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") return;
      formData.append(key, String(value));
    });
  }

  return apiRequest<T>(uploadUrl(path), {
    method: "POST",
    body: formData,
    timeoutMs: 120_000,
  });
}

export async function uploadMany<T = unknown>(
  path: string,
  input: FormData | File | File[],
  extra?: Record<string, string | number | boolean | null | undefined>,
): Promise<T[]> {
  const files = filesFromInput(input);

  if (!files.length) {
    throw new ApiError(t("Geen bestand geselecteerd voor upload."), 400);
  }

  const uploaded: T[] = [];

  for (const file of files) {
    uploaded.push(await uploadOne<T>(path, file, extra));
  }

  return uploaded;
}
