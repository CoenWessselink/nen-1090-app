import { t, useLanguage } from '@/i18n';
import { Link } from 'react-router-dom';
import { useSession } from '@/app/session/SessionContext';
import { MobilePageScaffold } from '@/features/mobile/MobilePageScaffold';
import { Card } from '@/components/ui/Card';
import { ProductVideo } from '@/components/media/ProductVideo';
export function HelpPage() {
  useLanguage();
  const session = useSession();
  return (
    <MobilePageScaffold
      title={t("Help & ondersteuning")}
      photo="inspection"
      subtitle={t("Van project naar een controleerbaar dossier.")}
    >
      <ProductVideo />
      <div className="wi-grid-2">
        <Card>
          <h2>{t("Werken met WeldInspect")}</h2>
          <ol className="wi-help-steps">
            <li>
              <strong>{t("Open je project.")}</strong>
              <p>{t("Projectgegevens, onderdelen en documenten blijven bij elkaar. Kies je project vanuit ")}<Link to="/projecten">{t("Projecten")}</Link>.
              </p>
            </li>
            <li>
              <strong>{t("Leg de inspectie vast.")}</strong>
              <p>{t("Kies een las, beoordeel de inspectiepunten en voeg het benodigde bewijs toe. Niet beoordeelde punten blijven open.")}</p>
            </li>
            <li>
              <strong>{t("Verwerk afwijkingen.")}</strong>
              <p>{t("Beschrijf het herstel en voer daarna een herinspectie uit. De oorspronkelijke beoordeling blijft in de historie.")}</p>
            </li>
            <li>
              <strong>{t("Controleer het dossier.")}</strong>
              <p>{t("Controleer ontbrekende gegevens en bewijsstukken voordat een bevoegde gebruiker het dossier beoordeelt en vrijgeeft.")}</p>
            </li>
          </ol>
        </Card>
        <Card>
          <h2>{t("Als iets niet lukt")}</h2>
          <details>
            <summary>{t("Een wijziging kan niet worden opgeslagen")}</summary>
            <p>{t("Je invoer blijft staan. Controleer de melding en probeer opnieuw. Is het dossier door iemand anders gewijzigd? Vernieuw eerst de gegevens en vergelijk je wijziging.")}</p>
          </details>
          <details>
            <summary>{t("Een bestand is niet geüpload")}</summary>
            <p>{t("Open de uploadlijst. Probeer alleen het mislukte bestand opnieuw of kies het bestand opnieuw. Opgeslagen bestanden hoef je niet opnieuw toe te voegen.")}</p>
          </details>
          <details>
            <summary>{t("Ik kan een actie niet uitvoeren")}</summary>
            <p>{t("Je rol bepaalt welke handelingen je kunt uitvoeren. Vraag de beheerder van ")}{session.user?.tenantDisplayName || session.user?.tenant || t("je organisatie")}{t(" om je toegang te controleren.")}</p>
          </details>
          <details>
            <summary>{t("Wat betekent ‘niet beoordeeld’?")}</summary>
            <p>{t("Er is nog geen geldige, opgeslagen beoordeling. De app behandelt een ontbrekende beoordeling nooit automatisch als conform.")}</p>
          </details>
          <Link className="btn btn-secondary" to="/beheer?tab=bedrijfsgegevens">{t("Mijn organisatie bekijken")}</Link>
        </Card>
      </div>
    </MobilePageScaffold>
  );
}
