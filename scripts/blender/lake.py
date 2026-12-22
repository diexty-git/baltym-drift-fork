"""Create the independent, portable Cycles take from the editable 2105.

    node scripts/blender/slip.mjs
    blender -b garage/VAZ-2105.blend -P scripts/blender/lake.py -- --frames 1 75 150
"""
from pathlib import Path
from math import radians
import sys, json, argparse
import bpy

ROOT=Path(__file__).resolve().parents[2]
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).parent))
import motion,studio,ice,shore,spray


def dusk(scene,root,shell):
    col=studio.collect('09  Floodlights · December',scene)
    sky=scene.world=bpy.data.worlds.new('Sundown · winter lake')
    if not sky.node_tree:
        sky.use_nodes=True
    bg=next(n for n in sky.node_tree.nodes if n.type=='BACKGROUND')
    tree=sky.node_tree
    path=ROOT/'public/lake.webp'
    art=bpy.data.images.load(str(path))
    art.filepath_raw='//lake.webp'
    blob=path.read_bytes()
    art.pack(data=blob,data_len=len(blob))
    env=studio.new_node(sky,'TexEnvironment',-780,180)
    env.image=art
    tone=studio.new_node(sky,'MixRGB',-452,160)
    tone.blend_type='MULTIPLY'
    tone.inputs[0].default_value=1
    tone.inputs[2].default_value=(.258,.451,.792,1)
    tree.links.new(env.outputs['Color'],tone.inputs[1])
    tree.links.new(tone.outputs[0],bg.inputs[0])
    bg.inputs[1].default_value=1.03
    def rig(name,loc,dims,energy,color,to=(0,0,.66)):
        lamp=studio.area(col,name,loc,to,*dims,energy,color)
        lamp.parent=root
        return lamp
    rig('Window · west',(-5.4,2.7,6),(6.2,4.7),478,(1,.785,.681))
    rig('Tree line glint',(4.2,-3.7,4.69),(3.84,1.36),621,(.5,.718,1))
    rig('Sky strip',(-1.9,-4.9,3.11),(4.19,1.3),254,(.781,.863,1))
    rig('Cloud break',(.52,4.4,3.46),(3.4,1.84),165,(.557,.735,1))
    fill=studio.area(col,'Dashboard · amber',(-.21,.417,1.018),(-.345,.031,1.123),
                     .23,.084,1.47,(1,.628,.312))
    fill.parent=shell
    for side in [-1,1]:
        lamp=bpy.data.lights.new('Halogen','SPOT')
        lamp.energy=168
        lamp.color=(1,.746,.394)
        lamp.shadow_soft_size=.108
        lamp.spot_size=radians(45)
        lamp.spot_blend=.79
        obj=bpy.data.objects.new('Lensed beam',lamp)
        obj.parent=shell
        col.objects.link(obj)
        obj.location=(side*.511,1.92,.649)
        studio.look(obj,(side*1.16,6.36,.02))
        lamp=studio.area(col,'Rear marker',(side*.515,-2.325,.664),(side*.555,-3.25,.167),
                         .34,.123,4.73,(1,.021,.01))
        lamp.parent=shell
    for kind,power in [('beam',3.61),('brakes',1.81),('emissive',.344)]:
        mat=bpy.data.materials.get('2105 · '+kind)
        p=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        p.inputs['Emission Strength'].default_value=power
    return col


def bloom(scene):
    scene.view_layers[0].use_pass_mist=True
    mist=scene.world.mist_settings
    mist.start=16.
    mist.depth=92.
    mist.falloff='LINEAR'
    graph=bpy.data.node_groups.new('Bloom · cold air','CompositorNodeTree')
    scene.compositing_node_group=graph
    graph.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    layers=graph.nodes.new('CompositorNodeRLayers')
    glare=graph.nodes.new('CompositorNodeGlare')
    out=graph.nodes.new('NodeGroupOutput')
    glare.inputs['Type'].default_value='Fog Glow'
    glare.inputs['Quality'].default_value='High'
    glare.inputs['Threshold'].default_value=1.53
    glare.inputs['Strength'].default_value=.69
    glare.inputs['Size'].default_value=.27
    glare.inputs['Smoothness'].default_value=.44
    layers.location=(-848,70)
    air=graph.nodes.new('ShaderNodeMath')
    air.operation='MULTIPLY'
    air.inputs[1].default_value=.375
    air.location=(-596,270)
    haze=graph.nodes.new('ShaderNodeMix')
    haze.data_type='RGBA'
    haze.inputs[7].default_value=(.131,.207,.319,1)
    haze.location=(-304,70)
    glare.location=(0,70)
    out.location=(320,70)
    graph.links.new(layers.outputs['Mist'],air.inputs[0])
    graph.links.new(air.outputs[0],haze.inputs[0])
    graph.links.new(layers.outputs['Image'],haze.inputs[6])
    graph.links.new(haze.outputs[2],glare.inputs['Image'])
    graph.links.new(glare.outputs['Image'],out.inputs[0])


