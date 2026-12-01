import LawEnforcementWorkstation from "../../../components/law-enforcement/LawEnforcementWorkstation";

/** Legacy route alias. Police and Law Enforcement resolve to the same portal. */
export default function PoliceDashboard() {
  return <LawEnforcementWorkstation initialSection="command" />;
}
