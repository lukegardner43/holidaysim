#!/usr/bin/env python3
"""Writes the hero neighbour villas (HeroHip2, HeroHip1, HeroFlat2, HeroFlat1 .forma): the detailed houses that replace
the instanced box houses nearest the villa. Metres, Z-up, origin at the centre of the footprint on the ground; the
garden front (porch, balcony, big glass) faces -y, which is the box houses' garden side (+z in the game).
Each is stretched per site to the house's own width, depth and height, so keep the parts to the proportions of a
real 3.2 m storey. Run: python3 art/villa/gen_heroes.py && art/build.sh art/villa/Hero*.forma"""
import os
HERE = os.path.dirname(os.path.abspath(__file__))

PALETTE = '''def render(x) = x | mat("render_wall", color=(0.93, 0.91, 0.86), roughness=0.9)
def plinth(x) = x | mat("stone_plinth", color=(0.58, 0.55, 0.5), roughness=0.9)
def tile(x) = x | mat("roof_terracotta", color=(0.66, 0.32, 0.18), roughness=0.75)
def glass(x) = x | mat("window_glass", color=(0.1, 0.12, 0.14), metallic=0.6, roughness=0.08, emissive=(1.0, 0.78, 0.52))
def shutter(x) = x | mat("shutter_paint", color=(0.16, 0.3, 0.2), roughness=0.65)
def trim(x) = x | mat("trim_white", color=(0.97, 0.96, 0.93), roughness=0.6)
def iron(x) = x | mat("iron_black", color=(0.04, 0.04, 0.045), metallic=0.6, roughness=0.5)
def wood(x) = x | mat("door_wood", color=(0.34, 0.21, 0.12), roughness=0.7)
'''

def fmt(v): return '(' + ', '.join(f'{c:.3f}' for c in v) + ')'

def facade_slots(W, D, slots):
    """slots: list of (face, u, zc) with face in 'f' (-y), 'b' (+y), 'l' (-x), 'r' (+x); u along the face. → (at, rot) lists"""
    at, rot = [], []
    for face, u, zc in slots:
        if face == 'f': at.append((u, -D / 2, zc)); rot.append((0, 0, 0))
        elif face == 'b': at.append((-u, D / 2, zc)); rot.append((0, 0, 180))
        elif face == 'r': at.append((W / 2, u, zc)); rot.append((0, 0, 90))
        else: at.append((-W / 2, -u, zc)); rot.append((0, 0, -90))
    return at, rot

def windows(name, W, D, slots, w=1.2, h=1.4, shutters=True, grille=False):
    """window units (glass, frame + sill, shutters, optional iron grille) at the slots; prototypes face -y at their centre"""
    at, rot = facade_slots(W, D, slots)
    A, Rr = '[' + ', '.join(fmt(a) for a in at) + ']', '[' + ', '.join(fmt(r) for r in rot) + ']'
    hw, hh = w / 2, h / 2
    out = [f'_{name}g = glass(box({w:.2f}, 0.05, {h:.2f}, at=(0, -0.03, 0))) | unwrap()',
           f'{name}_glass = inst(_{name}g, at={A}, rot={Rr})',
           f'_{name}f = trim(box({w + 0.24:.2f}, 0.1, 0.12, at=(0, -0.05, {hh + 0.06:.3f})) | add(box(0.12, 0.1, {h:.2f}), at=(-{hw + 0.06:.3f}, -0.05, 0)) '
           f'| add(box(0.12, 0.1, {h:.2f}), at=({hw + 0.06:.3f}, -0.05, 0)) | add(box({w + 0.4:.2f}, 0.2, 0.08), at=(0, -0.1, -{hh + 0.04:.3f}))) | unwrap()',
           f'{name}_frame = inst(_{name}f, at={A}, rot={Rr})']
    if shutters:
        out += [f'_{name}s = shutter(box({hw:.2f}, 0.05, {h + 0.1:.2f}, at=(-{w * 0.75 + 0.12:.3f}, -0.06, 0)) | add(box({hw:.2f}, 0.05, {h + 0.1:.2f}), at=({w * 0.75 + 0.12:.3f}, -0.06, 0))) | unwrap()',
                f'{name}_shutters = inst(_{name}s, at={A}, rot={Rr})']
    if grille:
        bars = ' | '.join(f'add(box(0.03, 0.03, {h:.2f}), at=({-hw + (k + 1) * w / 6:.3f}, -0.12, 0))' for k in range(1, 5))
        out += [f'_{name}i = iron(box(0.03, 0.03, {h:.2f}, at=({-hw + w / 6:.3f}, -0.12, 0)) | {bars} | add(box({w:.2f}, 0.03, 0.03), at=(0, -0.12, {hh - 0.1:.3f})) '
                f'| add(box({w:.2f}, 0.03, 0.03), at=(0, -0.12, -{hh - 0.1:.3f}))) | unwrap()',
                f'{name}_grille = inst(_{name}i, at={A}, rot={Rr})']
    return out

