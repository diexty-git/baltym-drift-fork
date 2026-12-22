"""Service view for the classic longitudinal four. The dressing kit is a
second, optional geometry file. None of it joins the driving batches.
Coordinates x/y/z = passenger side / height / towards parcel shelf.
"""
from math import pi, tau, sin, cos
from mathutils import Vector
from press import BLACK, RUBBER, SATIN, BRIGHT, AMBER, WHITE, blend, ramp, rounded

STEEL=0x889297
ALLOY=0xb7bbba
IRON=0x484f59
DARK=0x252d35
TIN=0xb5a181
PLASTIC=0xe0dbba
PORCELAIN=0xf6f0dd
RED=0xb32418
BLUE=0x246a99
HOSE=0x171d22


def deck(x,y,z,angle=0):
    a,b=cos(angle),sin(angle)
    return lambda u,v,d:(x+a*u-b*v,y+d,z+b*u+a*v)


def front(x,y,z):
    return lambda u,v,d:(x+u,y+v,z+d)


def side(x,y,z):
    return lambda u,v,d:(x+d,y+v,z+u)


def moved(f,x=0,y=0,z=0):
    return lambda u,v,d:f(u+x,v+y,d+z)


def block(p,loc,w,l,h,col,r=.007,n=2,b=None):
    """Stamped or cast box with a small bevel at each end, in a local jig."""
    b=min(h*.26,r*.6,.005) if b is None else b
    profile=[(b,0),(0,b),(0,h-b),(b,h)] if b>.0003 else [(0,0),(0,h)]
    rows=[[loc(u,v,d) for u,v in rounded(w-2*k,l-2*k,max(.0006,r-k),n)] for k,d in profile]
    p.grid(rows,col,True)
    for row in [rows[0],rows[-1]]:
        p.face(row,col)


def plug(p,f,r,h,col,n=12):
    b=min(.002,h*.21,r*.18)
    p.spin(f,[(r,0),(r,h-b),(r-b,h)],col,n,True)


def bolt(p,f,r=.006,col=BRIGHT):
    p.spin(f,[(1.43*r,-.001),(1.43*r,.0016),(r,.002),(r,.002+.63*r),(.85*r,.002+.8*r)],col,6,True)


def curve(p,pts,r,col,n=7,steps=3):
    """Interpolating cubic hose with parallel-transported cross sections."""
    nodes=list(map(Vector,pts))
    path=[]
    for j in range(len(nodes)-1):
        a,b=nodes[j],nodes[j+1]
        u=.5*(b-nodes[max(0,j-1)])
        v=.5*(nodes[min(len(nodes)-1,j+2)]-a)
        for k in range(steps):
            t=k/steps
            path.append(a+(b-a)*(3-2*t)*t*t+(u*(1-t)-v*t)*t*(1-t))
    p.pipe(path+[nodes[-1]],r,col,n)


def collar(p,a,b,r,col=ALLOY,n=10):
    v=Vector(b)-Vector(a)
    direction=v.normalized()
    u=direction.cross(Vector((1,0,0)) if abs(direction.x)<.89 else Vector((0,1,0))).normalized()
    w=direction.cross(u)
    def loc(x,y,d):
        return Vector(a)+u*x+w*y+direction*d
    p.spin(loc,[(r-.001,0),(r,.001),(r,v.length-.001),(r-.001,v.length)],col,n)


