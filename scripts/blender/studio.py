"""Editable Blender assemblies and a neutral Cycles photo studio.
The only image map is the game's own numbers and vinyl. It is packed.
"""
import math
import bpy
import hardware
import assembly
from mathutils import Matrix, Vector
from press import assemble, rgb, zup


def new_node(mat, key, x, y):
    n=mat.node_tree.nodes.new('ShaderNode'+key)
    n.location=(x,y)
    return n


def mat_base(name, color, rough=.33, metal=0, coat=0):
    mat=bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes=True
    mat.diffuse_color=(*color,1.)
    bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value=(*color,1)
    bsdf.inputs['Metallic'].default_value=metal
    bsdf.inputs['Roughness'].default_value=rough
    bsdf.inputs['Coat Weight'].default_value=coat
    bsdf.inputs['Coat Roughness'].default_value=.094
    return mat,bsdf


def materials(data, tmp):
    art=bpy.data.images.load(str(tmp/(data['id']+'.png')))
    art.name='Балтым · '+data['id']+' · decal atlas'
    art.filepath_raw='//'+data['id']+'.png'
    blob=(tmp/(data['id']+'.png')).read_bytes()
    art.pack(data=blob,data_len=len(blob))
    paint=data['refColor']
    mats={}
    for kind,k,rough,metal,coat in [
            ('paint',.91,.251,.225,.67),('wrap',.92,.257,.18,.61),
            ('metal',.85,.179,.89,.09),('wheel',.73,.313,.28,.11),
            ('trim',.64,.51,.04,.02),('driver',.77,.47,.045,.03),
            ('glass',.38,.065,.16,.75),('decals',1,.34,.02,.19),
            ('beam',.86,.153,.28,.76),('emissive',.72,.18,.32,.83),
            ('brakes',.78,.24,.21,.77),('reversing',.67,.18,.17,.69)]:
        body=kind in ('paint','wrap')
        base=paint if body else rgb(0x263e52) if kind=='glass' else [k]*3
        name=data['id']+' · '+kind
        mat,bsdf=mat_base(name,base,rough,metal,coat)
        mats[kind]=mat
        link=mat.node_tree.links.new
        tint=new_node(mat,'VertexColor',-940,470)
        tint.layer_name='Tint'
        tint.label='Baked corner tint'
        value=tint.outputs['Color']
        if kind not in ('decals','glass'):
            mul=new_node(mat,'MixRGB',-685,460)
            mul.blend_type='MULTIPLY'
            mul.inputs[0].default_value=1.
            mul.inputs[2].default_value=(*base,1)
            mul.label='Body colour' if body else 'Finish'
            link(value,mul.inputs[1])
            value=mul.outputs[0]
        if kind in ('wrap','decals'):
            tex=new_node(mat,'TexImage',-707,191)
            tex.image=art
            tex.extension='CLIP'
            if kind=='wrap':
                mix=new_node(mat,'MixRGB',-334,480)
                link(tex.outputs['Alpha'],mix.inputs[0])
                link(value,mix.inputs[1])
                link(tex.outputs['Color'],mix.inputs[2])
                value=mix.outputs[0]
            else:
                link(tex.outputs['Alpha'],bsdf.inputs['Alpha'])
                value=tex.outputs['Color']
        if kind=='glass':
            # The windows in a driving sim are thin single panes, not solid
            # glass prisms. Preserve the reflection at glancing incidence.
            fres=new_node(mat,'LayerWeight',-570,-70)
            remap=new_node(mat,'MapRange',-316,-80)
            remap.inputs[3].default_value=.27
            remap.inputs[4].default_value=.89
            link(fres.outputs['Facing'],remap.inputs[0])
            link(remap.outputs[0],bsdf.inputs['Alpha'])
            bsdf.inputs['IOR'].default_value=1.48
        else:
            link(value,bsdf.inputs['Base Color'])
        if kind in ('beam','emissive','brakes','reversing'):
            coord=new_node(mat,'TexCoord',-1160,-110)
            sep=new_node(mat,'SeparateXYZ',-966,-116)
            link(coord.outputs['UV'],sep.inputs[0])
            wave=new_node(mat,'Math',-762,-130)
            wave.operation='MULTIPLY'
            wave.inputs[1].default_value=126. if kind=='beam' else 68.
            link(sep.outputs['X'],wave.inputs[0])
            rib=new_node(mat,'Math',-589,-135)
            rib.operation='SINE'
            link(wave.outputs[0],rib.inputs[0])
            bump=new_node(mat,'Bump',-348,-120)
            bump.inputs['Strength'].default_value=.23
            bump.inputs['Distance'].default_value=.00067
            link(rib.outputs[0],bump.inputs['Height'])
            link(bump.outputs[0],bsdf.inputs['Normal'])
        else:
            # Millimetre-scale roughness variation in pressed metal/rubber.
            uv=new_node(mat,'TexCoord',-991,-394)
            tex=new_node(mat,'TexNoise',-714,-441)
            tex.inputs['Scale'].default_value=160 if body else 80
            tex.inputs['Detail'].default_value=2
            link(uv.outputs['Object'],tex.inputs['Vector'])
            band=new_node(mat,'MapRange',-349,-445)
            band.inputs[3].default_value=rough*.8
            band.inputs[4].default_value=rough*1.22
            link(tex.outputs[0],band.inputs[0])
            link(band.outputs[0],bsdf.inputs['Roughness'])
    hardware.lights(mats,data['id']=='2106')
    return mats


