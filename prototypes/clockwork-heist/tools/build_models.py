# PROTOTYPE - NOT FOR PRODUCTION
# Builds every figurine and prop of Clockwork Heist in Blender and writes them out as one GLB,
# then wraps that GLB as text in ../models.js so the game opens from a file with no server.
# Run:  python tools/build_models.py     (needs Blender's Python module: pip install bpy)
# Models are built facing Blender's -Y (the game's +Z), standing on the floor at the origin.
# One game cell is 1 unit; a figurine is about 0.85 tall.
import base64, math, os, sys
import bpy, bmesh
from mathutils import Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_GLB = os.path.join(HERE, "..", "assets", "models.glb")
OUT_JS = os.path.join(HERE, "..", "models.js")

bpy.ops.wm.read_factory_settings(use_empty=True)


def lin(c):  # sRGB hex -> linear RGB, which is what Blender's colour inputs hold
    c = c.lstrip("#")
    out = []
    for i in (0, 2, 4):
        v = int(c[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return out


_mats = {}


def mat(name, hexcol, rough=0.62, metal=0.0, emit=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(hexcol), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*lin(hexcol), 1)
        b.inputs["Emission Strength"].default_value = emit
    _mats[name] = m
    return m


# The palette, with its roles (the brief's Look line).
WOOD = mat("wood_dark", "#4a3324")          # figurine bases, desks
WOOD_L = mat("wood_light", "#8a6242")       # doors, counters
SKIN = mat("peg_wood", "#e2c79c", 0.5)      # bare painted-wood heads
TEAL = mat("crew_teal", "#2f9c96", 0.45)    # the lockpick
TEAL_D = mat("crew_teal_dark", "#1d5f5c", 0.5)
MUSTARD = mat("crew_mustard", "#e0aa2e", 0.45)  # the technician
MUSTARD_D = mat("crew_mustard_dark", "#9a6f14", 0.5)
CORAL = mat("crew_coral", "#e2664a", 0.45)  # the carrier
CORAL_D = mat("crew_coral_dark", "#9c3d2a", 0.5)
NAVY = mat("guard_navy", "#22386b", 0.45)   # the guards
NAVY_D = mat("guard_navy_dark", "#131f3d", 0.5)
BRASS = mat("brass", "#c9a24a", 0.3, 0.9)   # anything you can use
STEEL = mat("steel", "#8d99a6", 0.35, 0.8)
STEEL_D = mat("steel_dark", "#4d5560", 0.45, 0.6)
BLACK = mat("black", "#1b1b20", 0.6)
LEATHER = mat("leather", "#7a4a2a", 0.7)
KHAKI = mat("khaki", "#8b8a55", 0.8)
CREAM = mat("cream", "#efe4c8", 0.8)
GLASS = mat("glass_dark", "#1c2a3a", 0.15, 0.3)
TORCH = mat("torch_glow", "#ffe9a0", 0.3, 0.0, 3.0)
LED_R = mat("led_red", "#ff3b30", 0.3, 0.0, 3.0)
LED_G = mat("led_green", "#4cd964", 0.3, 0.0, 3.0)
GOLD = mat("gold", "#f2c230", 0.25, 1.0)
GREEN = mat("leaf", "#4f8a4a", 0.8)
TERRA = mat("terracotta", "#b5603c", 0.8)
RUBBER = mat("rubber", "#26262b", 0.9)
PAPER = mat("paper", "#f4f0e2", 0.9)
YELLOW = mat("pencil_yellow", "#f0b62c", 0.5)
PINK = mat("eraser_pink", "#e58d8d", 0.8)
COFFEE = mat("coffee", "#3a2416", 0.3)
SACK = mat("sack", "#c8b07a", 0.9)


class Model:
    """One named object, grown part by part into a single mesh."""

    def __init__(self, name):
        self.name, self.bm, self.mats = name, bmesh.new(), []

    def _take(self, tmp, m, matrix, smooth):
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        if m not in self.mats:
            self.mats.append(m)
        idx = self.mats.index(m)
        for f in tmp.faces:
            f.material_index = idx
            f.smooth = smooth and len(f.verts) <= 4
        me = bpy.data.meshes.new("part")
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)  # from_mesh appends
        bpy.data.meshes.remove(me)

    def cone(self, m, r1, r2, h, loc=(0, 0, 0), rot=(0, 0, 0), seg=20, smooth=True):
        """A cylinder or cone standing on `loc`, turned about its foot by `rot` (degrees)."""
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, segments=seg, radius1=r1, radius2=max(r2, 1e-4), depth=h)
        mx = Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Translation((0, 0, h / 2))
        self._take(tmp, m, mx, smooth)
        return self

    def sph(self, m, r, loc=(0, 0, 0), scale=(1, 1, 1), seg=16):
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=seg, v_segments=max(8, seg * 2 // 3), radius=r)
        mx = Matrix.Translation(loc) @ Matrix.Diagonal((*scale, 1))
        self._take(tmp, m, mx, True)
        return self

    def box(self, m, size, loc=(0, 0, 0), rot=(0, 0, 0)):
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1)
        mx = Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*size, 1))
        self._take(tmp, m, mx, False)
        return self

    def done(self):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def base(m, colour):
    """The round stand every figurine has, like a game piece, with a ring in its own colour."""
    m.cone(WOOD, 0.24, 0.22, 0.05, seg=28)
    m.cone(colour, 0.2, 0.19, 0.015, (0, 0, 0.05), seg=28)


