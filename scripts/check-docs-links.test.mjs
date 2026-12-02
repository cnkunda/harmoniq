import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  checkDocsLinks,
  collectAnchors,
  extractLinkDestinations,
  slugifyHeading,
} from "./check-docs-links.mjs";

const tempDirs = [];

function makeRepo(files) {
  const root = mkdtempSync(path.join(tmpdir(), "harmoniq-docs-"));
  tempDirs.push(root);
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(root, name);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("slugifyHeading", () => {
  it("matches GitHub slugs", () => {
    expect(slugifyHeading("GP5 contract deprecation (non-DB)")).toBe(
      "gp5-contract-deprecation-non-db",
    );
    expect(slugifyHeading("expo-audio & Design dev playback")).toBe(
      "expo-audio--design-dev-playback",
    );
    expect(slugifyHeading("Phase 1.1 Gated Items — Chord Model")).toBe(
      "phase-11-gated-items--chord-model",
    );
  });

  it("strips inline formatting", () => {
    expect(slugifyHeading("Use `createLogger` for [logs](x.md)")).toBe(
      "use-createlogger-for-logs",
    );
  });
});

describe("collectAnchors", () => {
  it("deduplicates repeated headings", () => {
    const anchors = collectAnchors("# Intro\n## Intro\n### Intro\n");
    expect([...anchors]).toEqual(["intro", "intro-1", "intro-2"]);
  });

  it("collects explicit HTML anchors", () => {
    const anchors = collectAnchors('<a id="custom"></a>\n<a name="legacy"></a>\n');
    expect(anchors.has("custom")).toBe(true);
    expect(anchors.has("legacy")).toBe(true);
  });

  it("ignores headings inside fenced code", () => {
    const anchors = collectAnchors("```\n# Not a heading\n```\n# Real\n");
    expect(anchors.has("not-a-heading")).toBe(false);
    expect(anchors.has("real")).toBe(true);
  });
});

describe("extractLinkDestinations", () => {
  it("handles nested parentheses and angle brackets", () => {
    expect(
      extractLinkDestinations(
        "[a](docs/app/(tabs)/index.tsx) [b](<docs/app/(tabs)/index.tsx>) [c](x.md \"title\")",
      ),
    ).toEqual(["docs/app/(tabs)/index.tsx", "docs/app/(tabs)/index.tsx", "x.md"]);
  });

  it("ignores inline code", () => {
    expect(extractLinkDestinations("`[not](a.md)` and [yes](b.md)")).toEqual(["b.md"]);
  });
});

describe("checkDocsLinks", () => {
  it("passes when files and anchors resolve", () => {
    const root = makeRepo({
      "README.md": "[docs](docs/README.md#usage)\n",
      "docs/README.md": "# Usage\n",
    });
    expect(checkDocsLinks(root)).toEqual([]);
  });

  it("reports missing files and anchors", () => {
    const root = makeRepo({
      "README.md": "[a](docs/missing.md) [b](docs/README.md#nope)\n",
      "docs/README.md": "# Usage\n",
    });
    const errors = checkDocsLinks(root);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("missing link target");
    expect(errors[1]).toContain("missing anchor #nope");
  });
});