def triples(arr,n=3):
    return list(zip(*[iter(arr)]*n))


def collect(name, scene):
    col=bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col


def bind_pilot(obj,g,p,tag):
    # assemble() welds shared corners. Recover the nearest surviving
    # index so that even seam vertices share the same hand influence.
    from mathutils.kdtree import KDTree
    lookup=KDTree(len(obj.data.vertices))
    for v in obj.data.vertices:
        lookup.insert(v.co,v.index)
    lookup.balance()
    names=['Helmet','Steering','Gloves']
    groups=[obj.vertex_groups.new(name=n) for n in names]
    for i,rig,weight in g['joints']:
        _,index,distance=lookup.find(zup(p[i]))
        if distance>.00005:
            raise ValueError('Unmapped joint in '+tag)
        groups[rig-1].add([index],weight,'REPLACE')


def chassis(data,scene,mats):
    """Assemble the chassis without coplanar duplicate decals. Geometry with
    moving centres (wheels and steering) remains independent and linked."""
    tag=data['id']
    cols={k:collect(lbl,scene) for k,lbl in [
        ('Chassis','02  Structure · '+tag),('Cabin','03  Greenhouse · '+tag),
        ('Fittings','04  Fittings · '+tag),('Wheel','05  Wheels · '+tag)]}
    built=[]
    wheel_parts={}
    for g in data['groups']:
        label,key=g['label'],g['key']
        p,faces=triples(g['p']),triples(g['idx'])
        uv=triples(g['uv'],2) if key in ['wrap','decals'] else None
        # Compact original indices before welding seams for editing.
        keep=sorted({i for tri in faces for i in tri})
        remap={a:i for i,a in enumerate(keep)}
        faces=[tuple(remap[i] for i in f) for f in faces]
        tint=triples(g['col'])
        obj=assemble(g.get('name',label)+' · '+key,[p[i] for i in keep],faces,
                     [uv[i] for i in keep] if uv else None,[tint[i] for i in keep],
                     mats[key],cols[label])
        obj['hinge']=g.get('hinge',0)
        if g.get('running'):
            obj['running']=True
        obj['interior']=g.get('interior',False)
        if g.get('travel'):
            obj['travel']=g['travel']
        if g.get('joints'):
            bind_pilot(obj,g,p,tag)
        if key!='wheel':
            built.append(obj)
            continue
        wheel_parts[g['name']]=obj
    for label,obj in wheel_parts.items():
        for i,axle in enumerate(data['axles']):
            for side in [-1,1]:
                w=obj if not i and side<0 else obj.copy()
                if w!=obj:
                    cols['Wheel'].objects.link(w)
                corner=('Front' if not i else 'Rear')+(' · L' if side<0 else ' · R')
                w.name=label+' · '+corner
                w['mount']=label
                w['corner']=corner
                built.append(w)
                if label!='Rim':
                    w.rotation_euler.x=math.pi if label=='Caliper' and (side<0)!=bool(i) else 0
                    continue
                w.location=(data['track'][i]*side,-axle,.299)
                w.rotation_euler=(Matrix.Rotation(-(.014 if i else .066)*side,3,'Y') @
                                  Matrix.Rotation(math.pi if side<0 else 0,3,'Z')).to_euler()
                w['axle']=i
                w['side']=side
                w['radius']=.298
    anchors={ob['corner']:ob for ob in built if 'axle' in ob}
    for ob in built:
        if 'corner' in ob and 'axle' not in ob:
            ob.parent=anchors[ob['corner']]
    built+=hardware.tread([o for o in built if 'axle' in o],mats)
    built.append(hardware.wipers(mats,cols['Cabin']))
    bpy.context.view_layer.update()
    for wheel in (o for o in built if 'axle' in o):
        # In the offline assembly even the projecting studs touch the floor.
        # The game instead draws tread and studs in a filtered tyre shader.
        low=min((m.matrix_world @ v.co).z for m in [wheel,*wheel.children] for v in m.data.vertices)
        wheel.location.z-=low
    return built


