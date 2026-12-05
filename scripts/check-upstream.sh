#!/usr/bin/env bash
# Compares the pinned upstream generator commit (vendor/turtletools/VENDOR.md)
# with upstream's default branch. If relevant files changed, opens one issue,
# or edits the existing open one in place. Closes it once the pin catches up.
set -euo pipefail

UPSTREAM=SentientTurtle/EVE-TurtleTools
LABEL=upstream-update
TITLE="Upstream generator has updates"
PATHS_RE='^(eveicongenerator|evesharedcache|evestaticdata)/'

pinned="$(grep -oE 'Pinned commit: [0-9a-f]{40}' vendor/turtletools/VENDOR.md | grep -oE '[0-9a-f]{40}')"
branch="$(gh api "repos/$UPSTREAM" --jq .default_branch)"
head="$(gh api "repos/$UPSTREAM/commits/$branch" --jq .sha)"

existing="$(gh api "repos/$GITHUB_REPOSITORY/issues?state=open&labels=$LABEL&per_page=1" --jq '.[0].number // empty')"

relevant=0
ahead=0
list=""
if [ "$pinned" != "$head" ]; then
  cmp="$(gh api "repos/$UPSTREAM/compare/$pinned...$head")"
  ahead="$(jq -r .ahead_by <<<"$cmp")"
  relevant="$(jq -r --arg re "$PATHS_RE" '[.files[]?.filename | select(test($re))] | length' <<<"$cmp")"
  list="$(jq -r --arg re "$PATHS_RE" '[.files[]?.filename | select(test($re))] | .[:30][] | "- `" + . + "`"' <<<"$cmp")"
fi

if [ "$relevant" -eq 0 ]; then
  echo "Generator sources are current (pinned $pinned, upstream $head)."
  if [ -n "$existing" ]; then
    gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/$existing" -f state=closed -f state_reason=completed >/dev/null
    echo "Closed issue #$existing."
  fi
  exit 0
fi

body="$(cat <<MD
Upstream is ahead of the vendored generator and generator sources changed.

- Pinned: \`${pinned:0:12}\`
- Upstream latest (\`$branch\`): [\`${head:0:12}\`](https://github.com/$UPSTREAM/commit/$head)
- Commits behind: **$ahead**
- Diff: https://github.com/$UPSTREAM/compare/${pinned:0:12}...${head:0:12}

Changed files in the vendored directories (first 30):

$list

To update, follow the steps in \`vendor/turtletools/VENDOR.md\`.

_This issue is edited in place on each check and closed automatically once the pinned commit is current. Last checked: $(date -u '+%Y-%m-%d %H:%M UTC')._
MD
)"

if [ -n "$existing" ]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/$existing" -f body="$body" >/dev/null
  echo "Updated issue #$existing."
else
  gh api -X POST "repos/$GITHUB_REPOSITORY/labels" -f name="$LABEL" -f color=0e8a16 >/dev/null 2>&1 || true
  gh api -X POST "repos/$GITHUB_REPOSITORY/issues" -f title="$TITLE" -f body="$body" -f "labels[]=$LABEL" --jq '"Opened issue #" + (.number|tostring)'
fi
