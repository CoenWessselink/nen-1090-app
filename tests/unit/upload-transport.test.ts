import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  support: null as { id: string; expires_at: string } | null,
}));
vi.mock("@/lib/env", () => ({
  env: { apiBaseUrl: "https://api.example.test/api/v1" },
}));
vi.mock("@/utils/runtimeTracing", () => ({ runtimeTrace: vi.fn() }));
vi.mock("@/features/superadmin/customers/supportSessionStore", () => ({
  useSupportSessionStore: { getState: () => ({ session: state.support }) },
}));
import { uploadOne } from "@/api/upload";
const request = vi.fn();
const file = () =>
  new File(["%PDF-1.4 test"], "drawing.pdf", { type: "application/pdf" });
beforeEach(() => {
  state.support = null;
  request
    .mockReset()
    .mockResolvedValue(
      new Response(JSON.stringify({ id: "document" }), {
        headers: { "content-type": "application/json" },
      }),
    );
  vi.stubGlobal("fetch", request);
  vi.stubEnv("VITE_DIRECT_UPLOAD_API_ORIGIN", "");
  vi.stubEnv("VITE_AZURE_API_ORIGIN", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("sends multipart uploads to the same configured API as project reads, with cookies and native multipart boundaries", async () => {
  expect(
    await uploadOne("/projects/p/documents", file(), {
      title: "Drawing",
      document_type: "drawing",
    }),
  ).toEqual({ id: "document" });
  expect(request).toHaveBeenCalledOnce();
  const [url, init] = request.mock.calls[0];
  expect(url).toBe("https://api.example.test/api/v1/projects/p/documents");
  expect(init.credentials).toBe("include");
  expect(init.body).toBeInstanceOf(FormData);
  expect(init.body.get("file").name).toBe("drawing.pdf");
  expect(init.body.get("document_type")).toBe("drawing");
  expect(init.headers.has("Content-Type")).toBe(false);
});

it("preserves an explicitly configured direct upload endpoint", async () => {
  vi.stubEnv("VITE_DIRECT_UPLOAD_API_ORIGIN", "https://uploads.example.test/");
  await uploadOne("/projects/p/documents", file());
  expect(request.mock.calls[0][0]).toBe(
    "https://uploads.example.test/api/v1/projects/p/documents",
  );
});

it("blocks uploads in a support workspace even when a direct upload origin is configured", async () => {
  state.support = {
    id: "read-only-session",
    expires_at: "2099-01-01T00:00:00Z",
  };
  vi.stubEnv("VITE_DIRECT_UPLOAD_API_ORIGIN", "https://uploads.example.test");
  await expect(
    uploadOne("/projects/p/documents", file()),
  ).rejects.toMatchObject({ status: 403 });
  expect(request).not.toHaveBeenCalled();
});

it("retains an upload conflict and does not silently send a duplicate request", async () => {
  request.mockResolvedValue(
    new Response(
      JSON.stringify({
        detail: { message: "Deze aanvraag hoort bij een ander bestand." },
      }),
      { status: 409, headers: { "content-type": "application/json" } },
    ),
  );
  await expect(
    uploadOne("/projects/p/documents", file()),
  ).rejects.toMatchObject({ status: 409 });
  expect(request).toHaveBeenCalledOnce();
});
