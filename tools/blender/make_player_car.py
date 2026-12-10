"""Neon Courier player car, built entirely by script in Blender (5.x).

Run from the repository root, either with Blender installed:
    blender --background --python tools/blender/make_player_car.py -- --fbx Assets/Models/PlayerCar.fbx
or with Blender's Python module (pip install bpy):
    python tools/blender/make_player_car.py --fbx Assets/Models/PlayerCar.fbx
Add --preview SOME_FOLDER to also render three preview images (slow: about 2 minutes on a CPU).
Then in Unity: Neon Courier > Build Neon City (Full Game) picks the model up automatically.

Builds a smooth sports-car body from lofted cross-sections, cuts wheel arches, paints glass/trim by face position,
adds neon light strips that follow the body surface, a spoiler and four wheels, then exports a Unity-ready FBX
(1 unit = 1 m, car faces Unity +Z, Y up, wheels as separate child objects) and renders preview images.
"""
import argparse
import math
import os
import sys

import bpy  # must come first when Blender runs as a Python module
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

# Design space while building: X = right, Y = forward (front of car is +Y), Z = up, origin on the ground at the car's
# centre. At the end everything is turned 180 degrees so the front faces Blender -Y, which the FBX settings below map
# to Unity +Z (forward).

WHEEL_RADIUS = 0.37
WHEEL_WIDTH = 0.28
WHEEL_X = 0.86
WHEEL_Y = 1.38
WHEEL_Z = WHEEL_RADIUS

# Cross-sections from nose to tail: forward position, half width, underside height, shoulder height, top height,
# half width at the top (narrower over the cabin = the glasshouse tapers in).
STATIONS = [
    (2.18, 0.70, 0.26, 0.50, 0.52, 0.55),
    (1.95, 0.93, 0.20, 0.68, 0.64, 0.78),
    (1.40, 0.99, 0.18, 0.88, 0.76, 0.80),
    (0.80, 1.00, 0.18, 0.84, 0.82, 0.84),
    (0.15, 1.00, 0.18, 0.78, 1.15, 0.64),
    (-0.55, 1.00, 0.18, 0.80, 1.14, 0.64),
    (-1.25, 1.00, 0.19, 0.90, 0.93, 0.84),
    (-1.90, 0.98, 0.22, 0.88, 0.88, 0.86),
    (-2.18, 0.90, 0.30, 0.78, 0.83, 0.80),
]

PAINT, GLASS, TRIM, NEON_CYAN, NEON_PINK, HEADLIGHT, TAILLIGHT = range(7)
RUBBER, RIM, RIM_NEON = range(3)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser()
    parser.add_argument("--fbx", required=True)
    parser.add_argument("--preview", default="")
    parser.add_argument("--samples", type=int, default=96)
    return parser.parse_args(argv)


# ---------------------------------------------------------------- materials

def principled(name, color, metallic=0.0, roughness=0.5, emission=None, strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.04
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    mat.diffuse_color = (*(emission if emission is not None else color), 1.0)
    return mat


def car_materials():
    body = [
        principled("CarPaint", (0.11, 0.025, 0.30), metallic=0.65, roughness=0.28, coat=1.0),
        principled("CarGlass", (0.01, 0.014, 0.03), roughness=0.04, coat=1.0),
        principled("CarTrim", (0.012, 0.012, 0.016), roughness=0.55),
        principled("NeonCyan", (0.02, 0.02, 0.02), emission=(0.1, 0.9, 1.0), strength=18.0),
        principled("NeonPink", (0.02, 0.02, 0.02), emission=(1.0, 0.12, 0.6), strength=18.0),
        principled("Headlight", (0.9, 0.9, 0.9), emission=(1.0, 0.97, 0.92), strength=30.0),
        principled("TailLight", (0.3, 0.0, 0.0), emission=(1.0, 0.04, 0.06), strength=20.0),
    ]
    wheel = [
        principled("Rubber", (0.018, 0.018, 0.02), roughness=0.85),
        principled("Rim", (0.35, 0.36, 0.4), metallic=1.0, roughness=0.22),
        body[NEON_CYAN],
    ]
    return body, wheel


# ---------------------------------------------------------------- helpers

def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_object(name, bm, materials):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)
    return link(bpy.data.objects.new(name, mesh))