def arm(m, colour, x, z, rot, length=0.2, r=0.035):
    m.cone(colour, r, r * 0.8, length, (x, 0, z), rot, seg=10)


# ---- The crew: three figurines, three outlines ------------------------------------------
def lockpick():
    """Lean and tall: beanie, burglar's mask band, satchel on a strap, a pick held forward."""
    m = Model("lockpick")
    base(m, TEAL)
    m.cone(TEAL, 0.125, 0.075, 0.5, (0, 0, 0.065))             # slim tapering coat
    m.cone(TEAL_D, 0.128, 0.118, 0.07, (0, 0, 0.065))          # hem
    m.sph(SKIN, 0.092, (0, 0, 0.655))                          # head
    m.cone(BLACK, 0.094, 0.094, 0.03, (0, 0, 0.655), seg=20)   # mask band over the eyes
    m.sph(TEAL_D, 0.095, (0, 0, 0.69), (1, 1, 0.75))           # beanie
    m.sph(TEAL, 0.03, (0, 0, 0.775))                           # its bobble
    m.box(LEATHER, (0.03, 0.2, 0.34), (0, -0.005, 0.38), (0, 38, 90))  # strap across the chest
    m.box(LEATHER, (0.12, 0.07, 0.11), (0.15, 0.02, 0.24))     # satchel on the hip
    m.box(BRASS, (0.03, 0.075, 0.03), (0.15, -0.015, 0.25))    # its clasp
    arm(m, TEAL, -0.1, 0.46, (70, 0, 25))                      # arm reaching forward
    m.cone(BRASS, 0.008, 0.004, 0.13, (-0.16, -0.19, 0.4), (90, 0, 0), seg=6)  # the pick
    arm(m, TEAL, 0.1, 0.47, (160, 0, -12), 0.2)
    return m.done()


