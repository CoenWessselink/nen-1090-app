import type { ReactElement } from "react";
import {
  inspectionResultLabel,
  normalizeInspectionResult,
} from "@/features/welds/inspectionEvidence";
import { currentInspectionForWeld, inspectionControls } from "./reportEvidence";

type R = Record<string, unknown>;

function val(value: unknown, fallback = "—") {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function resultLabel(value?: unknown) {
  return inspectionResultLabel(value);
}
function resultClass(value?: unknown) {
  const status = normalizeInspectionResult(value);
  return status === "conform"
    ? "rpt-status-green"
    : status === "not_conform"
      ? "rpt-status-red"
      : "rpt-status-blue";
}

function first(source: R, keys: string[], fallback = "") {
  for (const key of keys) {
    const value = source[key];
    if (value !== null && value !== undefined && String(value).trim() !== "")
      return String(value);
  }
  return fallback;
}

function controlPoint(item: R, index: number) {
  return first(
    item,
    [
      "label",
      "title",
      "criterion_key",
      "name",
      "description",
      "code",
      "item_code",
      "template_item_code",
    ],
    `Controlepunt ${index + 1}`,
  );
}

function itemCode(item: R, index: number) {
  return first(
    item,
    ["item_code", "template_item_code", "code", "criterion_key"],
    `ITEM_${index + 1}`,
  );
}

function statusValue(item: R) {
  return item.result ?? item.status ?? item.overall_status;
}

function itemComment(item: R) {
  return first(
    item,
    ["comment", "remark", "remarks", "note", "notes", "inspection_remarks"],
    "—",
  );
}

export function controlsForWeld(weld: R, inspections: R[]): R[] {
  const current = currentInspectionForWeld(weld, inspections);
  return current ? inspectionControls(current) : [];
}
export function inspectionForWeld(weld: R, inspections: R[]): R | null {
  return currentInspectionForWeld(weld, inspections);
}

export function controlsCountForWeld(weld: R, inspections: R[]) {
  return controlsForWeld(weld, inspections).length;
}

export function renderedControlsCompleteness(welds: R[], inspections: R[]) {
  const total = welds.length;
  const withControls = welds.filter(
    (weld) => controlsForWeld(weld, inspections).length > 0,
  ).length;
  const rows = welds.reduce(
    (sum, weld) => sum + controlsForWeld(weld, inspections).length,
    0,
  );
  return {
    total,
    withControls,
    missing: Math.max(total - withControls, 0),
    rows,
  };
}

export function renderControlStatus(value: unknown): ReactElement {
  return <span className={resultClass(value)}>{resultLabel(value)}</span>;
}

export function RenderWeldControlsTable({
  weld,
  inspections,
}: {
  weld: R;
  inspections: R[];
}) {
  const controls = controlsForWeld(weld, inspections);
  if (!controls.length) {
    return (
      <table className="rpt-table rpt-table-compact rpt-control-table">
        <thead>
          <tr>
            <th>Volledigheid</th>
            <th>Status</th>
            <th>Detail</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Opgeslagen controlepunten</td>
            <td className="rpt-status-red">Ontbreekt</td>
            <td>
              Voor deze las zijn geen actuele opgeslagen controlepunten
              gevonden. Het inspectieresultaat is niet vastgesteld.
            </td>
          </tr>
        </tbody>
      </table>
    );
  }

  return (
    <table className="rpt-table rpt-table-compact rpt-control-table rpt-control-table-simplified">
      <thead>
        <tr>
          <th>#</th>
          <th>Groep / sectie</th>
          <th>Controlepunt</th>
          <th>Status</th>
          <th>Waarde</th>
          <th>Opmerking / bewijs</th>
        </tr>
      </thead>
      <tbody>
        {controls.map((control, index) => (
          <tr key={`${itemCode(control, index)}-${index}`}>
            <td>{index + 1}</td>
            <td>
              {val(
                control.group ||
                  control.section_name ||
                  control.section_code ||
                  "Inspectie",
              )}
            </td>
            <td>{controlPoint(control, index)}</td>
            <td>{renderControlStatus(statusValue(control))}</td>
            <td>
              {val(control.measured_value)} {val(control.unit, "")}
            </td>
            <td>
              {itemComment(control)}
              {Array.isArray(control.evidence_attachment_ids) &&
              control.evidence_attachment_ids.length ? (
                <small>
                  {" "}
                  · {control.evidence_attachment_ids.length} bewijsbestanden
                </small>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RenderInspectionCompletenessRow({
  welds,
  inspections,
}: {
  welds: R[];
  inspections: R[];
}) {
  const completeness = renderedControlsCompleteness(welds, inspections);
  const status =
    completeness.total > 0 && completeness.missing === 0
      ? "Aanwezig"
      : completeness.withControls > 0
        ? "Gedeeltelijk aanwezig"
        : "Ontbreekt";
  return (
    <tr>
      <td>Opgeslagen controlepunten per las</td>
      <td
        className={
          status === "Ontbreekt" ? "rpt-status-red" : "rpt-status-blue"
        }
      >
        {status}
      </td>
      <td>
        {completeness.withControls}/{completeness.total} lassen hebben
        controlepunten; {completeness.rows} controlepunten weergegeven;{" "}
        {completeness.missing} lassen zonder controlepunten.
      </td>
    </tr>
  );
}

export function RenderControlsAuditRows({
  welds,
  inspections,
}: {
  welds: R[];
  inspections: R[];
}) {
  const completeness = renderedControlsCompleteness(welds, inspections);
  return (
    <>
      <tr>
        <td>Aantal controlepunten</td>
        <td>{completeness.rows}</td>
      </tr>
      <tr>
        <td>Lassen met controlepunten</td>
        <td>
          {completeness.withControls}/{completeness.total}
        </td>
      </tr>
      <tr>
        <td>Lassen zonder controlepunten</td>
        <td>{completeness.missing}</td>
      </tr>
    </>
  );
}

export function controlRowsLabel(weld: R, inspections: R[]) {
  const count = controlsCountForWeld(weld, inspections);
  return count ? String(count) : "Ontbreekt";
}
