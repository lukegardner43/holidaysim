#!/usr/bin/env python3
# Vendored from the forma-game-assets skill (packager: LODs, collision, naming). Kept here so art/build.sh works anywhere.
"""
forma_to_blend.py - package Forma scene exports (.glb) into game-ready Blender files.

Takes one or more GLBs written by `forma eval --scene --out asset.glb ...` and produces:
  * a .blend with one collection per asset (LOD0, LODs, collision), metres, Z-up
  * engine files per asset: FBX for Unreal / Unity, GLB for Godot / generic
  * a JSON report (sizes, triangles per LOD, materials, collision) for checking

Run it with any Python; it re-launches itself inside Blender if bpy is not importable
(finds $BLENDER_BIN, `blender` on PATH, or the standard Windows/macOS install folders):
    python forma_to_blend.py --glb crate.glb --name Crate --engine unreal --out build
or explicitly:
    blender --background --factory-startup --python forma_to_blend.py -- --glb crate.glb --engine unreal
or with the bpy module (`pip install bpy` in a venv; bpy 5.x needs Python 3.13).

Pivot: by default a single asset keeps forma's origin (model it where the pivot should be: base on z=0,
centred, or a weapon's grip on the origin). With --kit the default is bottom-centre of each asset;
use --pivot corner for modular pieces (bbox min rounded to --grid).

Asset grouping
  default : each --glb file becomes ONE asset; all its render parts are joined into one mesh
            (materials kept as slots). Name = --name, else the file name.
  --kit   : every top-level node in the GLB is its own asset. A forma group("SM_Wall_A") is one asset
            (its children joined); an ungrouped part is one asset named after the part.

Collision
  Parts named UCX_*, UBX_*, USP_*, UCP_* or COL_* are treated as authored collision (never rendered,
  never joined). In --kit mode they belong to the asset whose group they are in, or whose name they
  carry (UCX_SM_Crate_00 -> SM_Crate). If an asset has none, --collision decides:
    hull  : one convex hull of the whole asset (default)
    parts : one convex hull per forma part (good for tables, arches, fences built from separate parts)
    box   : one axis-aligned box
    none  : no collision
"""

import argparse
import json
import math
import os
import re
import sys

def _find_blender():
    """Locate a Blender executable: $BLENDER_BIN, PATH, then the usual install folders."""
    import glob
    import shutil
    env = os.environ.get("BLENDER_BIN", "").strip()
    if env and os.path.exists(env):
        return env
    for name in ("blender", "blender.exe"):
        hit = shutil.which(name)
        if hit:
            return hit
    candidates = ["/Applications/Blender.app/Contents/MacOS/Blender"]
    candidates += sorted(glob.glob(r"C:\Program Files\Blender Foundation\Blender*\blender.exe"), reverse=True)
    candidates += sorted(glob.glob(os.path.expanduser("~/blender*/blender")), reverse=True)
    candidates += ["/snap/bin/blender", "/usr/bin/blender", "/usr/local/bin/blender"]
    return next((c for c in candidates if os.path.exists(c)), None)


try:
    import bpy
    import bmesh
    from mathutils import Matrix, Vector
except ImportError:
    if __name__ == "__main__":
        import subprocess
        blender = _find_blender()
        if blender:
            user_args = sys.argv[1:]
            if user_args and user_args[0] == "--":
                user_args = user_args[1:]
            cmd = [blender, "--background", "--factory-startup", "--python", os.path.abspath(__file__),
                   "--python-exit-code", "1", "--", *user_args]
            sys.exit(subprocess.call(cmd))
    sys.exit(
        "forma_to_blend.py needs Blender. Install Blender (or set BLENDER_BIN to its executable), or install\n"
        "Blender's Python module in a venv:  pip install bpy   (bpy 5.x wheels need Python 3.13, ~1 GB)"
    )

COLLISION_RE = re.compile(r"^(UCX|UBX|USP|UCP|COL)_", re.IGNORECASE)

