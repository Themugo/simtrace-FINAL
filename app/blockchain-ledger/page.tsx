import { redirect } from "next/navigation";

/** This legacy prototype is disabled until its external integrations and data sources are verified. */
export default function DisabledPrototypeRoute() {
  redirect("/admin/audit-logs");
}
