import { createEmptySession } from "../shared/models.js";
import { calculateReadiness } from "../core/scoring.js";
import { validateAnalysisPayload } from "../core/schemas.js";
import { LlmClient } from "../core/llm-client.js";
import { assembleFinalResume, decideRewrite } from "../core/rewrite.js";
import { addHistory, loadDefaultResume, loadSession, loadSettings, saveDefaultResume, saveSession, saveSettings, clearAllData } from "../storage/store.js";
import "./styles.css";

const app = document.querySelector("#app");
let state = { session: await loadSession(), settings: await loadSettings(), resume: await loadDefaultResume() };
const llmClient = new LlmClient();

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", "\"": "&quot;" }[char]));
}

function createFallbackJob(rawText, url) {
  const title = rawText.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
  return {
    id: crypto.randomUUID(),
    sourceSite: "generic",
    sourceUrl: url ?? "",
    title,
    company: "",
    location: "",
    responsibilities: rawText,
    requirements: [],
    rawText,
    completeness: rawText.length >= 120 ? 50 : 25,
    warnings: ["generic-extraction", "requires-user-confirmation"],
    confirmedAt: null,
  };
}

function render() {
  const session = state.session ?? createEmptySession();
  state.session = session;
  const progressLabels = ["JD", "简历", "诊断", "追问", "改写"];
  const progressIndex = session.step === "setup" ? 0 : session.step === "jd_review" ? 1 : session.step === "resume_review" ? 2 : session.step === "questions" || session.step === "reassessing" ? 3 : session.step === "suggestions" || session.step === "final" ? 4 : 2;
  const job = session.jd;
  const resume = session.resume ?? state.resume;
  const score = session.scoring;
  app.innerHTML = `
    <header class="topbar"><div><strong>Easy-Job-Tutor</strong><span class="muted">Chrome MVP</span></div><button id="settings-button" class="icon-button" title="设置">⚙</button></header>
    <main class="shell">
      <div class="progress">${progressLabels.map((label, index) => `<span class="progress-item ${index <= progressIndex ? "active" : ""}">${index + 1}. ${label}</span>`).join("")}</div>
      <section class="hero"><span class="eyebrow">岗位材料准备度</span><h1>${score?.readinessScore ?? "先确认材料"}</h1><p>${score ? `证据覆盖率 ${score.evidenceCoverage}% · 评分规则 ${score.rubricVersion}` : "插件会读取当前职位，并在本地解析你的 PDF 或 DOCX 简历。"}</p></section>
      <section class="card-grid">
        <article class="panel-card"><span class="step-number">1</span><div><h2>读取当前 JD</h2><p id="job-status" class="muted">${job ? `${escapeHtml(job.title || "未识别职位")} · ${escapeHtml(job.company || "公司待确认")} · 完整度 ${job.completeness}%` : "尚未读取当前页面"}</p><button id="read-job" class="primary">${job ? "重新读取" : "读取职位"}</button>${job ? `<button id="confirm-job" class="secondary">${job.confirmedAt ? "已确认 JD" : "确认 JD"}</button>` : ""}</div></article>
        <article class="panel-card"><span class="step-number">2</span><div><h2>上传简历</h2><p id="resume-status" class="muted">${resume ? `已保存：${escapeHtml(resume.fileName)}${resume.confirmedAt ? " · 已确认" : " · 待确认"}` : "支持文本型 PDF 和 DOCX"}</p><input id="resume-file" type="file" accept=".pdf,.docx" hidden /><button id="upload-resume" class="secondary">选择文件</button>${resume ? `<button id="confirm-resume" class="secondary">${resume.confirmedAt ? "已确认简历" : "确认简历"}</button>` : ""}</div></article>
      </section>
      ${job ? `<section class="review-card"><h2>确认 JD 文本</h2><textarea id="job-text" class="review-text">${escapeHtml(job.rawText || job.responsibilities || "")}</textarea><p class="muted">可先修正职位页面误识别的内容，再确认。</p></section>` : ""}
      ${resume ? `<section class="review-card"><h2>确认简历文本</h2><textarea id="resume-text" class="review-text">${escapeHtml(resume.text || "")}</textarea><p class="muted">解析结果只保存在本机；确认后才会发送给你配置的模型接口。</p></section>` : ""}
      ${job?.confirmedAt && resume?.confirmedAt ? `<section class="analysis-card"><h2>材料已确认</h2><p class="muted">可以调用模型提取证据并计算固定规则评分。原始文件不会发送。</p><button id="run-analysis" class="primary">${score ? "重新诊断" : "开始诊断"}</button></section>` : ""}
      ${score ? renderScore(score) : ""}
      ${session.step === "questions" ? renderQuestions(session) : ""}
      ${session.step === "suggestions" ? renderSuggestions(session) : ""}
      ${session.step === "final" ? renderFinal(session) : ""}
      <section class="notice"><strong>真实性闸门</strong><p>解析文本和 JD 都需要你确认。扫描版 PDF、缺失字段和未确认事实不会直接进入最终简历。</p></section>
    </main>
  `;
  bindEvents();
}