PROFILES = {
    #           LOD ratios     files                material prefix  mesh prefix
    "unreal":  dict(lods=[0.5, 0.25], formats=["blend", "fbx"], mat_prefix="M_", mesh_prefix="SM_"),
    "unity":   dict(lods=[0.5, 0.25], formats=["blend", "fbx"], mat_prefix="", mesh_prefix=""),
    "godot":   dict(lods=[],          formats=["blend", "glb"], mat_prefix="", mesh_prefix=""),
    "generic": dict(lods=[],          formats=["blend", "glb"], mat_prefix="", mesh_prefix=""),
}


# --------------------------------------------------------------------------- arguments

def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]
    p = argparse.ArgumentParser(description="Package forma GLB exports into game-ready .blend/FBX/GLB")
    p.add_argument("--glb", action="append", required=True, help="forma --scene GLB (repeatable)")
    p.add_argument("--out", default=None, help="output folder (default: next to the first GLB)")
    p.add_argument("--name", default=None, help="asset name (single-asset mode, one --glb)")
    p.add_argument("--blend-name", default=None, help="name of the .blend file (default: first asset name)")
    p.add_argument("--kit", action="store_true", help="each top-level node / group is its own asset")
    p.add_argument("--engine", choices=sorted(PROFILES), default="generic")
    p.add_argument("--lods", default=None, help="decimate ratios for LOD1.., e.g. 0.5,0.25 ('none' for no LODs)")
    p.add_argument("--min-lod-tris", type=int, default=300,
                   help="skip LODs for assets whose LOD0 has fewer triangles than this (default 300)")
    p.add_argument("--collision", choices=["hull", "parts", "box", "none"], default="hull")
    p.add_argument("--max-hull-verts", type=int, default=32)
    p.add_argument("--pivot", choices=["bottom", "center", "corner", "keep"], default=None,
                   help="keep = forma's world origin (default for single assets: model the asset where its pivot "
                        "should be); bottom = centre of footprint at floor level (default with --kit); "
                        "corner = min x/y/z snapped to --grid (modular kit pieces)")
    p.add_argument("--grid", type=float, default=0.5,
                   help="corner pivots are rounded to this grid in metres so trim that sticks out does not shift "
                        "the pivot (0 = no rounding)")
    p.add_argument("--prefix", default=None, help="mesh name prefix (default SM_ for unreal, none otherwise)")
    p.add_argument("--material-prefix", default=None, help="material name prefix (default M_ for unreal)")
    p.add_argument("--lightmap", action="store_true", help="add a second UV channel packed for lightmaps")
    p.add_argument("--formats", default=None, help="comma list from blend,fbx,glb (default per engine)")
    p.add_argument("--report", default=None, help="write the JSON report here (default <out>/report.json)")
    return p.parse_args(argv)


# --------------------------------------------------------------------------- helpers

def sanitize(name):
    name = re.sub(r"\.\d{3}$", "", name)          # Blender duplicate suffixes
    name = re.sub(r"[^A-Za-z0-9_]+", "_", name).strip("_")
    return name or "Asset"


def with_prefix(name, prefix):
    if not prefix or name.lower().startswith(prefix.lower()):
        return name
    return prefix + name


def tri_count(mesh):
    return sum(len(p.vertices) - 2 for p in mesh.polygons)


def world_bbox(objs):
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def link_only(obj, coll):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    coll.objects.link(obj)


def bake_world_transform(obj):
    """Make mesh data single-user, bake the world matrix into it, clear parent and transform."""
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    mw = obj.matrix_world.copy()
    obj.parent = None
    obj.data.transform(mw)
    obj.matrix_world = Matrix.Identity(4)


