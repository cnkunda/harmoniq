#!/usr/bin/env node
/**
 * Verify relative Markdown links and GitHub-style heading anchors across the
 * active documentation set.
 *
 * Historical archives (priorities-archive.md) are intentionally skipped: they
 * record completed work and are not maintained as live cross-links.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Root docs plus every Markdown file under docs/. */
const ROOT_FILES = ["README.md", "AGENTS.md", "PRIORITIES.md"];

/** Historical files whose links are intentionally not maintained. */
const EXCLUDED_FILES = new Set(["priorities-archive.md"]);

const EXTERNAL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

function walkMarkdown(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkMarkdown(full));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

export function listDocsFiles(root = ROOT) {
  const files = ROOT_FILES.map((name) => path.join(root, name)).filter(existsSync);
  const docsDir = path.join(root, "docs");
  if (existsSync(docsDir)) {
    files.push(...walkMarkdown(docsDir));
  }
  return files.filter((file) => !EXCLUDED_FILES.has(path.basename(file)));
}

/** Strip fenced code blocks and HTML comments while preserving line numbers. */
function maskNonProse(text) {
  return text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/~~~[\s\S]*?~~~/g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/<!--[\s\S]*?-->/g, (block) => block.replace(/[^\n]/g, " "));
}

function maskInlineCode(line) {
  return line.replace(/`[^`]*`/g, (span) => span.replace(/[^\n]/g, " "));
}

/**
 * Parse the destination out of the text between `](` and its matching `)`.
 * Supports `<angle-bracket destinations>` and balanced parentheses in paths.
 */
function parseDestination(raw) {
  const text = raw.trim();
  if (text.startsWith("<")) {
    const end = text.indexOf(">");
    return end === -1 ? text.slice(1) : text.slice(1, end);
  }
  let depth = 0;
  let url = "";
  for (const ch of text) {
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (/\s/.test(ch) && depth === 0) break;
    url += ch;
  }
  return url;
}

/** Extract inline link/image destinations from one line. */
export function extractLinkDestinations(line) {
  const masked = maskInlineCode(line);
  const destinations = [];
  let searchFrom = 0;
  while (searchFrom < masked.length) {
    const start = masked.indexOf("](", searchFrom);
    if (start === -1) break;
    let depth = 1;
    let i = start + 2;
    for (; i < masked.length; i += 1) {
      if (masked[i] === "(") depth += 1;
      else if (masked[i] === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) {
      searchFrom = start + 2;
      continue;
    }
    destinations.push(parseDestination(masked.slice(start + 2, i)));
    searchFrom = i + 1;
  }
  return destinations;
}

function stripHeadingMarkup(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_~]/g, "");
}

/**
 * GitHub-compatible heading slug: lowercase, remove punctuation, spaces to
 * hyphens. Duplicate headings get `-1`, `-2`, ... suffixes.
 */
export function slugifyHeading(text) {
  const cleaned = stripHeadingMarkup(text)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\- _]/gu, "")
    .replace(/ /g, "-");
  return cleaned;
}

/** Collect every anchor a Markdown target exposes. */
export function collectAnchors(markdown) {
  const text = maskNonProse(markdown);
  const anchors = new Set();
  const seen = new Map();

  for (const line of text.split(/\r?\n/)) {
    const heading = line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (heading) {
      const slug = slugifyHeading(heading[1]);
      if (slug) {
        const count = seen.get(slug) ?? 0;
        anchors.add(count === 0 ? slug : `${slug}-${count}`);
        seen.set(slug, count + 1);
      }
    }
    for (const attr of line.matchAll(/\b(?:id|name)=["']([^"']+)["']/gi)) {
      anchors.add(attr[1]);
    }
  }

  return anchors;
}

function resolveTarget(sourceFile, target) {
  const decoded = (() => {
    try {
      return decodeURIComponent(target);
    } catch {
      return target;
    }
  })();
  return path.resolve(path.dirname(sourceFile), decoded);
}

function checkFile(file, anchorCache) {
  const errors = [];
  const raw = readFileSync(file, "utf8");
  const text = maskNonProse(raw);
  const lines = text.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    for (const destination of extractLinkDestinations(lines[index])) {
      if (!destination) continue;
      if (EXTERNAL_RE.test(destination)) continue;
      if (destination.startsWith("/")) continue;

      const hashIndex = destination.indexOf("#");
      const rawPath = hashIndex === -1 ? destination : destination.slice(0, hashIndex);
      const rawAnchor = hashIndex === -1 ? "" : destination.slice(hashIndex + 1).split("?")[0];
      const targetPath = rawPath.split("?")[0];

      if (!targetPath) {
        if (!rawAnchor) continue;
        const anchors = anchorCache.get(file) ?? collectAnchors(raw);
        anchorCache.set(file, anchors);
        if (!anchorExists(anchors, rawAnchor)) {
          errors.push(`${file}:${index + 1}: missing anchor #${rawAnchor}`);
        }
        continue;
      }

      const resolved = resolveTarget(file, targetPath);
      if (!existsSync(resolved)) {
        errors.push(`${file}:${index + 1}: missing link target ${destination}`);
        continue;
      }
      if (!rawAnchor) continue;

      const isMarkdown = statSync(resolved).isFile() && resolved.toLowerCase().endsWith(".md");
      if (!isMarkdown) continue;

      const anchors = anchorCache.get(resolved) ?? collectAnchors(readFileSync(resolved, "utf8"));
      anchorCache.set(resolved, anchors);
      if (!anchorExists(anchors, rawAnchor)) {
        errors.push(`${file}:${index + 1}: missing anchor #${rawAnchor} in ${path.relative(ROOT, resolved)}`);
      }
    }
  }

  return errors;
}

function anchorExists(anchors, rawAnchor) {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawAnchor);
    } catch {
      return rawAnchor;
    }
  })();
  if (decoded === "top") return true;
  return anchors.has(decoded) || anchors.has(decoded.toLowerCase());
}

export function checkDocsLinks(root = ROOT) {
  const anchorCache = new Map();
  const errors = [];
  for (const file of listDocsFiles(root)) {
    errors.push(...checkFile(file, anchorCache));
  }
  return errors;
}

function main() {
  const errors = checkDocsLinks(ROOT);
  if (errors.length > 0) {
    console.error("Broken documentation links/anchors:");
    for (const error of errors) console.error(`  ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Documentation links OK (${listDocsFiles(ROOT).length} files).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
