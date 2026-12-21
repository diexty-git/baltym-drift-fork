import { sideUV, portion } from './livery.js';
import { mix, clamp, TAU } from './math.js';

const black=0x10161e, rubber=0x20252c, silver=0xc2c9cd, gray=0x525e68;
const tinted=0x364456, amber=0xfb8219, lampRed=0x991918;
const width=.819;
const front=-1.89, rear=2.13;
const pane=(batch,verts,color,uv)=>batch.face(verts,color,uv);
const rect=(batch,x,y,z,w,h,tint,uv)=>{
  const a=z<0?-1:1;
  batch.quad([x-w*a/2,y-h/2,z],[x+w*a/2,y-h/2,z],[x+w*a/2,y+h/2,z],[x-w*a/2,y+h/2,z],tint,uv);
};

export function shell({paint,trim,decals,metal,low,classic,wagon,cfg,wheelZ}) {
  const fenders=[-1.128,1.296];
  const points=[[front,.192],[-1.8,.145]];
  const r=.366;
  for(const zc of fenders) {
    points.push([zc-r-.018,.15]);
    for(let i=0;i<=18;i++){
      const a=i*Math.PI/18;
      points.push([zc-r*Math.cos(a),.315+r*.956*Math.sin(a)]);
    }
    points.push([zc+r+.018,.15]);
  }
  points.push([2.02,.15],[rear,.225]);
  const belt=z=>z<-.68?.85+(z+.68)*.038:z>1.5?.88-(z-1.5)*.035:.85+(z+.68)*.0138;
  for(const side of [-1,1]){
    const panel=(u,v,w,t,shade=0xffffff)=>{
      paint.quad(u,v,w,t,shade);
      const pts=[u,v,w,t].map(([x,y,z])=>[x+side*.0014,y,z]);
      decals.face(pts,0xffffff,pts.map(p=>sideUV(side,p[2],p[1])));
    };
    const lowAt=([z,y])=>[(.788+clamp(y*1.9)*.031)*side,y,z];
    const at=(z,i)=>{
      const h=belt(z);
      const [x,y]=[[width,h-.12],[.826,h-.108],[.822,h-.073],[.796,h-.014],[.767,h]][i];
      return [x*side,y,z];
    };
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],z1=a[0],z2=b[0];
      panel(lowAt(a),lowAt(b),at(z2,0),at(z1,0));
      for(let k=0;k<4;k++)panel(at(z1,k),at(z2,k),at(z2,k+1),at(z1,k+1));
      if(classic)metal.pipe(at(z1,1),at(z2,1),.008,silver,4);
    }
    // Widened bolt-on arches. Leave the wheel opening free for counter-steer.
    for(const z of fenders){
      for(let j=0;j<18;j++){
        function rim(i,offset,x) {
          const a=i*Math.PI/18;
          return [x*side,.315+(r*.956+offset)*Math.sin(a),z-(r+offset)*Math.cos(a)];
        }
        const arch=classic?metal:trim;
        arch.quad(rim(j,.036,.824),rim(j+1,.036,.824),rim(j+1,.008,.883),rim(j,.008,.883),classic?silver:0x282c34);
        trim.quad(rim(j,.008,.883),rim(j+1,.008,.883),rim(j+1,-.007,.879),rim(j,-.007,.879),black);
        trim.quad(rim(j,-.007,.879),rim(j+1,-.007,.879),rim(j+1,-.015,.58),rim(j,-.015,.58),0x090d12);
        if(!low && j%3===0) {
          const [x,y,z1]=rim(j+.5,.018,.864);
          metal.pipe([x,y,z1],[x+side*.006,y,z1],.006,silver,6);
        }
      }
      for(const dir of [-1,1]) {
        trim.box(side*.844,.238,z+dir*(r+.021),.061,.17,.033,black,[dir*.143,0,0]);
      }
      trim.box(side*.756,.162,z+.391,.22,.204,.017,cfg.vinyl===0?0xaf2516:black,[.096,0,0]);
    }
    // Sill extension, door seams and flush handles
    trim.box(.81*side,.146,.08,.105,.072,1.65,black);
    paint.box(.823*side,.19,.08,.057,.039,1.62,0xffffff);
    const seam=(y,z,Y,Z)=>trim.pipe([.826*side,y,z],[.826*side,Y,Z],.0037,0x2c1b23,4);
    seam(.8,-.664,.2,-.697);seam(.2,-.697,.202,.823);seam(.804,.255,.205,.277);
    seam(.794,1.175,.688,1.148);seam(.688,1.148,.567,.987);
    for(const z of [.133,1.018]) {
      trim.box(.832*side,.715,z,.015,.049,.149,black);
      metal.box(.841*side,.727,z,.017,.018,.139,classic?silver:gray);
    }
    trim.box(.829*side,.662,.135,.018,.019,.02,silver);
    trim.box(.829*side,.676,-1.57,.021,.044,.113,black);
    metal.box(.842*side,.68,-1.57,.012,.031,.092,amber);
    if(wagon)trim.box(.814*side,.669,1.866,.011,.117,.153,black);
  }
  trim.box(0,.183,.067,1.22,.145,3.91,0x101317);
  trim.box(0,.483,.085,1.172,.55,3.93,black);
  trim.box(0,.374,.077,1.573,.35,1.655,black);
  for(const z of [-1.714,1.904])trim.box(0,.448,z,1.58,.38,.373,black);
  for(const [z1,z2] of [[front,-.682],[1.477,rear]]) {
    const q=(z,x)=>[x,belt(z)+.019*(1-(x/.767)**2),z];
    const xs=[-.767,-.705,-.665,-.58,-.365,0,.365,.58,.665,.705,.767];
    for(let i=0;i<xs.length-1;i++){
      const a=xs[i],b=xs[i+1];
      paint.quad(q(z1,a),q(z1,b),q(z2,b),q(z2,a));
    }
    for(const side of [-1,1]){
      trim.pipe(q(z1,.695*side),q(z2,.695*side),.0036,black,4);
      if(z1<0)paint.pipe(q(z1+.06,.645*side),q(z2-.055,.645*side),.009,0xffffff,5);
    }
  }
  // The base of the cabin and the two end panels.
  paint.box(0,.764,.412,1.552,.164,2.198,0xffffff);
  paint.box(0,.505,-1.858,1.605,.596,.067,0xffffff,null,.029);
  paint.box(0,.516,2.09,1.604,.689,.081,0xffffff,null,.026);
  for(let i=0;i<11;i++) {
    for(const d of [-1,1]){
      trim.box(d*(.175+i*.029),.866,-.748,.013,.008,.09,black,[-.04,0,0]);
    }
  }
  if(!low)for(const side of [-1,1]){
    const x=side*.561;
    metal.pipe([x,.826,-1.717],[x,.842,-1.717],.022,silver,10);
    trim.box(x,.845,-1.717,.013,.006,.058,black);
  }
  if(cfg.wing===0 && !wagon){
    paint.box(0,.898,2.08,1.584,.079,.123,0xffffff,[.22,0,0],.02);
    trim.box(0,.939,2.09,1.592,.021,.146,rubber,[.22,0,0]);
  }
  if(wagon&&cfg.wing===0)trim.box(0,1.386,1.99,1.375,.056,.235,rubber,[-.11,0,0]);
  if(cfg.wing===2){
    const base=wagon?1.33:.87,z=wagon?1.89:2;
    for(let side of [-1,1]){
      trim.box(side*.504,base+.092,z,.027,.23,.132,rubber,[.29,0,0]);
      trim.box(side*.826,base+.22,z+.028,.021,.131,.319,black,[-.19,0,0]);
    }
    trim.box(0,base+.214,z+.03,1.655,.04,.241,rubber,[.19,0,0]);
    paint.box(0,base+.247,z+.145,1.654,.022,.02,0xffffff);
  }
}


