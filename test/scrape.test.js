import assert from "node:assert/strict";
import test from "node:test";
import { htmlToMarkdown } from "../server/scrape.js";

test("readability and turndown keep the article and drop the script", () => {
  const html = `<!doctype html><html><head><title>Harbor Clinic | Home</title><meta name="description" content="Family clinic in Abu Dhabi"></head><body><nav>Skip</nav><article><h1>Harbor Clinic</h1><p>Open Sunday from 9 to 5.</p></article><script>secret()</script></body></html>`;
  const page = htmlToMarkdown(html, "https://harbor.example/");
  assert.match(page.title, /Harbor Clinic/);
  assert.equal(page.description, "Family clinic in Abu Dhabi");
  assert.match(page.text, /Open Sunday from 9 to 5/);
  assert.equal(page.text.includes("secret()"), false);
  assert.equal(page.url, "https://harbor.example/");
});
