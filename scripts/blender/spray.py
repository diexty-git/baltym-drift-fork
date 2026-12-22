"""Rear-wheel spray in three dimensions. No cached particles or images.
Clumps travel on ballistic arcs. The finer powder disperses in turbulent
volumes that linger above the point of emission.
"""
from math import sin,cos,tau,exp
from random import Random
import bpy,bmesh
from mathutils import Vector
from studio import mat_base, new_node, collect
from motion import location,key
from press import ramp
from shore import mesh_object


def plume(kind,amount):
    mesh=bpy.data.meshes.new(kind)
    bm=bmesh.new()
    bmesh.ops.create_icosphere(bm,subdivisions=3,radius=1)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
    mat,surface=mat_base(kind,(.813,.892,.979),.78)
    mesh.materials.append(mat)
    surface.inputs['IOR'].default_value=1.064
    surface.inputs['Emission Color'].default_value=(.15,.224,.313,1)
    surface.inputs['Emission Strength'].default_value=.707
    link=mat.node_tree.links.new
    coord=new_node(mat,'TexCoord',-1490,99)
    turb=new_node(mat,'TexNoise',-1170,96)
    turb.inputs['Scale'].default_value=4.31
    turb.inputs['Detail'].default_value=4.75
    turb.inputs['Roughness'].default_value=.651
    turb.inputs['Distortion'].default_value=.432
    link(coord.outputs['Generated'],turb.inputs[0])
    gaps=new_node(mat,'MapRange',-894,70)
    gaps.inputs[1].default_value=.334
    gaps.inputs[2].default_value=.729
    gaps.inputs[4].default_value=amount*.458
    link(turb.outputs['Fac'],gaps.inputs[0])
    # Two thin scattering layers per cloud. Path length vanishes smoothly
    # at the silhouette. No screen-aligned sprites or footage are used.
    normal=new_node(mat,'NewGeometry',-1196,566)
    path=new_node(mat,'VectorMath',-915,514)
    path.operation='DOT_PRODUCT'
    link(normal.outputs['Normal'],path.inputs[0])
    link(normal.outputs['Incoming'],path.inputs[1])
    core=new_node(mat,'Math',-633,456)
    core.operation='POWER'
    core.inputs[1].default_value=2.72
    link(path.outputs['Value'],core.inputs[0])
    density=new_node(mat,'Math',-390,247)
    density.operation='MULTIPLY'
    link(core.outputs[0],density.inputs[0])
    link(gaps.outputs[0],density.inputs[1])
    link(density.outputs[0],surface.inputs['Alpha'])
    return mesh


def crystals(rng,mat,i):
    mesh=bpy.data.meshes.new('Crystal cluster %02d'%i)
    vertices=[]
    faces=[]
    for _ in range(116):
        p=Vector((rng.uniform(-1,1),rng.uniform(-1,1),rng.uniform(-1,1)))
        if p.length>1:
            p.normalize()
        p*=rng.uniform(.37,1.)
        width=rng.uniform(.0021,.0124)
        j=len(vertices)
        vertices.extend(p+width*Vector(c) for c in [(-.57,-.63,-.56),(.66,-.47,-.48),
                                                    (.02,.66,-.29),(-.07,.12,1.51)])
        faces.extend([(j+2,j+1,j),(j,j+1,j+3),(j+1,j+2,j+3),(j+2,j,j+3)])
    mesh.from_pydata(vertices,[],faces)
    mesh.materials.append(mat)
    return mesh