def door(W, D, u=0.0, w=1.1, h=2.2):
    return [f'door = wood(box({w:.2f}, 0.08, {h:.2f}, at=({u:.2f}, -{D / 2 + 0.02:.3f}, 0), z0=0.45)) | unwrap()',
            f'door_frame = trim(box({w + 0.3:.2f}, 0.12, 0.15, at=({u:.2f}, -{D / 2 + 0.04:.3f}, 0), z0={0.45 + h:.2f}) | add(box(0.15, 0.12, {h:.2f}, z0=0.45), at=({u - w / 2 - 0.08:.2f}, -{D / 2 + 0.04:.3f}, 0)) '
            f'| add(box(0.15, 0.12, {h:.2f}, z0=0.45), at=({u + w / 2 + 0.08:.2f}, -{D / 2 + 0.04:.3f}, 0)) | add(box({w + 0.8:.2f}, 0.9, 0.18, z0=0.0), at=({u:.2f}, -{D / 2 + 0.45:.3f}, 0))) | unwrap()']

def hip_roof(W, D, z0, rise, eave=0.55):
    x, y, r = W / 2 + eave, D / 2 + eave, max(0.4, (W - D) / 2) if W >= D else 0.4
    rx, ry = (r, 0.05) if W >= D else (0.05, max(0.4, (D - W) / 2))
    return [f'eaves = trim(box({W + 2 * eave:.2f}, {D + 2 * eave:.2f}, 0.2, z0={z0:.2f})) | unwrap()',
            f'roof = tile(loft([({z0 + 0.2:.2f}, [(-{x:.2f}, -{y:.2f}), ({x:.2f}, -{y:.2f}), ({x:.2f}, {y:.2f}), (-{x:.2f}, {y:.2f})]), '
            f'({z0 + 0.2 + rise:.2f}, [(-{rx:.2f}, -{ry:.2f}), ({rx:.2f}, -{ry:.2f}), ({rx:.2f}, {ry:.2f}), (-{rx:.2f}, {ry:.2f})])])) | flat() | unwrap()',
            f'ridge = tile(box({2 * rx + 0.3:.2f}, {2 * ry + 0.3:.2f}, 0.16, z0={z0 + 0.12 + rise:.2f})) | unwrap()']

def chimney(x, y, z0, h=1.6):
    return [f'chimney = render(box(0.7, 0.7, {h:.2f}, at=({x:.2f}, {y:.2f}, 0), z0={z0:.2f})) | unwrap()',
            f'chimney_cap = tile(box(0.95, 0.95, 0.12, at=({x:.2f}, {y:.2f}, 0), z0={z0 + h:.2f}) | add(box(0.3, 0.3, 0.35, z0={z0 + h + 0.12:.2f}), at=({x:.2f}, {y:.2f}, 0))) | unwrap()']

def railing(x0, x1, y, z0, h=1.0, n=None):
    n = n or max(3, int(abs(x1 - x0) / 0.25))
    posts = ', '.join(f'({x0 + (x1 - x0) * k / (n - 1):.3f}, {y:.3f}, {z0:.3f})' for k in range(n))
    return [f'_bal = iron(box(0.03, 0.03, {h:.2f}, z0=0)) | unwrap()', f'balusters = inst(_bal, at=[{posts}])',
            f'rail = iron(box({abs(x1 - x0) + 0.05:.2f}, 0.05, 0.05, at=({(x0 + x1) / 2:.3f}, {y:.3f}, 0), z0={z0 + h:.2f})) | unwrap()']

def write(name, header, lines):
    open(os.path.join(HERE, name + '.forma'), 'w').write(header + PALETTE + '\n'.join(lines) + '\n')
    print('wrote', name)

# ---- two storeys, hipped roof, balcony over the door ----
W, D = 11.0, 8.5
L = [f'walls = render(box({W}, {D}, 6.4, z0=0)) | unwrap()', f'base = plinth(box({W + 0.12}, {D + 0.12}, 0.45, z0=0)) | unwrap()',
     f'band = trim(box({W + 0.16}, {D + 0.16}, 0.16, z0=3.15)) | unwrap()']
L += windows('w', W, D, [('f', -3.4, 1.65), ('f', 3.4, 1.65), ('f', -3.4, 4.75), ('f', 3.4, 4.75), ('b', -2.8, 1.65), ('b', 2.8, 1.65), ('b', -2.8, 4.75), ('b', 2.8, 4.75),
                         ('l', -1.8, 1.65), ('l', 1.8, 1.65), ('l', -1.8, 4.75), ('l', 1.8, 4.75), ('r', -1.8, 1.65), ('r', 1.8, 1.65), ('r', -1.8, 4.75), ('r', 1.8, 4.75)])
