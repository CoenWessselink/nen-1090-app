import type { DossierReview } from "@/api/workflow";
/** Release is valid only for the exact snapshot and its recorded approval. */
export function isCurrentDossierRelease(
  state: DossierReview | null | undefined,
): boolean {
  if (!state || state.status !== "released" || state.blockers.length)
    return false;
  const release = state.release;
  const review = state.latest_review;
  return Boolean(
    release?.id &&
    review?.id &&
    review.decision === "approved" &&
    release.review_id === review.id &&
    release.revision === state.revision &&
    review.revision === state.revision &&
    /^[a-f0-9]{64}$/i.test(state.source_hash) &&
    release.source_hash === state.source_hash &&
    release.actor_id &&
    review.actor_id &&
    Number.isFinite(Date.parse(release.released_at)),
  );
}
export function reviewAcknowledgementsComplete(
  state: DossierReview,
  sections: string[],
) {
  return (
    state.requirements.length > 0 &&
    state.requirements.every((item) => sections.includes(item.key))
  );
}
export function blockerDestination(
  projectId: string,
  blocker: DossierReview["blockers"][number],
) {
  const base = `/projecten/${encodeURIComponent(projectId)}`;
  if (blocker.entity_type === "weld" && blocker.entity_id)
    return `${base}/lassen/${encodeURIComponent(blocker.entity_id)}/inspectie`;
  if (
    /document|certificate|material|wps|welder/i.test(
      `${blocker.section || ""} ${blocker.entity_type || ""}`,
    )
  )
    return `${base}/documenten`;
  return `${base}/lassen`;
}
