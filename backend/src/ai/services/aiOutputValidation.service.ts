import type { AIObservation, AIValidationState } from "../../models/aiExecution.model.js";

export interface AIOutputValidationResult { state: AIValidationState; messages: string[]; }

const UNSUPPORTED_ASSERTION_PATTERNS = [
  /proves? (?:that )?(?:the )?person was physically present/i,
  /is guilty/i,
  /committed (?:the )?crime/i,
  /identity is confirmed/i,
  /definitely stolen/i,
  /must be arrested/i,
  /automatically authori[sz]ed/i,
];

export function validateAIOutput(observations: AIObservation[], sourceReferences: Array<{ id: string }>): AIOutputValidationResult {
  const known = new Set(sourceReferences.map((item) => item.id));
  if (!sourceReferences.length || !observations.length) return { state: "insufficient_evidence", messages: ["No source-backed observations were available for validation."] };
  if (observations.some((item) => !item.text.trim() || item.text.length > 1200)) return { state: "rejected", messages: ["An observation is empty or exceeds the permitted output length."] };
  if (observations.some((item) => item.sourceRefs.some((id) => !known.has(id)))) return { state: "rejected", messages: ["An output observation references a source record not present in the execution input set."] };
  if (observations.some((item) => UNSUPPORTED_ASSERTION_PATTERNS.some((pattern) => pattern.test(item.text)))) return { state: "rejected", messages: ["Output contains a prohibited conclusive assertion that cannot be established by this intelligence workflow."] };
  const warnings = observations.some((item) => item.truthState === "INFERRED");
  return warnings
    ? { state: "validated_with_warnings", messages: ["Output contains explicitly labelled inferences; a human must assess them before consequential use."] }
    : { state: "validated", messages: ["Output schema, source references and deterministic rule output passed validation."] };
}
