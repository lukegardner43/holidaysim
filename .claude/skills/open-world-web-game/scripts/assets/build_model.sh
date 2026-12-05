#!/usr/bin/env bash
# Build Forma models into compressed glTF for the engine (OW.loadModel / instanceModel).
#   usage: build_model.sh OUT_DIR model.forma [more.forma ...]
# Per model: Forma (GLB + quad preview) → Blender packager (joined mesh, LOD chain, naming, pivot) → meshopt
# → OUT_DIR/<Model>.glb. Previews and .blend files go to OUT_DIR/.build/ (keep that out of the published site).
# Packager options come from a "# package: ..." line in the .forma file (default: --lods 0.5,0.25 --collision none).
# Needs node/npx and Blender's Python module (BPY_PY, default ~/bpy/bin/python):
#   python3.13 -m venv ~/bpy && ~/bpy/bin/pip install bpy
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$(mkdir -p "$1" && cd "$1" && pwd)"; shift
BPY="${BPY_PY:-$HOME/bpy/bin/python}"; W="$OUT/.build"; mkdir -p "$W"
[ -x "$BPY" ] || { echo "Blender's Python module not found at $BPY (see the header for the one-line install)" >&2; exit 1; }
for f in "$@"; do
  f="$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"; name="$(basename "$f" .forma)"
  opts="$(grep -m1 '^# package:' "$f" | sed 's/^# package://' || true)"; opts="${opts:- --lods 0.5,0.25 --collision none}"
  echo "== $name  ($opts )"
  npx -y forma-3d@0.4.5 eval --scene --strict --render "$W/$name.png" --view quad --out "$W/$name.raw.glb" "$f" | grep -E '^(OK|ERR|FAIL)' || true
  "$BPY" "$HERE/forma_to_blend.py" --glb "$W/$name.raw.glb" --name "$name" --engine generic $opts --formats blend,glb --out "$W/pkg_$name" > "$W/$name.pkg.log" 2>&1 || { tail -20 "$W/$name.pkg.log"; exit 1; }
  grep -o 'FORMA_TO_BLEND_REPORT.*' "$W/$name.pkg.log" | python3 -c 'import json,sys;r=json.loads(sys.stdin.read().split(" ",1)[1]);a=r["assets"][0];print("   size_m",a["size_m"],"| tris",[l["tris"] for l in a["lods"]] or "no LODs","| warnings",r["warnings"] or "none")'
  npx -y @gltf-transform/cli@4 meshopt "$W/pkg_$name/generic/$name.glb" "$OUT/$name.glb" 2>&1 | grep -E '→|error' || true
done
