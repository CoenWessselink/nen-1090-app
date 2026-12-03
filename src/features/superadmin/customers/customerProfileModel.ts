import { t } from '@/i18n';
export type ProfileValues = Record<string, string | null>;
export type ProfileChoice = "local" | "server";

const value = (entry: string | null | undefined) => entry || null;

/** Send only fields the operator changed, including an intentional clearing. */
export function profileChanges(base: ProfileValues, draft: ProfileValues) {
  return Object.fromEntries(
    Object.entries(draft)
      .filter(([field, entry]) => value(entry) !== value(base[field]))
      .map(([field, entry]) => [field, value(entry)]),
  );
}

export function compareProfile(
  base: ProfileValues,
  draft: ProfileValues,
  server: ProfileValues,
) {
  return [...new Set([...Object.keys(base), ...Object.keys(draft), ...Object.keys(server)])]
    .map((field) => {
      const local = value(draft[field]);
      const saved = value(server[field]);
      const changedLocally = local !== value(base[field]);
      const changedOnServer = saved !== value(base[field]);
      return {
        field,
        local,
        saved,
        changedLocally,
        changedOnServer,
        conflict: changedLocally && changedOnServer && local !== saved,
      };
    })
    .filter((entry) => entry.changedLocally || entry.changedOnServer);
}

/** Keep newer server-only edits and require a decision for each shared edit. */
export function mergeProfile(
  base: ProfileValues,
  draft: ProfileValues,
  server: ProfileValues,
  choices: Record<string, ProfileChoice>,
) {
  const merged = { ...server };
  for (const entry of compareProfile(base, draft, server)) {
    if (entry.conflict && !choices[entry.field]) {
      throw new Error(t("Kies voor ieder gelijktijdig gewijzigd veld welke waarde je wilt bewaren."));
    }
    if (entry.changedLocally && (!entry.conflict || choices[entry.field] === "local")) {
      merged[entry.field] = entry.local;
    }
  }
  return merged;
}
