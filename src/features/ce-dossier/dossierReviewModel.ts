import type { DossierReview } from "@/api/workflow";
import type { ProjectSourceKind } from "@/api/projectSources";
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
  if (blocker.code === "MANUFACTURER_MISSING") return "/settings-v2?tab=organisatie";
  if (blocker.code === "NORM_PROFILE_MISSING" || blocker.code === "ACCEPTANCE_LEVEL_MISSING")
    return `${base}/bewerken?step=uitgangspunten`;
  if (blocker.section === "project") return `${base}/bewerken`;
  const sourceKind = blockerSourceKind(blocker);
  if (sourceKind && blocker.code === "SOURCE_EVIDENCE_MISSING")
    return `/settings-v2?section=${sourceKind}`;
  if (
    /document|certificate|material|wps|welder|qualification/i.test(
      `${blocker.section || ""} ${blocker.entity_type || ""}`,
    )
  )
    return `${base}/documenten`;
  return `${base}/lassen`;
}

/** These section names come from the canonical dossier-review requirements. */
export function blockerSourceKind(
  blocker: DossierReview["blockers"][number],
): ProjectSourceKind | null {
  const section = `${blocker.section || ""} ${blocker.entity_type || ""}`;
  if (/wps/i.test(section)) return "wps";
  if (/material/i.test(section)) return "materials";
  if (/welder|qualification/i.test(section)) return "welders";
  return null;
}
