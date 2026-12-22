"""Baltym, series 1. Separate press tools for 2105 / 2106 / 2104.

The dimensions adapt to the game's axle jig. Profiles give actual folded
edges, not normal-map stripes. Fine hardware is omitted on other drivers.
"""
from math import cos, sin, pi
from press import (BLACK, RUBBER, SATIN, BRIGHT, AMBER, WHITE, blend, ramp, rgb)


def shift(f,x,y):
    return lambda u,v,d:f(x+u,y+v,d)


def decks(jig, front=True):
    """Rolled edges with a proper shut line, longitudinal stiffeners and
    low ribs on the boot. The edge of each wing follows the game body."""
    if not front and jig.estate:
        return
    six=jig.six
    tag='01  Bonnet' if front else '02  Boot'
    joint=1 if front else 6
    sheet=jig.part(tag+' · pressed sheet','paint', mirror=True, fine=True,joint=joint)
    lip=jig.part(tag+' · folded seam','trim',mirror=True, fine=True)
    points=jig.data['bonnet' if front else 'boot']
    tip=1 if front else -1
    station=lambda t: next(i for i,row in enumerate(points[1:]) if row[0]>=t-1e-7)

    def sample(t,u,h=0):
        k=station(t)
        a,b=points[k:k+2]
        w,y,z=(blend(v,q,(t-a[0])/(b[0]-a[0])) for v,q in zip(a[1:],b[1:]))
        crown=(.023 if six else .017)*(1-u*u)
        bead=(1-t)**22
        # The 06 has a raised central spine flanked by two swages. On
        # the 05/04 the broad centre sits lower, inside parallel shoulders.
        if front and six:
            contour=(.014*ramp(.169,.115,u)+.011*ramp(.42,.65,u)*ramp(.724,.653,u)
                     -.003*ramp(.09,.134,u)*ramp(.24,.176,u))
        elif front:
            contour=(.013*ramp(.45,.52,u)*ramp(.91,.568,u)
                     -.006*ramp(.202,.406,u)*ramp(.525,.46,u))
        else:
            contour=.007*ramp(.48,.748,u)*ramp(.889,.775,u)
        shut=.0046*ramp(.924,.945,u)*ramp(.969,.947,u)
        radius=.007*ramp(.969,1,u)
        y+=crown+contour*ramp(.025,.206,t)*ramp(1,.916,t)+.002*bead-shut-radius*ramp(.02,.23,t)
        return (u*w,y+h,z-tip*.014*(1-u*u)*bead)

    cols=([0,.086,.113,.14,.183,.29,.431,.574,.633,.657,.68,.732,.82] if six
          else [0,.11,.24,.372,.434,.466,.488,.51,.531,.563,.687,.764,.841])
    if not front:
        cols=[0,.231,.431,.594,.71,.741,.768,.807,.888]
    cols+=[.908,.928,.938,.945,.953,.962,.976,.991,1]
    ts=[r[0] for r in points] if front else [0,.026,.082,.128,.2,.31,.46,.61,.8,.88,.94,1.]
    rows=[[sample(t,u) for u in cols] for t in ts]
    # Close the return behind the wing and the slight difference between
    # the anchor interpolation and the valance's sampling.
    # Split the moving lid from the two fixed wing rails. Both folded
    # edges descend into the shut line with the rubber strip in the gap.
    if front:
        rail=jig.part('01  Wings · rain channel','paint',mirror=True,fine=True)
        idx=cols.index(.938)
        rails=[r[idx+1:] for r in rows]
        rail.grid(rails,WHITE)
        rail.grid([[r[0] for r in rails],[(r[0][0],r[0][1]-.014,r[0][2]) for r in rails]],0xc3c5cc)
        outside=[r[-1] for r in rails]
        rail.grid([outside,[(x+.001,y+.01,z) for x,y,z in outside]],WHITE)
        # The vents rise with the lid. Wipers sit on a separate fixed cowl.
        inner=cols[:idx+1]
        lip.grid([[sample(t,u,.001) for t in ts] for u in [.942,.944,.946]],0x181a1d)
        cowl=jig.part('03  Cowl · fixed deck','paint',mirror=True,fine=True)
        cowl_rows=[[sample(t,u) for u in inner] for t in [.94,.964,.982,1.]]
        cowl.grid(cowl_rows,WHITE)
        cowl.grid([cowl_rows[0],[(x,y-.015,z) for x,y,z in cowl_rows[0]]],0x9a9da5)
        lip.grid([[sample(t,u,-.003) for u in inner] for t in [.935,.941]],0x11181c)
        rows=[[sample(t,u) for u in inner] for t in ts if t<=.925]
        rows.append([sample(.934,u) for u in inner])
    else:
        # Fixed gutter and parcel shelf under the rear window. The centre
        # panel, its rolled edges and rear return belong to the sixth pivot.
        idx=cols.index(.938)
        rail=jig.part('02  Deck · quarter return','paint',mirror=True,fine=True)
        cols_in=cols[:idx+1]
        rails=[r[idx+1:] for r in rows]
        rail.grid(rails,WHITE)
        outer=[r[-1] for r in rails]
        rail.grid([outer,[(x+.001,y+.01,z) for x,y,z in outer]],WHITE)
        rail.grid([[r[0] for r in rails],[(r[0][0]-.004,r[0][1]-.016,r[0][2]) for r in rails]],0x9eacbf)
        sill=[[sample(t,u) for u in cols_in] for t in [.884,.935,.972,1.]]
        rail.grid(sill,WHITE)
        rail.grid([sill[0],[(x,y-.012,z) for x,y,z in sill[0]]],0x84929d)
        lip.grid([[sample(t,u,-.003) for t in ts] for u in [.937,.941,.947]],BLACK)
        rows=[[sample(t,u) for u in cols_in] for t in ts if t<.88]
        rows.append([sample(.876,u) for u in cols_in])
    sheet.grid(rows,WHITE)
    sheet.grid([rows[0],[(x,y-.012,z+tip*.0018) for x,y,z in rows[0]]],0xd1d5db)
    edge=[r[-1] for r in rows]
    if front:
        sheet.grid([edge,[(x-.001,y-.009,z) for x,y,z in edge]],0xacb2bd)
        sheet.grid([rows[-1],[(x,y-.012,z-.0018) for x,y,z in rows[-1]]],0xb8c2c8)
    else:
        sheet.grid([edge,[(x-.001,y-.012,z) for x,y,z in edge]],0xa7b1b7)
        sheet.grid([rows[-1],[(x,y-.014,z+.003) for x,y,z in rows[-1]]],0xa1aebb)
    if not front:
        gap=.88
        lip.grid([[sample(t,u,-.0028) for u in cols if u<=.938] for t in [gap-.005,gap+.005]],BLACK)
    if not front:
        return
    # Tapered intake slots, pressed cover and two washer jets.
    louvre=jig.part('03  Cowl · slots','trim',mirror=True,fine=True,joint=1)
    for j in range(19 if six else 16):
        u=.19+j*.0178
        louvre.grid([[sample(t,u+a,.0024) for a in [0,.0097]] for t in [.848,.882,.916]],BLACK)
    highlight=jig.part('03  Cowl · rolled edges','paint',mirror=True,fine=True,joint=1)
    for j in range(19 if six else 16):
        u=.19+j*.0178
        highlight.grid([[sample(t,u+a,h) for a,h in [(.0097,.0024),(.012,.0044),(.017,.001)]]
                        for t in [.848,.883,.916]],0xd2d6da)
    nozzle=sample(.951,.399 if six else .353)
    jet=jig.part('03  Cowl · washer jet','trim',mirror=True,fine=True)
    jet.bezel(lambda u,v,d:(nozzle[0]+u,nozzle[1]+d,nozzle[2]+v),
                  .024,.015,.005, [(.0,-.001),(.002,.006),(.005,.01)],RUBBER,1,True)
    # Flush competition fasteners fit only a racing build.
    pins=jig.part('04  Quarter turn · stud','metal',mirror=True,fine=True,race=True,joint=1)
    clips=jig.part('04  Quarter turn · spring','trim',mirror=True,fine=True,race=True,joint=1)
    x,y,z=sample(.169,.851)
    def pin(a,b,d):
        return x+a,y+d+.105*b-.069*a,z+b
    pins.spin(pin,[(.019,-.004),(.019,.005),(.016,.008)],BRIGHT,12,True)
    pins.spin(pin,[(.007,.006),(.006,.015)],SATIN,7,True)
    clips.pipe([pin(-.005,-.014,.017),pin(0,.012,.017),pin(.007,.023,.017),
                pin(.001,.028,.017),pin(-.004,.01,.017),pin(.004,-.011,.017)],.0018,BLACK,4)