def emit(scene,take):
    rng=Random(212)
    col=collect('11  Tyres · thrown snow',scene)
    mat,p=mat_base('Granules',(.861,.93,1),.392)
    p.inputs['Emission Color'].default_value=(.234,.353,.518,1)
    p.inputs['Emission Strength'].default_value=.45
    spray=[crystals(rng,mat,i) for i in range(7)]
    peak=plume('Powder · over the ice',1.39)
    vapour=plume('Vapour · muffler',.63)
    scene.cycles.transparent_max_bounces=24
    for i,s in enumerate(take['records'][:-1]):
        f=s['frame']
        if f < -43 or f>take['frames']+1:
            continue
        to=take['records'][i+1]
        momentum=Vector((to['x']-s['x'],s['z']-to['z'],0))*take['fps']
        rear=Vector((-sin(s['yaw']),-cos(s['yaw']),0))
        width=Vector((cos(s['yaw']),-sin(s['yaw']),0))
        centre=location(s,0,-1.366-take['offset'],.052)
        slip=ramp(.016,.66,abs(s['slip']))
        demand=.34+.47*slip+.19*s['throttle']
        if f%2:
            side=-1 if f%4==1 else 1
            base=centre+width*.718*side
            impulse=momentum*.52+rear*rng.uniform(3.1,6.69)+width*side*rng.uniform(.49,2.24)
            impulse.z=rng.uniform(1.94,3.88)*demand
            obj=mesh_object(col,'Grains',rng.choice(spray))
            obj.visible_shadow=False
            azimuth=-s['yaw']+rng.uniform(-.34,.34)
            for frames in [-1,0,3,6,9,13,18,24,31,37]:
                t=max(0,frames/take['fps'])
                pos=base+impulse*t
                pos.z-=4.905*t*t
                size=(.016+t)*demand*ramp(1.214,.681,t) if frames>=0 else 0
                key(obj,f+frames,location=pos,scale=(.0001+size*1.95,.0001+size*3.4,.0001+size*2.07),
                    rotation_euler=(0,0,azimuth+.614*t))
        # A short, dense burst followed by a more diffuse drifting cloud.
        for group in [-1,1,0]:
            exhaust=group==0
            if f%3!=(group+1):
                continue
            origin=centre+width*(.712*group if group else .219)
            if exhaust:
                origin+=rear*.966
                origin.z=.203
            strength=(.62 if exhaust else demand)*rng.uniform(.82,1.18)
            wind=width*group*rng.uniform(.69,1.51)+rear*(2.72 if exhaust else 3.61)
            turn=rng.uniform(-.4,.4)
            ob=mesh_object(col,'Tailpipe' if exhaust else 'Float',vapour if exhaust else peak)
            ob.display_type='BOUNDS'
            ob.visible_shadow=False
            ob.visible_diffuse=False
            for frames in [-1,0,3,7,14,24,31,39,44]:
                t=max(0,frames/take['fps'])
                pos=origin+momentum*((.75 if exhaust else .52)*(1-exp(-3*t))/3)+wind*t
                pos.z+=(.28 if exhaust else .67)*strength*(1-exp(-2.41*t))
                r=(.049+(.83 if exhaust else 1.711)*(1-exp(-2.483*t)))
                size=.0001+(r*strength*ramp(1.434,.49,t) if frames>=0 else 0)
                key(ob,f+frames,location=pos,scale=(size*.926,size*1.67,size*.599),
                    rotation_euler=(.114,t*.094,-s['yaw']+turn+.17*t))

def flurries(scene):
    rng=Random(145)
    col=collect('12  Falling snow',scene)
    mat,p=mat_base('Cold air · flakes',(.798,.881,1),.56)
    p.inputs['Emission Color'].default_value=(.715,.809,1,1)
    p.inputs['Emission Strength'].default_value=.847
    for layer in range(3):
        points=[]
        faces=[]
        for _ in range(5136):
            centre=Vector((rng.uniform(-20,27),rng.uniform(-26,75),rng.uniform(-.56,10.843)))
            radius=.0013+.00763*rng.random()**2
            j=len(points)
            points.extend(centre+radius*Vector(v) for v in [(0,0,1),(.82,-1,-.38),(-1,-.573,-.371),(.024,1,-.3)])
            faces.extend([(j,j+1,j+3),(j,j+2,j+1),(j,j+3,j+2),(j+1,j+2,j+3)])
        mesh=bpy.data.meshes.new('Snow · %d'%layer)
        mesh.from_pydata(points,[],faces)
        mesh.materials.append(mat)
        ob=mesh_object(col,'Wind · %d'%layer,mesh)
        ob.display_type='BOUNDS'
        ob.visible_shadow=False
        ob.visible_glossy=False
        ob.visible_diffuse=False
        for frame in range(-9,179,9):
            t=(frame-1)/30
            key(ob,frame,location=(.521*t+.38*sin(1.4*t+layer),-.42*t,t*(-.56-.15*layer)))
