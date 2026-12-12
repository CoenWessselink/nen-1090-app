import { describe, expect, it } from "vitest";
import {
  inspectionOverall,
  normalizeInspectionResult,
} from "@/features/welds/inspectionEvidence";
import {
  inspectionValidation,
  mergeReviewedInspection,
} from "@/features/welds/inspectionFormModel";
import {
  reportEvidence,
  indexInspections,
  inspectionOutcomeForWeld,
  currentInspectionForWeld,
  documentEvidence,
} from "@/features/ce-dossier/reportEvidence";
import { controlsForWeld } from "@/features/ce-dossier/ceReportInspectionControls";
import { isCurrentDossierRelease } from "@/features/ce-dossier/dossierReviewModel";
import type { DossierReview } from "@/api/workflow";
import type { EvidenceInspectionRun } from "@/api/inspectionRuntime";
const hash = "a".repeat(64);
const state: DossierReview = {
  project_id: "p",
  revision: "r1",
  source_hash: hash,
  status: "released",
  blockers: [],
  requirements: [{ key: "checks", label: "Inspecties", satisfied: true }],
  can_review: true,
  can_release: false,
  latest_review: {
    id: "review",
    decision: "approved",
    reason: "Controle uitgevoerd",
    actor_id: "reviewer",
    revision: "r1",
    created_at: "2026-01-01T10:00:00Z",
  },
  release: {
    id: "release",
    review_id: "review",
    actor_id: "owner",
    released_at: "2026-01-01T11:00:00Z",
    source_hash: hash,
    revision: "r1",
  },
};
describe("Inspection evidence semantics", () => {
  it("preserves ID precedence, ambiguity and current revision in indexed reports", () => {
    const weld = {id: "w", weld_no: "12"};
    const fromId = {weldId: "w", weld_number: "11"};
    const legacy = {weld_number: " 12 "};
    const unrelated = {weld_id: "other", weld_no: "12", is_current: true};
    const current = { ...fromId, is_current: true };
    const read = (rows: Record<string, unknown>[]) => currentInspectionForWeld(weld, indexInspections(rows));
    expect(read([fromId, unrelated])).toBe(fromId);
    expect(read([legacy, unrelated])).toBe(legacy);
    expect(read([fromId, legacy])).toBeNull();
    expect(read([current, legacy, unrelated])).toBe(current);
    expect(read([current, { ...legacy, is_current: true }])).toBeNull();
    expect(read([{ ...current, persisted: false }])).toBeNull();
    expect(read([{ weld_id: "12" }, { weld_no: "w" }])).toBeNull();
  });
  it.each([
    undefined,
    null,
    "",
    "pending",
    "niet_gecontroleerd",
    "unknown",
    true,
  ])("does not interpret %s as a passed inspection", (value) =>
    expect(normalizeInspectionResult(value)).toBe("uninspected"),
  );
  it("keeps empty and partly assessed inspections unassessed", () => {
    expect(inspectionOverall([])).toBe("uninspected");
    expect(inspectionOverall([{ result: "conform" }, {}])).toBe("uninspected");
    expect(
      inspectionOverall([{ result: "not_applicable", allow_na: false }]),
    ).toBe("uninspected");
  });
  it("keeps a failed control visible ahead of pending controls", () =>
    expect(
      inspectionOverall([{ result: "conform" }, {}, { result: "defect" }]),
    ).toBe("not_conform"));
  it("requires explicit N/A permission, a reason and required evidence", () => {
    const issues = inspectionValidation([
      { code: "a", label: "A", result: "conform", requires_photo: true },
      { code: "b", label: "B", result: "not_applicable", allow_na: true },
      {
        code: "c",
        label: "C",
        result: "not_conform",
        requires_comment_on_fail: true,
      },
    ]);
    expect(issues).toHaveLength(3);
  });
  it("does not accept a material certificate just because it exists or has a future date", () =>
    expect(
      documentEvidence({
        valid_until: "2099-12-31",
        filename: "certificate.pdf",
      }).verified,
    ).toBe(false));
  it("does not use a historical or different-weld inspection as current evidence", () => {
    const weld = { id: "w", weld_no: "1" };
    const inspections = [
      { weld_id: "other", weld_no: "1", checks: [{ status: "conform" }] },
    ];
    expect(currentInspectionForWeld(weld, inspections)).toBeNull();
    expect(inspectionOutcomeForWeld(weld, inspections)).toBe("uninspected");
    expect(
      controlsForWeld(
        { ...weld, checks: [{ default_status: "conform" }] },
        inspections,
      ),
    ).toEqual([]);
  });
  it("requires an explicit current run when multiple inspection versions exist", () => {
    const runs = [
      { id: "old", weld_id: "w", checks: [{ status: "conform" }] },
      { id: "new", weld_id: "w", checks: [{ status: "defect" }] },
    ];
    expect(inspectionOutcomeForWeld({ id: "w" }, runs)).toBe("uninspected");
    expect(
      inspectionOutcomeForWeld({ id: "w" }, [
        runs[0],
        { ...runs[1], is_current: true },
      ]),
    ).toBe("not_conform");
  });
  it("merges only explicitly reviewed local evidence and keeps server acceptance rules", () => {
    const server: EvidenceInspectionRun = {
      persisted: true,
      revision: "new",
      sections: [
        {
          code: "s",
          name: "S",
          items: [
            {
              code: "a",
              label: "A",
              criterion_key: "s:a",
              result: "not_conform",
              requires_photo: true,
            },
            { code: "b", label: "B", result: "conform" },
          ],
        },
      ],
    };
    const local = [
      {
        code: "a",
        label: "old label",
        criterion_key: "s:a",
        result: "conform",
        requires_photo: false,
        comment: "my edit",
      },
      { code: "b", label: "B", result: "not_conform" },
    ];
    const merged = mergeReviewedInspection(server, local, ["s:a"]);
    expect(merged[0]).toMatchObject({
      label: "A",
      requires_photo: true,
      result: "conform",
      comment: "my edit",
    });
    expect(merged[1].result).toBe("conform");
  });
});
describe("Actual dossier release evidence", () => {
  it("accepts a recorded review/release for the same snapshot", () => {
    expect(isCurrentDossierRelease(state)).toBe(true);
    expect(
      reportEvidence({
        project: { id: "p" },
        source_hash: hash,
        review_state: state,
      }).released,
    ).toBe(true);
  });
  it.each([
    { ...state, revision: "new" },
    { ...state, source_hash: "b".repeat(64) },
    { ...state, latest_review: null },
    { ...state, blockers: [{ code: "OPEN", message: "Controle ontbreekt" }] },
    { ...state, release: { ...state.release!, actor_id: undefined } },
  ])("rejects stale, incomplete or unrecorded release evidence", (value) =>
    expect(isCurrentDossierRelease(value)).toBe(false),
  );
  it("never promotes completeness or a legacy synthetic approval into release", () => {
    expect(
      reportEvidence({
        project: { id: "p" },
        completeness: { score: 100 },
        approval: { status: "approved" },
        source_hash: hash,
      }).released,
    ).toBe(false);
    expect(
      reportEvidence({
        project: { id: "p" },
        source_hash: "b".repeat(64),
        review_state: state,
      }).released,
    ).toBe(false);
  });
});
