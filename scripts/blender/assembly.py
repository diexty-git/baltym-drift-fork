"""Editable subassemblies with six pivots, no destructive join or rig bake."""
from mathutils import Matrix, Vector
import bpy
from press import zup


def lift_supports(pivot, data, objects, col):
    """Track the two ball ends without stretching or baking any meshes.
    A rotation-only follower leaves the stays closed when the lid lifts
    out of its mounts on the exploded view.
    """
    def empty(name,at=(0,0,0)):
        node=bpy.data.objects.new(name,None)
        node.location=at
        node.empty_display_size=.035
        node.empty_display_type='PLAIN_AXES'
        col.objects.link(node)
        return node

    swing=empty('Lift support · hinge',pivot.location)
    swing.constraints.new('COPY_ROTATION').target=pivot
    foot=empty('Lift support · lower',zup(data['lower']))
    head=empty('Lift support · upper',Vector(zup(data['upper']))-swing.location)
    head.parent=swing
    for line,base,tip,axis in [('barrels',foot,head,'TRACK_Z'),('rods',head,foot,'TRACK_NEGATIVE_Z')]:
        follow=empty('Lift support · '+line)
        follow.constraints.new('COPY_LOCATION').target=base
        aim=follow.constraints.new('DAMPED_TRACK')
        aim.target=tip
        aim.track_axis=axis
        bpy.context.view_layer.update()
        ob=next(ob for ob in objects if ob.name.startswith(data[line]))
        ob.parent=follow
        ob.matrix_parent_inverse=follow.matrix_world.inverted()
        ob['stay']=line

def rig(scene, data, objects):
    def group(name, parent=None):
        col=bpy.data.collections.new(name)
        (parent or scene.collection).children.link(col)
        return col

    def move(ob,target):
        for col in list(ob.users_collection):
            col.objects.unlink(ob)
        target.objects.link(ob)

    details=group('07  Engine compartment')
    service={
        'body':group('7.1  Inner wings and bulkhead',details),
        'engine':group('7.2  Powertrain',details),
        'electric':group('7.3  Ignition and electrics',details),
        'cooling':group('7.4  Cooling and hydraulics',details)
    }
    doors=group('08  Openings · frame 1 closed  /  84 open')
    cabin=group('09  Cabin furnishing')
    running=group('10  Suspension and transmission')
    cargo=group('11  Luggage compartment')
    pivots={}
    for i,hinge in enumerate(data['hinges']):
        if not hinge:
            continue
        name=hinge['name']
        col=group('8.'+str(i)+'  '+name,doors)
        pivot=bpy.data.objects.new('Pivot · '+name,None)
        col.objects.link(pivot)
        pivot.empty_display_type='ARROWS'
        pivot.empty_display_size=.115
        pivot.location=zup(hinge['at'])
        pivot['id']=i
        pivot['open_angle']=hinge['angle']
        pivot.lock_location=(True,)*3
        pivot.lock_scale=(True,)*3
        axis=0 if hinge['axis']=='x' else 2
        pivot.lock_rotation=tuple(j!=axis for j in range(3))
        pivots[i]=(pivot,col)
        keys=[(1,0),(37,1),(106,1),(142,0)] if i==1 else [(1,0),(37,0),(77,1),(106,1),(142,0)]
        for frame,t in keys:
            pivot.rotation_euler[axis]=t*hinge['angle']
            pivot.keyframe_insert(data_path='rotation_euler',index=axis,frame=frame,group='Opening')
    for ob in objects:
        joint=ob.get('hinge',0)
        if joint:
            pivot,col=pivots[joint]
            move(ob,col)
            ob.parent=pivot
            ob.matrix_parent_inverse=Matrix.Translation(-pivot.location)
        elif ob.get('service'):
            index=int(ob.name[:2])
            key='engine' if index in data['engineParts'] else 'body' if index<44 or index>=62 else 'electric' if index<56 else 'cooling'
            move(ob,service[key])
        elif ob.get('running'):
            move(ob,running)
        elif ob.name.startswith(('Boot floor','Boot gutters','Spare wheel','Tool case','Wheel brace','Recovery strap','Tailgate reveal','Tailgate strut','Rear seat catches')):
            move(ob,cargo)
        elif ob.get('interior'):
            move(ob,cabin)
    scene.frame_start=1
    scene.frame_end=142
    scene.render.fps=30
    for name,t in [('Closed',1),('Engine',37),('Doors',47),('Open',84),('Boot',95),('Return',106),('Closed',142)]:
        scene.timeline_markers.new(name,frame=t)
    scene.frame_set(1)
    bpy.context.view_layer.update()
    if data.get('stays'):
        lift_supports(pivots[6][0],data['stays'],objects,group('11.1  Gas springs',cargo))
    scene['hinges']=len(pivots)
    scene['inspection']='01 closed  /  37 bonnet  /  84 all doors  /  95 boot  /  142 closed'

def chassis_layer(scene):
    """A second view of the same joints and wheel instances. Keep it out
    of the full-car render and normal animation until explicitly selected."""
    layer=scene.view_layers.new('Шасси')
    layer.use=False
    for item in layer.layer_collection.children:
        if item.name.startswith('07 '):
            for child in item.children:
                child.exclude=not child.name.startswith('7.2 ')
        elif not item.name.startswith(('05 ','06 ','10 ')):
            item.exclude=True
    return layer


def spread(scene,data):
    """Share every translation and its release phase with the game.
    Parents move the lamps, glass, markings and brake parts as assemblies.
    """
    def position(obj):
        if 'open_angle' in obj:
            return data['hinges'][obj['id']]['travel']
        if 'axle' in obj:
            x,y,z,t=data['axleTravel'][obj['axle']]
            return [x*obj['side'],y,z,t]
        if obj.get('mount') in ('Rotor','Caliper'):
            # Linked wheel meshes travel in rim space. Cancel only the
            # explosion translation for parts fixed to the upright.
            p=obj.parent
            x,y,z,t=data['axleTravel'][p['axle']]
            v=p.matrix_local.to_3x3().inverted() @ Vector(zup([-x*p['side'],-y,-z]))
            return [v.x,v.z,-v.y,t]
        if obj.parent or obj.type!='MESH':
            return None
        if 'travel' in obj:
            return obj['travel']
        if obj.name.startswith('Wipers'):
            return data['layout'][3]
        if obj.name[:2].isdigit():
            return data['layout'][int(obj.name[:2])]
        return None

    scene.frame_end=262
    for ob in list(scene.objects):
        delta=position(ob)
        if delta is None:
            continue
        start=round(delta[3]*49)
        ob['assembly_travel']=zup(delta[:3])
        for f,t in [(145+start,0),(179+start,1),(228-start,1),(262-start,0)]:
            ob.delta_location=tuple(x*t for x in ob['assembly_travel'])
            ob.keyframe_insert(data_path='delta_location',frame=f,group='Parts')
    for name,t in [('Dismantle',145),('Exploded assembly',194),('Assemble',213),('Complete',262)]:
        scene.timeline_markers.new(name,frame=t)
    scene.frame_set(1)
    bpy.context.view_layer.update()
    scene['inspection']+='  /  194 exploded  /  262 assembled'


def camera_cuts(scene):
    """Use the wider camera for the exploded view when playing the file."""
    cameras={ob.name[0]:ob for ob in scene.objects if ob.type=='CAMERA'}
    sequence={1:'A',37:'E',47:'D',84:'F',95:'H',106:'D',145:'G',262:'A'}
    for marker in scene.timeline_markers:
        if marker.frame in sequence:
            marker.camera=cameras[sequence[marker.frame]]
    scene.frame_set(1)
