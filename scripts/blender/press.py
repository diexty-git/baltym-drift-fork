"""Small sheet-metal tools used by the separate dies in coachwork.py.

All drawing dimensions are in metres along the game's right/up/rear axes.
The jig is rotated into Blender (Z-up, right handed) only at the mesh boundary.
"""
import math
import struct
import gzip
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

TAU = 2 * math.pi
KINDS = ('paint', 'trim', 'metal', 'emissive', 'brakes', 'reversing', 'beam')
WHITE = 0xffffff
BLACK = 0x0a0f13
RUBBER = 0x191f25
SATIN = 0x929ca4
BRIGHT = 0xe1e4e4
AMBER = 0xeb7d19


def blend(a, b, t):
    return a + t * (b-a)


def ramp(a, b, x):
    f = max(0, min(1, (x-a)/(b-a)))
    return f*f*(3-2*f)


def rgb(k):
    def linear(c):
        c = c / 255
        return ((c+.055)/1.055)**2.4 if c > .04045 else c/12.92
    return tuple(linear((k >> shift) & 255) for shift in [16, 8, 0])


def game(v):
    return (v[0], v[2], -v[1])


def zup(v):
    return (v[0], -v[2], v[1])


def clean(mesh):
    """Weld literal shared corners. Keep per-loop tints and UV seams intact."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.000015)
    bmesh.ops.dissolve_degenerate(bm, dist=0.000006, edges=list(bm.edges))
    bad = [f for f in bm.faces if f.calc_area() < 1.e-10]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context='FACES')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle() > math.radians(44):
            e.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def assemble(name, verts, faces, uvs, tints, material, collection, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([zup(v) for v in verts], [], faces)
    mesh.materials.append(material)
    mesh.update()
    ids = [v.vertex_index for v in mesh.loops]
    if uvs is not None:
        layer = mesh.uv_layers.new(name='UVMap')
        layer.uv.foreach_set('vector',[c for i in ids for c in uvs[i]])
    if tints is not None:
        colour = mesh.color_attributes.new('Tint', 'FLOAT_COLOR', 'CORNER')
        colour.data.foreach_set('color',[c for i in ids for c in (*tints[i],1)])
    if smooth:
        mesh.polygons.foreach_set('use_smooth', [True]*len(faces))
    clean(mesh)
    obj = bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
    return obj


def rounded(w,h,r,n):
    r = min(r, w/2-.0001, h/2-.0001)
    pts=[]
    for q in range(4):
        cx = (1 if q in [0,3] else -1)*(w/2-r)
        cy = (1 if q<2 else -1)*(h/2-r)
        for step in range(n+1):
            a = (q+step/n)*TAU/4
            pts.append((cx + math.cos(a)*r, cy + math.sin(a)*r))
    return pts


class Part:
    """One editable component, with separate inserts for each surface."""
    def __init__(self, jig, name, kind, *, mirror=False, fine=False, race=False):
        self.jig, self.name, self.kind = jig, name, kind
        self.mirror, self.flags = mirror, int(fine) | int(race)*2
        self.verts, self.faces, self.tint, self.uv = [], [], [], []

    def vertex(self, v, color, uv=(0.,0.)):
        self.verts.append(tuple(v))
        self.uv.append(uv)
        self.tint.append(rgb(color) if type(color) is int else color)
        return len(self.verts)-1

    def grid(self, rows, color, loop=False, uv=None):
        prev = None
        for j,row in enumerate(rows):
            ids = [self.vertex(p, color(i,j) if callable(color) else color, uv(i,j) if uv else (0,0))
                   for i,p in enumerate(row)]
            if prev is not None:
                assert len(ids) == len(prev)
                for i in range(0 if loop else 1,len(ids)):
                    self.faces.append([prev[i-1],prev[i],ids[i],ids[i-1]])
            prev=ids

    def face(self, verts, color, uv=None):
        ids = [self.vertex(p,color,uv[i] if uv else (0,0)) for i,p in enumerate(verts)]
        if len(ids)<=4:
            self.faces.append(ids)
        else:
            # Centre fans follow a convex lens without slivers at rounded corners.
            mid = tuple(sum(p[k] for p in verts)/len(verts) for k in range(3))
            ci = self.vertex(mid,color,(.5,.5))
            for i,m in enumerate(ids):
                self.faces.append([ci,ids[i-1],m])

    def bezel(self, loc, w, h, r, profile, color, n=2, fill=False):
        """Profile pairs give inset from the outer perimeter and outward depth."""
        levels=[rounded(w-2*k,h-2*k,max(.0003,r-k),n) for k,_ in profile]
        rows=[[loc(u,v,d) for u,v in p] for p,(_,d) in zip(levels,profile)]
        self.grid(rows, color, True)
        if fill:
            self.face(rows[-1],color if not callable(color) else color(0,len(rows)-1))

    def lens(self,loc,w,h,r,d,c,bulge=.003,n=2):
        perimeter=rounded(w,h,r,n)
        pts=[loc(x,y,d) for x,y in perimeter]
        centre=self.vertex(loc(0,0,d+bulge),c,(.5,.5))
        ids=[self.vertex(p,c,(.5+x/w,.5+y/h)) for p,(x,y) in zip(pts,perimeter)]
        for i,m in enumerate(ids):
            self.faces.append([centre,ids[i-1],m])

    def spin(self, loc, profile, color, n=16, cap=False):
        rows=[]
        for r,d in profile:
            rows.append([loc(r*math.cos(j*TAU/n),r*math.sin(j*TAU/n),d) for j in range(n)])
        self.grid(rows,color,True)
        if cap:
            self.face(rows[-1],color)

    def pipe(self,points,r,color,n=6,caps=True):
        path=list(map(Vector,points))
        rows=[]
        for i,p in enumerate(path):
            axis = (path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized()
            if i==0:
                up = Vector((1,0,0)) if abs(axis.x) < .85 else Vector((0,1,0))
            up = axis.cross(up).normalized()
            v = axis.cross(up)
            rows.append([p + r * (v*math.cos(a*TAU/n)+up*math.sin(a*TAU/n)) for a in range(n)])
            up=v * -1
        self.grid(rows,color,True)
        if caps:
            self.face(rows[0],color)
            self.face(rows[-1],color)

    def finish(self):
        material=self.jig.materials[self.kind]
        name=self.name+' · '+self.kind
        obj=assemble(name,self.verts,self.faces,self.uv if self.kind in KINDS[3:] else None,
                     self.tint,material,self.jig.collection)
        obj['surface']=self.kind
        obj['detail']=self.flags
        if self.mirror:
            m=obj.modifiers.new('L ↔ R   ·   X', 'MIRROR')
            m.use_mirror_merge=True
            m.merge_threshold=.000008
        return obj


class Jig:
    def __init__(self, car, collection, materials):
        self.data=car
        self.size=car['size']
        self.collection=collection
        self.materials=materials
        self.six=car['id']=='2106'
        self.estate=car['id']=='2104'
        self.parts=[]

    def part(self,*args,**kwargs):
        p=Part(self,*args,**kwargs)
        self.parts.append(p)
        return p

    def finish(self):
        return [p.finish() for p in self.parts if p.faces]


def pack(objects, groups, model):
    """Bake evaluated Blender modifiers. Share identical 04/05 parts by bitmask.
    Vertices are 14 bytes, positions in 0.1 mm. UV and split normals follow
    the actual triangle corners, including sharp chrome edges and mirrors.
    """
    dg=bpy.context.evaluated_depsgraph_get()
    for ob in objects:
        evaluated=ob.evaluated_get(dg)
        m=evaluated.to_mesh()
        try:
            m.calc_loop_triangles()
            uv=m.uv_layers.active
            tint=m.color_attributes['Tint']
            verts,idx={},[]
            def srgb(c):
                return max(0,min(255,round(255*(12.92*c if c<=.0031308 else 1.055*c**(1/2.4)-.055))))
            for tri in m.loop_triangles:
                for j in tri.loops:
                    pos=game(m.vertices[m.loops[j].vertex_index].co)
                    normal=game(m.corner_normals[j].vector)
                    tex=uv.uv[j].vector if uv else (0,0)
                    color=tint.data[j].color
                    record=struct.pack('<3h3b5B',*[round(c*10000) for c in pos],
                                       *[round(c*127) for c in normal],
                                       *[srgb(c) for c in color[:3]],
                                       *[round(c*255) for c in tex])
                    idx.append(verts.setdefault(record,len(verts)))
            ident=struct.pack('<BBHH',KINDS.index(ob['surface']),ob['detail'],len(verts),len(idx))
            block=ident+b''.join(verts)+struct.pack(f'<{len(idx)}H',*idx)
            groups[block]=groups.get(block,0)|(1<<model)
        finally:
            evaluated.to_mesh_clear()


def save_panels(groups, path):
    raw=bytearray(struct.pack('<4sH',b'BLT1',len(groups)))
    for block,mask in groups.items():
        raw.append(mask)
        raw.extend(block)
    data=gzip.compress(bytes(raw),compresslevel=9,mtime=0)
    Path(path).write_bytes(data)
    print(f'Panel library: {len(groups)} sections, {len(raw)} bytes, {len(data)} on disk')
