import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  downloadDocument,
  getDocument,
  getDocumentVersions,
} from "@/api/documents";
import { ApiError, downloadUrlAsBlob } from "@/api/client";
import { getDossierReview } from "@/api/workflow";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  DetailList,
  Message,
  ResourceState,
  dateTime,
  fileLabel,
  useSupportReadScope,
} from "./WorkflowUI";
import { reviewStatusLabel } from "./workflowModel";

const PDF_PREVIEW_TIMEOUT_MS = 120_000;

export function MobilePdfViewerPage() {
  const { projectId = "", documentId = "" } = useParams();
  const support = useSupportReadScope();
  if (support)
    return (
      <MobilePageScaffold
        title="Bestandsvoorbeeld"
        backTo={`/projecten/${projectId}/overzicht`}
      >
        <Message>
          Bestanden openen valt buiten deze meekijksessie. De projectgegevens en
          dossierbeoordeling blijven beschikbaar.
        </Message>
      </MobilePageScaffold>
    );
  return <PdfViewer key={JSON.stringify([projectId, documentId])} />;
}
function PdfViewer() {
  const { projectId = "", documentId = "" } = useParams();
  const [reload, setReload] = useState(0);
  const [refreshingReview, setRefreshingReview] = useState(false);
  const reloadRequest = useRef(0);
  const [preview, setPreview] = useState<{
    url: string;
    type: string;
    blob: Blob;
    filename: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const document = useQuery({
    queryKey: ["document", documentId],
    queryFn: () => getDocument(documentId),
    enabled: Boolean(documentId),
  });
  const versions = useQuery({
    queryKey: ["document-versions", documentId],
    queryFn: () => getDocumentVersions(documentId),
    enabled: Boolean(documentId),
  });
  const review = useQuery({
    queryKey: ["project", projectId, "review"],
    queryFn: () => getDossierReview(projectId),
    enabled: !documentId,
    refetchOnMount: "always",
  });
  // Cached review data may describe an older source. Validate it once per
  // viewer mount before starting the expensive force-GET. Later same-source
  // background refetches must not interrupt an export already in progress.
  const currentReview =
    !refreshingReview && review.isFetchedAfterMount && review.isSuccess
      ? review.data
      : undefined;
  const validatingReview =
    !documentId && (refreshingReview || (!currentReview && review.isFetching));
  const busy = loading || validatingReview;
  const title = documentId
    ? document.data
      ? fileLabel(document.data)
      : "Document"
    : "Las- en inspectierapport";
  const sourceKey = documentId
    ? document.data
      ? JSON.stringify([
          documentId,
          document.data.version,
          document.data.revision,
          document.data.updated_at,
          document.data.uploaded_at,
        ])
      : ""
    : currentReview
      ? JSON.stringify([
          projectId,
          currentReview.revision,
          currentReview.source_hash,
          currentReview.status,
          currentReview.latest_review?.id,
          currentReview.release?.id,
        ])
      : "";
  const mimeType = documentId
    ? String(document.data?.mime_type || "")
    : "application/pdf";
  useEffect(
    () => () => {
      // Ignore a reload's metadata response after navigating to another viewer.
      reloadRequest.current += 1;
    },
    [],
  );
  useEffect(() => {
    let active = true;
    let url = "";
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setPreview(null);
    if (!sourceKey) {
      setLoading(false);
      return undefined;
    }
    // Let an immediate effect cleanup cancel before a force-GET is dispatched.
    // In particular, StrictMode's setup probe must not create another export.
    Promise.resolve()
      .then(() => {
        if (!active) return undefined;
        return documentId
          ? downloadDocument(documentId, { signal: controller.signal }).then(
              (blob) => ({ blob, filename: "" }),
            )
          : downloadUrlAsBlob(
              `/projects/${projectId}/exports/compliance/pdf?download=false&force=true`,
              {
                method: "GET",
                timeoutMs: PDF_PREVIEW_TIMEOUT_MS,
                signal: controller.signal,
              },
            );
      })
      .then((result) => {
        if (!active || !result) return;
        const { blob, filename } = result;
        url = URL.createObjectURL(blob);
        setPreview({
          url,
          type: blob.type || mimeType,
          blob,
          filename,
        });
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        const reportTimedOut =
          !documentId &&
          e instanceof ApiError &&
          (e.details as { code?: string } | undefined)?.code === "REQUEST_TIMEOUT";
        setError(
          reportTimedOut
            ? "Het rapport is niet binnen 2 minuten ontvangen. De verwerking op de server kan doorgaan. Wacht even voordat je opnieuw laadt."
            : e instanceof Error
              ? e.message
              : "Voorbeeld laden mislukt.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [documentId, projectId, sourceKey, mimeType, reload]);
  async function reloadPreview() {
    if (documentId) {
      setReload((value) => value + 1);
      return;
    }
    const request = ++reloadRequest.current;
    setRefreshingReview(true);
    const result = await review.refetch({ cancelRefetch: false });
    if (request !== reloadRequest.current) return;
    // Keep source changes gated until metadata and the reload nonce can be
    // committed together, otherwise one click can start two force-GETs.
    if (result.isSuccess) setReload((value) => value + 1);
    setRefreshingReview(false);
  }
  function download() {
    if (!preview || !sourceKey) return;
    const anchor = window.document.createElement("a");
    anchor.href = preview.url;
    anchor.download = documentId
      ? title
      : preview.filename;
    anchor.click();
  }
  return (
    <MobilePageScaffold
      title={title}
      subtitle={
        documentId
          ? "Bestand, versie en herkomst"
          : "Rapport op basis van de actuele projectgegevens"
      }
      backTo={
        documentId
          ? `/projecten/${projectId}/documenten`
          : `/projecten/${projectId}/ce-v2`
      }
      rightSlot={
        <>
          {!documentId ? (
            <Link
              className="btn btn-secondary"
              to={`/projecten/${projectId}/ce-report`}
            >
              Afdrukweergave
            </Link>
          ) : null}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={reloadPreview}
          >
            Opnieuw laden
          </Button>
          <Button disabled={!preview || busy || !sourceKey} onClick={download}>
            Downloaden
          </Button>
        </>
      }
    >
      <ResourceState
        loading={documentId ? document.isPending : review.isPending || validatingReview}
        error={documentId ? document.error : review.error}
        onRetry={() => (documentId ? document.refetch() : review.refetch())}
      />
      {!documentId && currentReview ? (
        <Message
          tone={currentReview.status === "released" ? "success" : "warning"}
        >
          <strong>{reviewStatusLabel(currentReview.status)}</strong> ·{" "}
          {currentReview.status === "released"
            ? "Er is een formele vrijgave bij de actuele bron."
            : "Dit rapport is een concept. Open de beoordeling om het dossier te controleren en vrij te geven."}{" "}
          <Link to={`/projecten/${projectId}/ce-v2?tab=review`}>
            Beoordeling openen
          </Link>
        </Message>
      ) : null}
      {error ? <Message tone="error">{error}</Message> : null}
      <div className="wi-split">
        <Card>
          {validatingReview ? (
            <Message>De actuele rapportbron wordt gecontroleerd.</Message>
          ) : loading ? (
            documentId ? (
              <ResourceState loading />
            ) : (
              <Message>
                Het rapport wordt opgebouwd. Dit kan bij grote projecten even duren.
              </Message>
            )
          ) : preview ? (
            preview.type.includes("pdf") ||
            (!preview.type && title.toLowerCase().endsWith(".pdf")) ? (
              <>
                {!documentId ? (
                  <p className="wi-muted">
                    Scroll door het rapport. Gebruik Downloaden om de PDF op te
                    slaan of Afdrukweergave om het rapport af te drukken.
                  </p>
                ) : null}
                <iframe
                  className="wi-preview"
                  // A blob has no response filename for Chromium's native save
                  // action. Reports use the named app download and print route.
                  src={
                    documentId
                      ? preview.url
                      : `${preview.url}#toolbar=0&navpanes=0&view=FitH`
                  }
                  title={`Voorbeeld ${title}`}
                />
              </>
            ) : preview.type.startsWith("image/") ? (
              <img className="wi-photo" src={preview.url} alt={title} />
            ) : (
              <Message>
                Dit bestand kan niet in de browser worden weergegeven. Download
                het om het in de juiste toepassing te openen.
              </Message>
            )
          ) : (
            <p className="wi-muted">Er is geen geladen voorbeeld.</p>
          )}
        </Card>
        <Card>
          <h2>{documentId ? "Documentgegevens" : "Rapportgegevens"}</h2>
          <DetailList
            items={
              documentId
                ? [
                    ["Bestandsnaam", title],
                    [
                      "Type",
                      String(
                        document.data?.document_type ||
                          document.data?.mime_type ||
                          "Onbekend",
                      ),
                    ],
                    [
                      "Versie",
                      String(
                        document.data?.version ||
                          document.data?.revision ||
                          "Niet vastgelegd",
                      ),
                    ],
                    [
                      "Gewijzigd",
                      dateTime(
                        document.data?.updated_at ||
                          document.data?.created_at ||
                          document.data?.uploaded_at,
                      ),
                    ],
                  ]
                : [
                    ["Status", reviewStatusLabel(currentReview?.status)],
                    [
                      "Bronversie",
                      currentReview?.revision?.slice(0, 16) || "Onbekend",
                    ],
                    [
                      "Vrijgegeven door",
                      currentReview?.release?.actor_name || "Niet vrijgegeven",
                    ],
                  ]
            }
          />
          {documentId ? (
            <>
              <h3>Versiehistorie</h3>
              <ResourceState
                loading={versions.isPending}
                error={versions.error}
                onRetry={() => versions.refetch()}
                empty={
                  !versions.data?.items?.length
                    ? "Geen versiehistorie beschikbaar."
                    : undefined
                }
              >
                {versions.data?.items?.map((row, index) => (
                  <div className="wi-file-row" key={String(row.id || index)}>
                    <span>
                      {String(
                        row.version ||
                          row.revision ||
                          "Versienummer niet vastgelegd",
                      )}
                    </span>
                    <Badge>{dateTime(row.created_at || row.uploaded_at)}</Badge>
                  </div>
                ))}
              </ResourceState>
            </>
          ) : (
            <Link to={`/projecten/${projectId}/ce-report`}>
              Volledig CE-rapport openen
            </Link>
          )}
        </Card>
      </div>
    </MobilePageScaffold>
  );
}