def add_box(bm, center, size, mat, rotation=None):
    """Axis-aligned (optionally rotated) box; returns its faces."""
    m = Matrix.Translation(Vector(center))
    if rotation is not None:
        m = m @ rotation.to_4x4()
    m = m @ Matrix.Diagonal((*size, 1.0))
    verts = bmesh.ops.create_cube(bm, size=1.0, matrix=m)["verts"]
    faces = {f for v in verts for f in v.link_faces}
    for f in faces:
        f.material_index = mat
    return faces


def quad(bm, a, b, c, d, normal, mat):
    """Quad whose visible side faces 'normal'."""
    vs = [bm.verts.new(p) for p in (a, b, c, d)]
    if (b - a).cross(c - a).dot(normal) < 0.0:
        vs.reverse()
    f = bm.faces.new(vs)
    f.material_index = mat
    return f


# ---------------------------------------------------------------- body

def section(station):
    """One closed ring of points around the body at a forward position."""
    y, w, b, s, r, rw = station
    right = [
        (w * 0.85, b),
        (w, b + 0.12),
        (w, s - 0.12),
        (w * 0.97, s),
        (rw, s + (r - s) * 0.55),
        (rw * 0.8, r),
    ]
    ring = [(0.0, b)] + right + [(0.0, r)] + [(-x, z) for (x, z) in reversed(right)]
    return [Vector((x, y, z)) for (x, z) in ring]


# Which bands of the cage are glass, per segment between stations. A band k joins ring points k and k+1
# (0 = underside, 4/9 = shoulder to mid-window, 5/8 = upper side, 6/7 = top on either side of the centre line).
GLASS_BANDS = {
    3: {5, 6, 7, 8},        # windshield
    4: {4, 5, 8, 9},        # side windows (roof bands 6/7 stay paint)
    5: {5, 6, 7, 8},        # rear window and rear quarter glass
}
TRIM_BANDS = {0, 1, 12, 13}  # underside and lower sill


def build_body_cage():
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in section(st)] for st in STATIONS]
    n = len(rings[0])
    for seg, (a, b) in enumerate(zip(rings, rings[1:])):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            if i in TRIM_BANDS:
                f.material_index = TRIM
            elif i in GLASS_BANDS.get(seg, ()):
                f.material_index = GLASS
            else:
                f.material_index = PAINT
    bm.faces.new(list(rings[0]))
    bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_arch_cutter():
    bm = bmesh.new()
    rot = Matrix.Rotation(math.radians(90), 4, "Y")
    for y in (WHEEL_Y, -WHEEL_Y):
        for side in (1, -1):
            m = Matrix.Translation((side * 0.95, y, WHEEL_Z)) @ rot
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=48, radius1=0.45, radius2=0.45, depth=0.8, matrix=m)
    return bm


def classify_body(bm):
    """Wheel-well liners (the faces the arch cut made) are black; everything else keeps its cage material.
    A liner face lies on the cut cylinder and faces its axle; the well's inner wall faces straight out sideways."""
    for f in bm.faces:
        c = f.calc_center_median()
        n = f.normal
        if not 0.5 < abs(c.x) < 1.0:
            continue
        for wy in (WHEEL_Y, -WHEEL_Y):
            radial = Vector((0.0, c.y - wy, c.z - WHEEL_Z))
            if radial.length > 0.47:
                continue
            liner = radial.length > 0.43 and n.dot(radial.normalized()) < -0.3
            inner_wall = abs(n.x) > 0.9 and abs(c.x) < 0.6
            if liner or inner_wall:
                f.material_index = TRIM


