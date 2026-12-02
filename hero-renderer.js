/* 戦国VS · personal character atelier. Original procedural meshes and shaders.
 * No network assets or rendering dependency. Geometry is built only on demand.
 */
(function (root) {
  'use strict';
  const rendererURL=root.document?.currentScript?.src;
  const QUALITY = Object.freeze({low:{detail:.8,dpr:1.25},high:{detail:2,dpr:1.75},ultra:{detail:3.5,dpr:2}});
  const VIEW_PRESETS=Object.freeze({
    full:Object.freeze({target:1.55,distance:6.35,elevation:.06,min:4.9,max:8.5}),
    portrait:Object.freeze({target:2.70,distance:1.50,elevation:.03,min:1.03,max:2.3}),
    armor:Object.freeze({target:1.84,distance:3.8,elevation:.045,min:2.3,max:5.1})
  });
  const LIGHTINGS=Object.freeze(['studio','warm','moon']);
  const PALETTES = Object.freeze({
    crimson:{lacquer:'#6f1627',cloth:'#211d30',light:'#d45558',silk:'#7c2635'},
    indigo:{lacquer:'#1b345d',cloth:'#172232',light:'#73b5d7',silk:'#315779'},
    jade:{lacquer:'#174a42',cloth:'#132f2f',light:'#6bd7bc',silk:'#347d65'},
    ivory:{lacquer:'#d0c3a1',cloth:'#3c3943',light:'#fff1cb',silk:'#dfd3b7'}
  });
  const TAU = Math.PI*2;
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const unit=v=>{const l=Math.hypot(...v)||1;return v.map(n=>n/l);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const sub=(a,b)=>a.map((n,i)=>n-b[i]);
  const mix=(a,b,t)=>a+(b-a)*t;
  const color=value=>{if(Array.isArray(value))return value;const s=String(value||'#ffffff').replace('#','');return [0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255);};
  const material=(hex,metal=0,rough=.6,glow=0)=>({color:color(hex),metal,rough,glow});
  // Negative emission values identify surfaces inside the existing 12-float
  // vertex layout: skin -1, woven silk -2, lacquer -3, stone plinth -4.
  const GOLD=material('#c5a263',.90,.30),GOLD_DARK=material('#6f532c',.80,.44),SILVER=material('#bbc9d0',.96,.22),INK=material('#111722',.12,.48),HAIR=material('#191715',.02,.76),PEARL=material('#e4d5b7',.08,.55);
  // Dress, hands and weapons share the same anatomical space. The smooth
  // height mapping lengthens the legs/torso and brings the head to adult
  // proportions; the local head scaling also keeps every crown fitted.
  const ramp=(y,start,width)=>{const t=(y-start)/width;return t<=0?0:t>=1?y-start-width/2:width*(t*t*t-.5*t*t*t*t);};
  function humanPoint(p){
    const [x,y,z,nx,ny,nz]=p;
    if(y<=1.25)return [x,1.35*y,z,nx,ny/1.35,nz,p[6]];
    if(y<=1.93)return [x,1.35*y-.25*ramp(y,1.25,.16),z,nx,ny/(1.35-.25*smooth((y-1.25)/.16)),nz,p[6]];
    const wy=smooth((y-1.93)/.18),ax=Math.abs(x),wx=1-smooth((ax-.42)/.16);
    const ty=clamp((y-1.93)/.18,0,1),tx=clamp((ax-.42)/.16,0,1);
    const scale=1-.27*wy*wx,sx=.27*wy*6*tx*(1-tx)/.16*Math.sign(x),sy=-.27*wx*6*ty*(1-ty)/.18;
    const height=1.35*y-.25*ramp(y,1.25,.16)-.39*ramp(y,1.96,.14),dy=1.35-.25*smooth((y-1.25)/.16)-.39*smooth((y-1.96)/.14);
    // Inverse-transpose of the deformation Jacobian, not just a normal scale.
    const nnz=nz/scale,nnx=(nx-z*sx*nnz)/(scale+x*sx),nny=(ny-x*sy*nnx-z*sy*nnz)/dy;
    return [x*scale,height,z*scale,nnx,nny,nnz,p[6]];
  }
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
        const p=humanPoint(point(i/nu,j/nv)),length=Math.hypot(p[3],p[4],p[5])||1,nx=p[3]/length,ny=p[4]/length,nz=p[5]/length;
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
    sculpt(nu,nv,point,mat){
      // Central differences keep cheek, jaw, nose and cloth-fold lighting
      // attached to the actual sculpt instead of an undeformed sphere.
      this.surface(this.segments(nu),this.segments(nv,5,96),(u,v)=>{
        const p=point(u,v),du=sub(point(u+.0005,v),point(u-.0005,v)),dv=sub(point(u,Math.min(1,v+.0005)),point(u,Math.max(0,v-.0005))),n=cross(du,dv);
        if(Math.hypot(...n)<1e-10)n[2]=1;
        return [p[0],p[1],p[2],n[0],n[1],n[2],p[3]];
      },mat);
    }
    sculptGrid(nu,nv,point,mat){
      // Adjacent samples supply the tangent planes. Reuse each expensive
      // skin relief evaluation across its four neighbours and patch winding.
      nu=this.segments(nu);nv=this.segments(nv,5,96);
      const rows=Array.from({length:nv+1},(_,j)=>Array.from({length:nu+1},(_,i)=>point(i/nu,j/nv)));
      this.surface(nu,nv,(u,v)=>{
        const i=Math.round(nu*u),j=Math.round(nv*v),row=rows[j],p=row[i];
        const left=row[Math.max(0,i-1)],right=row[Math.min(nu,i+1)],top=rows[Math.min(nv,j+1)][i],bottom=rows[Math.max(0,j-1)][i];
        const dx=right[0]-left[0],dy=right[1]-left[1],dz=right[2]-left[2],ex=top[0]-bottom[0],ey=top[1]-bottom[1],ez=top[2]-bottom[2];
        const nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex;
        return [p[0],p[1],p[2],nx,ny,Math.abs(nx)+Math.abs(ny)+Math.abs(nz)<1e-12?1:nz,p[3]];
      },mat);
    }
    ellipsoid(center,radius,mat,segments=20,rings=12,shape){
      const nu=this.segments(segments),nv=this.segments(rings,5,96);
      const angles=Array.from({length:nu+1},(_,i)=>[Math.sin(i/nu*TAU),Math.cos(i/nu*TAU)]);
      const bands=Array.from({length:nv+1},(_,j)=>[Math.sin(j/nv*Math.PI),Math.cos(j/nv*Math.PI)]);
      this.surface(nu,nv,(u,v)=>{
        const [si,co]=angles[Math.round(nu*u)],[s,y]=bands[Math.round(nv*v)],x=si*s,z=co*s;
        const local=shape?shape([x,y,z],v):[x,y,z];
        return [center[0]+local[0]*radius[0],center[1]+local[1]*radius[1],center[2]+local[2]*radius[2],x/radius[0],y/radius[1],z/radius[2]];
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
      const saved=this.detail,rx=Array.isArray(radius)?radius[0]:radius,rz=Array.isArray(radius)?radius[1]:radius;
      if(Math.max(rx,rz)<.07)this.detail=Math.min(saved,1.25);
      const p=[],steps=this.segments(32,12,112);for(let i=0;i<=steps;i++){const a=mix(start,end,i/steps);p.push([center[0]+Math.sin(a)*rx,center[1],center[2]+Math.cos(a)*rz]);}this.tube(p,tube,mat,8);this.detail=saved;
    }
    lathe(profile,mat,{steps=36,rings=16,start=0,end=TAU,folds=0,foldDepth=0}={}){
      const low=profile[0][0],high=profile[profile.length-1][0];
      const sample=y=>{let i=0;while(i<profile.length-2&&profile[i+1][0]<y)i++;const a=profile[i],b=profile[i+1],t=clamp((y-a[0])/(b[0]-a[0]),0,1),s=t*t*(3-2*t);return [mix(a[1],b[1],s),mix(a[2]??a[1],b[2]??b[1],s)];};
      const ringCount=this.segments(rings),ringProfile=Array.from({length:ringCount+1},(_,j)=>{
        const v=j/ringCount,y=mix(low,high,v),r=sample(y),next=sample(Math.min(high,y+.002)),prev=sample(Math.max(low,y-.002));
        const height=Math.min(high,y+.002)-Math.max(low,y-.002)||.004;
        return {y,r,dy:(next[0]-prev[0])/height,dz:(next[1]-prev[1])/height};
      });
      this.surface(this.segments(steps),ringCount,(u,v)=>{
        const {y,r,dy,dz}=ringProfile[Math.round(v*ringCount)],th=mix(start,end,u),phase=th*folds+.18*Math.sin(v*5),wr=1+Math.sin(phase)*foldDepth;
        const si=Math.sin(th),co=Math.cos(th),wt=folds*Math.cos(phase)*foldDepth,wy=.9*Math.cos(v*5)*Math.cos(phase)*foldDepth/(high-low),xt=r[0]*(co*wr+si*wt),zt=r[1]*(-si*wr+co*wt),xy=si*(dy*wr+r[0]*wy),zy=co*(dz*wr+r[1]*wy);
        // The light follows the folded fabric, including the angular slope.
        return [si*r[0]*wr,y,co*r[1]*wr,-zt,zt*xy-xt*zy,xt,1+.015*Math.sin(phase)];
      },mat);
    }
    finish(){this.flush();return {chunks:this.chunks,triangles:this.triangles,vertices:this.chunks.reduce((s,c)=>s+c.vertices.length/12,0),bytes:this.chunks.reduce((s,c)=>s+c.vertices.byteLength+c.indices.byteLength,0)};}
  }
  function path(builder,fn,radius,mat,steps=18,segments=8){const points=[],r=[];for(let i=0;i<=steps;i++){const t=i/steps;points.push(fn(t));r.push(typeof radius==='function'?radius(t):radius);}builder.tube(points,r,mat,segments);}
  function stitch(b,point,mat=GOLD,radius=.0017,steps=18){
    // Embroidery remains below a pixel in the full-body view. Its path shape
    // matters, while multiplying its radial subdivisions would only add work.
    const detail=b.detail;b.detail=Math.min(detail,1);path(b,point,radius,mat,detail<1?Math.max(6,Math.round(steps*.7)):steps,5);b.detail=detail;
  }
  function crest(b,x,y,z,size,mat=GOLD){
    // Tiny tier ornaments never occupy enough pixels to justify ultra-detail
    // petals. Bound them independently so fully upgraded outfits keep the
    // same mobile-safe 16-bit batches and maximum GPU allocation budget.
    const detail=b.detail;if(size<.045)b.detail=Math.min(detail,1);
    b.ellipsoid([x,y,z],[size*.36,size*.36,size*.12],mat,12,7);
    for(let i=0;i<12;i++){const a=i*TAU/12;b.ellipsoid([x+Math.sin(a)*size*.62,y+Math.cos(a)*size*.62,z],[size*.14,size*.20,size*.07],mat,8,5);}
    b.detail=detail;
  }
  function smoothProfile(rows){
    const slopes=rows.map((row,i)=>row.slice(1).map((_,k)=>{
      k++;if(i===0)return (rows[1][k]-row[k])/(rows[1][0]-row[0]);
      if(i===rows.length-1)return (row[k]-rows[i-1][k])/(row[0]-rows[i-1][0]);
      const h0=row[0]-rows[i-1][0],h1=rows[i+1][0]-row[0],a=(row[k]-rows[i-1][k])/h0,c=(rows[i+1][k]-row[k])/h1;
      return a*c<=0?0:(3*(h0+h1))/((2*h1+h0)/a+(h1+2*h0)/c);
    }));
    return y=>{y=clamp(y,rows[0][0],rows[rows.length-1][0]);let i=0;while(i<rows.length-2&&rows[i+1][0]<y)i++;const a=rows[i],c=rows[i+1],h=c[0]-a[0],t=(y-a[0])/h,t2=t*t,t3=t2*t;return a.slice(1).map((value,k)=>(2*t3-3*t2+1)*value+(t3-2*t2+t)*h*slopes[i][k]+(-2*t3+3*t2)*c[k+1]+(t3-t2)*h*slopes[i+1][k]);};
  }
  function face(b,m,skin){
    const f=m.face,width=[1,.96,1.035,.975][f],jaw=[1,.93,1.09,.96][f];
    const profile=[[1.995,.033,.058,.044],[2.018,.070,.093,.034],[2.062,.120,.128,.010],[2.119,.152,.149,-.006],[2.188,.181,.167,-.011],[2.275,.183,.178,-.015],[2.345,.181,.180,-.020],[2.415,.161,.166,-.025],[2.488,.114,.121,-.029],[2.531,.002,.003,-.029]];
    const profileSample=smoothProfile(profile),rowSamples=new Map();
    function sample(y){
      if(!rowSamples.has(y)){
        const [rx,rz,cz]=profileSample(y);
        rowSamples.set(y,[rx*width*mix(jaw,1,smooth((y-2.10)/.12)),rz,cz]);
      }
      return rowSamples.get(y);
    }
    const bump=(x,y,cx,cy,rx,ry)=>Math.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2));
    const browSlope=[.010,-.002,.014,.004][f],eyeHeight=[.023,.019,.022,.025][f];
    const noseWidth=[1,1.12,.94,.88][f],mouthWidth=[.061,.065,.059,.057][f],mouthY=2.146;
    const seamY=x=>mouthY-.0025*Math.exp(-((x/.009)**2))+.003*(x/mouthWidth)**2;
    function relief(x,y){
      const ax=Math.abs(x);
      const cheek=.021*bump(ax,y,.106,2.218,.063,.045)-.009*bump(ax,y,.137,2.142,.042,.053);
      const orbit=-.014*bump(ax,y,.078,2.291,.046,.025)+.014*bump(ax,y,.069,2.325,.056,.021);
      const nose=.036*bump(x,y,0,2.278,.022*noseWidth,.066)+.043*bump(x,y,0,2.229,.026*noseWidth,.028)
        +.021*bump(ax,y,.025*noseWidth,2.219,.014*noseWidth,.014);
      const muzzle=.010*bump(x,y,0,2.15,.080,.045)+.003*bump(ax,y,.009,2.177,.005,.018)
        -.004*bump(x,y,0,2.113,.028,.009)+.009*bump(x,y,0,2.070,.062,.032);
      return cheek+orbit+nose+muzzle;
    }
    const depth=(x,y,rz,cz,co)=>cz+rz*(co>0?Math.pow(co,.50):co)+(co>0?relief(x,y)*co**4:0);
    const front=(x,y)=>{const [rx,rz,cz]=sample(y);return depth(x,y,rz,cz,Math.sqrt(Math.max(0,1-(x/rx)**2)));};
    // Put the nose, eyelid sockets and muzzle directly in the skin. Cluster
    // angular samples around the facial midline to preserve the nostril wings
    // even at phone quality and avoid the seam of a second applied nose mesh.
    b.sculptGrid(64,47,(u,v)=>{
      const axis=(u-.5)*TAU,th=axis-.67*Math.sin(axis),y=mix(1.995,2.531,v);
      const [rx,rz,cz]=sample(y),x=Math.sin(th)*rx,co=Math.cos(th),ax=Math.abs(x);
      const tint=1-Math.max(0,co)**3*(.115*bump(ax,y,.08,2.286,.045,.020)+.035*bump(ax,y,.13,2.155,.045,.042));
      return [x,y,depth(x,y,rz,cz,co),tint];
    },skin);
    // Neck cylinders taper into the jaw and clavicle; paired tendons remain
    // subtle under the collar instead of turning the head into a loose ball.
    b.lathe([[1.88,.103,.090],[1.97,.088,.084],[2.038,.078,.084]],skin,{steps:24,rings:13});
    for(const sign of [-1,1]){
      path(b,t=>[sign*mix(.054,.083,t),mix(2.01,1.9,t),.060-.006*Math.sin(t*Math.PI)],.007,skin,10,6);
      const earX=sign*.181*width;
      b.ellipsoid([earX,2.244,-.003],[.035,.060,.028],skin,18,14);
      b.ellipsoid([earX+sign*.009,2.247,.019],[.017,.035,.006],material('#a97660',0,.78,-1),14,10);
      path(b,t=>{const a=t*TAU;return [earX+sign*(.007+.022*Math.sin(a)),2.248+.046*Math.cos(a),.023+.003*Math.sin(a)];},t=>.0045+.001*Math.sin(t*Math.PI),skin,22,6);
      path(b,t=>[earX+sign*(.006+.006*Math.sin(t*Math.PI)),2.225+.042*t,.027],.004,skin,12,5);
      b.ellipsoid([earX+sign*.012,2.197,.008],[.018,.016,.016],skin,12,9);
      const cx=sign*.077,cy=2.290,half=.0405;
      function lids(x){
        const t=clamp(.5+(x-cx)/(2*half),0,1),arc=Math.sin(t*Math.PI)**.79;
        const center=cy+sign*(x-cx)*.10;
        return [center-eyeHeight*.38*arc,center+eyeHeight*.62*arc];
      }
      const cornea=(x,y)=>front(x,y)+.0022+.0063*Math.max(0,1-((x-cx)/half)**2-((y-cy)/.042)**2);
      const eyePoint=(u,v)=>{const x=cx+half*(2*clamp(u,0,1)-1),[lower,upper]=lids(x),y=mix(lower,upper,v);return [x,y,cornea(x,y),.92+.08*Math.sin(u*Math.PI)-.08*v];};
      b.sculptGrid(26,9,eyePoint,material('#cbbdb0',0,.47));
      // The lids cover the round iris. Every visible ring conforms to the
      // same curved tear film rather than protruding as a separate eyeball.
      const irisX=cx-sign*.0015,irisY=cy+.0015;
      function iris(radius,offset,mat){
        b.sculptGrid(22,9,(u,v)=>{
          const dx=radius*(2*clamp(u,0,1)-1),x=irisX+dx,dy=Math.sqrt(Math.max(0,radius*radius-dx*dx));
          const [lower,upper]=lids(x),y=mix(Math.max(lower,irisY-dy),Math.min(upper,irisY+dy),v);
          return [x,y,cornea(x,y)+offset,.93+.07*(1-v)];
        },mat);
      }
      iris(.0165,.00045,material('#382a24',0,.33));
      iris(.0144,.00085,material(f===1?'#604939':'#523d2e',0,.30));
      iris(.0067,.00125,material('#211d1b',0,.25));
      const highlightX=irisX-.004,highlightY=irisY+.004;
      b.ellipsoid([highlightX,highlightY,cornea(highlightX,highlightY)+.0018],[.0016,.0016,.0009],material('#ddd9c9',0,.24),8,6);
      for(const upper of [false,true]){
        // Blend the lids out into the brow and cheek. Their thickness fades
        // at each corner of the eye instead of outlining the whites.
        b.sculptGrid(24,8,(u,v)=>{
          if(!upper)v=1-v;
          const p=eyePoint(u,upper?1:0),span=Math.sin(clamp(u,0,1)*Math.PI);
          const y=p[1]+(upper?1:-1)*span*(upper?.019:.011)*v;
          const z=mix(p[2]+.0015,front(p[0],y)+.0009,smooth(v))+.0022*span*Math.sin(v*Math.PI);
          return [p[0],y,z,1-(upper?.11:.04)*(1-v)*span];
        },skin);
      }
      path(b,t=>{const p=eyePoint(t,1);return [p[0],p[1]-.0005,p[2]+.0018];},t=>.0003+.0015*Math.sin(t*Math.PI),material('#4a332b',0,.79),22,5);
      const browPoint=t=>{const x=sign*mix(.026,.133,t),y=2.320+browSlope*t+.010*Math.sin(t*Math.PI);return [x,y,front(x,y)+.0018];};
      b.sculptGrid(20,6,(u,v)=>{const t=clamp(sign>0?u:1-u,0,1),p=browPoint(t),span=Math.sin(t*Math.PI)**.58,y=p[1]+(v-.48)*.010*span;return [p[0],y,front(p[0],y)+.0019+.0015*span*Math.sin(v*Math.PI),.82+.19*v+.08*t];},material('#503f34',0,.78));
    }
    for(const sign of [-1,1]){
      const nx=sign*.017*noseWidth,ny=2.213;
      b.ellipsoid([nx,ny,front(nx,ny)+.0009],[.0055,.0023,.0023],material('#87624d',0,.86,-1),12,8);
    }
    const lip=material(['#ae8072','#a57b68','#986e5e','#bd907f'][f],0,.64,-1);
    for(const upper of [false,true])b.sculptGrid(28,9,(u,v)=>{
      u=clamp(u,0,1);const x=mouthWidth*(2*u-1),span=Math.sin(u*Math.PI)**.80;
      const upperHeight=.009+.005*Math.exp(-(((Math.abs(x)-.013)/.009)**2));
      const y=seamY(x)+(upper?v:v-1)*(upper?upperHeight:.013)*span;
      const z=front(x,y)+.0007+span*(.0035*(upper?1-v:v)+.005*Math.sin(v*Math.PI));
      return [x,y,z,upper?.94:1];
    },lip);
    path(b,t=>{const x=mouthWidth*(2*t-1),span=Math.sin(t*Math.PI)**.80,y=seamY(x);return [x,y,front(x,y)+.0010+.0035*span];},t=>.00025+.00075*Math.sin(t*Math.PI),material('#765347',0,.84,-1),24,5);
    // A fitted scalp with a receding temple line and fine directional strands.
    const hairline=a=>2.225+.172*Math.max(0,Math.cos(a))+.020*Math.sin(a*2)**2;
    const hairPoint=(u,v)=>{const a=u*TAU,y=mix(hairline(a),2.54,v),[rx,rz,cz]=sample(Math.min(y,2.53)),co=Math.cos(a);return [Math.sin(a)*(rx+.007)*(1-.5*Math.max(0,(v-.95)/.05)),y,cz+(rz+.007)*(co>0?Math.pow(co,.5):co)];};
    b.sculptGrid(40,18,hairPoint,HAIR);
    for(let j=0;j<32;j++){const a=j/32;path(b,t=>{const p=hairPoint(a+.014*Math.sin(t*Math.PI),t*.94);return [p[0]*1.005,p[1],p[2]+.001*Math.cos(a*TAU)];},.0008,material(j%3?'#25221d':'#393026',0,.72),18,5);}
    if(f===2){
      for(const sign of [-1,1])for(let j=0;j<10;j++)path(b,t=>{const x=sign*(.008+j*.003+t*.015),y=2.165-j*.0004-.009*t;return [x,y,front(x,y)+.005];},.0010,HAIR,7,5);
      for(let j=0;j<13;j++)path(b,t=>{const x=(j-6)*.004,y=2.081-.021*t;return [x,y,front(x,y)+.003];},.0009,HAIR,8,5);
    }
  }
  function hand(b,p,skin,left=false){
    const sign=left?-1:1,grip=!left,nail=material('#c9a78f',0,.48,-1);
    b.ellipsoid(p,[.052,.070,.031],skin,22,16,(v)=>[v[0]*(1-.08*v[1]),v[1],v[2]*(1+.06*v[1])]);
    // Metacarpals, three tapered phalanges, small knuckles and fitted nails.
    for(let i=0;i<4;i++){
      const x=p[0]+sign*(i-1.5)*.023,length=[.092,.105,.099,.077][i],y=p[1]-.039,z=p[2]+.009;
      const points=grip?[[x,y,z],[x,y-length*.44,z+.035],[x,y-length*.66,z+.062],[x,y-length*.46,z+.074]]:[[x,y,z],[x+sign*(i-1.5)*.002,y-length*.48,z+.008],[x+sign*(i-1.5)*.003,y-length*.81,z+.014],[x+sign*(i-1.5)*.004,y-length,z+.019]];
      b.tube(points,[.0115,.011,.0091,.0077],skin,10);
      for(let j=1;j<3;j++)b.ellipsoid(points[j],[.0114-.001*j,.012-.0015*j,.010-.0008*j],skin,12,8);
      const end=points[3];b.ellipsoid(end,[.008,.009,.0078],skin,12,8);
      if(!grip)b.ellipsoid([end[0],end[1]+.009,end[2]-.0055],[.0065,.011,.0016],nail,12,8);
      path(b,t=>[x,p[1]+.040-t*.07,p[2]-.029-.001*Math.sin(t*Math.PI)],.0014,skin,8,5);
    }
    const thumb=[[p[0]-sign*.046,p[1]+.019,p[2]+.009],[p[0]-sign*.068,p[1]-.008,p[2]+.026],[p[0]-sign*(grip?.042:.078),p[1]-.043,p[2]+(grip?.063:.039)]];
    b.tube(thumb,[.021,.016,.012],skin,12);b.ellipsoid(thumb[2],[.012,.016,.011],skin,14,10);
    b.ellipsoid([thumb[2][0]-sign*.004,thumb[2][1]+.005,thumb[2][2]+.008],[.008,.011,.002],nail,12,8);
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
    const lacquer=material(p.lacquer,.18,.32,-3),cloth=material(p.cloth,.015,.89,-2),cord=material(p.light,.015,.78,-2),dark=material('#20252b',.63,.48);
    for(const s of [-1,1]){
      b.tube([[s*.18,1.19,0],[s*.19,.98,.012],[s*.21,.70,.016],[s*.21,.61,0]],[.139,.128,.098,.092],cloth,22);
      b.tube([[s*.21,.66,0],[s*.21,.48,-.005],[s*.205,.29,.002],[s*.205,.15,.014]],[.094,.104,.078,.062],cloth,20);
      b.ellipsoid([s*.205,.43,.067],[.094,.24,.069],lacquer,24,18);
      for(let i=0;i<5;i++)b.rod([s*.205-.065,.25+i*.073,.105],[s*.205+.065,.25+i*.073,.105],.008,GOLD_DARK,8);
      b.rod([s*.10,.20,.02],[s*.10,.64,.02],.009,GOLD,8);
    }
    b.lathe([[1.18,.29,.19],[1.42,.32,.21],[1.73,.365,.235],[1.91,.32,.18],[1.97,.17,.13]],cloth,{steps:32,rings:22,folds:14,foldDepth:.025});
    b.lathe([[1.965,.180,.138],[1.997,.125,.102],[2.023,.089,.089]],cloth,{steps:30,rings:8,folds:8,foldDepth:.012});
    b.lathe([[1.31,.325,.22],[1.50,.34,.255],[1.76,.365,.253],[1.88,.32,.209]],lacquer,{steps:38,rings:22});
    for(let j=0;j<5;j++){
      const y=1.36+j*.095,rx=.33+j*.007,rz=.24;
      b.ring([0,y,0],[rx,rz+.017],.005,GOLD_DARK,-Math.PI*.57,Math.PI*.57);
      for(let k=-3;k<=3;k++){const a=k*.17;b.ellipsoid([Math.sin(a)*rx,y+.035,Math.cos(a)*rz+.011],[.0045,.006,.0035],GOLD,8,5);}
      for(const sign of [-1,1])for(const a of [.43,.68])stitch(b,t=>{const angle=sign*(a+.025*Math.sin(t*Math.PI));return [Math.sin(angle)*(rx+.004),y+.042-.075*t,Math.cos(angle)*(rz+.026)];},cord,.0023,12);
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
      b.tube([shoulder,[s*.49,1.70,.002],elbow],[.113,.119,.084],cloth,22);
      b.tube([elbow,[s*.62,1.38,.04],wrist],[.087,.096,.055],dark,22);
      b.ellipsoid([s*.625,1.36,.07],[.09,.205,.093],lacquer,20,16);
      for(let j=0;j<5;j++){
        const y=1.91-j*.075,rx=.20+j*.007,rz=.178+j*.003,cx=.345+j*.020;
        // Sode are overlapping thin curved lamellae, not padded ellipsoids.
        for(const outside of [true,false])b.surface(b.segments(22),b.segments(3,2,12),(u,v)=>{
          const a=mix(-.18,Math.PI+.18,u),inset=outside?0:.010,x=s*(cx+Math.sin(a)*(rx-inset));
          return [x,y-v*.061-.014*Math.sin(a),(rz-inset)*Math.cos(a),s*Math.sin(a)*(outside?1:-1),0,Math.cos(a)*(outside?1:-1)];
        },outside?lacquer:dark);
        for(const edge of [0,.061])path(b,t=>{const a=mix(-.18,Math.PI+.18,t);return [s*(cx+Math.sin(a)*rx),y-edge-.014*Math.sin(a),rz*Math.cos(a)];},.0032,GOLD_DARK,26,6);
        for(const a of [.08,.43,Math.PI-.43,Math.PI-.08]){
          const x=s*(cx+Math.sin(a)*(rx+.004)),z=(rz+.004)*Math.cos(a);
          b.rod([x,y-.012,z],[x,y-.052,z],.0038,cord,6);
        }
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
      const a=i*TAU/14;path(b,t=>{const r=.23*Math.sin(t*Math.PI/2);return [Math.sin(a)*r,2.677-.24*(1-Math.cos(t*Math.PI/2)),Math.cos(a)*r*.87];},.003,GOLD_DARK,18,6);
    }
    b.ellipsoid([0,2.424,.17],[.256,.024,.112],lacquer,26,10);
    b.ellipsoid([0,2.432,.254],[.05,.043,.02],GOLD,14,8);
    for(const s of [-1,1])for(const side of [-1,1])b.surface(b.segments(5),b.segments(28),(u,t)=>{
      const w=(u-.5)*2,width=.029*(1-t)+.0012;
      return [s*(.025+.34*Math.sin(t*1.35))+w*width,2.51+.37*t-.03*Math.sin(t*Math.PI),.17+.025*Math.sin(t*Math.PI)+side*.004,0,0,side];
    },GOLD);
    b.ellipsoid([0,2.693,0],[.035,.023,.035],GOLD,16,8);
    footwear(b,m,cord);
  }
  function sleeve(b,sign,mat,trim){
    // The sleeve hangs from the shoulder towards the wrist. Its old circular
    // cross-section grew upwards into a rigid wing; both edges now descend.
    const point=(u,v)=>{const a=u*TAU,si=Math.sin(a),co=Math.cos(a),drop=.10+.20*v,fold=.010*Math.sin(v*6*Math.PI+.5*co)*Math.sin(Math.PI*v);return [sign*(.31+.41*v),1.80-.61*v+co*drop,si*(.165-.046*v+fold)];};
    b.sculpt(24,24,point,mat);
    path(b,t=>point(t,1),.0055,trim,36,7);
    stitch(b,t=>point(t,.965),trim,.0016,36);
    for(const side of [0.25,.75])path(b,t=>{const p=point(side,t);return [p[0],p[1],p[2]+(side===.25?.002:-.002)];},.0025,trim,24,5);
    for(const v of [.49,.71])stitch(b,t=>{const p=point(.25+.035*Math.sin(t*TAU),v+.07*Math.cos(t*TAU));return [p[0],p[1],p[2]+.004];},trim,.0017,28);
  }
  function noble(b,m,p,skin){
    const hoo=m.role==='hoo',silk=material(hoo?'#c4c5b7':p.silk,.06,.58,-2),inner=material(hoo?'#738279':'#d4c7ae',.025,.83,-2),collar=material(hoo?'#bd9b60':'#b9a277',.65,.43),accent=material(p.lacquer,.18,.34,-3);
    b.lathe([[.13,.45,.26],[.23,.50,.29],[.65,.43,.26],[1.10,.36,.23],[1.55,.31,.205],[1.87,.36,.18],[1.98,.16,.115]].map(([y,x,z])=>[y,x*.86,z*.86]),inner,{steps:32,rings:24,folds:14,foldDepth:.025});
    const robeProfile=[[.19,.48,.285],[.28,.51,.30],[.65,.45,.28],[1.17,.35,.24],[1.58,.35,.24],[1.89,.37,.19],[1.98,.17,.12]],folds=b.detail<1?12:18,foldDepth=.065;
    b.lathe(robeProfile,silk,{steps:52,rings:38,folds,foldDepth});
    // A fitted neckline covers the opening between robe and neck; the
    // smaller hidden lining cannot cut through the outer brocade's folds.
    b.lathe([[1.975,.190,.137],[1.997,.145,.110],[2.032,.086,.089]],inner,{steps:30,rings:8,folds:8,foldDepth:.010});
    const robePoint=(a,y,offset=.003)=>{let i=0;while(i<robeProfile.length-2&&robeProfile[i+1][0]<y)i++;const p0=robeProfile[i],p1=robeProfile[i+1],s=smooth((y-p0[0])/(p1[0]-p0[0])),v=(y-.19)/1.79,wr=1+Math.sin(a*folds+.18*Math.sin(v*5))*foldDepth,rx=mix(p0[1],p1[1],s)*wr+offset,rz=mix(p0[2],p1[2],s)*wr+offset;return [Math.sin(a)*rx,y,Math.cos(a)*rz];};
    // Gold-thread medallions lie on the cloth, following its actual folds.
    for(const side of [-1,1])for(const row of [.43,.76,1.08,1.51]){
      const a=side*(row>1.3?.39:.28),r=row>1.3?.027:.037;
      for(const direction of [-1,1])stitch(b,t=>{const angle=t*TAU,wave=1+.23*Math.cos(angle*4);return robePoint(a+Math.sin(angle)*r*wave*2.8,row+Math.cos(angle)*r*wave*direction);},collar,.0014,32);
      stitch(b,t=>robePoint(a+.025*Math.sin(t*TAU),row+mix(-.077,.077,t)),collar,.0013,22);
    }
    for(const s of [-1,1]){
      b.rod([s*.31,1.83,0],[s*.60,1.48,.04],.068,inner,16);
      sleeve(b,s,silk,collar);
      // A continuous clothed forearm and overlapping wrist emerge from the
      // sleeve opening; the ceremonial drape must never leave a floating hand.
      b.tube([[s*.60,1.48,.04],[s*.65,1.31,.10],[s*.68,1.18,.14]],[.076,.062,.047],inner,18);
      b.tube([[s*.68,1.23,.14],[s*.68,1.15,.14]],[.041,.038],skin,16);
      b.ellipsoid([s*.68,1.185,.14],[.050,.018,.042],inner,16,8);
      hand(b,[s*.68,1.10,.14],skin,s<0);
      path(b,t=>robePoint(s*mix(.98,.70,t),mix(.27,1.56,t),.004),.004,collar,32,6);
      path(b,t=>[s*mix(.14,.025,t),mix(1.99,1.62,t),mix(.123,.259,t)],.026,inner,20,8);
      path(b,t=>[s*mix(.17,.065,t),mix(1.99,1.61,t),mix(.139,.267,t)],.012,collar,20,8);
      // The cuff's embroidery moves with the lowered sleeve, not in midair.
      crest(b,s*.56,1.43,.139,.039,collar);
    }
    const breast=robePoint(0,1.53,.010);crest(b,breast[0],breast[1],breast[2],.052,collar);
    for(let i=0;i<3;i++)b.ring([0,.22+i*.025,0],[.483+i*.003,.296+i*.002],.009,collar);
    b.lathe([[1.27,.378,.265],[1.35,.376,.264]],accent,{steps:42,rings:4});
    b.ring([0,1.30,0],[.380,.267],.006,GOLD);
    path(b,t=>[.08+.025*Math.sin(t*6),1.29-.72*t,.276+.008*Math.sin(t*7)],.008,GOLD,24,7);
    path(b,t=>[-.06-.020*Math.sin(t*6),1.29-.55*t,.277],.008,GOLD,24,7);
    for(const x of [.095,-.07])for(let j=0;j<5;j++)b.rod([x+(j-2)*.008,.65,.28],[x+(j-2)*.010,.55,.285],.004,GOLD,5);
    if(hoo){
      // Ceremonial kesa and a round prayer-bead necklace.
      b.sculpt(8,18,(u,v)=>robePoint(.66-v*1.26+(u-.5)*.32,1.89-v*.56,.008),material('#b69a5f',.15,.67,-2));
      for(let i=0;i<28;i++){const a=i*TAU/28,p=robePoint(Math.asin(Math.sin(a)*.67),1.57+Math.cos(a)*.26,.025);b.ellipsoid(p,[.014,.016,.014],i%7===0?GOLD:material('#413041',.15,.31),12,8);}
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
    const x=.69,y=1.06,z=.18,blade=1.18,hilt=.25,metal=kusanagi?material('#dce1c6',.92,.22,.025):SILVER,edge=material(kusanagi?'#edf0d8':'#d6e0e4',.97,.18),wrap=material(kusanagi?'#8b7954':'#383a38',.08,.72,-2);
    b.rod([x,y,z],[x,y+hilt,z],.027,accent,16);
    // Crossed silk tsukamaki, with the underlying grip visible in each diamond.
    for(let i=0;i<7;i++)for(const side of [-1,1])for(const direction of [-1,1])stitch(b,t=>{const dx=mix(-.026,.026,t);return [x+dx,y+.010+i*.033+(direction>0?t:1-t)*.033,z+side*Math.sqrt(Math.max(0,.028*.028-dx*dx))];},wrap,.0039,14);
    for(const yy of [y+.002,y+hilt-.006])b.ring([x,yy,z],.029,.004,GOLD);
    b.ellipsoid([x,y+hilt+.015,z],[kusanagi?.135:.087,.021,.066],GOLD,22,10);
    b.ellipsoid([x,y-.018,z],[.043,.038,.043],GOLD,16,10);
    stitch(b,t=>[x+Math.cos(t*TAU)*(kusanagi?.125:.080),y+hilt+.033,z+Math.sin(t*TAU)*.058],GOLD_DARK,.002,40);
    const y0=y+hilt+.027;
    const bladeWidth=v=>(kusanagi?.045:.034)*(1-smooth((v-.86)/.14)),bladeCurve=v=>kusanagi?0:.095*v*v;
    // Separate honed edge and shinogi facets give the blade a true ridge and
    // distinct reflections as it turns, instead of a single silver rectangle.
    for(const side of [-1,1])for(const range of [[-1,-.60],[-.60,0],[0,.60],[.60,1]])b.surface(2,b.segments(25),(u,v)=>{
      const w=mix(range[0],range[1],u),width=bladeWidth(v),thickness=(.002+.012*(1-Math.abs(w)))*(1-smooth((v-.92)/.08)),slope=.012/Math.max(.008,width);
      return [x+bladeCurve(v)+w*width,y0+v*blade,z+side*thickness,Math.sign(w)*slope,-(kusanagi?0:.16*v)*Math.sign(w)*slope,side,1];
    },Math.abs(range[0]+range[1])>1?edge:metal);
    for(const side of [-1,1])stitch(b,t=>{const v=.025+t*.92,w=-.64+.045*Math.sin(v*62);return [x+bladeCurve(v)+w*bladeWidth(v),y0+v*blade,z+side*(.002+.012*(1-Math.abs(w))+.0007)];},material('#dce2dc',.88,.39),.00085,56);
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
    const m=normalizeModel(options),q=QUALITY[requestedQuality]?requestedQuality:resolveQuality(requestedQuality),b=new MeshBuilder(QUALITY[q].detail),p=PALETTES[m.palette],skin=material(['#bf977d','#b68f72','#aa8066','#cfa88e'][m.face],0,.69,-1);
    // A sculpted display plinth anchors the feet. It is part of the real scene.
    b.lathe([[-.075,.60,.43],[-.042,.63,.46],[-.012,.60,.43],[.006,.59,.425]],material('#101823',.42,.44,-4),{steps:48,rings:5});
    b.surface(b.segments(48),3,(u,v)=>[Math.sin(u*TAU)*.59*v,.006,Math.cos(u*TAU)*.425*v,0,1,0],material('#1a2230',.27,.59,-4));
    b.ring([0,-.025,0],[.608,.438],.005,GOLD_DARK);
    stitch(b,t=>[Math.sin(t*TAU)*.57,.007,Math.cos(t*TAU)*.405],GOLD_DARK,.0018,80);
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
    varying vec3 vPosition; varying vec3 vLocalPosition; varying vec3 vNormal; varying vec3 vColor; varying vec3 vMaterial;
    void main(){vec4 world=uModel*vec4(aPosition,1.0);vPosition=world.xyz;vLocalPosition=aPosition;vNormal=mat3(uModel)*aNormal;vColor=aColor;vMaterial=aMaterial;gl_Position=uProjection*uView*world;}
  `;
  const FRAGMENT=`
    precision mediump float;
    varying vec3 vPosition; varying vec3 vLocalPosition; varying vec3 vNormal; varying vec3 vColor; varying vec3 vMaterial;
    uniform vec3 uEye;
    uniform float uLighting;
    const float PI=3.14159265;
    vec3 studioLight(vec3 N,vec3 V,vec3 L,vec3 radiance,vec3 base,float metal,float rough){
      vec3 H=normalize(V+L),F0=mix(vec3(.035),base,metal);
      float NoL=max(dot(N,L),0.0),NoV=max(dot(N,V),.001),NoH=max(dot(N,H),0.0),VoH=max(dot(V,H),0.0);
      float a=max(.045,rough*rough),a2=a*a,den=NoH*NoH*(a2-1.0)+1.0;
      float D=a2/(PI*max(.000003,den*den)),k=(rough+1.0)*(rough+1.0)/8.0;
      float G=NoL/(NoL*(1.0-k)+k)*NoV/(NoV*(1.0-k)+k);
      vec3 F=F0+(1.0-F0)*pow(1.0-VoH,5.0);
      return ((1.0-F)*(1.0-metal)*base/PI+D*G*F/max(.004,4.0*NoL*NoV))*radiance*NoL;
    }
    float spot(vec2 p,vec2 center,vec2 radius){vec2 q=(p-center)/radius;return exp(-dot(q,q));}
    void main(){
      vec3 N=normalize(vNormal),V=normalize(uEye-vPosition),R=reflect(-V,N);
      float metal=clamp(vMaterial.x,0.0,1.0),rough=clamp(vMaterial.y,.16,.94);
      float skin=1.0-step(.4,abs(vMaterial.z+1.0)),silk=1.0-step(.4,abs(vMaterial.z+2.0)),lacquer=1.0-step(.4,abs(vMaterial.z+3.0)),ground=1.0-step(.4,abs(vMaterial.z+4.0));
      float warm=1.0-step(.4,abs(uLighting-1.0)),moon=1.0-step(.4,abs(uLighting-2.0));
      vec3 key=normalize(vec3(-3.2,4.5,4.2)),fill=normalize(vec3(3.5,2.0,2.2)),rim=normalize(vec3(1.2,2.7,-3.0));
      vec3 keyColor=mix(mix(vec3(3.25,2.95,2.65),vec3(3.85,2.70,1.75),warm),vec3(2.16,2.80,3.80),moon);
      vec3 fillColor=mix(mix(vec3(.55,.70,.90),vec3(.56,.61,.76),warm),vec3(.43,.59,.86),moon);
      vec3 rimColor=mix(mix(vec3(.75,.88,1.0),vec3(1.12,.78,.42),warm),vec3(.64,.95,1.38),moon);
      vec3 sky=mix(mix(vec3(.23,.27,.33),vec3(.25,.23,.19),warm),vec3(.17,.23,.34),moon);
      vec3 base=pow(max(vColor,vec3(0.0)),vec3(2.2));
      // Natural colour variation belongs to the face, not to screen pixels.
      float cheeks=spot(vLocalPosition.xy,vec2(.073,2.69),vec2(.038,.042))+spot(vLocalPosition.xy,vec2(-.073,2.69),vec2(.038,.042));
      float faceFront=smoothstep(.065,.11,vLocalPosition.z);
      base*=1.0+skin*faceFront*cheeks*vec3(.065,-.035,-.055);
      float closeDetail=1.0-smoothstep(1.4,4.8,length(uEye-vPosition));
      float grain=sin(vLocalPosition.x*177.0+sin(vLocalPosition.z*113.0))*sin(vLocalPosition.y*213.0+vLocalPosition.z*39.0);
      float fibre=sin(vLocalPosition.y*235.0)*sin(vLocalPosition.x*192.0+vLocalPosition.z*41.0);
      base*=1.0+skin*grain*.016*closeDetail+silk*fibre*.020*closeDetail;
      // A low-contrast woven diamond and flower repeat reads as jacquard at
      // full size; fine fibres fade with distance to avoid moire on phones.
      vec2 weave=fract(vec2((vLocalPosition.x+vLocalPosition.z*.35)*10.0,vLocalPosition.y*7.0))-.5;
      float brocade=(1.0-smoothstep(.018,.052,abs(abs(weave.x)+abs(weave.y)-.37)))*silk;
      float petals=pow(abs(sin(weave.x*6.283)*sin(weave.y*6.283)),5.0)*silk;
      base*=1.0+brocade*.11+petals*.04;
      vec3 hemi=mix(vec3(.065,.060,.055),sky,N.y*.5+.5);
      vec3 lit=base*hemi*(1.0-metal*.65);
      lit+=studioLight(N,V,key,keyColor*(1.0-skin*.12),base,metal,rough);
      lit+=studioLight(N,V,fill,fillColor,base,metal,rough);
      lit+=studioLight(N,V,rim,rimColor,base,metal,rough);
      // A restrained bounce preserves cheek, eye-socket and jaw modelling.
      lit+=skin*studioLight(N,V,normalize(vec3(0.0,-1.7,3.5)),vec3(.85,.73,.63),base,0.0,.85);
      float NoV=max(dot(N,V),0.0),facing=pow(1.0-NoV,4.0),wrap=pow(clamp((dot(N,key)+.4)/1.4,0.0,1.0),1.8);
      lit+=skin*base*vec3(.12,.050,.024)*wrap;
      // Analytic broad studio panels supply moving environment reflections.
      // No environment image, shadow-map pass or extra draw call is required.
      float panel=pow(max(dot(R,normalize(vec3(-.6,.8,1.0))),0.0),mix(90.0,5.0,rough));
      float strip=pow(max(dot(R,normalize(vec3(1.0,.25,.8))),0.0),mix(120.0,8.0,rough));
      vec3 environment=mix(vec3(.025,.030,.04),sky*.55,R.y*.5+.5)+keyColor*(panel*.28)+fillColor*(strip*.45);
      vec3 F0=mix(vec3(.035),base,metal),F=F0+(1.0-F0)*facing;
      lit+=environment*F*(metal*.86+lacquer*.52+silk*.12);
      lit+=lacquer*(panel*.065+strip*.028)*mix(vec3(1.0),keyColor*.32,.55);
      lit+=silk*base*facing*.24+brocade*vec3(.14,.092,.032)*(max(dot(N,key),0.0)*.3+facing*.4);
      lit+=base*max(vMaterial.z,0.0)*1.10;
      // Soft foot and robe contact on the actual display plinth, tied to
      // character coordinates so it cannot slide while the model rotates.
      float feet=spot(vLocalPosition.xz,vec2(-.205,.075),vec2(.145,.21))+spot(vLocalPosition.xz,vec2(.205,.075),vec2(.145,.21));
      float body=spot(vLocalPosition.xz,vec2(0.0,0.0),vec2(.43,.26));
      lit*=1.0-ground*clamp(feet*.47+body*.20,0.0,.73)*smoothstep(.25,.85,N.y);
      lit*=mix(.77,1.0,smoothstep(-.05,.42,vPosition.y));
      lit*=mix(1.0,.94,moon);
      lit=max(vec3(0.0),(lit*(2.51*lit+.03))/(lit*(2.43*lit+.59)+.14));
      gl_FragColor=vec4(pow(clamp(lit,0.0,1.0),vec3(.4545)),1.0);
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
    // Reuse the current adult-proportion field illustration when the game's
    // already-loaded map module is available; standalone embeds keep a local
    // fallback and never need a dependency or a network request to recover.
    const shared=root.SengokuHeroMap?.silhouette?.({role:m.role,palette:m.palette,face:m.face,equipment:Object.fromEntries(Object.entries(m.equipment).map(([slot,item])=>[slot,item.id||'']))});
    if(typeof shared==='string'&&shared.startsWith('<svg'))return `<div class="hero-renderer-fallback" role="img" aria-label="${name}・${role}の軽量イラスト">${shared}<p class="hero-renderer-fallback-note">軽量イラスト表示</p></div>`;
    return `<div class="hero-renderer-fallback" role="img" aria-label="${name}・${role}の軽量イラスト"><svg viewBox="0 0 320 400" width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="hero-fallback-robe" x2="1" y2="1"><stop stop-color="${p.light}"/><stop offset=".4" stop-color="${p.lacquer}"/><stop offset="1" stop-color="#111c29"/></linearGradient><linearGradient id="hero-fallback-gold"><stop stop-color="#80602c"/><stop offset=".4" stop-color="#f3d184"/><stop offset="1" stop-color="#aa7d34"/></linearGradient></defs><ellipse cx="157" cy="370" rx="91" ry="16" fill="#07131b"/><ellipse cx="157" cy="367" rx="91" ry="16" fill="none" stroke="${p.light}" stroke-opacity=".5"/><path d="M124 283L121 357H148L156 296 167 357H196L189 283Z" fill="#1b2430"/><path d="M114 151Q94 159 85 210L72 275 102 286 124 212 121 286Q159 312 196 286L192 212 213 284 240 273 224 205Q215 158 195 151Z" fill="url(#hero-fallback-robe)" stroke="#cea95a" stroke-width="2"/>${noble?'<path d="M124 200L101 347Q155 372 210 347L190 202" fill="url(#hero-fallback-robe)" stroke="#bc9a57" stroke-width="2"/><path d="M137 151L160 204 182 151M114 256H199M106 331Q159 350 206 331" fill="none" stroke="#e6d5b0" stroke-width="5"/>':'<path d="M124 170Q158 156 193 170L193 234 123 234Z" fill="url(#hero-fallback-robe)" stroke="#cfa75e" stroke-width="3"/><path d="M125 191H192M125 207H192M125 222H192M119 247H197M118 263H200M117 278H201" stroke="#cda05a" stroke-width="2"/><path d="M94 167L122 155 128 193 91 201ZM192 155L218 168 222 202 188 193Z" fill="url(#hero-fallback-robe)" stroke="#d7b36c" stroke-width="3"/>'}<path d="M136 109Q132 146 145 156L160 162 175 154Q188 138 182 108Z" fill="#cfaa8d"/><path d="M139 128L151 126M168 126L179 128M153 146Q160 149 168 145" stroke="#372b2e" stroke-width="2" fill="none"/><path d="M160 127L156 139 162 140" stroke="#a67960" stroke-width="2" fill="none"/>${m.role==='hoo'?'<path d="M130 130L132 96Q157 69 184 96L188 134 178 116Q157 100 139 116Z" fill="#eee5cc" stroke="#be9d64" stroke-width="2"/>':noble?'<path d="M133 114L136 85 144 39 174 34 184 112Z" fill="#19212b" stroke="#c8a268" stroke-width="2"/>':'<path d="M121 123L128 93Q157 68 187 94L198 124 181 116 137 116Z" fill="url(#hero-fallback-robe)" stroke="#c6a35e" stroke-width="3"/><path d="M151 97Q127 78 124 52Q144 78 157 85 180 76 195 49Q193 80 165 98" fill="url(#hero-fallback-gold)"/>'}<circle cx="160" cy="188" r="13" fill="url(#hero-fallback-gold)"/><circle cx="160" cy="188" r="7" fill="${p.lacquer}"/><path d="M232 279V98L238 81 244 98V279Z" fill="${m.role==='joko'?'#dff9d3':'#c3d6df'}" stroke="#bc964b" stroke-width="2"/><path d="M221 266H255M237 267V310" stroke="url(#hero-fallback-gold)" stroke-width="7"/></svg><p class="hero-renderer-fallback-note">軽量イラスト表示</p></div>`.replaceAll('hero-fallback-robe',`hero-fallback-robe-${++illustrationId}`).replaceAll('hero-fallback-gold',`hero-fallback-gold-${illustrationId}`);
  }
  function illustration(options={}){const html=fallbackMarkup(options);return html.slice(html.indexOf('<svg'),html.lastIndexOf('</svg>')+6);}
  function mount(container,initial={}){
    if(!container||!root.document)return {update(){},setQuality(){},setLighting(){return false;},setView(){return false;},resetView(){},dispose(){},stats:()=>({mode:'unavailable',view:'full',lighting:'studio',triangles:0})};
    const document=root.document;let sourceOptions={...initial},model=normalizeModel(sourceOptions),quality=resolveQuality(initial.quality),lighting=LIGHTINGS.includes(initial.lighting)?initial.lighting:'studio',disposed=false,visible=true,contextLost=false,fallbackReason='',fallbackDetail='',view='full',yaw=-.12,elevation=VIEW_PRESETS.full.elevation,distance=VIEW_PRESETS.full.distance,frame=0,geometry=null,buffers=[],gl=null,p=null,loc=null,drag=null,pinch=null,lastFrame=0,sizeDirty=true,stageWidth=320,stageHeight=460;
    let meshWorker=null,workerDisabled=false;
    const canvas=document.createElement('canvas');canvas.className='hero-renderer-canvas';canvas.setAttribute('aria-label','3Dキャラクター。左右キーまたはドラッグで回転、上下キーで拡大縮小。Homeキーで全身・正面に戻ります。');canvas.setAttribute('role','img');canvas.tabIndex=0;canvas.style.cssText='display:block;width:100%;height:100%;min-height:inherit;touch-action:pan-y;outline-offset:-5px;';
    const previous=container.querySelector?.('.hero-renderer-canvas,.hero-renderer-fallback');previous?.remove();container.appendChild(canvas);
    const media=root.matchMedia?.('(prefers-reduced-motion: reduce)'),listeners=[];
    const listen=(node,event,fn,options)=>{node?.addEventListener?.(event,fn,options);listeners.push(()=>node?.removeEventListener?.(event,fn,options));};
    const active=()=>!disposed&&!contextLost&&visible&&!document.hidden;
    const notify=()=>{const info=stats();if(typeof model.onStats==='function')model.onStats(info);container.dispatchEvent?.(new root.CustomEvent('sengoku:hero-renderer-ready',{detail:info}));};
    function stats(){return {mode:gl&&!contextLost?'webgl':'illustration',preparing:!!meshWorker,quality,lighting,view:contextLost?'full':view,triangles:geometry?.triangles||0,vertices:geometry?.vertices||0,geometryBytes:geometry?.bytes||0,drawCalls:buffers.length,animated:!!(model.motion&&!media?.matches&&active()),visible:active(),error:fallbackReason||null,errorDetail:fallbackDetail||null};}
    function selectView(value){if(disposed||!Object.hasOwn(VIEW_PRESETS,value))return false;view=value;const preset=VIEW_PRESETS[view];yaw=-.12;elevation=preset.elevation;distance=preset.distance;notify();schedule();return true;}
    function selectLighting(value){if(disposed||!LIGHTINGS.includes(value))return false;if(value===lighting)return true;lighting=value;sourceOptions.lighting=value;model.lighting=value;notify();schedule();return true;}
    function zoomTo(value){const preset=VIEW_PRESETS[view];distance=clamp(value,preset.min,preset.max);schedule();}
    function clearBuffers(){if(gl)for(const buf of buffers){gl.deleteBuffer(buf.vertices);gl.deleteBuffer(buf.indices);}buffers=[];}
    function fallback(reason=fallbackReason||'webgl-unavailable',detail=fallbackDetail){contextLost=true;fallbackReason=reason;fallbackDetail=String(detail||'').slice(0,1000);container.setAttribute('data-hero-renderer-fallback',reason);if(frame){root.cancelAnimationFrame(frame);frame=0;}canvas.hidden=true;canvas.style.display='none';let node=container.querySelector('.hero-renderer-fallback');if(node)node.remove();const temp=document.createElement('div');temp.innerHTML=fallbackMarkup(model);node=temp.firstElementChild;if(node){node.style.cssText='height:100%;min-height:inherit;position:relative;';node.querySelector('svg').style.cssText='display:block;width:100%;height:100%;min-height:inherit;';const label=node.querySelector('p');label.style.cssText='position:absolute;bottom:.4rem;left:0;right:0;text-align:center;font-size:12px;opacity:.7;margin:0;';container.appendChild(node);}notify();}
    function stopMeshWorker(){
      if(meshWorker){meshWorker.terminate();meshWorker=null;}
    }
    function installGeometry(next){
      clearBuffers();
      for(const chunk of next.chunks){const vertices=gl.createBuffer(),indices=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vertices);gl.bufferData(gl.ARRAY_BUFFER,chunk.vertices,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,chunk.indices,gl.STATIC_DRAW);buffers.push({vertices,indices,count:chunk.indices.length});}
      // Keep only metadata; GPU buffers own the mesh until the next appearance change.
      geometry={triangles:next.triangles,vertices:next.vertices,bytes:next.bytes};notify();schedule();
    }
    function upload(){
      if(!gl||contextLost||disposed)return;
      stopMeshWorker();
      if(rendererURL&&root.Worker&&!workerDisabled){
        try{
          // Use the exact content-addressed URL loaded by hero-loader. A
          // dedicated worker owns tessellation and transfers its GPU arrays.
          const worker=new root.Worker(rendererURL);meshWorker=worker;
          worker.onmessage=({data})=>{
            if(meshWorker!==worker||disposed||contextLost)return;
            stopMeshWorker();
            try{installGeometry(data);}
            catch(error){fallback('webgl-geometry-upload',error.message);}
          };
          worker.onerror=event=>{
            if(meshWorker!==worker)return;
            event.preventDefault?.();workerDisabled=true;stopMeshWorker();upload();
          };
          const equipment=Object.fromEntries(Object.entries(model.equipment).map(([slot,item])=>[slot,{item,upgrade:item.upgrade}]));
          worker.postMessage({role:model.role,palette:model.palette,hero:{face:model.face},equipment,quality});
          notify();return;
        }catch(_){workerDisabled=true;stopMeshWorker();}
      }
      // Local files and browsers without worker permission keep the 3D path.
      try{installGeometry(buildGeometry(model,quality));}
      catch(error){fallback('webgl-geometry-build',error.message);}
    }
    function initialize(){
      try{
        gl=canvas.getContext('webgl',{alpha:true,antialias:quality!=='low',depth:true,stencil:false,preserveDrawingBuffer:false,powerPreference:'low-power'})||canvas.getContext('experimental-webgl');
        if(!gl){fallback('webgl-unavailable');return;}
        contextLost=false;p=program(gl);loc={};for(const key of ['aPosition','aNormal','aColor','aMaterial'])loc[key]=gl.getAttribLocation(p,key);for(const key of ['uProjection','uView','uModel','uEye','uLighting'])loc[key]=gl.getUniformLocation(p,key);
        gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.clearColor(0,0,0,0);canvas.hidden=false;canvas.style.display='block';fallbackReason='';fallbackDetail='';container.removeAttribute('data-hero-renderer-fallback');container.querySelector('.hero-renderer-fallback')?.remove();upload();
      }catch(error){clearBuffers();if(gl&&p)gl.deleteProgram(p);p=null;gl=null;fallback(error?.code||'webgl-initialization',error?.message);}
    }
    function draw(timestamp=0,cameraOverride=null){
      frame=0;if(!active()||!gl||!p)return;
      // Rotation does not change the stage's box. Observe size changes rather
      // than asking the layout engine for the same geometry on every frame.
      if(sizeDirty||!resize){const rect=container.getBoundingClientRect();stageWidth=Math.max(1,rect.width||320);stageHeight=Math.max(1,rect.height||460);sizeDirty=false;}
      const width=stageWidth,height=stageHeight,dpr=Math.min(QUALITY[quality].dpr,root.devicePixelRatio||1),w=Math.round(width*dpr),h=Math.round(height*dpr);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(p);
      if(!cameraOverride&&model.motion&&!media?.matches&&!drag&&lastFrame)yaw+=Math.min(80,timestamp-lastFrame)*.000055;lastFrame=timestamp;
      const camera=cameraOverride?VIEW_PRESETS[cameraOverride]:{target:VIEW_PRESETS[view].target,distance,elevation},aspect=Math.max(.2,width/height),zoom=Math.max(1,(cameraOverride==='full'||view==='full'?.63:.52)/aspect);
      const eye=[0,camera.target+camera.elevation*camera.distance*zoom,camera.distance*zoom];
      gl.uniformMatrix4fv(loc.uProjection,false,perspective(.56,aspect,.08,30));gl.uniformMatrix4fv(loc.uView,false,viewMatrix(eye,[0,camera.target,0]));gl.uniformMatrix4fv(loc.uModel,false,rotationMatrix(cameraOverride?-.12:yaw));gl.uniform3f(loc.uEye,eye[0],eye[1],eye[2]);
      // Field miniatures use neutral studio lighting regardless of inspection.
      gl.uniform1f(loc.uLighting,cameraOverride?0:LIGHTINGS.indexOf(lighting));
      for(const buffer of buffers){gl.bindBuffer(gl.ARRAY_BUFFER,buffer.vertices);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer.indices);for(const [i,key]of ['aPosition','aNormal','aColor','aMaterial'].entries()){gl.enableVertexAttribArray(loc[key]);gl.vertexAttribPointer(loc[key],3,gl.FLOAT,false,48,i*12);}gl.drawElements(gl.TRIANGLES,buffer.count,gl.UNSIGNED_SHORT,0);}
      if(!cameraOverride&&model.motion&&!media?.matches)schedule();
    }
    function schedule(){if(active()&&gl&&!frame)frame=root.requestAnimationFrame(draw);}
    function stop(){if(frame){root.cancelAnimationFrame(frame);frame=0;}lastFrame=0;}
    function release(){drag=null;pinch=null;canvas.style.cursor='grab';}
    listen(canvas,'pointerdown',event=>{if(event.button>0)return;drag={id:event.pointerId,x:event.clientX,y:event.clientY,kind:event.pointerType};canvas.setPointerCapture?.(event.pointerId);canvas.style.cursor='grabbing';});
    listen(canvas,'pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;yaw+=dx*.011;if(drag.kind!=='touch')elevation=clamp(elevation+dy*.002,-.04,.40);drag.x=event.clientX;drag.y=event.clientY;schedule();});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,event,release);
    listen(canvas,'wheel',event=>{if(!event.ctrlKey&&!event.metaKey&&document.activeElement!==canvas)return;event.preventDefault();zoomTo(distance+event.deltaY*.001*distance);},{passive:false});
    listen(canvas,'keydown',event=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)){event.preventDefault();if(event.key==='Home'){selectView('full');}else if(event.key==='ArrowLeft')yaw-=.15;else if(event.key==='ArrowRight')yaw+=.15;else zoomTo(distance*(event.key==='ArrowUp'?.94:1.06));schedule();}});
    listen(canvas,'touchstart',event=>{if(event.touches.length===2){pinch=Math.hypot(event.touches[1].clientX-event.touches[0].clientX,event.touches[1].clientY-event.touches[0].clientY);drag=null;}},{passive:true});
    listen(canvas,'touchmove',event=>{if(event.touches.length!==2||!pinch)return;const d=Math.hypot(event.touches[1].clientX-event.touches[0].clientX,event.touches[1].clientY-event.touches[0].clientY);event.preventDefault();zoomTo(distance*pinch/Math.max(1,d));pinch=d;},{passive:false});
    listen(canvas,'webglcontextlost',event=>{event.preventDefault();contextLost=true;stopMeshWorker();stop();buffers=[];geometry=null;fallback('webgl-context-lost');});
    listen(canvas,'webglcontextrestored',()=>{if(!disposed)initialize();});
    const resizeStage=()=>{sizeDirty=true;schedule();};
    listen(document,'visibilitychange',()=>{if(document.hidden)stop();else resizeStage();});
    listen(media,'change',()=>{stop();schedule();});
    const resize=root.ResizeObserver?new root.ResizeObserver(resizeStage):null;resize?.observe(container);listen(root,'resize',resizeStage);
    const intersection=root.IntersectionObserver?new root.IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);if(visible)resizeStage();else stop();},{threshold:.01}):null;intersection?.observe(container);
    canvas.style.cursor='grab';initialize();
    return {
      update(options={}){if(disposed)return;const before=JSON.stringify({role:model.role,palette:model.palette,face:model.face,equipment:model.equipment});sourceOptions={...sourceOptions,...options};model=normalizeModel(sourceOptions);if(Object.hasOwn(options,'lighting'))selectLighting(options.lighting);const after=JSON.stringify({role:model.role,palette:model.palette,face:model.face,equipment:model.equipment});if(contextLost){fallback();return;}if(before!==after)upload();else schedule();},
      setQuality(value){if(disposed)return;const next=resolveQuality(value);if(next===quality)return;quality=next;if(contextLost)fallback();else upload();},
      setLighting:selectLighting,
      setView:selectView,
      resetView(){selectView('full');},
      thumbnail(size=160){if(disposed||contextLost||meshWorker||!geometry||!gl||!active())return null;const timestamp=root.performance?.now?.()||0;try{stop();draw(timestamp,'full');const target=document.createElement('canvas'),limit=clamp(Number(size)||160,64,256);target.width=Math.round(limit*canvas.width/canvas.height);target.height=limit;const context=target.getContext('2d');if(!context)return null;context.drawImage(canvas,0,0,target.width,target.height);return target.toDataURL('image/webp',.78);}catch(_){return null;}finally{draw(timestamp);}},
      dispose(){if(disposed)return;disposed=true;stopMeshWorker();stop();resize?.disconnect();intersection?.disconnect();for(const off of listeners)off();clearBuffers();if(gl&&p)gl.deleteProgram(p);gl?.getExtension?.('WEBGL_lose_context')?.loseContext();gl=null;p=null;canvas.remove();container.querySelector('.hero-renderer-fallback')?.remove();geometry=null;},
      stats
    };
  }
  if(typeof DedicatedWorkerGlobalScope!=='undefined'&&root instanceof DedicatedWorkerGlobalScope){
    root.onmessage=({data})=>{
      const mesh=buildGeometry(data,data.quality);
      const buffers=mesh.chunks.flatMap(chunk=>[chunk.vertices.buffer,chunk.indices.buffer]);
      root.postMessage(mesh,buffers);
    };
    return;
  }
  const api={mount,buildGeometry,resolveQuality,fallbackMarkup,illustration,qualities:Object.keys(QUALITY),lightings:LIGHTINGS,views:VIEW_PRESETS,shaders:{vertex:VERTEX,fragment:FRAGMENT}};
  root.SengokuHeroRenderer=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
