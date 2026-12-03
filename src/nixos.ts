import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { $ } from "bun";

import { paths } from "./paths.ts";

const BROWSERS_CACHE = join(paths.root, "playwright-browsers-path");

let nixOSCache: boolean | undefined;

export function isNixOS(): boolean {
  if (nixOSCache === undefined) {
    nixOSCache =
      existsSync("/etc/os-release") && readFileSync("/etc/os-release", "utf8").includes("ID=nixos");
  }
  return nixOSCache;
}

// Nix expression for the browser bundle matching gstack's Playwright version,
// injected by the flake wrapper (see flake.nix and nix/playwright-browsers.nix).
function browsersNix(): string {
  const path = process.env.GARRY_PLAYWRIGHT_BROWSERS_NIX;
  if (!path?.startsWith("/nix/store/")) {
    throw new Error("GARRY_PLAYWRIGHT_BROWSERS_NIX is unset — install garry via its Nix flake on NixOS.");
  }
  return path;
}

// Playwright's prebuilt Chromium can't run against NixOS' non-FHS libraries, so
// on NixOS (nixBrowsers set) point Playwright at the Nix-built bundle and skip the
// download + host validation. An explicit override wins on every platform.
export function playwrightEnv(
  nixBrowsers: string | undefined,
  override: string | undefined,
  fallback: string,
): Record<string, string> {
  if (override) {
    return { PLAYWRIGHT_BROWSERS_PATH: override };
  }
  if (nixBrowsers) {
    return {
      PLAYWRIGHT_BROWSERS_PATH: nixBrowsers,
      PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1",
      PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS: "true",
    };
  }
  return { PLAYWRIGHT_BROWSERS_PATH: fallback };
}

let browsersPathCache: string | undefined;

export async function buildPlaywrightBrowsers(): Promise<string> {
  if (browsersPathCache) {
    return browsersPathCache;
  }

  const nixFile = browsersNix();
  const cached = readCachedBrowsersPath(nixFile);
  if (cached) {
    return (browsersPathCache = cached);
  }

  const result = await $`nix-build --no-out-link ${nixFile}`.quiet();
  const path = result.stdout.toString().trim().split("\n").pop() ?? "";
  if (!path.startsWith("/nix/store/")) {
    throw new Error(`nix-build did not return a store path: ${path}`);
  }
  cacheBrowsersPath(nixFile, path);
  return (browsersPathCache = path);
}

// Cache format: the Nix file that produced the path, then the path. The file's
// store path changes with the pin, nixpkgs, or the bundle expression, which
// invalidates the cache — the old store path can outlive all three, so
// existsSync alone is not enough.
export function parseBrowsersCache(text: string, nixFile: string): string | undefined {
  const [cachedNixFile, path] = text.split("\n");
  if (cachedNixFile === nixFile && path?.startsWith("/nix/store/")) {
    return path;
  }
  return undefined;
}

function readCachedBrowsersPath(nixFile: string): string | undefined {
  try {
    const path = parseBrowsersCache(readFileSync(BROWSERS_CACHE, "utf8"), nixFile);
    if (path && existsSync(path)) {
      return path;
    }
  } catch {
    // No cache yet.
  }
  return undefined;
}

function cacheBrowsersPath(nixFile: string, path: string): void {
  try {
    writeFileSync(BROWSERS_CACHE, `${nixFile}\n${path}\n`);
  } catch {
    // Best effort.
  }
}