def sides(jig):
    """Handles, lock barrels, pillar vents and glass in a separate shell."""
    c=jig.six
    sockets=jig.data['sockets']
    for name,z in [('Front',.222),('Rear',1.101)]:
        points=sockets[str(z)]
        def bowl(u,v,t):
            y=.802+v
            k=next(i for i,p in enumerate(points[1:]) if p[1]>y-.00001)
            (x0,y0,_),(x1,y1,_)=points[k:k+2]
            return blend(x0,x1,(y-y0)/(y1-y0))+t,y,z+u
        joint=2 if name=='Front' else 4
        handle=jig.part('05  '+name+' door · seal','trim',mirror=True,joint=joint)
        lever=jig.part('05  '+name+' door · lever','metal',mirror=True,joint=joint)
        handle.bezel(bowl,.175,.067,.012,[(0,-.004),(.001,.005),(.006,.011),(.014,-.002)],
                     BLACK,2,True)
        if c:
            lever.bezel(bowl,.173,.064,.01,[(0,.005),(.003,.013),(.006,.013),(.009,.008)],BRIGHT,2)
        # The upper paddle rolls over the edge of a dark finger cup.
        h=[(-.076,.002),(-.067,.009),(-.049,.013),(0,.014),(.049,.013),(.067,.009),(.076,.002)]
        rows=[[bowl(u,v,d+rise) for u,rise in h] for v,d in
              [(-.012,.008),(-.009,.014),(-.006,.018),(.009,.019),(.018,.011),(.021,.007)]]
        lever.grid(rows,BRIGHT if c else 0xafb8bc)
        for k in (0,-1):
            lever.face([row[k] for row in rows],SATIN)
        handle.grid([[bowl(u,v,.0205+rise) for u,rise in h] for v in [-.006,-.002]],0x29333a)
    rim=jig.part('06  Lock · barrel','metal',mirror=True,joint=2)
    key=jig.part('06  Lock · keyway','trim',mirror=True,joint=2)
    x,y,z=sockets['0.268'][3]
    def lock(u,v,t):
        return x+t,y+v,z+u
    key.spin(lock,[(.014,-.005),(.014,.006)],BLACK,12,True)
    rim.spin(lock,[(.0128,.005),(.012,.009),(.009,.01)],BRIGHT,14,True)
    key.face([lock(u,v,.0115) for u,v in [(-.0018,-.007),(.0018,-.007),(.0012,.006),(-.0012,.006)]],BLACK)
    if not jig.estate:
        vent=jig.part('07  C-pillar · extraction','trim',mirror=True)
        edge=jig.part('07  C-pillar · surround','metal' if c else 'trim',mirror=True)
        def pillar(a,h,t):
            return .762-(.071+h)*.213+t,.961+h,1.36+a-.718*h
        vent.bezel(pillar,.184,.089,.013,[(0,-.003),(.002,.007),(.006,.009)],BLACK,2,True)
        edge.bezel(pillar,.188,.092,.014,[(0,.003),(.003,.012),(.007,.012),(.009,.009)],
                   BRIGHT if c else 0x434a50,2)
        for i in range(5):
            v=-.031+i*.0152
            vent.grid([[pillar(a,v+h,d) for a in [-.081,.081]]
                       for h,d in [(0,.008),(.001,.016),(.004,.016),(.009,.009)]],0x30343a)
        # Small rear reflectors on the export trim.
        x,y,z=sockets['2.046'][3]
        loc=lambda u,v,t:(x+t-.108*v-.034*u,y+v,z+u)
        edge.bezel(loc,.093,.031,.006,[(0,-.004),(.002,.005),(.005,.007)],SATIN,1,True)
        vent.lens(loc,.08,.021,.005,.009,0xb72819,.002,1)
    # Pivot and tapered stalk. A black surround separates the silvered
    # mirror from the painted die-cast / textured thermoplastic casing.
    m=jig.data['mirror']
    x,y,z=m['x']+.028,m['y']+.004,m['z']
    a=m['angle']
    def loc(u,v,d):
        return x+u*cos(a)+d*sin(a),y+v-.029*d,z-u*sin(a)+d*cos(a)
    mirror=jig.part('08  Mirror · housing','metal' if c else 'trim',mirror=True,joint=2)
    rubber=jig.part('08  Mirror · joint','trim',mirror=True,joint=2)
    silver=jig.part('08  Mirror · silver','metal',mirror=True,joint=2)
    stem=mirror if c else rubber
    stem.pipe([(.741,.907,z+.02),(.797,.928,z+.007),loc(-.049,-.031,-.004)],.015,
              SATIN if c else RUBBER,7)
    rubber.pipe([(.751,.903,z+.019),(.779,.915,z+.014)],.024,BLACK,8)
    mirror.bezel(loc,.161,.097,.022,[(.003,.028),(0,.012),(.003,-.018),(.011,-.033),(.018,-.038)],
                 BRIGHT if c else 0x232a30,3,True)
    rubber.bezel(loc,.151,.087,.015,[(0,.012),(.001,.032),(.005,.032),(.008,.024)],BLACK,2,True)
    silver.lens(loc,.138,.074,.01,.027,0x94a6b2,.003,3)