def soundtrack(scene,tmp):
    path=tmp/'engine.wav'
    if not path.is_file():
        raise RuntimeError('Run node scripts/blender/engine.mjs first')
    # A sound strip retains its own source directory, separate from Sound.
    # Work in the audio folder first so both names become portable // paths.
    saved=bpy.ops.wm.save_as_mainfile(filepath=str(tmp/'mix.blend'),compress=True,
                                     relative_remap=False)
    assert 'FINISHED' in saved
    editor=scene.sequence_editor_create()
    seq=editor.strips.new_sound('VAZ · 4 cylinders / ice',str(path),1,1)
    assert seq.duration==scene.frame_end and seq.sound.channels=='STEREO'
    seq.sound.pack()
    bpy.ops.file.make_paths_relative()
    assert seq.sound.packed_file.size==path.stat().st_size
    assert seq.sound.filepath=='//engine.wav'
    scene.render.use_sequencer=False
    scene.sync_mode='AUDIO_SYNC'
    scene.use_audio_scrub=True


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--frames',nargs='+',type=int,default=[])
    parser.add_argument('--film',action='store_true')
    parser.add_argument('--save',action='store_true')
    parser.add_argument('--sound',action='store_true')
    parser.add_argument('--final',action='store_true')
    parser.add_argument('--samples',type=int,default=0)
    parser.add_argument('--start',type=int,default=1)
    parser.add_argument('--end',type=int,default=150)
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    tmp=ROOT/'qa/coachwork'
    take=json.loads((tmp/'slide.json').read_text())
    scene=bpy.context.scene
    if scene.get('model')!='2105' or 'Track' in scene.objects:
        raise ValueError('Use garage/VAZ-2105.blend as the source')
    prefs=bpy.context.preferences.filepaths
    prefs.save_version=0
    prefs.file_preview_type='NONE'
    studio.setup(scene,args.final)
    scene.name='Балтым · 66'
    root,shell,cam=motion.attach(scene,take)
    ground=ice.surface(scene)
    ice.ribbons(ground,take)
    lighting=dusk(scene,root,shell)
    shore.forest(scene)
    shore.practicals(lighting)
    spray.emit(scene,take)
    spray.flurries(scene)
    bloom(scene)
    scene.frame_set(1)
    scene.render.filepath='//frames/66-'
    scene.render.use_persistent_data=True
    scene.render.image_settings.compression=15
    if not args.final:
        scene.render.resolution_x=1280 if args.film or args.save else 960
        scene.render.resolution_y=720 if args.film or args.save else 540
        scene.cycles.samples=56 if args.film or args.save else 16
        scene.cycles.adaptive_threshold=.023 if args.film or args.save else .067
    if args.samples:
        scene.cycles.samples=args.samples
    if args.save:
        for screen in bpy.data.screens:
            for area in screen.areas:
                if area.type=='VIEW_3D':
                    view=area.spaces.active
                    view.region_3d.view_perspective='CAMERA'
                    view.region_3d.view_camera_zoom=11
                    view.clip_end=500
        if args.sound:
            soundtrack(scene,tmp)
        saved=bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'garage/Baltym-66.blend'),
                                         compress=True,relative_remap=False)
        assert 'FINISHED' in saved
    if args.frames or args.film:
        studio.use_gpu(scene)
        if args.film:
            (tmp/'film').mkdir(exist_ok=True)
        for f in (range(args.start,args.end+1) if args.film else args.frames):
            scene.frame_set(f)
            name=f'film/{f:04d}.png' if args.film else f'lake-{f:03d}.png'
            studio.render(scene,tmp/name)
            print('Frame',f,'ready.',flush=True)


if __name__=='__main__':
    main()
