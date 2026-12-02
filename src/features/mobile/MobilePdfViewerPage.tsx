import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  downloadDocument,
  getDocument,
  getDocumentVersions,
} from "@/api/documents";
import { downloadUrlAsBlob } from "@/api/client";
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

export function MobilePdfViewerPage() {
  const { projectId = "" } = useParams();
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
  return <PdfViewer />;
}
function PdfViewer() {
  const { projectId = "", documentId = "" } = useParams();
  const [reload, setReload] = useState(0);
  const [preview, setPreview] = useState<{
    url: string;
    type: string;
    blob: Blob;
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
  });
  const title = documentId
    ? document.data
      ? fileLabel(document.data)
      : "Document"
    : "Las- en inspectierapport";
  useEffect(() => {
    let active = true;
    let url = "";
    setLoading(true);
    setError("");
    setPreview(null);
    if (documentId && !document.data) {
      setLoading(false);
      return undefined;
    }
    if (!documentId && !review.data) {
      setLoading(false);
      return undefined;
    }
    const request = documentId
      ? downloadDocument(documentId)
      : downloadUrlAsBlob(
          `/projects/${projectId}/exports/compliance/pdf?download=false&force=true`,
        ).then((result) => result.blob);
    request
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPreview({
          url,
          type:
            blob.type ||
            (documentId
              ? String(document.data?.mime_type || "")
              : "application/pdf"),
          blob,
        });
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Voorbeeld laden mislukt.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [documentId, projectId, document.data, review.data, reload]);
  function download() {
    if (!preview) return;
    const anchor = window.document.createElement("a");
    anchor.href = preview.url;
    anchor.download = documentId
      ? title
      : `Inspectierapport-${projectId}-${review.data?.status === "released" ? "vrijgegeven" : "concept"}.pdf`;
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
          <Button
            variant="secondary"
            disabled={loading}
            onClick={() => setReload((value) => value + 1)}
          >
            Opnieuw laden
          </Button>
          <Button disabled={!preview || loading} onClick={download}>
            Downloaden
          </Button>
        </>
      }
    >
      <ResourceState
        loading={documentId ? document.isPending : review.isPending}
        error={documentId ? document.error : review.error}
        onRetry={() => (documentId ? document.refetch() : review.refetch())}
      />
      {!documentId && review.data ? (
        <Message
          tone={review.data.status === "released" ? "success" : "warning"}
        >
          <strong>{reviewStatusLabel(review.data.status)}</strong> ·{" "}
          {review.data.status === "released"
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
          {loading ? (
            <ResourceState loading />
          ) : preview ? (
            preview.type.includes("pdf") ||
            (!preview.type && title.toLowerCase().endsWith(".pdf")) ? (
              <iframe
                className="wi-preview"
                src={preview.url}
                title={`Voorbeeld ${title}`}
              />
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
                    ["Status", reviewStatusLabel(review.data?.status)],
                    [
                      "Bronversie",
                      review.data?.revision?.slice(0, 16) || "Onbekend",
                    ],
                    [
                      "Vrijgegeven door",
                      review.data?.release?.actor_name || "Niet vrijgegeven",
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