function bindEvents() {
  document.querySelector("#settings-button").addEventListener("click", showSettings);
  document.querySelector("#read-job").addEventListener("click", readCurrentJob);
  document.querySelector("#upload-resume").addEventListener("click", () => document.querySelector("#resume-file").click());
  document.querySelector("#resume-file").addEventListener("change", handleResumeFile);
  document.querySelector("#confirm-job")?.addEventListener("click", confirmJob);
  document.querySelector("#confirm-resume")?.addEventListener("click", confirmResume);
  document.querySelector("#run-analysis")?.addEventListener("click", runAnalysis);
  document.querySelector("#submit-answers")?.addEventListener("click", submitAnswers);
  document.querySelectorAll("[data-rewrite-decision]").forEach((button) => button.addEventListener("click", () => decideSuggestion(button.dataset.id, button.dataset.rewriteDecision)));
  document.querySelector("#copy-final")?.addEventListener("click", copyFinal);
}

function renderScore(score) {
  const names = { jdMatch: "JD 匹配", ats: "ATS", hrScan: "HR 扫描", interviewReadiness: "面试准备", credibility: "可信度" };
  return `<section class="score-card"><div class="score-heading"><strong>评分解释</strong><span class="muted">证据优先级：已确认事实</span></div>${Object.entries(score.dimensionScores).map(([key, value]) => `<div class="score-row"><span>${names[key] ?? key}</span><div class="score-track"><i style="width:${typeof value === "number" ? value : 0}%"></i></div><b>${typeof value === "number" ? value : "暂无法评分"}</b></div>`).join("")}<p class="score-disclaimer">评分用于材料诊断，不代表面试或录用概率。</p></section>`;
}

function renderQuestions(session) {
  return `<section class="analysis-card"><h2>补充事实</h2><p class="muted">只回答能够改变诊断或改写结果的问题。未确认的信息不会进入最终简历。</p>${session.questions.map((question, index) => `<label class="question"><span>${index + 1}. ${escapeHtml(question.question || question.text || question)}</span><textarea data-question-index="${index}" placeholder="请填写真实经历；不确定时可以写“待确认”"></textarea></label>`).join("")}<button id="submit-answers" class="primary">确认回答并重新评分</button></section>`;
}

function renderSuggestions(session) {
  if (!session.suggestions?.length) return `<section class="analysis-card"><h2>当前没有可接受的改写候选</h2><p class="muted">请补充更多已确认事实，或保留原文。</p></section>`;
  return `<section class="analysis-card"><h2>岗位定制修改建议</h2><p class="muted">每条建议都引用事实。只有已确认事实才能进入最终简历。</p>${session.suggestions.map((candidate) => `<article class="suggestion ${candidate.userDecision === "accepted" ? "accepted" : ""}"><div class="suggestion-head"><strong>${escapeHtml(candidate.section || "经历")} · ${escapeHtml(candidate.candidateId)}</strong><span>${escapeHtml(candidate.userDecision || "待处理")}</span></div><p class="muted">原文：${escapeHtml(candidate.originalText)}</p><p>${escapeHtml(candidate.userEditedText || candidate.suggestedText)}</p><p class="muted">依据：${escapeHtml(candidate.factIds?.join(", ") || "无")}</p><div class="suggestion-actions"><button data-rewrite-decision="accepted" data-id="${escapeHtml(candidate.candidateId)}" class="primary">接受</button><button data-rewrite-decision="rejected" data-id="${escapeHtml(candidate.candidateId)}" class="secondary">拒绝</button></div></article>`).join("")}<button id="copy-final" class="primary">生成并复制定制简历</button></section>`;
}

