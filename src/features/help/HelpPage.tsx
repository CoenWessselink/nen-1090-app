import { Link } from 'react-router-dom';
import { useSession } from '@/app/session/SessionContext';
import { MobilePageScaffold } from '@/features/mobile/MobilePageScaffold';
import { Card } from '@/components/ui/Card';
import { ProductVideo } from '@/components/media/ProductVideo';
export function HelpPage() {
  const session = useSession();
  return (
    <MobilePageScaffold
      title="Help & ondersteuning"
      photo="inspection"
      subtitle="Van project naar een controleerbaar dossier."
    >
      <ProductVideo />
      <div className="wi-grid-2">
        <Card>
          <h2>Werken met WeldInspect</h2>
          <ol className="wi-help-steps">
            <li>
              <strong>Open je project.</strong>
              <p>
                Projectgegevens, onderdelen en documenten blijven bij elkaar.
                Kies je project vanuit <Link to="/projecten">Projecten</Link>.
              </p>
            </li>
            <li>
              <strong>Leg de inspectie vast.</strong>
              <p>
                Kies een las, beoordeel de inspectiepunten en voeg het benodigde
                bewijs toe. Niet beoordeelde punten blijven open.
              </p>
            </li>
            <li>
              <strong>Verwerk afwijkingen.</strong>
              <p>
                Beschrijf het herstel en voer daarna een herinspectie uit. De
                oorspronkelijke beoordeling blijft in de historie.
              </p>
            </li>
            <li>
              <strong>Controleer het dossier.</strong>
              <p>
                Controleer ontbrekende gegevens en bewijsstukken voordat een
                bevoegde gebruiker het dossier beoordeelt en vrijgeeft.
              </p>
            </li>
          </ol>
        </Card>
        <Card>
          <h2>Als iets niet lukt</h2>
          <details>
            <summary>Een wijziging kan niet worden opgeslagen</summary>
            <p>
              Je invoer blijft staan. Controleer de melding en probeer opnieuw.
              Is het dossier door iemand anders gewijzigd? Vernieuw eerst de
              gegevens en vergelijk je wijziging.
            </p>
          </details>
          <details>
            <summary>Een bestand is niet geüpload</summary>
            <p>
              Open de uploadlijst. Probeer alleen het mislukte bestand opnieuw
              of kies het bestand opnieuw. Opgeslagen bestanden hoef je niet
              opnieuw toe te voegen.
            </p>
          </details>
          <details>
            <summary>Ik kan een actie niet uitvoeren</summary>
            <p>
              Je rol bepaalt welke handelingen je kunt uitvoeren. Vraag de
              beheerder van {session.user?.tenant || 'je organisatie'} om je
              toegang te controleren.
            </p>
          </details>
          <details>
            <summary>Wat betekent ‘niet beoordeeld’?</summary>
            <p>
              Er is nog geen geldige, opgeslagen beoordeling. De app behandelt
              een ontbrekende beoordeling nooit automatisch als conform.
            </p>
          </details>
          <Link className="btn btn-secondary" to="/beheer?tab=bedrijfsgegevens">
            Mijn organisatie bekijken
          </Link>
        </Card>
      </div>
    </MobilePageScaffold>
  );
}
