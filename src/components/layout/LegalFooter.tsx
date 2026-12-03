import './legal-footer.css';

export function LegalFooter() {
  return <footer className="wi-legal-footer customer-subtle" aria-label="Voorwaarden en privacy">
    <a href="https://weldinspectpro.com/terms/" target="_blank" rel="noopener noreferrer">Voorwaarden</a>
    <a href="https://weldinspectpro.com/privacy/" target="_blank" rel="noopener noreferrer">Privacy</a>
    <a href="https://weldinspectpro.com/cookies/" target="_blank" rel="noopener noreferrer">Cookies en voorkeuren</a>
  </footer>;
}
