#!/bin/sh
# Links the Math Explainer skills into ~/.claude/skills so Claude Code can use them.
cd "$(dirname "$0")" || exit 1
HERE="$(pwd)"
mkdir -p "$HOME/.claude/skills"
for dir in skills/*/; do
  name="$(basename "$dir")"
  ln -sfn "$HERE/skills/$name" "$HOME/.claude/skills/$name"
  echo "linked $name"
done