def technician():
    """Middle height: headset with an aerial, round goggles, a tool case hanging from one hand."""
    m = Model("technician")
    base(m, MUSTARD)
    m.cone(MUSTARD, 0.15, 0.115, 0.4, (0, 0, 0.065))           # boiler suit
    m.cone(MUSTARD_D, 0.153, 0.145, 0.06, (0, 0, 0.065))
    m.box(MUSTARD_D, (0.12, 0.02, 0.1), (0, -0.125, 0.33))     # chest pocket
    m.sph(SKIN, 0.1, (0, 0, 0.56))
    for i in range(9):                                         # headset band, an arc over the head
        a = math.radians(-80 + i * 20)
        m.box(BLACK, (0.035, 0.03, 0.02), (math.sin(a) * 0.108, 0, 0.56 + math.cos(a) * 0.108), (0, math.degrees(a), 0))
    m.cone(BLACK, 0.045, 0.045, 0.035, (0.098, 0, 0.56), (0, 90, 0), seg=12)   # ear cups
    m.cone(BLACK, 0.045, 0.045, 0.035, (-0.133, 0, 0.56), (0, 90, 0), seg=12)
    m.cone(BLACK, 0.008, 0.008, 0.11, (0.11, 0, 0.54), (75, 0, -20), seg=6)    # microphone boom
    m.cone(STEEL, 0.006, 0.003, 0.2, (-0.115, 0, 0.6), (0, -8, 0), seg=6)      # aerial
    m.sph(LED_G, 0.014, (-0.143, 0, 0.8))
    m.cone(GLASS, 0.03, 0.03, 0.02, (0.038, -0.085, 0.575), (90, 0, 0), seg=12)  # goggles
    m.cone(GLASS, 0.03, 0.03, 0.02, (-0.038, -0.085, 0.575), (90, 0, 0), seg=12)
    arm(m, MUSTARD, 0.13, 0.42, (180, 0, -8), 0.2)
    arm(m, MUSTARD, -0.13, 0.42, (180, 0, 8), 0.2)
    m.box(STEEL_D, (0.07, 0.2, 0.13), (0.17, 0, 0.16))         # tool case
    m.box(BRASS, (0.075, 0.03, 0.02), (0.17, -0.05, 0.18))
    m.box(BRASS, (0.075, 0.03, 0.02), (0.17, 0.05, 0.18))
    m.box(BLACK, (0.02, 0.08, 0.02), (0.17, 0, 0.235))         # its handle
    return m.done()


def carrier():
    """Broad and short: wide shoulders, flat cap, a long duffel slung across the back."""
    m = Model("carrier")
    base(m, CORAL)
    m.cone(CORAL, 0.15, 0.205, 0.36, (0, 0, 0.065), seg=22)    # widens to the shoulders
    m.cone(CORAL_D, 0.155, 0.15, 0.06, (0, 0, 0.065), seg=22)
    m.sph(CORAL, 0.205, (0, 0, 0.425), (1, 1, 0.28), 22)       # rounded shoulders
    m.sph(SKIN, 0.098, (0, 0, 0.545))
    m.cone(CORAL_D, 0.108, 0.1, 0.04, (0, 0, 0.6), seg=20)     # flat cap
    m.box(CORAL_D, (0.15, 0.1, 0.014), (0, -0.12, 0.6))        # its peak
    m.cone(KHAKI, 0.085, 0.085, 0.5, (-0.25, 0.16, 0.36), (0, 90, 0), seg=14)  # duffel across the back
    m.sph(KHAKI, 0.085, (-0.25, 0.16, 0.36), (0.5, 1, 1), 14)
    m.sph(KHAKI, 0.085, (0.25, 0.16, 0.36), (0.5, 1, 1), 14)
    m.box(LEATHER, (0.03, 0.2, 0.2), (-0.1, 0.16, 0.36))       # duffel straps
    m.box(LEATHER, (0.03, 0.2, 0.2), (0.1, 0.16, 0.36))
    m.box(LEATHER, (0.035, 0.26, 0.34), (0, -0.02, 0.33), (0, -35, 90))  # strap across the chest
    arm(m, CORAL, 0.215, 0.42, (180, 0, -10), 0.24, 0.05)      # thick arms
    arm(m, CORAL, -0.215, 0.42, (180, 0, 10), 0.24, 0.05)
    return m.done()