def ribbon(bm, bvh, samples, height, up_hint, mat, offset=0.012):
    """A glowing strip that follows the body surface: cast rays at the body, join the hits into a thin band."""
    step_guess = None
    segment = []
    segments = [segment]
    for origin, direction in samples:
        hit = bvh.ray_cast(Vector(origin), Vector(direction))
        if hit[0] is None:
            segment = []
            segments.append(segment)
            continue
        loc, normal = hit[0], hit[1]
        if segment:
            gap = (loc - segment[-1][0]).length
            step_guess = step_guess or gap
            if gap > step_guess * 3.0:
                segment = []
                segments.append(segment)
        segment.append((loc, normal))
    up_hint = Vector(up_hint)
    for seg in segments:
        if len(seg) < 2:
            continue
        rows = []
        for i, (p, nrm) in enumerate(seg):
            t = seg[min(i + 1, len(seg) - 1)][0] - seg[max(i - 1, 0)][0]
            side = nrm.cross(t).normalized()
            if side.dot(up_hint) < 0.0:
                side = -side
            base = p + nrm * offset
            rows.append((base - side * height * 0.5, base + side * height * 0.5, nrm))
        for (b0, t0, n0), (b1, t1, n1) in zip(rows, rows[1:]):
            quad(bm, b0, b1, t1, t0, (n0 + n1).normalized(), mat)


def linspace(a, b, count):
    return [a + (b - a) * i / (count - 1) for i in range(count)]


def build_body(materials):
    cage = mesh_object("BodyCage", build_body_cage(), materials)
    sub = cage.modifiers.new("Smooth", "SUBSURF")
    sub.levels = 3
    sub.render_levels = 3
    cutter = mesh_object("ArchCutter", build_arch_cutter(), [])
    cutter.hide_render = True
    boolean = cage.modifiers.new("Arches", "BOOLEAN")
    boolean.operation = "DIFFERENCE"
    boolean.solver = "EXACT"
    boolean.object = cutter

    depsgraph = bpy.context.evaluated_depsgraph_get()
    depsgraph.update()
    evaluated = bpy.data.meshes.new_from_object(cage.evaluated_get(depsgraph))
    bpy.data.objects.remove(cutter)

    bm = bmesh.new()
    bm.from_mesh(evaluated)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    classify_body(bm)
    bvh = BVHTree.FromBMesh(bm)

    # Light strips that hug the bodywork.
    for sign in (1, -1):
        ribbon(bm, bvh, [((sign * x, 4.0, 0.555), (0, -1, 0)) for x in linspace(0.2, 0.74, 24)], 0.05, (0, 0, 1), HEADLIGHT)
        ribbon(bm, bvh, [((sign * x, 4.0, 0.47), (0, -1, 0)) for x in linspace(0.3, 0.7, 18)], 0.014, (0, 0, 1), NEON_CYAN)
        ribbon(bm, bvh, [((sign * 4.0, y, 0.36), (-sign, 0, 0)) for y in linspace(-2.0, 1.95, 90)], 0.035, (0, 0, 1), NEON_CYAN)
        ribbon(bm, bvh, [((sign * 4.0, y, 0.74), (-sign, 0, 0)) for y in linspace(-2.05, 1.9, 90)], 0.016, (0, 0, 1), NEON_PINK)
    ribbon(bm, bvh, [((x, -4.0, 0.72), (0, 1, 0)) for x in linspace(-0.82, 0.82, 50)], 0.055, (0, 0, 1), TAILLIGHT)
    ribbon(bm, bvh, [((x, 4.0, 1.0), (0, -1, -0.62)) for x in linspace(-0.45, 0.45, 20)], 0.012, (0, 1, 0), NEON_PINK)

    # Spoiler: two posts, a wing, end plates and a neon trailing edge.
    tilt = Matrix.Rotation(math.radians(-6), 3, "X")
    for sign in (1, -1):
        add_box(bm, (sign * 0.5, -1.9, 0.96), (0.05, 0.12, 0.24), TRIM)
        add_box(bm, (sign * 0.92, -1.95, 1.07), (0.025, 0.34, 0.13), TRIM)
    add_box(bm, (0.0, -1.95, 1.09), (1.84, 0.34, 0.035), PAINT, tilt)
    add_box(bm, (0.0, -2.12, 1.105), (1.84, 0.015, 0.016), NEON_PINK, tilt)

    # Front splitter and rear diffuser fins, tucked under the body.
    add_box(bm, (0.0, 1.93, 0.19), (1.4, 0.24, 0.025), TRIM)
    for x in linspace(-0.5, 0.5, 5):
        add_box(bm, (x, -1.98, 0.25), (0.025, 0.2, 0.09), TRIM)

    mesh = bpy.data.meshes.new("Body")
    bm.to_mesh(mesh)
    bm.free()
    bpy.data.objects.remove(cage)
    bpy.data.meshes.remove(evaluated)
    for m in materials:
        mesh.materials.append(m)
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(35))
    return link(bpy.data.objects.new("Body", mesh))


