"""Run inside Blender with the official Human Base Meshes 1.4.1 blend open.

blender -b --disable-autoexec human_base_meshes_bundle.blend --python-exit-code 1 \
    --python export_blender_golfer.py -- Blender-Stylized-Male.glb
"""
import sys

import bpy
from mathutils import Matrix

output = sys.argv[sys.argv.index("--") + 1]
source = bpy.data.objects["GEO-body_male_stylized"]
eyes = [child for child in source.children if ".eye." in child.name]
collection = bpy.context.scene.collection
mesh = bpy.data.objects.new("Blender Studio Stylized Male", source.data.copy())
collection.objects.link(mesh)

armature = bpy.data.armatures.new("SwingClub")
rig = bpy.data.objects.new("SwingClub Armature", armature)
collection.objects.link(rig)
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")


def bone(name, head, tail, parent=None, deform=True):
    joint = armature.edit_bones.new(name)
    joint.head, joint.tail = head, tail
    if parent:
        joint.parent = armature.edit_bones[parent]
    joint.use_deform = deform


bone("Hips", (0, 0.02, .94), (0, .015, 1.01))
bone("Abdomen", (0, .015, 1.01), (0, .01, 1.14), "Hips")
bone("Torso", (0, .01, 1.14), (0, .005, 1.28), "Abdomen")
bone("Chest", (0, .005, 1.28), (0, .015, 1.43), "Torso")
bone("Neck", (0, .015, 1.43), (0, .01, 1.52), "Chest")
bone("Head", (0, .01, 1.52), (0, 0, 1.76), "Neck")

# Joint landmarks fit the supplied A-pose; mirror across the body centerline.
digits = {
    "Index": [(.410,-.042,.839), (.411,-.051,.803), (.404,-.054,.779), (.398,-.054,.757)],
    "Middle": [(.423,-.018,.837), (.419,-.023,.792), (.415,-.027,.756), (.410,-.027,.719)],
    "Ring": [(.426,.003,.835), (.423,-.001,.792), (.418,-.003,.757), (.412,-.001,.720)],
    "Pinky": [(.420,.020,.837), (.422,.023,.803), (.419,.025,.775), (.412,.026,.753)],
    "Thumb": [(.397,-.018,.920), (.380,-.043,.890), (.368,-.058,.861), (.365,-.068,.834)],
}
for side, sign in (("L", 1), ("R", -1)):
    def limb(name, head, tail, parent, deform=True):
        mirror = lambda p: (p[0] * sign, p[1], p[2])
        bone(name + side, mirror(head), mirror(tail), parent, deform)

    shoulder, elbow, wrist, palm = (.190,.015,1.365),(.321,.028,1.168),(.403,.008,.946),(.416,-.005,.845)
    limb("Shoulder", (.055,.015,1.404), shoulder, "Chest")
    limb("UpperArm", shoulder, elbow, "Shoulder"+side)
    limb("LowerArm", elbow, wrist, "UpperArm"+side)
    limb("Hand", wrist, palm, "LowerArm"+side)
    for digit, landmarks in digits.items():
        parent = "Hand" + side
        for index, (head, tail) in enumerate(zip(landmarks, landmarks[1:]), start=2):
            name = f"{digit}{index}"
            limb(name, head, tail, parent)
            parent = name + side
        tip = landmarks[-1]
        # The web grip solver uses a fingertip marker to aim the last joint.
        mirror = lambda p: (p[0] * sign, p[1], p[2])
        bone(parent + "_end", mirror(tip), mirror((tip[0], tip[1], tip[2]-.01)), parent, False)

    hip, knee, ankle, toe = (.092,.014,.882),(.105,-.027,.497),(.103,.016,.096),(.119,-.128,.036)
    limb("UpperLeg", hip, knee, "Hips")
    limb("LowerLeg", knee, ankle, "UpperLeg"+side)
    limb("Foot", ankle, toe, "LowerLeg"+side)

bpy.ops.object.mode_set(mode="OBJECT")
mesh.select_set(True)
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
unweighted = sum(not v.groups for v in mesh.data.vertices)
if unweighted:
    raise RuntimeError(f"Automatic skinning left {unweighted} vertices unweighted")

# Matte neutral finish for comparing silhouette and joint deformation.
mesh.data.materials.clear()
clay = bpy.data.materials.new("Slate clay")
clay.diffuse_color = (.22, .39, .46, 1)
mesh.data.materials.append(clay)
for p in mesh.data.polygons:
    p.material_index = 0
    p.use_smooth = True

for eye in eyes:
    copy = bpy.data.objects.new(eye.name + " export", eye.data.copy())
    collection.objects.link(copy)
    transform = Matrix.Translation(-source.matrix_world.translation) @ eye.matrix_world
    copy.parent = rig
    copy.parent_type = "BONE"
    copy.parent_bone = "Head"
    copy.matrix_world = transform
    copy.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=output, use_selection=True, export_animations=False,
    export_def_bones=False, export_materials="EXPORT",
)
