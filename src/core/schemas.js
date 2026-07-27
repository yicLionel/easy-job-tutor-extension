export const ANALYSIS_SCHEMA_VERSION = "analysis-v1";

export function validateAnalysisPayload(payload) {
  if (!payload || typeof payload !== "object") throw new Error("Analysis payload must be an object");
  for (const key of ["requirements", "facts", "evidence", "questions", "dimensions"]) {
    if (!Array.isArray(payload[key]) && key !== "dimensions") throw new Error(`Analysis payload missing array: ${key}`);
  }
  for (const item of payload.facts) {
    if (!item.factId || !item.statement || !["confirmed", "pending_confirmation", "model_inference"].includes(item.status)) {
      throw new Error("Invalid fact record");
    }
  }
  for (const item of payload.evidence) {
    if (!item.requirementId || !["strong", "partial", "none", "pending"].includes(item.strength)) {
      throw new Error("Invalid evidence link");
    }
  }
  if (payload.suggestions && !Array.isArray(payload.suggestions)) throw new Error("Analysis suggestions must be an array");
  return payload;
}

export function validateRewriteCandidate(candidate) {
  if (!candidate?.candidateId || !candidate?.suggestedText || !Array.isArray(candidate.factIds)) {
    throw new Error("Invalid rewrite candidate");
  }
  return candidate;
}