def look(obj,at):
    obj.rotation_euler=(Vector(at)-obj.location).to_track_quat('-Z','Y').to_euler()


def unwrap(objects):
    # Keep the actual printed artwork and lens coordinates. Give every other
    # panel a shared set of packed islands so it is ready for texture work.
    targets=[]
    seen=set()
    for ob in objects:
        ob.select_set(False)
        if not ob.data.uv_layers and ob.data not in seen:
            targets.append(ob)
            seen.add(ob.data)
    for ob in targets:
        ob.select_set(True)
    active=targets[0]
    bpy.context.view_layer.objects.active=active
    with bpy.context.temp_override(object=active,active_object=active,selected_objects=targets,
                                   selected_editable_objects=targets):
        assert 'FINISHED' in bpy.ops.object.mode_set(mode='EDIT')
        try:
            assert 'FINISHED' in bpy.ops.mesh.select_all(action='SELECT')
            assert 'FINISHED' in bpy.ops.uv.smart_project(angle_limit=math.radians(49),island_margin=.00165)
        finally:
            assert 'FINISHED' in bpy.ops.object.mode_set(mode='OBJECT')
    # Repair vanishing slivers in the UV projection of thin stamped edges.
    for ob in targets:
        m=ob.data
        if not m.uv_layers:
            raise RuntimeError('Missing UVs on '+ob.name)
        uv=m.uv_layers.active.uv
        for face in m.polygons:
            pts=[uv[i].vector.copy() for i in face.loop_indices]
            a=sum(u.x*v.y-v.x*u.y for u,v in zip(pts,pts[1:]+pts[:1]))
            if abs(a)>1e-11:
                continue
            centre=sum(pts,Vector((0,0)))/len(pts)
            step=math.tau/len(pts)
            for j,i in enumerate(face.loop_indices):
                uv[i].vector=centre+Vector((math.cos(step*j),math.sin(step*j)))*.00002


def camera(col,name,at,focus,mm):
    lens=bpy.data.cameras.new(name)
    lens.lens=mm
    obj=bpy.data.objects.new(name,lens)
    col.objects.link(obj)
    obj.location=at
    look(obj,focus)
    return obj


def area(col,name,at,focus,width,height,power,color):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=power
    light.shape='RECTANGLE'
    light.size=width
    light.size_y=height
    light.color=color
    obj=bpy.data.objects.new(name,light)
    col.objects.link(obj)
    obj.location=at
    look(obj,focus)
    return obj


def setup(scene,final=False):
    scene.render.engine='CYCLES'
    scene.cycles.samples=160 if final else 24
    scene.cycles.use_adaptive_sampling=True
    scene.cycles.adaptive_threshold=.009 if final else .049
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=6
    scene.cycles.transparent_max_bounces=9
    scene.cycles.sample_clamp_indirect=6
    scene.render.resolution_x=1920 if final else 1040
    scene.render.resolution_y=1080 if final else 585
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.render.use_stamp=False
    scene.render.film_transparent=False


def use_gpu(scene):
    prefs=bpy.context.preferences.addons['cycles'].preferences
    for backend in ['OPTIX','CUDA','HIP','METAL']:
        try:
            prefs.compute_device_type=backend
            prefs.refresh_devices()
            if not any(d.type==backend for d in prefs.devices):
                continue
            for d in prefs.devices:
                d.use=d.type==backend
            scene.cycles.device='GPU'
            print('Cycles:',backend,flush=True)
            return
        except (RuntimeError,TypeError):
            pass
    scene.cycles.device='CPU'


