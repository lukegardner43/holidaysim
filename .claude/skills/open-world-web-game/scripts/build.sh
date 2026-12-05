#!/usr/bin/env bash
# Build a game folder into one index.html: page + Three.js r128 (+ glTF loader and meshopt decoder) + engine + game.
#   usage: build.sh GAME_DIR
# GAME_DIR/src holds head.html, *_data.js (baked world data), game.js and tail.html. The engine comes from
# GAME_DIR/engine if the game keeps its own copy (recommended once it is released), else from this skill.
set -euo pipefail
SK="$(cd "$(dirname "$0")/.." && pwd)"; G="$(cd "${1:-.}" && pwd)"; S="$G/src"
ENG="$SK/engine"; [ -d "$G/engine" ] && ENG="$G/engine"
for f in head.html game.js tail.html; do [ -f "$S/$f" ] || { echo "missing $S/$f" >&2; exit 1; }; done
js="$(mktemp --suffix=.js)"; trap 'rm -f "$js"' EXIT
cat "$ENG"/[0-9]*.js > "$js"; for d in "$S"/*_data.js; do [ -f "$d" ] && cat "$d" >> "$js"; done; cat "$S/game.js" >> "$js"
node --check "$js"
{ cat "$S/head.html" "$ENG/vendor/three.html" "$ENG/vendor/three-addons.html"; echo '<script>'; cat "$js"; echo '</script>'; cat "$S/tail.html"; } > "$G/index.html"
echo "built $G/index.html ($(( $(stat -c %s "$G/index.html") / 1024 )) KB)"
