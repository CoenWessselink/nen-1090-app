import { beforeEach, describe, expect, it, vi } from "vitest";
const requests = vi.hoisted(() => ({ api: vi.fn(), list: vi.fn() }));
vi.mock("@/api/client", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiRequest: requests.api,
  listRequest: requests.list,
  optionalRequest: vi.fn(),
}));
import { ApiError } from "@/api/client";
import {
  getSafeWeldInspection,
  normalizeInspectionPayload,
  saveSafeWeldInspection,
} from "@/api/inspectionRuntime";
import {
  getWeldInspection as legacyGet,
  saveWeldInspection as legacySave,
  getProjectQualityDashboard,
  getNormTemplates,
  getProjectNormSelection,
  setProjectNormSelection,
} from "@/api/norms";
beforeEach(() => {
  requests.api.mockReset();
  requests.list.mockReset();
  window.sessionStorage.clear();
});
describe("Project norm selection contract", () => {
  it("retains the chosen profile and snapshots from the API envelope when reopening a project", async () => {
    requests.api.mockResolvedValue({
      success: true,
      revision: "source-revision",
      item: {
        project_id: "p",
        norm_system_id: "system",
        norm_profile_id: "chosen-profile",
        snapshots: [{ template_id: "chosen-template", template_version: 3 }],
      },
    });
    expect(await getProjectNormSelection("p")).toMatchObject({
      project_id: "p",
      norm_profile_id: "chosen-profile",
      revision: "source-revision",
      snapshots: [{ template_id: "chosen-template", template_version: 3 }],
    });
  });
  it("preserves an explicitly missing or cleared selection as null", async () => {
    requests.api.mockResolvedValue({
      success: true,
      item: null,
      selection_required: true,
    });
    expect(await getProjectNormSelection("p")).toBeNull();
    expect(
      await setProjectNormSelection("p", { norm_profile_id: null }),
    ).toBeNull();
    expect(JSON.parse(requests.api.mock.calls[1][1].body)).toEqual({
      norm_profile_id: null,
    });
  });
  it("keeps denied norm access visible instead of offering a replacement profile", async () => {
    requests.api.mockRejectedValue(new ApiError("Forbidden", 403));
    await expect(getProjectNormSelection("p")).rejects.toMatchObject({
      status: 403,
    });
  });
});
describe("Canonical inspection adapter", () => {
  it("keeps a missing inspection unknown without requesting norm-library access in a limited support view", async () => {
    requests.api.mockResolvedValue(null);
    const run = await getSafeWeldInspection("p", "w", {
      allowTemplateLookup: false,
    });
    expect(run.overall_result).toBe("uninspected");
    expect(run.results).toEqual([]);
    expect(requests.api).toHaveBeenCalledTimes(1);
  });
  it("uses the exact linked template and resets its historical/default pass fields", async () => {
    const presentation = { kind: 'builtin_en_iso_v1', template_id: 'chosen', template_code: 'EU_EXC2_STANDARD_WELD_V1', template_version: 1, profile_code: 'EU_EXC2_STANDARD', items: {} };
    requests.api.mockImplementation((path: string) => {
      if (path.endsWith("/inspection")) return Promise.resolve(null);
      if (path === "/projects/p/welds/w")
        return Promise.resolve({ template_id: "chosen" });
      if (path === "/projects/p")
        return Promise.resolve({ template_id: "other" });
      if (path === "/norms/templates/chosen")
        return Promise.resolve({
          id: "chosen",
          name: "Chosen template",
          template_presentation: presentation,
          items: [
            {
              code: "A",
              label: "A",
              result: "conform",
              measured_value: 4,
              approved: true,
            },
          ],
        });
      throw new Error(path);
    });
    const run = await getSafeWeldInspection("p", "w");
    expect(run).toMatchObject({
      template_id: "chosen",
      persisted: false,
      revision: null,
      overall_result: "uninspected",
      template_presentation: presentation,
    });
    expect(run.results?.[0]).toMatchObject({
      result: "uninspected",
      measured_value: "",
    });
    expect(requests.list).not.toHaveBeenCalled();
  });
  it("does not fabricate controls without a template", async () => {
    requests.api
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "w" })
      .mockResolvedValueOnce({ id: "p" });
    const run = await getSafeWeldInspection("p", "w");
    expect(run.results).toEqual([]);
    expect(run.overall_result).toBe("uninspected");
  });
  it("propagates permission and server failures instead of showing an empty passing draft", async () => {
    requests.api.mockRejectedValue(new ApiError("Forbidden", 403));
    await expect(getSafeWeldInspection("p", "w")).rejects.toMatchObject({
      status: 403,
    });
    expect(requests.api).toHaveBeenCalledTimes(1);
  });
  it("rejects a response for another weld", () =>
    expect(() =>
      normalizeInspectionPayload({ weld_id: "other", checks: [] }, "p", "w"),
    ).toThrow(/andere las/));
  it("ignores a stale browser inspection cache", async () => {
    window.sessionStorage.setItem(
      "weldinspect:inspection:p:w",
      JSON.stringify({ status: "conform", results: [{ result: "conform" }] }),
    );
    requests.api.mockResolvedValue({
      id: "i",
      persisted: true,
      revision: "new",
      checks: [{ criterion_key: "a", status: "defect" }],
    });
    expect((await legacyGet("p", "w")).overall_result).toBe("not_conform");
  });
  it("never considers a transient template payload inspected", () =>
    expect(
      normalizeInspectionPayload(
        {
          persisted: false,
          checks: [{ code: "a", result: "conform", approved: true }],
        },
        "p",
        "w",
      )?.overall_result,
    ).toBe("uninspected"));
  it("saves the expected revision and evidence once through PUT, without a second status PATCH", async () => {
    requests.api.mockResolvedValue({
      id: "i",
      persisted: true,
      revision: "next",
      checks: [
        { item_code: "A", criterion_key: "s:A", status: "niet_gecontroleerd" },
      ],
    });
    const run = await legacySave("p", "w", {
      expected_revision: "current",
      checks: [
        {
          code: "A",
          section_code: "s",
          result: "uninspected",
          evidence_attachment_ids: ["photo"],
        },
      ],
    });
    expect(run.revision).toBe("next");
    expect(requests.api).toHaveBeenCalledTimes(1);
    const [path, init] = requests.api.mock.calls[0];
    expect(path).toBe("/projects/p/welds/w/inspection");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toMatchObject({
      expected_revision: "current",
      overall_status: "niet_gecontroleerd",
      checks: [
        {
          criterion_key: "s:A",
          status: "niet_gecontroleerd",
          evidence_attachment_ids: ["photo"],
        },
      ],
    });
  });
  it("blocks save without a revision contract or without controls", async () => {
    await expect(
      saveSafeWeldInspection("p", "w", { checks: [{ code: "a" }] }),
    ).rejects.toThrow(/inspectieversie/);
    await expect(
      saveSafeWeldInspection("p", "w", { expected_revision: null, checks: [] }),
    ).rejects.toThrow(/controlepunten/);
    expect(requests.api).not.toHaveBeenCalled();
  });
  it("preserves revision conflicts and does not retry blindly", async () => {
    requests.api.mockRejectedValue(new ApiError("Conflict", 409));
    await expect(
      saveSafeWeldInspection("p", "w", {
        expected_revision: "old",
        checks: [{ code: "a", status: "conform" }],
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(requests.api).toHaveBeenCalledTimes(1);
  });
  it("does not substitute fake profiles or generated validation controls on unavailable sources", async () => {
    requests.api.mockRejectedValue(new ApiError("Unavailable", 404));
    await expect(getProjectQualityDashboard("p")).rejects.toMatchObject({
      status: 404,
    });
    requests.api.mockClear();
    requests.list.mockResolvedValue([]);
    expect(await getNormTemplates()).toEqual([]);
    expect(requests.api).not.toHaveBeenCalled();
  });
});
