import { legalDocument, type LegalSet } from '@/api/legal';

export function LegalDocuments({ legal }: { legal: LegalSet }) {
  if (!legal.validated || !legal.version) {
    return <p className="customer-alert" role="status">De voorwaarden bij deze bestelling zijn nog niet beschikbaar. Betalen is daarom nog niet mogelijk.</p>;
  }
  return (
    <section className="wi-order-documents" aria-label="Voorwaarden bij deze bestelling">
      <h4>Voorwaarden bij deze bestelling</h4>
      <p>Versie {legal.version}. Open en bewaar de documenten voordat u akkoord gaat.</p>
      <ul>
        {['terms', 'dpa', 'service'].map((id) => {
          const document = legalDocument(legal, id);
          return document ? <li key={id}>
            <a href={document.url} target="_blank" rel="noopener noreferrer">{document.title}</a>
            {' · '}
            <a href={document.download_url} download aria-label={`${document.title} opslaan als tekstbestand`}>Opslaan</a>
          </li> : null;
        })}
      </ul>
      {legalDocument(legal, 'privacy') && <p>
        Hoe wij gegevens verwerken staat in de{' '}
        <a href={legalDocument(legal, 'privacy')!.url} target="_blank" rel="noopener noreferrer">privacyverklaring</a>.
      </p>}
    </section>
  );
}
