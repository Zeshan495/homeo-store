#!/usr/bin/env bash
# HomeoStore — create the GitHub repo and publish the first release, in one go.
#   bash scripts/publish-first-time.sh      (run inside the project folder)
# 1) checks git, node and the GitHub CLI
# 2) creates github.com/Zeshan495/homeo-store (public) and pushes
# 3) waits for the Windows / macOS / Android build to pass
# 4) publishes release v1.0.0 with all installers (npm run release)
set -euo pipefail
GH_REPO="Zeshan495/homeo-store"
DIR="$(cd "$(dirname "$0")/.." && pwd)"

ok()   { printf '\033[1;32m✔\033[0m %s\n' "$*"; }
step() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

step "Checking tools"
command -v git >/dev/null  || die "git is missing (install Xcode command line tools: xcode-select --install)"
command -v node >/dev/null || die "Node.js is missing (brew install node)"
command -v gh >/dev/null   || die "GitHub CLI is missing (brew install gh)"
gh auth status >/dev/null 2>&1 || die "Not logged in to GitHub. Run: gh auth login"
[ -d "$DIR/.git" ] || die "Not a git project: $DIR"
ok "git, node and gh are ready"

step "Preparing the project"
cd "$DIR"
git checkout -q main 2>/dev/null || git checkout -q -b main
for t in $(git tag -l 'v*'); do git tag -d "$t" >/dev/null; done
ok "Project ready ($(git log --oneline -1))"

step "Creating github.com/$GH_REPO"
git remote remove origin 2>/dev/null || true
if gh repo view "$GH_REPO" >/dev/null 2>&1; then
  ok "Repository already exists, using it"
  git remote add origin "https://github.com/$GH_REPO.git"
  git push -q -u origin main --force
else
  gh repo create "$GH_REPO" --public \
    --description "Offline homeopathic store manager — medicines (English & Urdu), stock, invoices, customers. Windows, macOS & Android." \
    --source=. --remote=origin --push >/dev/null
  ok "Created and pushed"
fi
gh repo edit "$GH_REPO" --homepage "https://github.com/$GH_REPO/releases/latest" \
  --add-topic homeopathy,pharmacy,inventory,invoicing,point-of-sale,urdu,offline-first,electron,capacitor \
  --enable-wiki=false --enable-projects=false >/dev/null 2>&1 || true
git push -q origin --delete $(git ls-remote --tags origin 'v*' | awk '{print $2}' | sed 's#refs/tags/##' | grep -v '\^{}' ) 2>/dev/null || true

step "Waiting for GitHub to build Windows, macOS and Android (about 5–10 minutes)"
SHA="$(git rev-parse HEAD)"; RUN=""
for _ in $(seq 1 40); do
  RUN="$(gh run list -R "$GH_REPO" --workflow build.yml --limit 10 --json databaseId,headSha -q ".[] | select(.headSha==\"$SHA\") | .databaseId" 2>/dev/null | head -1 || true)"
  [ -n "$RUN" ] && break; sleep 5
done
[ -n "$RUN" ] || die "The build did not start. Open https://github.com/$GH_REPO/actions and check that Actions are enabled."
if ! gh run watch "$RUN" -R "$GH_REPO" --exit-status --interval 15; then
  echo; gh run view "$RUN" -R "$GH_REPO" --log-failed 2>/dev/null | tail -60
  die "The build failed (log above). Send it to Claude; nothing was released."
fi
ok "All three builds passed"

step "Publishing release v1.0.0"
bash scripts/release.sh
