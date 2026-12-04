#!/usr/bin/env bash
# Build Forma models into compressed glTF for the game.
#   usage: art/build.sh [art/<scene>/<Asset>.forma ...]     (default: every art/*/*.forma)
# Per asset: Forma (GLB + quad preview) → Blender packager (joined mesh, LOD chain, naming)
#            → meshopt compression → assets/<scene>/<Asset>.glb   (previews and .blend files go to art/.build/)
# Packager options come from a "# package: ..." line in the .forma file (default: --lods 0.5,0.25 --collision none).
# Needs node/npx and Blender's Python module. Set BPY_PY to that python (default ~/bpy/bin/python); install with:
#   python3.13 -m venv ~/bpy && ~/bpy/bin/pip install bpy
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BPY="${BPY_PY:-$HOME/bpy/bin/python}"
PKG="${FORMA_PACKAGER:-$ROOT/art/tools/forma_to_blend.py}"
[ -x "$BPY" ] || { echo "Blender's Python module not found at $BPY (see header for the one-line install)" >&2; exit 1; }
W="$ROOT/art/.build"; mkdir -p "$W"
files=("$@"); [ ${#files[@]} -gt 0 ] || mapfile -t files < <(ls "$ROOT"/art/*/*.forma)
for f in "${files[@]}"; do
  f="$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"; name="$(basename "$f" .forma)"; scene="$(basename "$(dirname "$f")")"
  opts="$(grep -m1 '^# package:' "$f" | sed 's/^# package://' || true)"; opts="${opts:- --lods 0.5,0.25 --collision none}"
  echo "== $scene/$name  ($opts )"
  npx -y forma-3d@0.4.5 eval --scene --strict --render "$W/$name.png" --view quad --out "$W/$name.raw.glb" "$f" | grep -E '^(OK|ERR|FAIL)' || true
  "$BPY" "$PKG" --glb "$W/$name.raw.glb" --name "$name" --engine generic $opts --formats blend,glb --out "$W/pkg_$name" > "$W/$name.pkg.log" 2>&1 || { tail -20 "$W/$name.pkg.log"; exit 1; }
  grep -o 'FORMA_TO_BLEND_REPORT.*' "$W/$name.pkg.log" | python3 -c 'import json,sys;r=json.loads(sys.stdin.read().split(" ",1)[1]);a=r["assets"][0];print("   size_m",a["size_m"],"| tris",[l["tris"] for l in a["lods"]] or "no LODs","| warnings",r["warnings"] or "none")'
  mkdir -p "$ROOT/assets/$scene"
  npx -y @gltf-transform/cli@4 meshopt "$W/pkg_$name/generic/$name.glb" "$ROOT/assets/$scene/$name.glb" 2>&1 | grep -E '→|error' || true
done
