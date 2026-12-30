/* ===== LOOK v3: real PBR maps, image-based lighting, character scale ===== */
(function(){
 try{
 const Q=new URLSearchParams(location.search);
 if(Q.get('look')==='off')return;
 const HI=(typeof qLevel!=='undefined')?qLevel>=2:true;

 // ---------- helpers: heightfield -> normal map ----------
 function hmap(w,h,draw){const [c,x]=cv(w,h);draw(x,w,h);const d=x.getImageData(0,0,w,h).data;const H=new Float32Array(w*h);for(let i=0;i<w*h;i++)H[i]=d[i*4]/255;return {H,w:w,h:h}}
 function ntex(hm,str){
  const w=hm.w,h=hm.h,H=hm.H;const [c,x]=cv(w,h);const img=x.createImageData(w,h);
  for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){
   const i=y*w+xx;
   const l=H[y*w+((xx-1+w)%w)],r2=H[y*w+((xx+1)%w)],u=H[((y-1+h)%h)*w+xx],dn=H[((y+1)%h)*w+xx];
   let nx=(l-r2)*str,ny=(u-dn)*str,nz=1;const L=Math.sqrt(nx*nx+ny*ny+1);
   const o=i*4;img.data[o]=(nx/L*.5+.5)*255;img.data[o+1]=(ny/L*.5+.5)*255;img.data[o+2]=(1/L*.5+.5)*255;img.data[o+3]=255;
  }
  x.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.colorSpace=THREE.NoColorSpace;return t;
 }
 function gtex(w,h,draw){const [c,x]=cv(w,h);draw(x,w,h);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.colorSpace=THREE.NoColorSpace;return t}
 function noise(x,w,h,amt,seed){const rr=rbR(seed||7);for(let i=0;i<w*h*0.06;i++){const px=rr()*w,py=rr()*h,r0=0.6+rr()*2.2,v=rr()<.5?0:255;x.fillStyle='rgba('+v+','+v+','+v+','+(0.05+rr()*amt)+')';x.beginPath();x.arc(px,py,r0,0,7);x.fill()}}

 // ---------- wall: recessed windows, frames, plaster ----------
 // matches the 256x256 wall bay layout used by wall0(): surround 42..214/36..212, glass 54..202/46..202
 const wallH=hmap(256,256,(x)=>{
  x.fillStyle='#7a7a7a';x.fillRect(0,0,256,256);
  noise(x,256,256,0.35,11);
  // plaster variation
  const rr=rbR(31);
  for(let i=0;i<90;i++){const v=100+rr()*60|0;x.fillStyle='rgba('+v+','+v+','+v+',0.18)';x.beginPath();x.arc(rr()*256,rr()*256,6+rr()*26,0,7);x.fill()}
  // window reveal: dark = recessed
  x.fillStyle='#3a3a3a';x.fillRect(40,34,176,180);
  x.fillStyle='#8f8f8f';x.fillRect(44,38,168,172);   // inner surround step
  x.fillStyle='#2a2a2a';x.fillRect(52,44,152,160);   // glass well
  // mullions proud of the glass
  x.fillStyle='#b0b0b0';x.fillRect(122,44,10,160);x.fillRect(52,110,152,9);
  // louvre shutters beside the bay
  for(let i=0;i<9;i++){x.fillStyle='#b8b8b8';x.fillRect(16,40+i*19,30,12);x.fillRect(210,40+i*19,30,12);
   x.fillStyle='#4a4a4a';x.fillRect(16,52+i*19,30,6);x.fillRect(210,52+i*19,30,6)}
  // sill
  x.fillStyle='#c8c8c8';x.fillRect(38,212,180,7);
 });
 const wallN=ntex(wallH,2.6);
 const wallR=gtex(256,256,(x)=>{
  x.fillStyle='#e0e0e0';x.fillRect(0,0,256,256);      // matte plaster ~0.88
  noise(x,256,256,0.5,19);
  x.fillStyle='#2a2a2a';x.fillRect(52,44,152,160);    // glass, smooth
  x.fillStyle='#9a9a9a';x.fillRect(122,44,10,160);x.fillRect(52,110,152,9);
  x.fillStyle='#b4b4b4';x.fillRect(40,34,176,180);
  x.fillStyle='#c0c0c0';x.fillRect(38,212,180,7);
 });

 // ---------- asphalt: aggregate + cracks, wet patches smooth ----------
 const asphH=hmap(256,256,(x)=>{
  x.fillStyle='#808080';x.fillRect(0,0,256,256);
  const rr=rbR(5);
  for(let i=0;i<2600;i++){const v=rr()<.5?40:225;x.fillStyle='rgba('+v+','+v+','+v+',0.55)';x.beginPath();x.arc(rr()*256,rr()*256,0.5+rr()*1.6,0,7);x.fill()}
  noise(x,256,256,0.4,23);
  x.strokeStyle='#202020';x.lineWidth=1.6;
  for(let i=0;i<5;i++){x.beginPath();let px=rr()*256,py=rr()*256;x.moveTo(px,py);for(let k=0;k<4;k++){px+=(rr()-.5)*30;py+=(rr()-.5)*30;x.lineTo(px,py)}x.stroke()}
 });
 const asphN=ntex(asphH,3.4);
 const asphR=gtex(256,256,(x)=>{
  x.fillStyle='#d8d8d8';x.fillRect(0,0,256,256);
  const rr=rbR(41);
  for(let i=0;i<11;i++){const cx=rr()*256,cy=rr()*256,rad=8+rr()*34;const g=x.createRadialGradient(cx,cy,0,cx,cy,rad);g.addColorStop(0,'rgba(60,60,60,0.85)');g.addColorStop(1,'rgba(60,60,60,0)');x.fillStyle=g;x.beginPath();x.arc(cx,cy,rad,0,7);x.fill()}
  noise(x,256,256,0.5,29);
 });

 // ---------- paving slabs ----------
 const paveH=hmap(128,128,(x)=>{
  x.fillStyle='#606060';x.fillRect(0,0,128,128);
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){x.fillStyle='#a8a8a8';x.fillRect(i*32+2,j*32+2,28,28)}
  noise(x,128,128,0.45,13);
 });
 const paveN=ntex(paveH,2.2);

 // ---------- image-based lighting from a procedural sky ----------
 let envTex=null;
 try{
  const pm=new THREE.PMREMGenerator(r);pm.compileCubemapShader&&pm.compileCubemapShader();
  const es=new THREE.Scene();
  const em=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{},vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec3 vP;void main(){vec3 d=normalize(vP);float y=d.y;vec3 sky=mix(vec3(0.86,0.80,0.70),vec3(0.42,0.58,0.82),smoothstep(0.0,0.5,y));vec3 gnd=vec3(0.16,0.15,0.14);vec3 c=mix(gnd,sky,smoothstep(-0.12,0.03,y));c+=vec3(1.0,0.82,0.55)*pow(max(0.0,dot(d,normalize(vec3(-0.45,0.22,-0.85)))),18.0)*0.9;gl_FragColor=vec4(c,1.0);}'});
  es.add(new THREE.Mesh(new THREE.SphereGeometry(60,24,16),em));
  const rt=pm.fromScene(es,0.03);
  envTex=rt.texture;scene.environment=envTex;
  pm.dispose();
 }catch(e){console.log('lk3 env',e&&e.message)}

 // ---------- convert the city materials to real PBR ----------
 function cloneT(t){const c=t.clone();c.needsUpdate=true;c.wrapS=c.wrapT=THREE.RepeatWrapping;return c}
 function toStd(old,opt){
  if(!old)return null;
  const m=new THREE.MeshStandardMaterial({
   map:old.map||null,
   color:old.color?old.color.clone():new THREE.Color(0xffffff),
   vertexColors:!!old.vertexColors,
   side:old.side,
   transparent:!!old.transparent,
   alphaTest:old.alphaTest||0,
   roughness:opt.rough,metalness:opt.metal,envMapIntensity:opt.env,
   polygonOffset:!!old.polygonOffset,polygonOffsetFactor:old.polygonOffsetFactor||0,polygonOffsetUnits:old.polygonOffsetUnits||0,
   depthWrite:old.depthWrite!==false
  });
  if(opt.nmap&&old.map){const n=cloneT(opt.nmap);n.repeat.copy(old.map.repeat);m.normalMap=n;m.normalScale=new THREE.Vector2(opt.ns,opt.ns)}
  else if(opt.nmap){m.normalMap=opt.nmap;m.normalScale=new THREE.Vector2(opt.ns,opt.ns)}
  if(opt.rmap&&old.map){const rr2=cloneT(opt.rmap);rr2.repeat.copy(old.map.repeat);m.roughnessMap=rr2}
  else if(opt.rmap)m.roughnessMap=opt.rmap;
  if(old.onBeforeCompile&&old.userData&&old.userData.lk2){ /* keep lambert-specific patch off */ }
  m.needsUpdate=true;return m;
 }
 function worldUV(m,size){
  const prev=m.onBeforeCompile;
  m.onBeforeCompile=(sh)=>{
   if(prev)prev(sh);
   sh.uniforms.uWS={value:1/size};
   sh.vertexShader=sh.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec3 vWp3;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvWp3=(modelMatrix*vec4(transformed,1.0)).xyz;');
   sh.fragmentShader=sh.fragmentShader
    .replace('#include <common>','#include <common>\nvarying vec3 vWp3;uniform float uWS;')
    .replace('#include <map_fragment>','vec4 sampledDiffuseColor=texture2D(map,vWp3.xz*uWS);diffuseColor*=sampledDiffuseColor;');
  };
  m.needsUpdate=true;return m;
 }
 const map7=[];const orig7=[];
 try{
  if(typeof mats7!=='undefined'&&mats7){
   for(let i=0;i<mats7.length;i++)orig7[i]=mats7[i];
   const defs=[
    {rough:0.92,metal:0.02,env:0.55,nmap:wallN,rmap:wallR,ns:HI?1.0:0.7},   // wall 0
    {rough:0.92,metal:0.02,env:0.55,nmap:wallN,rmap:wallR,ns:HI?1.0:0.7},   // wall 1
    {rough:0.90,metal:0.02,env:0.55,nmap:wallN,rmap:wallR,ns:HI?1.0:0.7},   // wall 2
    {rough:0.88,metal:0.0,env:0.30,ns:0.5},                                  // roof (world uv)
    {rough:0.60,metal:0.02,env:0.30,nmap:asphN,rmap:asphR,ns:HI?0.18:0.12},     // main road
    {rough:0.62,metal:0.02,env:0.30,nmap:asphN,rmap:asphR,ns:HI?0.18:0.12},     // asphalt
    {rough:0.85,metal:0.0,env:0.45,nmap:paveN,ns:0.7}                        // paving
   ];
   for(let i=0;i<mats7.length&&i<defs.length;i++){const d=defs[i];const nm=toStd(mats7[i],d);if(nm){
    if(i===3)worldUV(nm,9); if(i===6)worldUV(nm,2);
    if(i===4||i===5){nm.color.multiplyScalar(0.58)}
    map7[i]=nm;mats7[i]=nm}}
  }
 }catch(e){console.log('lk3 std',e&&e.message)}

 // retarget already-built meshes to the new materials
 let swapped=0;
 try{
  scene.traverse(o=>{
   if(!o.isMesh||!o.material)return;
   const ms=Array.isArray(o.material)?o.material:[o.material];
   let hit=false;
   const out=ms.map(m=>{for(let i=0;i<orig7.length;i++){if(orig7[i]===m&&map7[i]){hit=true;return map7[i]}}return m});
   if(hit){o.material=Array.isArray(o.material)?out:out[0];swapped++}
  });
 }catch(e){console.log('lk3 swap',e&&e.message)}

 // ---------- Sheru at human scale ----------
 const TARGET_H=2.05;let lastFit=0;
 function fitSheru(){
  try{
   const sh=window.__lk2&&__lk2.g&&__lk2.g.sheru;if(!sh)return;
   const b=new THREE.Box3().setFromObject(sh);const h=b.getSize(new THREE.Vector3()).y;
   if(h>0.15&&Math.abs(h-TARGET_H)>0.06){const k=TARGET_H/h;sh.scale.multiplyScalar(k);if(sh.userData)sh.userData.fit=1}
  }catch(e){}
 }
 fitSheru();setInterval(fitSheru,1200);

 window.__lk3={env:!!envTex,mats:map7.filter(Boolean).length,swapped:swapped,fit:fitSheru,
  info:()=>{const sh=window.__lk2&&__lk2.g&&__lk2.g.sheru;let h=0;try{const b=new THREE.Box3().setFromObject(sh);h=+b.getSize(new THREE.Vector3()).y.toFixed(2)}catch(e){}
   return {sheruH:h,scale:sh?+sh.scale.x.toFixed(3):0,mats:map7.filter(Boolean).length,swapped:swapped,env:!!envTex}}};
 }catch(e){console.log('lk3 fatal',e&&e.message)}
})();