function renderFinal(session) {
  return `<section class="analysis-card"><h2>岗位定制纯文本简历</h2><textarea id="final-resume" class="final-text" readonly>${escapeHtml(session.finalResume || "")}</textarea><button id="copy-final" class="primary">复制到剪贴板</button></section>`;
}

async function readCurrentJob() {
  const status = document.querySelector("#job-status");
  status.textContent = "正在读取当前职位…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await chrome.tabs.sendMessage(tab.id, { type: "extract-job" });
    if (response?.error) throw new Error(response.error);
    state.session = { ...state.session, jd: response.job, step: "jd_review", updatedAt: new Date().toISOString() };
    await saveSession(state.session);
    render();
  } catch (error) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      try {
        const fallback = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => document.body?.innerText ?? "" });
        const rawText = fallback?.[0]?.result ?? "";
        state.session = { ...state.session, jd: createFallbackJob(rawText, tab.url), step: "jd_review" };
        await saveSession(state.session);
        render();
        return;
      } catch {
        // The user still gets the actionable error below.
      }
    }
    status.textContent = `读取失败：${error.message}`;
  }
}

async function confirmJob() {
  const text = document.querySelector("#job-text")?.value.trim() || state.session.jd.rawText;
  state.session = { ...state.session, jd: { ...state.session.jd, rawText: text, responsibilities: text, confirmedAt: new Date().toISOString() }, step: "resume_review", updatedAt: new Date().toISOString() };
  await saveSession(state.session);
  render();
}

async function handleResumeFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const status = document.querySelector("#resume-status");
  status.textContent = "正在本地解析…";
  try {
    const { parseResumeFile } = await import("../parsers/resume.js");
    const parsed = await parseResumeFile(file);
    if (parsed.blocked) throw new Error(`文件无法进入分析：${parsed.warnings.join(", ")}`);
    const resume = { id: crypto.randomUUID(), fileName: file.name, fileType: parsed.fileType, text: parsed.text, warnings: parsed.warnings, confirmedAt: null };
    state.resume = resume;
    await saveDefaultResume(resume);
    state.session = { ...state.session, resume, step: "resume_review", updatedAt: new Date().toISOString() };
    await saveSession(state.session);
    render();
  } catch (error) {
    status.textContent = `解析失败：${error.message}`;
  }
}

async function confirmResume() {
  const text = document.querySelector("#resume-text")?.value.trim() || state.session.resume.text;
  if (!text) throw new Error("简历文本不能为空");
  const resume = { ...state.session.resume, text, confirmedAt: new Date().toISOString() };
  state.resume = resume;
  state.session = { ...state.session, resume, step: "diagnosing", updatedAt: new Date().toISOString() };
  await saveDefaultResume(resume);
  await saveSession(state.session);
  render();
}

async function runAnalysis() {
  const button = document.querySelector("#run-analysis");
  button.disabled = true;
  button.textContent = "正在建立证据映射…";
  try {
    const payload = await llmClient.analyze(state.settings, { schemaVersion: "analysis-v1", jd: state.session.jd, resume: state.session.resume });
    validateAnalysisPayload(payload);
    const scoring = calculateReadiness({ requirements: payload.requirements, evidence: payload.evidence, dimensions: payload.dimensions });
    state.session = { ...state.session, facts: payload.facts, evidence: payload.evidence, questions: payload.questions.slice(0, 6), suggestions: payload.suggestions ?? [], scoring, step: payload.questions.length ? "questions" : "suggestions", updatedAt: new Date().toISOString() };
    await saveSession(state.session);
    render();
  } catch (error) {
    button.disabled = false;
    button.textContent = `诊断失败：${error.message}`;
  }
}