def support(jig):
    """Pressed inner wings, the dash bulkhead and radiator support channel."""
    wall=jig.part('40  Bulkhead · firewall','paint')
    trough=jig.part('40  Scuttle plenum','trim')
    wing=jig.part('41  Inner wing · turret','paint',mirror=True)
    rail=jig.part('41  Top rail · weatherstrip','trim',mirror=True)
    clips=jig.part('41  Turret · stud and washer','metal',mirror=True)
    support=jig.part('42  Radiator support · tie bar','paint')
    rivet=jig.part('42  Tie bar · hex bolts','metal',mirror=True)
    holes=jig.part('42  Tie bar · service slots','trim',mirror=True)
    xs=[-.724,-.651,-.461,-.225,-.13,0,.13,.225,.461,.651,.724]
    wall.grid([[(x,y-.021*(x/.73)**2,z) for x in xs] for y,z in
        [(.27,-.603),(.52,-.627),(.64,-.692),(.789,-.708),(.805,-.777),
         (.812,-.787),(.829,-.787),(.832,-.773),(.832,-.716),(.868,-.699),(.875,-.664)]],
         lambda i,j:[0x636977,0x88868d,0xa4a9b2,0xa8b1b4,0x8f969b,0xdae0e5,WHITE,WHITE,0xd1d2d4,0xc2c5cc,0x9aa3b0][j])
    trough.pipe([(x,.84-.021*(x/.73)**2,-.779) for x in xs],.008,BLACK,8)
    block(trough,front(0,.671,-.776),.509,.231,.104,BLACK,.036,3)
    block(trough,deck(0,.796,-.739),.551,.076,.025,DARK,.011)
    for j in range(-14,15):
        loc=deck(j*.017,.8215,-.743)
        trough.face([loc(u,v,0) for u,v in [(-.005,-.024),(.005,-.024),(.005,.024),(-.005,.024)]],BLACK)
    # The shoulders track real bonnet station heights on both versions.
    pts=jig.data['bonnet']
    spans=[(x,y,z) for _,x,y,z in pts]
    for xoff,dy in [(0,-.023),(.011,-.014)]:
        rail.pipe([(x*.933+xoff,y+dy,z) for x,y,z in spans],.0065,BLACK,7)
    wing.grid([[(x*u,y-h,z) for x,y,z in spans] for u,h in
               [(1.012,.076),(.992,.038),(.963,.032),(.943,.018),(.917,.017),(.89,.029),(.876,.037),(.876,.197)]],
               lambda i,j:[0x737881,0x9c9da2,0xbec5ce,WHITE,WHITE,0xa8adb5,0xb7b8c2,0x91979e][j])
    # Roll the outer edge up clear of the tyre liner. The inner edge of
    # the turret drops vertically, leaving the full wheel opening below.
    samples=[(-1.594,.5),(-1.56,.52),(-1.442,.543),(-1.358,.617),(-1.223,.679),(-1.144,.698),
             (-1.052,.691),(-.963,.655),(-.872,.605),(-.784,.557),(-.7,.595)]
    wing.grid([[(x,max(.282,y+h),z) for z,y in samples] for x,h in
        [(.73,-.004),(.661,.008),(.591,.019),(.556,.012),(.521,.002),(.483,-.099),(.451,-.167),(.448,-.326)]],
        lambda i,j:[0xb6b6b6,0xd0d3dc,0xe1e7e9,0xbfc5c6,0xadb2b7,0xb0b1b8,0x999da4,0x4d535d][j])
    # Strut hardware and concentric pressing on the double-wishbone mount.
    pot=deck(.511,.62,-1.109)
    wing.spin(pot,[(.068,.053),(.112,.06),(.109,.068),(.093,.08),(.09,.085),(.084,.092),(.056,.092),
                   (.052,.087),(.023,.087)],0xd9dee5,20,True)
    rail.spin(pot,[(.031,.087),(.031,.095),(.026,.101)],RUBBER,16,True)
    bolt(clips,moved(pot,0,0,.1),.012)
    for i in range(3):
        a=tau*i/3
        bolt(clips,moved(pot,.069*cos(a),.069*sin(a),.091),.007,ALLOY)
    # Tie bar under the hinge line. Short mounting plates carry the pivots.
    row=[-1,-.903,-.801,-.561,-.485,-.283,0,.283,.485,.561,.801,.903,1]
    support.grid([[(u*.712,y-.011*abs(u)**5,z) for u in row] for y,z in
                  [(.52,-1.653),(.718,-1.651),(.738,-1.642),(.744,-1.622),
                   (.744,-1.576),(.739,-1.562),(.722,-1.56),(.707,-1.575),(.694,-1.583)]],0xdfe2e2)
    for x in [.156,.358,.599]:
        bolt(rivet,deck(x,.744-.011*(x/.712)**5,-1.606),.0067)
    for x in [.245,.451]:
        holes.bezel(deck(x,.745-.011*(x/.712)**5,-1.6),.078,.021,.009,[(0,0),(.002,.001)],BLACK,2,True)
    block(support,deck(0,.295,-1.17),.842,.842,.012,0x525a61,.031)


