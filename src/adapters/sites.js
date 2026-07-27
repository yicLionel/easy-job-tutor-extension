const SITE_RULES = [
  { id: "liepin", hosts: ["liepin.com"], title: ["h1", ".job-title", "[class*='title']"], company: [".company-name", "[class*='company']"], body: [".job-intro-container", ".job-description", "main"] },
  { id: "zhipin", hosts: ["zhipin.com"], title: ["h1", ".job-name", ".name"], company: [".company-name", ".company-info"], body: [".job-sec-text", ".job-detail", "main"] },
];

function firstText(selectors, root = document) {
  for (const selector of selectors) {
    const element = root.querySelector(selector);
    const text = element?.innerText?.trim();
    if (text) return text;
  }
  return "";
}

function normalizeText(value) {
  return value.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function detectSite(url = location.href) {
  const host = new URL(url).hostname;
  return SITE_RULES.find((rule) => rule.hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`)))?.id ?? "generic";
}

export function extractJobDescription(root = document, url = location.href) {
  const siteId = detectSite(url);
  const rule = SITE_RULES.find((item) => item.id === siteId);
  const title = rule ? firstText(rule.title, root) : firstText(["h1", "main h1", "title"], root);
  const company = rule ? firstText(rule.company, root) : firstText(["[class*='company']", "main"], root).split("\n")[0];
  const rawText = normalizeText(rule ? firstText(rule.body, root) : root.body?.innerText ?? "");
  const warnings = [];
  if (!title) warnings.push("missing-title");
  if (!company) warnings.push("missing-company");
  if (rawText.length < 120) warnings.push("short-job-body");
  return {
    id: crypto.randomUUID(),
    sourceSite: siteId,
    sourceUrl: url,
    title,
    company,
    location: "",
    responsibilities: rawText,
    requirements: [],
    rawText,
    completeness: Math.max(0, 100 - warnings.length * 25),
    warnings,
    confirmedAt: null,
  };
}
