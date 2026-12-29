import { useLanguage } from '@/i18n';
import { inspectionResultLabel } from '@/features/welds/inspectionEvidence';

type Row = Record<string, unknown>;
const texts = {
  nl: { notes: "Algemene opmerkingen", title: "Afwijking en herstel", finding: "Afwijking", repair: "Herstel vastgelegd", reinspection: "Herinspectie gestart", result: "Uitkomst", point: "Controlepunt", action: "Handeling", details: "Toelichting en bewijs", missing: "Bewijs ontbreekt" },
  en: { notes: "General remarks", title: "Finding and repair", finding: "Finding", repair: "Repair recorded", reinspection: "Reinspection started", result: "Result", point: "Check", action: "Action", details: "Details and evidence", missing: "Missing evidence" },
  de: { notes: "Allgemeine Anmerkungen", title: "Abweichung und Nacharbeit", finding: "Abweichung", repair: "Nacharbeit erfasst", reinspection: "Nachprüfung begonnen", result: "Ergebnis", point: "Prüfpunkt", action: "Vorgang", details: "Erläuterung und Nachweise", missing: "Nachweis fehlt" },
};

export function CeInspectionHistory({ inspection, attachmentRefs, weldLabel }: {
  weldLabel: string;
  inspection: Row | null;
  attachmentRefs: Map<string, { anchor: string; label: string }>;
}) {
  const language = useLanguage();
  const copy = texts[language];
  const notes = String(inspection?.notes || inspection?.remarks || "").trim();
  const history: Row[] = Array.isArray(inspection?.repair_history) ? inspection.repair_history : [];
  if (!notes && !history.length) return null;
  return <>
    {notes && <div className="rpt-inspection-notes"><strong>{copy.notes}</strong><br />{notes}</div>}
    {history.length > 0 && <div className="rpt-register-scroll">
      <table className="rpt-table rpt-table-compact rpt-history-table">
        <colgroup><col style={{ width: "28%" }} /><col style={{ width: "22%" }} /><col /></colgroup>
        <thead><tr><th colSpan={3}>{copy.title} · {weldLabel}</th></tr>
          <tr><th>{copy.action}</th><th>{copy.point}</th><th>{copy.details}</th></tr></thead>
        <tbody>{history.map((event, index) => {
          const kind = event.kind;
          const step = kind === "result" ? copy.result + " · " + inspectionResultLabel(event.status)
            : kind === "finding" || kind === "repair" || kind === "reinspection" ? copy[kind] : "—";
          const refs = Array.isArray(event.evidence_attachment_ids) ? event.evidence_attachment_ids : [];
          const date = new Date(String(event.created_at));
          return <tr key={index}>
            <td><strong>{step}</strong><br />{String(event.actor_name || "—")}<br />
              {Number.isFinite(date.getTime()) && date.toLocaleString(language, {
                timeZone: "Europe/Amsterdam", dateStyle: "short", timeStyle: "medium",
              })}</td>
            <td>{String(event.criterion || "—")}</td>
            <td style={{ whiteSpace: "pre-wrap" }}>{String(event.description || "")}
              {refs.map(id => {
                const ref = attachmentRefs.get(String(id));
                return ref ? <a key={id} href={`#${ref.anchor}`}> {ref.label}</a> : <strong key={id}> {copy.missing}</strong>;
              })}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </>;
}