def four(jig):
    cast=jig.part('44  Block · cast iron','trim')
    head=jig.part('45  Cylinder head · aluminium','metal')
    lid=jig.part('46  Rocker cover · rolled rim','trim')
    stud=jig.part('46  Rocker cover · lock nuts','metal')
    cap=jig.part('47  Oil filler · cap','metal')
    timing=jig.part('48  Timing case · drive','trim')
    shaft=jig.part('48  Drive · pulleys','metal')
    intake=jig.part('49  Carburettor · inlet manifold','metal')
    exhaust=jig.part('49  Header · downpipes','trim')
    brace=jig.part('49  Block · mounts','trim')
    center=-.026
    engine=deck(center,.32,-1.09)
    block(cast,engine,.282,.489,.266,0x376789,.036)
    block(cast,moved(engine,0,0,.244),.298,.504,.028,0x20333b,.016)
    block(head,moved(engine,0,0,.268),.273,.502,.09,STEEL,.025)
    for i in range(4):
        z=-.92-.104*i
        block(cast,side(-.197,.494,z),.084,.148,.055,0x36546a,.016)
        # An intake and a darkened tubular exhaust on the carburettor side.
        curve(intake,[(.087,.624,z),(.171,.641,z),(.21,.631,blend(z,-1.074,.53)),(.203,.627,-1.071)],
              .018,STEEL,8,3)
        curve(exhaust,[(.097,.59,z),(.191,.559,z),(.261,.43,z+.022),(.223+.042*i,.357,-.874+.012*i),
                       (.194+.053*i,.27,-.719)],.021,0x705548,8,3)
    block(intake,deck(.19,.615,-1.068),.113,.132,.054,TIN,.014)
    block(cast,deck(.19,.666,-1.068),.091,.117,.04,BLACK,.012)
    for s in [-1,1]:
        brace.pipe([(s*.114,.456,-1.196),(s*.307,.357,-1.191),(s*.359,.315,-1.191)],.034,DARK,8)
    # Long valve cover, pressed central dish, perimeter flange, washers.
    f=deck(center,.677,-1.088)
    block(lid,f,.205,.496,.009,BLACK,.032)
    block(head,moved(f,0,0,.008),.2,.492,.008,ALLOY,.032)
    shape=[(.199,.488,.013),(.19,.48,.023),(.171,.454,.026),
           (.153,.44,.078),(.142,.428,.09),(.131,.417,.094)]
    rows=[[f(x,z,d) for x,z in rounded(w,l,.041,4)] for w,l,d in shape]
    shade=0x646c73 if jig.six else 0x505c66
    lid.grid(rows,shade,True)
    lid.face(rows[-1],shade)
    for i in [-1,1]:
        for z in [-.185,-.065,.061,.18]:
            bolt(stud,moved(f,.089*i,z,.023),.0062)
    # Low ribs and a die-stamped arrow on the front of the cover.
    for i in [-1,0,1]:
        block(lid,moved(f,.029*i,-.065,.093),.012,.225,.006,0x707980,.005)
    oil=moved(f,0,.131,.093)
    plug(lid,oil,.039,.01,BLACK,20)
    cap.spin(oil,[(.036,.006),(.037,.016),(.034,.022),(.027,.023)],TIN,20,True)
    block(cap,moved(oil,0,0,.022),.065,.017,.012,ALLOY,.005)
    for s in [-1,1]:
        block(cap,moved(oil,.035*s,0,.015),.019,.025,.006,TIN,.006)
    # Timing chain case, V belt and mechanical water pump.
    block(timing,front(center,.518,-1.387),.239,.351,.065,IRON,.046)
    pulleys=[(center,.415,.068),(.206,.501,.042),(center,.611,.05)]
    for x,y,r in pulleys:
        face=front(x,y,-1.382)
        timing.spin(face,[(r,-.012),(r,-.046),(r*.96,-.05)],RUBBER,18,True)
        shaft.spin(face,[(r*.81,-.049),(r*.78,-.054),(r*.56,-.054),(r*.47,-.051)],STEEL,18,True)
        bolt(shaft,lambda a,b,d:face(a,b,-.052-d),.009,SATIN)
    belt=[(-.091,.415),(-.075,.611),(-.058,.65),(-.012,.66),(.22,.54),(.246,.501),
          (.234,.467),(.012,.353),(-.024,.345),(-.068,.357),(-.091,.415)]
    timing.grid([[(x,y,z) for x,y in belt] for z in [-1.399,-1.424]],BLACK)
    case=front(.206,.501,-1.32)
    intake.spin(case,[(.06,-.043),(.062,.037),(.059,.057)],SATIN,16,True)
    for i in range(8):
        a=tau*i/8
        timing.pipe([case(.061*cos(a),.061*sin(a),d) for d in [-.025,.024]],.004,RUBBER,5)


