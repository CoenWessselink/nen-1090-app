import { t } from '@/i18n';
import { normalizeListResponse } from '@/utils/api';

export type ContractValidation = {
  ok: boolean;
  reason: string;
};

export function validateObjectPayload(payload: unknown): ContractValidation {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, reason: t("Response is geen object-payload.") };
  }
  return { ok: true, reason: t("Object-payload ontvangen.") };
}

export function validateListPayload(payload: unknown): ContractValidation {
  try {
    const normalized = normalizeListResponse(payload as never);
    if (!Array.isArray(normalized.items)) {
      return { ok: false, reason: t("Response bevat geen lijst-items.") };
    }
    return {
      ok: true,
      reason: t("Lijstcontract bevestigd ({value0} item(s), totaal {value1}).", { value0: normalized.items.length, value1: normalized.total }),
    };
  } catch {
    return { ok: false, reason: t("Response kon niet als lijstcontract worden genormaliseerd.") };
  }
}
