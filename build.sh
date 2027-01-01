#!/bin/sh
# Compiles the Blood kernel to WebAssembly and embeds it in web/core.js.
set -eu
cd "$(dirname "$0")"
mkdir -p build
(cd core && blood build clash --target wasm32-unknown-unknown --emit cdylib -o ../build/core.wasm)
{ printf 'const CORE_WASM = "'; base64 < build/core.wasm | tr -d '\n'; printf '";\n'; } > web/core.js
