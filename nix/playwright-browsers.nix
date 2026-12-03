# Chromium bundle for the Playwright version gstack uses (playwright.json, kept current by `bun run update-pin`).
# Reuses the nixpkgs playwright-driver packaging with the Chrome for Testing builds for that version.
# NOTE: not plain playwright-driver: Playwright finds browsers only by exact revision, and nixpkgs lags gstack.
{ pkgs }:
let
  inherit (pkgs) lib;
  inherit (pkgs.stdenv.hostPlatform) system;
  pin = lib.importJSON ./playwright.json;

  browser =
    name:
    let
      inherit (pin.browsers.${name}) revision browserVersion hashes;
      download =
        (import "${pkgs.path}/pkgs/development/web/playwright/browser-downloads.nix" {
          inherit name revision browserVersion;
        }).${system};
    in
    lib.nameValuePair "${lib.replaceStrings [ "-" ] [ "_" ] name}-${revision}" (
      pkgs.playwright-driver.components.${name}.overrideAttrs {
        src = pkgs.fetchzip {
          inherit (download) url stripRoot;
          hash = hashes.${system};
        };
      }
    );
in
pkgs.linkFarm "playwright-browsers" (
  lib.listToAttrs (map browser (lib.attrNames pin.browsers))
)