def air_cleaner(jig):
    pan=jig.part('50  Air cleaner · lower shell and intake','trim')
    lid=jig.part('51  Air cleaner · pressed lid','trim')
    metal=jig.part('51  Air cleaner · studs','metal')
    label=jig.part('51  Air cleaner · inspection mark','trim')
    f=deck(.19,.689,-1.065)
    pan.spin(f,[(.04,-.004),(.109,-.004),(.147,.009),(.162,.022),(.164,.033),(.164,.084),
                (.169,.088),(.169,.094),(.161,.098)],0x222830,40,True)
    lid.spin(f,[(.169,.094),(.172,.097),(.172,.101),(.169,.104),(.161,.105),(.156,.1),(.129,.101),
                (.123,.104),(.119,.109),(.112,.11),(.106,.103),(.084,.101),(.033,.114),
                (.022,.116),(.011,.116)],0x343b42,44,True)
    for i in range(3):
        a=tau*i/3-pi/2
        x,y=.092*cos(a),.092*sin(a)
        plug(lid,moved(f,x,y,.1),.014,.007,IRON,14)
        bolt(metal,moved(f,x,y,.107),.0062,BRIGHT)
    stamp=moved(f,.051,-.031,.112)
    plug(label,stamp,.021,.001,0x0077a0 if jig.six else 0xae3623,20)
    for i in range(-1,2):
        label.face([stamp(u,.006*i+v,.0016) for u,v in [(-.012,-.0015),(.012,-.0015),(.012,.0015),(-.012,.0015)]],PORCELAIN)
    # Oval preheater snorkel narrowing into the thermostatic inlet.
    def oval(z,w,h,x,d):
        return [f(x+w*cos(tau*i/16),-z,d+h*sin(tau*i/16)) for i in range(16)]
    rows=[oval(*q) for q in [(.128,.066,.035,0,.054),(.164,.056,.033,.002,.051),(.27,.04,.032,.012,.041),
                      (.297,.039,.032,.018,.039),(.303,.042,.034,.02,.038),(.311,.041,.033,.021,.037),
                      (.312,.034,.026,.021,.037),(.29,.034,.026,.019,.038)]]
    pan.grid(rows,0x30373f,True)
    pan.face(rows[-1],BLACK)
    lid.pipe([f(.003,-.165,.084),f(.008,-.207,.079),f(.015,-.264,.072)],.0035,IRON,6)
    curve(pan,[(.305,.726,-.995),(.353,.658,-.979),(.351,.512,-1.038),(.264,.414,-1.106)],.023,DARK,10)
    curve(pan,[(.047,.724,-1.143),(.075,.742,-1.143),(.104,.707,-1.122)],.015,RUBBER,9)