export function cabin({paint,trim,decals,metal,glass,classic,wagon,low,cfg}){
  const end=wagon?1.92:1.047;
  const sillY=.854;
  const a0=-.685,a1=-.168,b0=wagon?2.115:1.539,b1=end;
  const sideX=y=>.765-(y-sillY)*.229;
  const roofY=1.345;
  const shade=0xffffff;
  // Gently crowned roof with rolled edges and rain gutters.
  const xs=[-.671,-.647,-.6,-.42,0,.42,.6,.647,.671];
  const zs=[a1-.033,a1+.041,.142,end-.196,end-.041,end+.024];
  const pt=(i,j)=>[xs[i],1.412-[.063,.036,.017,.005,0,.005,.017,.036,.063][i]-[.042,.015,0,0,.008,.041][j],zs[j]];
  for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
    paint.quad(pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1));
  }
  paint.box(0,1.339,(end+a1)*.5,1.308,.058,end-a1+.016,shade,null,.025);
  for(const side of [-1,1]){
    const xyz=(y,z,d=0)=>[side*(sideX(y)+d),y,z];
    const sideQuad=(batch,coordinates,color=shade,d=0,uv)=>{
      const p=coordinates.map(([y,z])=>xyz(y,z,d));
      batch.face(p,color,uv);
    };
    const panel=(z1,z2,z3,z4,y1=sillY,y2=1.335)=>[[y1,z1],[y1,z2],[y2,z3],[y2,z4]];
    const rearCorner=wagon?1.88:1.032;
    sideQuad(paint,panel(a0-.034,a0+.101,a1+.1,a1-.039,.84,1.343));
    sideQuad(paint,panel(b0-(wagon?.142:.356),b0+.009,end+.034,rearCorner-.112,.848,1.341));
    sideQuad(paint,panel(a0+.046,b0,end,a1,.836,.91));
    sideQuad(paint,panel(a1-.071,end+.071,end,a1,1.265,1.352));
    if(wagon)sideQuad(paint,panel(1.13,1.225,1.214,1.141,.85,1.342));
    else sideQuad(paint,panel(1.107,1.293,1.038,.957,.849,1.324));
    sideQuad(paint,panel(.199,.307,.305,.202,.85,1.335),shade,.004);
    const line=(batch,a,b,r,tint,d=.014)=>batch.pipe(xyz(...a,d),xyz(...b,d),r,tint,low?4:6);
    const window=(shape)=>{
      sideQuad(glass,shape,shade,.012);
      for(let i=0;i<4;i++){
        const a=shape[i],b=shape[(i+1)%4];
        line(trim,a,b,.017,black,.016);
        if(classic)line(metal,a,b,.005,silver,.033);
      }
    };
    window(panel(-.601,.208,.213,-.143,.886,1.302));
    window(panel(.302,1.118,wagon?1.13:.947,.292,.886,1.302));
    if(wagon) window(panel(1.21,1.997,1.835,1.212,.898,1.296));
    line(trim,[.89,classic?-.385:-.494],[classic?1.105:1,-.398],.012,black);
    if(!classic)sideQuad(trim,[[.897,-.592],[.897,-.447],[1.01,-.442],[1.01,-.469]],black,.021);
    line(trim,[.894,.904],[1.293,.87],.01,black);
    line(trim,[.857,-.65],[.882,b0-.02],.011,black,.027);
    line(paint,[1.346,a1-.042],[1.346,end+.043],.016,shade,.022);
    line(classic?metal:trim,[1.331,a1-.04],[1.331,end+.052],.007,classic?silver:0x353b42,.044);
    // Square mirrors, rollover cage and four-point seats.
    trim.pipe(xyz(.929,-.49),[side*.901,.962,-.549],.024,black);
    trim.box(side*.915,.996,-.545,.178,.107,.084,black,[0,-side*.19,0],.021);
    metal.box(side*.917,.998,-.504,.154,.085,.015,silver,[0,-side*.19,0]);
    const cage=cfg.vinyl===2?0x586470:0xe8ece8;
    trim.pipe([side*.559,.7,.305],[side*.554,1.285,.307],.023,cage);
    trim.pipe([side*.554,1.285,.307],[-side*.482,.707,wagon?1.79:1.005],.026,cage);
    trim.pipe([side*.554,1.277,.307],[side*.529,1.282,-.13],.022,cage);
    trim.box(side*.345,.853,.187,.44,.477,.149,black,[.204,0,0],.049);
    trim.box(side*.345,1.128,.231,.239,.216,.139,black,[.018,0,0],.045);
    trim.box(side*.345,.943,.09,.042,.24,.03,0xe0371a,[.204,0,0]);
    if(!low) {
      const number=panel(.39,.766,.766,.39,1.092,1.276);
      sideQuad(decals,side<0?number:[number[1],number[0],number[3],number[2]],shade,.026,portion(25,903,246,117));
    }
    if(!wagon){
      for(let i=0;i<4;i++){
        const z=1.122+i*.031;
        line(trim,[1.053,z+.049],[1.149,z-.015],.007,black,.019);
      }
    }
  }
  for(const back of [false,true]){
    const dir=back?1:-1, z0=back?b0:a0,z1=back?b1:a1;
    const bot=back?.875:.847,top=1.347;
    const point=(s,k,d=0)=>[s*mix(.749,.644,k),mix(bot,top,k)+d*.45,mix(z0,z1,k)+dir*d];
    const strip=(k1,k2,w1=1,w2=1,d=0)=>[point(-dir*w1,k1,d),point(dir*w1,k1,d),point(dir*w2,k2,d),point(-dir*w2,k2,d)];
    const glassPts=strip(0,1);
    glass.face(glassPts,shade);
    for(let j=0;j<4;j++) {
      const a=glassPts[j],b=glassPts[(j+1)%4];
      trim.pipe(a,b,.022,black,6);
      if(classic)metal.pipe([a[0],a[1],a[2]+dir*.018],[b[0],b[1],b[2]+dir*.018],.006,silver,5);
    }
    if(cfg.vinyl!==2)decals.face(strip(.801,.977,.975,.971,.007),shade,portion(579,back?907:772,1455,back?112:115));
    if(back){
      if(!low)for(let j=0;j<10;j++) {
        const k=.12+j*.067;
        trim.pipe(point(-.92,k,.0015),point(.92,k,.0015),.0014,0x553a34,3);
      }
      if(wagon)trim.pipe(point(-.25,.084,.029),point(.644,.105,.024),.011,black);
    }else{
      for(let j of [-.5,.39]){
        trim.pipe(point(j,.021,.024),point(j+.338,.14,.018),.006,black);
        trim.pipe(point(j-.09,.126,.021),point(j+.625,.144,.021),.009,black,5);
      }
    }
  }
  trim.box(0,.832,-.437,1.421,.081,.4,black);
  trim.box(0,.832,1.156,1.454,.073,.602,black);
  trim.box(0,1.238,-.183,.22,.064,.026,rubber);
  trim.pipe([0,1.24,-.179],[0,1.343,-.142],.014,black);
  if(!low){
    trim.ring([-.348,.93,-.225],[0,.38,1],.148,.014,black);
    trim.pipe([-.348,.93,-.225],[-.348,.782,-.576],.035,black);
    // Driver in a white rally helmet with a dark visor.
    trim.pipe([-.336,1.004,-.049],[-.336,1.201,-.056],.115,0xd0d6d7,12,.102);
    trim.pipe([-.336,1.2,-.056],[-.336,1.235,-.05],.102,0xd0d6d7,12,.061);
    trim.box(-.339,1.131,-.135,.186,.067,.088,black,null,.027);
  }
  if(wagon) for(const x of [-.53,.53]) {
    trim.box(x,1.414,.901,.037,.052,1.772,black);
    for(const z of [.213,1.596])trim.box(0,1.454,z,1.246,.047,.054,rubber);
  }
}


