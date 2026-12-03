import { legalDocument, type LegalSet } from '@/api/legal';
import { t, useLanguage } from '@/i18n';

export function LegalDocuments({ legal }: { legal: LegalSet }) {
  useLanguage();
  if (!legal.validated || !legal.version) {
    return <p className="customer-alert" role="status">{t('De voorwaarden bij deze bestelling zijn nog niet beschikbaar. Betalen is daarom nog niet mogelijk.')}</p>;
  }
  return (
    <section className="wi-order-documents" aria-label={t('Voorwaarden bij deze bestelling')}>
      <h4>{t('Voorwaarden bij deze bestelling')}</h4>
      <p>{t('Versie {version}. Open en bewaar de documenten voordat u akkoord gaat.', { version: legal.version })}</p>
      <p>{t('De contracttaal is Nederlands. Een andere interfacetaal verandert de voorwaarden niet.')}</p>
      <ul>
        {['terms', 'dpa', 'service'].map((id) => {
          const document = legalDocument(legal, id);
          return document ? <li key={id}>
            <a href={document.url} target="_blank" rel="noopener noreferrer" lang="nl">{document.title}</a>
            {' · '}
            <a href={document.download_url} download aria-label={t('{title} opslaan als tekstbestand', { title: document.title })}>{t('Opslaan')}</a>
          </li> : null;
        })}
      </ul>
      {legalDocument(legal, 'privacy') && <p>
        {t('Lees hoe wij gegevens verwerken:')}{' '}
        <a href={legalDocument(legal, 'privacy')!.url} target="_blank" rel="noopener noreferrer">{t('Privacyverklaring')}</a>.
      </p>}
    </section>
  );
}