# ---------------------------------------------------------------- wheel

def spin_profile(bm, profile, mat, steps=40):
    """Revolve a profile drawn in the (axial X, radius Z) plane around the X axis."""
    verts = [bm.verts.new((x, 0.0, r)) for (x, r) in profile]
    edges = [bm.edges.new((a, b)) for a, b in zip(verts, verts[1:])]
    result = bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(1, 0, 0), dvec=(0, 0, 0),
                            angle=math.tau, steps=steps, use_merge=True, use_duplicate=False)
    faces = {f for v in bm.verts for f in v.link_faces}
    for f in faces:
        if f.material_index == 0 and mat != 0:
            f.material_index = mat
    return result


def build_wheel(materials):
    bm = bmesh.new()
    hw, ro, ri, cr = WHEEL_WIDTH / 2, WHEEL_RADIUS, 0.255, 0.05
    tire = [(-hw, ri)]
    for k in range(5):  # rounded shoulder
        a = math.pi / 2 * k / 4
        tire.append((-hw + cr - cr * math.cos(a), ro - cr + cr * math.sin(a)))
    for k in range(5):
        a = math.pi / 2 * k / 4
        tire.append((hw - cr + cr * math.sin(a), ro - cr + cr * math.cos(a)))
    tire.append((hw, ri))
    spin_profile(bm, tire, RUBBER, steps=48)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    for f in bm.faces:
        f.material_index = RUBBER

    rot = Matrix.Rotation(math.radians(90), 4, "Y")
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=40, radius1=ri + 0.002, radius2=ri + 0.002, depth=0.18, matrix=rot)
    for f in set(bm.faces) - before:
        f.material_index = RIM
    # Neon ring and spokes on both faces, hub cap through the middle.
    for side in (1, -1):
        before = set(bm.faces)
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=40, radius1=0.235, radius2=0.235, depth=0.012,
                              matrix=Matrix.Translation((side * 0.096, 0, 0)) @ rot)
        for f in set(bm.faces) - before:
            f.material_index = RIM_NEON
        before = set(bm.faces)
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=40, radius1=0.215, radius2=0.215, depth=0.016,
                              matrix=Matrix.Translation((side * 0.098, 0, 0)) @ rot)
        for f in set(bm.faces) - before:
            f.material_index = RIM
        for k in range(5):
            spin = Matrix.Rotation(math.tau * k / 5 + (0.3 if side < 0 else 0.0), 3, "X")
            centre = spin @ Vector((side * 0.108, 0.0, 0.13))
            add_box(bm, centre, (0.03, 0.05, 0.17), RIM, spin)
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=24, radius1=0.06, radius2=0.06, depth=0.25, matrix=rot)
    for f in set(bm.faces) - before:
        f.material_index = RIM
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("Wheel")
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(35))
    return mesh


# ---------------------------------------------------------------- assemble and export

