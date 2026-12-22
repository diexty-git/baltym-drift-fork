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
assert len(wheels) == 4 and len(hinges) == 6
assert {o['id'] for o in hinges} == set(range(1, 7))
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

layer = scene.view_layers['Шасси']
assert not layer.use and scene.view_layers[0].use
rolling = [o for o in layer.objects if o.type == 'MESH' and o.name != 'Cyclorama']
assert 35 < len(rolling) < len(mesh) / 2
assert all(o in mesh for o in rolling)
for label in ['Gearbox', 'Propeller shaft', '44  Block', 'Rear axle', 'Steering linkage', 'Silencer', 'Exhaust']:
    assert any(o.name.startswith(label) for o in rolling), label
assert len([o for o in rolling if 'axle' in o]) == 4
assert not any('hinge' in o and o['hinge'] for o in rolling)
assert not any(o.name.startswith(('Boot floor', 'Interior trim', 'Roof', 'Running gear')) for o in rolling)
rest = {ob:ob.matrix_world.copy() for ob in mesh}
stats = {}
cameras = {1:'A',37:'E',84:'F',95:'H',142:'D',194:'G',262:'A'}
for frame, camera in cameras.items():
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    assert scene.camera.name.startswith(camera), (frame, scene.camera.name)
    for hinge in hinges:
        angle = hinge['open_angle'] if frame in (84,95) or frame == 37 and hinge['id'] == 1 else 0.
        assert abs(hinge.rotation_euler[0 if hinge['id'] in (1,6) else 2] - angle) < 1e-5
    changed = sum(drift(rest[o],o.matrix_world) > 1e-5 for o in mesh)
    if frame in (1,142,262):
        assert changed == 0, ('Failed to reassemble',tag,frame,changed)
    if frame in (37,84,95):
        extra=2 if tag=='2104' and frame in (84,95) else 0
        expected=sum(len(o.children) for o in hinges if frame in (84,95) or o['id']==1)+extra
        assert changed==expected, (frame,changed,expected)
    if frame == 95:
        pivot=next(h for h in hinges if h['id']==6)
        assert any(o.name.startswith('Rear trim') for o in pivot.children)
        assert any(o.name.startswith('Rear screen') for o in pivot.children)==(tag=='2104')
        assert any(o.name.startswith('Rear plate') for o in pivot.children)==(tag=='2104')
        for o in mesh:
            if o.name.startswith(('Rear lamp','21  Rear','22  Stop','Spare wheel','Tool case')):
                assert drift(rest[o],o.matrix_world)<1e-5, o.name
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

if tag=='2104':
    housing=next(m for m in mesh if m.get('stay')=='barrels')
    rod=next(m for m in mesh if m.get('stay')=='rods')
    contact=bpy.data.objects['Lift support · upper']
    bottom=bpy.data.objects['Lift support · lower']
    first=bottom.matrix_world.translation.copy()
    last=contact.matrix_world.translation.copy()
    initial=(last-first).normalized()
    for t in [1,40,47,59,76,95,117,139,142,166,194,251,262]:
        scene.frame_set(t)
        bpy.context.view_layer.update()
        p=bottom.matrix_world.translation
        q=contact.matrix_world.translation
        assert .375<(q-p).length<.564, (t,p,q)
        assert (rod.matrix_world @ last-q).length<1.e-5
        assert (housing.matrix_world @ first-p).length<1.e-5
        for part in [rod,housing]:
            assert (part.matrix_world.to_3x3() @ initial-(q-p).normalized()).length<1.e-5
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
