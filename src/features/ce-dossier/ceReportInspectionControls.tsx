import { t, useLanguage } from '@/i18n';
import { builtinItemText } from '@/utils/builtinTemplatePresentation';
import { Fragment, type ReactElement } from "react";
import {
  inspectionResultLabel,
  normalizeInspectionResult,
} from "@/features/welds/inspectionEvidence";
import { currentInspectionForWeld, inspectionControls, type InspectionSource } from "./reportEvidence";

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
    t("Controlepunt {value0}", { value0: index + 1 }),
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

export function summaryFindings(controls: R[], presentation?: unknown) {
  return controls.flatMap((item, index) =>
    normalizeInspectionResult(statusValue(item)) === "not_conform"
      ? [{ point: builtinItemText(presentation, item, "label", controlPoint(item, index)), note: itemComment(item), index }]
      : [],
  );
}

export function controlsForWeld(weld: R, inspections: InspectionSource): R[] {
  const current = currentInspectionForWeld(weld, inspections);
  return current ? inspectionControls(current) : [];
}
export function inspectionForWeld(weld: R, inspections: InspectionSource): R | null {
  return currentInspectionForWeld(weld, inspections);
}

export function controlsCountForWeld(weld: R, inspections: InspectionSource) {
  return controlsForWeld(weld, inspections).length;
}

export function renderedControlsCompleteness(welds: R[], inspections: InspectionSource) {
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
  presentations,
  weldLabel,
  attachmentRefs,
}: {
  weld: R;
  inspections: InspectionSource;
  presentations?: Record<string, unknown>;
  weldLabel?: string;
  attachmentRefs?: ReadonlyMap<string, { label: string; anchor: string }>;
}) {
  useLanguage();
  const controls = controlsForWeld(weld, inspections);
  const current = inspectionForWeld(weld, inspections);
  const presentation = presentations?.[String(current?.id || "")];
  if (!controls.length) {
    return (
      <table className="rpt-table rpt-table-compact rpt-control-table">
        <thead>
          <tr>
            <th>{t("Volledigheid")}</th>
            <th>{t("Status")}</th>
            <th>{t("Detail")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t("Opgeslagen controlepunten")}</td>
            <td className="rpt-status-red">{t("Ontbreekt")}</td>
            <td>{t("Voor deze las zijn geen actuele opgeslagen controlepunten gevonden. Het inspectieresultaat is niet vastgesteld.")}</td>
          </tr>
        </tbody>
      </table>
    );
  }

  return (
    <table className="rpt-table rpt-table-compact rpt-control-table rpt-control-table-simplified">
      <colgroup>
        {[5, 18, 27, 13, 9, 28].map(width => <col key={width} style={{ width: `${width}%` }} />)}
      </colgroup>
      <thead>
        {weldLabel && <tr className="rpt-repeat-weld">
          <th colSpan={6}>{t("Lasnummer")} · {weldLabel} — {t("Opgeslagen controlepunten")}</th>
        </tr>}
        <tr>
          <th>#</th>
          <th>{t("Groep / sectie")}</th>
          <th>{t("Controlepunt")}</th>
          <th>{t("Status")}</th>
          <th>{t("Waarde")}</th>
          <th>{t("Opmerking / bewijs")}</th>
        </tr>
      </thead>
      <tbody>
        {controls.map((control, index) => {
          const note = itemComment(control);
          const long = note.length > 500 || note.split("\n").length > 12;
          const point = builtinItemText(presentation, control, "label", controlPoint(control, index));
          return (
          <Fragment key={`${itemCode(control, index)}-${index}`}>
          <tr className={long ? "rpt-has-note" : undefined}>
            <td>{index + 1}</td>
            <td>
              {builtinItemText(presentation, control, "group", val(
                control.group ||
                  control.section_name ||
                  control.section_code ||
                  t("Inspectie"),
              ))}
            </td>
            <td>{point}</td>
            <td>{renderControlStatus(statusValue(control))}</td>
            <td>
              {val(control.measured_value)} {val(control.unit, "")}
            </td>
            <td>
              {long ? <a href={`#rpt-note-${encodeURIComponent(String(weld.id || weldLabel))}-${index}`}>{t("Opmerking / bewijs")} ↓</a> : note}
              {Array.isArray(control.evidence_attachment_ids) &&
              control.evidence_attachment_ids.length ? (
                <small className="rpt-control-refs">
                  {control.evidence_attachment_ids.map((id, i) => {
                    const ref = attachmentRefs?.get(String(id));
                    return ref
                      ? <a key={i} href={`#${ref.anchor}`}>{ref.label}</a>
                      : <span key={i}>{t("Ontbreekt")} · {String(id)}</span>;
                  })}
                </small>
              ) : null}
            </td>
          </tr>
          {long && (
            <tr className="rpt-long-note" id={`rpt-note-${encodeURIComponent(String(weld.id || weldLabel))}-${index}`}>
              <td colSpan={6}><strong>#{index + 1} · {point}</strong><div>{note}</div></td>
            </tr>
          )}
          </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

export function RenderInspectionCompletenessRow({
  welds,
  inspections,
}: {
  welds: R[];
  inspections: InspectionSource;
}) {
  useLanguage();
  const completeness = renderedControlsCompleteness(welds, inspections);
  const status =
    completeness.total > 0 && completeness.missing === 0
      ? t("Aanwezig")
      : completeness.withControls > 0
        ? t("Gedeeltelijk aanwezig")
        : t("Ontbreekt");
  return (
    <tr>
      <td>{t("Opgeslagen controlepunten per las")}</td>
      <td
        className={
          completeness.withControls === 0 ? "rpt-status-red" : "rpt-status-blue"
        }
      >
        {status}
      </td>
      <td>
        {completeness.withControls}/{completeness.total}{t(" lassen hebben controlepunten; ")}{completeness.rows}{t(" controlepunten weergegeven;")}{" "}
        {completeness.missing}{t(" lassen zonder controlepunten.")}</td>
    </tr>
  );
}

export function RenderControlsAuditRows({
  welds,
  inspections,
}: {
  welds: R[];
  inspections: InspectionSource;
}) {
  useLanguage();
  const completeness = renderedControlsCompleteness(welds, inspections);
  return (
    <>
      <tr>
        <td>{t("Aantal controlepunten")}</td>
        <td>{completeness.rows}</td>
      </tr>
      <tr>
        <td>{t("Lassen met controlepunten")}</td>
        <td>
          {completeness.withControls}/{completeness.total}
        </td>
      </tr>
      <tr>
        <td>{t("Lassen zonder controlepunten")}</td>
        <td>{completeness.missing}</td>
      </tr>
    </>
  );
}

export function controlRowsLabel(weld: R, inspections: InspectionSource) {
  const count = controlsCountForWeld(weld, inspections);
  return count ? String(count) : t("Ontbreekt");
}