async function submitAnswers() {
  const button = document.querySelector("#submit-answers");
  const answers = [...document.querySelectorAll("[data-question-index]")].map((field) => ({ questionIndex: Number(field.dataset.questionIndex), answer: field.value.trim() })).filter((item) => item.answer);
  if (!answers.length) {
    button.textContent = "至少回答一个问题";
    return;
  }
  button.disabled = true;
  button.textContent = "正在重新评分…";
  try {
    const payload = await llmClient.analyze(state.settings, { schemaVersion: "analysis-v1", task: "reassess", jd: state.session.jd, resume: state.session.resume, facts: state.session.facts, questions: state.session.questions, answers });
    validateAnalysisPayload(payload);
    const scoring = calculateReadiness({ requirements: payload.requirements, evidence: payload.evidence, dimensions: payload.dimensions });
    state.session = { ...state.session, answers, facts: payload.facts, evidence: payload.evidence, questions: payload.questions.slice(0, 6), suggestions: payload.suggestions ?? [], scoring, step: "suggestions", updatedAt: new Date().toISOString() };
    await saveSession(state.session);
    render();
  } catch (error) {
    button.disabled = false;
    button.textContent = `重新评分失败：${error.message}`;
  }
}

async function decideSuggestion(buttonId, decision) {
  try {
    state.session = { ...state.session, suggestions: decideRewrite(state.session.suggestions, buttonId, decision, state.session.facts), updatedAt: new Date().toISOString() };
    await saveSession(state.session);
    render();
  } catch (error) {
    window.alert(error.message);
  }
}

async function copyFinal() {
  if (state.session.step !== "final") {
    const finalResume = assembleFinalResume(state.session.resume.text, state.session.suggestions);
    state.session = { ...state.session, finalResume, step: "final", updatedAt: new Date().toISOString() };
    await saveSession(state.session);
    await addHistory({ id: state.session.id, createdAt: state.session.updatedAt, jobTitle: state.session.jd?.title ?? "", company: state.session.jd?.company ?? "", score: state.session.scoring?.readinessScore ?? null, finalResume });
    render();
  }
  await navigator.clipboard.writeText(state.session.finalResume || "");
}

function showSettings() {
  app.innerHTML = `<header class="topbar"><strong>模型设置</strong><button id="back-button" class="icon-button">←</button></header><main class="shell"><section class="settings"><label>Base URL<input id="base-url" value="${escapeHtml(state.settings.baseUrl)}" /></label><label>API Key<input id="api-key" type="password" value="${escapeHtml(state.settings.apiKey)}" /></label><label>模型名称<input id="model" value="${escapeHtml(state.settings.model)}" placeholder="例如 gpt-4o-mini" /></label><p class="muted">Key 仅保存于 Chrome 本地存储，不会发送到项目服务器。</p><button id="test-settings" class="secondary">测试连接</button><button id="save-settings" class="primary">保存设置</button><button id="clear-data" class="danger">清除全部本地数据</button></section></main>`;
  document.querySelector("#back-button").addEventListener("click", render);
  document.querySelector("#save-settings").addEventListener("click", async () => {
    state.settings = { ...state.settings, baseUrl: document.querySelector("#base-url").value.trim(), apiKey: document.querySelector("#api-key").value, model: document.querySelector("#model").value.trim() };
    if (globalThis.chrome?.permissions?.request) {
      try {
        const origin = new URL(state.settings.baseUrl).origin;
        const pattern = `${origin}/*`;
        const hasPermission = await chrome.permissions.contains({ origins: [pattern] });
        if (!hasPermission) {
          const granted = await chrome.permissions.request({ origins: [pattern] });
          if (!granted) throw new Error("未获得模型接口的主机权限");
        }
      } catch (error) {
        window.alert(`接口权限未保存：${error.message}`);
        return;
      }
    }
    await saveSettings(state.settings);
    render();
  });
  document.querySelector("#test-settings").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = "测试中…";
    try {
      const settings = { baseUrl: document.querySelector("#base-url").value.trim(), apiKey: document.querySelector("#api-key").value, model: document.querySelector("#model").value.trim() };
      await llmClient.testConnection(settings);
      button.textContent = "连接成功";
    } catch (error) {
      button.disabled = false;
      button.textContent = `连接失败：${error.message}`;
    }
  });
  document.querySelector("#clear-data").addEventListener("click", async () => { await clearAllData(); state = { session: null, settings: await loadSettings(), resume: null }; render(); });
}

render();
