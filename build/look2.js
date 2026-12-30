/* ================= LOOK v2: cinematic street pass =================
   1 procedural modeling  - rooftop clutter (water tanks / AC units / antennas) generated from footprints
   2 procedural textures  - runtime-generated detail + puddle maps, film grain
   3 immersive materials  - specular glint + fresnel sky sheen injected into the lambert materials
   4 baked lighting       - baked sun shadow/AO map for ground+roads, vertical AO baked into city vertex colours
   5 exponential fog      - FogExp2 replaces the linear fog
   6 planar reflection    - wet asphalt mirrors the frame (screen-space planar reflection, no second scene pass)
   7 GPU instancing       - every new prop is an InstancedMesh
   8 bloom                - bright pass + separable blur at quarter res
   9 motion blur          - camera-velocity smear in the composite
   10 colour grade        - contrast / saturation / split-tone / vignette / grain
   Escape hatches: ?look=off, ?look=basic (no bloom, no motion blur), ?look=potato
*/
;(function(){
 const LK=Q.get('look');
 if(LK==='off')return;
 const HI=!LOW;
 const V3=THREE.Vector3,V2=THREE.Vector2,V4=THREE.Vector4;
 const dbs=new V2();r.getDrawingBufferSize(dbs);
 // ---------------- render targets (ping-pong so the wet reflection can read the previous frame)
 const mkRT=(w,h,depth)=>{
  const t=new THREE.WebGLRenderTarget(Math.max(4,w|0),Math.max(4,h|0),{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,type:THREE.UnsignedByteType,depthBuffer:!!depth,stencilBuffer:false,generateMipmaps:false});
  t.texture.colorSpace=THREE.NoColorSpace;return t;
 };
 let rtA=mkRT(dbs.x,dbs.y,true), rtB=mkRT(dbs.x,dbs.y,true);
 let bw=Math.max(4,dbs.x>>2), bh=Math.max(4,dbs.y>>2);
 const rtP=mkRT(bw,bh,false), rtQ=mkRT(bw,bh,false);
 // ---------------- full screen pass plumbing
 const quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 const quadScene=new THREE.Scene();
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({depthTest:false,depthWrite:false}));
 quad.frustumCulled=false;quadScene.add(quad);
 const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
 const LIN='vec3 s2l(vec3 c){return mix(c/12.92,pow((c+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),c));}';
 const LOUT='vec3 l2s(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));}';
 const pass=(frag,uni)=>new THREE.ShaderMaterial({uniforms:uni,vertexShader:VERT,fragmentShader:frag,depthTest:false,depthWrite:false,toneMapped:false});
 const bloomPre=pass(`uniform sampler2D tS;uniform vec2 uTex;uniform float uThr;varying vec2 vUv;
  void main(){vec3 c=vec3(0.);c+=texture2D(tS,vUv+uTex*vec2(-1.,-1.)).rgb;c+=texture2D(tS,vUv+uTex*vec2(1.,-1.)).rgb;
   c+=texture2D(tS,vUv+uTex*vec2(-1.,1.)).rgb;c+=texture2D(tS,vUv+uTex*vec2(1.,1.)).rgb;c*=.25;
   float br=max(max(c.r,c.g),c.b);float k=max(br-uThr,0.0)/max(br,1e-4);
   gl_FragColor=vec4(min(c*k,vec3(3.0)),1.);}`,
  {tS:{value:null},uTex:{value:new V2()},uThr:{value:HI?0.50:0.56}});
 const blurM=pass(`uniform sampler2D tS;uniform vec2 uDir;varying vec2 vUv;
  void main(){vec3 c=texture2D(tS,vUv).rgb*0.2274;
   c+=texture2D(tS,vUv+uDir*1.3846).rgb*0.3162;c+=texture2D(tS,vUv-uDir*1.3846).rgb*0.3162;
   c+=texture2D(tS,vUv+uDir*3.2308).rgb*0.0702;c+=texture2D(tS,vUv-uDir*3.2308).rgb*0.0702;
   gl_FragColor=vec4(c,1.);}`,{tS:{value:null},uDir:{value:new V2()}});
 const comp=pass(LOUT+`uniform sampler2D tS,tB;uniform vec2 uRes,uMB;uniform float uBloom,uVig,uGrain,uSat,uCon,uExp,uMBs,uTime;
  varying vec2 vUv;
  void main(){
   vec3 c=texture2D(tS,vUv).rgb;
   if(uMBs>0.002){
    vec3 a=texture2D(tS,vUv+uMB*uMBs).rgb,b=texture2D(tS,vUv-uMB*uMBs).rgb;
    vec3 d=texture2D(tS,vUv+uMB*uMBs*2.0).rgb;
    c=c*0.52+a*0.24+b*0.17+d*0.07;
   }
   if(uBloom>0.0)c+=texture2D(tB,vUv).rgb*uBloom;
   c*=uExp;
   c=(c-0.18)*uCon+0.18;
   float lum=dot(c,vec3(0.2126,0.7152,0.0722));
   c=mix(vec3(lum),c,uSat);
   float sh=smoothstep(0.30,0.03,lum)*smoothstep(0.0,0.10,lum), hi=smoothstep(0.40,0.98,lum);
   c+=vec3(-0.010,0.002,0.020)*sh+vec3(0.030,0.012,-0.016)*hi;
   float d=distance(vUv,vec2(0.5));c*=mix(1.0-uVig,1.0,smoothstep(0.92,0.34,d));
   float g=fract(sin(dot(vUv*uRes+uTime,vec2(12.9898,78.233)))*43758.5453);
   c+=(g-0.5)*uGrain;
   if(uGrain<0.0)c=c;
   gl_FragColor=vec4(l2s(max(c,vec3(0.0))),1.);
  }`,{tS:{value:null},tB:{value:null},uRes:{value:new V2(dbs.x,dbs.y)},uMB:{value:new V2()},uBloom:{value:HI?1.05:0.85},
   uVig:{value:(Q.get('lkg')==='0'?0:0.26)},uGrain:{value:(Q.get('lkg')==='0'?0:(HI?0.014:0.009))},uSat:{value:(Q.get('lkg')==='0'?1:1.14)},uCon:{value:(Q.get('lkg')==='0'?1:1.06)},uExp:{value:1.12},uMBs:{value:0},uTime:{value:0}});
 const run=(m,tgt)=>{quad.material=m;r.setRenderTarget(tgt||null);r.render(quadScene,quadCam)};
 // ---------------- 5. exponential fog
 const fogHex=scene.fog?scene.fog.color.getHex():0xd6e8f2;
 const fogDen=+Q.get('fogd')||(HI?0.0021:0.0027);
 scene.fog=new THREE.FogExp2(fogHex,fogDen);
 // ---------------- 4b. real-time shadows: the shadow camera projection was never updated in the old build,
 // so the shadow map only covered a 10x10 m box and nothing ever cast a visible shadow. Fix it here.
 let shadowOn=false;
 function setShadow(on,hiq){
  try{
   if(on){
    const SH2=hiq?85:52;
    const sc=sun.shadow.camera;
    sc.left=-SH2;sc.right=SH2;sc.top=SH2;sc.bottom=-SH2;sc.near=1;sc.far=430;sc.updateProjectionMatrix();
    const ms=hiq?2048:1024;
    if(sun.shadow.mapSize.x!==ms){sun.shadow.mapSize.set(ms,ms);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}}
    sun.shadow.bias=-0.0006;sun.shadow.normalBias=0.10;
    sun.castShadow=true;
    if(!r.shadowMap.enabled){r.shadowMap.enabled=true;r.shadowMap.type=hiq?THREE.PCFSoftShadowMap:THREE.PCFShadowMap;}
   } else { r.shadowMap.enabled=false; }
   shadowOn=on;
   scene.traverse(o=>{if(o.isMesh){o.receiveShadow=true}});
  }catch(e){console.log('lk2 shadow',e&&e.message)}
 }
 setShadow(true,HI);
 // ---------------- 2. procedural maps, generated at runtime (zero downloads)
 function noiseCanvas(w,h,seed){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#808080';x.fillRect(0,0,w,h);
  let s=seed;const rr=()=>((s=(s*1664525+1013904223)>>>0)/4294967296);
  for(let i=0;i<w*h*0.05;i++){const px=rr()*w,py=rr()*h,r0=1+rr()*5,v=rr()<.5?0:255;x.fillStyle='rgba('+v+','+v+','+v+','+(0.05+rr()*0.14)+')';x.beginPath();x.arc(px,py,r0,0,7);x.fill()}
  return c}
 function wetCanvas(w,seed){const c=document.createElement('canvas');c.width=c.height=w;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,w,w);
  let s=seed;const rr=()=>((s=(s*1664525+1013904223)>>>0)/4294967296);
  for(let i=0;i<30;i++){const px=rr()*w,py=rr()*w,rad=w*(0.016+rr()*0.045);const g=x.createRadialGradient(px,py,0,px,py,rad);
   g.addColorStop(0,'rgba(255,255,255,'+(0.45+rr()*0.5).toFixed(2)+')');g.addColorStop(.55,'rgba(255,255,255,'+(0.08+rr()*0.14).toFixed(2)+')');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;
   x.save();x.translate(px,py);x.scale(1,0.55+rr()*0.5);x.beginPath();x.arc(0,0,rad,0,7);x.fill();x.restore()}
  return c}

 function normalCanvas(w,seed,str){const c=document.createElement('canvas');c.width=c.height=w;const x=c.getContext('2d');
  let s=seed;const rr=()=>((s=(s*1664525+1013904223)>>>0)/4294967296);
  const h=new Float32Array(w*w);
  for(let i=0;i<w*w;i++)h[i]=0.5;
  for(let i=0;i<w*w*0.03;i++){const px=(rr()*w)|0,py=(rr()*w)|0,r0=1+rr()*4,v=(rr()-0.5);for(let dy=-r0;dy<=r0;dy++)for(let dx=-r0;dx<=r0;dx++){const X=((px+dx)%w+w)%w,Y=((py+dy)%w+w)%w;const d=Math.hypot(dx,dy);if(d>r0)continue;h[Y*w+X]+=v*(1-d/r0)}}
  const img=x.createImageData(w,w);
  for(let y=0;y<w;y++)for(let X=0;X<w;X++){
   const l=h[y*w+((X-1+w)%w)],r2=h[y*w+((X+1)%w)],u=h[((y-1+w)%w)*w+X],d2=h[((y+1)%w)*w+X];
   let nx=(l-r2)*str,ny=(u-d2)*str,nz=1.0;const ln=Math.hypot(nx,ny,nz);nx/=ln;ny/=ln;nz/=ln;
   const i=(y*w+X)*4;img.data[i]=(nx*.5+.5)*255;img.data[i+1]=(ny*.5+.5)*255;img.data[i+2]=(nz*.5+.5)*255;img.data[i+3]=255;
  }
  x.putImageData(img,0,0);return c}
 const nrmTex=new THREE.CanvasTexture(normalCanvas(256,31,1.6));nrmTex.wrapS=nrmTex.wrapT=THREE.RepeatWrapping;nrmTex.colorSpace=THREE.NoColorSpace;
 const nrmTex2=new THREE.CanvasTexture(normalCanvas(256,73,1.1));nrmTex2.wrapS=nrmTex2.wrapT=THREE.RepeatWrapping;nrmTex2.colorSpace=THREE.NoColorSpace;
 const roughTex=new THREE.CanvasTexture(noiseCanvas(256,256,41));roughTex.wrapS=roughTex.wrapT=THREE.RepeatWrapping;roughTex.colorSpace=THREE.NoColorSpace;
 const detailTex=new THREE.CanvasTexture(noiseCanvas(256,256,7));detailTex.wrapS=detailTex.wrapT=THREE.RepeatWrapping;detailTex.colorSpace=THREE.NoColorSpace;
 const wetTex=new THREE.CanvasTexture(wetCanvas(512,19));wetTex.wrapS=wetTex.wrapT=THREE.RepeatWrapping;wetTex.colorSpace=THREE.NoColorSpace;
 // ---------------- 4. baked sun shadow / AO map for ground + roads (local, rebaked as he moves)
 const SHSZ=HI?1024:512, SHSPAN=HI?760:560;
 const shCan=document.createElement('canvas');shCan.width=shCan.height=SHSZ;
 const shCtx=shCan.getContext('2d');
 const shTex=new THREE.CanvasTexture(shCan);shTex.colorSpace=THREE.NoColorSpace;shTex.minFilter=THREE.LinearFilter;shTex.magFilter=THREE.LinearFilter;shTex.generateMipmaps=false;
 const shRect=new V4(0,0,1,1);
 let shCX=1e9,shCZ=1e9,shNext=0;
 const sunV=new V3(LOOK&&LOOK.sunDir?LOOK.sunDir.x:0,LOOK&&LOOK.sunDir?LOOK.sunDir.y:1,LOOK&&LOOK.sunDir?LOOK.sunDir.z:0).normalize();
 const sunShadowXZ=(h)=>{const k=h/Math.max(sunV.y,0.25);return [-sunV.x*k,-sunV.z*k]};
 function bakeShadows(cx,cz){
  shCtx.setTransform(1,0,0,1,0,0);shCtx.clearRect(0,0,SHSZ,SHSZ);
  const sc=SHSZ/SHSPAN, ox=cx-SHSPAN/2, oz=cz-SHSPAN/2;
  shCtx.setTransform(sc,0,0,sc,-ox*sc,-oz*sc);
  shCtx.fillStyle='#000';
  const passes=[[3.0,0.30],[8.0,0.24],[15.0,0.20],[24.0,0.16]];
  for(let pi=0;pi<passes.length;pi++){
   const h=passes[pi][0],a=passes[pi][1];
   const dx=sunShadowXZ(h)[0],dz=sunShadowXZ(h)[1];
   shCtx.globalAlpha=a;
   cellsLoaded.forEach((g,key)=>{
    const fps=cellFP.get(key);if(!fps)return;
    for(let fi=0;fi<fps.length;fi++){
     const f=fps[fi];const w=f.x2-f.x1,d=f.z2-f.z1;
     if(w<2.5||d<2.5)continue;
     shCtx.fillRect(f.x1+dx,f.z1+dz,w,d);
    }
   });
  }
  shCtx.globalAlpha=1;shCtx.setTransform(1,0,0,1,0,0);
  shTex.needsUpdate=true;
  shRect.set(ox,oz,1/SHSPAN,1/SHSPAN);
  shCX=cx;shCZ=cz;
 }
 // ---------------- shared uniforms for the patched world materials
 const U={
  tPrev:{value:null},tShadow:{value:shTex},tWet:{value:wetTex},tDetail:{value:detailTex},
  tNrm:{value:nrmTex},tNrm2:{value:nrmTex2},tRough:{value:roughTex},
  uRes2:{value:new V2(dbs.x,dbs.y)},uHorizon:{value:0.5},uSunDir:{value:sunV.clone()},
  uSunC:{value:new V3(1.0,0.94,0.84)},uShRect:{value:shRect},uTime2:{value:0},uFogC:{value:new THREE.Color(fogHex)}
 };
 const GLOB='varying vec3 vW2;varying vec3 vN2;uniform sampler2D tPrev;uniform sampler2D tShadow;uniform sampler2D tWet;uniform sampler2D tDetail;'+
  'uniform vec2 uRes2;uniform float uHorizon;uniform vec3 uSunDir;uniform vec3 uSunC;uniform vec4 uShRect;uniform float uTime2;'+
  'uniform vec3 uFogC;uniform float uSpec;uniform float uWet;uniform float uShAmt;uniform float uFres;uniform float uDetail;'+
  'uniform sampler2D tNrm;uniform sampler2D tNrm2;uniform sampler2D tRough;uniform float uNrm;uniform float uNrmS;uniform float uVert;uniform float uRough;';
 const INJ=`
   {
    vec3 N2=normalize(vN2);vec3 Vv=normalize(cameraPosition-vW2);
    if(uShAmt>0.0){
     vec2 sp=vec2((vW2.x-uShRect.x)*uShRect.z,1.0-(vW2.z-uShRect.y)*uShRect.w);
     float e=min(min(sp.x,1.0-sp.x),min(sp.y,1.0-sp.y));
     float edge=smoothstep(0.0,0.10,e);
     float sh=texture2D(tShadow,clamp(sp,vec2(0.002),vec2(0.998))).a;
     gl_FragColor.rgb*=mix(1.0,1.0-sh*uShAmt,edge);
    }
    if(uDetail>0.0){
     float d1=texture2D(tDetail,vW2.xz*0.11).r-0.5;
     float d2=texture2D(tDetail,vW2.xz*0.013).r-0.5;
     gl_FragColor.rgb*=1.0+(d1*0.55+d2*0.85)*uDetail;
    }
    if(uSpec>0.0){
     float rg=texture2D(tRough,mix(vec2(vW2.x,vW2.z),vec2(vW2.x+vW2.z,vW2.y),uVert)*0.07).r;
     vec3 Hh=normalize(uSunDir+Vv);
     float nh=max(dot(N2,Hh),0.0);
     float sp=pow(nh,uSpec*(0.45+rg*0.9*uRough));
     float fr=pow(1.0-max(dot(N2,Vv),0.0),4.0);
     gl_FragColor.rgb+=uSunC*sp*(0.55+0.45*fr);
    }
    if(uFres>0.0){
     float fr2=pow(1.0-max(dot(N2,Vv),0.0),3.5);
     gl_FragColor.rgb+=uFogC*fr2*uFres;
    }
    if(uWet>0.0){
     vec2 uv=gl_FragCoord.xy/uRes2;
     float wet=texture2D(tWet,vW2.xz*0.0082).r;
     wet=clamp((wet-0.52)*3.2,0.0,1.0);wet=pow(wet,1.7);
     gl_FragColor.rgb*=1.0-0.07*wet;
     if(wet>0.01){
      float rip=sin(vW2.x*1.7+uTime2*1.3)*0.0012+sin(vW2.z*2.3-uTime2*1.1)*0.0010;
      float dy=max(uHorizon-uv.y,0.0);
      vec2 muv=vec2(uv.x+rip,uHorizon+dy*0.13+rip*2.0);
      vec2 px=vec2(2.4/uRes2.x,2.4/uRes2.y);
      vec3 refl=texture2D(tPrev,clamp(muv,vec2(0.002),vec2(0.998))).rgb*0.4
               +texture2D(tPrev,clamp(muv+vec2(px.x,0.0),vec2(0.002),vec2(0.998))).rgb*0.2
               +texture2D(tPrev,clamp(muv-vec2(px.x,0.0),vec2(0.002),vec2(0.998))).rgb*0.2
               +texture2D(tPrev,clamp(muv+vec2(0.0,px.y),vec2(0.002),vec2(0.998))).rgb*0.2;
      float fr=pow(1.0-clamp(dot(N2,Vv),0.0,1.0),3.2);
      float k=(0.10+0.90*wet)*(0.25+0.75*fr);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,refl,clamp(k*uWet,0.0,0.72));
     }
    }
   }
   #include <colorspace_fragment>`;
 function patch(m,o){
  if(!m||m.userData.lk2)return m;m.userData.lk2=1;
  const prev=m.onBeforeCompile;
  const M2=(k)=>{const v=Q.get(k);return v===null?1:Math.max(0,+v||0)};
  const u={uNrm:{value:o.nrm||0},uNrmS:{value:o.nrmS||0.25},uVert:{value:o.vert||0},uRough:{value:o.rough===undefined?1:o.rough},uSpec:{value:(o.spec||0)*M2('lks')},uWet:{value:(o.wet||0)*M2('lkw')},uShAmt:{value:(o.shadow||0)*M2('lksh')},uFres:{value:(o.fres||0)*M2('lkf')},uDetail:{value:(o.detail||0)*M2('lkd')}};
  m.onBeforeCompile=(sh)=>{
   if(prev)prev(sh);
   for(const k in U)sh.uniforms[k]=U[k];
   for(const k in u)sh.uniforms[k]=u[k];
   sh.vertexShader=sh.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec3 vW2;varying vec3 vN2;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvW2=(modelMatrix*vec4(transformed,1.)).xyz;vN2=normalize(mat3(modelMatrix)*objectNormal);');
   sh.fragmentShader=sh.fragmentShader
    .replace('#include <common>','#include <common>\n'+GLOB)
    .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
    if(uNrm>0.0){
     vec2 nuv=mix(vec2(vW2.x,vW2.z),vec2(vW2.x*0.7+vW2.z*0.7,vW2.y),uVert)*uNrmS;
     vec3 nt=texture2D(tNrm,nuv).xyz*2.0-1.0;
     vec3 nt2=texture2D(tNrm2,nuv*0.23).xyz*2.0-1.0;
     vec3 tn=normalize(vec3(nt.xy*0.75+nt2.xy*0.45,1.0));
     normal=normalize(normal+ (viewMatrix*vec4(tn.x,0.0,tn.y,0.0)).xyz*uNrm);
    }`)
    .replace('#include <colorspace_fragment>',INJ);
  };
  m.needsUpdate=true;
  return m;
 }
 // ---------------- 1 + 7. procedural rooftop props, GPU instanced
 const TANKG=new THREE.CylinderGeometry(1.05,1.05,1.5,10);
 const ACG=new THREE.BoxGeometry(1.3,0.85,0.9);
 const ANTG=new THREE.BoxGeometry(0.09,2.4,0.09);
 const matTank=new THREE.MeshLambertMaterial({color:0x2b3136});
 const matAC=new THREE.MeshLambertMaterial({color:0xb9bec2});
 const matAnt=new THREE.MeshLambertMaterial({color:0x8d949a});
 const roads=()=>{const a=[];try{if(typeof mats7!=='undefined'){a.push(mats7[4],mats7[5],mats7[6])}}catch(e){}return a};
 function postCell(g,key){
  const fps=cellFP.get(key);if(!fps||!fps.length)return;
  const skip=roads();
  // vertical AO baked into the vertex colours of the static city walls/roofs
  g.traverse(o=>{
   if(!o.isMesh||o.isInstancedMesh||!o.geometry||!o.geometry.attributes.position)return;
   if(skip.indexOf(o.material)>=0)return;
   const ca=o.geometry.attributes.color,pa=o.geometry.attributes.position;
   if(!ca||!pa)return;
   const a=ca.array,p=pa.array;
   for(let i=0;i<pa.count;i++){
    const y=p[i*3+1];
    const k=0.62+0.38*Math.min(1,Math.max(0,(y-0.4)/13));
    a[i*3]*=k;a[i*3+1]*=k;a[i*3+2]*=k;
   }
   ca.needsUpdate=true;
  });
  // roof heights via a small spatial hash of the cell's vertices
  const BIN=9, bins=new Map();
  g.traverse(o=>{
   if(!o.isMesh||o.isInstancedMesh||!o.geometry||!o.geometry.attributes.position)return;
   if(skip.indexOf(o.material)>=0)return;
   const p=o.geometry.attributes.position.array;
   for(let i=0;i<p.length;i+=3){
    const y=p[i+1];if(y<1.2||y>80)continue;
    const k=Math.floor(p[i]/BIN)+'_'+Math.floor(p[i+2]/BIN);
    let b=bins.get(k);if(!b){b=[];bins.set(k,b)}b.push(p[i],y,p[i+2]);
   }
  });
  const roofs=[];
  for(const f of fps){
   const w=f.x2-f.x1,d=f.z2-f.z1;if(w<3||d<3||w>90||d>90)continue;
   let top=0;
   const bx0=Math.floor(f.x1/BIN),bx1=Math.floor(f.x2/BIN),bz0=Math.floor(f.z1/BIN),bz1=Math.floor(f.z2/BIN);
   for(let bx=bx0;bx<=bx1;bx++)for(let bz=bz0;bz<=bz1;bz++){
    const b=bins.get(bx+'_'+bz);if(!b)continue;
    for(let i=0;i<b.length;i+=3){const x=b[i],y=b[i+1],z=b[i+2];if(x>=f.x1-1&&x<=f.x2+1&&z>=f.z1-1&&z<=f.z2+1&&y>top)top=y}
   }
   if(top>3.5&&top<70)roofs.push({x:f.x1,y:top,z:f.z1,w,d});
  }
  if(!roofs.length)return;
  const tanks=[],acs=[],ants=[];
  let s=((Math.floor(roofs[0].x*13+roofs[0].z*7)>>>0)||1);
  const rr=()=>((s=(s*1664525+1013904223)>>>0)/4294967296);
  for(let i=0;i<roofs.length;i++){
   const r0=roofs[i], area=r0.w*r0.d;
   if(rr()<0.62&&area>40)tanks.push([r0.x+r0.w*(0.3+rr()*0.4),r0.y+0.35,r0.z+r0.d*(0.3+rr()*0.4),0.75+rr()*0.55]);
   if(area>60&&rr()<0.75)acs.push([r0.x+r0.w*(0.2+rr()*0.6),r0.y+0.42,r0.z+r0.d*(0.2+rr()*0.6),0.8+rr()*0.5,rr()*3.1]);
   if(rr()<0.3)ants.push([r0.x+r0.w*(0.15+rr()*0.7),r0.y+1.2,r0.z+r0.d*(0.15+rr()*0.7),0.8+rr()*0.6]);
  }
  const put=(geo,mat,arr,fn)=>{
   if(!arr.length)return;
   const im=new THREE.InstancedMesh(geo,mat,arr.length);
   const M=new THREE.Matrix4(),P=new V3(),S=new V3(),Qq=new THREE.Quaternion(),E=new THREE.Euler();
   for(let i=0;i<arr.length;i++){fn(arr[i],P,S,E);Qq.setFromEuler(E);M.compose(P,Qq,S);im.setMatrixAt(i,M)}
   im.instanceMatrix.needsUpdate=true;im.castShadow=false;im.receiveShadow=false;g.add(im);
  };
  put(TANKG,matTank,tanks,(a,P,S)=>{P.set(a[0],a[1],a[2]);S.setScalar(a[3])});
  put(ACG,matAC,acs,(a,P,S,E)=>{P.set(a[0],a[1],a[2]);S.setScalar(a[3]);E.set(0,a[4],0)});
  put(ANTG,matAnt,ants,(a,P,S)=>{P.set(a[0],a[1],a[2]);S.setScalar(a[3])});
 }
 // ---------------- hook cell loading: every new cell gets baked AO, props, and triggers a shadow rebake
 const _loadCell=loadCell;
 loadCell=async function(key){
  const res=await _loadCell(key);
  const g=cellsLoaded.get(key);
  if(g&&!g.userData.lk2){g.userData.lk2=1;try{postCell(g,key)}catch(e){console.log('lk2 cell',e&&e.message)}shNext=0}
  return res;
 };
 // ---------------- patch the world materials
 try{
  if(typeof mats7!=='undefined'&&mats7){
   patch(mats7[0],{spec:24,fres:0.022,nrm:0.16,nrmS:0.30,vert:1,rough:0.9});
   patch(mats7[1],{spec:24,fres:0.022,nrm:0.16,nrmS:0.30,vert:1,rough:0.9});
   patch(mats7[2],{spec:30,fres:0.050,nrm:0.10,nrmS:0.26,vert:1,rough:0.6});
   patch(mats7[3],{spec:12,fres:0.010,detail:0.10,nrm:0.20,nrmS:0.35,rough:1.0});
   patch(mats7[4],{spec:44,nrm:0.34,nrmS:0.55,rough:1.0,wet:0.55,shadow:HI?0.30:0.55,detail:0.10});
   patch(mats7[5],{spec:44,nrm:0.34,nrmS:0.55,rough:1.0,wet:0.58,shadow:HI?0.30:0.55,detail:0.12});
   patch(mats7[6],{spec:16,nrm:0.22,nrmS:0.42,rough:1.0,wet:0.22,shadow:HI?0.25:0.45,detail:0.10});
  }
  if(typeof gmat!=='undefined'&&gmat){try{gmat.color.setHex(0xc6c4a8)}catch(e){}patch(gmat,{shadow:HI?0.30:0.50,detail:0.16,nrm:0.22,nrmS:0.20,rough:1.0})};
 }catch(e){console.log('lk2 patch',e&&e.message)}

 // ---------------- cinematic time of day (default only; TIME button / ?tod= still wins)
 try{
  if(!Q.get('tod')&&!localStorage.getItem('sbc_tod')&&Q.get('lk2tod')!=='0'){
   LOOK.sunDir.set(-0.60,0.27,-0.75).normalize();
   sun.color.setHex(0xffd9a4);sun.intensity=2.75;
   const hm=[];scene.traverse(o=>{if(o.isHemisphereLight)hm.push(o)});
   hm.forEach(h=>{h.color.setHex(0x9dc4e8);h.groundColor.setHex(0x7a6650);h.intensity=1.05});
   const dm=LOOK.dome&&LOOK.dome.material&&LOOK.dome.material.uniforms;
   if(dm){dm.zen.value.set('#1d4c8c');dm.mid.value.set('#8ab6dd');dm.hor.value.set('#ffcf9e');dm.gnd.value.set('#e8c9a0');dm.sc.value.set(0xffc27a)}
   const fc=new THREE.Color('#f2d6b0');scene.fog.color.copy(fc);
   scene.background.copy(fc);
   U.uSunDir.value.copy(LOOK.sunDir);U.uFogC.value.copy(fc);
   r.toneMappingExposure=1.18;
  }
 }catch(e){console.log('lk2 cine',e&&e.message)}

 // ---------------- dust motes in the air (volumetric-ish, one Points draw call)
 const DUSTN=HI?420:220;
 const dustGeo=new THREE.BufferGeometry();
 {const p=new Float32Array(DUSTN*3),sz=new Float32Array(DUSTN);
  for(let i=0;i<DUSTN;i++){p[i*3]=(Math.random()-.5)*90;p[i*3+1]=Math.random()*22;p[i*3+2]=(Math.random()-.5)*90;sz[i]=0.5+Math.random()*1.6}
  dustGeo.setAttribute('position',new THREE.BufferAttribute(p,3));
  dustGeo.setAttribute('aSz',new THREE.BufferAttribute(sz,1));}
 const dustMat=new THREE.ShaderMaterial({
  uniforms:{uCol:{value:new THREE.Color('#ffe6bf')},uPix:{value:1}},
  vertexShader:'attribute float aSz;varying float vA;uniform float uPix;void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);float d=-mv.z;vA=clamp(1.0-d/95.0,0.0,1.0)*0.55;gl_PointSize=aSz*uPix*(220.0/max(d,1.0));gl_Position=projectionMatrix*mv;}',
  fragmentShader:'uniform vec3 uCol;varying float vA;void main(){vec2 c=gl_PointCoord-0.5;float r=length(c);if(r>0.5)discard;float a=smoothstep(0.5,0.0,r)*vA;gl_FragColor=vec4(uCol,a);}',
  transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
 const dust=new THREE.Points(dustGeo,dustMat);dust.frustumCulled=false;dust.renderOrder=5;scene.add(dust);
 const dustPos=dustGeo.attributes.position;
 function stepDust(dt){
  const a=dustPos.array;const t=performance.now()*0.001;
  for(let i=0;i<DUSTN;i++){
   a[i*3]+=Math.sin(t*0.5+i)*0.004+0.006;
   a[i*3+1]+=Math.sin(t*0.7+i*1.7)*0.004+0.002;
   a[i*3+2]+=Math.cos(t*0.4+i*0.9)*0.004;
   // wrap around the camera
   const dx=a[i*3]-cam.position.x,dz=a[i*3+2]-cam.position.z;
   if(dx>45)a[i*3]-=90;else if(dx<-45)a[i*3]+=90;
   if(dz>45)a[i*3+2]-=90;else if(dz<-45)a[i*3+2]+=90;
   if(a[i*3+1]>cam.position.y+16)a[i*3+1]=Math.max(0.2,cam.position.y-6);
   if(a[i*3+1]<cam.position.y-7)a[i*3+1]=cam.position.y+14;
  }
  dustPos.needsUpdate=true;
 }
 // ---------------- frame pipeline
 const _render=r.render.bind(r);
 let shake=0,roll=0,prevJy=0,prevVy=0,lastTris=0,lastCalls=0,prevFwd=new V3(0,0,-1),mbx=0,mby=0,qLevel=(LK==='potato')?0:(LK==='basic'?1:2),ft=16,slow=0,frames=0,lastT=performance.now();
 // gradual resolution governor: step the render scale down before dropping effects,
 // and step it back up slowly, so quality changes never pop
 let rScale=1,fast=0;
 function applyScale(){try{const dpr=Math.min(window.devicePixelRatio||1,2);r.setPixelRatio(dpr*rScale)}catch(e){}}
 const fwd=new V3(),tmp=new V3(),tmp2=new V3();
 function resizeRT(){
  r.getDrawingBufferSize(dbs);
  if(rtA.width===Math.floor(dbs.x)&&rtA.height===Math.floor(dbs.y))return;
  rtA.setSize(Math.floor(dbs.x),Math.floor(dbs.y));rtB.setSize(Math.floor(dbs.x),Math.floor(dbs.y));
  bw=Math.max(4,Math.floor(dbs.x)>>2);bh=Math.max(4,Math.floor(dbs.y)>>2);
  rtP.setSize(bw,bh);rtQ.setSize(bw,bh);
  U.uRes2.value.set(dbs.x,dbs.y);comp.uniforms.uRes.value.set(dbs.x,dbs.y);
 }
 function pipeline(){
  resizeRT();
  const t=performance.now()/1000;
  U.uTime2.value=t;comp.uniforms.uTime.value=t;
  // horizon line in uv space, for the wet mirror
  cam.getWorldDirection(fwd);
  tmp2.set(fwd.x,0,fwd.z);
  if(tmp2.lengthSq()<1e-6)tmp2.set(0,0,1);
  tmp.copy(cam.position).addScaledVector(tmp2.normalize(),9000);
  tmp.project(cam);
  U.uHorizon.value=Math.max(0.02,Math.min(0.98,tmp.y*0.5+0.5));
  // motion blur vector from camera rotation
  let dyaw=0,dpit=0;
  if(frames>0){
   tmp.set(0,0,-1).applyQuaternion(cam.quaternion);
   const dot=Math.max(-1,Math.min(1,tmp.dot(prevFwd)));
   const ang=Math.acos(dot);
   tmp2.crossVectors(prevFwd,tmp);
   const sgn=tmp2.y<0?-1:1;
   dyaw=ang*sgn*3.2;dpit=(tmp.y-prevFwd.y)*1.6;
  }
  prevFwd.set(0,0,-1).applyQuaternion(cam.quaternion);
  mbx+=(Math.max(-1,Math.min(1,dyaw))-mbx)*0.25;mby+=(Math.max(-1,Math.min(1,dpit))-mby)*0.25;
  const mbs=qLevel>=2?Math.min(1,Math.hypot(mbx,mby)*1.6):0;
  comp.uniforms.uMB.value.set(mbx*0.06,mby*0.05);
  comp.uniforms.uMBs.value=mbs;
  U.tPrev.value=rtA.texture;
  // ---- camera feel: landing shake, sprint micro-shake, roll into turns
  try{
   if(typeof jy==='number'){if(prevJy>0.12&&jy<=0.001)shake=Math.min(0.9,0.28+Math.abs(prevVy||0)*0.03);prevJy=jy}
   if(typeof vy==='number')prevVy=vy;
   if(typeof cSp==='number'&&cSp>10)shake=Math.max(shake,0.10);
  }catch(e){}
  shake*=0.86;roll+= (Math.max(-1,Math.min(1,dyaw))*0.055-roll)*0.15;
  const sh2=shake*0.075;
  const px0=cam.position.x,py0=cam.position.y,pz0=cam.position.z,rz0=cam.rotation.z,fov0=cam.fov;
  cam.position.x+=(Math.random()-0.5)*sh2;cam.position.y+=(Math.random()-0.5)*sh2*1.2;cam.rotation.z+=roll+(Math.random()-0.5)*sh2*0.12;
  if(shake>0.01){cam.fov=fov0-shake*2.2;cam.updateProjectionMatrix()}
  stepDust(1/60);
  // scene -> rtB
  r.setRenderTarget(rtB);_render(scene,cam);lastTris=r.info.render.triangles;lastCalls=r.info.render.calls;
  cam.position.set(px0,py0,pz0);cam.rotation.z=rz0;if(cam.fov!==fov0){cam.fov=fov0;cam.updateProjectionMatrix()}
  // bloom at quarter res
  const doBloom=qLevel>=1&&Q.get('lkb')!=='0';
  if(doBloom){
   bloomPre.uniforms.tS.value=rtB.texture;bloomPre.uniforms.uTex.value.set(1/dbs.x,1/dbs.y);
   run(bloomPre,rtP);
   blurM.uniforms.tS.value=rtP.texture;blurM.uniforms.uDir.value.set(1/bw,0);run(blurM,rtQ);
   blurM.uniforms.tS.value=rtQ.texture;blurM.uniforms.uDir.value.set(0,1/bh);run(blurM,rtP);
   comp.uniforms.tB.value=rtP.texture;
  }
  comp.uniforms.uBloom.value=doBloom?(HI?1.05:0.85):0;
  comp.uniforms.tS.value=rtB.texture;
  run(comp,null);
  const t0=rtA;rtA=rtB;rtB=t0;
  // rebake the baked-shadow map when he has moved far enough
  if(performance.now()>shNext){const dd=Math.hypot(px-shCX,pz-shCZ);if(dd>SHSPAN*0.26){try{bakeShadows(px,pz)}catch(e){}shNext=performance.now()+400}}
  if(Q.get('dev')){if(!window.__lk2dbg){const d=document.createElement('div');d.id='lk2dbg';d.style.cssText='position:fixed;left:8px;bottom:6px;z-index:60;color:#0f0;font:600 11px monospace;background:rgba(0,0,0,.45);padding:2px 6px;border-radius:6px';document.body.appendChild(d);window.__lk2dbg=d}
   window.__lk2dbg.textContent='tris '+lastTris+'  calls '+lastCalls+'  q'+qLevel+'  '+(Math.round(ft*10)/10)+'ms';}
  // adaptive quality: drop motion blur, then bloom, if frames get long
  frames++;
  const nowT=performance.now();const dtm=nowT-lastT;lastT=nowT;
  if(frames>12){ft+=(dtm-ft)*0.05;
   if(ft>46){
    if(++slow>40){slow=0;
     if(rScale>0.69){rScale=Math.max(0.68,rScale-0.08);applyScale()}
     else if(qLevel>0){qLevel--;if(qLevel===0)setShadow(false,false)}}
   } else if(ft<28){slow=Math.max(0,slow-1);
    if(ft<26&&rScale<1){if(++fast>240){fast=0;rScale=Math.min(1,rScale+0.06);applyScale()}}
   }
  }
 }
 if(!Q.get('fast'))r.render=function(sc,ca){if(sc===scene&&ca===cam){pipeline();return}_render(sc,ca)};
 // debug: show a baked map fullscreen (?lkdump=shadow|wet)
 if(Q.get('lkdump')){
  const which=Q.get('lkdump');
  const im=new Image();im.src=which==='wet'?wetTex.image.toDataURL('image/png'):shCan.toDataURL('image/png');
  im.style.cssText='position:fixed;left:0;top:0;width:60vw;height:60vw;z-index:999;image-rendering:pixelated;background:#fff';
  document.body.appendChild(im);
 }
 // cells that were already loaded before this block ran
 try{cellsLoaded.forEach((g,key)=>{if(!g.userData.lk2){g.userData.lk2=1;postCell(g,key)}});bakeShadows(px,pz)}catch(e){console.log('lk2 init',e&&e.message)}
 window.__lk2={g:{scene:scene,r:r,cam:cam,sun:sun,LOOK:LOOK,U:U,mats7:(typeof mats7!=='undefined'?mats7:null),gmat:(typeof gmat!=='undefined'?gmat:null),sheru:(typeof sh!=='undefined'?sh:null)},q:()=>qLevel,ft:()=>ft,bake:()=>bakeShadows(px,pz),dumpShadow:()=>shCan.toDataURL('image/png'),dumpWet:()=>wetTex.image.toDataURL('image/png'),shCtx:()=>[shCX,shCZ,SHSPAN],cells:()=>cellsLoaded.size,setPose:(X,Z,Y)=>{px=X;pz=Z;if(Y!==undefined)yaw=Y;lastCell='';if(window.__lk2&&__lk2.bake)try{__lk2.bake()}catch(e){}}};
})();
