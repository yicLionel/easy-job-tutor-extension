import { extractJobDescription } from "./adapters/sites.js";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "extract-job") return undefined;
  try {
    sendResponse({ job: extractJobDescription(document, location.href) });
  } catch (error) {
    sendResponse({ error: error.message });
  }
  return true;
});
