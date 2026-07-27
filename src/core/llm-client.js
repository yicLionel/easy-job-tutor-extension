export class LlmClient {
  constructor(fetchImpl = fetch) {
    this.fetch = fetchImpl;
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
      messages: [{ role: "user", content: JSON.stringify(input) }],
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