def electrical(jig):
    battery=jig.part('52  Battery · case and cells','trim')
    clamps=jig.part('52  Battery · terminals','metal')
    loom=jig.part('53  Battery and starter · cables','trim')
    distributor=jig.part('54  Ignition · distributor','trim')
    steel=jig.part('54  Ignition · distributor clips','metal')
    leads=jig.part('54  Ignition · HT leads','trim')
    relay=jig.part('55  Electrics · fuse and relay bank','trim')
    fasteners=jig.part('55  Relay fasteners','metal')
    # Passenger-side battery in a diagonal clamping tray.
    f=deck(.405,.518,-1.402,-.44)
    block(clamps,f,.276,.193,.0204,STEEL,.014)
    block(battery,moved(f,0,0,.0196),.255,.173,.176,0x292f38,.012)
    block(battery,moved(f,0,0,.184),.262,.178,.021,BLACK,.012)
    block(battery,moved(f,0,0,.2036),.254,.173,.011,0xd5d6ca,.008)
    block(battery,moved(f,.002,-.039,.213),.149,.067,.0022,0x114571,.005)
    # Cell caps, polarity markings and a crosswise hold-down bar.
    for j in range(6):
        x=(j-2.5)*.037
        plug(battery,moved(f,x,.014,.212),.012,.0065,0x4d5865,10)
        battery.pipe([f(x+u,.014,.219) for u in [-.008,.008]],.0017,BLACK,4)
    for i in range(3):
        x=.04+i*.016
        plug(battery,moved(f,x,-.046,.215),.005,.0017,[AMBER,RED,WHITE][i],8)
        block(battery,moved(f,-.015,-.025-.012*i,.215),.078-.008*i,.004,.0016,WHITE,.0016,1)
    block(clamps,moved(f,0,.045,.2125),.285,.016,.007,STEEL,.004)
    for s in [-1,1]:
        x=.136*s
        clamps.pipe([f(x,.045,.006),f(x,.045,.22)],.003,STEEL,6)
        bolt(clamps,moved(f,x,.045,.2204),.005)
        terminal=moved(f,.101*s,-.046,.21)
        plug(clamps,terminal,.012,.024,ALLOY)
        block(clamps,moved(terminal,.01*s,0,.009),.046,.029,.011,STEEL,.006)
        bolt(clamps,moved(terminal,.022*s,0,.018),.0047)
        if s<0:
            block(battery,moved(terminal,0,0,.0192),.039,.037,.011,RED,.007)
            for w,l in [(.022,.004),(.004,.022)]:
                block(battery,moved(terminal,0,0,.031),w,l,.001,WHITE,.001,1)
    curve(loom,[f(-.123,-.046,.226),f(-.148,-.05,.224),(.281,.663,-1.383),(.303,.574,-1.31),
                (.323,.457,-1.219),(.217,.437,-1.223)],.0073,RED)
    curve(loom,[f(.12,-.046,.227),f(.149,-.055,.228),(.626,.694,-1.513),(.63,.615,-1.538),(.64,.574,-1.563)],.008,BLACK)
    # Four leads diverge from the distributor, with separate moulded boots.
    cap=deck(-.231,.563,-1.169)
    plug(steel,cap,.04,.041,STEEL,18)
    plug(distributor,moved(cap,0,0,.04),.047,.059,0x5b3025,18)
    for i in [-1,1]:
        block(steel,moved(cap,.046*i,0,.024),.006,.016,.064,ALLOY,.002)
    cable=0x97261b if not jig.six else 0x263d58
    for i in range(4):
        a=tau*i/4+.59
        x,z=.027*cos(a),.027*sin(a)
        plug(distributor,moved(cap,x,z,.095),.009,.03,BLACK,10)
        port=-.904-.104*i
        collar(steel,(-.146,.638,port),(-.164,.663,port),.009,PORCELAIN)
        boot=(-.187,.691,port)
        distributor.pipe([(-.164,.659,port),boot],.0114,DARK,9)
        curve(leads,[cap(x,z,.12),cap(x,.033*sin(a),.151),(-.254+i*.013,.733+.008*i,blend(-1.16,port,.4)),
                     (-.22,.739+i*.009,port),boot],.0043,cable,7,4)
    plug(distributor,moved(cap,0,0,.099),.01,.033,RUBBER)
    coil=deck(-.461,.538,-.949)
    plug(steel,coil,.031,.145,STEEL,18)
    plug(distributor,moved(coil,0,0,.14),.033,.028,0x814329)
    plug(distributor,moved(coil,0,0,.16),.011,.033,BLACK)
    curve(leads,[cap(0,0,.127),cap(0,0,.19),(-.301,.771,-1.145),(-.408,.744,-1.064),
                 (-.455,.759,-.964),coil(0,0,.19)],.0047,cable)
    # Low-voltage harness, clips and three relays mounted on the inner wing.
    for i in range(3):
        f=deck(.594,.645,-.812-i*.049)
        block(relay,f,.073,.043,.064,BLACK,.005)
        block(relay,moved(f,0,0,.0625),.067,.037,.007,IRON,.003)
        bolt(fasteners,moved(f,.022,0,.068),.004)
        for q in [-1,1]:
            curve(loom,[f(-.032,q*.007,.039),f(-.059,q*.008,.026),(.521+i*.009,.704+q*.004,-.915+i*.012),(.458+i*.01,.737+q*.005,-.855+i*.006)],
                  .003,RED if q<0 else DARK,5)
    for i in [-1,1]:
        curve(loom,[(.586+i*.009,.68,-1.443),(.624+i*.01,.743,-1.29),(.632+i*.009,.735,-1.048),(.568+i*.009,.72,-.953),
                  (.45,.74+i*.012,-.855),(.377,.731+i*.012,-.809),(.297,.726+i*.012,-.697)],
              .0074,BLACK if i==1 else IRON)
    block(relay,deck(-.594,.651,-.866,.17),.09,.136,.071,DARK,.009)
    for i in range(5):
        block(relay,deck(-.594,.721,-.866+(i-2)*.019),.058,.006,.004,IRON,.002,1)

