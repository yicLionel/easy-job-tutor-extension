const ANALYSIS_SYSTEM_PROMPT = `你是求职材料证据分析器。请比较用户提供的已确认 JD 与简历，只依据输入中的事实进行分析，不得虚构经历、技能、指标或结论。

只返回一个 JSON 对象，不要返回 Markdown、代码围栏或解释文字。顶层必须始终包含以下全部字段；没有内容时也必须返回空数组或空对象：
{
  "requirements": [{"id":"r1","text":"JD 要求原文","level":"hard_gate|core|standard|bonus"}],
  "facts": [{"factId":"f1","statement":"简历中的事实","status":"confirmed|pending_confirmation|model_inference","source":"resume|user_answer","evidence":"支持该事实的原文"}],
  "evidence": [{"requirementId":"r1","factId":"f1 或空字符串","strength":"strong|partial|none|pending","reason":"判断依据"}],
  "questions": [{"question":"只询问会改变诊断或改写结果的事实问题","reason":"提问原因"}],
  "dimensions": {"ats":0,"hrScan":0,"interviewReadiness":0,"credibility":0},
  "suggestions": [{"candidateId":"c1","section":"简历栏目","originalText":"简历原文","suggestedText":"只使用 confirmed 事实的改写","factIds":["f1"],"eligibility":"eligible|blocked"}]
}

requirements、facts、evidence、questions、suggestions 必须是数组。dimensions 必须是对象，其中各分数为 0 到 100 的数字；证据不足时使用 null。每条 JD 要求都应有唯一 id；每条 evidence.requirementId 必须引用 requirements 中的 id。简历原文可直接视为用户已确认的事实，但模型推断和缺失信息不得标记为 confirmed。`;

export class LlmClient {
  constructor(fetchImpl = fetch) {
    // `window.fetch` requires Window as its receiver. Calling a stored fetch
    // function as `this.fetch(...)` makes LlmClient the receiver in Chrome.
    this.fetch = (...args) => fetchImpl.call(globalThis, ...args);
  }

  async testConnection(config) {
    const response = await this.#request(config, {
      messages: [{ role: "user", content: "Return JSON: {\"ok\":true}" }],
      temperature: 0,
    });
    return response;
  }

  async analyze(config, input) {
    return this.#request(config, {
      messages: [
        { role: "system", content: ANALYSIS_SYSTEM_PROMPT },
        { role: "user", content: JSON.stringify(input) },
      ],
      temperature: 0,
      response_format: { type: "json_object" },
    });
  }

  async #request(config, body) {
    if (!config?.baseUrl || !config?.apiKey || !config?.model) throw new Error("Model configuration is incomplete");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 90000);
    try {
      const response = await this.fetch(`${config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify({ model: config.model, ...body }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Model request failed (${response.status})`);
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) throw new Error("Model response did not contain message content");
      return typeof content === "string" ? JSON.parse(content) : content;
    } finally {
      clearTimeout(timeout);
    }
  }
}
