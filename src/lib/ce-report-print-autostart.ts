const CE_REPORT_PRINT_FLAG = "__wipCeReportPrintAutostartInstalled__";
const CE_REPORT_PRINT_FIRED = "__wipCeReportPrintAutostartFired__";
declare global {
  interface Window {
    [CE_REPORT_PRINT_FLAG]?: boolean;
    [CE_REPORT_PRINT_FIRED]?: boolean;
  }
}
function isCeReportPrintUrl() {
  return (
    window.location.pathname.replace(/\/+$/, "").endsWith("/ce-report") &&
    new URLSearchParams(window.location.search).get("print") === "1"
  );
}
const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));
export function canPrintCeReport(root: Element | null): boolean {
  return Boolean(
    root?.isConnected &&
    document.documentElement.getAttribute("data-ce-report-ready") === "1" &&
    document.documentElement.getAttribute("data-ce-report-blocked") !== "1" &&
    Array.from(root.querySelectorAll("img")).every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
}
/** A timeout never grants permission to print an incomplete or failed source. */
export async function startCeReportPrintWhenReady(timeoutMs = 16000) {
  if (window[CE_REPORT_PRINT_FIRED] || !isCeReportPrintUrl()) return false;
  const startUrl = window.location.href;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (window.location.href !== startUrl || window[CE_REPORT_PRINT_FIRED])
      return false;
    const root = document.querySelector(".rpt-page-wrap");
    if (canPrintCeReport(root)) {
      try {
        await document.fonts?.ready;
      } catch {
        return false;
      }
      if (window[CE_REPORT_PRINT_FIRED] || !canPrintCeReport(root) || window.location.href !== startUrl)
        return false;
      window[CE_REPORT_PRINT_FIRED] = true;
      window.print();
      return true;
    }
    await wait(100);
  }
  return false;
}
export function installCeReportPrintAutostart() {
  if (typeof window === "undefined" || window[CE_REPORT_PRINT_FLAG]) return;
  window[CE_REPORT_PRINT_FLAG] = true;
  const trigger = () => {
    if (!isCeReportPrintUrl()) window[CE_REPORT_PRINT_FIRED] = false;
    else void startCeReportPrintWhenReady();
  };
  window.addEventListener("load", trigger, { once: true });
  window.addEventListener("popstate", trigger);
  window.requestAnimationFrame(trigger);
}