L += windows('bd', W, D, [('f', 0, 4.45)], w=1.3, h=2.1)
L += door(W, D)
L += [f'balcony = trim(box(3.4, 1.1, 0.16, at=(0, -{D / 2 + 0.55}, 0), z0=3.35)) | unwrap()'] + railing(-1.65, 1.65, -(D / 2 + 1.05), 3.51)
L += hip_roof(W, D, 6.4, 2.6) + chimney(3.0, 1.6, 7.6)
write('HeroHip2', '# Hero neighbour villa: two storeys, hipped terracotta roof, shuttered windows, a balcony over the front door. 11 x 8.5 m.\n'
      '# Metres, Z-up, origin at the centre of the footprint on the ground; the garden front faces -y. Generated by gen_heroes.py.\n'
      '# package: --lods 0.5 --collision none\n', L)

# ---- one storey, hipped roof, arched porch, windows with iron grilles ----
W, D = 13.0, 9.5
L = [f'walls = render(box({W}, {D}, 3.3, z0=0)) | unwrap()', f'base = plinth(box({W + 0.12}, {D + 0.12}, 0.45, z0=0)) | unwrap()']
L += windows('w', W, D, [('f', -5.0, 1.65), ('f', 5.0, 1.65), ('b', -3.5, 1.65), ('b', 0, 1.65), ('b', 3.5, 1.65), ('l', -2.2, 1.65), ('l', 2.2, 1.65), ('r', -2.2, 1.65), ('r', 2.2, 1.65)],
                shutters=False, grille=True)
L += windows('pw', W, D, [('f', -1.7, 1.65), ('f', 1.7, 1.65)], shutters=True)
L += door(W, D)
# porch: four columns carrying a tiled lean-to with arched openings
L += ['_col = trim(cyl(0.16, 2.7, segs=10, z0=0.45)) | unwrap()', f'columns = inst(_col, at=[(-3.3, -{D / 2 + 1.7}, 0), (-1.1, -{D / 2 + 1.7}, 0), (1.1, -{D / 2 + 1.7}, 0), (3.3, -{D / 2 + 1.7}, 0)])',
      f'porch_floor = plinth(box(7.4, 2.0, 0.45, at=(0, -{D / 2 + 1.0}, 0), z0=0)) | unwrap()',
      f'porch_beam = render(box(7.2, 0.4, 0.5, at=(0, -{D / 2 + 1.7}, 0), z0=3.1)) | unwrap()',
      '_arch = trim(arc_tube(center=(0, 0, 2.55), rx=0.95, rz=0.45, start=0, end=180, r=0.1)) | unwrap()',
      f'arches = inst(_arch, at=[(-2.2, -{D / 2 + 1.7}, 0), (0, -{D / 2 + 1.7}, 0), (2.2, -{D / 2 + 1.7}, 0)])',
      f'porch_roof = tile(box(7.8, 2.6, 0.18, at=(0, -{D / 2 + 1.2}, 0), z0=3.36)) | unwrap()']
L += hip_roof(W, D, 3.3, 2.5) + chimney(-3.6, 1.8, 4.4)
write('HeroHip1', '# Hero neighbour villa: a one-storey Andalusian bungalow with a hipped roof, an arched porch on columns and iron window grilles.\n'
      '# 13 x 9.5 m. Metres, Z-up, origin at the centre of the footprint on the ground; the garden front faces -y. Generated by gen_heroes.py.\n'
      '# package: --lods 0.5 --collision none\n', L)

