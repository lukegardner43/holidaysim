#!/usr/bin/env bash
# Build characters for the open-world engine: MakeHuman (CC0) body + clothes + hair cards → skinned glb → meshopt.
#   usage: build.sh characters.json OUT_DIR [name ...]        (default: every character in the spec)
# Needs Blender's Python module (BPY_PY, default ~/bpy/bin/python; install: python3.13 -m venv ~/bpy && ~/bpy/bin/pip install bpy)
# and MakeHuman's data as a sparse clone (MH_DATA points at its makehuman/data folder; this is the default location):
#   git clone --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman ~/makehumancommunity/makehuman
#   cd ~/makehumancommunity/makehuman && git config gc.auto 0 && git sparse-checkout set --no-cone /LICENSE.ASSETS.md \
#     /makehuman/data/3dobjs/base.obj /makehuman/data/rigs/default.mhskel /makehuman/data/rigs/default_weights.mhw \
#     '/makehuman/data/targets/macrodetails/*' '/makehuman/data/targets/expression/units/caucasian/*'
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; SPEC="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"; shift 2
BPY="${BPY_PY:-$HOME/bpy/bin/python}"; RAW="$(mktemp -d)"
CHAR_OUT="$RAW" "$BPY" "$HERE/build_people.py" "$SPEC" "$@" 2>&1 | grep -E ' ok |Error|Traceback|line [0-9]' || true
for f in "$RAW"/*.glb; do n="$(basename "$f")"
  npx -y @gltf-transform/cli@4 meshopt "$f" "$OUT/$n" 2>&1 | grep -E 'error' || true
  echo "   $n → $OUT/$n $(( $(stat -c %s "$OUT/$n") / 1024 )) KB"; done
rm -rf "$RAW"
