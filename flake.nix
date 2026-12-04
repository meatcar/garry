{
  description = "Run gstack (garrytan/gstack) with a separate home and Claude Code config";

  inputs = {
    nix-templates.url = "github:meatcar/nix-templates/release-26.11";
    nixpkgs.follows = "nix-templates/nixpkgs";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils, ... }:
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
        # Built on first use by src/nixos.ts, so only NixOS hosts fetch Chromium.
        playwright-browsers-nix = pkgs.writeText "playwright-browsers.nix" ''
          import ${./nix}/playwright-browsers.nix { pkgs = import ${nixpkgs} { system = "${system}"; }; }
        '';
      in {
        packages = {
          bun = pkgs.bun;
          default = pkgs.writeShellApplication {
            name = "garry";
            runtimeInputs = [ pkgs.bun ];
            text = ''
              export GARRY_PLAYWRIGHT_BROWSERS_NIX=${playwright-browsers-nix}
              exec bun "${garry-src}/src/cli.ts" "$@"
            '';
          };
        } // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
          playwright-browsers = import ./nix/playwright-browsers.nix { inherit pkgs; };
        };
      }
    );
}
