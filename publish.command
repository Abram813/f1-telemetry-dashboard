#!/usr/bin/env bash
# Run from your Mac Terminal to publish a committed release.
set -euo pipefail
cd "$(dirname "$0")"
root="$PWD"
repo="https://github.com/Abram813/f1-telemetry-dashboard.git"
render_repo="https://github.com/Abram813/f1-telemetry-dashboard"
service="apexline-f1-telemetry"
base="936f7fd85713c615becd96de0b656890fa40cbfa"
if [[ -n "$(git status --porcelain --untracked-files=normal)" ]]; then
  echo "Commit the intended release changes first. Uncommitted files will not be uploaded."
  exit 1
fi
if ! gh auth status --hostname github.com >/dev/null 2>&1; then
  gh auth login --hostname github.com --web --git-protocol https
fi
git_with_gh() {
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' "$@"
}
git_with_gh fetch origin main
if git merge-base --is-ancestor origin/main HEAD; then
  git_with_gh push origin HEAD:main
elif git diff --quiet HEAD origin/main; then
  echo "GitHub already contains this release."
else
  # The original local repository was reconstructed from a source snapshot.
  # Apply the release to actual upstream history without force pushing.
  if [[ "$(git rev-parse origin/main)" != "$base" ]]; then
    echo "Remote main has moved. Reconcile changes before publishing; nothing overwritten."
    exit 1
  fi
  staging="$(mktemp -d)"
  trap 'rm -rf "$staging"' EXIT
  git diff --binary --full-index main HEAD > "$staging/apexline.patch"
  git_with_gh clone --branch main --single-branch "$repo" "$staging/release"
  (
    cd "$staging/release"
    [[ "$(git rev-parse HEAD)" == "$base" ]] || { echo "Remote main changed during checkout."; exit 1; }
    git apply --check --index "$staging/apexline.patch"
    git apply --index "$staging/apexline.patch"
    git diff --cached --check
    git commit -m "Release Apexline telemetry analytics and Render deployment"
    git_with_gh push origin HEAD:main
  )
fi
git_with_gh fetch origin main
if git diff --quiet HEAD origin/main && [[ "$(git branch --show-current)" != "release" ]]; then
  if ! git show-ref --verify --quiet refs/heads/release; then
    git switch -c release --track origin/main
  fi
fi
echo "GitHub release: $render_repo/commit/$(git rev-parse origin/main)"
if ! render whoami --output json >/dev/null 2>&1; then
  render login
fi
services_json="$(render services --output json)"
existing="$(printf '%s' "$services_json" | python3 -c '
import json,sys
name=sys.argv[1]
data=json.load(sys.stdin)
items=data if isinstance(data,list) else data.get("services",[])
for item in items:
    s=item.get("service",item)
    if s.get("name")==name:
        print(s.get("id","")); break
' "$service")"
if [[ -n "$existing" ]]; then
  echo "Existing Render service: $existing. Check its auto-deployment in Render Dashboard."
else
  # Static sites avoid an always-on compute instance. No paid plan is requested.
  render services create --name "$service" --type static_site \
    --repo "$render_repo" --branch main --auto-deploy \
    --build-command 'bash scripts/render-build.sh' --publish-directory dist/site \
    --env-var NODE_VERSION=24.11.1 --env-var PYTHON_VERSION=3.14.2 \
    --output json
fi
echo "Open https://dashboard.render.com/ to see the deployed URL and build logs."
