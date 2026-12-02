/* 戦国VS · personal character atelier. Original procedural meshes and shaders.
 * No network assets or rendering dependency. Geometry is built only on demand.
 */
(function (root) {
  'use strict';
  const QUALITY = Object.freeze({low:{detail:1,dpr:1.25},high:{detail:2,dpr:1.75},ultra:{detail:3.5,dpr:2}});
  const PALETTES = Object.freeze({
    crimson:{lacquer:'#6f1627',cloth:'#211d30',light:'#d45558',silk:'#7c2635'},
    indigo:{lacquer:'#1b345d',cloth:'#172232',light:'#73b5d7',silk:'#315779'},
    jade:{lacquer:'#174a42',cloth:'#132f2f',light:'#6bd7bc',silk:'#347d65'},
    ivory:{lacquer:'#d0c3a1',cloth:'#3c3943',light:'#fff1cb',silk:'#dfd3b7'}
  });
  const TAU = Math.PI*2;
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const unit=v=>{const l=Math.hypot(...v)||1;return v.map(n=>n/l);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const sub=(a,b)=>a.map((n,i)=>n-b[i]);
  const mix=(a,b,t)=>a+(b-a)*t;
  const color=value=>{if(Array.isArray(value))return value;const s=String(value||'#ffffff').replace('#','');return [0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255);};
  const material=(hex,metal=0,rough=.6,glow=0)=>({color:color(hex),metal,rough,glow});
  const GOLD=material('#dbac52',.86,.24),GOLD_DARK=material('#785824',.76,.36),SILVER=material('#c5d8df',.93,.18),INK=material('#101825',.35,.38),HAIR=material('#15121a',.1,.62),PEARL=material('#e4d5b7',.15,.55);
  function equipmentOf(model){
    const source=model.equipment||model.hero?.equipment||{},result={};
    for(const slot of ['weapon','head','upper','lower','feet']){
      const raw=Array.isArray(source)?source.find(row=>row.slot===slot):source[slot];
      const id=typeof raw==='string'?raw:raw?.item?.id||raw?.id||'';
      const item=raw?.item||((raw&&typeof raw==='object'&&raw.name)?raw:null)||root.SengokuHero?.getItem?.(id)||{id,slot,tier:1};
      result[slot]={...item,upgrade:clamp(Number(raw?.upgrade??model.hero?.inventory?.[id])||0,0,30)};
    }
    return result;
  }
  function normalizeModel(options={}){
    const hero=options.hero||{},role=['joko','hoo'].includes(options.role)?options.role:'samurai';
    const palette=options.palette||hero.palette||hero.appearance?.palette||'crimson';
    return {...options,hero,role,palette:PALETTES[palette]?palette:'crimson',face:clamp(Math.floor(Number(hero.face)||0),0,3),equipment:equipmentOf(options)};
  }
  function resolveQuality(value,environment={}){
    if(QUALITY[value])return value;
    const nav=environment.navigator||root.navigator||{},width=environment.width||root.innerWidth||1024;
    return nav.connection?.saveData||width<700||(nav.deviceMemory&&nav.deviceMemory<=4)||(nav.hardwareConcurrency&&nav.hardwareConcurrency<=4)?'low':'high';
  }
  class MeshBuilder {
    constructor(detail){this.detail=detail;this.chunks=[];this.vertices=new Float32Array(0);this.indices=new Uint16Array(0);this.vertexCount=0;this.indexCount=0;this.triangles=0;}
    flush(){
      if(!this.vertexCount)return;
      // Write GPU-ready attributes once. Large meshes previously retained a
      // surface array, a growing JS-number array and the final typed copy.
      const size=this.vertexCount*12;
      this.chunks.push({vertices:this.vertices.length===size?this.vertices:this.vertices.slice(0,size),indices:this.indices.length===this.indexCount?this.indices:this.indices.slice(0,this.indexCount)});
      this.vertices=new Float32Array(0);this.indices=new Uint16Array(0);this.vertexCount=0;this.indexCount=0;
    }
    reserve(vertices,indices){
      if(this.vertices.length<vertices*12){const next=new Float32Array(Math.min(60000,Math.max(vertices,this.vertices.length/6,1024))*12);next.set(this.vertices);this.vertices=next;}
      if(this.indices.length<indices){const next=new Uint16Array(Math.min(360000,Math.max(indices,this.indices.length*2,6144)));next.set(this.indices);this.indices=next;}
    }
    segments(n,min=6,max=192){return clamp(Math.round(n*this.detail),min,max);}
    surface(nu,nv,point,mat){
      nu=Math.max(2,Math.floor(nu));nv=Math.max(2,Math.floor(nv));
      const count=(nu+1)*(nv+1);if(count>60000)throw Error('Character surface exceeds its vertex budget.');
      if(this.vertexCount+count>60000)this.flush();
      const base=this.vertexCount,row=Math.floor(nv/2)*(nu+1)+Math.floor(nu/2);
      this.reserve(base+count,this.indexCount+nu*nv*6);
      let offset=base*12,localIndex=0,a,b,c,n;
      for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
        const p=point(i/nu,j/nv),length=Math.hypot(p[3],p[4],p[5])||1,nx=p[3]/length,ny=p[4]/length,nz=p[5]/length;
        const tint=p[6]===undefined?1:p[6];
        // Winding is decided from the original double-precision values, so
        // early Float32 storage cannot change a nearly flat surface's facing.
        if(localIndex===row){a=p.slice(0,3);n=[nx,ny,nz];}else if(localIndex===row+1)b=p.slice(0,3);else if(localIndex===row+nu+1)c=p.slice(0,3);
        localIndex++;
        this.vertices[offset++]=p[0];this.vertices[offset++]=p[1];this.vertices[offset++]=p[2];
        this.vertices[offset++]=nx;this.vertices[offset++]=ny;this.vertices[offset++]=nz;
        this.vertices[offset++]=mat.color[0]*tint;this.vertices[offset++]=mat.color[1]*tint;this.vertices[offset++]=mat.color[2]*tint;
        this.vertices[offset++]=mat.metal;this.vertices[offset++]=mat.rough;this.vertices[offset++]=mat.glow;
      }
      const face=cross(sub(b,a),sub(c,a)),flip=face.reduce((sum,v,i)=>sum+v*n[i],0)<0;
      this.vertexCount+=count;
      for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
        const a=base+j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;
        this.indices[this.indexCount++]=a;this.indices[this.indexCount++]=flip?c:b;this.indices[this.indexCount++]=flip?b:c;
        this.indices[this.indexCount++]=b;this.indices[this.indexCount++]=flip?c:d;this.indices[this.indexCount++]=flip?d:c;
      }
      this.triangles+=nu*nv*2;
    }
    ellipsoid(center,radius,mat,segments=20,rings=12,shape){
      this.surface(this.segments(segments),this.segments(rings,5,96),(u,v)=>{
        const th=u*TAU,ph=v*Math.PI,s=Math.sin(ph),local=[Math.sin(th)*s,Math.cos(ph),Math.cos(th)*s];
        const adjusted=shape?shape(local,v):local;
        return [...adjusted.map((n,i)=>center[i]+n*radius[i]),...local.map((n,i)=>n/radius[i])];
      },mat);
    }
    tube(points,radii,mat,segments=10){
      const radial=this.segments(segments,5,48),p=points;
      // A tube's frame depends on its path point, never on the radial vertex.
      const frames=p.map((position,j)=>{const t=unit(sub(p[Math.min(p.length-1,j+1)],p[Math.max(0,j-1)])),ref=Math.abs(t[1])>.9?[1,0,0]:[0,1,0],a=unit(cross(t,ref));return{position,a,b:cross(t,a),r:typeof radii==='number'?radii:radii[j]};});
      const angles=Array.from({length:radial+1},(_,i)=>{const th=i/radial*TAU;return[Math.cos(th),Math.sin(th)];});
      this.surface(radial,p.length-1,(u,v)=>{
        const {position,a,b,r}=frames[Math.min(p.length-1,Math.round(v*(p.length-1)))],[co,si]=angles[Math.round(u*radial)],nx=a[0]*co+b[0]*si,ny=a[1]*co+b[1]*si,nz=a[2]*co+b[2]*si;
        return[position[0]+nx*r,position[1]+ny*r,position[2]+nz*r,nx,ny,nz];
      },mat);
    }
    rod(a,b,r,mat,segments=12){this.tube([a,b],[r,r],mat,segments);this.ellipsoid(a,[r,r,r],mat,segments,6);this.ellipsoid(b,[r,r,r],mat,segments,6);}
    ring(center,radius,tube,mat,start=0,end=TAU){
      const p=[],steps=this.segments(32,12,112),rx=Array.isArray(radius)?radius[0]:radius,rz=Array.isArray(radius)?radius[1]:radius;for(let i=0;i<=steps;i++){const a=mix(start,end,i/steps);p.push([center[0]+Math.sin(a)*rx,center[1],center[2]+Math.cos(a)*rz]);}this.tube(p,tube,mat,8);
    }
    lathe(profile,mat,{steps=36,rings=16,start=0,end=TAU,folds=0,foldDepth=0}={}){
      const low=profile[0][0],high=profile[profile.length-1][0];
      const sample=y=>{let i=0;while(i<profile.length-2&&profile[i+1][0]<y)i++;const a=profile[i],b=profile[i+1],t=clamp((y-a[0])/(b[0]-a[0]),0,1),s=t*t*(3-2*t);return [mix(a[1],b[1],s),mix(a[2]??a[1],b[2]??b[1],s)];};
      this.surface(this.segments(steps),this.segments(rings),(u,v)=>{
        const y=mix(low,high,v),th=mix(start,end,u),r=sample(y),next=sample(Math.min(high,y+.002)),prev=sample(Math.max(low,y-.002)),wr=1+Math.sin(th*folds+.18*Math.sin(v*5))*foldDepth,dy=(next[0]-prev[0])/(Math.min(high,y+.002)-Math.max(low,y-.002)||.004),dz=(next[1]-prev[1])/(Math.min(high,y+.002)-Math.max(low,y-.002)||.004);
        return [Math.sin(th)*r[0]*wr,y,Math.cos(th)*r[1]*wr,Math.sin(th)/r[0],-(dy*Math.sin(th)**2/r[0]+dz*Math.cos(th)**2/r[1]),Math.cos(th)/r[1],1+.025*Math.sin(th*folds)];
      },mat);
    }
    finish(){this.flush();return {chunks:this.chunks,triangles:this.triangles,vertices:this.chunks.reduce((s,c)=>s+c.vertices.length/12,0),bytes:this.chunks.reduce((s,c)=>s+c.vertices.byteLength+c.indices.byteLength,0)};}
  }
  function path(builder,fn,radius,mat,steps=18,segments=8){const points=[],r=[];for(let i=0;i<=steps;i++){const t=i/steps;points.push(fn(t));r.push(typeof radius==='function'?radius(t):radius);}builder.tube(points,r,mat,segments);}
  function crest(b,x,y,z,size,mat=GOLD){
    b.ellipsoid([x,y,z],[size*.36,size*.36,size*.12],mat,12,7);
    for(let i=0;i<12;i++){const a=i*TAU/12;b.ellipsoid([x+Math.sin(a)*size*.62,y+Math.cos(a)*size*.62,z],[size*.14,size*.20,size*.07],mat,8,5);}
  }
  function face(b,m,skin){
    const f=m.face,head=[0,2.255,.005],width=[.205,.192,.21,.196][f];
    b.ellipsoid(head,[width,.269,.186],skin,32,24,(p,v)=>{
      const jaw=v>.54?1-.19*((v-.54)/.46):1;
      return [p[0]*jaw,p[1],p[2]*(p[2]>0?1+.03*Math.cos(v*9):1)];
    });
    b.ellipsoid([0,1.995,-.006],[.105,.15,.11],skin,16,10);
    for(const sign of [-1,1]){
      b.ellipsoid([sign*(width-.003),2.23,.006],[.041,.071,.029],skin,14,10);
      b.ellipsoid([sign*(width+.012),2.23,.024],[.018,.039,.009],material('#a26551',0,.85),10,8);
      b.ellipsoid([sign*.080,2.294,.169],[.061,.022,.016],material('#e7d8c6',0,.52),16,10);
      b.ellipsoid([sign*.077,2.294,.183],[.014,.016,.007],material('#31271f',0,.34),12,8);
      b.ellipsoid([sign*.076,2.294,.188],[.007,.01,.003],INK,10,6);
      b.ellipsoid([sign*.073,2.3,.192],[.003,.004,.0018],PEARL,6,4);
      path(b,t=>[sign*mix(.027,.135,t),2.329+.014*Math.sin(t*Math.PI)-.010*t,.172-.012*t],t=>.009*(.7+Math.sin(t*Math.PI)*.3),HAIR,12,6);
      path(b,t=>[sign*mix(.024,.138,t),2.3+.015*Math.sin(t*Math.PI),.18-.016*t],.0038,HAIR,12,5);
    }
    b.ellipsoid([0,2.252,.181],[.023,.071,.024],skin,18,12);
    b.ellipsoid([0,2.209,.204],[.033,.024,.029],skin,18,12);
    for(const sign of [-1,1])b.ellipsoid([sign*.022,2.204,.201],[.012,.008,.013],material('#a77260',0,.8),10,6);
    path(b,t=>[mix(-.054,.054,t),2.157+.004*Math.cos(t*TAU),.174+.013*Math.sin(t*Math.PI)],.004,material('#754d46',0,.7),16,6);
    b.ellipsoid([0,2.146,.178],[.045,.009,.009],material('#bd8271',0,.57),16,6);
    b.ellipsoid([0,2.093,.151],[.064,.034,.02],skin,16,10);
    b.ellipsoid([0,2.373,-.021],[width+.009,.194,.18],HAIR,26,16,(p,v)=>[p[0],p[1],p[2]>0?p[2]*.74-.18*Math.sin(v*Math.PI):p[2]]);
    for(const s of [-1,1])b.ellipsoid([s*(width-.012),2.327,-.012],[.029,.115,.13],HAIR,14,10);
    if(f===2){path(b,t=>[mix(-.055,.055,t),2.174+.006*Math.sin(t*Math.PI),.181],.006,HAIR,14,6);b.ellipsoid([0,2.095,.168],[.037,.025,.009],HAIR,12,8);}
  }
  function hand(b,p,skin,left=false){
    b.ellipsoid(p,[.057,.084,.046],skin,16,12);
    for(let i=0;i<4;i++)b.rod([p[0]+(i-1.5)*.022,p[1]-.032,p[2]+.012],[p[0]+(i-1.5)*.021,p[1]-.093+.007*Math.abs(i-1),p[2]+.03],.012,skin,8);
    b.rod([p[0]+(left?-.052:.052),p[1]+.02,p[2]],[p[0]+(left?-.063:.063),p[1]-.025,p[2]+.035],.018,skin,10);
  }
  function footwear(b,m,cloth){
    const tier=m.equipment.feet?.tier||1;
    for(const s of [-1,1]){
      b.ellipsoid([s*.205,.082,.082],[.12,.075,.205],INK,22,12);
      b.ellipsoid([s*.205,.034,.075],[.128,.025,.216],GOLD_DARK,22,8);
      for(let i=0;i<3;i++)b.rod([s*.205-.086,.108+i*.012,.13-i*.041],[s*.205+.086,.108+i*.012,.13-i*.041],.010,cloth,8);
      if(tier>=4)crest(b,s*.205,.138,.12,.037);
    }
  }
  function samurai(b,m,p,skin){
    const lacquer=material(p.lacquer,.58,.32),cloth=material(p.cloth,.06,.88),cord=material(p.light,.04,.72),dark=material('#17202a',.45,.45);
    for(const s of [-1,1]){
      b.rod([s*.18,1.14,0],[s*.21,.61,0],.122,cloth,18);
      b.rod([s*.21,.62,0],[s*.205,.16,.014],.085,cloth,16);
      b.ellipsoid([s*.205,.43,.067],[.094,.24,.069],lacquer,24,18);
      for(let i=0;i<5;i++)b.rod([s*.205-.065,.25+i*.073,.105],[s*.205+.065,.25+i*.073,.105],.008,GOLD_DARK,8);
      b.rod([s*.10,.20,.02],[s*.10,.64,.02],.009,GOLD,8);
    }
    b.lathe([[1.18,.29,.19],[1.42,.32,.21],[1.73,.365,.235],[1.91,.32,.18],[1.97,.17,.13]],cloth,{steps:32,rings:22,folds:14,foldDepth:.025});
    b.lathe([[1.31,.325,.22],[1.50,.34,.255],[1.76,.365,.253],[1.88,.32,.209]],lacquer,{steps:38,rings:22});
    for(let j=0;j<5;j++){
      const y=1.36+j*.095,rx=.33+j*.007,rz=.24;
      b.ring([0,y,0],[rx,rz+.017],.010,GOLD_DARK,-Math.PI*.57,Math.PI*.57);
      for(let k=-3;k<=3;k++){const a=k*.17;b.ellipsoid([Math.sin(a)*rx,y+.035,Math.cos(a)*rz+.011],[.009,.015,.008],GOLD,8,5);}
    }
    b.lathe([[1.20,.327,.225],[1.26,.33,.23]],GOLD_DARK,{steps:36,rings:3});
    b.ellipsoid([0,1.23,.239],[.066,.049,.021],GOLD,16,10);
    for(let j=0;j<5;j++){
      const y=1.21-j*.083,rx=.32+j*.028,rz=.22+j*.021;
      for(let k=0;k<10;k++){
        const a=k*TAU/10+.055,span=.49;
        b.lathe([[y-.073,rx+.018,rz+.012],[y,rx,rz]],j%2?dark:lacquer,{steps:6,rings:3,start:a,end:a+span});
        const t=a+span/2;b.ellipsoid([Math.sin(t)*(rx+.013),y-.025,Math.cos(t)*(rz+.016)],[.008,.008,.008],GOLD,7,5);
      }
    }
    crest(b,0,1.704,.266,.09);
    for(const s of [-1,1]){
      const shoulder=[s*.40,1.84,0],elbow=[s*.58,1.5,.005],wrist=[s*.67,1.18,.10];
      b.rod(shoulder,elbow,.11,cloth,18);b.rod(elbow,wrist,.081,dark,18);
      b.ellipsoid([s*.625,1.36,.07],[.09,.205,.093],lacquer,20,16);
      for(let j=0;j<5;j++){
        const y=1.91-j*.075,x=s*(.43+j*.02);
        b.ellipsoid([x,y,.008],[.215,.048,.212],lacquer,24,8);
        path(b,t=>[x+mix(-.17,.17,t),y-.014,.132+.07*Math.sin(t*Math.PI)],.007,GOLD_DARK,12,6);
        for(const q of [-1,1])b.rod([x+q*.11,y+.018,.17],[x+q*.11,y-.041,.17],.009,cord,6);
      }
      b.ellipsoid(wrist,[.092,.068,.08],GOLD_DARK,16,10);
      hand(b,[s*.68,1.10,.11],skin,s<0);
      for(let j=0;j<3;j++)b.rod([s*.575,1.27+j*.07,.135],[s*.69,1.27+j*.07,.135],.007,GOLD,8);
    }
    // Kabuto: ribbed bowl, swept neck plates, a visor and tapering kuwagata.
    b.lathe([[2.405,.235,.205],[2.48,.236,.205],[2.59,.175,.16],[2.675,.022,.025]],lacquer,{steps:40,rings:22});
    for(let j=0;j<4;j++)b.lathe([[2.19+j*.064,.345-j*.026,.274-j*.014],[2.25+j*.064,.318-j*.025,.264-j*.014]],lacquer,{steps:30,rings:4,start:.75,end:TAU-.75});
    for(let j=0;j<4;j++)path(b,t=>{const a=mix(.76,TAU-.76,t);return [Math.sin(a)*(.344-j*.026),2.193+j*.064,Math.cos(a)*(.274-j*.014)];},.006,GOLD_DARK,40,6);
    for(let i=0;i<14;i++){
      const a=i*TAU/14;path(b,t=>{const r=.23*Math.sin(t*Math.PI/2);return [Math.sin(a)*r,2.677-.24*(1-Math.cos(t*Math.PI/2)),Math.cos(a)*r*.87];},.006,GOLD_DARK,18,6);
    }
    b.ellipsoid([0,2.424,.17],[.256,.024,.112],lacquer,26,10);
    b.ellipsoid([0,2.432,.254],[.05,.043,.02],GOLD,14,8);
    for(const s of [-1,1])path(b,t=>[s*(.025+.34*Math.sin(t*1.35)),2.51+.37*t-.03*Math.sin(t*Math.PI),.17+.025*Math.sin(t*Math.PI)],t=>.032*(1-t)+.002,GOLD,Math.round(24*b.detail),9);
    b.ellipsoid([0,2.693,0],[.035,.023,.035],GOLD,16,8);
    footwear(b,m,cord);
  }
  function sleeve(b,sign,mat,trim){
    b.surface(b.segments(22),b.segments(22),(u,v)=>{
      const theta=u*TAU,x=sign*(.31+v*.50),drop=.18+.36*Math.sin(v*Math.PI/2),y=1.77+Math.cos(theta)*drop-.05*v,z=Math.sin(theta)*(.16-.035*v),fold=.013*Math.sin(v*8*Math.PI)*Math.sin(theta);
      return [x,y,z+fold,sign*.05,Math.cos(theta)/drop,Math.sin(theta)/.14];
    },mat);
    path(b,t=>{const a=t*TAU;return [sign*.81,1.72+Math.cos(a)*.54,Math.sin(a)*.125];},.013,trim,36,8);
    path(b,t=>[sign*mix(.35,.79,t),1.58-.37*t,.151+.013*Math.sin(t*8*Math.PI)],.010,trim,24,6);
  }
  function noble(b,m,p,skin){
    const hoo=m.role==='hoo',silk=material(hoo?'#d8d7c7':p.silk,.11,.65),inner=material(hoo?'#808f85':'#f0ddbb',.06,.82),collar=material(hoo?'#ebba61':'#d5b981',.42,.48),accent=material(p.lacquer,.38,.38);
    b.lathe([[.13,.45,.26],[.23,.50,.29],[.65,.43,.26],[1.10,.36,.23],[1.55,.31,.205],[1.87,.36,.18],[1.98,.16,.115]],inner,{steps:42,rings:32,folds:16,foldDepth:.042});
    b.lathe([[.19,.48,.285],[.28,.51,.30],[.65,.45,.28],[1.17,.35,.24],[1.58,.35,.24],[1.89,.37,.19],[1.98,.17,.12]],silk,{steps:52,rings:38,folds:18,foldDepth:.04});
    for(const s of [-1,1]){
      b.rod([s*.31,1.83,0],[s*.60,1.48,.04],.09,inner,16);
      sleeve(b,s,silk,collar);hand(b,[s*.68,1.10,.14],skin,s<0);
      path(b,t=>[s*mix(.45,.24,t),mix(.27,1.56,t),.283-.05*t+.007*Math.sin(t*15)],.008,collar,28,6);
      path(b,t=>[s*mix(.14,.025,t),mix(1.99,1.62,t),mix(.123,.259,t)],.026,inner,20,8);
      path(b,t=>[s*mix(.17,.065,t),mix(1.99,1.61,t),mix(.139,.267,t)],.012,collar,20,8);
      crest(b,s*.60,1.55,.176,.064,collar);
      crest(b,s*.26,.56,.277,.075,collar);
      crest(b,s*.31,.98,.244,.060,collar);
      crest(b,s*.21,1.64,.231,.055,collar);
    }
    for(let i=0;i<3;i++)b.ring([0,.22+i*.025,0],[.483+i*.003,.296+i*.002],.009,collar);
    b.lathe([[1.27,.358,.25],[1.35,.354,.249]],accent,{steps:42,rings:4});
    b.ring([0,1.30,0],[.357,.252],.012,GOLD);
    path(b,t=>[.08+.03*Math.sin(t*9),1.29-.72*t,.272+.01*Math.sin(t*7)],.013,GOLD,24,8);
    path(b,t=>[-.06-.025*Math.sin(t*9),1.29-.55*t,.273],.013,GOLD,24,8);
    for(const x of [.095,-.07])for(let j=0;j<5;j++)b.rod([x+(j-2)*.008,.65,.28],[x+(j-2)*.010,.55,.285],.004,GOLD,5);
    if(hoo){
      // Ceremonial kesa and a round prayer-bead necklace.
      b.surface(b.segments(8),b.segments(18),(u,v)=>{const y=1.89-v*.56,x=.23-v*.44+(u-.5)*.12,z=.22+.048*Math.sin(v*Math.PI);return [x,y,z,0,0,1];},collar);
      for(let i=0;i<28;i++){const a=i*TAU/28;b.ellipsoid([Math.sin(a)*.24,1.57+Math.cos(a)*.26,.255+.014*Math.sin(a)],[.017,.019,.017],i%7===0?GOLD:material('#4c304b',.2,.35),12,8);}
      b.ellipsoid([0,2.48,-.035],[.211,.112,.186],inner,28,18);
      for(const s of [-1,1])b.ellipsoid([s*.194,2.37,-.03],[.05,.16,.155],inner,18,16);
      crest(b,0,2.515,.147,.047);
    }else{
      b.lathe([[2.43,.19,.16],[2.49,.185,.15],[2.72,.13,.105],[2.89,.035,.06]],INK,{steps:34,rings:26});
      b.ring([0,2.447,0],[.19,.16],.009,GOLD);
      for(const s of [-1,1])path(b,t=>[s*(.17-.05*Math.sin(t*Math.PI)),2.45-.48*t,.043+.06*Math.sin(t*Math.PI)],.006,GOLD_DARK,22,6);
      crest(b,0,2.588,.128,.05);
      path(b,t=>[0,2.63-.27*t,-.125-.10*t],.025,INK,16,8);
    }
    footwear(b,m,collar);
  }
  function sword(b,kusanagi,accent){
    const x=.69,y=1.06,z=.18,blade=1.18,hilt=.25,metal=kusanagi?material('#ecedc7',.82,.14,.08):SILVER;
    b.rod([x,y,z],[x,y+hilt,z],.027,accent,16);
    for(let i=0;i<8;i++)b.ring([x,y+.018+i*.029,z],.029,.005,GOLD_DARK);
    b.ellipsoid([x,y+hilt+.015,z],[kusanagi?.135:.087,.021,.066],GOLD,22,10);
    b.ellipsoid([x,y-.018,z],[.043,.038,.043],GOLD,16,10);
    const y0=y+hilt+.027;
    for(const side of [-1,1])b.surface(4,b.segments(25), (u,v)=>{
      const w=(u-.5)*2,width=(kusanagi?.045:.031)*(v>.87?(1-v)/.13:1),curve=kusanagi?0:.095*v*v;
      return [x+curve+w*width,y0+v*blade,z+side*(.004+.010*(1-Math.abs(w))),-side*Math.sign(w)*.12,0,side,1-.08*Math.abs(w)];
    },metal);
    if(kusanagi){
      const jade=material('#68e0b6',.56,.19,.45);
      b.ellipsoid([x,y+.10,z+.03],[.019,.043,.015],jade,16,12);
      for(const s of [-1,1])path(b,t=>[x+s*(.025+.08*Math.sin(t*Math.PI)),y+hilt-.02+.16*t,z],t=>.012*(1-t)+.004,GOLD,18,8);
      path(b,t=>[x,y0+.025+t*(blade-.09),z+.016],.004,jade,32,6);
    }
  }
  function weapon(b,m,p){
    const w=m.equipment.weapon||{},id=w.id||'',name=w.name||'',type=w.weaponType||(/naginata|薙刀/.test(id+name)?'naginata':/spear|yari|槍/.test(id+name)?'spear':/bow|yumi|弓/.test(id+name)?'bow':/fan|shaku|笏|扇/.test(id+name)?'fan':/staff|杖/.test(id+name)?'staff':'sword'),accent=material(p.lacquer,.4,.35),x=.69,z=.18;
    if(id==='kusanagi'||m.role==='joko'){sword(b,true,accent);return;}
    if(type==='sword'){sword(b,false,accent);return;}
    if(type==='spear'||type==='naginata'||type==='staff'){
      b.rod([x,.20,z],[x,2.61,z],.021,material('#472b23',.12,.68),16);
      for(const y of [.23,1.0,1.25,2.45])b.ring([x,y,z],.024,.007,GOLD);
      if(type==='staff'){
        const points=[];for(let i=0;i<=40;i++){const a=i*TAU/40;points.push([x+Math.sin(a)*.13,2.68+Math.cos(a)*.13,z]);}b.tube(points,.012,GOLD,10);b.ellipsoid([x,2.69,z],[.055,.07,.055],material('#8cc9c5',.6,.22,.18),24,18);
      }else for(const side of [-1,1])b.surface(4,b.segments(15),(u,v)=>{const width=Math.sin(v*Math.PI)*.058,curve=type==='naginata'?.13*v*v:0;return [x+curve+(u-.5)*width,2.50+v*.38,z+side*(.004+.008*Math.sin(u*Math.PI)),0,0,side];},SILVER);
    }else if(type==='bow'){
      path(b,t=>[x+.20*Math.sin(t*Math.PI),.45+t*1.66,z],.021,material('#85563d',.2,.55),48,12);
      b.rod([x,.45,z],[x,2.11,z],.0035,PEARL,5);
      for(const y of [.50,.79,1.6,2.06])b.ellipsoid([x+.20*Math.sin((y-.45)/1.66*Math.PI),y,z],[.026,.026,.026],GOLD,12,8);
    }else{
      // A ceremonial shaku has a clear slender silhouette even at map scale.
      b.surface(b.segments(8),b.segments(18),(u,v)=>{const a=u*TAU,rx=.032+.018*v,y=.99+v*.59;return [x+Math.cos(a)*rx-.055*v,y,z+Math.sin(a)*.012,Math.cos(a),0,Math.sin(a)];},material('#e5d3a0',.14,.54));
      crest(b,x-.038,1.46,z+.014,.033);
    }
  }
  function buildGeometry(options={},requestedQuality='low'){
    const m=normalizeModel(options),q=QUALITY[requestedQuality]?requestedQuality:resolveQuality(requestedQuality),b=new MeshBuilder(QUALITY[q].detail),p=PALETTES[m.palette],skin=material(['#cca082','#c39a78','#b98b6e','#dfb69a'][m.face],0,.66);
    // A sculpted display plinth anchors the feet. It is part of the real scene.
    b.lathe([[-.075,.60,.43],[-.042,.63,.46],[-.012,.60,.43],[.006,.59,.425]],material('#111e2b',.65,.39),{steps:48,rings:5});
    b.surface(b.segments(48),3,(u,v)=>[Math.sin(u*TAU)*.59*v,.006,Math.cos(u*TAU)*.425*v,0,1,0],material('#172833',.52,.48));
    const rim=material(p.light,.45,.28,.3);b.ring([0,-.025,0],[.608,.438],.008,rim);
    face(b,m,skin);
    if(m.role==='samurai')samurai(b,m,p,skin);else noble(b,m,p,skin);
    weapon(b,m,p);
    // Higher equipment tiers add visible ornaments without changing the body.
    for(const [slot,item]of Object.entries(m.equipment))if(slot!=='weapon'&&(item.tier>=5||item.upgrade>=10)){
      const y={head:2.50,upper:1.83,lower:.96,feet:.22}[slot];for(const s of [-1,1])crest(b,s*(slot==='head'?.13:slot==='feet'?.205:.23),y,slot==='head'?.176:.26,.023+Math.min(30,item.upgrade||0)*.00035);
    }
    return {...b.finish(),quality:q,role:m.role};
  }
  const VERTEX=`
    attribute vec3 aPosition; attribute vec3 aNormal; attribute vec3 aColor; attribute vec3 aMaterial;
    uniform mat4 uProjection; uniform mat4 uView; uniform mat4 uModel;
    varying vec3 vPosition; varying vec3 vNormal; varying vec3 vColor; varying vec3 vMaterial;
    void main(){vec4 world=uModel*vec4(aPosition,1.0);vPosition=world.xyz;vNormal=mat3(uModel)*aNormal;vColor=aColor;vMaterial=aMaterial;gl_Position=uProjection*uView*world;}
  `;
  const FRAGMENT=`
    precision mediump float;
    varying vec3 vPosition; varying vec3 vNormal; varying vec3 vColor; varying vec3 vMaterial;
    uniform vec3 uEye;
    void main(){
      vec3 N=normalize(vNormal),V=normalize(uEye-vPosition);
      float metal=vMaterial.x,rough=vMaterial.y;
      vec3 key=normalize(vec3(-3.2,4.5,4.0)),fill=normalize(vec3(3.0,2.1,1.0)),rim=normalize(vec3(1.0,3.2,-3.0));
      float d=max(dot(N,key),0.0),f=max(dot(N,fill),0.0),r=max(dot(N,rim),0.0);
      vec3 base=pow(max(vColor,vec3(0.0)),vec3(2.0));
      vec3 ambient=mix(vec3(.10,.13,.19),vec3(.31,.37,.43),N.y*.5+.5);
      vec3 F0=mix(vec3(.045),base,metal);
      float power=mix(155.0,12.0,rough),spec=pow(max(dot(N,normalize(key+V)),0.0),power)*(1.4-rough*.5);
      float sheen=pow(max(dot(N,normalize(fill+V)),0.0),power*.47)*.40;
      float fresnel=pow(1.0-max(dot(N,V),0.0),4.0);
      float weave=1.0-(1.0-metal)*rough*.018*(sin(vPosition.y*680.0)*sin(vPosition.x*590.0));
      vec3 lit=base*weave*(ambient+vec3(1.17,1.02,.86)*d+vec3(.29,.46,.63)*f)*(1.0-metal*.36);
      lit+=F0*(spec*vec3(2.1,1.9,1.53)+sheen*vec3(.65,.85,1.2));
      lit+=mix(vec3(.15,.34,.39),base,.55)*(r*.51+fresnel*.29);
      lit+=base*vMaterial.z*1.6;
      lit*=mix(.69,1.0,smoothstep(-.05,.32,vPosition.y));
      lit=lit/(lit+vec3(.73));
      gl_FragColor=vec4(pow(lit,vec3(.4545)),1.0);
    }
  `;
  function perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);}
  function viewMatrix(eye,target){const z=unit(sub(eye,target)),x=unit(cross([0,1,0],z)),y=cross(z,x),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
  function rotationMatrix(yaw){const c=Math.cos(yaw),s=Math.sin(yaw);return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]);}
  function shader(gl,type,source){const result=gl.createShader(type);gl.shaderSource(result,source);gl.compileShader(result);if(!gl.getShaderParameter(result,gl.COMPILE_STATUS)){const detail=gl.getShaderInfoLog(result)||'Character shader compilation failed.';gl.deleteShader(result);const error=Error(detail);error.code='shader-compile';throw error;}return result;}
  function program(gl){const p=gl.createProgram();let v=null,f=null;try{v=shader(gl,gl.VERTEX_SHADER,VERTEX);f=shader(gl,gl.FRAGMENT_SHADER,FRAGMENT);gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const error=Error(gl.getProgramInfoLog(p)||'Character shader linking failed.');error.code='shader-link';throw error;}return p;}catch(error){gl.deleteProgram(p);throw error;}finally{if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);}}
  function escape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  let illustrationId=0;
  function fallbackMarkup(options={}){
    const m=normalizeModel(options),p=PALETTES[m.palette],noble=m.role!=='samurai',name=escape(m.hero.name||'育成武将'),role=m.role==='joko'?'上皇':m.role==='hoo'?'法皇':'武将';
    return `<div class="hero-renderer-fallback" role="img" aria-label="${name}・${role}の軽量イラスト"><svg viewBox="0 0 320 400" width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="hero-fallback-robe" x2="1" y2="1"><stop stop-color="${p.light}"/><stop offset=".4" stop-color="${p.lacquer}"/><stop offset="1" stop-color="#111c29"/></linearGradient><linearGradient id="hero-fallback-gold"><stop stop-color="#80602c"/><stop offset=".4" stop-color="#f3d184"/><stop offset="1" stop-color="#aa7d34"/></linearGradient></defs><ellipse cx="157" cy="370" rx="91" ry="16" fill="#07131b"/><ellipse cx="157" cy="367" rx="91" ry="16" fill="none" stroke="${p.light}" stroke-opacity=".5"/><path d="M124 283L121 357H148L156 296 167 357H196L189 283Z" fill="#1b2430"/><path d="M114 151Q94 159 85 210L72 275 102 286 124 212 121 286Q159 312 196 286L192 212 213 284 240 273 224 205Q215 158 195 151Z" fill="url(#hero-fallback-robe)" stroke="#cea95a" stroke-width="2"/>${noble?'<path d="M124 200L101 347Q155 372 210 347L190 202" fill="url(#hero-fallback-robe)" stroke="#bc9a57" stroke-width="2"/><path d="M137 151L160 204 182 151M114 256H199M106 331Q159 350 206 331" fill="none" stroke="#e6d5b0" stroke-width="5"/>':'<path d="M124 170Q158 156 193 170L193 234 123 234Z" fill="url(#hero-fallback-robe)" stroke="#cfa75e" stroke-width="3"/><path d="M125 191H192M125 207H192M125 222H192M119 247H197M118 263H200M117 278H201" stroke="#cda05a" stroke-width="2"/><path d="M94 167L122 155 128 193 91 201ZM192 155L218 168 222 202 188 193Z" fill="url(#hero-fallback-robe)" stroke="#d7b36c" stroke-width="3"/>'}<path d="M136 109Q132 146 145 156L160 162 175 154Q188 138 182 108Z" fill="#cfaa8d"/><path d="M139 128L151 126M168 126L179 128M153 146Q160 149 168 145" stroke="#372b2e" stroke-width="2" fill="none"/><path d="M160 127L156 139 162 140" stroke="#a67960" stroke-width="2" fill="none"/>${m.role==='hoo'?'<path d="M130 130L132 96Q157 69 184 96L188 134 178 116Q157 100 139 116Z" fill="#eee5cc" stroke="#be9d64" stroke-width="2"/>':noble?'<path d="M133 114L136 85 144 39 174 34 184 112Z" fill="#19212b" stroke="#c8a268" stroke-width="2"/>':'<path d="M121 123L128 93Q157 68 187 94L198 124 181 116 137 116Z" fill="url(#hero-fallback-robe)" stroke="#c6a35e" stroke-width="3"/><path d="M151 97Q127 78 124 52Q144 78 157 85 180 76 195 49Q193 80 165 98" fill="url(#hero-fallback-gold)"/>'}<circle cx="160" cy="188" r="13" fill="url(#hero-fallback-gold)"/><circle cx="160" cy="188" r="7" fill="${p.lacquer}"/><path d="M232 279V98L238 81 244 98V279Z" fill="${m.role==='joko'?'#dff9d3':'#c3d6df'}" stroke="#bc964b" stroke-width="2"/><path d="M221 266H255M237 267V310" stroke="url(#hero-fallback-gold)" stroke-width="7"/></svg><p class="hero-renderer-fallback-note">軽量イラスト表示</p></div>`.replaceAll('hero-fallback-robe',`hero-fallback-robe-${++illustrationId}`).replaceAll('hero-fallback-gold',`hero-fallback-gold-${illustrationId}`);
  }
  function illustration(options={}){const html=fallbackMarkup(options);return html.slice(html.indexOf('<svg'),html.lastIndexOf('</svg>')+6);}
  function mount(container,initial={}){
    if(!container||!root.document)return {update(){},setQuality(){},resetView(){},dispose(){},stats:()=>({mode:'unavailable',triangles:0})};
    const document=root.document;let sourceOptions={...initial},model=normalizeModel(sourceOptions),quality=resolveQuality(initial.quality),disposed=false,visible=true,contextLost=false,fallbackReason='',fallbackDetail='',yaw=-.18,elevation=.12,distance=5.7,frame=0,geometry=null,buffers=[],gl=null,p=null,loc=null,drag=null,pinch=null,lastFrame=0,sizeDirty=true,stageWidth=320,stageHeight=460;
    const canvas=document.createElement('canvas');canvas.className='hero-renderer-canvas';canvas.setAttribute('aria-label','3Dキャラクター。左右キーまたはドラッグで回転、上下キーで拡大縮小。Homeキーで正面に戻ります。');canvas.setAttribute('role','img');canvas.tabIndex=0;canvas.style.cssText='display:block;width:100%;height:100%;min-height:inherit;touch-action:pan-y;outline-offset:-5px;';
    const previous=container.querySelector?.('.hero-renderer-canvas,.hero-renderer-fallback');previous?.remove();container.appendChild(canvas);
    const media=root.matchMedia?.('(prefers-reduced-motion: reduce)'),listeners=[];
    const listen=(node,event,fn,options)=>{node?.addEventListener?.(event,fn,options);listeners.push(()=>node?.removeEventListener?.(event,fn,options));};
    const active=()=>!disposed&&!contextLost&&visible&&!document.hidden;
    const notify=()=>{const info=stats();if(typeof model.onStats==='function')model.onStats(info);container.dispatchEvent?.(new root.CustomEvent('sengoku:hero-renderer-ready',{detail:info}));};
    function stats(){return {mode:gl&&!contextLost?'webgl':'illustration',quality,triangles:geometry?.triangles||0,vertices:geometry?.vertices||0,geometryBytes:geometry?.bytes||0,drawCalls:buffers.length,animated:!!(model.motion&&!media?.matches&&active()),visible:active(),error:fallbackReason||null,errorDetail:fallbackDetail||null};}
    function clearBuffers(){if(gl)for(const buf of buffers){gl.deleteBuffer(buf.vertices);gl.deleteBuffer(buf.indices);}buffers=[];}
    function fallback(reason=fallbackReason||'webgl-unavailable',detail=fallbackDetail){contextLost=true;fallbackReason=reason;fallbackDetail=String(detail||'').slice(0,1000);container.setAttribute('data-hero-renderer-fallback',reason);if(frame){root.cancelAnimationFrame(frame);frame=0;}canvas.hidden=true;canvas.style.display='none';let node=container.querySelector('.hero-renderer-fallback');if(node)node.remove();const temp=document.createElement('div');temp.innerHTML=fallbackMarkup(model);node=temp.firstElementChild;if(node){node.style.cssText='height:100%;min-height:inherit;position:relative;';node.querySelector('svg').style.cssText='display:block;width:100%;height:100%;min-height:inherit;';const label=node.querySelector('p');label.style.cssText='position:absolute;bottom:.4rem;left:0;right:0;text-align:center;font-size:12px;opacity:.7;margin:0;';container.appendChild(node);}notify();}
    function upload(){
      if(!gl||contextLost)return;
      const next=buildGeometry(model,quality);clearBuffers();geometry=next;
      for(const chunk of geometry.chunks){const vertices=gl.createBuffer(),indices=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vertices);gl.bufferData(gl.ARRAY_BUFFER,chunk.vertices,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,chunk.indices,gl.STATIC_DRAW);buffers.push({vertices,indices,count:chunk.indices.length});}
      // Keep only metadata; GPU buffers own the mesh until the next appearance change.
      geometry={triangles:next.triangles,vertices:next.vertices,bytes:next.bytes};notify();schedule();
    }
    function initialize(){
      try{
        gl=canvas.getContext('webgl',{alpha:true,antialias:quality!=='low',depth:true,stencil:false,preserveDrawingBuffer:false,powerPreference:'low-power'})||canvas.getContext('experimental-webgl');
        if(!gl){fallback('webgl-unavailable');return;}
        contextLost=false;p=program(gl);loc={};for(const key of ['aPosition','aNormal','aColor','aMaterial'])loc[key]=gl.getAttribLocation(p,key);for(const key of ['uProjection','uView','uModel','uEye'])loc[key]=gl.getUniformLocation(p,key);
        gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.clearColor(0,0,0,0);canvas.hidden=false;canvas.style.display='block';fallbackReason='';fallbackDetail='';container.removeAttribute('data-hero-renderer-fallback');container.querySelector('.hero-renderer-fallback')?.remove();upload();
      }catch(error){clearBuffers();if(gl&&p)gl.deleteProgram(p);p=null;gl=null;fallback(error?.code||'webgl-initialization',error?.message);}
    }
    function draw(timestamp=0){
      frame=0;if(!active()||!gl||!p)return;
      // Rotation does not change the stage's box. Observe size changes rather
      // than asking the layout engine for the same geometry on every frame.
      if(sizeDirty||!resize){const rect=container.getBoundingClientRect();stageWidth=Math.max(1,rect.width||320);stageHeight=Math.max(1,rect.height||460);sizeDirty=false;}
      const width=stageWidth,height=stageHeight,dpr=Math.min(QUALITY[quality].dpr,root.devicePixelRatio||1),w=Math.round(width*dpr),h=Math.round(height*dpr);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(p);
      if(model.motion&&!media?.matches&&!drag&&lastFrame)yaw+=Math.min(80,timestamp-lastFrame)*.000055;lastFrame=timestamp;
      const eye=[0,1.43+elevation*distance,distance],zoom=width/height<.68?1.12:1;
      gl.uniformMatrix4fv(loc.uProjection,false,perspective(.56,Math.max(.2,width/height),.1,30));gl.uniformMatrix4fv(loc.uView,false,viewMatrix([eye[0],eye[1],eye[2]*zoom],[0,1.43,0]));gl.uniformMatrix4fv(loc.uModel,false,rotationMatrix(yaw));gl.uniform3f(loc.uEye,eye[0],eye[1],eye[2]*zoom);
      for(const buffer of buffers){gl.bindBuffer(gl.ARRAY_BUFFER,buffer.vertices);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer.indices);for(const [i,key]of ['aPosition','aNormal','aColor','aMaterial'].entries()){gl.enableVertexAttribArray(loc[key]);gl.vertexAttribPointer(loc[key],3,gl.FLOAT,false,48,i*12);}gl.drawElements(gl.TRIANGLES,buffer.count,gl.UNSIGNED_SHORT,0);}
      if(model.motion&&!media?.matches)schedule();
    }
    function schedule(){if(active()&&gl&&!frame)frame=root.requestAnimationFrame(draw);}
    function stop(){if(frame){root.cancelAnimationFrame(frame);frame=0;}lastFrame=0;}
    function release(){drag=null;pinch=null;canvas.style.cursor='grab';}
    listen(canvas,'pointerdown',event=>{if(event.button>0)return;drag={id:event.pointerId,x:event.clientX,y:event.clientY,kind:event.pointerType};canvas.setPointerCapture?.(event.pointerId);canvas.style.cursor='grabbing';});
    listen(canvas,'pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;yaw+=dx*.011;if(drag.kind!=='touch')elevation=clamp(elevation+dy*.002,-.04,.40);drag.x=event.clientX;drag.y=event.clientY;schedule();});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,event,release);
    listen(canvas,'wheel',event=>{if(!event.ctrlKey&&!event.metaKey&&document.activeElement!==canvas)return;event.preventDefault();distance=clamp(distance+event.deltaY*.004,3.8,8);schedule();},{passive:false});
    listen(canvas,'keydown',event=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)){event.preventDefault();if(event.key==='Home'){yaw=-.18;elevation=.12;distance=5.7;}else if(event.key==='ArrowLeft')yaw-=.15;else if(event.key==='ArrowRight')yaw+=.15;else distance=clamp(distance+(event.key==='ArrowUp'?-.2:.2),3.8,8);schedule();}});
    listen(canvas,'touchstart',event=>{if(event.touches.length===2){pinch=Math.hypot(event.touches[1].clientX-event.touches[0].clientX,event.touches[1].clientY-event.touches[0].clientY);drag=null;}},{passive:true});
    listen(canvas,'touchmove',event=>{if(event.touches.length!==2||!pinch)return;const d=Math.hypot(event.touches[1].clientX-event.touches[0].clientX,event.touches[1].clientY-event.touches[0].clientY);event.preventDefault();distance=clamp(distance*pinch/Math.max(1,d),3.8,8);pinch=d;schedule();},{passive:false});
    listen(canvas,'webglcontextlost',event=>{event.preventDefault();contextLost=true;stop();buffers=[];fallback('webgl-context-lost');});
    listen(canvas,'webglcontextrestored',()=>{if(!disposed)initialize();});
    const resizeStage=()=>{sizeDirty=true;schedule();};
    listen(document,'visibilitychange',()=>{if(document.hidden)stop();else resizeStage();});
    listen(media,'change',()=>{stop();schedule();});
    const resize=root.ResizeObserver?new root.ResizeObserver(resizeStage):null;resize?.observe(container);listen(root,'resize',resizeStage);
    const intersection=root.IntersectionObserver?new root.IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);if(visible)resizeStage();else stop();},{threshold:.01}):null;intersection?.observe(container);
    canvas.style.cursor='grab';initialize();
    return {
      update(options={}){if(disposed)return;const before=JSON.stringify({role:model.role,palette:model.palette,face:model.face,equipment:model.equipment});sourceOptions={...sourceOptions,...options};model=normalizeModel(sourceOptions);const after=JSON.stringify({role:model.role,palette:model.palette,face:model.face,equipment:model.equipment});if(contextLost){fallback();return;}if(before!==after)upload();else schedule();},
      setQuality(value){if(disposed)return;const next=resolveQuality(value);if(next===quality)return;quality=next;if(contextLost)fallback();else upload();},
      resetView(){yaw=-.18;elevation=.12;distance=5.7;schedule();},
      thumbnail(size=160){if(disposed||contextLost||!gl||!active())return null;try{stop();draw(root.performance?.now?.()||0);const target=document.createElement('canvas'),limit=clamp(Number(size)||160,64,256);target.width=Math.round(limit*canvas.width/canvas.height);target.height=limit;const context=target.getContext('2d');if(!context)return null;context.drawImage(canvas,0,0,target.width,target.height);return target.toDataURL('image/webp',.78);}catch(_){return null;}},
      dispose(){if(disposed)return;disposed=true;stop();resize?.disconnect();intersection?.disconnect();for(const off of listeners)off();clearBuffers();if(gl&&p)gl.deleteProgram(p);gl?.getExtension?.('WEBGL_lose_context')?.loseContext();gl=null;p=null;canvas.remove();container.querySelector('.hero-renderer-fallback')?.remove();geometry=null;},
      stats
    };
  }
  const api={mount,buildGeometry,resolveQuality,fallbackMarkup,illustration,qualities:Object.keys(QUALITY)};
  root.SengokuHeroRenderer=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
