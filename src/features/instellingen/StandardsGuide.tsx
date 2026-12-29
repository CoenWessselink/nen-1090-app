import { useState } from 'react';
import { BookOpenCheck, ChevronDown, ExternalLink } from 'lucide-react';
import { t, useLanguage } from '@/i18n';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { standardReferences, type ReferenceGroup, type StandardReference } from './standardReferences';
import './standards-guide.css';

function words(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/);
}

function matches(item: StandardReference, group: ReferenceGroup, query: string) {
  const aliases = [
    item.code.startsWith('ISO ') ? 'NEN EN ISO' : '',
    item.code.startsWith('ISO 15614-') ? 'WPQR' : '',
    ['methods', 'acceptance'].includes(group.id) || item.code === 'ISO 9712' ? 'NDO NDT ZfP' : '',
  ];
  const tokens = words([item.code, item.publisher, group.title, item.description, ...aliases].join(' '));
  const code = words(item.code).join('');
  // Keep the part number attached to the main number. Searching for
  // 1090-1 or D1.1 must not match the other parts of those series.
  const search = query.replace(/(\d)\s*[.‐‑–—-]\s*(?=\d)/g, '$1');
  return words(search).every(part => {
    if (!part) return true;
    if (/^(vt|pt|mt|rt|ut|en|iso|aws|api|nen|ndo|ndt|zfp)$/.test(part)) return tokens.includes(part);
    return code.includes(part) || tokens.some(word => word.includes(part));
  });
}

export function StandardsGuide() {
  useLanguage();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('');
  const groups = standardReferences();
  const total = groups.reduce((count, group) => count + group.standards.length, 0);
  const filtered = groups.filter(group => !topic || topic === group.id).map(group => ({
    ...group,
    standards: query.trim() ? group.standards.filter(item => matches(item, group, query)) : group.standards,
  })).filter(group => group.standards.length);
  const found = filtered.reduce((count, group) => count + group.standards.length, 0);

  return (
    <details className="standards-guide">
      <summary>
        <BookOpenCheck size={20} aria-hidden />
        <span>
          <strong>{t('Normwijzer')}</strong>
          <small>{t('{count} normverwijzingen', { count: total })}</small>
        </span>
        <ChevronDown size={20} className="standards-guide-chevron" aria-hidden />
      </summary>
      <div className="standards-guide-body">
        <p>{t('Deze gids toont ook normen buiten je actieve catalogus. Je project en bedrijfsinstellingen blijven ongewijzigd.')}</p>
        <p>{t('Controleer de voorgeschreven editie, het toepassingsgebied en de acceptatiecriteria in de projectafspraken. De bronlinks openen de catalogus van de uitgever.')}</p>
        <div className="standards-guide-fields">
          <label>
            {t('Zoeken in de normwijzer')}
            <Input type="search" value={query} placeholder={t('Bijv. 1090, VT of aluminium')}
              onChange={event => setQuery(event.target.value)} />
          </label>
          <label>
            {t('Onderwerp kiezen')}
            <Select value={topic} onChange={event => setTopic(event.target.value)}>
              <option value="">{t('Alle onderwerpen')}</option>
              {groups.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}
            </Select>
          </label>
        </div>
        <div className="standards-guide-status">
          <span role="status">{t('{found} van {total} normen', { found, total })}</span>
          {(query || topic) && (
            <button type="button" onClick={() => { setQuery(''); setTopic(''); }}>
              {t('Normfilters wissen')}
            </button>
          )}
        </div>
        {!found && <p>{t('Geen norm gevonden. Zoek op een deel van het nummer of kies een ander onderwerp.')}</p>}
        {filtered.map(group => (
          <section key={group.id}>
            <h3>{group.title}</h3>
            <ul>
              {group.standards.map(({ code, description, source, publisher }) => (
                <li key={code}>
                  <strong>{code}</strong>
                  <span>{description}</span>
                  <a href={source} rel="noopener noreferrer" target="_blank"
                    aria-label={t('Bekijk {code} bij {publisher} in een nieuw tabblad', { code, publisher })}>
                    {publisher} <ExternalLink size={15} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