def join_objects(objs, name):
    """Join mesh objects into the first one (materials kept as slots)."""
    target = objs[0]
    if len(objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        with bpy.context.temp_override(active_object=target, object=target,
                                       selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
    target.name = name
    target.data.name = name
    return target


def non_manifold_edges(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    n = sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()
    return n


def mesh_volume(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    vol = abs(bm.calc_volume(signed=False))
    bm.free()
    return vol


def farthest_points(points, k):
    """Deterministic farthest-point sampling: keeps extremes, so the hull stays tight."""
    if len(points) <= k:
        return list(points)
    centre = sum(points, Vector()) / len(points)
    chosen = [max(points, key=lambda p: (p - centre).length)]
    dist = [(p - chosen[0]).length for p in points]
    while len(chosen) < k:
        i = max(range(len(points)), key=dist.__getitem__)
        chosen.append(points[i])
        for j, p in enumerate(points):
            d = (p - points[i]).length
            if d < dist[j]:
                dist[j] = d
    return chosen


def hull_from_points(points, name, max_verts):
    def build(pts):
        bm = bmesh.new()
        vs = [bm.verts.new(p) for p in pts]
        res = bmesh.ops.convex_hull(bm, input=vs)
        junk = list(set(res["geom_interior"]) | set(res["geom_unused"]))
        if junk:
            bmesh.ops.delete(bm, geom=[g for g in junk if isinstance(g, bmesh.types.BMVert)], context="VERTS")
        return bm

    bm = build(points)
    if len(bm.verts) > max_verts:
        hull_pts = [v.co.copy() for v in bm.verts]
        bm.free()
        bm = build(farthest_points(hull_pts, max_verts))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def box_mesh(lo, hi, name):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    size = hi - lo
    centre = (lo + hi) / 2
    for v in bm.verts:
        v.co = Vector((v.co.x * size.x, v.co.y * size.y, v.co.z * size.z)) + centre
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def add_lightmap_uv(obj):
    me = obj.data
    if "Lightmap" in me.uv_layers:
        return
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    lm = me.uv_layers.new(name="Lightmap")
    me.uv_layers.active = lm
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.lightmap_pack(PREF_CONTEXT="ALL_FACES", PREF_PACK_IN_ONE=True, PREF_MARGIN_DIV=0.2)
    bpy.ops.object.mode_set(mode="OBJECT")
    me.uv_layers.active = me.uv_layers[0]
    me.uv_layers[0].active_render = True


# --------------------------------------------------------------------------- import & grouping

def material_signature(m):
    if not m.use_nodes or not m.node_tree:
        return None
    bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return None
    sig = []
    for key in ("Base Color", "Metallic", "Roughness", "Alpha", "Emission Color", "Emission Strength",
                "Transmission Weight", "IOR"):
        if key in bsdf.inputs and not bsdf.inputs[key].is_linked:
            v = bsdf.inputs[key].default_value
            sig.append(tuple(round(x, 4) for x in v) if hasattr(v, "__len__") else round(v, 4))
        else:
            sig.append("linked" if key in bsdf.inputs else None)
    return tuple(sig)


def dedupe_materials(warnings):
    """forma writes one glTF material per mat() call; merge same-named twins, flag real clashes."""
    groups = {}
    for m in bpy.data.materials:
        groups.setdefault(re.sub(r"\.\d{3}$", "", m.name), []).append(m)
    for base, ms in groups.items():
        if len(ms) < 2:
            continue
        ms.sort(key=lambda m: m.name)
        keep = ms[0]
        for m in ms[1:]:
            if material_signature(m) == material_signature(keep):
                m.user_remap(keep)
                bpy.data.materials.remove(m)
            else:
                warnings.append(f"two different materials are both named '{base}' (kept as {m.name}); "
                                f"use one material macro per name in the .forma file")


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, merge_vertices=True)
    return [o for o in bpy.data.objects if o not in before]


def mesh_descendants(obj):
    out = [obj] if obj.type == "MESH" else []
    for c in obj.children:
        out += mesh_descendants(c)
    return out


def gather_assets(args, prof, warnings):
    """Returns list of dicts: {name, render:[objs], authored_col:[objs]} with transforms baked."""
    prefix = prof["mesh_prefix"] if args.prefix is None else args.prefix
    assets, loose_col = [], []

    for path in args.glb:
        new = import_glb(path)
        dedupe_materials(warnings)
        stem = sanitize(os.path.splitext(os.path.basename(path))[0])
        roots = [o for o in new if o.parent is None]
        if args.kit:
            groups = [(sanitize(r.name), mesh_descendants(r)) for r in roots]
        else:
            name = sanitize(args.name) if (args.name and len(args.glb) == 1) else stem
            groups = [(name, [m for r in roots for m in mesh_descendants(r)])]

        for gname, meshes in groups:
            col = [m for m in meshes if COLLISION_RE.match(m.name)]
            ren = [m for m in meshes if m not in col]
            if not ren:                      # a top-level collision part on its own
                loose_col += col
                continue
            assets.append(dict(name=with_prefix(gname, prefix), base=gname, render=ren, authored=col,
                               source=os.path.basename(path)))

        for o in new:                        # bake transforms now that hierarchy has been read
            if o.type == "MESH":
                bake_world_transform(o)
        for o in new:
            if o.type == "EMPTY":
                bpy.data.objects.remove(o, do_unlink=True)

    # hand loose authored collision parts to the asset whose name they carry
    for c in loose_col:
        key = COLLISION_RE.sub("", c.name)
        key = re.sub(r"(_\d+)?(\.\d{3})?$", "", key).lower()
        match = [a for a in assets if key in (a["name"].lower(), a["base"].lower())]
        if not match and len(assets) == 1:
            match = assets
        if match:
            match[0]["authored"].append(c)
        else:
            print(f"WARNING: collision part {c.name} matches no asset; dropped")
            bpy.data.objects.remove(c, do_unlink=True)
    return assets


# --------------------------------------------------------------------------- per-asset build

def collision_name(engine, asset, kind, i):
    if engine == "unreal":
        tag = {"box": "UBX", "sphere": "USP", "capsule": "UCP"}.get(kind, "UCX")
        return f"{tag}_{asset}_{i:02d}"
    if engine == "godot":
        return f"{asset}_Collision_{i:02d}-convcolonly"
    return f"{asset}_Collision_{i:02d}"


def build_asset(a, args, prof, root_coll, warnings, notes):
    engine = args.engine
    name = a["name"]
    coll = bpy.data.collections.new(name)
    root_coll.children.link(coll)

    parts_snapshot = []
    if args.collision == "parts" and not a["authored"]:
        for o in a["render"]:
            parts_snapshot.append([v.co.copy() for v in o.data.vertices])

    lod0 = join_objects(a["render"], name)
    link_only(lod0, coll)

    # pivot
    lo, hi = world_bbox([lod0])
    if args.pivot == "bottom":
        pivot = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    elif args.pivot == "center":
        pivot = (lo + hi) / 2
    elif args.pivot == "corner":
        g = args.grid
        pivot = Vector([round(c / g) * g for c in lo]) if g > 0 else lo.copy()
    else:
        pivot = Vector((0, 0, 0))
    shift = Matrix.Translation(-pivot)
    lod0.data.transform(shift)

    # materials
    mprefix = prof["mat_prefix"] if args.material_prefix is None else args.material_prefix
    for slot in lod0.material_slots:
        if slot.material and mprefix and not slot.material.name.startswith(mprefix):
            slot.material.name = mprefix + slot.material.name
    mats = [s.material.name for s in lod0.material_slots if s.material]
    if len(mats) > 3:
        warnings.append(f"{name}: {len(mats)} material slots (aim for 3 or fewer per asset)")

    if args.lightmap:
        add_lightmap_uv(lod0)

    # LODs
    ratios = prof["lods"] if args.lods is None else (
        [] if args.lods.strip().lower() in ("", "none", "0") else [float(r) for r in args.lods.split(",")])
    if engine == "godot" and ratios:
        warnings.append("godot: Godot generates mesh LODs on import; --lods ignored")
        ratios = []
    base_tris = tri_count(lod0.data)
    if ratios and base_tris < args.min_lod_tris:
        notes.append(f"{name}: LOD0 is only {base_tris} tris, so no LODs were made (--min-lod-tris)")
        ratios = []
    ratios = [r for r in ratios if base_tris * r >= 32]     # never decimate below ~32 tris
    lods = [lod0]
    for n, r in enumerate(ratios, start=1):
        c = lod0.copy()
        c.data = lod0.data.copy()
        coll.objects.link(c)
        m = c.modifiers.new("Decimate", "DECIMATE")
        m.ratio = r
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(c.evaluated_get(dg))
        c.modifiers.clear()
        old = c.data
        c.data = me
        bpy.data.meshes.remove(old)
        c.name = c.data.name = f"{name}_LOD{n}"
        lods.append(c)

    # collision
    cols = []
    if a["authored"]:
        for i, o in enumerate(a["authored"]):
            kind = {"UBX": "box", "USP": "sphere", "UCP": "capsule"}.get(o.name[:3].upper(), "hull")
            o.data.transform(shift)
            bm = bmesh.new()                      # weld the split (flat-shaded) verts into one closed shell
            bm.from_mesh(o.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
            bm.to_mesh(o.data)
            bm.free()
            if "custom_normal" in o.data.attributes:
                try:
                    o.data.attributes.remove(o.data.attributes["custom_normal"])
                except RuntimeError:
                    pass
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
            if kind == "hull":
                hv = hull_from_points([v.co.copy() for v in o.data.vertices], "tmp", 10_000)
                v_mesh, v_hull = mesh_volume(o.data), mesh_volume(hv)
                bpy.data.meshes.remove(hv)
                if v_hull > 0 and v_mesh / v_hull < 0.97:
                    warnings.append(f"{name}: authored collision {o.name} is not convex "
                                    f"({v_mesh / v_hull:.0%} of its hull); engines will use its hull")
            o.name = o.data.name = collision_name(engine, name, kind, i)
            link_only(o, coll)
            cols.append((o, kind))
    elif args.collision == "hull":
        pts = [v.co.copy() for v in lod0.data.vertices]
        me = hull_from_points(pts, collision_name(engine, name, "hull", 0), args.max_hull_verts)
        cols.append((bpy.data.objects.new(me.name, me), "hull"))
    elif args.collision == "parts":
        for i, pts in enumerate(parts_snapshot):
            pts = [shift @ p for p in pts]
            me = hull_from_points(pts, collision_name(engine, name, "hull", i), args.max_hull_verts)
            cols.append((bpy.data.objects.new(me.name, me), "hull"))
        if len(cols) > 16:
            warnings.append(f"{name}: {len(cols)} collision hulls (keep it under ~16)")
    elif args.collision == "box":
        blo, bhi = world_bbox([lod0])
        me = box_mesh(blo, bhi, collision_name(engine, name, "box", 0))
        cols.append((bpy.data.objects.new(me.name, me), "box"))
    for o, _ in cols:
        if o.name not in coll.objects:
            coll.objects.link(o)
        o.display_type = "WIRE"
        o.hide_render = True
        o.data.materials.clear()

    # engine layout. Every object keeps its mesh relative to the pivot; location = pivot in the .blend.
    root = None
    if engine == "unity" and len(lods) > 1:      # Unity builds a LOD Group from <name>_LOD0.. under one parent
        root = bpy.data.objects.new(name, None)
        root.empty_display_type = "PLAIN_AXES"
        coll.objects.link(root)
        lod0.name = lod0.data.name = f"{name}_LOD0"
        for o in lods + [c for c, _ in cols]:
            o.parent = root
        root.location = pivot
    elif engine == "generic" and len(lods) > 1:
        lod0.name = lod0.data.name = f"{name}_LOD0"
    if root is None:
        for o in lods + [c for c, _ in cols]:
            o.location = pivot

    for o in lods[1:]:
        o.hide_set(True)

    dims = hi - lo
    return dict(
        name=name, source=a["source"], root=root, lods=lods, cols=cols, coll=coll, pivot=pivot,
        report=dict(
            name=name,
            source=a["source"],
            size_m=[round(d, 4) for d in dims],
            pivot=args.pivot,
            pivot_world=[round(c, 4) for c in pivot],
            materials=mats,
            uv_layers=[u.name for u in lod0.data.uv_layers],
            lods=[dict(name=o.name, tris=tri_count(o.data)) for o in lods],
            collision=[dict(name=o.name, kind=k, verts=len(o.data.vertices)) for o, k in cols],
            non_manifold_edges=non_manifold_edges(lod0.data),
        ),
    )


# --------------------------------------------------------------------------- export

def select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


class AtOrigin:
    """Temporarily move an asset to the world origin for export."""

    def __init__(self, objs):
        self.objs = objs
        self.saved = [o.location.copy() for o in objs]

    def __enter__(self):
        for o in self.objs:
            o.location = (0, 0, 0)
        bpy.context.view_layer.update()

    def __exit__(self, *exc):
        for o, l in zip(self.objs, self.saved):
            o.location = l
        bpy.context.view_layer.update()


def export_fbx(path, objs, engine):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    select_only(objs)
    common = dict(filepath=path, use_selection=True, object_types={"MESH", "EMPTY"},
                  mesh_smooth_type="FACE", use_mesh_modifiers=True, add_leaf_bones=False,
                  bake_anim=False, apply_unit_scale=True, path_mode="AUTO")
    if engine == "unity":
        bpy.ops.export_scene.fbx(**common, apply_scale_options="FBX_SCALE_ALL",
                                 axis_forward="-Z", axis_up="Y", bake_space_transform=True)
    else:  # unreal: metres in Blender -> UE converts to cm
        bpy.ops.export_scene.fbx(**common, apply_scale_options="FBX_SCALE_UNITS")


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    select_only(objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True)


def export_asset(b, args, out, formats, files):
    engine = args.engine
    lods, cols, root = b["lods"], [c for c, _ in b["cols"]], b["root"]
    name = b["name"]
    movers = [root] if root else lods + cols
    with AtOrigin(movers):
        if "fbx" in formats:
            if engine == "unity":
                p = os.path.join(out, engine, f"{name}.fbx")
                export_fbx(p, ([root] if root else []) + lods + cols, engine)
                files.append(p)
            else:
                p = os.path.join(out, engine, f"{name}.fbx")
                export_fbx(p, [lods[0]] + cols, engine)
                files.append(p)
                for o in lods[1:]:
                    p = os.path.join(out, engine, f"{o.name}.fbx")
                    export_fbx(p, [o], engine)
                    files.append(p)
        if "glb" in formats:
            p = os.path.join(out, engine, f"{name}.glb")
            export_glb(p, lods + cols)
            files.append(p)
    for o in lods[1:]:
        o.hide_set(True)


# --------------------------------------------------------------------------- main

def main():
    args = parse_args()
    prof = PROFILES[args.engine]
    formats = prof["formats"] if args.formats is None else [f.strip().lower() for f in args.formats.split(",")]
    out = os.path.abspath(args.out or os.path.dirname(os.path.abspath(args.glb[0])))
    os.makedirs(out, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    if args.pivot is None:
        args.pivot = "bottom" if args.kit else "keep"

    warnings, notes = [], []
    assets = gather_assets(args, prof, warnings)
    if not assets:
        sys.exit("No render meshes found in the GLB(s). Did you export with `forma eval --scene`?")

    built = [build_asset(a, args, prof, scene.collection, warnings, notes) for a in assets]

    files = []
    for b in built:
        export_asset(b, args, out, formats, files)

    if "blend" in formats:
        default = built[0]["name"] if len(built) == 1 else os.path.splitext(os.path.basename(args.glb[0]))[0]
        blend_name = sanitize(args.blend_name or default)
        p = os.path.join(out, f"{blend_name}.blend")
        bpy.ops.object.select_all(action="DESELECT")
        bpy.ops.wm.save_as_mainfile(filepath=p, check_existing=False, compress=True)
        files.insert(0, p)

    for b in built:
        nm = b["report"]["non_manifold_edges"]
        if nm:
            warnings.append(f"{b['name']}: {nm} non-manifold edges after join (fine for rendering, "
                            f"check for overlapping parts if it looks wrong)")

    report = dict(engine=args.engine, out=out, files=files, warnings=warnings, notes=notes,
                  assets=[b["report"] for b in built])
    rp = args.report or os.path.join(out, "report.json")
    with open(rp, "w") as f:
        json.dump(report, f, indent=2)
    print("FORMA_TO_BLEND_REPORT " + json.dumps(report))


if __name__ == "__main__":
    main()
