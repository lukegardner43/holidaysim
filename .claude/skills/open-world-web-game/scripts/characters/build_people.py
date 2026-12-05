#!/usr/bin/env python3
"""Builds characters as skinned glTF people from MakeHuman (CC0) for the open-world engine (engine/70_people.js).
Run with Blender's Python:  ~/bpy/bin/python build_people.py characters.json [name ...]   (or use build.sh)
Each person: MakeHuman base mesh morphed (gender/age/muscle/weight), scaled to their height, re-posed into the rest pose
(arms hanging, legs straight), skinned to 16 joints (+ skirt / ponytail), with clothes, hair cards, eyes and blink/smile
morph targets, plus BodyMid/BodyLOD and HairLOD for distance. Writes $CHAR_OUT/<name>.glb (default ./build/characters).
The spec format is in characters.example.json; colours are "#rrggbb" strings or integers."""
import os, sys, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import mh

UNIT = 1.31                     # older specs give h in game units of 1.31 per metre; prefer height_m
OUT = os.environ.get('CHAR_OUT') or os.path.join(os.getcwd(), 'build', 'characters')

def hexrgb(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255.0

def build_geometry(spec, base):
    V0, VT, F, FT, FG = base
    V = mh.morph(V0, spec['gender'], spec['years'], spec.get('muscle', 0.5), spec.get('weight', 0.5))
    body_f = [i for i, g in enumerate(FG) if g == 'body']
    bv = np.unique(np.concatenate([F[i] for i in body_f]))
    # scale so the soles are at y=0 and the top of the head is at the game height (metres)
    ymin, ymax = V[bv, 1].min(), V[bv, 1].max()
    s = (spec.get('height_m') or spec['h'] / UNIT) / (ymax - ymin)
    V = (V - np.array([0, ymin, 0])) * s
    # expression deltas (same scale) for the morph targets
    expr = {}
    for key, parts in (('blink', [('eye-left-closure', 1.0), ('eye-right-closure', 1.0)]),
                       ('smile', [('mouth-corner-puller', 0.75), ('mouth-elevation', 0.15)])):
        D = np.zeros_like(V)
        for t, k in parts:
            i, d = mh.target(f'expression/units/caucasian/{t}.target'); D[i] += d * k * s
        expr[key] = D
    return V, s, expr, bv

def game_rig(V, skel, W):
    B = mh.joints(V, skel)
    P = {}
    P['hips'] = (B['upperleg01.L']['head'] + B['upperleg01.R']['head']) / 2; P['hips'][0] = 0
    P['spine'] = P['hips'].copy(); P['neck'] = B['neck01']['head'].copy(); P['head'] = B['head']['head'].copy()
    for s, S in (('l', 'L'), ('r', 'R')):
        P[s + 'Sh'] = B[f'upperarm01.{S}']['head']; P[s + 'El'] = B[f'lowerarm01.{S}']['head']; P[s + 'Ha'] = B[f'wrist.{S}']['head']
        P[s + 'Hip'] = B[f'upperleg01.{S}']['head']; P[s + 'Kn'] = B[f'lowerleg01.{S}']['head']; P[s + 'An'] = B[f'foot.{S}']['head']
    # re-pose: arms hang down (slightly out, elbows slightly forward), legs straight below the hips
    M = {j: np.eye(4) for j in mh.GAME_JOINTS}
    for s, sx in (('l', 1), ('r', -1)):
        R1 = mh.rot_between(P[s + 'El'] - P[s + 'Sh'], np.array([0.035 * sx, -1, -0.02])); M[s + 'Sh'] = mh.about(R1, P[s + 'Sh'])
        el = mh.tp(M[s + 'Sh'], P[s + 'El']); wr = mh.tp(M[s + 'Sh'], P[s + 'Ha'])
        R2 = mh.rot_between(wr - el, np.array([0.0, -1, 0.0])); M[s + 'El'] = mh.about(R2, el) @ M[s + 'Sh']; M[s + 'Ha'] = M[s + 'El']
        R3 = mh.rot_between(P[s + 'Kn'] - P[s + 'Hip'], np.array([0.0, -1, 0])); M[s + 'Hip'] = mh.about(R3, P[s + 'Hip'])
        kn = mh.tp(M[s + 'Hip'], P[s + 'Kn']); an = mh.tp(M[s + 'Hip'], P[s + 'An'])
        R4 = mh.rot_between(an - kn, np.array([0, -1, 0])); M[s + 'Kn'] = mh.about(R4, kn) @ M[s + 'Hip']; M[s + 'An'] = M[s + 'Kn']
    Vh = np.c_[V, np.ones(len(V))]
    Vp = np.zeros_like(V)
    for ji, j in enumerate(mh.GAME_JOINTS):
        w = W[:, ji]
        if not w.any(): continue
        Vp += w[:, None] * (Vh @ M[j].T)[:, :3]
    unw = W.sum(1) < 1e-6; Vp[unw] = V[unw]
    J = {}
    for j in ('hips', 'spine', 'neck', 'head'): J[j] = P[j]
    for s in 'lr':
        J[s + 'Sh'] = P[s + 'Sh']; J[s + 'El'] = mh.tp(M[s + 'Sh'], P[s + 'El']); J[s + 'Ha'] = mh.tp(M[s + 'El'], P[s + 'Ha'])
        J[s + 'Hip'] = P[s + 'Hip']; J[s + 'Kn'] = mh.tp(M[s + 'Hip'], P[s + 'Kn']); J[s + 'An'] = mh.tp(M[s + 'Kn'], P[s + 'An'])
    J['skirt'] = J['hips'].copy()
    return Vp, J, B


# ------------------------------------------------------------------ assembly
import dress, hair

def tri_split(F, FT, sel):
    T, TU = [], []
    for i in sel:
        f, u = F[i], FT[i]
        for k in range(1, len(f) - 1): T.append([f[0], f[k], f[k + 1]]); TU.append([u[0], u[k], u[k + 1]])
    return np.array(T), np.array(TU)

# hairline height above the eyes (m, adult head) against the angle round the head (0 = forehead, pi = nape)
HAIRLINE = {
    'm': [(0, 0.075), (0.45, 0.081), (0.75, 0.066), (1.0, 0.04), (1.15, 0.0), (1.25, -0.022), (1.33, -0.004), (1.42, 0.008), (1.95, 0.006), (2.2, -0.036), (2.5, -0.058), (2.8, -0.064), (math.pi, -0.066)],
    'f': [(0, 0.068), (0.45, 0.066), (0.8, 0.05), (1.1, 0.02), (1.25, -0.008), (1.35, 0.0), (1.45, 0.008), (1.95, 0.006), (2.2, -0.03), (2.5, -0.058), (2.8, -0.07), (math.pi, -0.074)]}
THICK = {'short': (0.005, 0.002), 'ponytail': (0.0032, 0.0026), 'long': (0.0035, 0.003), 'curly': (0.011, 0.008), 'bald': (0.0015, 0.0015), 'tuft': (0.002, 0.0015)}   # base under the hair cards

def hair_field(spec, E, top_y):
    """analytic hair cover for bind-space points: dist(P) = height above the hairline (m, ears pushed out),
    alpha(P) = soft 0..1 cover for painting; plus the skull centre."""
    st = spec['style']; Ec = (E[0] + E[1]) / 2; Ey = Ec[1]; k = (top_y - Ey) / 0.115
    Hc = np.array([0.0, (Ey + top_y) / 2, Ec[2] - 0.085 * k])
    pts = HAIRLINE['m' if spec['gender'] > 0.5 and spec['years'] > 12 else 'f']
    px = np.array([a for a, _ in pts]); py = np.array([h for _, h in pts]) * k
    def dist(P):
        x, y, z = P[:, 0] - Hc[0], P[:, 1], P[:, 2] - Hc[2]
        phi = np.abs(np.arctan2(x, z)); hl = Ey + np.interp(phi, px, py)
        jit = 0.0018 * np.sin(P[:, 0] * 610 + np.sin(P[:, 1] * 300) * 2) * np.sin(P[:, 1] * 530 + P[:, 2] * 270)
        ear = np.clip((np.abs(x) - 0.0745 * k) / (0.004 * k), 0, 1) * np.clip((Ey + 0.024 * k - y) / (0.006 * k), 0, 1) * np.clip((phi - 1.25) / 0.12, 0, 1) * np.clip((2.05 - phi) / 0.15, 0, 1)
        d = y - hl + jit - 0.05 * ear
        if st == 'bald':
            d = np.minimum(d, np.minimum(Hc[1] + 0.012 * k - y, (phi - 1.12) * 0.08))
        return d
    def alpha(P, soft=0.0035):
        a = np.clip(dist(P) / (2 * soft) + 0.5, 0, 1); return a * a * (3 - 2 * a)
    return alpha, dist, Hc, Ey, k

def hair_volume(spec, Vp, W, E, top_y, jidx):
    """how far each scalp vertex moves out along its normal to give the hair its volume (rising gently from just inside the hairline)."""
    st = spec['style']; alpha, dist, Hc, Ey, k = hair_field(spec, E, top_y)
    head = (W[:, jidx['head']] + W[:, jidx['neck']]) > 0.6
    d = np.where(head, dist(Vp), -1)
    top, side = THICK[st]
    ty = np.clip((Vp[:, 1] - (Ey + 0.02 * k)) / ((top_y - Ey - 0.02 * k)), 0, 1) ** 0.7
    thick = (side + (top - side) * ty) * k
    ramp = np.clip((d - 0.004) / 0.03, 0, 1); ramp = ramp * ramp * (3 - 2 * ramp)
    off = thick * ramp + 0.0004
    if st == 'curly':
        bump = np.sin(Vp[:, 0] * 190 + 1.3) * np.sin(Vp[:, 1] * 175) * np.sin(Vp[:, 2] * 205 + 0.4)
        off = off + 0.008 * ramp * (0.5 + 0.5 * bump)
    return off * (d > 0), alpha, Hc

def hair_curtain(Vb, W, Hc, Ey, top_y, J, jidx, k, bv, ncol=30, nrow=22):
    """long hair: a two-sided sheet hanging from the back and sides of the head, draped over the body's shape."""
    P = Vb[bv]; ax, az = Hc[0], Hc[2]
    pa = np.arctan2(P[:, 0] - ax, P[:, 2] - az); pr = np.hypot(P[:, 0] - ax, P[:, 2] - az)
    yTop = top_y - 0.004 * k; ySh = J['lSh'][1]
    S = np.linspace(-1, 1, ncol); rng = np.random.default_rng(5)
    yEnd = np.interp(np.abs(S), [0, 0.6, 0.85, 1.0], [ySh - 0.17 * k, ySh - 0.15 * k, ySh - 0.08 * k, ySh - 0.0]) + rng.normal(0, 0.008, ncol)
    R = np.zeros((nrow, ncol)); Y = np.zeros((nrow, ncol)); A = np.pi + S * 1.72
    for c in range(ncol):
        ys = np.linspace(yTop, yEnd[c], nrow); Y[:, c] = ys; prev = 0.0
        da = np.abs((pa - A[c] + np.pi) % (2 * np.pi) - np.pi)
        for r_ in range(nrow):
            m = (np.abs(P[:, 1] - ys[r_]) < 0.014) & (da < 0.14)
            body = pr[m].max() if m.any() else prev
            prev = max(prev, body)                       # hair falls straight once past the widest point above
            R[r_, c] = prev
    for _ in range(3):                                   # soften the drape across the strands and down them
        R[:, 1:-1] = (R[:, :-2] + 2 * R[:, 1:-1] + R[:, 2:]) / 4; R[1:-1] = np.maximum(R[1:-1], (R[:-2] + 2 * R[1:-1] + R[2:]) / 4)
    t = np.linspace(0, 1, nrow)[:, None]
    g = np.clip(t / 0.45, 0, 1); gap = (0.0015 + 0.01 * g * g * (3 - 2 * g)) * k
    V, UVs, F = [], [], []
    for layer, dr in ((0, 0.0), (1, -0.0035 * k)):
        for r_ in range(nrow):
            for c in range(ncol):
                rad = R[r_, c] + gap[r_, 0] + dr
                V.append([ax + np.sin(A[c]) * rad, Y[r_, c], az + np.cos(A[c]) * rad]); UVs.append(hair_uv(c / (ncol - 1), 1 - r_ / (nrow - 1)))
    idx = lambda l, r_, c: l * nrow * ncol + r_ * ncol + c
    for r_ in range(nrow - 1):
        for c in range(ncol - 1):
            q = [idx(0, r_, c), idx(0, r_, c + 1), idx(0, r_ + 1, c + 1), idx(0, r_ + 1, c)]
            F.append(q if True else q[::-1]); F.append([idx(1, r_, c), idx(1, r_ + 1, c), idx(1, r_ + 1, c + 1), idx(1, r_, c + 1)])
    for c in range(ncol - 1):                            # close the bottom edge
        F.append([idx(0, nrow - 1, c), idx(0, nrow - 1, c + 1), idx(1, nrow - 1, c + 1), idx(1, nrow - 1, c)])
    for r_ in range(nrow - 1):                           # and the two side edges
        F.append([idx(0, r_, 0), idx(0, r_ + 1, 0), idx(1, r_ + 1, 0), idx(1, r_, 0)])
        F.append([idx(0, r_, ncol - 1), idx(1, r_, ncol - 1), idx(1, r_ + 1, ncol - 1), idx(0, r_ + 1, ncol - 1)])
    V = np.array(V); w = np.zeros((len(V), len(mh.GAME_JOINTS)))
    kk = np.clip((J['neck'][1] + 0.03 * k - V[:, 1]) / (0.12 * k), 0, 1); w[:, jidx['head']] = 1 - kk; w[:, jidx['spine']] = kk
    Rout = R + gap
    class Cyl:                                           # the sheet's outer radius at (angle round the head, height)
        def _c(self, ph):
            a = ph % (2 * np.pi); sv = np.clip((a - np.pi) / 1.72, -1, 1); return (sv + 1) / 2 * (ncol - 1)
        def radius(self, ph, y):
            cf = self._c(ph); c0 = int(min(cf, ncol - 2)); f = cf - c0; out = 0
            for c_, wt in ((c0, 1 - f), (c0 + 1, f)):
                rf = np.clip((yTop - y) / max(yTop - yEnd[c_], 1e-6) * (nrow - 1), 0, nrow - 1.001); r0 = int(rf); g_ = rf - r0
                out += wt * (Rout[r0, c_] * (1 - g_) + Rout[r0 + 1, c_] * g_)
            return out
        def yend(self, ph): return float(np.interp(self._c(ph), np.arange(ncol), yEnd))
    return V, F, UVs, w, Cyl(), V[:nrow * ncol]

# atlas regions the MakeHuman layout leaves free (checked against the body UVs)
EYE_UV = (0.797, 0.952, 0.044)                # centre u, v, radius: one shared eye disc
HAIR_UV = (0.855, 0.835, 0.985, 0.985)        # hair swatch (strands along v) for ponytails, long hair, tufts
def hair_uv(u, v):
    u0, v0, u1, v1 = HAIR_UV; return (u0 + (u1 - u0) * float(np.clip(u, 0, 1)), v0 + (v1 - v0) * float(np.clip(v, 0, 1)))

def eyeball(c, r, nlat=12, nlon=20):
    """a UV sphere looking down +z, mapped azimuthally into the eye disc (front pole at the disc centre)."""
    cu, cv, R = EYE_UV; V, UV, F, FT = [c + np.array([0, 0, r])], [(cu, cv)], [], []
    ring = lambda i, q: 1 + (i - 1) * nlon + q % nlon
    for i in range(1, nlat):
        th = math.pi * i / nlat
        for q in range(nlon):
            ph = 2 * math.pi * q / nlon; V.append(c + r * np.array([math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)]))
            rho = R * (th / math.pi) ** 0.6; UV.append((cu + rho * math.cos(ph), cv + rho * math.sin(ph)))
    back = len(V); V.append(c - np.array([0, 0, r]))
    for q in range(nlon):
        F.append([0, ring(1, q), ring(1, q + 1)]); FT.append([0, ring(1, q), ring(1, q + 1)])
    for i in range(1, nlat - 1):
        for q in range(nlon):
            f = [ring(i, q), ring(i + 1, q), ring(i + 1, q + 1), ring(i, q + 1)]; F.append(f); FT.append(list(f))
    for q in range(nlon):
        ph = 2 * math.pi * (q + 0.5) / nlon; UV.append((cu + R * math.cos(ph), cv + R * math.sin(ph)))
        F.append([ring(nlat - 1, q), back, ring(nlat - 1, q + 1)]); FT.append([ring(nlat - 1, q), len(UV) - 1, ring(nlat - 1, q + 1)])
    return np.array(V), np.array(UV), F, FT

