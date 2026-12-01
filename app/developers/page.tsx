import { redirect } from "next/navigation";

/** Disabled: this legacy prototype used local simulation data and is not a verified provider integration. */
export default function DisabledPrototypeRoute() {
  redirect("/ecosystem");
}
