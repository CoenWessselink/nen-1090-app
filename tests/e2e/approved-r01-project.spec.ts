import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";

const API = process.env.PLAYWRIGHT_API_URL || "";
const fixtureId = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const loopback = (url: string) =>
  ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);

test.beforeAll(() => {
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== "1" ||
    !API ||
    !loopback(API) ||
    !loopback(process.env.PLAYWRIGHT_BASE_URL || "")
  ) {
    throw new Error(
      "Only explicit, disposable loopback E2E services may run these mutations.",
    );
  }
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("e2e-admin@example.com");
  // This account exists only in scripts/seed_quality_e2e.py's empty test database.
  await page.getByLabel("Wachtwoord", { exact: true }).fill("QualityOnly!2026");
  await page.getByRole("button", { name: "Inloggen", exact: true }).click();
  await expect(page.locator(".app-shell")).toBeVisible();
}

async function checkedJson(response: APIResponse) {
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

async function screenshot(page: Page, name: string) {
  const output = process.env.WELD_E2E_SCREENSHOTS;
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: join(output, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

function testPdf() {
  const stream =
    "BT /F1 14 Tf 40 170 Td (Disposable E2E evidence document) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 220] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let contents = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(contents));
    contents += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(contents);
  contents += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  contents += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  contents += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(contents);
}

test("project, weld, document, review and release retain one authoritative PostgreSQL source", async ({
  page,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);

  await test.step("create the project through two setup steps and continue directly to welds", async () => {
    await page.goto("/projecten/nieuw");
    await page
      .getByRole("textbox", { name: "Projectnummer", exact: true })
      .fill("E2E-FLOW-002");
    await page
      .getByRole("textbox", { name: "Projectnaam", exact: true })
      .fill("E2E volledige dossierflow");
    await page
      .getByRole("textbox", { name: "Opdrachtgever", exact: true })
      .fill("E2E opdrachtgever");
    await page.getByRole("button", { name: "Verder naar uitgangspunten", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Uitvoeringsklasse", exact: true })
      .selectOption("EXC2");
    await page
      .getByRole("combobox", { name: "Normsysteem", exact: true })
      .selectOption(fixtureId(400));
    await page
      .getByRole("combobox", { name: "Normprofiel", exact: true })
      .selectOption(fixtureId(401));
    await page
      .getByRole("combobox", { name: "Inspectietemplate", exact: true })
      .selectOption(fixtureId(402));
    await page.getByRole("textbox", { name: "Aanvaardingsniveau", exact: true }).fill("B");
    await page
      .getByRole("combobox", { name: "Standaard WPS", exact: true })
      .selectOption(fixtureId(500));
    await page
      .getByRole("combobox", { name: "Standaard materiaal", exact: true })
      .selectOption(fixtureId(501));
    await page
      .getByRole("combobox", { name: "Standaard lasser", exact: true })
      .selectOption(fixtureId(502));
    const saved = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith("/projects") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Opslaan en naar lassen", exact: true })
      .click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
    expect(response.request().headers()["idempotency-key"]).toBeTruthy();
    await expect(page).toHaveURL(/\/projecten\/[a-f0-9-]+\/lassen$/);
  });
  const projectId = new URL(page.url()).pathname.split("/")[2];
  const project = await checkedJson(
    await page.request.get(`${API}/projects/${projectId}`),
  );
  expect(project.name).toBe("E2E volledige dossierflow");
  expect(project.acceptance_class).toBe("B");
  const selection = await checkedJson(
    await page.request.get(`${API}/projects/${projectId}/norm-selection`),
  );
  expect(selection.item.norm_profile_id).toBe(fixtureId(401));

  await test.step("create an uninspected weld with the explicitly selected template", async () => {
    await page.goto(`/projecten/${projectId}/lassen/nieuw`);
    await page
      .getByRole("textbox", { name: "Lasnummer *", exact: true })
      .fill("E2E-L002");
    await page.getByText("Uitgangspunten voor deze las bekijken of wijzigen", { exact: true }).click();
    await expect(
      page.getByRole("combobox", { name: "Inspectietemplate", exact: true }),
    ).toHaveValue(fixtureId(402));
    await page.getByLabel("Lasdatum", { exact: false }).fill("2026-11-30");
    const saved = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith(
          `/projects/${projectId}/welds`,
        ) && response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Opslaan en controleren", exact: true })
      .click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
    const payload = response.request().postDataJSON();
    expect(payload.status).toBe("niet_gecontroleerd");
    expect(payload.welded_at).toBe("2026-11-30");
    expect(payload).not.toHaveProperty("inspected_at");
    await expect(page).toHaveURL(/\/lassen\/[a-f0-9-]+\/inspectie$/);
  });
  const weldId = new URL(page.url()).pathname.split("/")[4];
  const inspectionPath = `${API}/projects/${projectId}/welds/${weldId}/inspection`;
  const untouched = await checkedJson(await page.request.get(inspectionPath));
  expect(untouched.persisted).toBe(false);
  expect(untouched.revision).toBeNull();
  expect(untouched.checks).toHaveLength(2);
  expect(
    untouched.checks.every(
      (item: { status: string }) => item.status === "niet_gecontroleerd",
    ),
  ).toBe(true);

  await test.step("save each inspection criterion and reopen server evidence", async () => {
    await expect(
      page.getByRole("button", { name: "Niet gecontroleerd", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Conform", exact: true }).click();
    await page
      .getByRole("button", { name: "Volgende controle", exact: true })
      .click();
    await page.getByRole("button", { name: "Conform", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Algemene opmerkingen", exact: true })
      .fill("E2E inspectie met twee expliciet beoordeelde controlepunten.");
    const saved = page.waitForResponse(
      (response) =>
        response.url() === inspectionPath &&
        response.request().method() === "PUT",
    );
    await page
      .getByRole("button", { name: "Tussentijds opslaan", exact: true })
      .click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
    const inspection = await response.json();
    expect(inspection.persisted).toBe(true);
    expect(inspection.overall_status).toBe("conform");
    expect(inspection.revision).toMatch(/^[a-f0-9]{64}$/);
    expect(
      inspection.checks.every(
        (item: { checked_by: string; checked_at: string }) =>
          item.checked_by && item.checked_at,
      ),
    ).toBe(true);
    await page.reload();
    await expect(
      page.getByRole("textbox", { name: "Algemene opmerkingen", exact: true }),
    ).toHaveValue(
      "E2E inspectie met twee expliciet beoordeelde controlepunten.",
    );
  });

  let documentId = "";
  await test.step("upload, list, preview and download the exact project PDF", async () => {
    await page.goto(`/projecten/${projectId}/documenten`);
    await page
      .getByRole("combobox", { name: "Documenttype", exact: true })
      .selectOption("drawing");
    await page.getByLabel(/Bestanden toevoegen/).setInputFiles({
      name: "e2e-projecttekening.pdf",
      mimeType: "application/pdf",
      buffer: testPdf(),
    });
    await page
      .getByRole("button", {
        name: "Geselecteerde bestanden uploaden",
        exact: true,
      })
      .click();
    await expect(
      page.getByText("Alle geselecteerde documenten zijn opgeslagen.", {
        exact: true,
      }),
    ).toBeVisible();
    const documentLink = page.getByRole("link", {
      name: "e2e-projecttekening.pdf",
      exact: true,
    });
    await expect(documentLink).toBeVisible();
    documentId = (await documentLink.getAttribute("href"))!.split("/")[4];
    await documentLink.click();
    await expect(
      page.getByRole("heading", {
        name: "e2e-projecttekening.pdf",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Downloaden", exact: true }),
    ).toBeEnabled();
    const download = await page.request.get(
      `${API}/documents/${documentId}/download`,
    );
    expect(download.ok(), await download.text()).toBe(true);
    expect(await download.body()).toEqual(testPdf());
    await screenshot(page, "real-project-document");
  });

  const reviewPath = `${API}/projects/${projectId}/ce/review`;
  await test.step("document presence cannot bypass dossier blockers", async () => {
    const state = await checkedJson(await page.request.get(reviewPath));
    expect(state.status).toBe("draft");
    expect(state.blockers.length).toBeGreaterThan(0);
    expect(state.release).toBeNull();
    expect(state.can_release).toBe(false);
    await page.goto(`/projecten/${projectId}/ce-v2?tab=review`);
    await expect(
      page.getByRole("button", { name: "Formeel vrijgeven", exact: true }),
    ).toBeDisabled();
    await page
      .getByRole("textbox", {
        name: "Toelichting bij beoordeling",
        exact: true,
      })
      .fill("E2E: voeg de onderbouwing voor WPS, materiaal en lasser toe.");
    await expect(
      page.getByRole("button", { name: "Beoordeling goedkeuren", exact: true }),
    ).toBeDisabled();
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${projectId}/ce/reviews`) &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Aanvulling vragen", exact: true })
      .click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
    expect((await response.json()).status).toBe("changes_requested");
    await screenshot(page, "real-dossier-blocked");
  });

  await test.step("link project sources through the UI with actual supporting documents", async () => {
    // The already seeded master records receive explicit evidence through the
    // real API. Project selection is performed entirely in the browser.
    await page.goto(`/projecten/${projectId}/ce-v2`);
    for (const [title, scope, id, code] of [
      ["WPS / WPQR", "wps", fixtureId(500), "E2E-WPS-01"],
      ["Materialen", "material", fixtureId(501), "E2E-MAT-01"],
      ["Lassers", "welder", fixtureId(502), "E2E-LASSER-01"],
    ]) {
      await checkedJson(
        await page.request.post(`${API}/attachments/upload`, {
          multipart: {
            scope_type: scope,
            scope_id: id,
            kind: "document",
            file: {
              name: `e2e-${scope}-evidence.pdf`,
              mimeType: "application/pdf",
              buffer: testPdf(),
            },
          },
        }),
      );
      const section = page.locator("section.card").filter({
        has: page.getByRole("heading", { name: title, exact: true }),
      });
      await section
        .getByRole("button", { name: "Koppelingen beheren", exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: `${title} koppelen`,
        exact: true,
      });
      const row = dialog.getByRole("row").filter({ hasText: code });
      await expect(row).toBeVisible();
      const unlink = row.getByRole("button", {
        name: "Ontkoppelen",
        exact: true,
      });
      if (await unlink.count()) await unlink.click();
      await row.getByRole("button", { name: "Koppelen", exact: true }).click();
      await expect(row.getByText("Gekoppeld", { exact: true })).toBeVisible();
      if (scope === "wps") await screenshot(page, "real-dossier-source-links");
      await dialog.getByRole("button", { name: "Gereed", exact: true }).click();
    }
    const state = await checkedJson(await page.request.get(reviewPath));
    expect(state.blockers).toEqual([]);
    expect(state.report_basis).toEqual({ manufacturer: "E2E Testbedrijf", acceptance_level: "B" });
    expect(state.release).toBeNull();
    expect(state.can_release).toBe(false);
  });

  let releasedHash = "";
  await test.step("approve every section, then explicitly release the same source revision", async () => {
    await page.goto(`/projecten/${projectId}/ce-v2?tab=review`);
    await expect(
      page.getByText(/Er zijn geen open dossierpunten/),
    ).toBeVisible();
    const acknowledgements = page.locator(".wi-checkbox input[type=checkbox]");
    await expect(acknowledgements).toHaveCount(7);
    for (let index = 0; index < 7; index++)
      await acknowledgements.nth(index).check();
    await page
      .getByRole("textbox", {
        name: "Toelichting bij beoordeling",
        exact: true,
      })
      .fill("E2E: alle zeven dossieronderdelen inhoudelijk gecontroleerd.");
    const approved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${projectId}/ce/reviews`) &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Beoordeling goedkeuren", exact: true })
      .click();
    const approvalResponse = await approved;
    expect(approvalResponse.ok(), await approvalResponse.text()).toBe(true);
    const review = await approvalResponse.json();
    expect(review.status).toBe("approved");
    expect(review.latest_review.actor_name).toBe("E2E Beheerder");
    expect(review.release).toBeNull();
    await page
      .getByRole("button", { name: "Formeel vrijgeven", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Dossier formeel vrijgeven",
    });
    await expect(dialog.getByText("E2E Testbedrijf", { exact: true })).toBeVisible();
    await expect(dialog.getByText("B", { exact: true })).toBeVisible();
    await dialog
      .getByRole("textbox", { name: "Toelichting bij vrijgave", exact: true })
      .fill("E2E formele vrijgave van deze gecontroleerde bronversie.");
    const released = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${projectId}/ce/releases`) &&
        response.request().method() === "POST",
    );
    await dialog
      .getByRole("button", { name: "Vrijgave bevestigen", exact: true })
      .click();
    const releaseResponse = await released;
    expect(releaseResponse.ok(), await releaseResponse.text()).toBe(true);
    const state = await releaseResponse.json();
    expect(state.status).toBe("released");
    releasedHash = state.source_hash;
    expect(releasedHash).toMatch(/^[a-f0-9]{64}$/);
    expect(state.release.source_hash).toBe(releasedHash);
    expect(state.release.review_id).toBe(state.latest_review.id);
    expect(state.release.actor_name).toBe("E2E Beheerder");
    expect(state.release.released_at).toBeTruthy();
    await expect(
      page.getByRole("button", { name: "Vrijgave geregistreerd", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Vrijgave geregistreerd", exact: true }),
    ).toBeVisible();
    await screenshot(page, "real-dossier-released-desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    await screenshot(page, "real-dossier-released-mobile");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  await test.step("download the released report and verify the exact PDF served for this project", async () => {
    const [response, download] = await Promise.all([
      page.waitForResponse(
        (result) =>
          result.request().method() === "GET" &&
          new URL(result.url()).pathname ===
            `/api/v1/projects/${projectId}/exports/compliance/pdf`,
        { timeout: 60_000 },
      ),
      page.waitForEvent("download", { timeout: 60_000 }),
      page
        .getByRole("button", { name: "Definitief rapport downloaden", exact: true })
        .click(),
    ]);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^application\/pdf\b/i);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const finalPdf = await buffer(await download.createReadStream());
    expect(finalPdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(finalPdf.subarray(-32).toString().trimEnd()).toMatch(/%%EOF$/);
    // Chromium can discard a download response body before Playwright reads it.
    // Compare the actual saved bytes with the digest of this exact server response.
    const expectedDigest = response.headers()["x-report-sha256"];
    expect(expectedDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(createHash("sha256").update(finalPdf).digest("hex")).toBe(expectedDigest);
  });

  await test.step("history identifies the actor and source changes invalidate the current release", async () => {
    await page.goto(`/projecten/${projectId}/historie`);
    await expect(
      page.getByRole("heading", { name: "Projecthistorie", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("dossier.released", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "E2E formele vrijgave van deze gecontroleerde bronversie.",
        { exact: true },
      ),
    ).toBeVisible();
    await screenshot(page, "real-project-history");
    await page.goto(`/projecten/${projectId}/bewerken`);
    await page
      .getByRole("textbox", { name: "Opdrachtgever", exact: true })
      .fill("E2E opdrachtgever — wijziging na vrijgave");
    await page.getByRole("button", { name: "Verder naar uitgangspunten", exact: true }).click();
    await expect(
      page.getByRole("combobox", { name: "Normprofiel", exact: true }),
    ).toHaveValue(fixtureId(401));
    await expect(
      page.getByRole("combobox", { name: "Inspectietemplate", exact: true }),
    ).toHaveValue(fixtureId(402));
    await page
      .getByRole("button", { name: "Opslaan en naar lassen", exact: true })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/projecten/${projectId}/lassen$`),
    );
    const changed = await checkedJson(await page.request.get(reviewPath));
    expect(changed.source_hash).not.toBe(releasedHash);
    expect(changed.status).toBe("draft");
    expect(changed.release).toBeNull();
    expect(changed.can_release).toBe(false);
    await page.goto(`/projecten/${projectId}/ce-v2?tab=review`);
    await expect(
      page.getByRole("button", { name: "Formeel vrijgeven", exact: true }),
    ).toBeDisabled();
  });
  expect(errors).toEqual([]);
});

test("repair evidence preserves rejection until an explicit, saved reinspection", async ({
  page,
}) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  await login(page);
  const projectId = fixtureId(200);
  const created = await checkedJson(
    await page.request.post(`${API}/projects/${projectId}/welds`, {
      headers: { "Idempotency-Key": "e2e-repair-weld" },
      data: {
        weld_no: "E2E-HERSTEL-01",
        execution_class: "EXC2",
        template_id: fixtureId(402),
        status: "niet_gecontroleerd",
        client_request_id: "e2e-repair-weld",
      },
    }),
  );
  const weldId = created.id;
  expect(weldId).toBeTruthy();
  const inspectionPath = `${API}/projects/${projectId}/welds/${weldId}/inspection`;
  await page.goto(`/projecten/${projectId}/lassen/${weldId}/inspectie`);
  await page.getByRole("button", { name: "Conform", exact: true }).click();
  await page
    .getByRole("button", { name: "Volgende controle", exact: true })
    .click();
  await page.getByRole("button", { name: "Niet conform", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Toelichting / afwijking", exact: true })
    .fill("E2E: zichtbare onvolkomenheid in het lasoppervlak.");
  const save = page.waitForResponse(
    (response) =>
      response.url() === inspectionPath &&
      response.request().method() === "PUT",
  );
  await page
    .getByRole("button", { name: "Tussentijds opslaan", exact: true })
    .click();
  const saved = await save;
  expect(saved.ok(), await saved.text()).toBe(true);
  expect((await saved.json()).overall_status).toBe("defect");

  await page
    .getByRole("button", { name: "Herstel en historie", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Uitgevoerd herstel", exact: true })
    .fill("E2E: onvolkomenheid verwijderd en de las opnieuw afgewerkt.");
  await expect(
    page.getByRole("button", { name: "Herstel vastleggen", exact: true }),
  ).toBeDisabled();
  const evidence = await page.screenshot({
    clip: { x: 0, y: 0, width: 20, height: 20 },
  });
  await page.getByLabel(/Foto’s toevoegen/).setInputFiles({
    name: "e2e-herstel.png",
    mimeType: "image/png",
    buffer: evidence,
  });
  await page
    .getByRole("button", { name: "Bewijs uploaden", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "e2e-herstel.png", exact: true })
    .check();
  const repairSaved = page.waitForResponse(
    (response) =>
      response.url() === `${inspectionPath}/repairs` &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Herstel vastleggen", exact: true })
    .click();
  const repairResponse = await repairSaved;
  expect(repairResponse.ok(), await repairResponse.text()).toBe(true);
  const repair = await repairResponse.json();
  expect(repair.repair.status).toBe("recorded");
  expect(repair.repair.evidence_attachment_ids).toHaveLength(1);
  expect(repair.inspection.overall_status).not.toBe("conform");

  await page
    .getByRole("textbox", { name: "Reden voor herinspectie", exact: true })
    .fill("E2E: herstel onafhankelijk opnieuw controleren.");
  const started = page.waitForResponse(
    (response) =>
      response.url() === `${inspectionPath}/reinspections` &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Herinspectie starten", exact: true })
    .click();
  const startedResponse = await started;
  expect(startedResponse.ok(), await startedResponse.text()).toBe(true);
  const reinspection = await startedResponse.json();
  expect(reinspection.repair.status).toBe("reinspection_started");
  expect(reinspection.inspection.overall_status).not.toBe("conform");
  expect(
    reinspection.inspection.checks.find(
      (check: { item_code: string }) => check.item_code === "SURFACE",
    ).status,
  ).toBe("niet_gecontroleerd");
  await expect(
    page.getByRole("button", { name: "Niet gecontroleerd", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Conform", exact: true }).click();
  const checked = page.waitForResponse(
    (response) =>
      response.url() === inspectionPath &&
      response.request().method() === "PUT",
  );
  await page
    .getByRole("button", { name: "Tussentijds opslaan", exact: true })
    .click();
  const checkedResponse = await checked;
  expect(checkedResponse.ok(), await checkedResponse.text()).toBe(true);
  const current = await checkedJson(await page.request.get(inspectionPath));
  expect(current.overall_status).toBe("conform");
  expect(
    current.findings.every(
      (finding: { status: string }) => finding.status === "closed",
    ),
  ).toBe(true);
  expect(
    current.repairs.find((item: { id: string }) => item.id === repair.repair.id)
      .status,
  ).toBe("completed");
  const history = await checkedJson(
    await page.request.get(`${inspectionPath}/history`),
  );
  expect(
    history.items.some(
      (entry: { snapshot: { overall_status: string } }) =>
        entry.snapshot.overall_status === "defect",
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Herstel en historie", exact: true })
    .click();
  await screenshot(page, "real-repair-history");
});