def nose(jig):
    c=jig.six
    sx,y,z=jig.size['lamp']

    def panel(u,v,d):
        taper=(.012 if c else .008)*(u/.75)**8
        return u,y+v,z-d-.055*v+taper

    bed=jig.part('10  Grille · carrier','trim')
    band=jig.part('10  Grille · border','metal' if c else 'trim')
    grille=jig.part('10  Grille · horizontal vanes','metal' if c else 'trim')
    bars=jig.part('10  Grille · uprights','metal' if c else 'trim')
    core=jig.part('10  Grille · radiator','trim',fine=True)
    # The black backing extends into the steel. The surround follows a slight
    # bow to wrap the tips around the leading edges of the wings.
    w,h=(1.498,.225) if c else (1.502,.218)
    bed.bezel(panel,w,h,.021,[(0,-.063),(.001,.005),(.004,.011),(.01,.012),(.013,.005)],BLACK,3,True)
    band.bezel(panel,w-.004,h-.002,.02,[(0,.008),(.004,.018),(.009,.02),(.013,.012)],
               BRIGHT if c else 0x282d33,3)
    gw=.704 if c else .726
    band.bezel(panel,gw,.202 if c else .194,.01,[(0,.01),(.004,.022),(.01,.021),(.012,.01)],
               0xc0c6c7 if c else 0x24292d,2)
    # The radiator is visible in shadow through the openings. Keep slat
    # thickness finite so the underside stays shaded from a low camera.
    for j in range(14):
        x=(j-6.5)*.042
        core.face([panel(x+du,v,.008) for du,v in ((-.018,-.085),(.018,-.085),(.018,.085),(-.018,.085))],
                  0x293139 if abs(x)<.221 else 0x161a20)
    count=9 if c else 7
    for j in range(count):
        v=(j/(count-1)-.5)*.161
        x=gw*.5-.009
        profile=([(-.004,.013),(-.002,.024),(.001,.025),(.004,.017)] if c else
                 [(-.006,.011),(-.003,.028),(.002,.029),(.006,.019)])
        def tint(i,k):
            return [0x525d65,0xa2a8b1,0xe2e8eb,0x525e6c][k] if c else [0x10151a,0x191d21,0x444b51,0x191e23][k]
        grille.grid([[panel(u,v+b,d-.004*(u/x)**2) for u in [-x,0,x]] for b,d in profile],tint)
    count=17 if c else 8
    for j in range(1,count):
        x=(j/count-.5)*(gw-.017)
        bars.grid([[panel(x+dx,v,d) for v in [-.092,.092]]
                   for dx,d in [(-.0028,.009),(-.0016,.019),(.0019,.019),(.0029,.009)]],
                  0xb0b6bb if c else 0x30373b)
    badge=jig.part('11  Crest · chrome','metal')
    bed.bezel(panel,.07,.101,.008,[(0,.009),(.002,.035),(.005,.037)],0x13171a,2,True)
    badge.bezel(panel,.063,.092,.005,[(0,.035),(.002,.039),(.005,.039),(.006,.036)],BRIGHT,2)

    box=jig.part('12  Optics · sockets','trim',mirror=True)
    chrome=jig.part('12  Optics · light traps','metal',mirror=True)
    lamp=jig.part('12  Optics · dipped beam','beam',mirror=True)
    marker=jig.part('12  Optics · pilot and indicator','emissive',mirror=True)
    screws=jig.part('12  Optics · screws','metal',mirror=True,fine=True)
    if not c:
        loc=shift(panel,.547,0)
        box.bezel(loc,.366,.179,.012,[(0,.005),(.001,.019),(.004,.023)],0x141a1e,2,True)
        chrome.bezel(loc,.362,.175,.011,[(0,.019),(.003,.025),(.006,.025),(.009,.022)],SATIN,2)
        main=shift(panel,.502,0)
        chrome.bezel(main,.267,.166,.009,[(0,.021),(.003,.031),(.009,.032),(.011,.027)],0xc6cbd1,2)
        lamp.lens(main,.25,.151,.006,.029,WHITE,.007,3)
        turn=shift(panel,.68,0)
        box.bezel(turn,.087,.167,.007,[(0,.021),(.003,.03),(.006,.026)],RUBBER,1,True)
        marker.lens(turn,.078,.154,.006,.029,AMBER,.006,2)
        for s in [-1,1]:
            screws.spin(shift(panel,.369,.063*s),[(.004,.017),(.004,.028)],SATIN,7,True)
    else:
        loc=shift(panel,.54,0)
        chrome.bezel(loc,.378,.198,.015,[(0,.014),(.006,.023),(.011,.022),(.013,.013)],0xccd2d5,2)
        # A bright stamped aluminium mask between the four optical units.
        chrome.bezel(loc,.356,.18,.015,[(0,.012),(.004,.017)],0x737f85,2,True)
        high=jig.part('13  High beam · reflector','emissive',mirror=True)
        for i in range(2):
            spot=shift(panel,sx-i*.184,0)
            box.spin(spot,[(.091,.013),(.09,.022),(.086,.026)],RUBBER,24,True)
            chrome.spin(spot,[(.085,.019),(.085,.028),(.081,.035),(.076,.035),(.073,.029)],BRIGHT,28)
            disk=(high if i else lamp)
            disk.lens(spot,.146,.146,.073,.031,0xcbd1d1 if i else WHITE,.008,7)
        for s in [-1,1]:
            screws.spin(shift(panel,.54,.073*s),[(.004,.014),(.004,.022)],BRIGHT,6,True)
        # Separate twin-colour indicators below each pair of round lamps.
        def turn(u,v,d):
            return .623+u,.476+v,z+.027-.191*v-d
        box.bezel(turn,.186,.069,.009,[(0,-.049),(.001,.012),(.004,.013)],BLACK,2,True)
        chrome.bezel(turn,.179,.063,.007,[(0,.01),(.003,.018),(.005,.018),(.007,.013)],BRIGHT,2)
        marker.lens(shift(turn,.033,0),.098,.047,.004,.017,AMBER,.004,1)
        marker.lens(shift(turn,-.051,0),.059,.047,.004,.017,0xc6cac6,.004,1)
        vent=shift(turn,-.465,.004)
        box.bezel(vent,.284,.035,.011,[(0,-.027),(.002,.01),(.006,.008)],0x0a0d10,2,True)

    # A separate body-colour return and rain lip under the headlamp strip.
    edge=jig.part('14  Front panel · return','paint')
    edge.grid([[panel(x,a,d) for x in [-.74,-.688,-.54,0,.54,.688,.74]] for a,d in
               [(-.108,-.018),(-.112,.004),(-.117,.004),(-.128,-.014)]],
              0xd1d1d1)


