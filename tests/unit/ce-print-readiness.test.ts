import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  canPrintCeReport,
  startCeReportPrintWhenReady,
} from "@/lib/ce-report-print-autostart";
beforeEach(() => {
  window.history.replaceState({}, "", "/projecten/p/ce-report?print=1");
  document.documentElement.removeAttribute("data-ce-report-ready");
  document.documentElement.removeAttribute("data-ce-report-blocked");
  window.__wipCeReportPrintAutostartFired__ = false;
  vi.spyOn(window, "print").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});
it("never prints when readiness times out or the source is missing", async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div class="rpt-page-wrap"></div>';
  const waiting = startCeReportPrintWhenReady(500);
  await vi.advanceTimersByTimeAsync(600);
  expect(await waiting).toBe(false);
  expect(window.print).not.toHaveBeenCalled();
  document.body.innerHTML = "";
  document.documentElement.setAttribute("data-ce-report-ready", "1");
  expect(canPrintCeReport(null)).toBe(false);
});
it("blocks failed source and incomplete images even if ready was set", () => {
  document.body.innerHTML =
    '<div class="rpt-page-wrap"><img src="missing.png" /></div>';
  document.documentElement.setAttribute("data-ce-report-ready", "1");
  const root = document.querySelector(".rpt-page-wrap");
  expect(canPrintCeReport(root)).toBe(false);
  document.body.innerHTML = '<div class="rpt-page-wrap"></div>';
  document.documentElement.setAttribute("data-ce-report-blocked", "1");
  expect(canPrintCeReport(document.querySelector(".rpt-page-wrap"))).toBe(
    false,
  );
});
it("prints exactly once after a successful source is marked ready", async () => {
  document.body.innerHTML = '<div class="rpt-page-wrap"></div>';
  document.documentElement.setAttribute("data-ce-report-ready", "1");
  expect(await startCeReportPrintWhenReady()).toBe(true);
  expect(await startCeReportPrintWhenReady()).toBe(false);
  expect(window.print).toHaveBeenCalledTimes(1);
});

it("opens only one print dialog when load and component readiness coincide", async () => {
  document.body.innerHTML = '<div class="rpt-page-wrap"></div>';
  document.documentElement.setAttribute("data-ce-report-ready", "1");
  const results = await Promise.all([
    startCeReportPrintWhenReady(),
    startCeReportPrintWhenReady(),
  ]);
  expect(results.sort()).toEqual([false, true]);
  expect(window.print).toHaveBeenCalledTimes(1);
});
