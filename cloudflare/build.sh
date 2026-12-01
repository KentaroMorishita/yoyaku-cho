#!/usr/bin/env bash
# Seseragi を process 向けにコンパイルし、マイグレーションの SQL を Worker から読める形にする。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export PATH="${HOME}/.seseragi/bin:${HOME}/.bun/bin:${PATH}"

rm -rf cloudflare/generated
seseragi build . --target process --out-dir cloudflare/generated
node cloudflare/embed-sql.mjs
echo "cloudflare/generated にコンパイル結果を書きました"