def tail(jig):
    """Independently switched reverse, stop and marker lenses. UVs are local
    to each cell, so the running shader resolves the prismatic optics."""
    c,wagon=jig.six,jig.estate
    z=2.201 if wagon else 2.291 if c else 2.304
    x=.658 if wagon else .531 if c else .526
    def rear(u,v,d):
        return u,.615+v,z-.318*v+d if wagon else z+d

    if c:
        surround=jig.part('20  Tail · centre','trim')
        bright=jig.part('20  Tail · moulding','metal')
        surround.bezel(rear,1.452,.224,.026,[(0,-.06),(.002,.001),(.009,.007)],0x1d2328,3,True)
        bright.bezel(rear,1.452,.224,.026,[(0,.002),(.004,.013),(.01,.015),(.014,.005)],BRIGHT,3)
        bright.bezel(rear,.567,.152,.012,[(0,.006),(.004,.015),(.008,.016)],SATIN,2)
    def loc(u,v,d):
        return rear(x+u,v,d-(.014 if wagon else 0)-(.024 if wagon else .016)*max(0,(u+x-.59)/.17)**3)
    w,h=(.186,.314) if wagon else (.344,.165) if c else (.386,.175)
    seal=jig.part('21  Rear lamp · gasket','trim',mirror=True)
    rim=jig.part('21  Rear lamp · ring','metal' if c else 'trim',mirror=True)
    anchor=jig.part('21  Rear lamp · fasteners','metal',mirror=True,fine=True)
    seal.bezel(loc,w+.01,h+.013,.018,[(0,-.06),(.001,.013),(.004,.019),(.01,.021)],BLACK,3,True)
    rim.bezel(loc,w+.004,h+.005,.014,[(0,.015),(.004,.024),(.008,.025),(.011,.022)],
              BRIGHT if c else 0x343b41,2)
    seal.bezel(loc,w-.01,h-.012,.009,[(0,.018),(.003,.024)],0x491315,2,True)
    stop=jig.part('22  Stop · red','brakes',mirror=True)
    turn=jig.part('22  Turn · amber','emissive',mirror=True)
    rev=jig.part('22  Reverse · clear','reversing',mirror=True)
    def cell(part,a,b,width,height,color=WHITE):
        spot=shift(loc,a,b)
        # Dark coloured shoulder and the outward face of the lens.
        seal.bezel(spot,width+.002,height+.002,.005,[(0,.022),(.0018,.031)],
                   0x831713 if part is stop else 0xa44c0d if part is turn else 0x635e58,1)
        part.lens(spot,width-.001,height-.001,.004,.031,color,.003,2)
    if wagon:
        cell(stop,0,.108,.159,.072)
        cell(stop,-.041,.009,.077,.111,0xd6d1d1)
        cell(stop,-.041,-.101,.077,.091)
        cell(turn,.041,.008,.077,.119,AMBER)
        cell(rev,.041,-.102,.077,.088)
        screws=[(-.081,.063),(.081,-.053)]
    elif c:
        cell(turn,.115,0,.089,.141,AMBER)
        cell(stop,-.047,.046,.219,.052)
        cell(rev,-.009,-.013,.135,.053)
        cell(stop,-.12,-.017,.066,.064,0xc5bcb9)
        cell(stop,-.047,-.059,.218,.024)
        screws=[(-.16,0),(.162,0)]
        plug=shift(loc,-.201,0)
        seal.bezel(plug,.057,.149,.009,[(0,-.011),(.004,.022)],RUBBER,2,True)
        for i in range(-3,4):
            rim.grid([[plug(a,i*.018+v,d) for a in [-.019,.019]] for v,d in
                      [(-.002,.022),(.001,.027),(.003,.022)]],0x828795)
    else:
        cell(stop,.091,.04,.173,.068)
        cell(stop,-.088,.04,.176,.068,0xd8c9cb)
        cell(turn,.105,-.036,.147,.074,AMBER)
        cell(rev,-.028,-.036,.109,.074)
        cell(stop,-.134,-.036,.086,.074,0xcac2c0)
        screws=[(-.183,0),(.183,0)]
    for a,v in screws:
        anchor.spin(shift(loc,a,v),[(.0041,.017),(.0041,.033)],SATIN,7,True)
    if wagon:
        # Tailgate weather seal below the glass and a return on the D post.
        sill=jig.part('23  Tailgate · lower bead','trim',joint=6)
        sill.grid([[rear(u,v,d) for u in [-.581,-.534,0,.534,.581]]
                   for v,d in [(.191,-.038),(.187,.002),(.181,.004),(.177,-.018)]],RUBBER)