def cooling(jig):
    copper=jig.part('56  Radiator · heat exchanger','metal')
    core=jig.part('56  Radiator · fins and cowl','trim')
    hose=jig.part('57  Water lines · hoses','trim')
    bands=jig.part('57  Water lines · clamps','metal')
    overflow=jig.part('58  Expansion and washer bottles','trim')
    clip=jig.part('58  Reservoir · carrier','metal')
    block(core,front(0,.498,-1.569),.577,.39,.059,BLACK,.021)
    block(copper,deck(0,.669,-1.533),.569,.093,.055,IRON,.017)
    for i in [-1,1]:
        block(copper,deck(.28*i,.323,-1.527),.033,.085,.365,STEEL,.008)
        bolt(bands,deck(.268*i,.724,-1.533),.006)
    for j in range(-18,19):
        block(core,front(.0142*j,.496,-1.513),.006,.33,.008,0x454d55,.002,1)
    plug(copper,deck(-.187,.721,-1.533),.025,.012,ALLOY,18)
    plug(copper,deck(-.187,.732,-1.533),.031,.009,TIN,12)
    block(bands,deck(-.187,.74,-1.533),.068,.017,.006,BRIGHT,.004)
    fan=front(.013,.485,-1.51)
    core.spin(fan,[(.178,0),(.18,.01),(.176,.047),(.161,.047),(.161,.008)],DARK,32)
    plug(core,fan,.056,.065,IRON,16)
    for j in range(7):
        a=tau*j/7
        def blade(r,t,d):
            return fan(r*cos(a+t),r*sin(a+t),d)
        core.grid([[blade(r,angle+u,d+v) for r,angle in [(.047,0),(.095,.03),(.153,.195)]]
                   for u,v,d in [(-.14,0,.016),(.038,.012,.016),(.29,.024,.016)]],0x404950)
    # Flexible top hose rolls over the belt and drops to the pump.
    curve(hose,[(-.199,.686,-1.524),(-.199,.681,-1.46),(-.179,.674,-1.406),(-.028,.677,-1.378),
                (.084,.668,-1.367),(.113,.647,-1.317),(.106,.634,-1.294)],.022,RUBBER,12,5)
    collar(bands,(-.199,.683,-1.48),(-.199,.682,-1.467),.0238)
    collar(bands,(.109,.656,-1.344),(.113,.651,-1.331),.0235)
    curve(hose,[(.212,.363,-1.515),(.214,.372,-1.438),(.159,.408,-1.425),(.113,.476,-1.409),(.098,.476,-1.335)],.023,BLACK,9)
    # Coolant bottle up against the bulkhead, washer tank on the front apron.
    for i,(x,y,z,w,l,h) in enumerate([(-.48,.637,-.958,.141,.15,.123),(-.469,.582,-1.411,.156,.137,.12)]):
        f=deck(x,y,z,.066 if i==0 else -.34)
        block(overflow,f,w,l,h*.67,0x80999f if not i else 0x738698,.036,3)
        block(overflow,moved(f,0,0,h*.654),w+.001,l+.001,h*.346,0xc6ccbf if not i else PLASTIC,.036,3)
        block(overflow,moved(f,0,0,h*.64),w+.008,l+.008,.01,0xa9b5b2,.036,3)
        neck=moved(f,.014 if not i else -.034,-.024,h-.004)
        plug(overflow,neck,.024,.021,PORCELAIN)
        plug(overflow,moved(neck,0,0,.019),.028,.016,RUBBER if not i else BLUE,20)
        for s in [-1,1]:
            clip.pipe([f(s*(w*.5+.003),.011,-.015),f(s*(w*.5+.005),.011,h-.033),
                       f(s*(w*.5-.009),.011,h)],.005,STEEL,6)
        block(clip,moved(f,0,0,-.01),w+.022,l*.5,.015,STEEL,.007)
    connections=jig.part('58  Reservoir hose and washer feed','trim')
    curve(connections,[(-.487,.702,-1.049),(-.421,.695,-1.177),(-.369,.65,-1.394),
                (-.287,.679,-1.461),(-.206,.711,-1.513),(-.187,.728,-1.529)],.0085,0x713734,8,4)
    curve(connections,[(-.575,.661,-1.355),(-.617,.673,-1.322),(-.646,.731,-1.177),(-.649,.72,-.93),
                (-.609,.758,-.775)],.0046,BLACK,6)