export function lamps({paint,trim,metal,decals,emissive,brakes,reversing,classic,wagon,cfg,low}){
  const chrome=classic?silver:rubber, light=cfg.lights===1?0xe9faff:0xffedb7;
  const sky=0xb5bcc1, w=0xffffff;
  // The recessed grille, painted valance and running lamps.
  trim.box(0,.642,-1.91,1.578,.253,.05,black,null,.013);
  trim.box(0,.279,-1.89,.967,.106,.028,black);
  trim.box(0,.446,-1.955,1.686,classic?.092:.116,.131,rubber,null,.024);
  metal.box(0,.46,-2.02,1.611,classic?.072:.039,.009,silver);
  trim.box(0,.18,-1.917,1.592,.087,.104,rubber);
  trim.box(0,.132,-1.929,1.711,.03,.206,black);
  for(let i=0;i<6;i++){
    metal.box(0,.562+i*.033,-1.946,.764,.013,.02,classic?silver:gray);
  }
  for(let i=0;i<10;i++)trim.box(-.341+i*.076,.645,-1.947,.008,.199,.013,0x242b31);
  trim.box(0,.652,-1.967,.072,.119,.025,0x0b0e12);
  metal.box(0,.655,-1.984,.064,.094,.008,silver);
  trim.box(0,.656,-1.99,.052,.079,.006,0x922523);
  metal.box(0,.653,-1.995,.009,.054,.004,silver,[0,0,.22]);
  trim.box(0,.349,-2.018,.565,.138,.026,black);
  rect(decals,0,.351,-2.035,.53,.116,w,portion(0,768,560,122));
  metal.ring([.478,.261,-1.989],[0,0,1],.047,.009,0xe52a13,16,5);
  if(!low) for(let i=0;i<3;i++) trim.box(0,.241+i*.03,-1.912,1,.006,.014,gray);
  for(const side of [-1,1]){
    trim.box(side*.813,.444,-1.796,.071,.109,.365,rubber);
    if(classic) {
      trim.box(side*.509,.44,-2.039,.071,.196,.09,black,null,.016);
      for(let j=0;j<2;j++){
        const x=side*(.488+.189*j);
        metal.pipe([x,.647,-1.922],[x,.647,-1.967],.093,silver,24);
        trim.pipe([x,.647,-1.965],[x,.647,-1.973],.086,black,24);
        emissive.pipe([x,.647,-1.97],[x,.647,-1.98],.078,j?light:0xd4cdaf,24);
        emissive.pipe([x,.647,-1.979],[x,.647,-1.983],.049,w,20);
      }
      metal.box(side*.554,.518,-1.95,.178,.036,.049,silver);
      emissive.box(side*.554,.518,-1.979,.162,.029,.021,amber);
    }else{
      metal.box(side*.583,.649,-1.944,.384,.186,.023,sky);
      emissive.box(side*.546,.651,-1.963,.296,.163,.025,light);
      emissive.box(side*.546,.659,-1.979,.237,.104,.014,0xfffbea);
      emissive.box(side*.738,.651,-1.968,.073,.164,.03,amber);
      trim.box(side*.696,.651,-1.986,.01,.176,.021,black);
      if(!low)for(let i=0;i<21;i++){
        const x=side*(.406+.0142*i);
        metal.box(x,.651,-1.987,.0018,.152,.003,sky);
      }
    }
    if(cfg.lights===2){
      const x=side*.294;
      trim.pipe([x,.535,-1.95],[x,.535,-2.095],.12,black,22);
      metal.pipe([x,.535,-2.094],[x,.535,-2.11],.108,silver,22);
      emissive.pipe([x,.535,-2.108],[x,.535,-2.118],.097,0xffe47b,22);
    }
    if(classic)metal.box(0,.737,2.143,1.529,.021,.022,silver);
    // Separate segmented rear lamps, lit brake filaments and reversing lights.
    const cx=wagon?.693:.579;
    trim.box(side*cx,.602,2.139,wagon?.207:.441,wagon?.36:.211,.052,classic?silver:black);
    if(wagon){
      for(let i=0;i<3;i++){
        const h=.495+i*.112;
        (i===1?brakes:i===2?emissive:reversing).box(side*cx,h,2.171,.184,.098,.023,i===2?0xf0791b:w);
      }
    }else{
      for(let j=0;j<3;j++){
        const x=side*(.443+j*.135);
        (j===0?reversing:j===1?brakes:emissive).box(x,.643,2.171,.129,.074,.027,j===2?0xed6815:w);
        brakes.box(x,.556,2.17,.13,.078,.023,w);
        if(!low)for(let k=0;k<5;k++){
          metal.box(x-.055+k*.027,.6,2.186,.002,.158,.003,lampRed);
        }
      }
    }
    trim.box(side*.819,.391,2.022,.054,.104,.315,rubber);
    if(classic)trim.box(side*.531,.385,2.239,.068,.183,.09,black);
    trim.box(side*.596,.298,2.142,.163,.047,.039,lampRed);
  }
  trim.box(0,.392,2.174,1.69,.114,.121,rubber,null,.016);
  metal.box(0,.396,2.236,1.62,classic?.072:.035,.01,silver);
  trim.box(0,.591,2.149,.592,.164,.028,black);
  rect(decals,0,.597,2.17,.535,.116,w,portion(0,768,560,122));
  metal.box(0,.704,2.155,.278,.037,.027,gray);
  metal.box(.527,.796,2.138,.242,.027,.019,silver);
  trim.box(.526,.797,2.149,.206,.012,.011,black);
  metal.pipe([-.538,.204,1.877],[-.538,.21,2.266],.058,silver,18);
  trim.pipe([-.538,.21,2.255],[-.538,.21,2.269],.049,black,18);
  if(!low) {
    for(const z of [-1.128,1.296]){
      trim.pipe([-.764,.292,z],[.764,.292,z],.05,gray);
      trim.box(0,.26,z,.32,.195,.222,black);
    }
  }
}
