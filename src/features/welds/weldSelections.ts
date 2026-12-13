type Row = Record<string, unknown>;
export type LinkKey = "wps_id" | "material_id" | "welder_id";
type Choice = { id: string; text: string };
export type LinkChanges = Partial<Record<LinkKey, Choice>>;
type LinkForm = Record<LinkKey | "wps" | "material" | "welders", string>;
type Catalogs = Record<LinkKey, Row[]>;

const textKeys = { wps_id: "wps", material_id: "material", welder_id: "welders" } as const;

export function choiceText(key: LinkKey, item: Row): string {
  return String(key === "welder_id"
    ? item.name || item.title || item.label || item.code || ""
    : item.code || item.name || item.title || item.label || "");
}

// Older welds can contain only the saved text. Show it as a separate option
// while loading, or if more than one master record could represent that text.
export function currentWeldChoice(key: LinkKey, form: LinkForm, rows: Row[]): Choice {
  const id = form[key];
  const text = form[textKeys[key]];
  if (id) {
    const row = rows.find(item => String(item.id) === id);
    return { id, text: text || (row && choiceText(key, row)) || "" };
  }
  if (!text) return { id: "", text: "" };
  const matches = rows.filter(item => item.id && choiceText(key, item) === text);
  return { id: matches.length === 1 ? String(matches[0].id) : "saved-text", text };
}

export function linkChanges(
  previous: LinkChanges, key: LinkKey, id: string, original: Choice, rows: Row[],
): LinkChanges {
  const next = { ...previous };
  if (id === original.id) {
    delete next[key];
  } else {
    const item = rows.find(row => String(row.id) === id);
    next[key] = { id, text: item ? choiceText(key, item) : "" };
  }
  return next;
}

export function weldLinkPayload(
  form: LinkForm, changes: LinkChanges, catalogs: Catalogs, editing: boolean,
): Record<string, string | null> {
  const fields: Record<string, string | null> = {};
  for (const key of Object.keys(textKeys) as LinkKey[]) {
    // Omission preserves an existing link even if the corresponding catalog is unavailable.
    if (editing && !changes[key]) continue;
    const selection = changes[key] ?? currentWeldChoice(key, form, catalogs[key]);
    fields[key] = selection.id && selection.id !== "saved-text" ? selection.id : null;
    fields[textKeys[key]] = selection.text || null;
    if (key === "welder_id") fields.welder_name = fields.welders;
  }
  return fields;
}