def guard():
    """Stocky, with a peaked cap, a belt and badge, and a torch held out in front."""
    m = Model("guard")
    base(m, NAVY)
    m.cone(NAVY, 0.165, 0.14, 0.4, (0, 0, 0.065))              # tunic
    m.cone(BLACK, 0.158, 0.156, 0.035, (0, 0, 0.23), seg=20)   # belt
    m.box(BRASS, (0.05, 0.02, 0.04), (0, -0.158, 0.248))       # buckle
    m.box(BRASS, (0.04, 0.015, 0.05), (0.06, -0.14, 0.37))     # badge
    m.sph(NAVY, 0.15, (0, 0, 0.46), (1, 1, 0.3))               # shoulders
    m.sph(SKIN, 0.1, (0, 0, 0.57))
    m.cone(NAVY_D, 0.1, 0.125, 0.07, (0, 0, 0.63), seg=20)     # cap crown, wider at the top
    m.cone(BLACK, 0.103, 0.103, 0.02, (0, 0, 0.625), seg=20)   # cap band
    m.box(BRASS, (0.03, 0.01, 0.03), (0, -0.112, 0.67))        # cap badge
    m.sph(BLACK, 0.1, (0, -0.07, 0.628), (1, 1, 0.12))         # peak
    arm(m, NAVY, -0.14, 0.44, (85, 0, 12), 0.2, 0.042)         # arm holding the torch out
    m.cone(BLACK, 0.028, 0.028, 0.14, (-0.175, -0.2, 0.44), (90, 0, 0), seg=12)   # torch body
    m.cone(STEEL, 0.03, 0.045, 0.045, (-0.175, -0.34, 0.44), (90, 0, 0), seg=12)  # torch head
    m.cone(TORCH, 0.04, 0.04, 0.008, (-0.175, -0.385, 0.44), (90, 0, 0), seg=12)  # the lit lens
    arm(m, NAVY, 0.165, 0.43, (180, 0, -8), 0.2, 0.042)
    return m.done()


# ---- The props --------------------------------------------------------------------------
def vaultdoor():
    """A round steel vault door with a brass wheel. Hinged at the origin, the door to +X."""
    m = Model("vaultdoor")
    cx, cz = 0.5, 0.5
    m.cone(STEEL, 0.47, 0.47, 0.14, (cx, 0.07, cz), (90, 0, 0), seg=32)      # the slab
    m.cone(STEEL_D, 0.5, 0.5, 0.05, (cx, 0.04, cz), (90, 0, 0), seg=32)      # its rim
    m.cone(STEEL_D, 0.3, 0.3, 0.03, (cx, -0.07, cz), (90, 0, 0), seg=28)     # inner plate
    for i in range(10):                                                      # bolts round the edge
        a = i * math.tau / 10
        m.cone(BRASS, 0.028, 0.028, 0.03, (cx + math.cos(a) * 0.4, -0.07, cz + math.sin(a) * 0.4), (90, 0, 0), seg=8)
    m.cone(BRASS, 0.07, 0.07, 0.08, (cx, -0.1, cz), (90, 0, 0), seg=14)      # hub
    for i in range(5):                                                       # the wheel's spokes
        a = i * math.tau / 5
        m.cone(BRASS, 0.018, 0.018, 0.21, (cx, -0.15, cz), (0, math.degrees(a), 0), seg=8)
        m.sph(BRASS, 0.032, (cx + math.sin(a) * 0.21, -0.15, cz + math.cos(a) * 0.21), seg=8)
    m.box(STEEL_D, (0.1, 0.12, 0.2), (0.02, 0.04, 0.72))                     # hinges
    m.box(STEEL_D, (0.1, 0.12, 0.2), (0.02, 0.04, 0.28))
    return m.done()


def door():
    """A panelled wooden door with a brass knob. Hinged at the origin, the door to +X."""
    m = Model("door")
    m.box(WOOD_L, (0.92, 0.07, 0.72), (0.46, 0, 0.36))
    m.box(WOOD, (0.3, 0.09, 0.24), (0.26, 0, 0.5))
    m.box(WOOD, (0.3, 0.09, 0.24), (0.66, 0, 0.5))
    m.box(WOOD, (0.3, 0.09, 0.22), (0.26, 0, 0.2))
    m.box(WOOD, (0.3, 0.09, 0.22), (0.66, 0, 0.2))
    m.sph(BRASS, 0.04, (0.84, -0.07, 0.36))
    m.sph(BRASS, 0.04, (0.84, 0.07, 0.36))
    m.box(BRASS, (0.06, 0.08, 0.1), (0.84, 0, 0.36))                         # lock plate
    return m.done()


