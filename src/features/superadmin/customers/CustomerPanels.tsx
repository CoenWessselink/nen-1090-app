import { t, useLanguage } from '@/i18n';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, Link, useBlocker } from "react-router-dom";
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
  invitationDeliveryMessage,
  type Customer,
  type CustomerDossier,
  type CustomerUser,
  type CustomerRole,
  customerRoles,
} from "@/api/superadminCustomers";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { useSupportSessionStore } from "./supportSessionStore";
import { Notice, ReasonField, State, date } from "./customer-ui";
import {
  compareProfile,
  mergeProfile,
  profileChanges,
  type ProfileChoice,
} from "./customerProfileModel";

import { companyRoleLabel } from "@/features/management/companyManagementApi";

function roleLabel(role: string) {
  return role === "tenant_admin" ? t("Klantbeheerder") : companyRoleLabel(role);
}

function roleHelp(role: CustomerRole) {
  if (role === "inspector") return t("Registreert inspecties, zonder dossierbeoordeling of vrijgave.");
  if (role === "welding_coordinator") return t("Registreert inspecties en mag dossiers beoordelen en vrijgeven.");
  if (role === "viewer") return t("Leest projecten en documenten van dit bedrijf zonder ze te wijzigen.");
  return role === "tenant_admin"
    ? t("Beheert de eigen organisatie, gebruikers en werkzaamheden.")
    : t("Werkt in de projecten van deze organisatie.");
}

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
  useLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CustomerRole>(
    "tenant_user",
  );
  const [send, setSend] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const submitLock = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitLock.current || done) return;
    submitLock.current = true;
    setBusy(true);
    setError(null);
    let added = false;
    try {
      const result = await addCustomerUser(dossier.customer.id, {
        name,
        email,
        role,
        reason,
        expected_revision: dossier.customer.revision,
      });
      added = true;
      setDone(true);
      setMessage(t("Gebruiker toegevoegd. De uitnodiging is nog niet verstuurd."));
      if (send) {
        const delivery = await sendCustomerInvitation(
          dossier.customer.id,
          result.invitation_id,
          { reason, expected_revision: result.revision },
        );
        setMessage(
          t("Gebruiker toegevoegd. {value0}", { value0: invitationDeliveryMessage(delivery) }),
        );
      }
    } catch (failure) {
      setError(failure);
      if (added)
        setMessage(t("Gebruiker toegevoegd; verzending is niet bevestigd. Volg dit op in de gebruikerslijst."));
    } finally {
      if (added) {
        try {
          await onRefresh();
        } catch (failure) {
          setError((previous) => previous ?? failure);
        }
      }
      setBusy(false);
      submitLock.current = false;
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={t("Gebruiker toevoegen · {value0}", { value0: dossier.customer.name })}
    >
      <Notice error={error} message={message} />
      {done ? (
        <Button onClick={onClose}>{t("Terug naar klantdossier")}</Button>
      ) : (
        <form onSubmit={(event) => void submit(event)}>
          <div className="customer-form-grid">
            <label className="wi-field">{t("Naam")}<Input
                autoFocus
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="wi-field">{t("E-mailadres")}<Input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="wi-field full">{t("Rol")}<select
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as CustomerRole)
                }
              >
                {customerRoles.map(value => <option key={value} value={value}>{roleLabel(value)}</option>)}
              </select>
              <small>{roleHelp(role)}</small>
            </label>
          </div>
          <ReasonField value={reason} onChange={setReason} />
          <label className="customer-checkbox">
            <input
              type="checkbox"
              checked={send}
              onChange={(event) => setSend(event.target.checked)}
            />{" "}{t("Uitnodiging na toevoegen versturen")}</label>
          <div className="customer-actions">
            <Button
              variant="secondary"
              type="button"
              disabled={busy}
              onClick={onClose}
            >{t("Annuleren")}</Button>
            <Button type="submit" disabled={busy || reason.trim().length < 3}>
              {busy ? t("Toevoegen…") : t("Gebruiker toevoegen")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

type UserAction = "send" | "role" | "revoke" | "link" | "activate";
const userActionTitle: Record<UserAction, string> = {
  get send() { return t("Uitnodiging versturen"); },
  get role() { return t("Rol wijzigen"); },
  get revoke() { return t("Toegang intrekken"); },
  get link() { return t("Activatielink maken"); },
  get activate() { return t("Bestaand account activeren"); },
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
  useLanguage();
  const [target, setTarget] = useState<CustomerUser | null>(null);
  const [action, setAction] = useState<UserAction>("send");
  const [role, setRole] = useState<CustomerRole>(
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
    setRole(customerRoles.find(value => value === user.role) ?? "viewer");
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
          invitationDeliveryMessage(result),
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
          t("Het bestaande account is geactiveerd. De klantrol is behouden."),
        );
      } else {
        await changeCustomerUser(dossier.customer.id, target.id, {
          ...body,
          ...(action === "revoke" ? { revoke: true } : { role }),
        });
        setMessage(t("Gebruikerstoegang bijgewerkt."));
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
        <h2>{t("Gebruikers")}</h2>
        <Button onClick={onInvite}>{t("Voeg gebruiker toe")}</Button>
      </div>
      <Notice message={message} />
      <div className="customer-table-wrap">
        <table className="wi-table">
          <thead>
            <tr>
              <th>{t("Naam / e-mail")}</th>
              <th>{t("Rol")}</th>
              <th>{t("Toegang")}</th>
              <th>{t("Uitnodiging")}</th>
              <th>{t("Actie")}</th>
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
                  {roleLabel(user.role)}
                </td>
                <td>
                  <Badge tone={user.is_active ? "success" : "neutral"}>
                    {user.is_active ? t("Actief") : t("Nog niet geactiveerd")}
                  </Badge>
                </td>
                <td>
                  {invitationStatusLabel(user.invitation_status)}
                  {user.invitation_expires_at && (
                    <small className="customer-subtle">
                      {" "}{t("· geldig tot ")}{date(user.invitation_expires_at, true)}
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
                    <summary>{t("Acties")}</summary>
                    {user.invitation_id &&
                      !["accepted", "revoked", "sending"].includes(
                        user.invitation_status,
                      ) && (
                        <Button
                          variant="ghost"
                          onClick={() => open(user, "send")}
                        >
                          {user.invitation_status === "sent"
                            ? t("Opnieuw versturen")
                            : t("Uitnodiging versturen")}
                        </Button>
                      )}
                    {!user.is_active && (
                      <>
                        <Button
                          variant="ghost"
                          onClick={() => open(user, "link")}
                        >{t("Activatielink maken")}</Button>
                        <Button
                          variant="ghost"
                          onClick={() => open(user, "activate")}
                        >{t("Bestaand account activeren")}</Button>
                      </>
                    )}
                    <Button variant="ghost" onClick={() => open(user, "role")}>{t("Rol wijzigen")}</Button>
                    <Button
                      variant="ghost"
                      onClick={() => open(user, "revoke")}
                    >{t("Toegang intrekken")}</Button>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dossier.users.length === 0 && (
        <p>{t("Er zijn nog geen gebruikers gekoppeld.")}</p>
      )}
      <p className="customer-subtle">{t("Deze rollen gelden binnen ")}{dossier.customer.name}{t(". Platformrechten worden afzonderlijk beheerd.")}</p>
      <Modal
        open={!!target}
        onClose={() => {
          if (!busy) {
            setTarget(null);
            setActivation(null);
          }
        }}
        title={t("{value0} · {value1}", { value0: userActionTitle[action], value1: dossier.customer.name })}
      >
        <Notice error={error} />
        <p>
          <strong>{target?.name || target?.email}</strong> · {target?.email}
        </p>
        {activation ? (
          <>
            <div className="customer-alert">{t("De link is aangemaakt en geldig tot")}{" "}
              {date(activation.expires_at, true)}{t(". Er is geen e-mail verstuurd.")}</div>
            <label className="wi-field">{t("Activatielink")}<Input
                readOnly
                value={activation.activation_link}
                onFocus={(event) => event.target.select()}
              />
            </label>
            <p>{t("Deel deze link uitsluitend met de hierboven genoemde gebruiker. Eerdere activatielinks voor deze klant zijn ingetrokken.")}</p>
            <Button
              onClick={() => {
                setActivation(null);
                setTarget(null);
              }}
            >{t("Sluiten")}</Button>
          </>
        ) : (
          <>
            {action === "role" ? (
              <label className="wi-field">{t("Nieuwe rol")}<select
                  value={role}
                  onChange={(event) =>
                    setRole(
                      event.target.value as CustomerRole,
                    )
                  }
                >
                  {customerRoles.map(value => <option key={value} value={value}>{roleLabel(value)}</option>)}
                </select>
                <small>{t("Huidige rol:")} {roleLabel(target?.role || "")}</small>
                <small>{roleHelp(role)}</small>
              </label>
            ) : (
              <p>
                {action === "revoke"
                  ? t("De toegang tot deze klant wordt ingetrokken. Inspecties en historie blijven bewaard. Andere organisaties van dit account worden niet gewijzigd.")
                  : action === "activate"
                    ? t("Dit herstelt alleen een bestaand account met een al ingesteld wachtwoord. Een nieuwe gebruiker moet eerst zelf een wachtwoord instellen. Activering van het account geldt ook voor andere bestaande lidmaatschappen.")
                    : action === "link"
                      ? t("Maak een tijdelijke activatielink van 48 uur. Eerdere links voor deze klant vervallen. Er wordt geen e-mail verstuurd.")
                      : t("De uitnodiging wordt uitsluitend naar het hierboven getoonde adres verstuurd. De status verandert pas na bevestiging van de maildienst.")}
              </p>
            )}
            <ReasonField value={reason} onChange={setReason} />
            <div className="customer-actions">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setTarget(null)}
              >{t("Annuleren")}</Button>
              <Button
                variant={action === "revoke" ? "danger" : "primary"}
                disabled={busy || reason.trim().length < 3}
                onClick={() => void save()}
              >
                {busy ? t("Verwerken…") : userActionTitle[action]}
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
    get title() { return t("Bedrijf en contact"); },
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
    get title() { return t("Factuurgegevens"); },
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
    get title() { return t("WKA en aanvullende administratie"); },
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
  useLanguage();
  const [values, setValues] = useState(dossier.profile);
  const [base, setBase] = useState(dossier.profile);
  const [revision, setRevision] = useState(dossier.customer.revision);
  const [conflicts, setConflicts] = useState(dossier.profile_conflicts);
  const [confirmed, setConfirmed] = useState(false);
  const [latest, setLatest] = useState<CustomerDossier | null>(null);
  const [choices, setChoices] = useState<Record<string, ProfileChoice>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  const saveLock = useRef(false);
  const changes = profileChanges(base, values);
  const dirty = Object.keys(changes).length > 0 || reason.length > 0 || confirmed;
  const comparison = latest ? compareProfile(base, values, latest.profile) : [];
  const unresolved = comparison.some((entry) => entry.conflict && !choices[entry.field]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (dirty || busy) &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  useEffect(() => {
    if (!dirty && !busy) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  function changeValue(field: string, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setMessage("");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saveLock.current || latest) return;
    saveLock.current = true;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      const saved = await updateCustomerProfile(
        dossier.customer.id,
        changes,
        {
          reason,
          expected_revision: revision,
        },
        confirmed,
      );
      setRevision(saved.customer.revision);
      setValues(saved.profile);
      setBase(saved.profile);
      setConflicts(saved.profile_conflicts);
      setConfirmed(false);
      setLatest(null);
      setMessage(t("Bedrijfsgegevens opgeslagen."));
      setReason("");
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
      saveLock.current = false;
    }
  }
  async function compareLatest() {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    try {
      setLatest(await getCustomer(dossier.customer.id));
      setChoices({});
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
      saveLock.current = false;
    }
  }
  const fieldLabel = (key: string) =>
    profileSections
      .flatMap((section) => section.fields)
      .find(([field]) => field === key)?.[1] || key;
  return (
    <form className="customer-profile" onSubmit={(event) => void save(event)}>
      <h2>{t("Bedrijfsgegevens")}</h2>
      <Notice error={error} message={message} />
      {dirty && <p className="customer-subtle" role="status">{t("Niet-opgeslagen wijzigingen.")}</p>}
      {error && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => void compareLatest()}
        >{t("Actuele gegevens ophalen en vergelijken")}</Button>
      )}
      {latest && (
        <section className="wi-panel customer-panel-body">
          <h3>{t("Vergelijk vóór opnieuw opslaan")}</h3>
          <div className="customer-table-wrap customer-profile-comparison">
            <table className="wi-table">
              <thead>
                <tr>
                  <th scope="col">{t("Veld")}</th>
                  <th scope="col">{t("Nu opgeslagen")}</th>
                  <th scope="col">{t("Uw formulier")}</th>
                  <th scope="col">{t("Te bewaren")}</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((entry) => (
                    <tr key={entry.field}>
                      <th scope="row">{fieldLabel(entry.field)}</th>
                      <td data-label={t("Nu opgeslagen")}>{entry.saved ?? t("Niet ingevuld")}</td>
                      <td data-label={t("Uw formulier")}>{entry.local ?? t("Niet ingevuld")}</td>
                      <td data-label={t("Te bewaren")}>
                        {entry.conflict ? (
                          <label className="wi-field">
                            <span className="sr-only">{t("Te bewaren waarde voor ")}{fieldLabel(entry.field)}</span>
                            <select
                              value={choices[entry.field] || ""}
                              onChange={(event) => setChoices((previous) => ({
                                ...previous,
                                [entry.field]: event.target.value as ProfileChoice,
                              }))}
                            >
                              <option value="">{t("Kies een waarde")}</option>
                              <option value="server">{t("Nu opgeslagen")}</option>
                              <option value="local">{t("Mijn formulier")}</option>
                            </select>
                          </label>
                        ) : entry.changedLocally && entry.local !== entry.saved
                          ? t("Mijn wijziging behouden")
                          : t("Opgeslagen waarde behouden")}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p>{t("Nieuwe opgeslagen gegevens blijven behouden. Kies bij ieder gelijktijdig gewijzigd veld welke waarde juist is. Na bevestigen kun je het samengevoegde formulier nog aanpassen voordat je opslaat.")}</p>
          <Button
            type="button"
            variant="secondary"
            disabled={unresolved || busy}
            onClick={() => {
              setValues(mergeProfile(base, values, latest.profile, choices));
              setBase(latest.profile);
              setRevision(latest.customer.revision);
              setConflicts(latest.profile_conflicts);
              setConfirmed(false);
              setLatest(null);
              setChoices({});
              setError(null);
            }}
          >{t("Vergelijking gecontroleerd")}</Button>
        </section>
      )}
      {conflicts?.length > 0 && (
        <section className="wi-panel customer-panel-body">
          <h3>{t("Controleer samengevoegde bedrijfsgegevens")}</h3>
          <p>{t("Het klantprofiel is leidend. Deze eerdere organisatiegegevens weken daarvan af en zijn voor controle bewaard.")}</p>
          <div className="customer-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>{t("Veld")}</th>
                  <th>{t("Klantprofiel")}</th>
                  <th>{t("Eerdere organisatiegegevens")}</th>
                </tr>
              </thead>
              <tbody>
                {conflicts.map((item) => (
                  <tr key={item.field}>
                    <th>{fieldLabel(item.field)}</th>
                    <td>{item.profile_value ?? t("Niet ingevuld")}</td>
                    <td>{item.legacy_value ?? t("Niet ingevuld")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="customer-checkbox">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !!latest}
              onChange={(event) => setConfirmed(event.target.checked)}
            />{" "}{t("Ik heb de verschillen gecontroleerd. De waarden in dit formulier zijn de juiste bedrijfsgegevens.")}</label>
        </section>
      )}
      {profileSections.map((section, index) => (
        <details key={section.title} open={index === 0}>
          <summary>{section.title}</summary>
          {index === 2 && (
            <p className="customer-subtle">{t("Geregistreerde informatie; deze status is geen automatische beoordeling van verplichtingen.")}</p>
          )}
          <div className="customer-form-grid">
            {section.fields.map(([key, label]) => (
              <label className="wi-field" key={key}>
                {t(label)}
                {key.endsWith("notes") || key.endsWith("details") ? (
                  <textarea
                    rows={3}
                    value={values[key] || ""}
                    maxLength={4000}
                    disabled={busy || !!latest}
                    onChange={(event) => changeValue(key, event.target.value)}
                  />
                ) : (
                  <Input
                    value={values[key] || ""}
                    maxLength={255}
                    disabled={busy || !!latest}
                    onChange={(event) => changeValue(key, event.target.value)}
                  />
                )}
              </label>
            ))}
          </div>
        </details>
      ))}
      <section className="wi-panel customer-panel-body">
        <ReasonField value={reason} disabled={busy} onChange={(value) => {
          setReason(value);
          setMessage("");
        }} />
        <div className="customer-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              const server = latest && latest.customer.revision > dossier.customer.revision
                ? latest
                : dossier;
              if (server.customer.revision > revision) {
                setValues(server.profile);
                setBase(server.profile);
                setRevision(server.customer.revision);
                setConflicts(server.profile_conflicts);
              } else {
                // A failed refresh can leave the query cache older than the
                // server-confirmed save already held by this form.
                setValues(base);
              }
              setConfirmed(false);
              setLatest(null);
              setChoices({});
              setReason("");
              setError(null);
              setMessage("");
            }}
          >{t("Wijzigingen terugzetten")}</Button>
          <Button
            type="submit"
            disabled={
              busy ||
              reason.trim().length < 3 ||
              !!latest ||
              (!!conflicts?.length && !confirmed)
            }
          >
            {busy ? t("Opslaan…") : t("Gegevens opslaan")}
          </Button>
        </div>
      </section>
      <ConfirmDialog
        open={blocker.state === "blocked"}
        title={t("Niet-opgeslagen bedrijfsgegevens")}
        description={busy
          ? t("De gegevens worden verwerkt. Wacht tot deze actie is afgerond.")
          : t("Je hebt wijzigingen die nog niet zijn opgeslagen. Wil je dit formulier verlaten?")}
        confirmLabel={t("Verlaten zonder opslaan")}
        cancelLabel={t("Verder bewerken")}
        danger
        onConfirm={() => {
          if (busy) throw new Error(t("Wacht tot de lopende actie is afgerond."));
          if (blocker.state === "blocked") blocker.proceed();
        }}
        onClose={() => {
          if (blocker.state === "blocked") blocker.reset();
        }}
      />
    </form>
  );
}

export function CustomerProjects({ customer }: { customer: Customer }) {
  useLanguage();
  const result = useQuery({
    queryKey: ["customer-projects", customer.id],
    queryFn: () => getCustomerProjects(customer.id),
  });
  return (
    <section className="wi-panel customer-panel-body">
      <h2>{t("Projecten van ")}{customer.name}</h2>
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
                    <th>{t("Project")}</th>
                    <th>{t("Opdrachtgever")}</th>
                    <th>{t("EXC")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.items.map((project) => (
                    <tr key={project.id}>
                      <td>
                        {project.project_number || project.name || project.id}
                      </td>
                      <td>{project.client_name || t("Niet beschikbaar")}</td>
                      <td>{project.exc_class ?? t("Niet vastgelegd")}</td>
                      <td>{project.status || t("Niet beschikbaar")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!result.data.items.length && (
              <p>{t("Deze klant heeft nog geen projecten.")}</p>
            )}
            <p>{t("Open Ondersteuning om het werk van deze klant met een tijdelijke, geregistreerde sessie te bekijken.")}</p>
            <Link className="customer-link" to="?tab=support">{t("Ondersteuning openen")}</Link>
          </>
        )}
      </State>
    </section>
  );
}
export function CustomerMail({ customer }: { customer: Customer }) {
  useLanguage();
  const result = useQuery({
    queryKey: ["customer-mail", customer.id],
    queryFn: () => getCustomerMail(customer.id),
  });
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>{t("Mailstatus")}</h2>
        <Button variant="secondary" onClick={() => void result.refetch()}>{t("Opnieuw controleren")}</Button>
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
                <dt>{t("Maildienst")}</dt>
                <dd>{result.data.runtime.provider || t("Niet beschikbaar")}</dd>
              </div>
              <div>
                <dt>{t("Configuratie")}</dt>
                <dd>
                  {result.data.runtime.configured === true
                    ? t("Geconfigureerd")
                    : result.data.runtime.configured === false
                      ? t("Niet geconfigureerd")
                      : t("Niet vastgesteld")}
                </dd>
              </div>
              <div>
                <dt>{t("Laatst gecontroleerd")}</dt>
                <dd>{date(result.data.checked_at, true)}</dd>
              </div>
            </dl>
            <p>{t("Een configuratiebevestiging bewijst geen aflevering. Bij iedere uitnodiging staat het bevestigde verzendresultaat.")}</p>
            <Link to="?tab=users" className="customer-link">{t("Uitnodigingen bekijken")}</Link>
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
  useLanguage();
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
      <h2>{t("Ondersteuning")}</h2>
      <Notice error={error} />
      <div className="customer-alert">
        {customer.name}{t(" · tijdelijke toegang · alleen lezen")}</div>
      <p>{t("Je bekijkt de werkruimte van deze klant. Wijzigingen zijn geblokkeerd en bekeken gegevens worden geregistreerd. De klantnaam, eindtijd en stopactie blijven zichtbaar.")}</p>
      <ReasonField value={reason} onChange={setReason} />
      <label className="wi-field">{t("Duur")}<select
          value={duration}
          onChange={(event) => setDuration(Number(event.target.value))}
        >
          <option value={15}>{t("15 minuten")}</option>
          <option value={30}>{t("30 minuten")}</option>
        </select>
      </label>
      <div className="customer-actions">
        <Button
          disabled={busy || reason.trim().length < 3 || !!support.session}
          onClick={() => void start()}
        >
          {busy
            ? t("Sessiestart registreren…")
            : support.session
              ? t("Er is al een ondersteuningssessie actief")
              : t("Ondersteuning starten")}
        </Button>
      </div>
    </section>
  );
}
