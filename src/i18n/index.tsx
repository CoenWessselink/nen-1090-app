import { useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getLanguage, getLocale, languageNames, setLanguage, subscribeLanguage, type Language } from './language';
import catalog from './messages.json' with { type: 'json' };

export function useLanguage(): Language { return useSyncExternalStore(subscribeLanguage, getLanguage, () => 'nl'); }
export function t(source: string, values?: Record<string, string | number>): string {
  const entry = (catalog as Record<string, Partial<Record<Language, string>>>)[source];
  const text = entry?.[getLanguage()] || source;
  return values ? text.replace(/\{(\w+)\}/g, (match, key: string) => Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match) : text;
}
export { getLanguage, getLocale };

const systemMessageSources = new Map<string, string>();
const systemMessageTemplates: Array<{ source: string; prefix: string; pattern: RegExp; keys: string[] }> = [];
const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Creating the reverse lookup and its patterns is only needed for notifications.
function prepareSystemMessages() {
  if (systemMessageSources.size) return;
  for (const [source, translations] of Object.entries(catalog)) {
    systemMessageSources.set(source, source);
    for (const value of Object.values(translations)) systemMessageSources.set(value, source);
    for (const template of new Set([source, ...Object.values(translations)])) {
      const fields = [...template.matchAll(/\{(\w+)\}/g)];
      if (!fields.length || template.replace(/\{\w+\}/g, '').trim().length < 8 || /\}\{/.test(template)) continue;
      const keys: string[] = []; let offset = 0; let pattern = '^';
      for (const field of fields) {
        pattern += escapePattern(template.slice(offset, field.index)) + '([\\s\\S]*?)';
        keys.push(field[1]); offset = field.index + field[0].length;
      }
      pattern += escapePattern(template.slice(offset)) + '$';
      systemMessageTemplates.push({ source, prefix: template.slice(0, fields[0].index), pattern: new RegExp(pattern), keys });
    }
  }
}
/** Use only for application notifications/errors, never names or project data. */
export function translateSystemMessage(message: string): string {
  prepareSystemMessages();
  const source = systemMessageSources.get(message);
  if (source) return t(source);
  if (message.length <= 4000) for (const template of systemMessageTemplates) {
    if (!message.startsWith(template.prefix)) continue;
    const match = template.pattern.exec(message);
    if (!match) continue;
    const values: Record<string, string> = {};
    template.keys.forEach((key, index) => { values[key] = match[index + 1]; });
    return t(template.source, values);
  }
  return message;
}

export function LanguageSelect() {
  const language = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  function choose(next: Language) {
    setLanguage(next, false);
    const query = new URLSearchParams(location.search);
    query.set('lang', next);
    void navigate(location.pathname + '?' + query + location.hash, { replace: true, state: location.state });
  }
  return <label className="wip-language-select"><span>{t('Taal')}</span><select aria-label={t('Taal')} value={language} onChange={event => choose(event.target.value as Language)}>
    {(Object.keys(languageNames) as Language[]).map(key => <option key={key} value={key} lang={key}>{languageNames[key]}</option>)}
  </select></label>;
}
