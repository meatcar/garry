{
  description = "Run gstack (garrytan/gstack) with a separate home and Claude Code config";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";
    # gstack-playwright-version: 1.58.2
    # Pinned so playwright-driver matches gstack's Playwright version (see src/nixos.ts).
    # NOTE: separate from nixpkgs: Playwright needs browsers for its exact version; gstack bumps it off the NixOS release cycle.
    # The update-pin workflow (or `bun run update-pin`) keeps marker + rev + lock in sync.
    nixpkgs-playwright.url = "github:NixOS/nixpkgs/7f6a6fb1c76e09426d6125e7e2543efe2a7f74e3";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, nixpkgs-playwright, flake-utils }:
    flake-utils.lib.eachSystem [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ] (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
        garry-src = pkgs.stdenv.mkDerivation {
          pname = "garry-src";
          version = "0.1.0";
          src = ./.;
          dontBuild = true;
          installPhase = ''
            mkdir -p $out
            cp -r src $out/
          '';
        };
      in {
        packages.bun = pkgs.bun;
        packages.default = pkgs.writeShellApplication {
          name = "garry";
          runtimeInputs = [ pkgs.bun ];
          # Hand src/nixos.ts the pinned nixpkgs so it builds the matching Chromium.
          text = ''
            export GARRY_PLAYWRIGHT_NIXPKGS=${nixpkgs-playwright}
            exec bun "${garry-src}/src/cli.ts" "$@"
          '';
        };
      }
    );
}
