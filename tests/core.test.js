import test from "node:test";
import assert from "node:assert/strict";
import { calculateReadiness } from "../src/core/scoring.js";
import { createEmptySession } from "../src/shared/models.js";
import { canEnterStep, markDownstreamStale } from "../src/core/workflow.js";
import { validateAnalysisPayload } from "../src/core/schemas.js";
import { assembleFinalResume, canAcceptRewrite } from "../src/core/rewrite.js";
import { LlmClient } from "../src/core/llm-client.js";
import { addHistory, clearAllData, loadHistory } from "../src/storage/store.js";

test("readiness score stays unavailable below evidence coverage threshold", () => {
  const result = calculateReadiness({
    requirements: [{ id: "r1", level: "core" }, { id: "r2", level: "core" }],
    evidence: [{ requirementId: "r1", strength: "strong" }, { requirementId: "r2", strength: "pending" }],
    dimensions: { ats: 80, hrScan: 80, interviewReadiness: 80, credibility: 90 },
  });
  assert.equal(result.evidenceCoverage, 50);
  assert.equal(result.readinessScore, null);
});

test("workflow requires confirmed JD and resume before diagnosis", () => {
  const session = createEmptySession();
  assert.equal(canEnterStep(session, "diagnosing"), false);
  const ready = { ...session, jd: { confirmedAt: "now" }, resume: { confirmedAt: "now" } };
  assert.equal(canEnterStep(ready, "diagnosing"), true);
  assert.equal(markDownstreamStale({ ...ready, scoring: { readinessScore: 70 } }, "resume_review").scoring, null);
});

test("analysis schema rejects facts without explicit status", () => {
  assert.throws(() => validateAnalysisPayload({ requirements: [], facts: [{ factId: "f1", statement: "x" }], evidence: [], questions: [], dimensions: [] }), /Invalid fact record/);
});

test("rewrite candidates cannot use unconfirmed facts", () => {
  const candidate = { candidateId: "c1", factIds: ["f1"], suggestedText: "safe" };
  assert.equal(canAcceptRewrite(candidate, [{ factId: "f1", status: "pending_confirmation" }]), false);
  assert.equal(canAcceptRewrite(candidate, [{ factId: "f1", status: "confirmed" }]), true);
  assert.equal(assembleFinalResume("Original bullet", [{ ...candidate, originalText: "Original bullet", userDecision: "accepted" }]), "safe");
});

test("LLM client posts to the OpenAI-compatible chat endpoint", async () => {
  let request;
  const client = new LlmClient(async function (url, options) {
    assert.equal(this, globalThis);
    request = { url, options };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) };
  });
  const result = await client.analyze({ baseUrl: "https://example.test/v1/", apiKey: "secret", model: "demo" }, { task: "test" });
  assert.deepEqual(result, { ok: true });
  assert.equal(request.url, "https://example.test/v1/chat/completions");
  assert.equal(request.options.headers.Authorization, "Bearer secret");
  assert.equal(JSON.parse(request.options.body).model, "demo");
});

test("analysis request tells the model the complete required response contract", async () => {
  let requestBody;
  const client = new LlmClient(async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              requirements: [],
              facts: [],
              evidence: [],
              questions: [],
              dimensions: {},
              suggestions: [],
            }),
          },
        }],
      }),
    };
  });

  await client.analyze(
    { baseUrl: "https://example.test/v1", apiKey: "secret", model: "demo" },
    { schemaVersion: "analysis-v1", jd: { rawText: "岗位要求：Java" }, resume: { text: "技能：Java" } },
  );

  assert.equal(requestBody.messages[0].role, "system");
  assert.match(requestBody.messages[0].content, /requirements.*facts.*evidence.*questions.*dimensions.*suggestions/s);
  assert.match(requestBody.messages[0].content, /hard_gate.*core.*standard.*bonus/s);
  assert.match(requestBody.messages[0].content, /confirmed.*pending_confirmation.*model_inference/s);
  assert.match(requestBody.messages[0].content, /只返回一个 JSON 对象/);
  assert.equal(requestBody.messages[1].role, "user");
});

test("history keeps only the 20 most recent records", async () => {
  await clearAllData();
  for (let index = 0; index < 21; index += 1) await addHistory({ id: String(index), createdAt: index });
  const history = await loadHistory();
  assert.equal(history.length, 20);
  assert.equal(history[0].id, "20");
  assert.equal(history.at(-1).id, "1");
  await clearAllData();
});