def camera():
    """A wall camera on a bracket. The origin is its pivot; the lens looks along -Y."""
    m = Model("camera")
    m.box(STEEL_D, (0.07, 0.07, 0.12), (0, 0.1, 0.06))        # bracket up to the pivot
    m.sph(STEEL_D, 0.05, (0, 0.02, 0))
    m.box(CREAM, (0.13, 0.3, 0.12), (0, -0.1, -0.02), (-18, 0, 0))   # body, tipped down
    m.box(STEEL_D, (0.15, 0.1, 0.02), (0, -0.2, 0.03), (-18, 0, 0))  # sun hood
    m.cone(BLACK, 0.045, 0.05, 0.06, (0, -0.24, -0.065), (108, 0, 0), seg=14)  # lens
    m.cone(GLASS, 0.035, 0.035, 0.01, (0, -0.297, -0.083), (108, 0, 0), seg=14)
    m.sph(LED_R, 0.018, (0.045, -0.23, 0.0))
    return m.done()


def fusepanel():
    """The fuse panel: a grey cabinet with a brass lever, lamps and a conduit. Faces -Y."""
    m = Model("fusepanel")
    m.box(STEEL_D, (0.5, 0.1, 0.56), (0, 0, 0.42))
    m.box(STEEL, (0.44, 0.02, 0.5), (0, -0.055, 0.42))
    m.box(BLACK, (0.05, 0.03, 0.22), (-0.1, -0.07, 0.42))     # lever slot
    m.cone(BRASS, 0.016, 0.016, 0.14, (-0.1, -0.07, 0.48), (70, 0, 0), seg=8)   # lever
    m.sph(BRASS, 0.03, (-0.1, -0.2, 0.53), seg=10)
    for i, led in enumerate((LED_G, LED_G, LED_R)):
        m.sph(led, 0.022, (0.08, -0.07, 0.56 - i * 0.1), seg=8)
    for i in range(4):
        m.box(BLACK, (0.03, 0.02, 0.07), (0.02 + i * 0.045, -0.068, 0.27))     # fuses
    m.cone(STEEL, 0.025, 0.025, 0.2, (0.17, 0, 0.7), seg=8)   # conduit to the ceiling
    return m.done()


def loot():
    """The loot on its pallet: a pyramid of gold bars."""
    m = Model("loot")
    m.box(WOOD_L, (0.6, 0.46, 0.05), (0, 0, 0.025))
    rows = [(3, 0.05), (2, 0.13), (1, 0.21)]
    for n, z in rows:
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.17
            for y in (-0.1, 0.1):
                m.box(GOLD, (0.15, 0.18, 0.07), (x, y, z + 0.035))
    return m.done()


def lootbag():
    """The loot once lifted: a heavy sack, tied at the neck, a gold bar showing."""
    m = Model("lootbag")
    m.sph(SACK, 0.15, (0, 0, 0.13), (1, 0.9, 0.9))
    m.cone(SACK, 0.07, 0.04, 0.08, (0, 0, 0.24), seg=12)
    m.cone(LEATHER, 0.045, 0.045, 0.02, (0, 0, 0.3), seg=12)
    m.cone(SACK, 0.04, 0.08, 0.05, (0, 0, 0.32), seg=12)
    m.box(GOLD, (0.07, 0.05, 0.1), (0.02, 0, 0.36), (0, 20, 0))
    return m.done()


