import { redirect } from "next/navigation";

/** Legacy in-memory report builder disabled; use the persisted recovery case workflow. */
export default function DisabledCaseReportPrototype() {
  redirect("/recovery");
}
