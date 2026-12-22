"""Run from project root with Blender 5.x -b --factory-startup -P ..."""
import json
from pathlib import Path
import sys
import bpy

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
sys.dont_write_bytecode=True
from press import Jig, pack, save_panels, KINDS, service_shading
import coachwork
import engine_bay

ROOT=HERE.parent.parent
TMP=ROOT/'qa'/'coachwork'
LIB=ROOT/'garage'
TARGET=ROOT/'src'/'coachwork.bin'
SERVICE=ROOT/'src'/'service-bay.bin'
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
quick='--panels' in args
# Assemble a self-contained candidate without overwriting the garage.
if '--trial' in args:
    LIB=TMP/'trial'
    LIB.mkdir(parents=True,exist_ok=True)
    TARGET=LIB/'coachwork.bin'
    SERVICE=LIB/'service-bay.bin'


def create(tag,model,panels,service,lights):
    data=json.loads((TMP/(tag+'.json')).read_text(encoding='utf8'))
    scene=bpy.context.scene
    scene.name='Балтым · '+tag
    scene.unit_settings.system='METRIC'
    collection=bpy.data.collections.new('01  Coachwork · '+tag)
    scene.collection.children.link(collection)
    if quick:
        mats={key:bpy.data.materials.new(key) for key in KINDS}
    else:
        import studio
        mats=studio.materials(data,TMP)
    jig=Jig(data,collection,mats)
    objects=coachwork.build(jig)
    jig.parts.clear()
    jig.service=True
    engine_bay.build(jig)
    extras=jig.finish()
    bpy.context.view_layer.update()
    pack(objects,panels,model)
    if not lights:
        lights.append(service_shading(extras))
    pack(extras,service,model,lights[0])
    objects+=extras
    if not quick:
        studio.finish(data,scene,mats,objects,LIB,LIB if '--trial' in args else TMP,args)
    return objects


def run():
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError("Use headless Blender with factory startup, without an open file")
    panels,service,lights={},{},[]
    for n,tag in enumerate(['2105','2106','2104']):
        if any(a.isdigit() for a in args) and tag not in args:
            continue
        result=bpy.ops.wm.read_factory_settings(use_empty=True)
        assert 'FINISHED' in result
        bpy.context.preferences.filepaths.save_version=0
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        print('Build',tag,flush=True)
        create(tag,n,panels,service,lights)
    if not any(a.isdigit() for a in args):
        save_panels(panels,TARGET)
        save_panels(service,SERVICE,b'BAY1')


run()
