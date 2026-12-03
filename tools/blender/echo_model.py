# «Эхо» — модель существа для ABYSSAL. Запуск:
#   blender -b --factory-startup --python tools/blender/echo_model.py -- <stage> <outdir>
# stage: shape (форма + рендеры), full (форма + риг + запекание + экспорт GLB)
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
STAGE = argv[0] if argv else 'shape'
OUT = argv[1] if len(argv) > 1 else os.path.join(os.getcwd(), 'echo_out')
os.makedirs(OUT, exist_ok=True)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VOXEL = float(os.environ.get('ECHO_VOXEL', '0.0042'))
random.seed(7)

V = Vector
C = bpy.context
D = bpy.data


def link(ob):
    C.scene.collection.objects.link(ob)
    return ob


def activate(ob, others=()):
    for o in C.view_layer.objects:
        o.select_set(False)
    for o in others:
        o.select_set(True)
    ob.select_set(True)
    C.view_layer.objects.active = ob


def apply_mods(ob):
    activate(ob)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def join(objs, name):
    activate(objs[0], objs[1:])
    bpy.ops.object.join()
    ob = C.active_object
    ob.name = name
    return ob


def lerp(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------------------
# Скелет (Blender: +Z вверх, морда смотрит в −Y, левая сторона существа — +X).
# Поза покоя — слегка согнутые локти и колени (нужно для однозначной плоскости сгиба в игре).
# ---------------------------------------------------------------------------
J = {}


def sym(name, p):
    J[name + '.L'] = V(p)
    J[name + '.R'] = V((-p[0], p[1], p[2]))


J['hips'] = V((0, 0.02, 1.16))
J['spine1'] = V((0, 0.035, 1.38))
J['spine2'] = V((0, 0.04, 1.6))
J['chest'] = V((0, 0.02, 1.8))
J['neck'] = V((0, -0.02, 1.97))
J['head'] = V((0, -0.07, 2.13))
J['head_end'] = V((0, -0.05, 2.52))
sym('shoulder', (0.05, 0.03, 1.9))
sym('upperarm', (0.25, 0.05, 1.89))
sym('forearm', (0.62, 0.13, 1.22))
sym('hand', (0.88, -0.01, 0.5))
sym('hand_end', (0.93, -0.06, 0.37))
sym('thigh', (0.12, 0.02, 1.12))
sym('shin', (0.17, -0.2, 0.62))
sym('foot', (0.18, 0.13, 0.2))
sym('toe', (0.185, 0.02, 0.035))
sym('toe_end', (0.19, -0.17, 0.0))

# пальцы: смещение основания от конца кисти (x, y), длины двух фаланг, радиус
FINGERS = {
    'f1': ((-0.012, -0.045), 0.2, 0.19, 0.016),
    'f2': ((0.026, -0.022), 0.23, 0.21, 0.017),
    'f3': ((0.058, 0.012), 0.2, 0.18, 0.015),
    'th': ((-0.035, -0.035), 0.12, 0.11, 0.015),
}
TOES = (-0.045, 0.0, 0.045)


def finger_points(side):
    s = 1 if side == 'L' else -1
    he = J['hand_end.' + side]
    hdir = (he - J['hand.' + side]).normalized()
    out = {}
    for fn, (off, l1, l2, r) in FINGERS.items():
        base = he + V((off[0] * s, off[1], 0.0))
        if fn == 'th':
            d1 = (hdir + V((-0.55 * s, -0.7, 0.25))).normalized()
            k = base + d1 * l1
            d2 = (d1 + V((0.25 * s, -0.25, -0.6))).normalized()
        else:
            spread = V((off[0] * s * 2.6, off[1] * 2.0, 0))
            d1 = (hdir + spread).normalized()
            k = base + d1 * l1
            d2 = (d1 + V((0, -0.3, -0.45))).normalized()
        tip = k + d2 * l2
        out[fn] = (base, k, tip, r)
    return out


def toe_points(side):
    s = 1 if side == 'L' else -1
    to, te = J['toe.' + side], J['toe_end.' + side]
    out = []
    for dx in TOES:
        b0 = to + V((dx * s * 0.6, -0.01, 0.0))
        tip = te + V((dx * s * 2.0, abs(dx) * 0.8, 0.0))
        mid = lerp(b0, tip, 0.5) + V((0, 0, 0.025))
        out.append((b0, mid, tip))
    return out


# ---------------------------------------------------------------------------
# Геометрические помощники
# ---------------------------------------------------------------------------
def skin_object(name, chains, subd=2):
    me = D.meshes.new(name)
    bm = bmesh.new()
    radii = []
    for ch in chains:
        prev = None
        for p, r in ch:
            v = bm.verts.new(p)
            radii.append(r)
            if prev is not None:
                bm.edges.new((prev, v))
            prev = v
    bm.to_mesh(me)
    bm.free()
    ob = link(D.objects.new(name, me))
    mod = ob.modifiers.new('skin', 'SKIN')
    sv = me.skin_vertices[0].data
    for i, r in enumerate(radii):
        sv[i].radius = r
    i = 0
    for ch in chains:
        sv[i].use_root = True
        i += len(ch)
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = subd
    apply_mods(ob)
    return ob


def chain(points, radii, n=3):
    out = []
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        ra, rb = radii[i], radii[i + 1]
        for k in range(n):
            t = k / n
            out.append((lerp(a, b, t), (lerp(ra[0], rb[0], t), lerp(ra[1], rb[1], t))))
    out.append((points[-1], radii[-1]))
    return out


def ellipsoid(name, center, size, rot=(0, 0, 0), seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=1, location=center, rotation=rot)
    ob = C.active_object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def tube(name, pts, r0, r1=None, res=10, rmid=None):
    cu = D.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = res
    cu.bevel_depth = 1.0
    cu.bevel_resolution = 3
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    r1 = r0 if r1 is None else r1
    for i, p in enumerate(pts):
        bp = sp.bezier_points[i]
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
        t = i / max(1, len(pts) - 1)
        r = r0 + (r1 - r0) * t
        if rmid is not None:
            r += (rmid - (r0 + r1) / 2) * math.sin(math.pi * t)
        bp.radius = r
    ob = link(D.objects.new(name, cu))
    activate(ob)
    bpy.ops.object.convert(target='MESH')
    return C.active_object


def bvh(ob):
    dg = C.evaluated_depsgraph_get()
    return BVHTree.FromObject(ob, dg)


def surface_y(tree, x, z, y0=-1.0):
    """Точка поверхности головы при взгляде спереди (луч вдоль +Y)."""
    hit = tree.ray_cast(V((x, y0, z)), V((0, 1, 0)), 3.0)
    return hit[0], hit[1]


def boolean(ob, cutter, op='DIFFERENCE'):
    b = ob.modifiers.new('b', 'BOOLEAN')
    b.object = cutter
    b.operation = op
    try:
        b.solver = 'EXACT'
    except Exception:
        pass
    apply_mods(ob)
    D.objects.remove(cutter)


# ---------------------------------------------------------------------------
# Голова: вытянутый череп, впалые виски, надбровные гребни, вертикальная пасть, гроздь глаз
# ---------------------------------------------------------------------------
MOUTH_Z = (2.035, 2.34)


def mouth_halfwidth(z):
    t = (z - MOUTH_Z[0]) / (MOUTH_Z[1] - MOUTH_Z[0])
    if t < 0 or t > 1:
        return 0
    # широкая в нижней трети, сужается к переносице
    return 0.006 + 0.03 * math.sin(math.pi * min(1, t * 1.25)) ** 0.8 * (1 - t * 0.55)


EYES = [(-0.042, 2.395, 0.0105), (0.038, 2.405, 0.008), (0.018, 2.44, 0.006), (-0.066, 2.43, 0.0055), (-0.018, 2.455, 0.005), (0.062, 2.43, 0.0045), (-0.05, 2.36, 0.004)]


def build_head():
    H = J['head']
    parts = []
    parts.append(ellipsoid('skull', H + V((0, -0.02, 0.2)), (0.085, 0.118, 0.205), rot=(-0.3, 0, 0), seg=48))
    parts.append(ellipsoid('cranium', H + V((0, 0.06, 0.27)), (0.078, 0.125, 0.1), rot=(0.45, 0, 0), seg=40))
    parts.append(ellipsoid('jaw', H + V((0, -0.08, 0.03)), (0.06, 0.064, 0.085), rot=(0.35, 0, 0)))
    for sx in (1, -1):
        # костные шипы-наросты на затылке и вдоль черепа
        pass
    head = join(parts, 'head')
    r = head.modifiers.new('rm', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = VOXEL * 0.8
    sm = head.modifiers.new('sm', 'SMOOTH')
    sm.factor = 0.5
    sm.iterations = 4
    apply_mods(head)
    # впалые виски
    tree = bvh(head)
    for sx in (1, -1):
        boolean(head, ellipsoid('temple', V((0.1 * sx, -0.05, 2.34)), (0.028, 0.07, 0.06), seg=20))
        boolean(head, ellipsoid('cheekhole', V((0.088 * sx, -0.12, 2.2)), (0.03, 0.05, 0.07), seg=20))
    boolean(head, ellipsoid('eyepit', V((-0.01, -0.215, 2.42)), (0.085, 0.035, 0.05), seg=24))
    # губы-гребни по краю пасти
    tree = bvh(head)
    for sx in (1, -1):
        pts = []
        z = MOUTH_Z[0] - 0.005
        while z <= MOUTH_Z[1] + 0.006:
            w = mouth_halfwidth(z) + 0.009
            hit, _ = surface_y(tree, w * sx, z)
            if hit:
                pts.append(hit + V((0, 0.004, 0)))
            z += 0.02
        if len(pts) > 2:
            lip = tube('lip', pts, 0.006, 0.005, rmid=0.009)
            activate(head, [lip])
            bpy.ops.object.join()
    r = head.modifiers.new('rm', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = VOXEL * 0.8
    apply_mods(head)
    # пасть: глубокий клин
    tree = bvh(head)
    me = D.meshes.new('mcut')
    bm = bmesh.new()
    rings = []
    z = MOUTH_Z[0] - 0.01
    while z <= MOUTH_Z[1] + 0.012:
        w = max(0.003, mouth_halfwidth(z))
        hit, _ = surface_y(tree, 0, z)
        yf = (hit.y if hit else -0.17) - 0.05
        rings.append([bm.verts.new(p) for p in ((-w, yf, z), (w, yf, z), (w * 0.5, yf + 0.16, z), (-w * 0.5, yf + 0.16, z))])
        z += 0.01
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bm.to_mesh(me)
    bm.free()
    boolean(head, link(D.objects.new('mcut', me)))
    # глазницы — по поверхности
    tree = bvh(head)
    global EYE_POS
    EYE_POS = []
    for (x, z, r) in EYES:
        hit, nrm = surface_y(tree, x, z)
        if not hit:
            continue
        c = hit + V((0, r * 0.85, 0))
        EYE_POS.append((c, r, nrm))
        boolean(head, ellipsoid('eyecut', hit, (r * 1.35, r * 1.35, r * 1.35), seg=16))
    return head


EYE_POS = []


# ---------------------------------------------------------------------------
# Тело
# ---------------------------------------------------------------------------
def build_body():
    parts = []
    torso = [
        (J['hips'] + V((0, 0, -0.07)), (0.12, 0.09)),
        (J['hips'], (0.135, 0.1)),
        (lerp(J['hips'], J['spine1'], 0.5), (0.1, 0.078)),
        (J['spine1'], (0.078, 0.064)),
        (lerp(J['spine1'], J['spine2'], 0.5), (0.095, 0.08)),
        (J['spine2'], (0.13, 0.095)),
        (J['chest'], (0.145, 0.105)),
        (lerp(J['chest'], J['neck'], 0.6), (0.095, 0.07)),
        (J['neck'], (0.042, 0.042)),
        (lerp(J['neck'], J['head'], 0.5), (0.037, 0.04)),
        (J['head'] + V((0, 0.01, 0.04)), (0.04, 0.045)),
    ]
    chains = [torso]
    for s in 'LR':
        sx = 1 if s == 'L' else -1
        sh, ua, fa, hd, he = J['shoulder.' + s], J['upperarm.' + s], J['forearm.' + s], J['hand.' + s], J['hand_end.' + s]
        # рука: дельта, тощее плечо, узловатый локоть, жилистое предплечье, костлявое запястье
        chains.append(chain([sh, ua, lerp(ua, fa, 0.18), lerp(ua, fa, 0.55), lerp(ua, fa, 0.9), fa, lerp(fa, hd, 0.25), lerp(fa, hd, 0.7), hd],
                            [(0.055, 0.05), (0.062, 0.058), (0.05, 0.047), (0.036, 0.034), (0.034, 0.032), (0.043, 0.04), (0.038, 0.032), (0.026, 0.022), (0.028, 0.02)], 3))
        # пясть: кости от запястья к каждому пальцу (крупная кисть)
        for fn, (b0, k, tip, r) in finger_points(s).items():
            chains.append(chain([hd, lerp(hd, b0, 0.5), b0], [(0.02, 0.014), (0.016, 0.012), (r * 1.15, r * 1.05)], 3))
            chains.append(chain([b0, lerp(b0, k, 0.5), k, lerp(k, tip, 0.5), tip],
                                [(r * 1.15, r * 1.05), (r * 0.85, r * 0.8), (r * 1.05, r * 0.95), (r * 0.75, r * 0.7), (r * 0.5, r * 0.45)], 3))
        th, sn, ft, to, te = J['thigh.' + s], J['shin.' + s], J['foot.' + s], J['toe.' + s], J['toe_end.' + s]
        chains.append(chain([th, lerp(th, sn, 0.35), lerp(th, sn, 0.85), sn, lerp(sn, ft, 0.3), lerp(sn, ft, 0.85), ft, to],
                            [(0.08, 0.076), (0.074, 0.07), (0.046, 0.044), (0.046, 0.044), (0.046, 0.042), (0.028, 0.025), (0.032, 0.027), (0.034, 0.024)], 3))
        for b0, mid, tip in toe_points(s):
            chains.append(chain([to, b0, mid, tip], [(0.02, 0.016), (0.016, 0.013), (0.014, 0.012), (0.008, 0.007)], 3))
    parts.append(skin_object('skinbody', chains))

    # грудная клетка: объём + рёбра под кожей (наклонены вниз к грудине)
    parts.append(ellipsoid('thorax', J['chest'] + V((0, 0.005, -0.1)), (0.15, 0.112, 0.215)))
    for i in range(8):
        z0 = J['chest'].z + 0.05 - i * 0.052
        wx = 0.16 - abs(i - 3) * 0.006 - max(0, i - 6) * 0.012
        wy = 0.12 - max(0, i - 6) * 0.008
        reach = 9 if i < 6 else 7 - (i - 6)   # нижние рёбра «плавающие»
        for sx in (1, -1):
            pts = []
            for k in range(reach):
                a = math.radians(-85 + k * 21)
                drop = 0.008 * k + (0.003 * k * k if k > 4 else 0)
                pts.append(V((sx * math.cos(a) * wx * 0.97, -math.sin(a) * wy * 0.99 + 0.008, z0 - drop)))
            parts.append(tube('rib', pts, 0.012, 0.008))
    parts.append(tube('sternum', [J['chest'] + V((0, -0.118, 0.05)), J['chest'] + V((0, -0.128, -0.06)), J['chest'] + V((0, -0.118, -0.17))], 0.015, 0.008))
    for sx in (1, -1):
        s = 'L' if sx > 0 else 'R'
        parts.append(tube('clav', [J['chest'] + V((0.025 * sx, -0.1, 0.09)), V((0.14 * sx, -0.075, 1.94)), J['upperarm.' + s] + V((0, -0.02, 0.035))], 0.014, 0.018))
        parts.append(ellipsoid('scap', V((0.115 * sx, 0.115, 1.79)), (0.068, 0.024, 0.1), rot=(0.25, 0, -0.35 * sx), seg=20))
        parts.append(tube('neckt', [V((0.025 * sx, -0.055, 1.89)), V((0.032 * sx, -0.085, 2.0)), V((0.02 * sx, -0.105, 2.1))], 0.012, 0.009))
        parts.append(ellipsoid('knee', J['shin.' + s] + V((0, -0.022, 0.01)), (0.034, 0.026, 0.04), seg=16))
        parts.append(ellipsoid('elbow', J['forearm.' + s] + V((0, 0.014, 0.0)), (0.03, 0.03, 0.036), seg=16))
        # сухожилия предплечья
        fa, hd = J['forearm.' + s], J['hand.' + s]
        for off in (V((0.018 * sx, -0.02, 0)), V((-0.012 * sx, -0.024, 0))):
            parts.append(tube('tend', [lerp(fa, hd, 0.2) + off, lerp(fa, hd, 0.6) + off * 0.8, lerp(fa, hd, 0.95) + off * 0.5], 0.009, 0.006))
        # ахиллово сухожилие и икра
        sn, ft = J['shin.' + s], J['foot.' + s]
        parts.append(tube('achil', [lerp(sn, ft, 0.15) + V((0, 0.035, 0)), lerp(sn, ft, 0.6) + V((0, 0.03, 0)), ft + V((0, 0.02, 0.01))], 0.016, 0.01))
    # позвонки — гребень по спине
    spine_pts = [J['hips'], J['spine1'], J['spine2'], J['chest'], J['neck']]
    for i in range(24):
        t = i / 23 * (len(spine_pts) - 1)
        k = min(int(t), len(spine_pts) - 2)
        p = lerp(spine_pts[k], spine_pts[k + 1], t - k)
        back = 0.072 + 0.03 * math.sin(math.pi * i / 23) + (0.03 if 10 < i < 20 else 0)
        parts.append(ellipsoid('vert', p + V((0, back, 0)), (0.019, 0.028, 0.014), seg=12))
    parts.append(build_head())
    body = join(parts, 'EchoHigh')
    r = body.modifiers.new('remesh', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = VOXEL
    apply_mods(body)
    sm = body.modifiers.new('smooth', 'CORRECTIVE_SMOOTH')
    sm.factor = 0.5
    sm.iterations = 5
    sm.smooth_type = 'LENGTH_WEIGHTED'
    sm.use_only_smooth = True
    apply_mods(body)
    drop_islands(body, 2000)
    skin_detail(body)
    return body


def drop_islands(ob, min_faces):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    seen = set()
    kill = []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack = [f]
        isl = []
        seen.add(f.index)
        while stack:
            x = stack.pop()
            isl.append(x)
            for e in x.edges:
                for y in e.link_faces:
                    if y.index not in seen:
                        seen.add(y.index)
                        stack.append(y)
        if len(isl) < min_faces:
            kill += isl
    if kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def skin_detail(body):
    """Морщины, натянутая кожа, вздутые вены — смещение по шуму."""
    t1 = D.textures.new('wr', 'CLOUDS')
    t1.noise_scale = 0.014
    t1.noise_depth = 4
    t2 = D.textures.new('vein', 'VORONOI')
    t2.noise_scale = 0.045
    t2.distance_metric = 'DISTANCE'
    t2.color_mode = 'INTENSITY'
    t3 = D.textures.new('fold', 'MARBLE')
    t3.noise_scale = 0.06
    t3.marble_type = 'SHARPER'
    for nm, tex, st, mid in (('wr', t1, 0.0035, 0.5), ('vein', t2, -0.0018, 0.0), ('fold', t3, 0.0016, 0.5)):
        d = body.modifiers.new(nm, 'DISPLACE')
        d.texture = tex
        d.strength = st
        d.mid_level = mid
        d.texture_coords = 'GLOBAL'
    apply_mods(body)


# ---------------------------------------------------------------------------
# Зубы, когти, глаза
# ---------------------------------------------------------------------------
def needle(bm, base, direction, length, r, curl=0.25, seg=6):
    direction = direction.normalized()
    side = direction.cross(V((0, 0, 1)))
    if side.length < 0.1:
        side = direction.cross(V((1, 0, 0)))
    side.normalize()
    up = side.cross(direction).normalized()
    rings = []
    n = 6
    for i in range(n):
        t = i / (n - 1)
        rr = r * (1 - t) ** 1.1
        c = base + direction * length * t + up * (length * curl * t * t)
        if i == n - 1:
            rings.append([bm.verts.new(c)])
            break
        rings.append([bm.verts.new(c + (side * math.cos(2 * math.pi * k / seg) + up * math.sin(2 * math.pi * k / seg)) * rr) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        if len(b) == 1:
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[0]))
        else:
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bm.faces.new(rings[0][::-1])


def build_teeth(body):
    tree = bvh(body)
    me = D.meshes.new('teeth')
    bm = bmesh.new()
    for side in (1, -1):
        for row in range(2):
            z = MOUTH_Z[0] + 0.03
            while z < MOUTH_Z[1] - 0.008:
                w = mouth_halfwidth(z)
                # основание зуба — внутри губы, на стенке щели
                hit, _ = surface_y(tree, side * (w + 0.008), z)
                if hit:
                    base = V((side * (w + 0.002 + row * 0.004), hit.y + 0.008 + row * 0.014, z))
                    d = V((-side * random.uniform(0.25, 0.6), -1.0, random.uniform(-0.3, 0.3)))
                    L = random.uniform(0.02, 0.042) * (1.2 if row == 0 else 0.8)
                    if random.random() < 0.12:
                        L *= 0.45  # сломанный зуб
                    needle(bm, base, d, L * 1.15, random.uniform(0.0042, 0.0062), curl=random.uniform(0.0, 0.35))
                z += random.uniform(0.012, 0.019)
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new('EchoTeeth', me))


def build_claws():
    me = D.meshes.new('claws')
    bm = bmesh.new()
    for s in 'LR':
        for fn, (b0, k, tip, r) in finger_points(s).items():
            d = (tip - k).normalized()
            needle(bm, tip - d * 0.025, d + V((0, -0.15, -0.35)), 0.15 if fn != 'th' else 0.09, r * 0.62, curl=-0.45, seg=8)
        to = J['toe.' + s]
        for b0, mid, tip in toe_points(s):
            d = (tip - mid).normalized()
            needle(bm, tip - d * 0.012, d + V((0, 0, -0.45)), 0.075, 0.008, curl=-0.4, seg=8)
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new('EchoClaws', me))


def build_eyes():
    parts = [ellipsoid('eye', c, (r, r, r), seg=16) for c, r, n in EYE_POS]
    return join(parts, 'EchoEyes')


# ---------------------------------------------------------------------------
# Остатки костюма спасателя: рваный рукав (с полосой), лоскут на бедре — оболочка по коже
# ---------------------------------------------------------------------------
def shell_from_body(body, name, inside, offset=0.008, thick=0.004, tatter=0.6):
    """Копия кожи в заданной области, раздутая наружу, с рваным краем."""
    me = body.data.copy()
    ob = link(D.objects.new(name, me))
    bm = bmesh.new()
    bm.from_mesh(me)
    rnd = random.Random(hash(name) & 0xffff)
    kill = [f for f in bm.faces if not inside(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    # рваный край: удаляем грани у границы с шумом
    for _ in range(3):
        edge_faces = {f for e in bm.edges if e.is_boundary for f in e.link_faces}
        bmesh.ops.delete(bm, geom=[f for f in edge_faces if rnd.random() < tatter * 0.5], context='FACES')
    bm.to_mesh(me)
    bm.free()
    so = ob.modifiers.new('sol', 'SOLIDIFY')
    so.thickness = thick
    so.offset = 1.0
    disp = ob.modifiers.new('push', 'DISPLACE')
    disp.strength = offset
    disp.mid_level = 0.0
    activate(ob)
    bpy.ops.object.modifier_move_to_index(modifier='push', index=0)
    apply_mods(ob)
    return ob


def build_suit(body):
    ua, fa = J['upperarm.R'], J['forearm.R']
    axis = (fa - ua)
    L = axis.length
    axis.normalize()

    def on_arm(p, t0, t1, r=0.11):
        t = (p - ua).dot(axis) / L
        if t < t0 or t > t1:
            return False
        return ((p - ua) - axis * (t * L)).length < r

    sleeve = shell_from_body(body, 'EchoSuit', lambda p: on_arm(p, 0.02, 0.62) or (p - J['shoulder.R']).length < 0.1, offset=0.009, thick=0.005)
    refl = shell_from_body(body, 'EchoRefl', lambda p: on_arm(p, 0.2, 0.25) or on_arm(p, 0.45, 0.5), offset=0.015, thick=0.003, tatter=0.15)
    # лоскут на левом бедре и поясе
    th, sn = J['thigh.L'], J['shin.L']
    ax2 = (sn - th)
    l2 = ax2.length
    ax2.normalize()

    def on_thigh(p):
        t = (p - th).dot(ax2) / l2
        return -0.15 < t < 0.45 and ((p - th) - ax2 * (t * l2)).length < 0.13 and p.x > 0.02

    rag = shell_from_body(body, 'rag', on_thigh, offset=0.012, thick=0.004, tatter=0.9)
    sleeve = join([sleeve, rag], 'EchoSuit')
    return sleeve, refl


# ---------------------------------------------------------------------------
# Рендеры для проверки
# ---------------------------------------------------------------------------
def preview(prefix):
    sc = C.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'OBJECT'
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.show_shadows = True
    sh.show_specular_highlight = True
    cols = {'EchoHigh': (0.62, 0.6, 0.56, 1), 'EchoTeeth': (0.85, 0.8, 0.68, 1), 'EchoClaws': (0.08, 0.07, 0.06, 1), 'EchoEyes': (0.02, 0.02, 0.02, 1),
            'EchoSuit': (0.75, 0.3, 0.08, 1), 'EchoRefl': (0.9, 0.92, 0.85, 1)}
    for o in D.objects:
        if o.name in cols:
            o.color = cols[o.name]
    sc.render.resolution_x = 900
    sc.render.resolution_y = 1200
    sc.render.film_transparent = False
    cam = D.objects.get('pcam') or link(D.objects.new('pcam', D.cameras.new('pcam')))
    sc.camera = cam
    shots = {'front': (0, -6.5, 1.35, 55), 'side': (6.5, 0, 1.35, 55), 'q34': (4.0, -5.0, 1.9, 55), 'head': (0.6, -1.5, 2.32, 85), 'back': (-2.5, 6, 1.6, 55), 'hand': (2.2, -1.6, 0.7, 85)}
    for nm, (x, y, z, lens) in shots.items():
        cam.location = (x, y, z)
        tgt = V((0, -0.08, 2.27)) if nm == 'head' else V((0.9, -0.05, 0.45)) if nm == 'hand' else V((0, 0, 1.25))
        cam.rotation_euler = (tgt - V((x, y, z))).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.render.filepath = os.path.join(OUT, f'{prefix}_{nm}.png')
        bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------
# Риг
# ---------------------------------------------------------------------------
BONES = []  # (имя, голова, хвост, родитель, вектор для крена)


def define_bones():
    fwd = V((0, -1, 0))
    up = V((0, 0, 1))
    B = BONES
    B.clear()
    B.append(('hips', J['hips'], J['spine1'], None, fwd))
    B.append(('spine1', J['spine1'], J['spine2'], 'hips', fwd))
    B.append(('spine2', J['spine2'], J['chest'], 'spine1', fwd))
    B.append(('chest', J['chest'], J['neck'], 'spine2', fwd))
    B.append(('neck', J['neck'], J['head'], 'chest', fwd))
    B.append(('head', J['head'], J['head_end'], 'neck', fwd))
    for s in 'LR':
        sx = 1 if s == 'L' else -1
        B.append(('jaw.' + s, J['head'] + V((0.012 * sx, -0.02, 0.07)), J['head'] + V((0.03 * sx, -0.17, 0.07)), 'head', up))
        B.append(('shoulder.' + s, J['shoulder.' + s], J['upperarm.' + s], 'chest', fwd))
        B.append(('upperarm.' + s, J['upperarm.' + s], J['forearm.' + s], 'shoulder.' + s, fwd))
        B.append(('forearm.' + s, J['forearm.' + s], J['hand.' + s], 'upperarm.' + s, fwd))
        B.append(('hand.' + s, J['hand.' + s], J['hand_end.' + s], 'forearm.' + s, fwd))
        for fn, (b0, k, tip, r) in finger_points(s).items():
            B.append((fn + '_1.' + s, b0, k, 'hand.' + s, fwd))
            B.append((fn + '_2.' + s, k, tip, fn + '_1.' + s, fwd))
        B.append(('thigh.' + s, J['thigh.' + s], J['shin.' + s], 'hips', fwd))
        B.append(('shin.' + s, J['shin.' + s], J['foot.' + s], 'thigh.' + s, fwd))
        B.append(('foot.' + s, J['foot.' + s], J['toe.' + s], 'shin.' + s, fwd))
        B.append(('toe.' + s, J['toe.' + s], J['toe_end.' + s], 'foot.' + s, up))


def build_rig():
    define_bones()
    ad = D.armatures.new('EchoRig')
    arm = link(D.objects.new('EchoRig', ad))
    activate(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, h, t, par, rollv in BONES:
        b = ad.edit_bones.new(name)
        b.head = h
        b.tail = t
        b.align_roll(rollv)
        if par:
            b.parent = eb[par]
        eb[name] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-9, ab.length_squared)))
    return (p - (a + ab * t)).length


def skin_weights(ob, arm):
    """Автоматические веса (heat); при неудаче — по расстоянию до костей."""
    activate(arm, [ob])
    ok = True
    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    except Exception as e:
        print('AUTO WEIGHTS FAILED', e)
        ok = False
    empty = sum(1 for v in ob.data.vertices if not v.groups or max(g.weight for g in v.groups) < 0.01)
    print('weights: empty verts', empty, 'of', len(ob.data.vertices))
    if ok and empty < len(ob.data.vertices) * 0.01:
        return
    # запасной вариант
    for vg in list(ob.vertex_groups):
        ob.vertex_groups.remove(vg)
    groups = {n: ob.vertex_groups.new(name=n) for n, *_ in BONES}
    for v in ob.data.vertices:
        ds = sorted(((seg_dist(v.co, h, t), n) for n, h, t, *_ in BONES))[:3]
        w = [1 / max(1e-4, d) ** 4 for d, _ in ds]
        tot = sum(w)
        for (d, n), ww in zip(ds, w):
            groups[n].add([v.index], ww / tot, 'REPLACE')
    if not ob.parent:
        ob.parent = arm
        m = ob.modifiers.new('Armature', 'ARMATURE')
        m.object = arm


def jaw_weights(ob):
    """Две половины морды раздвигаются в стороны (пасть открывается вертикальной щелью)."""
    vg = {n: ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n) for n in ('head', 'jaw.L', 'jaw.R')}
    others = [g for g in ob.vertex_groups if g.name not in vg]
    for v in ob.data.vertices:
        p = v.co
        if not (MOUTH_Z[0] - 0.05 < p.z < MOUTH_Z[1] + 0.03) or p.y > -0.02:
            continue
        # сила: спереди больше, к затылку меньше; сверху (переносица) меньше
        fy = min(1.0, max(0.0, (-p.y - 0.03) / 0.11))
        fz = 1.0 - max(0.0, (p.z - (MOUTH_Z[1] - 0.06)) / 0.09)
        fz *= min(1.0, max(0.0, (p.z - (MOUTH_Z[0] - 0.05)) / 0.04))
        w = max(0.0, min(1.0, fy * fz))
        if w <= 0.01:
            continue
        side = 'jaw.L' if p.x >= 0 else 'jaw.R'
        vg[side].add([v.index], w, 'REPLACE')
        vg['head'].add([v.index], 1 - w, 'REPLACE')
        for g in others:
            try:
                if g.weight(v.index) > 0:
                    g.remove([v.index])
            except RuntimeError:
                pass


def transfer_weights(src, dst, arm):
    for vg in src.vertex_groups:
        dst.vertex_groups.new(name=vg.name)
    m = dst.modifiers.new('dt', 'DATA_TRANSFER')
    m.object = src
    m.use_vert_data = True
    m.data_types_verts = {'VGROUP_WEIGHTS'}
    m.vert_mapping = 'POLYINTERP_NEAREST'
    m.layers_vgroup_select_src = 'ALL'
    m.layers_vgroup_select_dst = 'NAME'
    apply_mods(dst)
    dst.parent = arm
    am = dst.modifiers.new('Armature', 'ARMATURE')
    am.object = arm


def rigid_weights(ob, arm, fn):
    """fn(co) -> имя кости (вес 1)."""
    groups = {}
    for v in ob.data.vertices:
        n = fn(v.co)
        if n not in groups:
            groups[n] = ob.vertex_groups.new(name=n)
        groups[n].add([v.index], 1.0, 'REPLACE')
    ob.parent = arm
    am = ob.modifiers.new('Armature', 'ARMATURE')
    am.object = arm


def nearest_bone(co, names):
    best, bd = None, 1e9
    for n, h, t, *_ in BONES:
        if n not in names:
            continue
        d = seg_dist(co, h, t)
        if d < bd:
            bd, best = d, n
    return best


# ---------------------------------------------------------------------------
# Материалы: процедурная кожа (для запекания с высокополигональной модели)
# ---------------------------------------------------------------------------
def node(nt, kind, loc, **kw):
    n = nt.nodes.new(kind)
    n.location = loc
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def skin_material():
    m = D.materials.new('EchoSkinProc')
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    L = nt.links.new
    out = node(nt, 'ShaderNodeOutputMaterial', (1400, 0))
    bsdf = node(nt, 'ShaderNodeBsdfPrincipled', (1100, 0))
    L(bsdf.outputs[0], out.inputs[0])
    geo = node(nt, 'ShaderNodeNewGeometry', (-1200, 0))
    tc = node(nt, 'ShaderNodeTexCoord', (-1200, -300))
    # пятнистость: бледно-серая утопленническая кожа + синюшные трупные пятна
    n1 = node(nt, 'ShaderNodeTexNoise', (-900, 300))
    n1.inputs['Scale'].default_value = 9.0
    n1.inputs['Detail'].default_value = 8.0
    n1.inputs['Roughness'].default_value = 0.62
    L(tc.outputs['Object'], n1.inputs['Vector'])
    ramp1 = node(nt, 'ShaderNodeValToRGB', (-650, 300))
    cr = ramp1.color_ramp
    cr.elements[0].position = 0.35
    cr.elements[0].color = (0.2, 0.2, 0.21, 1)
    cr.elements[1].position = 0.7
    cr.elements[1].color = (0.46, 0.46, 0.42, 1)
    e = cr.elements.new(0.47)
    e.color = (0.24, 0.2, 0.24, 1)
    e = cr.elements.new(0.58)
    e.color = (0.36, 0.37, 0.35, 1)
    L(n1.outputs['Fac'], ramp1.inputs['Fac'])
    # вены: тонкие тёмные прожилки
    vein = node(nt, 'ShaderNodeTexVoronoi', (-900, 0))
    vein.feature = 'DISTANCE_TO_EDGE'
    vein.inputs['Scale'].default_value = 22.0
    L(tc.outputs['Object'], vein.inputs['Vector'])
    warp = node(nt, 'ShaderNodeTexNoise', (-1100, 100))
    warp.inputs['Scale'].default_value = 30.0
    vr = node(nt, 'ShaderNodeValToRGB', (-650, 0))
    vr.color_ramp.elements[0].position = 0.0
    vr.color_ramp.elements[0].color = (0, 0, 0, 1)
    vr.color_ramp.elements[1].position = 0.045
    vr.color_ramp.elements[1].color = (1, 1, 1, 1)
    L(vein.outputs['Distance'], vr.inputs['Fac'])
    veinmask = node(nt, 'ShaderNodeTexNoise', (-900, -150))
    veinmask.inputs['Scale'].default_value = 3.0
    vm = node(nt, 'ShaderNodeMath', (-650, -150), operation='GREATER_THAN')
    vm.inputs[1].default_value = 0.52
    L(veinmask.outputs['Fac'], vm.inputs[0])
    inv = node(nt, 'ShaderNodeInvert', (-450, 0))
    L(vr.outputs['Color'], inv.inputs['Color'])
    vmul = node(nt, 'ShaderNodeMath', (-300, -50), operation='MULTIPLY')
    L(inv.outputs['Color'], vmul.inputs[0])
    L(vm.outputs[0], vmul.inputs[1])
    mixv = node(nt, 'ShaderNodeMix', (-100, 250), data_type='RGBA')
    L(vmul.outputs[0], mixv.inputs['Factor'])
    L(ramp1.outputs['Color'], mixv.inputs['A'])
    mixv.inputs['B'].default_value = (0.13, 0.14, 0.2, 1)
    # складки и впадины темнее (pointiness)
    pr = node(nt, 'ShaderNodeValToRGB', (-650, -400))
    pr.color_ramp.elements[0].position = 0.42
    pr.color_ramp.elements[0].color = (0.25, 0.22, 0.22, 1)
    pr.color_ramp.elements[1].position = 0.56
    pr.color_ramp.elements[1].color = (1, 1, 1, 1)
    L(geo.outputs['Pointiness'], pr.inputs['Fac'])
    mulc = node(nt, 'ShaderNodeMix', (150, 150), data_type='RGBA', blend_type='MULTIPLY')
    mulc.inputs['Factor'].default_value = 1.0
    L(mixv.outputs['Result'], mulc.inputs['A'])
    L(pr.outputs['Color'], mulc.inputs['B'])
    # кисти, стопы, пасть: тёмные, «гнилые» оконечности и кровавые дёсны
    sep = node(nt, 'ShaderNodeSeparateXYZ', (-900, -650))
    L(geo.outputs['Position'], sep.inputs[0])
    low = node(nt, 'ShaderNodeMapRange', (-650, -650))
    low.inputs['From Min'].default_value = 0.75
    low.inputs['From Max'].default_value = 0.3
    L(sep.outputs['Z'], low.inputs['Value'])
    mixe = node(nt, 'ShaderNodeMix', (350, 150), data_type='RGBA')
    L(low.outputs[0], mixe.inputs['Factor'])
    L(mulc.outputs['Result'], mixe.inputs['A'])
    mixe.inputs['B'].default_value = (0.09, 0.075, 0.07, 1)
    # область пасти: |x| < 0.045, высота пасти, спереди
    ax = node(nt, 'ShaderNodeMath', (-650, -850), operation='ABSOLUTE')
    L(sep.outputs['X'], ax.inputs[0])
    mx = node(nt, 'ShaderNodeMapRange', (-450, -850))
    mx.inputs['From Min'].default_value = 0.034
    mx.inputs['From Max'].default_value = 0.018
    L(ax.outputs[0], mx.inputs['Value'])
    mz1 = node(nt, 'ShaderNodeMapRange', (-450, -1000))
    mz1.inputs['From Min'].default_value = MOUTH_Z[0] - 0.03
    mz1.inputs['From Max'].default_value = MOUTH_Z[0]
    L(sep.outputs['Z'], mz1.inputs['Value'])
    mz2 = node(nt, 'ShaderNodeMapRange', (-450, -1150))
    mz2.inputs['From Min'].default_value = MOUTH_Z[1] + 0.03
    mz2.inputs['From Max'].default_value = MOUTH_Z[1]
    L(sep.outputs['Z'], mz2.inputs['Value'])
    my = node(nt, 'ShaderNodeMapRange', (-450, -1300))
    my.inputs['From Min'].default_value = -0.06
    my.inputs['From Max'].default_value = -0.12
    L(sep.outputs['Y'], my.inputs['Value'])
    m1 = node(nt, 'ShaderNodeMath', (-250, -900), operation='MULTIPLY')
    L(mx.outputs[0], m1.inputs[0])
    L(mz1.outputs[0], m1.inputs[1])
    m2 = node(nt, 'ShaderNodeMath', (-100, -950), operation='MULTIPLY')
    L(m1.outputs[0], m2.inputs[0])
    L(mz2.outputs[0], m2.inputs[1])
    m3 = node(nt, 'ShaderNodeMath', (50, -1000), operation='MULTIPLY')
    L(m2.outputs[0], m3.inputs[0])
    L(my.outputs[0], m3.inputs[1])
    mixm = node(nt, 'ShaderNodeMix', (550, 150), data_type='RGBA')
    L(m3.outputs[0], mixm.inputs['Factor'])
    L(mixe.outputs['Result'], mixm.inputs['A'])
    mixm.inputs['B'].default_value = (0.16, 0.025, 0.03, 1)
    # рваные раны / ссадины с мясом — редкие пятна
    nraw = node(nt, 'ShaderNodeTexNoise', (300, -500))
    nraw.inputs['Scale'].default_value = 6.0
    nraw.inputs['Detail'].default_value = 10.0
    nraw.inputs['Roughness'].default_value = 0.7
    L(tc.outputs['Object'], nraw.inputs['Vector'])
    rawr = node(nt, 'ShaderNodeMapRange', (500, -500))
    rawr.inputs['From Min'].default_value = 0.66
    rawr.inputs['From Max'].default_value = 0.7
    L(nraw.outputs['Fac'], rawr.inputs['Value'])
    mixr = node(nt, 'ShaderNodeMix', (750, 150), data_type='RGBA')
    L(rawr.outputs[0], mixr.inputs['Factor'])
    L(mixm.outputs['Result'], mixr.inputs['A'])
    mixr.inputs['B'].default_value = (0.2, 0.035, 0.03, 1)
    # засохшая кровь: подтёки вниз от пасти и на кистях (по маске низа и шуму)
    nbl = node(nt, 'ShaderNodeTexNoise', (300, -750))
    nbl.inputs['Scale'].default_value = 4.0
    nbl.inputs['Detail'].default_value = 6.0
    mapb = node(nt, 'ShaderNodeMapping', (100, -750))
    mapb.inputs['Scale'].default_value = (6.0, 6.0, 0.6)  # вытянуто вертикально — подтёки
    L(tc.outputs['Object'], mapb.inputs['Vector'])
    L(mapb.outputs[0], nbl.inputs['Vector'])
    blr = node(nt, 'ShaderNodeMapRange', (500, -750))
    blr.inputs['From Min'].default_value = 0.56
    blr.inputs['From Max'].default_value = 0.66
    L(nbl.outputs['Fac'], blr.inputs['Value'])
    mixb = node(nt, 'ShaderNodeMix', (900, 150), data_type='RGBA')
    L(blr.outputs[0], mixb.inputs['Factor'])
    L(mixr.outputs['Result'], mixb.inputs['A'])
    mixb.inputs['B'].default_value = (0.07, 0.015, 0.012, 1)
    L(mixb.outputs['Result'], bsdf.inputs['Base Color'])
    # шероховатость: мокрая кожа, сухие участки
    n3 = node(nt, 'ShaderNodeTexNoise', (500, -300))
    n3.inputs['Scale'].default_value = 14.0
    rr = node(nt, 'ShaderNodeMapRange', (750, -300))
    rr.inputs['To Min'].default_value = 0.22
    rr.inputs['To Max'].default_value = 0.62
    L(n3.outputs['Fac'], rr.inputs['Value'])
    L(rr.outputs[0], bsdf.inputs['Roughness'])
    bsdf.inputs['Subsurface Weight'].default_value = 0.0
    return m


def plain_material(name, color, rough, metal=0.0, emission=None):
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = color
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def suit_material():
    m = D.materials.new('EchoSuit')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    n = node(nt, 'ShaderNodeTexNoise', (-600, 200))
    n.inputs['Scale'].default_value = 7.0
    n.inputs['Detail'].default_value = 4
    r = node(nt, 'ShaderNodeValToRGB', (-350, 200))
    r.color_ramp.elements[0].color = (0.16, 0.07, 0.03, 1)   # грязь и кровь
    r.color_ramp.elements[0].position = 0.2
    r.color_ramp.elements[1].color = (0.42, 0.15, 0.04, 1)   # выцветший оранжевый
    r.color_ramp.elements[1].position = 0.75
    nt.links.new(n.outputs['Fac'], r.inputs['Fac'])
    nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.85
    return m


# ---------------------------------------------------------------------------
# Низкополигональная модель, развёртка, запекание
# ---------------------------------------------------------------------------
def make_low(high, ratio):
    me = high.data.copy()
    low = link(D.objects.new('EchoBody', me))
    d = low.modifiers.new('dec', 'DECIMATE')
    d.ratio = ratio
    d.use_collapse_triangulate = True
    apply_mods(low)
    return low


def uv_unwrap(ob, margin=0.004):
    activate(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.6)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake(high, low, size=2048):
    sc = C.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 16
    imgs = {}
    for kind in ('color', 'normal', 'rough', 'ao'):
        img = D.images.new('echo_' + kind, size, size, alpha=False, float_buffer=False)
        if kind == 'normal':
            img.colorspace_settings.name = 'Non-Color'
        imgs[kind] = img
    mat = D.materials.new('EchoSkin')
    mat.use_nodes = True
    low.data.materials.clear()
    low.data.materials.append(mat)
    nt = mat.node_tree
    tnode = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = tnode
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.cage_extrusion = 0.012
    bk.max_ray_distance = 0.03
    bk.margin = 8
    for kind, typ in (('normal', 'NORMAL'), ('color', 'DIFFUSE'), ('rough', 'ROUGHNESS'), ('ao', 'AO')):
        tnode.image = imgs[kind]
        activate(low, [high])
        kw = {}
        if typ == 'DIFFUSE':
            bk.use_pass_direct = False
            bk.use_pass_indirect = False
            bk.use_pass_color = True
        sc.cycles.samples = 64 if typ == 'AO' else 4
        print('BAKE', kind)
        bpy.ops.object.bake(type=typ)
        imgs[kind].filepath_raw = os.path.join(OUT, f'echo_{kind}.png')
        imgs[kind].file_format = 'PNG'
        imgs[kind].save()
    # итоговый цвет = цвет × AO (впадины темнее и в игре)
    import numpy as np
    col = np.array(imgs['color'].pixels[:]).reshape(-1, 4)
    ao = np.array(imgs['ao'].pixels[:]).reshape(-1, 4)
    col[:, :3] *= (0.35 + 0.65 * ao[:, :3])
    imgs['color'].pixels[:] = col.ravel()
    imgs['color'].save()
    # игровой материал
    for n in list(nt.nodes):
        if n != nt.nodes.get('Material Output'):
            nt.nodes.remove(n)
    outn = nt.nodes.get('Material Output')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs[0], outn.inputs[0])
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = imgs['color']
    nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
    tr = nt.nodes.new('ShaderNodeTexImage')
    tr.image = imgs['rough']
    tr.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(tr.outputs['Color'], b.inputs['Roughness'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = imgs['normal']
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return imgs


def beauty_render(prefix, objs_visible):
    """Реалистичный рендер: тёмный коридор, луч фонаря, туман."""
    sc = C.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 96
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 900
    sc.render.resolution_y = 1200
    sc.view_settings.view_transform = 'AgX'
    sc.world = D.worlds.new('w')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
    # пол и стены
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    floor = C.active_object
    fm = plain_material('floor', (0.05, 0.05, 0.05, 1), 0.35)
    floor.data.materials.append(fm)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 1.2, 3), rotation=(math.pi / 2, 0, 0))
    wall = C.active_object
    wall.data.materials.append(plain_material('wall', (0.08, 0.08, 0.075, 1), 0.8))
    cam = D.objects.get('pcam') or link(D.objects.new('pcam', D.cameras.new('pcam')))
    sc.camera = cam
    # фонарь у камеры
    ld = D.lights.new('flash', 'SPOT')
    ld.energy = 260
    ld.spot_size = math.radians(40)
    ld.spot_blend = 0.6
    ld.color = (1.0, 0.94, 0.85)
    flash = link(D.objects.new('flash', ld))
    rim = link(D.objects.new('rim', D.lights.new('rim', 'AREA')))
    rim.data.energy = 60
    rim.data.color = (0.5, 0.7, 0.8)
    rim.location = (-1.5, 2.0, 3.0)
    rim.rotation_euler = (V((0, 0, 1.4)) - rim.location).to_track_quat('-Z', 'Y').to_euler()
    for nm, (x, y, z, lens, tgt) in {'beauty_q34': (2.2, -3.6, 1.6, 50, (0, 0, 1.35)), 'beauty_head': (0.35, -1.0, 2.2, 70, (0, -0.1, 2.25)),
                                     'beauty_low': (1.0, -2.2, 0.5, 35, (0, 0, 1.4))}.items():
        cam.location = (x, y, z)
        cam.rotation_euler = (V(tgt) - V((x, y, z))).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        flash.location = V((x, y, z)) + V((0.15, 0, -0.1))
        flash.rotation_euler = cam.rotation_euler
        sc.render.filepath = os.path.join(OUT, f'{prefix}_{nm}.png')
        bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body = build_body()
    teeth = build_teeth(body)
    claws = build_claws()
    eyes = build_eyes()
    suit, refl = build_suit(body)
    print('POLYS high', len(body.data.polygons))
    if STAGE == 'shape':
        preview('shape')
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'echo_shape.blend'))
        return
    # материалы
    body.data.materials.append(skin_material())
    teeth.data.materials.append(plain_material('EchoTeeth', (0.42, 0.34, 0.2, 1), 0.32))
    claws.data.materials.append(plain_material('EchoClaws', (0.035, 0.03, 0.028, 1), 0.22))
    eyes.data.materials.append(plain_material('EchoEyes', (0.01, 0.01, 0.01, 1), 0.05))
    suit.data.materials.append(suit_material())
    refl.data.materials.append(plain_material('EchoRefl', (0.75, 0.76, 0.7, 1), 0.3, 0.6))
    for o in (suit, refl):
        d = o.modifiers.new('dec', 'DECIMATE')
        d.ratio = 0.12
        apply_mods(o)
    low = make_low(body, float(os.environ.get('ECHO_RATIO', '0.085')))
    for o in (low, teeth, claws, eyes, suit, refl):
        activate(o)
        bpy.ops.object.shade_smooth()
    print('POLYS low', len(low.data.polygons))
    uv_unwrap(low)
    imgs = bake(body, low, int(os.environ.get('ECHO_TEX', '2048')))
    arm = build_rig()
    skin_weights(low, arm)
    jaw_weights(low)
    for o in (suit, refl):
        transfer_weights(low, o, arm)
    rigid_weights(eyes, arm, lambda co: 'head')
    rigid_weights(teeth, arm, lambda co: 'jaw.L' if co.x >= 0 else 'jaw.R')
    fingerbones = [n for n, *_ in BONES if n[:2] in ('f1', 'f2', 'f3', 'th') and n[3] == '2'] + [n for n, *_ in BONES if n.startswith('toe.')]
    rigid_weights(claws, arm, lambda co: nearest_bone(co, fingerbones))
    # рендер для проверки
    body.hide_render = True
    beauty_render('final', None)
    body.hide_render = False
    # экспорт
    keep = {arm.name, low.name, teeth.name, claws.name, eyes.name, suit.name, refl.name}
    for o in list(D.objects):
        if o.name not in keep:
            D.objects.remove(o)
    C.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for n in keep:
        D.objects[n].select_set(True)
    C.view_layer.objects.active = D.objects[arm.name]
    path = os.environ.get('ECHO_GLB', os.path.join(OUT, 'echo.glb'))
    # описание скелета для игры (координаты three.js: x, z, -y)
    import json
    cv = lambda p: [round(p.x, 5), round(p.z, 5), round(-p.y, 5)]
    rig = {n: {'head': cv(h), 'tail': cv(t), 'parent': par} for n, h, t, par, _ in BONES}
    with open(os.path.splitext(path)[0] + '_rig.json', 'w') as f:
        json.dump(rig, f)
    with open(os.path.join(ROOT, 'src', 'data', 'echo_rig.json'), 'w') as f:
        json.dump(rig, f)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                              export_image_format='JPEG', export_jpeg_quality=88, export_yup=True, export_apply=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'echo_full.blend'))
    print('EXPORTED', path, os.path.getsize(path))


main()