def hydraulics(jig):
    booster=jig.part('59  Vacuum servo and master cylinder','trim')
    metal=jig.part('59  Brake hardware · castings','metal')
    fluid=jig.part('60  Brake and clutch reservoirs','trim')
    lines=jig.part('61  Hydraulic lines','metal')
    hose=jig.part('61  Vacuum and brake hoses','trim')
    servo=front(-.314,.624,-.697)
    booster.spin(servo,[(.083,0),(.109,-.024),(.114,-.047),(.114,-.079),(.119,-.083),(.117,-.091),
                        (.103,-.094),(.092,-.112),(.041,-.129)],IRON,24,True)
    metal.spin(servo,[(.046,-.117),(.046,-.142),(.024,-.147),(.024,-.281),(.019,-.308)],STEEL,14,True)
    for i in [-1,1]:
        bolt(metal,lambda a,b,d:servo(.033*i+a,b,-.143-d),.006,ALLOY)
    for i,(x,r) in enumerate([(-.413,.036),(-.494,.028)]):
        f=deck(x,.714,-.835)
        plug(fluid,f,r,.089,PLASTIC,20)
        plug(fluid,moved(f,0,0,.048),r+.003,.008,0xcebca4)
        plug(fluid,moved(f,0,0,.084),r+.002,.018,0x262b30,16)
        plug(fluid,moved(f,0,0,.1),r*.73,.004,IRON)
        block(metal,moved(f,0,.031,.026),2*r+.021,.055,.014,ALLOY,.005)
        curve(hose,[f(0,0,.002),f(.012,-.008,-.029),(-.379,.677,-.913-i*.048),(-.319,.646,-.902-i*.051)],
              .008,0x85372b)
    for i in range(3):
        z=-.891-i*.039
        collar(metal,(-.326,.624,z),(-.35,.624,z),.009,TIN,6)
        curve(lines,[(-.344,.624,z),(-.374,.62,z),(-.393-.009*i,.592,z-.013),(-.373-i*.015,.55,-1.045),
                     (-.381,.424,-1.137-.02*i),(-.476,.388,-1.137-.02*i)],.0038,TIN,6)
    curve(hose,[(-.26,.689,-.791),(-.237,.739,-.822),(-.164,.786,-.805),(.068,.809,-.811),
                (.136,.753,-.838),(.178,.631,-.882)],.009,BLACK,8,4)

