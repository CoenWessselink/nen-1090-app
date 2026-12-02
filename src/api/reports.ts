import { apiRequest } from "@/api/client";
import type { ReportItem } from "@/types/domain";
import type { ListParams } from "@/types/api";
import { withQuery } from "@/utils/api";

type ReportResponse =
  | ReportItem[]
  | {
      items?: ReportItem[];
      data?: ReportItem[];
      results?: ReportItem[];
      total?: number;
      page?: number;
      limit?: number;
    };

function normalizeReportUrls(items: ReportItem[]) {
  return items.map((item) => ({
    ...item,
    pdf_url:
      String(
        (item as ReportItem & { pdf_url?: string; download_url?: string })
          .pdf_url ||
          (item as ReportItem & { download_url?: string }).download_url ||
          "" ||
          "",
      ).trim() || undefined,
  }));
}

function normalizeItems(payload: ReportResponse | null | undefined) {
  if (Array.isArray(payload)) {
    return {
      items: normalizeReportUrls(payload),
      total: payload.length,
      page: 1,
      limit: payload.length || 25,
    };
  }

  const items = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.results)
        ? payload.results
        : [];

  return {
    items: normalizeReportUrls(items),
    total: Number(payload?.total || items.length || 0),
    page: Number(payload?.page || 1),
    limit: Number(payload?.limit || 25),
  };
}

export async function getReports(params?: ListParams) {
  return normalizeItems(
    await apiRequest<ReportResponse>(withQuery("/reports", params)),
  );
}