def studio_light(scene):
    col=collect('06  Studio · Cycles',scene)
    scene.world=bpy.data.worlds.new('Polar studio')
    scene.world.color=(.025,.038,.061)
    floor=bpy.data.meshes.new('Continuous floor')
    # Sweep up continuously behind the rear view as well as along the
    # long side. The previous set ended abruptly in the luggage camera.
    pts=[(-14,0),(4.5,0),(5.5,.057),(6.4,.36),(7.1,1.1),(7.45,2),(7.5,3),(7.55,11)]
    run=[(-36,0),(5.5,0),(7.3,0),(8.4,.11),(9.22,.45),(9.89,1.14),(10.27,2),(10.34,3),(10.38,11)]
    n=len(run)
    faces=[(k,k+n,k+n+1,k+1) for k in range(n*(len(pts)-1)) if k%n<n-1]
    floor.from_pydata([(x,y,a+b) for x,a in pts for y,b in run],[],faces)
    bg=bpy.data.objects.new('Cyclorama',floor)
    col.objects.link(bg)
    mat,_=mat_base('Cyclorama · slate',(.047,.064,.095),.338,.24)
    floor.materials.append(mat)
    floor.polygons.foreach_set('use_smooth',[True]*len(floor.polygons))
    focus=(0,-.22,.74)
    area(col,'Key · linen',(-3,2.55,4.6),focus,5.7,2.4,745,(1,.893,.792))
    area(col,'Rim · ice',(1.65,-4.18,3.68),focus,5,.62,893,(.59,.74,1))
    area(col,'Chrome strip',(-3.7,-1.5,2.6),focus,.42,4.6,196,(.61,.8,1))
    area(col,'Cove wash',(2.85,.22,3.865),(6.5,-2,1.18),5,3,802,(.52,.71,1))
    area(col,'Front edge',(2.82,4.65,1.8),focus,2.8,.47,224,(1,.699,.456))
    primary=camera(col,'A  Front 3/4',(-5.79,4.99,2.24),(0,-.115,.685),53)
    camera(col,'B  Rear 3/4',(-5.66,-5.55,1.86),(0,-.348,.695),52)
    camera(col,'C  Optics',(-1.67,3.58,1.005),(-.272,1.589,.644),53)
    camera(col,'D  Assembly',(-5.84,5.63,3.27),(0,-.038,.756),53)
    camera(col,'E  Bay',(-1.212,.456,2.54),(0,1.142,.764),45)
    camera(col,'F  Doors',(-3.62,-1.228,1.45),(-.58,-.14,.786),51)
    camera(col,'G  Exploded',(-7.95,5.95,5.077),(0,-.114,.805),47)
    wagon=scene['model']=='2104'
    rear=(-.589,-5.127,1.437) if wagon else (.726,-4.642,2.838)
    camera(col,'H  Luggage',rear,(0,-1.913,.911 if wagon else .841),31 if wagon else 36)
    camera(col,'I  Rolling chassis',(-4.366,2.813,2.868),(.061,-.072,.16),49)
    scene.camera=primary
    return col


def frame_view(scene, objects):
    for ob in bpy.context.view_layer.objects:
        ob.select_set(False)
    bpy.context.view_layer.objects.active=objects[0]
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                view=area.spaces.active
                view.overlay.show_overlays=False
                view.clip_start=.01
                view.lens=48
                view.shading.color_type='MATERIAL'
                view.shading.show_cavity=True
                view.region_3d.view_distance=6.3
                view.region_3d.view_location=(0,-.215,.72)
                view.region_3d.view_rotation=scene.camera.rotation_euler.to_quaternion()


def render(scene,path):
    scene.render.filepath=str(path)
    result=bpy.ops.render.render(write_still=True)
    assert 'FINISHED' in result


def cutaway(scene,enabled):
    for layer in scene.view_layers:
        layer.use=(layer.name=='Шасси')==enabled


def finish(data,scene,mats,objects,lib,tmp,args):
    rest=chassis(data,scene,mats)
    objects+=rest
    bpy.context.view_layer.update()
    unwrap(objects)
    scene['model']=data['id']
    scene['axle_spacing']=2.424
    scene['source']='Baltym Drift · Blender / Three.js'
    setup(scene,'--final' in args)
    studio_light(scene)
    assembly.rig(scene,data,objects)
    assembly.spread(scene,data)
    assembly.camera_cuts(scene)
    assembly.chassis_layer(scene)
    bpy.context.view_layer.update()
    frame_view(scene,objects)
    lib.mkdir(exist_ok=True)
    path=lib/('VAZ-'+data['id']+'.blend')
    scene.render.filepath='//'+data['id']+'-studio.png'
    result=bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True,relative_remap=False)
    assert 'FINISHED' in result
    if '--render' in args:
        # The individual stills use all nine cameras, independent of cuts.
        for marker in scene.timeline_markers:
            marker.camera=None
        use_gpu(scene)
        angles=['A','B','C'] if '--angles' in args else ['A']
        if '--open' in args:
            angles=angles+['D','E','F'] if '--angles' in args else ['D','E','F']
        if '--parts' in args:
            angles=angles+['G'] if '--angles' in args or '--open' in args else ['G']
        if '--boot' in args:
            angles=angles+['H'] if any(arg in args for arg in ('--angles','--open','--parts')) else ['H']
        if '--chassis' in args:
            angles=angles+['I'] if any(arg in args for arg in ('--angles','--open','--parts','--boot')) else ['I']
        scene.render.use_persistent_data=True
        for index in angles:
            cutaway(scene,index=='I')
            scene.frame_set(194 if index=='G' else 95 if index=='H' else 84 if index in 'DF' else 37 if index=='E' else 1)
            scene.camera=next(o for o in scene.objects if o.type=='CAMERA' and o.name[0]==index)
            render(scene,tmp/(data['id']+'-'+index+'.png'))