# ---- two storeys, flat roof: modern, big glass, wood panel, roof terrace with a pergola ----
W, D = 10.0, 10.0
L = [f'walls = render(box({W}, {D}, 6.4, z0=0)) | unwrap()', f'base = plinth(box({W + 0.1}, {D + 0.1}, 0.3, z0=0)) | unwrap()',
     f'parapet = render(box({W + 0.2}, {D + 0.2}, 0.9, z0=6.4) | cut(box({W - 0.3}, {D - 0.3}, 1.0), at=(0, 0, 6.95))) | unwrap()',
     f'coping = trim(box({W + 0.3}, {D + 0.3}, 0.08, z0=7.3) | cut(box({W - 0.4}, {D - 0.4}, 0.2), at=(0, 0, 7.34))) | unwrap()',
     f'roof_deck = plinth(box({W - 0.3}, {D - 0.3}, 0.1, z0=6.4)) | unwrap()',
     f'cladding = wood(box(3.2, 0.1, 6.0, at=(3.2, -{D / 2 + 0.05}, 0), z0=0.3)) | unwrap()',
     f'slider = glass(box(4.8, 0.06, 2.5, at=(-1.6, -{D / 2 + 0.03}, 0), z0=0.35)) | unwrap()',
     f'slider_frame = iron(box(5.0, 0.1, 0.1, at=(-1.6, -{D / 2 + 0.05}, 0), z0=2.85) | add(box(0.08, 0.1, 2.5, z0=0.35), at=(-1.6, -{D / 2 + 0.05}, 0)) '
     f'| add(box(0.1, 0.1, 2.5, z0=0.35), at=(-4.05, -{D / 2 + 0.05}, 0)) | add(box(0.1, 0.1, 2.5, z0=0.35), at=(0.85, -{D / 2 + 0.05}, 0))) | unwrap()',
     f'band_glass = glass(box(5.0, 0.06, 1.3, at=(-1.6, -{D / 2 + 0.03}, 0), z0=4.0)) | unwrap()',
     f'balcony = trim(box(5.6, 1.4, 0.18, at=(-1.6, -{D / 2 + 0.7}, 0), z0=3.3)) | unwrap()',
     f'balcony_glass = glass(box(5.6, 0.04, 1.0, at=(-1.6, -{D / 2 + 1.38}, 0), z0=3.48)) | unwrap()']
L += windows('w', W, D, [('b', -2.6, 1.65), ('b', 2.6, 1.65), ('b', -2.6, 4.75), ('b', 2.6, 4.75), ('l', 0, 1.65), ('l', 0, 4.75), ('r', -2.4, 1.65), ('r', 2.4, 4.75)], shutters=False)
L += ['_slat = wood(box(0.08, 3.2, 0.14, z0=0)) | unwrap()', 'pergola = inst(_slat, at=[' + ', '.join(f'({x:.2f}, 1.8, 8.9)' for x in [-3.5 + k * 0.45 for k in range(9)]) + '])',
      '_post = wood(box(0.14, 0.14, 2.45, z0=0)) | unwrap()', 'pergola_posts = inst(_post, at=[(-3.5, 0.3, 6.5), (0.1, 0.3, 6.5), (-3.5, 3.3, 6.5), (0.1, 3.3, 6.5)])']
write('HeroFlat2', '# Hero neighbour villa: a modern two-storey house with a flat roof, parapet and roof-terrace pergola, sliding glass doors,\n'
      '# a glass balcony and a timber panel. 10 x 10 m. Metres, Z-up, origin at the centre on the ground; the garden front faces -y.\n'
      '# package: --lods 0.5 --collision none\n', L)

# ---- one storey, flat roof: whitewashed, a stair house on the roof terrace, an arched door ----
W, D = 12.0, 9.0
L = [f'walls = render(box({W}, {D}, 3.4, z0=0)) | unwrap()', f'base = plinth(box({W + 0.12}, {D + 0.12}, 0.4, z0=0)) | unwrap()',
     f'parapet = render(box({W + 0.2}, {D + 0.2}, 0.85, z0=3.4) | cut(box({W - 0.3}, {D - 0.3}, 1.0), at=(0, 0, 3.9))) | unwrap()',
     f'coping = tile(box({W + 0.32}, {D + 0.32}, 0.08, z0=4.25) | cut(box({W - 0.4}, {D - 0.4}, 0.2), at=(0, 0, 4.29))) | unwrap()',
     'stair_house = render(box(3.0, 3.0, 2.6, at=(3.6, 2.2, 0), z0=3.4)) | unwrap()',
     'stair_roof = tile(box(3.4, 3.4, 0.14, at=(3.6, 2.2, 0), z0=6.0)) | unwrap()',
     'stair_door = wood(box(0.9, 0.08, 2.0, at=(3.0, 0.68, 0), z0=3.45)) | unwrap()']
L += windows('w', W, D, [('f', -4.0, 1.65), ('f', -1.6, 1.65), ('f', 2.4, 1.65), ('f', 4.6, 1.65), ('b', -3.0, 1.65), ('b', 3.0, 1.65), ('l', 0, 1.65), ('r', -2.0, 1.65), ('r', 2.0, 1.65)])
L += door(W, D, u=0.4)
L += [f'door_arch = trim(arc_tube(center=(0.4, -{D / 2 + 0.06}, 2.65), rx=0.7, rz=0.45, start=0, end=180, r=0.08)) | unwrap()']
L += chimney(-4.2, 2.6, 4.25, 1.3)
write('HeroFlat1', '# Hero neighbour villa: a one-storey whitewashed house with a flat roof terrace (azotea), parapet with tiled coping,\n'
      '# a stair house, shuttered windows and an arched door. 12 x 9 m. Metres, Z-up, origin at the centre on the ground;\n'
      '# the garden front faces -y. Generated by gen_heroes.py.\n# package: --lods 0.5 --collision none\n', L)
