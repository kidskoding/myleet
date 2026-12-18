{pkgs, inputs, ...}: let
  unstable = import inputs.nixpkgs-unstable {inherit (pkgs.stdenv) system;};
in {
  languages.rust = {
    enable = true;
    toolchainFile = ./rust-toolchain.toml;
  };

  languages.javascript = {
    enable = true;
    bun.enable = true;
  };

  languages.python = {
    enable = true;
    uv.enable = true;
  };

  # A global UV_NO_PROJECT=1 makes `uv run` skip pyproject.toml, so ruff, ty, pytest and mdformat go missing.
  env.UV_NO_PROJECT = "0";

  # wasm-pack fetches the wasm-bindgen that matches Cargo.lock.
  packages = with pkgs; [
    bacon
    cargo-chef
    cargo-generate
    cargo-info
    cargo-lambda
    cargo-seek
    irust
    rusty-man
    trunk
    wasm-pack
    # must match the worker crate version in worker/Cargo.lock
    unstable.worker-build

    git
    just
    
    # execute wrangler with bun: `bunx wrangler dev` (nix version is not up to date)
    # wrangler
  ];
}
