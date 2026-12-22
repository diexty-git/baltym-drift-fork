"""Run on a saved VAZ-21xx.blend. No add-ons or output file required."""
from collections import Counter
import json
from pathlib import Path

import bpy
from mathutils import Vector

scene = bpy.context.scene
tag = scene['model']
assert tag in ('2105', '2106', '2104')
assert (scene.frame_current, scene.frame_end) == (1, 262)
assert not bpy.data.libraries
assert all(image.packed_file for image in bpy.data.images if image.source == 'FILE'), 'Unpacked image'
mesh = [o for o in scene.objects if o.type == 'MESH' and o.name != 'Cyclorama']
hinges = [o for o in scene.objects if 'open_angle' in o]
wheels = [o for o in mesh if 'axle' in o]
assert len(wheels) == 4 and len(hinges) == 5
assert {o['id'] for o in hinges} == set(range(1, 6))
assert abs(abs(wheels[0].location.y - next(o.location.y for o in wheels if o['axle'] != wheels[0]['axle'])) - 2.424) < 1e-5
for ob in mesh:
    assert ob.data.polygons and ob.data.materials and ob.active_material, ob.name
    if ob.get('hinge'):
        assert ob.parent in hinges and ob.parent['id'] == ob['hinge'], ob.name
for ob in hinges:
    assert len(ob.children) >= 3, ob.name
for tyre in wheels:
    assert {'Caliper','Rotor','Tyre'} <= {ob.get('mount') for ob in tyre.children}
    low = min((ob.matrix_world @ v.co).z for ob in [tyre, *tyre.children] for v in ob.data.vertices)
    assert abs(low) < .00015, (tyre.name,low)

def drift(a,b):
    return max(abs(c-d) for row,other in zip(a,b) for c,d in zip(row,other))

rest = {ob:ob.matrix_world.copy() for ob in mesh}
stats = {}
cameras = {1:'A',37:'E',84:'F',142:'D',194:'G',262:'A'}
for frame, camera in cameras.items():
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    assert scene.camera.name.startswith(camera), (frame, scene.camera.name)
    for hinge in hinges:
        angle = hinge['open_angle'] if frame == 84 or frame == 37 and hinge['id'] == 1 else 0.
        assert abs(hinge.rotation_euler[0 if hinge['id'] == 1 else 2] - angle) < 1e-5
    changed = sum(drift(rest[o],o.matrix_world) > 1e-5 for o in mesh)
    if frame in (1,142,262):
        assert changed == 0, ('Failed to reassemble',tag,frame,changed)
    if frame in (37,84):
        assert changed == sum(len(o.children) for o in hinges if frame == 84 or o['id'] == 1)
    if frame == 194:
        assert changed >= 100
        for rim in wheels:
            assert abs(rim.matrix_world.translation.x) > 1.8
            for ob in rim.children:
                if ob.get('mount') in ('Caliper','Rotor'):
                    assert drift(rest[ob],ob.matrix_world) < 1e-5, ('Brake moved',ob.name)
        # Each moving decal and seal remains rigidly mounted to its own door.
        for hinge in hinges:
            parts = [o for o in mesh if o.parent == hinge]
            for ob in parts:
                assert (ob.matrix_world.translation-rest[ob].translation-Vector(hinge['assembly_travel'])).length < 1e-5
    stats[frame] = changed

scene.frame_set(1)
bpy.context.view_layer.update()
corners = [o.matrix_world @ Vector(c) for o in mesh for c in o.bound_box]
span = [round(max(p[i] for p in corners)-min(p[i] for p in corners),4) for i in [1,0,2]]
assert 4 <= span[0] < 4.27 and 1.59 < span[1] < 1.94 and 1.3 < span[2] < 1.55, span
materials = {m.name for ob in mesh for m in ob.data.materials}
summary = dict(id=tag, dimensions=span, objects=len(mesh), materials=sorted(materials),
               cameras=len([o for o in scene.objects if o.type=='CAMERA']), changed=stats,
               groups=dict(Counter(o.users_collection[0].name for o in mesh)))
root = Path(__file__).resolve().parents[2] / 'qa' / 'coachwork'
root.mkdir(parents=True,exist_ok=True)
(root / (tag+'-assembly.json')).write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
print(tag, span, len(mesh),'objects,',len(materials),'materials, changed by frame',stats)
