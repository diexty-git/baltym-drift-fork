"""The far bank is a set of linked pines, snowdrifts and practical lights.
Use world-space detail so there is real parallax beneath the tracked shot.
"""
from math import cos,sin,tau,pi,sqrt
from random import Random
import bpy
from mathutils import Vector
from studio import collect, mat_base, area


def mesh_object(col,name,data,loc=(0,0,0)):
    obj=bpy.data.objects.new(name,data)
    obj.location=loc
    col.objects.link(obj)
    return obj


class Geometry:
    def __init__(self):
        self.v=[]
        self.f=[]
        self.m=[]

    def loft(self,rings,material,closed=True):
        j=len(self.v)
        n=len(rings[0])
        for ring in rings:
            self.v.extend(ring)
        if closed:
            self.f.append(tuple(reversed(range(j,j+n))))
            self.m.append(material)
        for i in range(len(rings)-1):
            for a in range(n):
                b=(a+1)%n
                self.f.append((j+a,j+b,j+n+b,j+n+a))
                self.m.append(material if isinstance(material,int) else material[a])
            j+=n
        if closed:
            self.f.append(tuple(range(j,j+n)))
            self.m.append(material)

    def rod(self,x,y,z,h,ra,rb,m,n=7):
        self.loft([[(x+r*cos(tau*i/n),y+r*sin(tau*i/n),k) for i in range(n)]
                   for k,r in [(z,ra),(z+h,rb)]],m)

    def box(self,x,y,z,w,d,h,m):
        self.loft([[(x+i*w*.5,y+j*d*.5,k) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                   for k in [z,z+h]],m)

    def mesh(self,title,mats,smooth=False):
        mesh=bpy.data.meshes.new(title)
        mesh.from_pydata(self.v,[],self.f)
        for m in mats:
            mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index',self.m)
        if smooth:
            mesh.polygons.foreach_set('use_smooth',[True]*len(self.f))
        mesh.update()
        return mesh


def pine(rng,mats,index):
    g=Geometry()
    g.rod(0,0,0,1,.0109,.0007,0)
    span=rng.uniform(.122,.203)
    top=rng.uniform(.089,.265)
    for layer in range(20):
        t=layer/19
        z=top+t*(1-top)*.992
        theta=tau*rng.random()
        number=int(9-t*4)
        for branch in range(number):
            a=theta+tau*(branch+rng.uniform(-.25,.25))/number
            horiz=Vector((cos(a),sin(a),0))
            side=Vector((-sin(a),cos(a),0))
            reach=span*rng.uniform(.713,1.25)*(1.06-.97*t)**.823
            base=Vector((0,0,z+rng.uniform(-.014,.013)))
            rise=rng.uniform(-.414,.084)+.25*t
            rings=[]
            for u,w in [(0,.156),(.35,.32),(.73,.193),(1,.019)]:
                p=base+horiz*reach*u
                p.z+=reach*(u*rise+.16*u*u-.12*sin(pi*u))
                scale=w*reach
                rings.append([p+side*scale*i+Vector((0,0,j*scale)) for i,j in
                              [(1,-.67),(.69,.084),(.09,.44),(-.69,.02),(-1,-.61),(0,-.24)]])
            snow=2 if rng.random()<.79 else 3
            g.loft(rings,[1,snow,snow,1,1,1],False)
            for sign in (-1,1):
                for u in (.391,.613,.793):
                    p=base+horiz*u*reach+side*sign*.098*reach
                    p.z+=reach*(u*rise+.16*u*u-.12*sin(pi*u))
                    end=p+(.132*horiz+.257*sign*side)*reach
                    end.z-=rng.uniform(.114,.353)*reach
                    g.loft([[q+side*sign*w*reach*i+Vector((0,0,j*w*reach)) for i,j in
                            [(1,-.37),(0,.705),(-1,-.37)]]
                            for q,w in [(p,.166),(end,.004)]],[snow,snow,1],False)
    return g.mesh('Spruce · %02d'%index,mats,True)


def forest(scene):
    col=collect('10  Far shore · spruce',scene)
    rng=Random(389)
    mats=[mat_base('Pine · '+k,c,.74)[0] for k,c in [
        ('bark',(.041,.031,.028)),('needles',(.015,.034,.046)),
        ('snow',(.617,.744,.829)),('rime',(.268,.359,.462))]]
    variants=[pine(rng,mats,i) for i in range(7)]
    for i in range(470):
        a=i*2.399963
        d=rng.uniform(72.,125.)+3.9*sin(9*a)
        obj=mesh_object(col,'Spruce',rng.choice(variants),(d*cos(a),30+d*sin(a),-.42))
        h=rng.uniform(5.3,13.14)+(d-72)*.085
        w=h*rng.uniform(.75,1.33)
        obj.scale=(w,w,h)
        obj.rotation_euler=(rng.uniform(-.052,.052),rng.uniform(-.04,.04),rng.uniform(0,tau))
        obj.display_type='BOUNDS'
    bank=Geometry()
    for i in range(171):
        theta=tau*i/171
        d=rng.uniform(58.,68.)+3.9*sin(9*theta)
        x=d*cos(theta)
        y=30+d*sin(theta)
        w=rng.uniform(2.5,6.74)
        h=rng.uniform(.59,1.66)
        bank.loft([[(x+w*r*cos(a),y+w*r*sin(a),h*(k+rng.uniform(-.083,.083))) for a in
                    (j*tau/12 for j in range(12))]
                   for r,k in [(1,-.29),(.73,.42),(.42,.853),(.19,.935)]],0)
    mesh_object(col,'Windrows',bank.mesh('Windrows',[mats[2]],True))
    return col

def practicals(col):
    steel=mat_base('Stand · powder coat',(.046,.064,.09),.36,.38)[0]
    red=mat_base('Flag · vermilion',(.78,.063,.021),.46)[0]
    white=mat_base('Flag · reflector',(.79,.84,.891),.26)[0]
    for i,(x,y,yaw,h) in enumerate([(14,-19,-2.55,4.63),(27,-11,-2.113,5.79),(35,11,-1.8,5.78),
                                    (33,33,-1.57,6.34),(36,55,-1.35,5.34),(29,73,-.89,6.4),
                                    (3,75,-.3,5.9),(-35,52,.93,5.21),(-34,17,1.37,5.93)]):
        cold=i%3==1
        c=(.569,.745,1) if cold else (1,.473,.171)
        mat,p=mat_base('LED array %02d'%i,c)
        p.inputs['Emission Color'].default_value=(*c,1)
        p.inputs['Emission Strength'].default_value=33
        g=Geometry()
        g.rod(0,0,-.25,h+.25,.062,.031,0)
        g.box(0,0,h-.042,1.76,.071,.078,0)
        for u in (-.57,0,.57):
            g.box(u,0,h,.519,.112,.321,0)
            g.box(u,.031,h+.034,.454,.075,.254,1)
        pole=mesh_object(col,'Floodlights',g.mesh('Stand',[steel,mat]),(x,y,0))
        # The front of the three boards points toward the circuit.
        pole.rotation_euler.z=pi+yaw
        v=Vector((-sin(pi+yaw),cos(pi+yaw),0))
        loc=Vector((x,y,h))+.44*v
        aim=Vector((x,y,0))+10*v
        area(col,'Sodium' if not cold else 'Mercury',loc,aim,1.63,.51,669,c)
    stalk=Geometry()
    stalk.rod(0,0,-.074,1.26,.029,.027,0)
    stalk.rod(0,0,.641,.165,.031,.031,1)
    stalk.rod(0,0,.935,.165,.031,.031,1)
    stalk.box(0,0,-.02,.24,.24,.067,2)
    post=stalk.mesh('Edge pole',[red,white,steel])
    for i in range(17):
        t=i/16
        x=9.3+(t-.39)**2*67
        y=-10+82*t
        mesh_object(col,'Edge marker',post,(x,y,0))
    marker=Geometry()
    marker.box(0,0,-.006,.32,.32,.052,2)
    marker.rod(0,0,.043,.194,.149,.104,0,12)
    marker.rod(0,0,.237,.106,.104,.079,1,12)
    marker.rod(0,0,.343,.125,.079,.051,0,12)
    cone=marker.mesh('Cone',[red,white,steel])
    for x,y in [(7,-9),(4.75,-7.5),(2.51,-6),(-.92,17.02),(-2.31,21.11),(-2.12,25.73),
                (2.38,37),(5.2,40.5),(15,54),(17.79,57.13),(20,59)]:
        mesh_object(col,'Clip',cone,(x,y,0))
