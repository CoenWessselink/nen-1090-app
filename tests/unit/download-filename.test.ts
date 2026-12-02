import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadUrlAsBlob } from "@/api/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("download filename headers", () => {
  it.each([
    [
      'inline; filename="Test final-Tasche-02-12-2026.pdf"',
      "Test final-Tasche-02-12-2026.pdf",
    ],
    [
      `attachment; filename="Cafe-Zurich-02-12-2026.pdf"; filename*=UTF-8''Caf%C3%A9-Z%C3%BCrich-02-12-2026.pdf`,
      "Café-Zürich-02-12-2026.pdf",
    ],
    [
      `inline; filename*=UTF-8'nl'Test%20final-Tasche-01-12-2026.pdf`,
      "Test final-Tasche-01-12-2026.pdf",
    ],
    ['attachment; filename="Plan; fase 1.pdf"', "Plan; fase 1.pdf"],
    [
      `attachment; filename="fallback.pdf"; filename*=UTF-8''broken%ZZ.pdf`,
      "fallback.pdf",
    ],
    [
      `attachment; filename="fallback.pdf"; filename*=ISO-8859-1''Caf%E9.pdf`,
      "fallback.pdf",
    ],
    ["", "download"],
  ])("retains the response filename for %s", async (disposition, expected) => {
    const fetch = vi.fn().mockResolvedValue(new Response("%PDF-fixture", {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": disposition },
    }));
    vi.stubGlobal("fetch", fetch);

    const result = await downloadUrlAsBlob("/projects/p/exports/compliance/pdf");
    expect(result.filename).toBe(expected);
    expect(await result.blob.text()).toBe("%PDF-fixture");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
