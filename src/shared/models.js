export const WORKFLOW_STEPS = [
  "setup",
  "jd_review",
  "resume_review",
  "diagnosing",
  "questions",
  "reassessing",
  "suggestions",
  "final",
];

export const FACT_STATUSES = ["confirmed", "pending_confirmation", "model_inference"];
export const EVIDENCE_STRENGTHS = ["strong", "partial", "none", "pending"];

export function createEmptySession() {
  return {
    id: crypto.randomUUID(),
    step: "setup",
    status: "active",
    jd: null,
    resume: null,
    facts: [],
    evidence: [],
    questions: [],
    answers: [],
    scoring: null,
    suggestions: [],
    finalResume: null,
    updatedAt: new Date().toISOString(),
  };
}

export function assertEnum(value, allowed, field) {
  if (!allowed.includes(value)) throw new Error(`${field} must be one of: ${allowed.join(", ")}`);
  return value;
}
