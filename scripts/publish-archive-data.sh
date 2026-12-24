#!/usr/bin/env bash
set -euo pipefail

release_token=${GITHUB_TOKEN:?Missing GitHub Actions token}
unset GITHUB_TOKEN
if [[ "$EVENT_NAME" == repository_dispatch && "$ARCHIVE_REPO" != OpenST-mc/archive ]]; then
  echo "::error::Expected an OpenST-mc/archive dispatch" >&2
  exit 1
fi
if [[ -n "$ARCHIVE_SHA" || "$EVENT_NAME" == repository_dispatch ]]; then
  if [[ ! "$ARCHIVE_SHA" =~ ^[0-9a-f]{40}$ ]]; then
    echo "::error::Expected a full 40-character archive commit SHA" >&2
    exit 1
  fi
fi

fetch_website_main() {
  git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main
}

for attempt in 1 2 3; do
  fetch_website_main
  base=$(git rev-parse refs/remotes/origin/main)
  git switch --discard-changes --detach "$base"
  git submodule update --init --force -- content

  if [[ -n "$ARCHIVE_SHA" ]]; then
    git -C content fetch --no-tags https://github.com/OpenST-mc/archive.git \
      +refs/heads/main:refs/remotes/archive-release/main
    if ! git -C content merge-base --is-ancestor "$ARCHIVE_SHA" refs/remotes/archive-release/main; then
      echo "::error::Release $ARCHIVE_SHA is outside OpenST-mc/archive main history" >&2
      exit 1
    fi

    release_sha=$ARCHIVE_SHA
    if [[ "$EVENT_NAME" == repository_dispatch ]]; then
      # Older dispatches identify the source rather than its artifact.
      artifact_sha=$(git -C content log --first-parent --ancestry-path --max-parents=1 --format='%H %P' \
        --grep='^chore: 自动重建元数据、索引与图片 \[skip ci\]$' \
        "$ARCHIVE_SHA"..refs/remotes/archive-release/main |
        awk -v parent="$ARCHIVE_SHA" '$2 == parent { print $1 }')
      if [[ -n "$artifact_sha" ]]; then
        echo "Resolved archive source $ARCHIVE_SHA to its artifact commit $artifact_sha."
        release_sha=$artifact_sha
      fi
    fi

    pin=$(git rev-parse HEAD:content)
    if git -C content merge-base --is-ancestor "$release_sha" "$pin"; then
      echo "Release $release_sha is already pinned or older than $pin."
      exit 0
    fi
    if ! git -C content merge-base --is-ancestor "$pin" "$release_sha"; then
      echo "::error::Release $release_sha does not descend from current pin $pin" >&2
      exit 1
    fi
    git -C content switch --detach "$release_sha"
  fi

  # Validate the archive checkout that this attempt will stage.
  ARCHIVE_REVISION=$(git -C content rev-parse HEAD)
  export ARCHIVE_REVISION

  pnpm install --frozen-lockfile
  pnpm run build

  pnpm run check:types
  pnpm run format:check
  pnpm run lint
  pnpm run check:emoji
  pnpm run worker:check
  pnpm run test
  pnpm run check:paths
  pnpm exec playwright install-deps chromium
  pnpm exec playwright install chromium
  pnpm run test:e2e

  git add -- content
  if git diff --cached --quiet; then
    echo "Validated the current archive pin."
    exit 0
  fi
  git -c user.name='github-actions[bot]' \
    -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -m 'chore(archive): update validated archive pin'

  # GITHUB_TOKEN pushes do not trigger CI, so run the gates here.
  if GH_TOKEN="$release_token" GIT_TERMINAL_PROMPT=0 \
    git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin HEAD:refs/heads/main; then
    exit 0
  fi
  fetch_website_main
  if [[ $(git rev-parse refs/remotes/origin/main) == "$base" ]]; then
    echo "::error::Push failed without a concurrent main update" >&2
    exit 1
  fi
  echo "Website main advanced during validation (attempt $attempt of 3)."
done

echo "::error::Website main kept advancing; retry this release." >&2
exit 1
