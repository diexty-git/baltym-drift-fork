"""Baltym ice, scarred by shallow grooves, a little windblown powder in
the low spots. Each tyre ribbon follows its own physical contact patch."""
from math import sin,cos,pi
import bpy
from mathutils import Vector
from studio import mat_base, new_node, collect
from motion import location


def surface(scene):
    col=collect('08  Lake · hardpack',scene)
    mesh=bpy.data.meshes.new('Baltym')
    mesh.from_pydata([(-289,-252,0),(289,-252,0),(289,289,0),(-289,289,0)],[],[(0,1,2,3)])
    plane=bpy.data.objects.new('Blue ice',mesh)
    col.objects.link(plane)
    mat,bsdf=mat_base('Baltym · scratched ice',(.19,.265,.352),.266,.21,.29)
    mesh.materials.append(mat)
    bsdf.inputs['IOR'].default_value=1.312
    bsdf.inputs['Coat IOR'].default_value=1.312
    link=mat.node_tree.links.new
    coord=new_node(mat,'TexCoord',-1510,100)
    def noise(x,y,scale,detail=4.,mapping=None):
        n=new_node(mat,'TexNoise',x,y)
        n.inputs['Scale'].default_value=scale
        n.inputs['Detail'].default_value=detail
        n.inputs['Roughness'].default_value=.68
        link(mapping if mapping else coord.outputs['Object'],n.inputs['Vector'])
        return n.outputs['Fac']
    def mul(a,b,x,y,op='MULTIPLY'):
        n=new_node(mat,'Math',x,y)
        n.operation=op
        for i,q in enumerate([a,b]):
            if isinstance(q,(float,int)):
                n.inputs[i].default_value=q
            else:
                link(q,n.inputs[i])
        return n.outputs[0]
    fleck=noise(-1290,492,195,2.1)
    film=noise(-1290,159,17,3.8)
    pack=noise(-1290,-185,.49,7.4)
    wind=noise(-1290,-504,.117,3.1)
    powder=mul(mul(pack,.63,-1020,45),mul(wind,.37,-1020,-115),-835,-60,'ADD')
    mass=mul(powder,mul(film,.123,-1012,232),-645,136,'ADD')
    tones=new_node(mat,'ValToRGB',-461,379)
    tones.label='Frozen water · skim · dry snow'
    ramps=tones.color_ramp
    ramps.interpolation='EASE'
    colors=[(.29,(.029,.051,.079)),(.455,(.075,.126,.193)),(.545,(.186,.27,.35)),
            (.58,(.29,.357,.41)),(.607,(.524,.61,.701)),(.685,(.821,.884,.934))]
    for i,(t,color) in enumerate(colors):
        el=ramps.elements[i] if i<2 else ramps.elements.new(t)
        el.position=t
        el.color=(*color,1.)
    link(mass,tones.inputs[0])
    link(tones.outputs[0],bsdf.inputs['Base Color'])
    rough=new_node(mat,'MapRange',-394,49)
    rough.inputs[1].default_value=.477
    rough.inputs[2].default_value=.688
    rough.inputs[3].default_value=.105
    rough.inputs[4].default_value=.627
    link(mass,rough.inputs[0])
    link(rough.outputs[0],bsdf.inputs['Roughness'])
    link(rough.outputs[0],bsdf.inputs['Coat Roughness'])
    detail=mul(mul(fleck,.059,-1001,470),mul(film,.23,-821,291),-639,390,'ADD')
    height=mul(detail,powder,-645,-116,'ADD')
    # Scratches and the occasional hairline in clear ice. Sparse and
    # fine enough not to overtake the tyres' directional score marks.
    cracks=new_node(mat,'TexVoronoi',-992,-474)
    cracks.feature='DISTANCE_TO_EDGE'
    cracks.inputs['Scale'].default_value=.52
    link(coord.outputs['Object'],cracks.inputs['Vector'])
    cut=mul(cracks.outputs['Distance'],.0014,-791,-352,'LESS_THAN')
    height=mul(height,mul(cut,.039,-603,-314),-434,-221,'SUBTRACT')
    bump=new_node(mat,'Bump',-227,-235)
    bump.inputs['Distance'].default_value=.013
    bump.inputs['Strength'].default_value=.346
    link(height,bump.inputs['Height'])
    link(bump.outputs[0],bsdf.inputs['Normal'])
    link(bump.outputs[0],bsdf.inputs['Coat Normal'])
    return col


def ribbons(col,take):
    mat,bsdf=mat_base('Tyre · compressed snow',(.14,.203,.257),.245,.49,.26)
    tex=new_node(mat,'TexCoord',-1173,216)
    link=mat.node_tree.links.new
    separate=new_node(mat,'SeparateXYZ',-959,213)
    link(tex.outputs['UV'],separate.inputs[0])
    pattern=new_node(mat,'ValToRGB',-631,354)
    pattern.color_ramp.interpolation='EASE'
    for i,(p,k) in enumerate([(0,.04),(.039,.6),(.093,.41),(.149,.16),(.202,.35),
                               (.26,.15),(.43,.28),(.58,.19),(.692,.32),(.84,.18),(.932,.67),(1,.05)]):
        e=pattern.color_ramp.elements[i] if i<2 else pattern.color_ramp.elements.new(p)
        e.position=p
        e.color=(.81*k,.92*k,k,1)
    link(separate.outputs[0],pattern.inputs[0])
    link(pattern.outputs[0],bsdf.inputs['Base Color'])
    noise=new_node(mat,'TexNoise',-904,-94)
    noise.inputs['Scale'].default_value=62
    noise.inputs['Detail'].default_value=3
    link(tex.outputs['Object'],noise.inputs['Vector'])
    mask=new_node(mat,'Math',-491,90)
    mask.operation='MULTIPLY'
    link(noise.outputs[0],mask.inputs[0])
    mask.inputs[1].default_value=1.05
    link(mask.outputs[0],bsdf.inputs['Alpha'])
    for axle in [0,1]:
        for side in [-1,1]:
            verts,uvs,faces=[],[],[]
            for i,s in enumerate(take['records']):
                # Scrub width follows wheel yaw, not the velocity tangent.
                angle=0 if axle else s['left' if side<0 else 'right']
                x=side*(.699 if axle else .711)
                y=(-1.296 if axle else 1.128)-take['offset']
                for j,dx in enumerate([-.116,.116]):
                    verts.append(location(s,x+cos(angle)*dx,y-sin(angle)*dx,
                                          .0011+.00034*axle+.0001*side))
                    uvs.append((j,i*.6))
                k=i*2
                if i:
                    faces.append((k-2,k-1,k+1,k))
            mesh=bpy.data.meshes.new('Cut snow')
            mesh.from_pydata(verts,[],faces)
            mesh.materials.append(mat)
            uv=mesh.uv_layers.new()
            uv.uv.foreach_set('vector',[c for l in mesh.loops for c in uvs[l.vertex_index]])
            ob=bpy.data.objects.new('Groove · '+('rear' if axle else 'front')+(' L' if side<0 else ' R'),mesh)
            col.objects.link(ob)
            ob.visible_shadow=False
            progress=ob.modifiers.new('After the contact patch','BUILD')
            progress.frame_start=take['records'][0]['frame']
            progress.frame_duration=len(take['records'])-1