def bumper(jig,front):
    c=jig.six
    tag='30  Front' if front else '31  Rear'
    side=-1 if front else 1
    y=(.367 if c else .369) if front else (.367 if c else .38)
    end=jig.size['nose' if front else 'tail']
    z=end-side*(.051 if c else .007)
    beam=jig.part(tag+' · extrusion','metal')
    strip=jig.part(tag+' · buffer','trim')
    ends=jig.part(tag+' · corners','trim',mirror=True)
    bolts=jig.part(tag+' · fixing','metal',mirror=True,fine=True)
    # Sweep along plan stations. Short return radii at both swept ends.
    span=[-.789,-.77,-.748,-.693,-.539,-.357,0,.357,.539,.693,.748,.77,.789]
    def f(u,v,d):
        return u,y+v,z+side*(d-.012*(u/.78)**4-.027*ramp(.746,.803,abs(u)))
    profile=([(-.049,-.079),(-.052,-.036),(-.047,-.016),(-.035,-.005),(-.018,0),
              (.017,0),(.034,-.005),(.046,-.019),(.051,-.041),(.05,-.082)] if c else
             [(-.061,-.077),(-.062,-.036),(-.059,-.014),(-.053,-.005),(-.047,-.003),
              (.046,-.003),(.054,-.004),(.061,-.015),(.062,-.061),(.058,-.081)])
    beam.grid([[f(x,v,d) for x in span] for v,d in profile],BRIGHT if c else 0xaeb5b9)
    strip.grid([[f(x,v,d) for x in span] for v,d in
                [(-.044,-.038),(-.042,-.13),(.043,-.13),(.045,-.039)]],BLACK)
    if not c:
        strip.grid([[f(x,v,d) for x in span] for v,d in
                    [(-.031,-.009),(-.029,.001),(-.024,.005),(.021,.006),(.026,.003),(.029,-.009)]],
                   lambda i,j:[0x0c1015,0x15181e,0x1b2026,0x1f242b,0x363c43,0x111619][j])
        strip.grid([[f(x,v,d) for x in span] for v,d in
                    [(-.054,-.006),(-.05,.0001),(-.047,-.002)]],0x303438)
    else:
        # Six: separate rubber overriders, with the chrome return visible
        # under both shoulders. Their forward face sets the contact plane.
        def guard(u,v,d):
            return .463+u,y+v+.01,end+side*(d-.005*(v/.092)**2)
        ends.bezel(guard,.081,.174,.016,[(0,-.09),(.002,-.031),(.008,-.006),(.012,-.002)],BLACK,2,True)
        ends.bezel(guard,.051,.138,.009,[(0,-.009),(.003,0)],0x292f34,1,True)
    length=(.225 if front else .28)
    # Moulded caps turn the corner in plan and in elevation. Finish the
    # ends with their recessed horizontal groove and a round fixing.
    def cap(u,v,d):
        x=.753+u
        return x,y+v,z+side*d
    r=.053 if c else .065
    xy=[(-.025,-.088),(-.016,-.014),(-.012,.001),(.005,.005),(.043,.0),
        (.062,-.009),(.072,-.024),(.074,-.05),(.064,-length+.016),(.06,-length),
        (.048,-length-.007),(.024,-length-.006),(.015,-length+.006),(.014,-.089)]
    def row(h,k):
        return [cap(.021+(u-.021)*k,h,(d+.10)*k-.10) for u,d in xy]
    rows=[row(v,k) for v,k in [(-r,.89),(-r+.007,.98),(-r+.014,1),(r-.015,1),(r-.007,.98),(r,.9)]]
    ends.grid(rows,RUBBER,True)
    # Non-convex caps are divided along the corner rather than triangulated
    # as one fan, so there is no unsupported web across their inside edges.
    for k in (0,-1):
        pts=rows[k]
        ends.face(pts[:8]+[pts[-1]],RUBBER)
        ends.face(pts[7:],RUBBER)
    def outer(u,v,d):
        return .826+.047*u+d,y+v,z+side*(u-length*.52)
    ends.bezel(outer,length-.06,.042,.009,[(0,-.018),(.001,.003),(.005,.005)],BLACK,1,True)
    bolts.spin(shift(outer,-length*.22,0),[(.007,-.001),(.007,.007)],SATIN,8,True)
    if not c:
        bolts.spin(shift(f,.588,0),[(.0075,-.006),(.007,.008)],0x88949a,7,True)
    if front:
        # Paired cooling slots pressed into the sloping lower apron.
        vents=jig.part('32  Cooling · ports','trim',mirror=True)
        def apron(u,v,d):
            return .302+u,.279+v,-1.632-v*.24-d+(.018 if c else 0)
        vents.bezel(apron,.278,.026,.01,[(0,-.028),(.003,.013),(.006,.011)],BLACK,2,True)
    else:
        fog=jig.part('33  Fog lamp · case','trim',fine=True)
        loc=lambda u,v,d:(-.438+u,.279+v,z-.076+d)
        fog.bezel(loc,.169,.063,.009,[(0,-.103),(.001,.011),(.006,.016)],RUBBER,2,True)
        fog.lens(loc,.143,.047,.005,.019,0x951319,.003,1)


def build(jig):
    decks(jig)
    decks(jig,False)
    sides(jig)
    nose(jig)
    tail(jig)
    bumper(jig,True)
    bumper(jig,False)
    return jig.finish()