def build_car():
    body_mats, wheel_mats = car_materials()
    body = build_body(body_mats)
    wheel_mesh = build_wheel(wheel_mats)
    turn = Matrix.Rotation(math.pi, 4, "Z")  # front from design +Y to Blender -Y (= Unity +Z after export)
    body.data.transform(turn)
    wheels = []
    for name, x, y in (("Wheel_FL", -WHEEL_X, WHEEL_Y), ("Wheel_FR", WHEEL_X, WHEEL_Y),
                       ("Wheel_RL", -WHEEL_X, -WHEEL_Y), ("Wheel_RR", WHEEL_X, -WHEEL_Y)):
        w = link(bpy.data.objects.new(name, wheel_mesh.copy()))
        w.location = turn @ Vector((x, y, WHEEL_Z))
        w.parent = body
        wheels.append(w)
    return body, wheels


def export_fbx(path, objects):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(o in objects)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={"MESH", "EMPTY"},
        apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z", axis_up="Y", bake_space_transform=True,
        mesh_smooth_type="FACE", use_mesh_modifiers=True, add_leaf_bones=False, bake_anim=False, path_mode="AUTO")


# ---------------------------------------------------------------- preview render

def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def area_light(name, location, target, color, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.color = color
    data.energy = power
    data.size = size
    obj = link(bpy.data.objects.new(name, data))
    obj.location = location
    look_at(obj, target)


def preview_scene(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.film_transparent = False
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except TypeError:
        pass

    world = bpy.data.worlds.new("Night")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.006, 0.025, 1.0)
    scene.world = world

    ground = bpy.data.meshes.new("Ground")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=40.0)
    bm.to_mesh(ground)
    bm.free()
    ground.materials.append(principled("WetAsphalt", (0.012, 0.012, 0.016), roughness=0.09))
    link(bpy.data.objects.new("Ground", ground))

    # Neon signs in the background, mostly for reflections in the paint and the wet ground.
    for x, y, color, h in ((-6, 7, (1.0, 0.12, 0.6), 5), (-2, 9, (0.1, 0.9, 1.0), 7), (3, 8, (0.55, 0.18, 1.0), 6),
                           (7, 5, (1.0, 0.12, 0.6), 4), (-8, -6, (0.1, 0.9, 1.0), 6), (8, -7, (1.0, 0.55, 0.08), 5)):
        bm = bmesh.new()
        add_box(bm, (x, y, h / 2 + 0.5), (0.25, 0.25, h), 0)
        mesh = bpy.data.meshes.new("Sign")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(principled("SignGlow", (0.02, 0.02, 0.02), emission=color, strength=12.0))
        link(bpy.data.objects.new("Sign", mesh))

    area_light("KeyCyan", (-4.5, -3.5, 3.5), (0, 0, 0.6), (0.4, 0.9, 1.0), 900, 3.0)
    area_light("RimPink", (4.5, 4.0, 2.5), (0, 0, 0.6), (1.0, 0.3, 0.75), 1100, 3.0)
    area_light("Top", (0, 0, 6), (0, 0, 0), (0.85, 0.8, 1.0), 300, 5.0)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 50
    cam = link(bpy.data.objects.new("Cam", cam_data))
    scene.camera = cam
    return cam


def render(cam, location, target, path):
    cam.location = location
    look_at(cam, target)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body, wheels = build_car()
    export_fbx(args.fbx, [body] + wheels)
    tris = sum(len(p.vertices) - 2 for o in [body, wheels[0]] for p in o.data.polygons)
    print(f"Exported {args.fbx}: body+one wheel = {tris} triangles")
    if args.preview:
        os.makedirs(args.preview, exist_ok=True)
        cam = preview_scene(args.samples)
        render(cam, (-5.2, -6.0, 1.7), (0, 0, 0.55), os.path.join(args.preview, "car_front.png"))
        render(cam, (5.6, 5.4, 2.3), (0, 0, 0.6), os.path.join(args.preview, "car_rear.png"))
        render(cam, (-7.5, 0.0, 1.0), (0, 0, 0.55), os.path.join(args.preview, "car_side.png"))


if __name__ == "__main__":
    main()
