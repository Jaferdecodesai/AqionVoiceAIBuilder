import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import TurndownService from "turndown";
import { fetchPublic } from "./ssrf.js";

function metaDescription(document) {
  const node = document.querySelector('meta[name="description"], meta[property="og:description"]');
  return String(node?.getAttribute("content") || "").trim();
}

export function htmlToMarkdown(html, url) {
  const dom = new JSDOM(String(html || ""), { url: url || "https://example.invalid/" });
  const document = dom.window.document;
  const description = metaDescription(document);
  let title = "";
  let text = "";
  try {
    const article = new Readability(document).parse();
    title = String(article?.title || document.title || "").trim();
    const fragment = article?.content || document.body?.innerHTML || "";
    text = new TurndownService().turndown(fragment);
  } catch {
    title = String(document.title || "").trim();
    text = String(document.body?.textContent || "");
  }
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 18000);
  return { title, description, text, url };
}

export async function fetchPublicPage(rawUrl, options = {}) {
  const response = await fetchPublic(rawUrl, options);
  const type = String(response.headers?.["content-type"] || response.headers?.["Content-Type"] || "");
  if (!type.includes("text/html") && !type.includes("application/xhtml+xml")) {
    throw new Error("Source did not return a public HTML page.");
  }
  const html = Buffer.isBuffer(response.body) ? response.body.toString("utf8") : String(response.body || "");
  return htmlToMarkdown(html, response.finalUrl);
}
