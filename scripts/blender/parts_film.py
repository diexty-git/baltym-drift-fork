"""Render a 14-second workshop loop using only the actual rigged models.

blender -b --factory-startup --python-exit-code 1 -P scripts/blender/parts_film.py -- --preview
blender -b --factory-startup --python-exit-code 1 -P scripts/blender/parts_film.py
node scripts/blender/parts_film.mjs
"""
import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

here = Path(__file__).resolve().parent
sys.path.insert(0,str(here))
sys.dont_write_bytecode=True
import studio

root = here.parents[1]
dest = root / 'qa' / 'coachwork' / 'workshop'
# Camera position, optical centre and 35 mm-equivalent focal length.
hero = (-5.64,5.30,2.01, 0,-.105,.666, 53)
rear = (-5.89,-5.76,2.61, 0,-.31,.8, 50)
wide = (-7.95,5.95,5.077, 0,-.114,.805, 47)

# Source time is evaluated at fractional frames with no image interpolation.
# The camera changes models on the cut, never during a single tracking shot.
cuts = [
    ('2105',1,49,1,37,hero,(-6.21,4.04,2.82, 0,-.01,.80,48)),
    ('2105',50,79,37,41,(-1.32,.54,2.61, 0,1.172,.78,45),(-.725,.282,2.57, .04,1.149,.71,46)),
    ('2106',80,126,38,83,(-5.06,6.11,2.36, 0,0,.801,50),(-6.08,5.24,3.23, 0,-.061,.776,49)),
    ('2106',127,163,84,104,(-3.74,-1.41,1.519, -.5,-.2,.76,51),(-3.122,-.797,1.37, -.34,.116,.773,49)),
    ('2104',164,201,42,83,(-1.23,-5.51,1.54, 0,-1.86,.886,34),(-.41,-5.08,1.32, 0,-1.91,.913,30)),
    ('2104',202,242,105,142,(-6.92,-4.81,2.105, 0,-.213,.818,47),rear),
    ('2104',243,298,145,194,rear,(-8.64,-5.331,5.12, 0,-.308,.78,46)),
    ('2106',299,342,143,194,(-4.366,2.813,2.868, .061,-.072,.16,49),wide),
    ('2105',343,420,208,262,wide,hero),
]


def view(scene,cam,cut,frame):
    tag,first,last,lo,hi,begin,end=cut
    t=(frame-first)/(last-first)
    time=lo+(hi-lo)*t
    scene.frame_set(int(time),subframe=time-int(time))
    # A slow dolly on close-ups. The circular dolly keeps both flanks
    # inside the gate as the lamps and wheels leave the car.
    p=t*(.28+.72*t*(3-2*t))
    if first==1:
        p=t*t*(3-2*t)
    if last==420:
        p=t*t*(3-2*t)
    a=Vector(begin[:3])
    b=Vector(end[:3])
    mix=lambda a,b:a*(1-p)+b*p
    yaw=mix(math.atan2(a.y,-a.x),math.atan2(b.y,-b.x))
    radius=mix(math.hypot(a.x,a.y),math.hypot(b.x,b.y))
    lift=0 if first in (50,127,164) else .083*math.sin(math.pi*t)**2
    cam.location=(-radius*math.cos(yaw),radius*math.sin(yaw),mix(a.z,b.z)+lift)
    target=Vector(begin[3:6]).lerp(Vector(end[3:6]),p)
    clearance=0.
    if first==343:
        clearance=.121*math.sin(math.pi*t)**2
    elif first==243:
        clearance=.048*math.sin(math.pi*t)**2
    elif first==299:
        clearance=.12*math.sin(math.pi*t)**2
    cam.data.lens=mix(begin[6],end[6])*(1-clearance)
    studio.look(cam,target)
    bpy.context.view_layer.update()


def main():
    opt=argparse.ArgumentParser()
    opt.add_argument('--preview',action='store_true')
    opt.add_argument('--start',type=int,default=1)
    opt.add_argument('--end',type=int,default=420)
    opt.add_argument('--samples',type=int,default=40)
    opt.add_argument('--resume',action='store_true')
    args=opt.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError('Run on a new empty background instance')
    path=dest/('proof' if args.preview else 'sequence')
    path.mkdir(exist_ok=True,parents=True)
    for tag in ('2105','2106','2104'):
        batch=[]
        for cut in cuts:
            if cut[0]!=tag:
                continue
            first,last=cut[1:3]
            frames=(first,(first+last)//2,last) if args.preview else range(first,last+1)
            for frame in frames:
                out=path/f'{frame:04}.png'
                if args.start<=frame<=args.end and (not args.resume or not out.exists()):
                    batch.append((cut,frame,out))
        if not batch:
            continue
        assert 'FINISHED' in bpy.ops.wm.open_mainfile(filepath=str(root/'garage'/f'VAZ-{tag}.blend'),load_ui=False)
        scene=bpy.context.scene
        assert scene['model']==tag
        scene.timeline_markers.clear()
        cam=scene.camera
        studio.use_gpu(scene)
        scene.render.resolution_x,scene.render.resolution_y=(768,432) if args.preview else (1600,900)
        scene.render.resolution_percentage=100
        scene.render.use_persistent_data=True
        scene.cycles.samples=8 if args.preview else args.samples
        scene.cycles.adaptive_threshold=.067 if args.preview else .025
        scene.cycles.use_denoising=True
        scene.cycles.seed=83
        scene.cycles.use_animated_seed=False
        scene.cycles.max_bounces=5
        rolling=False
        for cut,frame,out in batch:
            if (cut[1]==299)!=rolling:
                rolling=not rolling
                studio.cutaway(scene,rolling)
            view(scene,cam,cut,frame)
            studio.render(scene,out)


if __name__=='__main__':
    main()
