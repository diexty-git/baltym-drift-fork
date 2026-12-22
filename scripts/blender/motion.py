"""Reconstruct a 120 Hz Baltym lap in Blender at real scale. Nothing is
integrated twice: the same chassis offset and sprung pose drive all views.
"""
from math import pi,cos,sin
from mathutils import Matrix, Vector
import bpy
import json
from pathlib import Path
from studio import assemble, collect, camera, triples, bind_pilot


def empty(col,name,parent=None):
    o=bpy.data.objects.new(name,None)
    col.objects.link(o)
    o.empty_display_size=.165
    o.parent=parent
    return o


def key(o,f,**values):
    for name,value in values.items():
        setattr(o,name,value)
        if not o.keyframe_insert(data_path=name,frame=f,group=o.name):
            raise RuntimeError('Cannot key '+o.name+'.'+name)


def location(s,x,y,z):
    c=cos(s['yaw'])
    h=sin(s['yaw'])
    return Vector((s['x']+c*x+h*y,-s['z']-h*x+c*y,z))


def attach(scene,take):
    studio=next(c for c in scene.collection.children if c.name.startswith('06  '))
    studio.hide_render=True
    studio.hide_viewport=True
    meshes=[o for o in scene.objects if o.type=='MESH' and o.name!='Cyclorama' and not o.parent]
    col=collect('07  Motion · 30 fps',scene)
    root=empty(col,'Track')
    chassis=empty(col,'Chassis',root)
    chassis.location.y=-take['offset']
    shell=empty(col,'Suspension',chassis)
    shell.rotation_mode='QUATERNION'
    wheels=[]
    if scene.get('hinges'):
        scene.timeline_markers.clear()
        scene.frame_set(1)
        # Lock the workshop hinges for the driving take. Leave the source
        # library untouched, as this scene is written to a separate file.
        for part in [ob for ob in scene.objects if 'assembly_travel' in ob]:
            part.animation_data_clear()
            part.delta_location=(0,0,0)
        for pivot in [ob for ob in scene.objects if 'open_angle' in ob]:
            pivot.animation_data_clear()
            pivot.rotation_euler=(0,0,0)
            pivot.parent=shell
        for obj in meshes:
            if obj.name.startswith('Steering wheel ·'):
                obj.hide_render=True
        path=Path(__file__).resolve().parents[2]/'qa'/'coachwork'/'pilot.json'
        g=json.loads(path.read_text(encoding='utf8'))
        pts=triples(g['p'])
        pilot=assemble('Pilot · 66',pts,triples(g['idx']),None,triples(g['col']),
                       bpy.data.materials['2105 · trim'],col)
        bind_pilot(pilot,g,pts,'2105')
        meshes.append(pilot)
    for obj in meshes:
        if 'axle' not in obj:
            obj.parent=shell
            continue
        steer=empty(col,'Alignment · '+obj.name,chassis)
        steer.location=obj.location
        steer.rotation_mode='QUATERNION'
        spin=empty(col,'Spin · '+obj.name,steer)
        obj.location=(0,0,0)
        obj.rotation_euler=(0,0,pi if obj['side']<0 else 0)
        obj.parent=spin
        for part in list(obj.children):
            if part.get('mount')=='Caliper':
                relative=obj.matrix_basis @ part.matrix_basis
                part.parent=steer
                part.matrix_basis=relative
        wheels.append((steer,spin,obj['axle'],obj['side']))
    if len(wheels)!=4:
        raise RuntimeError('Missing wheel')
    pilot=next(o for o in meshes if o.vertex_groups.get('Helmet'))
    hubs=[]
    for index,name in enumerate(['Helmet','Steering','Gloves']):
        hub=empty(col,name,shell)
        hub.location=(-.344,.025,1.12) if not index else (-.348,.225,.93)
        hub.rotation_mode='QUATERNION'
        bpy.context.view_layer.update()
        joint=pilot.modifiers.new(name,'HOOK')
        joint.object=hub
        joint.vertex_group=name
        joint.falloff_type='NONE'
        joint.matrix_inverse=hub.matrix_world.inverted() @ pilot.matrix_world
        hubs.append(hub)
    bpy.context.preferences.edit.keyframe_new_interpolation_type='LINEAR'
    scene.frame_start=1
    scene.frame_end=take['frames']
    scene.render.fps=take['fps']
    scene.render.fps_base=1.
    cam=camera(col,'Балтым · On the ice',(-5.88,4.24,1.035),(0,-.134,.71),46)
    cam.rotation_mode='QUATERNION'
    anchor=empty(col,'Focus · door')
    cam.data.dof.use_dof=True
    cam.data.dof.focus_object=anchor
    cam.data.dof.aperture_fstop=2.91
    cam.data.dof.aperture_blades=8
    scene.camera=cam
    rotations={}
    def qkey(o,frame,q):
        if o.name in rotations and q.dot(rotations[o.name])<0:
            q.negate()
        key(o,frame,rotation_quaternion=q)
        rotations[o.name]=q.copy()

    for s in take['records']:
        f=s['frame']
        key(root,f,location=(s['x'],-s['z'],0),rotation_euler=(0,0,-s['yaw']))
        key(shell,f,location=(0,0,s['y']))
        q=(Matrix.Rotation(s['pitch'],3,'X') @ Matrix.Rotation(-s['roll'],3,'Y')).to_quaternion()
        qkey(shell,f,q)
        lock=-s['left']-s['right']
        turns=[min(.59,max(-.59,s['slip']*.53+lock*.087)),lock*2.27,
               min(.91,max(-.91,lock*.606))]
        for i,(hub,turn) in enumerate(zip(hubs,turns)):
            axis=Vector((0,-1,.38)).normalized() if i else Vector((0,0,1))
            qkey(hub,f,Matrix.Rotation(turn,3,axis).to_quaternion())
        for steer,spin,axle,side in wheels:
            angle=0 if axle else s['left' if side<0 else 'right']
            camber=-side*(.014 if axle else .066)
            qkey(steer,f,(Matrix.Rotation(-angle,3,'Z') @ Matrix.Rotation(camber,3,'Y')).to_quaternion())
            # The unwrapped angle retains more than half a turn per frame.
            key(spin,f,rotation_euler=(s['rear' if axle else 'front'],0,0))
        # Smooth camera truck. Widen toward the rear as the car catches
        # the slide. The path always stays on the driver's side of the car.
        shot=s['camera']
        arc,dist=shot['arc'],shot['distance']
        pos=location(s,-dist*sin(arc),dist*cos(arc),shot['height'])
        focus=location(s,-.46,-.112,.718)
        aim=location(s,-.046,shot['aim'],shot['level'])
        key(anchor,f,location=focus)
        key(cam,f,location=pos)
        qkey(cam,f,(aim-pos).to_track_quat('-Z','Y'))
    for obj in col.objects:
        if obj.animation_data and obj.animation_data.action:
            action=obj.animation_data.action
            action.name='Slide 66 · '+obj.name
            action.use_fake_user=True
    scene.frame_set(1)
    scene.render.use_motion_blur=True
    scene.render.motion_blur_shutter=.22
    scene.timeline_markers.new('Entry · 54 km/h',frame=1)
    scene.timeline_markers.new('Countersteer',frame=42)
    scene.timeline_markers.new('Side pass',frame=74)
    scene.timeline_markers.new('Exit',frame=121)
    return root,shell,cam
