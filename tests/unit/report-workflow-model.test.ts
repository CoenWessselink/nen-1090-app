import { describe, expect, it } from "vitest";
import type { CeAggregateResponse } from "@/api/ceAggregateApi";
import type { DossierReview } from "@/api/workflow";
import { reportInspectionSummary, reportSnapshotKey, reportSourceMatches } from "@/features/ce-dossier/reportWorkflowModel";
import { blockerDestination, blockerSourceKind } from "@/features/ce-dossier/dossierReviewModel";

const review: DossierReview = {
  project_id: "project-a", revision: "r1", source_hash: "a".repeat(64), status: "draft",
  blockers: [], requirements: [], latest_review: null, release: null, can_review: true, can_release: false,
};
function aggregate(overrides: Record<string, unknown> = {}) {
  return {
    project: { id: "project-a" }, revision: "r1", source_hash: review.source_hash,
    welds: [], inspections: [], materials: [], wps: [], welders: [], attachments: [], completeness: {}, status: {},
    ...overrides,
  } as CeAggregateResponse;
}

describe("R02 report workflow evidence", () => {
  it("keeps missing, failed and ambiguous inspections open instead of using weld defaults", () => {
    const snapshot = aggregate({
      welds: [
        { id: "w1", status: "conform" }, { id: "w2" }, { id: "w3" }, { id: "w4" },
      ],
      inspections: [
        { weld_id: "w2", checks: [{ result: "conform" }] },
        { weld_id: "w3", checks: [{ result: "not_conform" }] },
        { weld_id: "w4", checks: [{ result: "conform" }] },
        { weld_id: "w4", checks: [{ result: "conform" }] },
      ],
    });
    expect(reportInspectionSummary(snapshot)).toMatchObject({ total: 4, conform: 1, failed: 1, unfinished: 2, open: 3, firstOpenWeld: { id: "w1" } });
    expect(reportInspectionSummary()).toBeNull();
  });
  it("requires matching project, revision and canonical source hash", () => {
    expect(reportSourceMatches(review, aggregate())).toBe(true);
    expect(reportSourceMatches(review, aggregate({ project: { id: "project-b" } }))).toBe(false);
    expect(reportSourceMatches(review, aggregate({ revision: "r2" }))).toBe(false);
    expect(reportSourceMatches(review, aggregate({ source_hash: "b".repeat(64) }))).toBe(false);
    expect(reportSourceMatches(review, aggregate({ source_hash: undefined }))).toBe(false);
  });
  it("invalidates a pending download when approval or release changes without an evidence edit", () => {
    const approved: DossierReview = { ...review, status: "approved", latest_review: { id: "review-1", decision: "approved", reason: "Checked" } };
    expect(reportSnapshotKey(approved)).not.toBe(reportSnapshotKey(review));
    expect(reportSnapshotKey({ ...approved, latest_review: { ...approved.latest_review!, id: "review-2" } })).not.toBe(reportSnapshotKey(approved));
    expect(reportSnapshotKey({ ...approved, status: "released", release: { id: "release-1", review_id: "review-1", released_at: "2026-12-03T19:00:00Z", revision: "r1", source_hash: review.source_hash } })).not.toBe(reportSnapshotKey(approved));
  });
  it("routes canonical source blockers to the relevant project basis or qualification library", () => {
    expect(blockerDestination("project-a", { code: "NORM_PROFILE_MISSING", section: "project", message: "" })).toBe("/projecten/project-a/bewerken?step=uitgangspunten");
    expect(blockerDestination("project-a", { code: "PROJECT_METADATA_INCOMPLETE", section: "project", message: "" })).toBe("/projecten/project-a/bewerken");
    expect(blockerSourceKind({ code: "MISSING_QUALIFICATIONS", section: "qualifications", message: "" })).toBe("welders");
    expect(blockerDestination("project-a", { code: "SOURCE_EVIDENCE_MISSING", section: "qualifications", message: "" })).toBe("/settings-v2?section=welders");
  });
});
