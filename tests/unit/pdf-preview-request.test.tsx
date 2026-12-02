import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobilePdfViewerPage } from "@/features/mobile/MobilePdfViewerPage";
import { useSupportSessionStore } from "@/features/superadmin/customers/supportSessionStore";

vi.mock("@/features/mobile/MobilePageScaffold", () => ({
  MobilePageScaffold: ({ children, rightSlot }: { children: React.ReactNode; rightSlot?: React.ReactNode }) => (
    <main>{rightSlot}{children}</main>
  ),
}));

const fetchMock = vi.fn();
const createUrl = vi.fn();
const revokeUrl = vi.fn();
const clients: QueryClient[] = [];
const review = {
  project_id: "p",
  revision: "source-1",
  source_hash: "hash-1",
  status: "draft",
  blockers: [],
  requirements: [],
  latest_review: null,
  release: null,
};

function renderViewer({ strict = false, document = false } = {}) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity, structuralSharing: false },
    },
  });
  clients.push(client);
  client.setQueryData(["project", "p", "review"], review);
  client.setQueryData(["document", "d"], {
    id: "d", filename: "stored.png", mime_type: "image/png", version: "1.0",
  });
  client.setQueryData(["document-versions", "d"], { items: [], total: 0 });
  const content = (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[
        document ? "/projecten/p/documenten/d/viewer" : "/projecten/p/pdf-viewer",
      ]}>
        <Routes>
          <Route path="/projecten/:projectId/pdf-viewer" element={<MobilePdfViewerPage />} />
          <Route path="/projecten/:projectId/documenten/:documentId/viewer" element={<MobilePdfViewerPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { client, ...render(strict ? <StrictMode>{content}</StrictMode> : content) };
}

function holdRequest() {
  let resolve!: (value: Response) => void;
  fetchMock.mockImplementation((_input: RequestInfo | URL, init: RequestInit) =>
    new Promise<Response>((complete, reject) => {
      resolve = complete;
      const signal = init.signal!;
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  );
  return (response: Response) => resolve(response);
}

function pdf() {
  return new Response("%PDF-fixture", {
    headers: { "Content-Type": "application/pdf" },
  });
}

async function flush() {
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  createUrl.mockReset().mockReturnValue("blob:pdf-fixture");
  revokeUrl.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  const OriginalURL = URL;
  vi.stubGlobal("URL", class extends OriginalURL {
    static createObjectURL(blob: Blob) { return createUrl(blob); }
    static revokeObjectURL(url: string) { revokeUrl(url); }
  });
  useSupportSessionStore.getState().clear();
});

afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PDF preview request lifecycle", () => {
  it("keeps one report request alive beyond 12 seconds and enables download when it arrives", async () => {
    const complete = holdRequest();
    renderViewer();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/v1/projects/p/exports/compliance/pdf?download=false&force=true");
    expect(init).toMatchObject({ method: "GET", credentials: "include" });
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Opnieuw laden" })).toBeDisabled();

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(init.signal.aborted).toBe(false);
    await act(async () => { complete(pdf()); });

    expect(screen.getByTitle("Voorbeeld Las- en inspectierapport")).toHaveAttribute("src", "blob:pdf-fixture");
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("bounds a slow report at 120 seconds without replay and explains that server work may continue", async () => {
    holdRequest();
    renderViewer();
    await flush();
    const init = fetchMock.mock.calls[0][1];
    await act(async () => { await vi.advanceTimersByTimeAsync(119_999); });
    expect(init.signal.aborted).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });

    expect(init.signal.aborted).toBe(true);
    expect(screen.getByRole("alert")).toHaveTextContent("niet binnen 2 minuten ontvangen");
    expect(screen.getByRole("alert")).toHaveTextContent("De verwerking op de server kan doorgaan");
    expect(screen.getByRole("alert")).toHaveTextContent("Wacht even voordat je opnieuw laadt");
    expect(screen.queryByRole("link", { name: "Opgeslagen rapporten bekijken" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Opnieuw laden" }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
  });

  it("does not run a POST fallback or repeat a force-GET after a server error", async () => {
    fetchMock.mockResolvedValue(new Response("{}", {
      status: 503, headers: { "Content-Type": "application/json" },
    }));
    renderViewer();
    await flush();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });

  it("does not generate twice for StrictMode or a metadata refetch of the same source revision", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const { client } = renderViewer({ strict: true });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      client.setQueryData(["project", "p", "review"], { ...review });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      client.setQueryData(["project", "p", "review"], { ...review, revision: "source-2" });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(revokeUrl).toHaveBeenCalledWith("blob:pdf-fixture");
  });

  it("refreshes the approval evidence for a new review even when revision and status stay the same", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const { client } = renderViewer();
    await flush();
    const approved = {
      ...review,
      status: "approved",
      latest_review: { id: "review-1", actor_name: "First reviewer" },
    };
    await act(async () => {
      client.setQueryData(["project", "p", "review"], approved);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const reviewedAgain = {
      ...approved,
      latest_review: { id: "review-2", actor_name: "Next reviewer" },
    };
    await act(async () => {
      client.setQueryData(["project", "p", "review"], reviewedAgain);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await act(async () => {
      client.setQueryData(["project", "p", "review"], { ...reviewedAgain });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("aborts a report request when the viewer is left", async () => {
    holdRequest();
    const { unmount } = renderViewer();
    await flush();
    const init = fetchMock.mock.calls[0][1];
    unmount();
    await flush();
    expect(init.signal.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createUrl).not.toHaveBeenCalled();
  });

  it("passes cancellation through the stored-document wrapper too", async () => {
    holdRequest();
    const { unmount } = renderViewer({ document: true });
    await flush();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/documents/d/download");
    const init = fetchMock.mock.calls[0][1];
    unmount();
    await flush();
    expect(init.signal.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("revokes the loaded preview URL on leaving and never refetches just to download", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { unmount } = renderViewer();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Downloaden" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    unmount();
    expect(revokeUrl).toHaveBeenCalledWith("blob:pdf-fixture");
  });
});