def van():
    """The getaway van, nose to +X: a dark body with a cream stripe."""
    m = Model("van")
    m.box(STEEL_D, (1.5, 0.8, 0.62), (-0.25, 0, 0.5))          # cargo body
    m.box(STEEL_D, (0.62, 0.78, 0.42), (0.8, 0, 0.4))          # cab
    m.box(GLASS, (0.3, 0.72, 0.22), (0.86, 0, 0.56), (0, -22, 0))   # windscreen
    m.box(GLASS, (0.25, 0.8, 0.16), (0.72, 0, 0.5))            # side windows
    m.box(CREAM, (1.5, 0.82, 0.08), (-0.25, 0, 0.42))          # stripe
    m.box(BLACK, (0.06, 0.82, 0.1), (1.12, 0, 0.22))           # bumpers
    m.box(BLACK, (0.06, 0.82, 0.1), (-1.02, 0, 0.22))
    m.box(TORCH, (0.02, 0.14, 0.07), (1.115, 0.26, 0.34))      # headlamps
    m.box(TORCH, (0.02, 0.14, 0.07), (1.115, -0.26, 0.34))
    m.box(LED_R, (0.02, 0.1, 0.07), (-1.005, 0.3, 0.36))
    m.box(LED_R, (0.02, 0.1, 0.07), (-1.005, -0.3, 0.36))
    for x in (0.72, -0.6):
        for y in (-0.4, 0.4):
            m.cone(RUBBER, 0.17, 0.17, 0.12, (x, y + 0.06, 0.17), (90, 0, 0), seg=16)
            m.cone(STEEL, 0.08, 0.08, 0.125, (x, y + 0.0625, 0.17), (90, 0, 0), seg=10)
    return m.done()


def counter():
    """One cell of the tellers' counter: wood, a cream top and a brass rail."""
    m = Model("counter")
    m.box(WOOD_L, (1.0, 0.5, 0.42), (0, 0, 0.21))
    m.box(CREAM, (1.0, 0.58, 0.04), (0, 0, 0.44))
    m.cone(BRASS, 0.012, 0.012, 0.2, (-0.4, -0.2, 0.46), seg=6)
    m.cone(BRASS, 0.012, 0.012, 0.2, (0.4, -0.2, 0.46), seg=6)
    m.cone(BRASS, 0.012, 0.012, 1.0, (-0.5, -0.2, 0.66), (0, 90, 0), seg=6)
    return m.done()


def desk():
    """An office desk with a monitor, a chair behind it."""
    m = Model("desk")
    m.box(WOOD, (0.9, 0.5, 0.05), (0, 0, 0.36))
    for x in (-0.4, 0.4):
        m.box(WOOD, (0.06, 0.46, 0.34), (x, 0, 0.17))
    m.box(BLACK, (0.34, 0.03, 0.22), (0.1, 0.05, 0.55), (-8, 0, 0))    # monitor
    m.box(GLASS, (0.3, 0.012, 0.18), (0.1, 0.032, 0.55), (-8, 0, 0))
    m.cone(BLACK, 0.02, 0.02, 0.08, (0.1, 0.06, 0.385), seg=6)
    m.box(PAPER, (0.2, 0.26, 0.012), (-0.22, -0.04, 0.392), (0, 0, 12))  # papers
    m.cone(WOOD_L, 0.14, 0.14, 0.04, (0, -0.5, 0.24), seg=14)           # chair seat
    m.cone(BLACK, 0.02, 0.02, 0.24, (0, -0.5, 0), seg=6)
    m.box(WOOD_L, (0.26, 0.04, 0.22), (0, -0.63, 0.4))
    return m.done()


def plant():
    """A potted plant for the lobby."""
    m = Model("plant")
    m.cone(TERRA, 0.12, 0.17, 0.2, seg=14)
    for i in range(6):
        a = i * math.tau / 6
        m.sph(GREEN, 0.1, (math.cos(a) * 0.1, math.sin(a) * 0.1, 0.34 + (i % 2) * 0.1), (0.8, 0.8, 1.6), 8)
    m.sph(GREEN, 0.11, (0, 0, 0.56), (0.8, 0.8, 1.7), 8)
    return m.done()


