import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  activateCustomerUser,
  createCustomerActivationLink,
  addCustomerUser,
  changeCustomerUser,
  sendCustomerInvitation,
  updateCustomerProfile,
  getCustomer,
  getCustomerProjects,
  getCustomerMail,
  startSupportSession,
  invitationStatusLabel,
  type Customer,
  type CustomerDossier,
  type CustomerUser,
} from "@/api/superadminCustomers";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { useSupportSessionStore } from "./supportSessionStore";
import { Notice, ReasonField, State, date } from "./customer-ui";

type Refresh = () => Promise<unknown>;
export function AddUserDialog({
  dossier,
  onClose,
  onRefresh,
}: {
  dossier: CustomerDossier;
  onClose: () => void;
  onRefresh: Refresh;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"tenant_admin" | "tenant_user">(
    "tenant_user",
  );
  const [send, setSend] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || done) return;
    setBusy(true);
    setError(null);
    try {
      const result = await addCustomerUser(dossier.customer.id, {
        name,
        email,
        role,
        reason,
        expected_revision: dossier.customer.revision,
      });
      setDone(true);
      setMessage("Gebruiker toegevoegd. De uitnodiging is nog niet verstuurd.");
      if (send) {
        const delivery = await sendCustomerInvitation(
          dossier.customer.id,
          result.invitation_id,
          { reason, expected_revision: result.revision },
        );
        setMessage(
          delivery.sent
            ? "Gebruiker toegevoegd en uitnodiging verstuurd."
            : "Gebruiker toegevoegd; verzending is niet bevestigd. Volg dit op in de gebruikerslijst.",
        );
      }
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={`Gebruiker toevoegen · ${dossier.customer.name}`}
    >
      <Notice error={error} message={message} />
      {done ? (
        <Button onClick={onClose}>Terug naar klantdossier</Button>
      ) : (
        <form onSubmit={(event) => void submit(event)}>
          <div className="customer-form-grid">
            <label className="wi-field">
              Naam
              <Input
                autoFocus
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="wi-field">
              E-mailadres
              <Input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="wi-field full">
              Rol
              <select
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as "tenant_admin" | "tenant_user")
                }
              >
                <option value="tenant_user">Medewerker</option>
                <option value="tenant_admin">Klantbeheerder</option>
              </select>
              <small>
                {role === "tenant_admin"
                  ? "Beheert de eigen organisatie, gebruikers en werkzaamheden."
                  : "Werkt in de projecten van deze organisatie."}
              </small>
            </label>
          </div>
          <ReasonField value={reason} onChange={setReason} />
          <label className="customer-checkbox">
            <input
              type="checkbox"
              checked={send}
              onChange={(event) => setSend(event.target.checked)}
            />{" "}
            Uitnodiging na toevoegen versturen
          </label>
          <div className="customer-actions">
            <Button
              variant="secondary"
              type="button"
              disabled={busy}
              onClick={onClose}
            >
              Annuleren
            </Button>
            <Button type="submit" disabled={busy || reason.trim().length < 3}>
              {busy ? "Toevoegen…" : "Gebruiker toevoegen"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

type UserAction = "send" | "role" | "revoke" | "link" | "activate";
const userActionTitle: Record<UserAction, string> = {
  send: "Uitnodiging versturen",
  role: "Rol wijzigen",
  revoke: "Toegang intrekken",
  link: "Activatielink maken",
  activate: "Bestaand account activeren",
};
export function CustomerUsers({
  dossier,
  onInvite,
  onRefresh,
}: {
  dossier: CustomerDossier;
  onInvite: () => void;
  onRefresh: Refresh;
}) {
  const [target, setTarget] = useState<CustomerUser | null>(null);
  const [action, setAction] = useState<UserAction>("send");
  const [role, setRole] = useState<"tenant_admin" | "tenant_user">(
    "tenant_user",
  );
  const [reason, setReason] = useState("");
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [activation, setActivation] = useState<{
    activation_link: string;
    expires_at: string;
  } | null>(null);
  function open(user: CustomerUser, next: UserAction) {
    setTarget(user);
    setAction(next);
    setRole(user.role === "tenant_admin" ? "tenant_admin" : "tenant_user");
    setReason("");
    setError(null);
    setActivation(null);
    setRevision(dossier.customer.revision);
  }
  async function save() {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = { reason, expected_revision: revision };
      if (action === "send" && target.invitation_id) {
        const result = await sendCustomerInvitation(
          dossier.customer.id,
          target.invitation_id,
          body,
        );
        setMessage(
          result.sent
            ? "Uitnodiging verstuurd."
            : "De maildienst heeft verzending niet bevestigd. Volg de uitnodiging op in de lijst.",
        );
      } else if (action === "link") {
        const result = await createCustomerActivationLink(
          dossier.customer.id,
          target.id,
          body,
        );
        setActivation({
          activation_link: result.activation_link,
          expires_at: result.expires_at,
        });
      } else if (action === "activate") {
        await activateCustomerUser(dossier.customer.id, target.id, body);
        setMessage(
          "Het bestaande account is geactiveerd. De klantrol is behouden.",
        );
      } else {
        await changeCustomerUser(dossier.customer.id, target.id, {
          ...body,
          ...(action === "revoke" ? { revoke: true } : { role }),
        });
        setMessage("Gebruikerstoegang bijgewerkt.");
      }
      if (action !== "link") setTarget(null);
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>Gebruikers</h2>
        <Button onClick={onInvite}>Voeg gebruiker toe</Button>
      </div>
      <Notice message={message} />
      <div className="customer-table-wrap">
        <table className="wi-table">
          <thead>
            <tr>
              <th>Naam / e-mail</th>
              <th>Rol</th>
              <th>Toegang</th>
              <th>Uitnodiging</th>
              <th>Actie</th>
            </tr>
          </thead>
          <tbody>
            {dossier.users.map((user) => (
              <tr key={user.id}>
                <td>
                  <span className="customer-name">
                    <strong>{user.name || user.email}</strong>
                    <small>{user.email}</small>
                  </span>
                </td>
                <td>
                  {user.role === "tenant_admin"
                    ? "Klantbeheerder"
                    : user.role === "tenant_user"
                      ? "Medewerker"
                      : user.role}
                </td>
                <td>
                  <Badge tone={user.is_active ? "success" : "neutral"}>
                    {user.is_active ? "Actief" : "Nog niet geactiveerd"}
                  </Badge>
                </td>
                <td>
                  {invitationStatusLabel(user.invitation_status)}
                  {user.invitation_expires_at && (
                    <small className="customer-subtle">
                      {" "}
                      · geldig tot {date(user.invitation_expires_at, true)}
                    </small>
                  )}
                  {user.invitation_error && (
                    <p className="customer-field-error">
                      {user.invitation_error}
                    </p>
                  )}
                </td>
                <td>
                  <details>
                    <summary>Acties</summary>
                    {user.invitation_id &&
                      !["accepted", "revoked", "sending"].includes(
                        user.invitation_status,
                      ) && (
                        <Button
                          variant="ghost"
                          onClick={() => open(user, "send")}
                        >
                          {user.invitation_status === "sent"
                            ? "Opnieuw versturen"
                            : "Uitnodiging versturen"}
                        </Button>
                      )}
                    {!user.is_active && (
                      <>
                        <Button
                          variant="ghost"
                          onClick={() => open(user, "link")}
                        >
                          Activatielink maken
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => open(user, "activate")}
                        >
                          Bestaand account activeren
                        </Button>
                      </>
                    )}
                    <Button variant="ghost" onClick={() => open(user, "role")}>
                      Rol wijzigen
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => open(user, "revoke")}
                    >
                      Toegang intrekken
                    </Button>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dossier.users.length === 0 && (
        <p>Er zijn nog geen gebruikers gekoppeld.</p>
      )}
      <p className="customer-subtle">
        Deze rollen gelden binnen {dossier.customer.name}. Platformrechten
        worden afzonderlijk beheerd.
      </p>
      <Modal
        open={!!target}
        onClose={() => {
          if (!busy) {
            setTarget(null);
            setActivation(null);
          }
        }}
        title={`${userActionTitle[action]} · ${dossier.customer.name}`}
      >
        <Notice error={error} />
        <p>
          <strong>{target?.name || target?.email}</strong> · {target?.email}
        </p>
        {activation ? (
          <>
            <div className="customer-alert">
              De link is aangemaakt en geldig tot{" "}
              {date(activation.expires_at, true)}. Er is geen e-mail verstuurd.
            </div>
            <label className="wi-field">
              Activatielink
              <Input
                readOnly
                value={activation.activation_link}
                onFocus={(event) => event.target.select()}
              />
            </label>
            <p>
              Deel deze link uitsluitend met de hierboven genoemde gebruiker.
              Eerdere activatielinks voor deze klant zijn ingetrokken.
            </p>
            <Button
              onClick={() => {
                setActivation(null);
                setTarget(null);
              }}
            >
              Sluiten
            </Button>
          </>
        ) : (
          <>
            {action === "role" ? (
              <label className="wi-field">
                Nieuwe rol
                <select
                  value={role}
                  onChange={(event) =>
                    setRole(
                      event.target.value as "tenant_admin" | "tenant_user",
                    )
                  }
                >
                  <option value="tenant_user">Medewerker</option>
                  <option value="tenant_admin">Klantbeheerder</option>
                </select>
                <small>
                  Huidige rol:{" "}
                  {target?.role === "tenant_admin"
                    ? "Klantbeheerder"
                    : target?.role}
                </small>
              </label>
            ) : (
              <p>
                {action === "revoke"
                  ? "De toegang tot deze klant wordt ingetrokken. Inspecties en historie blijven bewaard. Andere organisaties van dit account worden niet gewijzigd."
                  : action === "activate"
                    ? "Dit herstelt alleen een bestaand account met een al ingesteld wachtwoord. Een nieuwe gebruiker moet eerst zelf een wachtwoord instellen. Activering van het account geldt ook voor andere bestaande lidmaatschappen."
                    : action === "link"
                      ? "Maak een tijdelijke activatielink van 48 uur. Eerdere links voor deze klant vervallen. Er wordt geen e-mail verstuurd."
                      : "De uitnodiging wordt uitsluitend naar het hierboven getoonde adres verstuurd. De status verandert pas na bevestiging van de maildienst."}
              </p>
            )}
            <ReasonField value={reason} onChange={setReason} />
            <div className="customer-actions">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setTarget(null)}
              >
                Annuleren
              </Button>
              <Button
                variant={action === "revoke" ? "danger" : "primary"}
                disabled={busy || reason.trim().length < 3}
                onClick={() => void save()}
              >
                {busy ? "Verwerken…" : userActionTitle[action]}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}

const profileSections: Array<{
  title: string;
  fields: Array<[string, string]>;
}> = [
  {
    title: "Bedrijf en contact",
    fields: [
      ["company_name", "Bedrijfsnaam"],
      ["trade_name", "Handelsnaam"],
      ["contact_person", "Contactpersoon"],
      ["company_email", "E-mailadres"],
      ["phone", "Telefoon"],
      ["website", "Website"],
    ],
  },
  {
    title: "Factuurgegevens",
    fields: [
      ["address_line_1", "Adres"],
      ["address_line_2", "Adres aanvulling"],
      ["postal_code", "Postcode"],
      ["city", "Plaats"],
      ["country", "Land"],
      ["billing_email", "Factuuradres e-mail"],
      ["administration_email", "Administratie e-mail"],
      ["chamber_of_commerce", "KvK-nummer"],
      ["vat_number", "Btw-nummer"],
      ["iban", "IBAN"],
      ["bic", "BIC"],
    ],
  },
  {
    title: "WKA en aanvullende administratie",
    fields: [
      ["g_account", "G-rekening"],
      ["payroll_tax_number", "Loonheffingennummer"],
      ["sbi_code", "SBI-code"],
      ["cao_sector", "Sector / cao"],
      ["insurance_details", "Verzekeringen"],
      ["certification_details", "Certificeringen"],
      ["wka_status", "Geregistreerde WKA-status"],
      ["wka_notes", "WKA-notities"],
    ],
  },
];
export function CustomerProfile({
  dossier,
  onRefresh,
}: {
  dossier: CustomerDossier;
  onRefresh: Refresh;
}) {
  const [values, setValues] = useState(dossier.profile);
  const [revision, setRevision] = useState(dossier.customer.revision);
  const [conflicts, setConflicts] = useState(dossier.profile_conflicts);
  const [confirmed, setConfirmed] = useState(false);
  const [latest, setLatest] = useState<CustomerDossier | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await updateCustomerProfile(
        dossier.customer.id,
        values,
        {
          reason,
          expected_revision: revision,
        },
        confirmed,
      );
      setRevision(saved.customer.revision);
      setValues(saved.profile);
      setConflicts(saved.profile_conflicts);
      setConfirmed(false);
      setLatest(null);
      setMessage("Bedrijfsgegevens opgeslagen.");
      setReason("");
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function compareLatest() {
    setBusy(true);
    try {
      setLatest(await getCustomer(dossier.customer.id));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  const fieldLabel = (key: string) =>
    profileSections
      .flatMap((section) => section.fields)
      .find(([field]) => field === key)?.[1] || key;
  return (
    <form className="customer-profile" onSubmit={(event) => void save(event)}>
      <h2>Bedrijfsgegevens</h2>
      <Notice error={error} message={message} />
      {error && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => void compareLatest()}
        >
          Actuele gegevens ophalen en vergelijken
        </Button>
      )}
      {latest && (
        <section className="wi-panel customer-panel-body">
          <h3>Vergelijk vóór opnieuw opslaan</h3>
          <div className="customer-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>Veld</th>
                  <th>Nu opgeslagen</th>
                  <th>Uw formulier</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(values)
                  .filter(([field, value]) => value !== latest.profile[field])
                  .map(([field, value]) => (
                    <tr key={field}>
                      <th>{fieldLabel(field)}</th>
                      <td>{latest.profile[field] ?? "Niet ingevuld"}</td>
                      <td>{value ?? "Niet ingevuld"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p>
            Bevestig de getoonde verschillen om dit formulier opnieuw aan te
            bieden. U kunt de waarden eerst nog aanpassen.
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setRevision(latest.customer.revision);
              setConflicts(latest.profile_conflicts);
              setConfirmed(false);
              setLatest(null);
              setError(null);
            }}
          >
            Vergelijking gecontroleerd
          </Button>
        </section>
      )}
      {conflicts?.length > 0 && (
        <section className="wi-panel customer-panel-body">
          <h3>Controleer samengevoegde bedrijfsgegevens</h3>
          <p>
            Het klantprofiel is leidend. Deze eerdere organisatiegegevens weken
            daarvan af en zijn voor controle bewaard.
          </p>
          <div className="customer-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>Veld</th>
                  <th>Klantprofiel</th>
                  <th>Eerdere organisatiegegevens</th>
                </tr>
              </thead>
              <tbody>
                {conflicts.map((item) => (
                  <tr key={item.field}>
                    <th>{fieldLabel(item.field)}</th>
                    <td>{item.profile_value ?? "Niet ingevuld"}</td>
                    <td>{item.legacy_value ?? "Niet ingevuld"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="customer-checkbox">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />{" "}
            Ik heb de verschillen gecontroleerd. De waarden in dit formulier
            zijn de juiste bedrijfsgegevens.
          </label>
        </section>
      )}
      {profileSections.map((section, index) => (
        <details key={section.title} open={index === 0}>
          <summary>{section.title}</summary>
          {index === 2 && (
            <p className="customer-subtle">
              Geregistreerde informatie; deze status is geen automatische
              beoordeling van verplichtingen.
            </p>
          )}
          <div className="customer-form-grid">
            {section.fields.map(([key, label]) => (
              <label className="wi-field" key={key}>
                {label}
                {key.endsWith("notes") || key.endsWith("details") ? (
                  <textarea
                    rows={3}
                    value={values[key] || ""}
                    maxLength={4000}
                    onChange={(event) =>
                      setValues({ ...values, [key]: event.target.value })
                    }
                  />
                ) : (
                  <Input
                    value={values[key] || ""}
                    maxLength={255}
                    onChange={(event) =>
                      setValues({ ...values, [key]: event.target.value })
                    }
                  />
                )}
              </label>
            ))}
          </div>
        </details>
      ))}
      <section className="wi-panel customer-panel-body">
        <ReasonField value={reason} onChange={setReason} />
        <div className="customer-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setValues(dossier.profile);
              setRevision(dossier.customer.revision);
              setConflicts(dossier.profile_conflicts);
              setConfirmed(false);
              setLatest(null);
              setReason("");
            }}
          >
            Wijzigingen terugzetten
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              reason.trim().length < 3 ||
              !!latest ||
              (!!conflicts?.length && !confirmed)
            }
          >
            {busy ? "Opslaan…" : "Gegevens opslaan"}
          </Button>
        </div>
      </section>
    </form>
  );
}

export function CustomerProjects({ customer }: { customer: Customer }) {
  const result = useQuery({
    queryKey: ["customer-projects", customer.id],
    queryFn: () => getCustomerProjects(customer.id),
  });
  return (
    <section className="wi-panel customer-panel-body">
      <h2>Projecten van {customer.name}</h2>
      <State
        loading={result.isPending}
        error={result.error}
        onRetry={() => void result.refetch()}
      >
        {result.data && (
          <>
            <div className="customer-table-wrap">
              <table className="wi-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Opdrachtgever</th>
                    <th>EXC</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.items.map((project) => (
                    <tr key={project.id}>
                      <td>
                        {project.project_number || project.name || project.id}
                      </td>
                      <td>{project.client_name || "Niet beschikbaar"}</td>
                      <td>{project.exc_class ?? "Niet vastgelegd"}</td>
                      <td>{project.status || "Niet beschikbaar"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!result.data.items.length && (
              <p>Deze klant heeft nog geen projecten.</p>
            )}
            <p>
              Open Ondersteuning om het werk van deze klant met een tijdelijke,
              geregistreerde sessie te bekijken.
            </p>
            <Link className="customer-link" to="?tab=support">
              Ondersteuning openen
            </Link>
          </>
        )}
      </State>
    </section>
  );
}
export function CustomerMail({ customer }: { customer: Customer }) {
  const result = useQuery({
    queryKey: ["customer-mail", customer.id],
    queryFn: () => getCustomerMail(customer.id),
  });
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>Mailstatus</h2>
        <Button variant="secondary" onClick={() => void result.refetch()}>
          Opnieuw controleren
        </Button>
      </div>
      <State
        loading={result.isPending}
        error={result.error}
        onRetry={() => void result.refetch()}
      >
        {result.data && (
          <>
            <dl className="customer-summary">
              <div>
                <dt>Maildienst</dt>
                <dd>{result.data.runtime.provider || "Niet beschikbaar"}</dd>
              </div>
              <div>
                <dt>Configuratie</dt>
                <dd>
                  {result.data.runtime.configured === true
                    ? "Geconfigureerd"
                    : result.data.runtime.configured === false
                      ? "Niet geconfigureerd"
                      : "Niet vastgesteld"}
                </dd>
              </div>
              <div>
                <dt>Laatst gecontroleerd</dt>
                <dd>{date(result.data.checked_at, true)}</dd>
              </div>
            </dl>
            <p>
              Een configuratiebevestiging bewijst geen aflevering. Bij iedere
              uitnodiging staat het bevestigde verzendresultaat.
            </p>
            <Link to="?tab=users" className="customer-link">
              Uitnodigingen bekijken
            </Link>
          </>
        )}
      </State>
    </section>
  );
}
export function CustomerSupport({
  customer,
  onRefresh,
}: {
  customer: Customer;
  onRefresh: Refresh;
}) {
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const support = useSupportSessionStore();
  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await startSupportSession(customer.id, {
        reason,
        duration_minutes: duration,
        expected_revision: customer.revision,
      });
      await onRefresh();
      await cache.cancelQueries();
      cache.clear();
      support.start(result.session);
      navigate("/dashboard");
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wi-panel customer-panel-body">
      <h2>Ondersteuning</h2>
      <Notice error={error} />
      <div className="customer-alert">
        {customer.name} · tijdelijke toegang · alleen lezen
      </div>
      <p>
        Je bekijkt de werkruimte van deze klant. Wijzigingen zijn geblokkeerd en
        bekeken gegevens worden geregistreerd. De klantnaam, eindtijd en
        stopactie blijven zichtbaar.
      </p>
      <ReasonField value={reason} onChange={setReason} />
      <label className="wi-field">
        Duur
        <select
          value={duration}
          onChange={(event) => setDuration(Number(event.target.value))}
        >
          <option value={15}>15 minuten</option>
          <option value={30}>30 minuten</option>
        </select>
      </label>
      <div className="customer-actions">
        <Button
          disabled={busy || reason.trim().length < 3 || !!support.session}
          onClick={() => void start()}
        >
          {busy
            ? "Sessiestart registreren…"
            : support.session
              ? "Er is al een ondersteuningssessie actief"
              : "Ondersteuning starten"}
        </Button>
      </div>
    </section>
  );
}