def tube(path, r0, r1, segs=10):
    """a tapered tube along a polyline (ponytail, tuft), with per-corner UVs in the hair swatch."""
    P = np.array(path, float); V, F, FU = [], [], []
    for i, p in enumerate(P):
        d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; d /= np.linalg.norm(d)
        a = np.cross(d, [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); r = r0 + (r1 - r0) * i / (len(P) - 1)
        for q in range(segs):
            t = q / segs * 2 * math.pi; V.append(p + (a * math.cos(t) + b * math.sin(t)) * r)
    n = len(P) - 1
    for i in range(n):
        for q in range(segs):
            a0, a1 = i * segs + q, i * segs + (q + 1) % segs; F.append([a0, a1, a1 + segs, a0 + segs])
            FU.append([hair_uv(q / segs, 1 - i / n), hair_uv((q + 1) / segs, 1 - i / n), hair_uv((q + 1) / segs, 1 - (i + 1) / n), hair_uv(q / segs, 1 - (i + 1) / n)])
    V.append(P[-1] + (P[-1] - P[-2]) * 0.15); tip = len(V) - 1
    for q in range(segs):
        F.append([n * segs + q, tip, n * segs + (q + 1) % segs]); FU.append([hair_uv(q / segs, 0.02), hair_uv((q + 0.5) / segs, 0.0), hair_uv((q + 1) / segs, 0.02)])
    return np.array(V), F, FU

def cavity(V, N, faces):
    """per-vertex concavity 0..1 (creases, eye sockets, ears, between fingers) for a cheap baked occlusion."""
    E = set()
    for f in faces:
        for a in range(len(f)):
            u, v = f[a], f[(a + 1) % len(f)]; E.add((min(u, v), max(u, v)))
    E = np.array(sorted(E)); n = len(V)
    acc = np.zeros((n, 3)); cnt = np.zeros(n); el = np.zeros(n)
    for a, b in ((0, 1), (1, 0)):
        np.add.at(acc, E[:, a], V[E[:, b]]); np.add.at(cnt, E[:, a], 1)
        np.add.at(el, E[:, a], np.linalg.norm(V[E[:, b]] - V[E[:, a]], axis=1))
    ok = cnt > 0; c = np.zeros(n)
    lap = acc[ok] / cnt[ok, None] - V[ok]; c[ok] = (lap * N[ok]).sum(1) / (el[ok] / cnt[ok]) 
    for _ in range(2):
        s = np.zeros(n); np.add.at(s, E[:, 0], c[E[:, 1]]); np.add.at(s, E[:, 1], c[E[:, 0]])
        c = np.where(ok, 0.5 * c + 0.5 * s / np.maximum(cnt, 1), c)
    return np.clip(c * 2.2, 0, 1)

def person(name, spec, base, skel, mhw):
    V0, VT, F, FT, FG = base
    V, s, expr, bv = build_geometry(spec, base)
    W = mh.game_weights(len(V), mhw)
    Vp, J, B = game_rig(V, skel, W)
    jidx = {j: i for i, j in enumerate(mh.GAME_JOINTS)}
    groups = {}
    for i, g in enumerate(FG): groups.setdefault(g, []).append(i)
    vset = lambda g: np.unique(np.concatenate([F[i] for i in groups[g]]))
    body_f = groups['body']; teeth_f = groups['helper-upper-teeth'] + groups['helper-lower-teeth']
    region = {}
    for i in body_f: [region.__setitem__(v, 'body') for v in F[i]]
    for i in teeth_f: [region.__setitem__(v, 'teeth') for v in F[i]]
    teeth_v = np.array([region.get(v) == 'teeth' for v in range(len(V))])
    W[teeth_v] = 0; W[teeth_v, jidx['head']] = 1
    N = dress.vertex_normals(Vp, [F[i] for i in body_f])
    top, bot, shoe, sock = dress.masks(spec, Vp, W, J, jidx)
    eyeV = [vset('helper-l-eye'), vset('helper-r-eye')]
    E = [Vp[ev].mean(0) for ev in eyeV]; eye_r = float(np.mean([np.linalg.norm(Vp[ev] - e, axis=1).mean() for ev, e in zip(eyeV, E)]))
    ut = Vp[vset('helper-upper-teeth')]; lt = Vp[vset('helper-lower-teeth')]
    mouth = np.array([0.0, (ut[:, 1].min() + lt[:, 1].max()) / 2, max(ut[:, 2].max(), lt[:, 2].max()) + 0.006])
    top_y = Vp[bv, 1].max()
    hoff, alpha, Hc = hair_volume(spec, Vp, W, E, top_y, jidx)
    headv = (W[:, jidx['head']] > 0.6) & (Vp[:, 1] > E[0][1] - 0.02)
    r_head = float(np.abs(Vp[headv, 0]).max())
    cav = cavity(Vp, N, [F[i] for i in body_f])
    face = {'eyes': E, 'mouth': mouth, 'centre': Hc, 'top': top_y, 'hair_alpha': alpha, 'ankleY': J['lAn'][1], 'ankleZ': J['lAn'][2]}
    # clothes stand off the skin a little
    infl = np.maximum(top * 0.006, bot * 0.008) + shoe * 0.004 + sock * 0.0015
    Vb = Vp + N * (infl + hoff)[:, None]
    M = np.stack([top, bot, shoe, sock, cav], 1)
    sel = body_f + teeth_f
    T, TU = tri_split(F, FT, sel)
    img = dress.bake(spec, Vb, VT, T, TU, {v: region.get(v, 'body') for v in range(len(V))}, M, face, size=1024, rig=(Vp, W, J, jidx))
    dress.paint_eye(img, spec, EYE_UV); dress.paint_hair(img, spec, HAIR_UV)
    # one skinned mesh: skin + clothes + hair, teeth, eyeballs and any extra hair, all on the one texture
    PV, PW, PUV, PF, PFT = [Vb], [W], [VT], [F[i] for i in sel], [FT[i] for i in sel]
    nv = lambda: sum(len(a) for a in PV); nuv = lambda: sum(len(a) for a in PUV)
    def add(v, f, ft, w, uv=None):
        o, ou = nv(), nuv(); PV.append(np.asarray(v)); PW.append(w); PF.extend([[o + i for i in q] for q in f])
        if uv is not None: PUV.append(np.asarray(uv)); PFT.extend([[ou + i for i in q] for q in ft])
        else: PFT.extend(ft)                                       # ft already indexes the body UVs
    for e in E:
        ev, euv, ef, eft = eyeball(e, eye_r * 0.985); w = np.zeros((len(ev), len(mh.GAME_JOINTS))); w[:, jidx['head']] = 1
        add(ev, ef, eft, w, euv)
    def add_cornered(v, f, fu, joint_w):
        uv = [c for q in fu for c in q]; ft = []; k = 0
        for q in fu: ft.append(list(range(k, k + len(q)))); k += len(q)
        add(v, f, ft, joint_w, uv)
    def rigid(n_, j): w = np.zeros((n_, len(mh.GAME_JOINTS))); w[:, jidx[j]] = 1; return w
    st = spec['style']; extra = {}
    if st == 'ponytail':
        backz = Vp[headv, 2].min(); A = np.array([0, E[0][1] + 0.03, backz + 0.006])
        path = [A, A + [0, -0.045, -0.035], A + [0, -0.12, -0.05], A + [0, -0.2, -0.04], A + [0, -0.25, -0.025]]
        tv, tf, tu = tube(path, 0.015, 0.004, 10); J['pony'] = A; add_cornered(tv, tf, tu, rigid(len(tv), 'pony'))   # a core under the tail's cards
        extra = {'anchor': A, 'path': path}
        sv, sf, su = tube([A + [0, 0.012, 0.004], A + [0, -0.012, -0.012]], 0.024, 0.024, 12)
        su = [[(0.75, 0.88)] * len(q) for q in su]                # scrunchie: a painted dot beside the eye disc
        add_cornered(sv, sf, su, rigid(len(sv), 'pony'))
    if st == 'long':
        cv_, cf_, cu_, cw_, cyl, outer = hair_curtain(Vb, W, Hc, E[0][1], top_y, J, jidx, (top_y - E[0][1]) / 0.115, bv)
        add(cv_, cf_, cf_, cw_, cu_); extra = {'cyl': cyl, 'envpts': outer}
    if st == 'tuft':
        A = np.array([0.0, top_y - 0.002, Hc[2] + 0.03])
        tv, tf, tu = tube([A + np.array(d_) * 0.72 for d_ in ([0, 0, 0], [0.002, 0.012, 0.012], [0.004, 0.018, 0.028], [0.006, 0.012, 0.04], [0.006, 0.004, 0.036])], 0.006, 0.0012, 8)
        add_cornered(tv, tf, tu, rigid(len(tv), 'head'))
    # hair cards over everything (their own mesh: alpha-textured strands)
    _, hdist, _, Ey_, k_ = hair_field(spec, E, top_y)
    scalp_f = [i for i in body_f if min((W[v, jidx['head']] + W[v, jidx['neck']]) for v in F[i]) > 0.6]
    HV, HN, HUV, HF, HW, HR = hair.grow(spec, Vb, F, scalp_f, hdist, Hc, top_y, Ey_, k_, jidx, J, extra)
    objs_hair = dict(V=HV, N=HN, UV=HUV, F=HF, W=HW, R=HR, img=hair.strand_texture(spec['hair'], curly=st == 'curly'))
    BV = np.concatenate(PV); BW = np.concatenate(PW); BUV = np.concatenate(PUV)
    shapes = {k: np.r_[d, np.zeros((len(BV) - len(d), 3))] for k, d in expr.items()}
    objs = {'body': dict(V=BV, F=PF, FT=PFT, UV=BUV, W=BW, img=img, shape=shapes), 'hair': objs_hair}
    # dress skirt from the fitted skirt helper: trimmed to the hem, flared so legs don't poke through
    if spec.get('top', {}).get('type') == 'dress':
        sf = groups['helper-skirt']; sv = vset('helper-skirt'); rm = {v: q for q, v in enumerate(sv)}
        hemY = J['hips'][1] - spec['top']['hem'] * (J['hips'][1] - J['lAn'][1])
        SV = Vp[sv].copy(); ytop = SV[:, 1].max(); keep = [f for f in (F[i] for i in sf) if max(Vp[v, 1] for v in f) > hemY]
        SV[:, 1] = np.maximum(SV[:, 1], hemY)
        tt = np.clip((ytop - SV[:, 1]) / max(ytop - hemY, 1e-6), 0, 1); c = np.array([0, 0, J['hips'][2]])
        SV[:, [0, 2]] = (SV[:, [0, 2]] - c[[0, 2]]) * (1.03 + 0.3 * tt)[:, None] + c[[0, 2]]
        su = (np.arctan2(SV[:, 0], SV[:, 2] - c[2]) / (2 * math.pi) + 0.5) * 6.0; svv = (SV[:, 1] - hemY) / 0.21
        objs['skirt'] = dict(V=SV, F=[[rm[v] for v in f] for f in keep], UVv=np.c_[su, svv], img=dress.pattern_tex(spec['top'].get('pat'), spec['top']['col'], spec['top'].get('pat2', 0xffffff)))
        J['skirt'] = J['hips'].copy()
    # ear lobes (for earrings): the lowest points of each ear
    kk = (top_y - E[0][1]) / 0.115; hx, hy, hz = Vb[:, 0], Vb[:, 1], Vb[:, 2] - Hc[2]; hph = np.abs(np.arctan2(hx, hz))
    lobes = []
    for sgn in (1, -1):
        m_ = headv | ((W[:, jidx['head']] > 0.5) & (hy > E[0][1] - 0.08 * kk))
        cand = np.where(m_ & (hx * sgn > 0.066 * kk) & (hph > 1.3) & (hph < 2.0) & (hy > E[0][1] - 0.075 * kk) & (hy < E[0][1] - 0.01 * kk))[0]
        cand = cand[np.argsort(Vb[cand, 1])[:6]] if len(cand) else cand
        lobes.append(Vb[cand].mean(0).tolist() if len(cand) else [sgn * 0.075 * kk, E[0][1] - 0.045 * kk, Hc[2]])
    # how tall and wide the head is with its hair (hats sit on this)
    hv_ = np.where(headv)[0]; up = Vb[hv_][Vb[hv_, 1] > E[0][1] + 0.03 * kk]
    hpts = np.r_[up, HV[HV[:, 1] > E[0][1] + 0.03 * kk]] if len(HV) else up
    hair_top = float(max(Vb[bv, 1].max(), hpts[:, 1].max())); hair_w = float(np.abs(hpts[:, 0]).max())
    info = dict(r=r_head, centre=Hc.tolist(), eyes=[e.tolist() for e in E], eyeR=eye_r, ears=lobes, mouth=mouth.tolist(), top=float(Vb[bv, 1].max()),
                hairTop=hair_top, hairW=hair_w,
                joints={k: np.asarray(v).tolist() for k, v in J.items()}, scale=s)
    return objs, J, info

# ------------------------------------------------------------------ Blender export
def to_b(v): v = np.asarray(v); return np.c_[v[..., 0], -v[..., 2], v[..., 1]] if v.ndim == 2 else (float(v[0]), float(-v[2]), float(v[1]))

def export(name, objs, J, info, path):
    import bpy
    from mathutils import Matrix
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    arm = bpy.data.armatures.new('Rig'); ao = bpy.data.objects.new('Rig', arm); sc.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
    used = [j for j in mh.GAME_JOINTS if j in J]
    for j in used:
        eb = arm.edit_bones.new(j); h = to_b(J[j]); eb.head = h; eb.tail = (h[0], h[1], h[2] + 0.05)
    for j in used:
        p = mh.GAME_PARENT.get(j)
        if p and p in used: arm.edit_bones[j].parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    jidx = {j: i for i, j in enumerate(mh.GAME_JOINTS)}
    def mesh_obj(oname, V, Fs, W=None, uv=None, img=None, colors=None, shapes=None, joint=None, rough=0.6, normals=None, share=None):
        me = bpy.data.meshes.new(oname); vids = sorted({v for f in Fs for v in f}) if uv is not None and 'FT' in uv else None
        if vids is not None:
            remap = {v: k for k, v in enumerate(vids)}; Vb = to_b(V[vids]); faces = [[remap[v] for v in f] for f in Fs]
        else:
            Vb = to_b(V); faces = Fs; vids = list(range(len(V)))
        me.from_pydata([tuple(x) for x in Vb], [], faces); me.update()
        for p in me.polygons: p.use_smooth = True
        if normals is not None: me.normals_split_custom_set_from_vertices([tuple(float(c) for c in n) for n in to_b(normals[vids])])
        ob = bpy.data.objects.new(oname, me); sc.collection.objects.link(ob)
        if share is not None: img = None; colors = None                        # reuse another mesh's material (one texture in the file)
        mat = share.data.materials[0] if share is not None else bpy.data.materials.new(oname + '_mat'); mat.use_nodes = True; bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = rough; mat.use_backface_culling = oname not in ('Skirt', 'Hair', 'HairLOD')
        if uv is not None:
            ul = me.uv_layers.new(name='UVMap')
            if 'FT' in uv:
                k = 0
                for fi, ft in enumerate(uv['FT']):
                    for t_ in ft: ul.data[k].uv = (float(uv['UV'][t_][0]), float(uv['UV'][t_][1])); k += 1
            else:
                k = 0
                for f in faces:
                    for v in f: ul.data[k].uv = (float(uv['UVv'][v][0]), float(uv['UVv'][v][1])); k += 1
        if img is not None:
            h, w, nc = img.shape; im = bpy.data.images.new(oname + '_tex', w, h, alpha=nc == 4)
            px = np.ones((h, w, 4), np.float32); px[..., :nc] = img                  # sRGB values, as Blender stores byte images
            im.colorspace_settings.name = 'sRGB'
            im.pixels.foreach_set(px.ravel())
            if nc == 4: im.file_format = 'PNG'; im.pack()
            else:                                   # saved as a real JPEG so the glTF export (format AUTO) keeps it JPEG
                fp = os.path.join(OUT, f'_{oname}_{os.getpid()}.jpg'); os.makedirs(OUT, exist_ok=True)
                im.filepath_raw = fp; im.file_format = 'JPEG'; sc.render.image_settings.quality = 90; im.save(); im.pack()
            tn = mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = im; mat.node_tree.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
            if nc == 4: mat.node_tree.links.new(tn.outputs['Alpha'], bsdf.inputs['Alpha'])
        if colors is not None:
            ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
            for i, c in enumerate(colors): ca.data[i].color = (float(c[0]) ** 2.2, float(c[1]) ** 2.2, float(c[2]) ** 2.2, 1.0)
            cn = mat.node_tree.nodes.new('ShaderNodeVertexColor'); cn.layer_name = 'Col'; mat.node_tree.links.new(cn.outputs['Color'], bsdf.inputs['Base Color'])
        me.materials.append(mat)
        for j in used: ob.vertex_groups.new(name=j)
        if W is not None:
            for k, v in enumerate(vids):
                w = W[v]; top = np.argsort(-w)[:4]; tot = w[top].sum()
                if tot <= 0: continue
                for ji in top:
                    if w[ji] > 1e-4 and mh.GAME_JOINTS[ji] in used: ob.vertex_groups[mh.GAME_JOINTS[ji]].add([k], float(w[ji] / tot), 'REPLACE')
        elif joint: ob.vertex_groups[joint].add(list(range(len(vids))), 1.0, 'REPLACE')
        if shapes:
            ob.shape_key_add(name='Basis')
            for sk, D in shapes.items():
                kb = ob.shape_key_add(name=sk); co = to_b(V[vids] + D[vids]); kb.data.foreach_set('co', co.astype(np.float32).ravel())
        md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = ao; ob.parent = ao
        return ob
    b = objs['body']
    body = mesh_obj('Body', b['V'], b['F'], W=b['W'], uv={'FT': b['FT'], 'UV': b['UV']}, img=b['img'], shapes=b['shape'], rough=0.62)
    # lighter copies without morphs, collapse-decimated: BodyMid (~12k tris, with the light hair cards) for the usual
    # game camera, BodyLOD (~6k, the painted scalp carries the hair) for distance
    def decimated(name, ratio):
        lod = body.copy(); lod.data = body.data.copy(); lod.name = name; lod.data.name = name; sc.collection.objects.link(lod)
        if lod.data.shape_keys: lod.shape_key_clear()
        for md in list(lod.modifiers): lod.modifiers.remove(md)
        dec = lod.modifiers.new('Dec', 'DECIMATE'); dec.decimate_type = 'COLLAPSE'; dec.ratio = ratio; dec.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = lod
        with bpy.context.temp_override(object=lod, active_object=lod, selected_objects=[lod]):
            bpy.ops.object.modifier_apply(modifier='Dec')
        am = lod.modifiers.new('Armature', 'ARMATURE'); am.object = ao; lod.parent = ao
    decimated('BodyMid', 0.44); decimated('BodyLOD', 0.22)
    h = objs['hair']
    if len(h['V']):
        hob = mesh_obj('Hair', h['V'], h['F'], W=h['W'], uv={'UVv': h['UV']}, img=h['img'], normals=h['N'], rough=0.62)
        LV, LN, LUV, LF, LW = hair.lod(h['V'], h['N'], h['UV'], h['W'], h['R'])
        if len(LV): mesh_obj('HairLOD', LV, LF, W=LW, uv={'UVv': LUV}, normals=LN, share=hob)
    if 'skirt' in objs:
        s = objs['skirt']; mesh_obj('Skirt', s['V'], s['F'], uv={'UVv': s['UVv']}, img=s['img'], joint='skirt', rough=0.8)
    ao['villa'] = json.dumps(info)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_skins=True, export_morph=True, export_image_format='AUTO',
                              export_yup=True, export_animations=False, export_extras=True, export_apply=False)

if __name__ == '__main__':
    import time
    base = mh.load_obj(); skel = mh.skeleton(); mhw = mh.weights()
    def ints(v):   # "#rrggbb" strings → ints, recursively
        if isinstance(v, str) and v.startswith('#'): return int(v[1:], 16)
        if isinstance(v, dict): return {k: ints(x) for k, x in v.items()}
        return v
    PEOPLE = {k: ints(v) for k, v in json.load(open(sys.argv[1])).items()}
    for n in (sys.argv[2:] or list(PEOPLE)):
        t0 = time.time(); objs, J, info = person(n, PEOPLE[n], base, skel, mhw)
        out = os.path.join(OUT, n + '.glb'); export(n, objs, J, info, out)
        print(n, 'ok', round(time.time() - t0, 1), 's', os.path.getsize(out) // 1024, 'KB')