def shelf():
    """A bank of deposit boxes for the vault walls. Faces -Y."""
    m = Model("shelf")
    m.box(STEEL_D, (0.94, 0.2, 0.66), (0, 0, 0.33))
    for i in range(4):
        for j in range(3):
            m.box(STEEL, (0.19, 0.03, 0.17), (-0.33 + i * 0.22, -0.1, 0.13 + j * 0.2))
            m.sph(BRASS, 0.016, (-0.33 + i * 0.22, -0.12, 0.13 + j * 0.2), seg=6)
    return m.done()


def lamp():
    """The planner's desk lamp, many times the model's height: its shade hangs over the bank."""
    m = Model("lamp")
    m.cone(BLACK, 1.1, 1.0, 0.18, seg=32)                                 # weighted foot
    m.cone(BRASS, 0.12, 0.12, 0.3, (0, 0, 0.18), seg=12)
    m.cone(BRASS, 0.07, 0.07, 5.2, (0, 0, 0.4), (0, 0, 0), seg=10)        # upright arm
    m.sph(BRASS, 0.16, (0, 0, 5.6), seg=12)                               # elbow
    m.cone(BRASS, 0.07, 0.07, 4.2, (0, 0, 5.6), (62, 0, 0), seg=10)       # reaching arm, towards -Y
    hx, hy, hz = 0, -math.sin(math.radians(62)) * 4.2, 5.6 + math.cos(math.radians(62)) * 4.2
    m.sph(BRASS, 0.16, (hx, hy, hz), seg=12)
    m.cone(BLACK, 1.15, 0.3, 1.1, (hx, hy, hz - 1.1), seg=28)             # the shade
    m.cone(BRASS, 0.32, 0.2, 0.25, (hx, hy, hz - 0.05), seg=16)
    m.sph(TORCH, 0.3, (hx, hy, hz - 0.85), seg=12)                        # the bulb
    return m.done()


def mug():
    m = Model("mug")
    m.cone(CREAM, 0.42, 0.46, 0.95, seg=24)
    m.cone(COFFEE, 0.4, 0.4, 0.02, (0, 0, 0.9), seg=24)
    for i in range(7):                                                    # the handle, an arc of blocks
        a = math.radians(-90 + i * 30)
        m.box(CREAM, (0.1, 0.12, 0.16), (0.46 + math.cos(a) * 0.22, 0, 0.5 + math.sin(a) * 0.26), (0, -math.degrees(a), 0))
    return m.done()


def pencil():
    """A pencil lying along X on the desk."""
    m = Model("pencil")
    m.cone(YELLOW, 0.1, 0.1, 3.2, (-1.6, 0, 0.1), (0, 90, 0), seg=6, smooth=False)
    m.cone(SKIN, 0.1, 0.03, 0.3, (1.6, 0, 0.1), (0, 90, 0), seg=6, smooth=False)
    m.cone(BLACK, 0.03, 0.001, 0.09, (1.9, 0, 0.1), (0, 90, 0), seg=6)
    m.cone(BRASS, 0.105, 0.105, 0.22, (-1.82, 0, 0.1), (0, 90, 0), seg=10)
    m.cone(PINK, 0.1, 0.1, 0.2, (-2.02, 0, 0.1), (0, 90, 0), seg=10)
    return m.done()


for build in (lockpick, technician, carrier, guard, vaultdoor, door, camera, fusepanel, loot,
              lootbag, van, counter, desk, plant, shelf, lamp, mug, pencil):
    build()

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB", export_yup=True, export_apply=True)

with open(OUT_GLB, "rb") as f:
    data = f.read()
with open(OUT_JS, "w") as f:
    f.write("// PROTOTYPE - NOT FOR PRODUCTION\n")
    f.write("// Made by tools/build_models.py with Blender %s. Do not edit: run the script again.\n" % bpy.app.version_string)
    f.write("// assets/models.glb as text, so the game loads its models when opened from a file.\n")
    f.write('window.MODELS_GLB = "%s";\n' % base64.b64encode(data).decode("ascii"))
print("models: %d objects, %d bytes glb" % (len(bpy.data.objects), len(data)))
