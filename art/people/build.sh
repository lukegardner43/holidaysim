#!/usr/bin/env bash
# Build the family as skinned, compressed glTF people for the game.
#   usage: art/people/build.sh [mum dad nana papa auntie toddler vendor]   (default: everyone)
# MakeHuman (CC0) base mesh + targets → art/people/build_people.py (Blender's Python) → art/.build/people/<name>.glb
# → meshopt compression → assets/people/<name>.glb.  Needs Blender's Python module (BPY_PY, default ~/bpy/bin/python)
# and MakeHuman's data (CC0 assets), fetched once as a sparse clone; point MH_DATA at its makehuman/data folder:
#   git clone --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman ~/makehumancommunity/makehuman
#   cd ~/makehumancommunity/makehuman && git config gc.auto 0 && git sparse-checkout set --no-cone /LICENSE.ASSETS.md \
#     /makehuman/data/3dobjs/base.obj /makehuman/data/rigs/default.mhskel /makehuman/data/rigs/default_weights.mhw \
#     '/makehuman/data/targets/macrodetails/*' '/makehuman/data/targets/expression/units/caucasian/*'
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BPY="${BPY_PY:-$HOME/bpy/bin/python}"
"$BPY" "$ROOT/art/people/build_people.py" "$@" 2>&1 | grep -E ' ok |Error|Traceback|line [0-9]' || true
mkdir -p "$ROOT/assets/people"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=(mum dad nana papa auntie toddler vendor)
for n in "${names[@]}"; do
  npx -y @gltf-transform/cli@4 meshopt "$ROOT/art/.build/people/$n.glb" "$ROOT/assets/people/$n.glb" 2>&1 | grep -E 'error' || true
  echo "   $n → assets/people/$n.glb $(( $(stat -c %s "$ROOT/assets/people/$n.glb") / 1024 )) KB"
done