def inner_lid(jig):
    """Stamped X and perimeter frame follow the actual double-curved lid."""
    plate=jig.part('62  Bonnet · inner pressing','paint',mirror=True,joint=1)
    pads=jig.part('63  Bonnet · acoustic felt','trim',mirror=True,joint=1)
    hinge=jig.part('64  Bonnet · hinge straps','metal',mirror=True,joint=1)
    catch=jig.part('65  Bonnet · spring latch','metal',joint=1)
    stop=jig.part('65  Bonnet · buffers','trim',mirror=True,joint=1)
    base=jig.part('66  Bonnet · hinge bracket','metal',mirror=True)
    points=jig.data['bonnet']
    def loc(x,t,h):
        k=next(i for i,row in enumerate(points[1:]) if row[0]>=t-1e-6)
        a,b=points[k:k+2]
        w,y,z=(blend(m,n,(t-a[0])/(b[0]-a[0])) for m,n in zip(a[1:],b[1:]))
        return x,y+(.023 if jig.six else .017)*(1-(x/w)**2)-h,z
    spans=[.012,.03,.058,.081,.126,.202,.31,.46,.61,.73,.8,.856,.892,.911,.924]
    us=[0,.067,.19,.298,.382,.48,.538,.61,.629]
    # Hem, longitudinal box section and cross members are separate from
    # the outer panel. All wiring and bolts follow the front hinge.
    plate.grid([[loc(x,t,d) for t in spans] for x,d in
                 [(.58,.006),(.586,.016),(.603,.019),(.641,.019),(.653,.013),(.66,.002)]],0xc7ccce)
    for t,w in [(.056,.037),(.82,.019),(.911,.017)]:
        plate.grid([[loc(x,t+w*k,d) for x in us] for k,d in [(-1,.009),(-.87,.016),(-.67,.021),
                    (.68,.021),(.91,.015),(1,.009)]],0xd7d9e2)
    for reverse in [False,True]:
        v=list([.095,.128,.211,.31,.46,.608,.727,.797])
        def pos(t,k,d):
            f=(t-.095)/.702
            u=1-f if reverse else f
            return loc(.023+.524*u+.029*k,t,d+(.004 if reverse else 0))
        plate.grid([[pos(t,k,d) for t in v] for k,d in
                    [(-1,.011),(-.84,.017),(-.68,.02),(.65,.02),(.84,.017),(1,.011)]],0xe8edef)
    # Ribbed lower skirt over the grille and acoustic liner.
    pads.grid([[loc(x,t,.0125) for x in us[:-1]] for t in spans[4:11]],0x313841)
    for i in range(5):
        x=.126+.094*i
        pads.spin(lambda a,b,d:loc(x+a,.207+b,d),[(.009,.012),(.009,.015),(.006,.017)],0x161b22,9,True)
    for z in [.135,.885]:
        stop.spin(lambda a,b,d:loc(.613+a,z+b,d),[(.018,.015),(.018,.026),(.015,.03)],RUBBER,10,True)
    def underside(x,t):
        return lambda u,v,d:loc(x+u,t+v,d)
    mount=underside(.484,.081)
    block(hinge,mount,.046,.132,.005,ALLOY,.009)
    for t in [.047,.116]:
        bolt(hinge,moved(underside(.484,t),0,0,.02),.008)
    x,y,z=jig.data['hinges'][1]['at']
    # Straps overlap on either side of the pin without a floating follower.
    hinge.pipe([(.487,y,z),loc(.486,.039,.022),loc(.486,.104,.023)],.008,STEEL,7)
    base.pipe([(.463,y,z),(.504,y,z)],.011,STEEL,10)
    base.pipe([(.469,y,z),(.469,.728,-1.63),(.469,.736,-1.597)],.01,STEEL,7)
    latch=underside(0,.9)
    block(catch,moved(latch,0,0,.0186),.085,.055,.008,STEEL,.01)
    catch.pipe([latch(-.021,0,.026),latch(-.021,0,.046),latch(-.014,0,.054),
                latch(.014,0,.054),latch(.021,0,.046),latch(.021,0,.026)],.004,ALLOY,8)


def build(jig):
    support(jig)
    four(jig)
    air_cleaner(jig)
    electrical(jig)
    cooling(jig)
    hydraulics(jig)
    inner_lid(jig)
