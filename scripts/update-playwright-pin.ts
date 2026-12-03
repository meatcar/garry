#!/usr/bin/env bun
// Keep nix/playwright.json matched to the Playwright version gstack uses.
// Playwright finds browsers only by exact revision, so when gstack bumps
// Playwright, the Nix-built Chromium bundle must follow.
//
// The update-pin workflow (.github/workflows/update-pin.yml) runs this on a
// schedule and opens an auto-merging PR when the pin drifts. By hand:
//   bun run update-pin            # match gstack's package.json
//   bun run update-pin 1.65.0     # force a specific version
//
// It reads gstack's package.json (not bun.lock) since the declared range is
// what gstack's own setup installs against — bun.lock is JSONC anyway.
//
// Requires Nix on PATH: download URLs and hashes come from the locked nixpkgs.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { $ } from "bun";

const GSTACK_PKG_URL = "https://raw.githubusercontent.com/garrytan/gstack/main/package.json";
const PIN_FILE = fileURLToPath(new URL("../nix/playwright.json", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const BROWSERS = ["chromium", "chromium-headless-shell"] as const;
const SYSTEMS = ["x86_64-linux", "aarch64-linux"] as const;
const FAKE_HASH = "sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export interface BrowserPin {
  revision: string;
  browserVersion: string;
  hashes: Record<string, string>;
}

export interface Pin {
  playwrightVersion: string;
  browsers: Record<string, BrowserPin>;
}

// Pull the declared playwright version out of gstack's package.json, stripping
// any range operator (e.g. "^1.58.2" -> "1.58.2").
export function parseGstackPlaywrightVersion(pkgJson: string): string {
  const pkg = JSON.parse(pkgJson) as { dependencies?: Record<string, string> };
  const version = pkg.dependencies?.playwright?.match(/(\d+\.\d+\.\d+)/)?.[1];
  if (!version) {
    throw new Error("could not find a playwright dependency in gstack's package.json");
  }
  return version;
}

// Pick the Chromium revisions from playwright-core's browsers.json.
export function chromiumRevisions(
  browsersJson: string,
): Record<string, Pick<BrowserPin, "revision" | "browserVersion">> {
  const { browsers } = JSON.parse(browsersJson) as {
    browsers: Array<{ name: string; revision: string; browserVersion?: string }>;
  };
  return Object.fromEntries(
    BROWSERS.map((name) => {
      const entry = browsers.find((browser) => browser.name === name);
      if (!entry?.browserVersion) {
        throw new Error(`playwright browsers.json has no ${name} with a browserVersion`);
      }
      return [name, { revision: entry.revision, browserVersion: entry.browserVersion }];
    }),
  );
}

// Read the real hash from the mismatch error of a fixed-output derivation.
export function parseGotHash(nixOutput: string): string | undefined {
  return nixOutput.match(/got:\s+(sha256-[A-Za-z0-9+/=]+)/)?.[1];
}

async function prefetchHash(
  nixpkgs: string,
  name: string,
  system: string,
  { revision, browserVersion }: Pick<BrowserPin, "revision" | "browserVersion">,
): Promise<string> {
  const downloads = `${nixpkgs}/pkgs/development/web/playwright/browser-downloads.nix`;
  const info = JSON.parse(
    await $`nix-instantiate --eval --json --strict ${downloads} --argstr name ${name} --argstr revision ${revision} --argstr browserVersion ${browserVersion}`.text(),
  ) as Record<string, { url: string; stripRoot: boolean }>;
  const download = info[system];
  if (!download) {
    throw new Error(`nixpkgs has no ${name} download for ${system}`);
  }
  const expr = `(import ${nixpkgs} { }).fetchzip { url = ${JSON.stringify(download.url)}; stripRoot = ${download.stripRoot}; hash = "${FAKE_HASH}"; }`;
  const result = await $`nix-build --no-out-link -E ${expr}`.nothrow().quiet();
  const hash = parseGotHash(result.stderr.toString());
  if (result.exitCode === 0 || !hash) {
    throw new Error(`could not prefetch ${download.url}:\n${result.stderr}`);
  }
  return hash;
}

async function main(): Promise<void> {
  const forced = process.argv[2];
  const version =
    forced ?? parseGstackPlaywrightVersion(await (await fetch(GSTACK_PKG_URL)).text());
  console.log(`• gstack Playwright version: ${version}`);

  const current = JSON.parse(readFileSync(PIN_FILE, "utf8")) as Pin;
  if (current.playwrightVersion === version) {
    console.log(`• pin already matches Playwright ${version} — up to date`);
    return;
  }

  const browsersUrl = `https://raw.githubusercontent.com/microsoft/playwright/v${version}/packages/playwright-core/browsers.json`;
  const response = await fetch(browsersUrl);
  if (!response.ok) {
    throw new Error(`request failed (${response.status}): ${browsersUrl}`);
  }
  const revisions = chromiumRevisions(await response.text());

  const nixpkgs = (await $`nix eval --raw --inputs-from ${REPO_ROOT} nixpkgs#path`.text()).trim();
  const browsers: Record<string, BrowserPin> = {};
  for (const [name, revision] of Object.entries(revisions)) {
    const hashes: Record<string, string> = {};
    for (const system of SYSTEMS) {
      console.log(`• prefetching ${name} ${revision.browserVersion} for ${system}…`);
      hashes[system] = await prefetchHash(nixpkgs, name, system, revision);
    }
    browsers[name] = { ...revision, hashes };
  }

  const pin: Pin = { playwrightVersion: version, browsers };
  writeFileSync(PIN_FILE, `${JSON.stringify(pin, null, 2)}\n`);
  console.log(`• pinned Playwright ${version} browsers`);
}

if (import.meta.main) {
  await main();
}
