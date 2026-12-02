import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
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
const reviewFetchMock = vi.fn();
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

function renderViewer({ strict = false, document = false, staleReview = false, projectLink = false } = {}) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: staleReview ? 0 : Infinity, gcTime: Infinity, structuralSharing: false },
    },
  });
  clients.push(client);
  client.setQueryData(["project", "p", "review"], review, { updatedAt: Date.now() - 120_000 });
  if (projectLink) {
    client.setQueryData(["project", "q", "review"], {
      ...review, project_id: "q", revision: "cached-q", source_hash: "hash-cached-q",
    });
  }
  client.setQueryData(["document", "d"], {
    id: "d", filename: "stored.png", mime_type: "image/png", version: "1.0",
  });
  client.setQueryData(["document-versions", "d"], { items: [], total: 0 });
  const content = (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[
        document ? "/projecten/p/documenten/d/viewer" : "/projecten/p/pdf-viewer",
      ]}>
        {projectLink ? <Link to="/projecten/q/pdf-viewer">Andere projectviewer</Link> : null}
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

function pdf(filename = "Test final-Tasche-02-12-2026.pdf") {
  return new Response("%PDF-fixture", {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
    },
  });
}

function reviewResponse(value = review) {
  return new Response(JSON.stringify(value), {
    headers: { "Content-Type": "application/json" },
  });
}

