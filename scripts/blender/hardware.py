"""Studio-only details. In the WebGL build these use filtered shaders and
animated blades, so their full close-focus meshes never reach a phone."""
from math import sin,cos,pi,tau
import numpy as np
import bpy
from press import Part, assemble, BLACK, RUBBER, SATIN, rgb


def lens_map(tag,six):
    # Linear radiance of the glass flutes, reflector and incandescent source.
    # Stored inside the .blend so a relight never depends on an external file.
    size=256
    yy,xx=np.mgrid[0:size,0:size].astype(np.float32)
    u,v=(xx+.5)/size-.5,(yy+.5)/size-.5
    beam=tag=='beam'
    tail=tag=='brakes'
    x=u*(1.6 if beam and not six else 1)
    y=v
    a,b=(19,7) if beam else (14,9) if tail else (9,13)
    flute=np.cos(tau*(a*u+.47))
    bars=np.cos(tau*b*v)
    radius=np.sqrt((x+.017*flute)**2+(y+.01*bars)**2)
    edge=radius if beam and six else np.maximum(np.abs(u),np.abs(v))
    rim=np.clip((.502-edge)*34,0,1)
    white=np.exp(-np.square((y+.05*x-.306)*42))
    if beam:
        lamp=np.exp(-np.square(radius*7.65))*17
        bowl=np.exp(-np.square((radius-.337)*47))*2.37
        core=np.exp(-np.square((radius-.212)*13))*.92
        base=(.16+.33*(v<-.047)+.119*flute+.053*bars+core+bowl)*rim+.09
        col=np.stack([base*.86+lamp,base*.91+lamp*.612,base+lamp*.19],axis=-1)
        col+=white[:,:,None]*1.29
    else:
        fresnel=np.cos(tau*radius*12)*np.exp(-np.square(radius*2))
        bands=(.41+.18*flute+.13*bars+.16*fresnel+.78*np.exp(-np.square(radius*4.5)))*rim+.041
        col=np.repeat(bands[:,:,None],3,axis=-1)
        col+=white[:,:,None]*.31
    canvas=np.ones((size,size,4),dtype=np.float32)
    canvas[:,:,:3]=np.maximum(col,0)
    image=bpy.data.images.new(tag+' · optic',size,size,float_buffer=True)
    image.colorspace_settings.name='Linear Rec.709'
    image.pixels.foreach_set(canvas.reshape(-1))
    image.file_format='OPEN_EXR'
    image.pack()
    return image


def lights(mats,six):
    for key in ('beam','brakes','emissive','reversing'):
        mat=mats[key]
        t=mat.node_tree
        bsdf=next(n for n in t.nodes if n.type=='BSDF_PRINCIPLED')
        # Multiply each individual lens colour by its optical field. Separate
        # little reflectors retain amber, red and neutral cells on one atlas.
        tex=t.nodes.new('ShaderNodeTexImage')
        tex.location=(-840,-840)
        tex.image=lens_map(key,six)
        tex.interpolation='Linear'
        mix=t.nodes.new('ShaderNodeMixRGB')
        mix.location=(-447,-814)
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=1
        if key=='beam':
            mix.inputs[1].default_value=(1,1,1,1)
        elif key=='brakes':
            mix.inputs[1].default_value=(.78,.011,.006,1)
        else:
            source=bsdf.inputs['Base Color'].links[0].from_socket
            t.links.new(source,mix.inputs[1])
        t.links.new(tex.outputs['Color'],mix.inputs[2])
        t.links.new(mix.outputs[0],bsdf.inputs['Base Color'])
        t.links.new(mix.outputs[0],bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value={'beam':.95,'brakes':.54,'emissive':.27,
                                                        'reversing':.045}[key]


def tread(wheels,mats):
    tyre=Part(None,'Tread','wheel')
    steel=Part(None,'Studs','metal')
    # Interlocking tread blocks, small sipes between them, staggered pins.
    for s in (-1,1):
        for j in range(48):
            a=tau*(j+(.52 if s<0 else 0))/48
            def p(u,t,r):
                return (s*u,cos(a+t)*r,sin(a+t)*r)
            for lane in [0,1]:
                w1=.003+lane*.04
                w2=w1+.037
                dt=.059*lane
                taper=.037 if not lane else .057
                ring1=[(w1,dt),(w2,dt+taper),(w2,dt+taper+.089),(w1,dt+.096)]
                ring2=[(w1+.002,dt+.006),(w2-.002,dt+taper+.006),
                       (w2-.002,dt+taper+.082),(w1+.002,dt+.089)]
                rows=[[p(u,t,r) for u,t in rect] for rect,r in
                      [(ring1,.2957),(ring1,.2997),(ring2,.3014)]]
                tyre.grid(rows,0x191d21,True)
                tyre.face(rows[-1],0x24272c)
            if j%2:
                def pin(u,v,d):
                    return p(.060+u,.128+v/.302,d)
                steel.spin(pin,[(.0027,.298),(.0027,.3024),(.0017,.303)],0x969ca1,6,True)
    children=[]
    for surface in [tyre,steel]:
        master=None
        for w in wheels:
            if not master:
                master=assemble(surface.name+' · '+w.name,surface.verts,surface.faces,None,
                                surface.tint,mats[surface.kind],w.users_collection[0])
                ob=master
            else:
                ob=master.copy()
                w.users_collection[0].objects.link(ob)
                ob.name=surface.name+' · '+w.name
            ob.parent=w
            children.append(ob)
    return children


def wipers(mats,collection):
    part=Part(None,'Wipers','trim')
    # Two sprung parallelogram wipers laid back on the heated lower edge.
    def screen(x,t,h):
        return x,.891+t*.414+.4*h,-.718+t*.414-h
    for a in (-.548,.082):
        part.pipe([screen(a,0,-.009),screen(a,.014,.034)],.013,BLACK,9)
        part.pipe([screen(a,.014,.031),screen(a+.072,.034,.031),screen(a+.309,.105,.031)],.007,RUBBER)
        for dir in [-1,1]:
            part.pipe([screen(a+.309,.105,.03),screen(a+.309+dir*.076,.105+dir*.01,.019),
                       screen(a+.309+dir*.167,.105+dir*.021,.011)],.0045,BLACK,5)
        part.pipe([screen(a+.055,.073,.005),screen(a+.565,.137,.005)],.0053,RUBBER,5)
    return assemble('Wipers · parked',part.verts,part.faces,None,part.tint,mats['trim'],collection)
