"""MakeHuman (CC0) helpers for the family builder: load the base mesh, blend macro targets, compute joints.
MH data: clone makehumancommunity/makehuman (sparse) and point MH_DATA at makehuman/data.
MH units are decimetres, Y up, the figure faces +Z."""
import os, json, numpy as np
MH = os.environ.get('MH_DATA') or next((d for d in (os.path.expanduser('~/makehumancommunity/makehuman/makehuman/data'),
                                                      '/home/user/makehumancommunity/makehuman/makehuman/data') if os.path.isdir(d)), '')

def load_obj():
    V, VT, F, FT, FG = [], [], [], [], []
    grp = None; groups = []
    for ln in open(os.path.join(MH, '3dobjs/base.obj')):
        t = ln.split()
        if not t: continue
        if t[0] == 'v': V.append([float(x) for x in t[1:4]])
        elif t[0] == 'vt': VT.append([float(x) for x in t[1:3]])
        elif t[0] == 'g': grp = t[1]; groups.append(grp)
        elif t[0] == 'f':
            vs = [p.split('/') for p in t[1:]]
            F.append([int(p[0]) - 1 for p in vs]); FT.append([int(p[1]) - 1 if len(p) > 1 and p[1] else -1 for p in vs]); FG.append(grp)
    return np.array(V), np.array(VT), F, FT, FG

_tcache = {}
def target(rel):
    if rel in _tcache: return _tcache[rel]
    idx, d = [], []
    p = os.path.join(MH, 'targets', rel)
    for ln in open(p):
        t = ln.split()
        if len(t) == 4 and not ln.startswith('#'): idx.append(int(t[0])); d.append([float(x) for x in t[1:]])
    _tcache[rel] = (np.array(idx, dtype=np.int64), np.array(d, dtype=float).reshape(-1, 3))
    return _tcache[rel]

def macro_weights(gender, age, muscle, weight):
    """MakeHuman's macro blend: gender 0 female..1 male; age 0=1y, 0.1875=11y, 0.5=25y, 1=90y; muscle/weight 0.5 average."""
    G = {'female': 1 - gender, 'male': gender}
    if age < 0.5:
        baby = max(0.0, 1 - age * 5.333); young = max(0.0, (age - 0.1875) * 3.2); child = max(0.0, min(1.0, 5.333 * age) - young); old = 0.0
    else:
        baby = child = 0.0; old = max(0.0, age * 2 - 1); young = 1 - old
    A = {'baby': baby, 'child': child, 'young': young, 'old': old}
    def tri(v):
        return ({'min': 1 - v * 2, 'average': v * 2, 'max': 0.0} if v < 0.5 else {'min': 0.0, 'average': 1 - (v * 2 - 1), 'max': v * 2 - 1})
    M = tri(muscle); W = tri(weight)
    return G, A, M, W

def age_value(years):
    if years <= 1: return 0.0
    if years <= 11: return (years - 1) / 10 * 0.1875
    if years <= 25: return 0.1875 + (years - 11) / 14 * 0.3125
    return 0.5 + (years - 25) / 65 * 0.5

def morph(V0, gender, years, muscle=0.5, weight=0.5, race='caucasian'):
    V = V0.copy(); G, A, M, W = macro_weights(gender, age_value(years), muscle, weight)
    for g, gw in G.items():
        for a, aw in A.items():
            if gw * aw <= 1e-4: continue
            i, d = target(f'macrodetails/{race}-{g}-{a}.target'); V[i] += d * gw * aw
            for m, mw in M.items():
                for w, ww in W.items():
                    k = gw * aw * mw * ww
                    if k <= 1e-4: continue
                    i, d = target(f'macrodetails/universal-{g}-{a}-{m}muscle-{w}weight.target'); V[i] += d * k
    return V

def skeleton():
    return json.load(open(os.path.join(MH, 'rigs/default.mhskel')))

def joints(V, skel):
    J = {k: V[np.array(v)].mean(axis=0) for k, v in skel['joints'].items()}
    B = {}
    for name, b in skel['bones'].items():
        B[name] = {'head': J[b['head']], 'tail': J[b['tail']], 'parent': b['parent']}
    return B

def weights():
    w = json.load(open(os.path.join(MH, 'rigs/default_weights.mhw')))['weights']
    return {b: (np.array([p[0] for p in L], dtype=np.int64), np.array([p[1] for p in L])) for b, L in w.items()}

# ---------------- game rig mapping ----------------
GAME_JOINTS = ['hips', 'spine', 'neck', 'head', 'lSh', 'lEl', 'lHa', 'rSh', 'rEl', 'rHa', 'lHip', 'lKn', 'lAn', 'rHip', 'rKn', 'rAn', 'skirt', 'pony']
GAME_PARENT = {'spine': 'hips', 'neck': 'spine', 'head': 'neck', 'lSh': 'spine', 'lEl': 'lSh', 'lHa': 'lEl', 'rSh': 'spine', 'rEl': 'rSh', 'rHa': 'rEl',
               'lHip': 'hips', 'lKn': 'lHip', 'lAn': 'lKn', 'rHip': 'hips', 'rKn': 'rHip', 'rAn': 'rKn', 'skirt': 'hips', 'pony': 'head'}

def game_joint_of(bone):
    s = 'l' if bone.endswith('.L') else 'r' if bone.endswith('.R') else ''
    b = bone.split('.')[0]
    if b in ('root',) or b.startswith('pelvis'): return 'hips'
    if b.startswith('spine') or b.startswith('breast') or b.startswith('clavicle'): return 'spine'
    if b.startswith('neck'): return 'neck'
    if b.startswith('shoulder') or b.startswith('upperarm'): return s + 'Sh'
    if b.startswith('lowerarm'): return s + 'El'
    if b.startswith('wrist') or b.startswith('metacarpal') or b.startswith('finger'): return s + 'Ha'
    if b.startswith('upperleg'): return s + 'Hip'
    if b.startswith('lowerleg'): return s + 'Kn'
    if b.startswith('foot') or b.startswith('toe'): return s + 'An'
    return 'head'          # head, jaw, eyes, tongue and the facial muscles

def game_weights(nv, mhw):
    """per-vertex weights over GAME_JOINTS (N x J), from MakeHuman's bone weights."""
    W = np.zeros((nv, len(GAME_JOINTS)))
    for bone, (idx, w) in mhw.items():
        np.add.at(W, (idx, GAME_JOINTS.index(game_joint_of(bone))), w)
    t = W.sum(1); ok = t > 1e-6
    W[ok] /= t[ok, None]         # MakeHuman's face weights overlap and can total more than 1
    return W

def rot_between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = float(np.dot(a, b))
    if np.linalg.norm(v) < 1e-9: return np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx * (1 / (1 + c))

def about(R, p):
    M = np.eye(4); M[:3, :3] = R; M[:3, 3] = p - R @ p; return M

def tp(M, p): return M[:3, :3] @ p + M[:3, 3]
