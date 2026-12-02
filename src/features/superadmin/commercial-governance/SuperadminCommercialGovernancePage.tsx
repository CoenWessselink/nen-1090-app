import { Navigate, useSearchParams } from "react-router-dom";
export default function SuperadminCommercialGovernancePage() {
  const [params] = useSearchParams();
  const id = params.get("tenant_id") || params.get("tenant");
  const tab =
    {
      subscription: "subscription",
      limits: "usage",
      features: "features",
      audit: "history",
    }[params.get("tab") || ""] || "overview";
  return (
    <Navigate
      replace
      to={
        id
          ? `/superadmin/tenant/${encodeURIComponent(id)}/profile?tab=${tab}`
          : "/superadmin/klanten"
      }
    />
  );
}
export { SuperadminCommercialGovernancePage };