async function flush() {
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  reviewFetchMock.mockReset().mockImplementation(async () => reviewResponse());
  createUrl.mockReset().mockReturnValue("blob:pdf-fixture");
  revokeUrl.mockReset();
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init: RequestInit) =>
    String(input).endsWith("/ce/review")
      ? reviewFetchMock(input, init)
      : fetchMock(input, init),
  );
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
  it.each([
    { cache: "stale", staleReview: true },
    { cache: "fresh", staleReview: false },
  ])("validates $cache cached review on mount before starting one current-source PDF", async ({ staleReview }) => {
    let finishReview!: (value: Response) => void;
    reviewFetchMock.mockImplementation(() => new Promise<Response>((resolve) => { finishReview = resolve; }));
    fetchMock.mockImplementation(async () => pdf());
    renderViewer({ staleReview });
    await flush();
    expect(reviewFetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeDisabled();
    expect(screen.queryByText("source-1")).not.toBeInTheDocument();
    expect(screen.getByText("De actuele rapportbron wordt gecontroleerd.")).toBeVisible();

    await act(async () => {
      finishReview(reviewResponse({ ...review, revision: "source-2", source_hash: "hash-2" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("force=true");
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeEnabled();
    expect(screen.getByText("source-2")).toBeVisible();
  });

  it("does not generate from cached review data if initial revalidation fails", async () => {
    reviewFetchMock.mockResolvedValue(new Response("{}", { status: 503 }));
    fetchMock.mockImplementation(async () => pdf());
    renderViewer({ staleReview: true });
    await flush();
    expect(reviewFetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeDisabled();
    expect(screen.queryByText("source-1")).not.toBeInTheDocument();

    reviewFetchMock.mockImplementation(async () => reviewResponse());
    fireEvent.click(screen.getByRole("button", { name: "Opnieuw laden" }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeEnabled();
  });

  it("keeps an in-flight PDF during same-source background validation and replaces it only for a newer source", async () => {
    const completePdf = holdRequest();
    const { client } = renderViewer();
    await flush();
    const originalSignal = fetchMock.mock.calls[0][1].signal;
    let finishReview!: (value: Response) => void;
    reviewFetchMock.mockImplementation(() => new Promise<Response>((resolve) => { finishReview = resolve; }));

    await act(async () => {
      void client.refetchQueries({ queryKey: ["project", "p", "review"] });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(reviewFetchMock).toHaveBeenCalledTimes(2);
    expect(originalSignal.aborted).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => { finishReview(reviewResponse()); });
    await flush();
    expect(originalSignal.aborted).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      void client.refetchQueries({ queryKey: ["project", "p", "review"] });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(originalSignal.aborted).toBe(false);
    await act(async () => {
      finishReview(reviewResponse({ ...review, revision: "source-2", source_hash: "hash-2" }));
    });
    await flush();
    expect(originalSignal.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => { completePdf(pdf()); });
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeEnabled();
    expect(createUrl).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("revalidates explicit reload and starts exactly one PDF when source changes: %s", async (changed) => {
    fetchMock.mockImplementation(async () => pdf());
    renderViewer();
    await flush();
    let finishReview!: (value: Response) => void;
    reviewFetchMock.mockImplementation(() => new Promise<Response>((resolve) => { finishReview = resolve; }));

    fireEvent.click(screen.getByRole("button", { name: "Opnieuw laden" }));
    await flush();
    expect(reviewFetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Opnieuw laden" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeDisabled();
    expect(screen.queryByText("source-1")).not.toBeInTheDocument();

    await act(async () => {
      finishReview(reviewResponse(changed
        ? { ...review, revision: "source-2", source_hash: "hash-2", status: "approved" }
        : review));
    });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText(changed ? "source-2" : "source-1")).toBeVisible();
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeEnabled();
    if (changed) expect(screen.getAllByText("Beoordeeld")).toHaveLength(2);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("blocks reload generation and clears old source evidence when explicit validation fails", async () => {
    fetchMock.mockImplementation(async () => pdf());
    renderViewer();
    await flush();
    reviewFetchMock.mockResolvedValue(new Response("{}", { status: 503 }));

    fireEvent.click(screen.getByRole("button", { name: "Opnieuw laden" }));
    await flush();
    expect(reviewFetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.queryByText("source-1")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Voorbeeld Las- en inspectierapport")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Downloaden" })).toBeDisabled();
    expect(revokeUrl).toHaveBeenCalledTimes(1);
  });

  it("commits an immediate new-source validation and manual reload as one PDF request", async () => {
    fetchMock.mockImplementation(async () => pdf());
    renderViewer();
    await flush();
    reviewFetchMock.mockImplementation(async () => reviewResponse({
      ...review, revision: "source-2", source_hash: "hash-2",
    }));

    fireEvent.click(screen.getByRole("button", { name: "Opnieuw laden" }));
    await flush();
    await flush();
    expect(reviewFetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("source-2")).toBeVisible();
  });

  it("validates a freshly cached next project and ignores the old viewer's late reload response", async () => {
    fetchMock.mockImplementation(async () => pdf());
    renderViewer({ projectLink: true });
    await flush();
    let finishOldReview!: (value: Response) => void;
    reviewFetchMock.mockImplementation((input: RequestInfo | URL) =>
      String(input).includes("/projects/q/")
        ? Promise.resolve(reviewResponse({
            ...review, project_id: "q", revision: "current-q", source_hash: "hash-current-q",
          }))
        : new Promise<Response>((resolve) => { finishOldReview = resolve; }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Opnieuw laden" }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("link", { name: "Andere projectviewer" }));
    await flush();
    expect(reviewFetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("/projects/q/");
    expect(screen.getByText("current-q")).toBeVisible();
    expect(screen.queryByText("cached-q")).not.toBeInTheDocument();

    await act(async () => {
      finishOldReview(reviewResponse({ ...review, revision: "late-p", source_hash: "hash-late-p" }));
    });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("current-q")).toBeVisible();
    expect(screen.queryByText("late-p")).not.toBeInTheDocument();
  });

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

    expect(screen.getByTitle("Voorbeeld Las- en inspectierapport")).toHaveAttribute("src", "blob:pdf-fixture#toolbar=0&navpanes=0&view=FitH");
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

  it("downloads the loaded artifact with its server filename and generation date without another fetch", async () => {
    const filename = "Test final-Tasche-01-12-2026.pdf";
    fetchMock.mockImplementation(async () => pdf(filename));
    const downloads: string[] = [];
    const urls: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
      urls.push(this.href);
    });
    const { unmount } = renderViewer();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Downloaden" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(downloads).toEqual([filename]);
    expect(urls).toEqual(["blob:pdf-fixture"]);
    expect(screen.getByRole("link", { name: "Afdrukweergave", exact: true })).toHaveAttribute("href", "/projecten/p/ce-report");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    unmount();
    expect(revokeUrl).toHaveBeenCalledWith("blob:pdf-fixture");
  });

  it("keeps the canonical Unicode filename from the server through the PDF viewer download", async () => {
    fetchMock.mockResolvedValue(new Response("%PDF-fixture", {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Cafe-Zurich-02-12-2026.pdf"; filename*=UTF-8''Caf%C3%A9-Z%C3%BCrich-02-12-2026.pdf`,
      },
    }));
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    renderViewer();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Downloaden" }));
    expect(downloads).toEqual(["Café-Zürich-02-12-2026.pdf"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the original filename for a stored document download", async () => {
    fetchMock.mockResolvedValue(new Response("image-fixture", {
      headers: { "Content-Type": "image/png", "Content-Disposition": 'attachment; filename="server-copy.png"' },
    }));
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    renderViewer({ document: true });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Downloaden" }));
    expect(downloads).toEqual(["stored.png"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reviewFetchMock).not.toHaveBeenCalled();
  });
});
