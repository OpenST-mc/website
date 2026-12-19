#!/usr/bin/env bash
set -euo pipefail

# Local and CI builds provide Go explicitly.
# Bootstrap Linux hosting builds when compatible Go is absent.
if command -v go >/dev/null 2>&1; then
  go_version=$(go env GOVERSION)
  if [[ "$go_version" =~ ^go1\.([0-9]+)(\.|$) ]] && (( BASH_REMATCH[1] >= 24 )); then
    exec pnpm run build
  fi
fi

if [[ $(uname -s) != Linux ]]; then
  echo 'Install Go 1.24+ before building this website.' >&2
  exit 1
fi

case $(uname -m) in
  x86_64)
    go_arch=amd64
    go_sha=675c26c449cbb18fc24b74650de1eabbae6e16f64326fd85a283fb3b58280685
    ;;
  aarch64|arm64)
    go_arch=arm64
    go_sha=51798d2c42d0e1c6ed7fd9f48728b4193abac9e8aad6dbac2fe96a81f5909bda
    ;;
  *)
    echo 'Go bootstrap supports Linux amd64/arm64 only.' >&2
    exit 1
    ;;
esac

go_cache="$(pwd)/.cache/go-bootstrap"
mkdir -p "$go_cache"
go_archive="$go_cache/go1.27.0.linux-$go_arch.tar.gz"
if [[ ! -f "$go_archive" ]]; then
  curl --fail --location --proto '=https' --retry 2 --max-time 180 \
    "https://go.dev/dl/go1.27.0.linux-$go_arch.tar.gz" --output "$go_archive"
fi
printf '%s  %s\n' "$go_sha" "$go_archive" | sha256sum --check --status
tar -xzf "$go_archive" -C "$go_cache"
export PATH="$go_cache/go/bin:$PATH"
exec pnpm run build
