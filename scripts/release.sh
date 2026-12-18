#!/usr/bin/env bash
# HomeoStore — one-command release.
#
#   npm run release            # first time: releases the current version (1.0.0); after that: patch bump 1.0.0 → 1.0.1
#   npm run release minor      # 1.0.3 → 1.1.0
#   npm run release major      # 1.4.2 → 2.0.0
#   npm run release 1.2.0      # exact version
#   npm run release -- --dry   # show what would happen, change nothing
#
# It checks the code, bumps the version everywhere, moves "Unreleased" in CHANGELOG.md under the new
# version, writes RELEASE_NOTES.md, commits, tags vX.Y.Z, pushes, waits for GitHub Actions to build the
# Windows / macOS / Android installers, and prints the release link. Installed apps then see the update
# in Settings → App updates.
set -euo pipefail
cd "$(dirname "$0")/.."

BUMP="patch"; DRY=0
for a in "$@"; do case "$a" in --dry|--dry-run) DRY=1 ;; *) BUMP="$a" ;; esac; done

say()  { printf '\033[1;32m▶\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m✖\033[0m %s\n' "$*" >&2; exit 1; }

# ---- 1. preflight -------------------------------------------------------------
command -v git  >/dev/null || die "git is not installed"
command -v node >/dev/null || die "Node.js is not installed"
[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || die "Switch to the main branch first (git checkout main)"
[ -d .git/rebase-apply ] && die "A 'git am' is unfinished. Run: git am --abort"
git diff --quiet && git diff --cached --quiet || die "You have uncommitted changes. Commit them first:  git add -A && git commit -m \"…\""

say "Getting the latest from GitHub…"
git pull --rebase --quiet origin main
git fetch --tags --quiet origin

say "Checking the code…"
for f in www/js/*.js electron/*.js server.js scripts/*.js; do node --check "$f" || die "Syntax error in $f"; done
node -e '
  global.window = {}; require("./www/data/medicines.js"); require("./www/data/conditions.js");
  const ids = new Set(window.SEED_MEDICINES.map(m => m.id));
  const bad = window.SEED_CONDITIONS.flatMap(c => c.remedies.filter(r => !ids.has(r)));
  if (bad.length) { console.error("Unknown remedy ids in conditions:", bad.join(", ")); process.exit(1); }
' || die "Medicine data check failed"

# ---- 2. work out the new version ---------------------------------------------
CUR="$(node -p "require('./package.json').version")"
if [ -z "$(git tag -l 'v*')" ] && [ "$BUMP" = "patch" ]; then
  NEW="$CUR"                                   # very first release: publish the current version as-is
else
  NEW="$(node -e '
    const [c, b] = process.argv.slice(1);
    if (/^\d+\.\d+\.\d+$/.test(b)) { console.log(b); process.exit(0); }
    let [M, m, p] = c.split("-")[0].split(".").map(Number);
    if (b === "major") { M++; m = 0; p = 0; } else if (b === "minor") { m++; p = 0; } else if (b === "patch") { p++; }
    else { console.error("Unknown bump: " + b + " (use patch, minor, major or X.Y.Z)"); process.exit(1); }
    console.log([M, m, p].join("."));
  ' "$CUR" "$BUMP")"
fi
TAG="v$NEW"
git rev-parse -q --verify "refs/tags/$TAG" >/dev/null && die "$TAG already exists. Use: npm run release minor  (or a higher X.Y.Z)"
say "Releasing $TAG  (current: $CUR)"

if [ "$DRY" = 1 ]; then warn "Dry run: nothing changed."; exit 0; fi

# ---- 3. bump version, changelog and release notes -----------------------------
TODAY="$(date +%Y-%m-%d)"
node -e '
  const fs = require("fs"); const [v, day] = process.argv.slice(1);
  for (const f of ["package.json", "package-lock.json"]) {
    if (!fs.existsSync(f)) continue;
    const j = JSON.parse(fs.readFileSync(f, "utf8")); j.version = v;
    if (j.packages && j.packages[""]) j.packages[""].version = v;
    fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
  }
  // CHANGELOG: move the Unreleased section under the new version heading
  let cl = fs.existsSync("CHANGELOG.md") ? fs.readFileSync("CHANGELOG.md", "utf8") : "# Changelog\n\n";
  let notes = "";
  const head = "## [" + v + "] — " + day;
  if (!cl.includes("## [" + v + "]")) {
    const m = cl.match(/^## \[Unreleased\][^\n]*\n([\s\S]*?)(?=^## \[|(?![\s\S]))/m);
    notes = m ? m[1].trim() : "";
    if (!notes) notes = "### Changed\n- Maintenance and fixes.";
    if (m) cl = cl.replace(m[0], "## [Unreleased]\n\n" + head + "\n\n" + notes + "\n\n");
    else cl = cl.replace(/(# Changelog[^\n]*\n(?:[^\n#][^\n]*\n|\n)*)/, "$1## [Unreleased]\n\n" + head + "\n\n" + notes + "\n\n");
    fs.writeFileSync("CHANGELOG.md", cl);
  } else {
    const m = cl.match(new RegExp("^## \\[" + v.replace(/\./g, "\\.") + "\\][^\\n]*\\n([\\s\\S]*?)(?=^## \\[|(?![\\s\\S]))", "m"));
    notes = m ? m[1].trim() : "";
  }
  // RELEASE_NOTES.md = what changed + the download/install template
  const tpl = fs.readFileSync(".github/release-template.md", "utf8");
  fs.writeFileSync("RELEASE_NOTES.md", "## ✨ What’s new in " + v + "\n\n" + notes.replace(/^### /gm, "#### ") + "\n\n" + tpl);
' "$NEW" "$TODAY"
node scripts/write-version.js >/dev/null

# ---- 4. commit, tag, push -----------------------------------------------------
git add -A
git commit -q -m "Release $TAG"
git tag -a "$TAG" -m "HomeoStore $TAG"
say "Pushing $TAG to GitHub…"
git push --atomic --quiet origin main "$TAG"

REPO_URL="$(git remote get-url origin | sed -E 's#(git@github.com:|https://github.com/)#https://github.com/#; s#\.git$##')"

# ---- 5. wait for the installers -------------------------------------------------
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  say "Waiting for GitHub Actions to build Windows, macOS and Android (about 5–10 minutes)…"
  RUN=""
  for _ in $(seq 1 30); do
    RUN="$(gh run list --workflow build.yml --branch "$TAG" --limit 1 --json databaseId -q '.[0].databaseId' 2>/dev/null || true)"
    [ -n "$RUN" ] && break; sleep 4
  done
  if [ -n "$RUN" ]; then
    if gh run watch "$RUN" --exit-status --interval 15; then
      say "✅ $TAG is live: $REPO_URL/releases/tag/$TAG"
      echo "   Installed apps will see it in Settings → App updates → Check for updates."
    else
      warn "The build failed. See the log with:  gh run view $RUN --log-failed"
      warn "Fix it, then re-run the build:        gh run rerun $RUN --failed"
      exit 1
    fi
  else
    warn "Couldn't find the build. Check: $REPO_URL/actions"
  fi
else
  say "Pushed. The release appears in ~10 minutes at: $REPO_URL/releases/tag/$TAG"
  echo "   (Install the GitHub CLI and run 'gh auth login' to have this script wait and confirm.)"
fi
