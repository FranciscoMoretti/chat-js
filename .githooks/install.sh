#!/bin/sh
set -eu

cd "$(git rev-parse --show-toplevel)"
gitdir=$(git rev-parse --absolute-git-dir)
dir="$gitdir/chatjs-hooks"
# A plain --worktree config write can affect future worktrees on older repos.
key="includeIf.gitdir:$gitdir.path"
if [ "${1-}" = --remove ]; then
  git config --local --unset-all --fixed-value "$key" "$dir/config"
  exit 0
fi
case "$gitdir" in *[\[\*\?]*)
  echo "Cannot use a Git directory containing wildcard characters as a condition." >&2
  exit 1 ;;
esac
previous=$(git rev-parse --path-format=absolute --git-path hooks)
mkdir -p "$dir/active"
cp .githooks/package.json .githooks/bun.lock "$dir/"
(cd "$dir" && bun install --frozen-lockfile)
install -m 755 .githooks/pre-commit .githooks/pre-push "$dir/active/"
if [ "$previous" != "$dir/active" ]; then
  ln -sfn "$previous" "$dir/previous"
fi
previous=$(readlink "$dir/previous")
# Invoke the original by its own path. Managers such as Husky locate support
# files relative to $0, which a symlink in the new hooks directory would change.
for hook in "$previous"/*; do
  case "$hook" in */pre-commit|*/pre-push|*.sample) continue ;; esac
  if [ -f "$hook" ] && [ -x "$hook" ]; then
    install -m 755 .githooks/forward "$dir/active/$(basename "$hook")"
  fi
done
git config --file "$dir/config" core.hooksPath "$dir/active"
if ! git config --local --fixed-value --get "$key" "$dir/config" >/dev/null; then
  git config --local --add "$key" "$dir/config"
fi
if [ "$(git rev-parse --path-format=absolute --git-path hooks)" != "$dir/active" ]; then
  git config --local --unset-all --fixed-value "$key" "$dir/config"
  echo "An overriding hooks path is active. Left the existing hooks in place." >&2
  exit 1
fi
