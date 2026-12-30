/* ===== LOOK v5: controls feel (instant fire, aim snap, kick, haptics) ===== */
(function(){
 try{
 const Q=new URLSearchParams(location.search);
 if(Q.get('look')==='off')return;

 // ---------- 1. snap the shot onto the nearest target in the cone ----------
 const SNAP_CONE=0.20;      // rad, about 11 degrees
 const SNAP_YAW=0.85, SNAP_PIT=0.8, SNAP_MAX=0.13;
 function snap(){
  try{
   if(typeof ENM==='undefined'||!ENM.length)return 0;
   const dir=new THREE.Vector3();cam.getWorldDirection(dir);
   const cy=Math.atan2(dir.x,dir.z);
   const cp=Math.asin(Math.max(-1,Math.min(1,dir.y)));
   let best=null,bestD=SNAP_CONE;
   for(const e of ENM){
    if(!e.on||e.dead)continue;
    const ex=e.x-cam.position.x,ez=e.z-cam.position.z;
    const dist=Math.hypot(ex,ez);if(dist>90||dist<1)continue;
    let ay=Math.atan2(ex,ez)-cy;ay=Math.atan2(Math.sin(ay),Math.cos(ay));
    const ty=Math.atan2((e.y+1.15)-cam.position.y,dist);
    const ap=ty-cp;
    const d=Math.hypot(ay,ap*1.6);
    if(d<bestD){bestD=d;best={ay:ay,ap:ap,dist:dist}}
   }
   if(!best)return 0;
   const ky=Math.max(-SNAP_MAX,Math.min(SNAP_MAX,best.ay))*SNAP_YAW;
   const kp=Math.max(-SNAP_MAX,Math.min(SNAP_MAX,best.ap))*SNAP_PIT;
   camYaw+=ky;camPitch-=kp;
   return bestD;
  }catch(e){return 0}
 }
 // wrap shoot: snap first, then fire
 try{
  const prevShoot=shoot;
  shoot=function(){ try{snap()}catch(e){}; prevShoot(); };
 }catch(e){}

 // ---------- 2. instant fire + press feel + kick on the same frame ----------
 const kick={v:0};
 try{
  const b=document.getElementById('cfire');
  if(b){
   // bigger thumb target, keep it inside the layout
   b.style.touchAction='none';
   b.style.willChange='transform';
   b.style.transition='transform 60ms ease-out, box-shadow 60ms ease-out, filter 60ms ease-out';
   const down=e=>{
    try{
     b.style.transform='scale(0.90)';
     b.style.filter='brightness(1.35)';
     b.style.boxShadow='0 0 22px rgba(255,190,90,.85)';
     kick.v=1;
     try{navigator.vibrate&&navigator.vibrate(9)}catch(_){}
     // fire on the same frame for single-shot weapons
     const W=(typeof WPN!=='undefined')?WPN[cbt.w]:null;
     if(W&&!W.auto&&cbt.cd<=0&&cbt.relT<=0&&cbt.ammo[cbt.w]>0&&cbt.koT<=0){
      cbt.fire=1;cbt.fireQ=1;
      try{shoot()}catch(_){}
      cbt.fireQ=0;
     }
    }catch(_){}
   };
   const up=()=>{ b.style.transform=''; b.style.filter=''; b.style.boxShadow=''; };
   b.addEventListener('pointerdown',down,{passive:true});
   b.addEventListener('pointerup',up,{passive:true});
   b.addEventListener('pointercancel',up,{passive:true});
   b.addEventListener('lostpointercapture',up,{passive:true});
  }
 }catch(e){console.log('lk5 btn',e&&e.message)}

 // ---------- 3. view kick on fire, same frame, separate from the climb ----------
 let kt=0;
 try{
  const prevShoot2=shoot;
  shoot=function(){
   prevShoot2();
   try{
    const W=(typeof WPN!=='undefined')?WPN[cbt.w]:null;
    kt=0.09;kick.v=1;
    camPitch=Math.max(-0.55,Math.min(0.75,camPitch+(W?W.kick:0.02)*0.55));
    cbtShake=Math.max(cbtShake,(W?W.shake:0.01)*1.6);
   }catch(e){}
  };
 }catch(e){}

 // crosshair pulse on fire
 let ch=null;
 function cross(){ if(ch)return ch; ch=document.getElementById('cross')||document.getElementById('ch')||null; return ch }
 function tick(dt){
  if(kt>0){kt-=dt;if(kt<=0)kt=0}
  if(kick.v>0){kick.v-=dt*6;if(kick.v<0)kick.v=0}
 }
 window.__lk5={snap:snap,kick:()=>kick.v,k:()=>kt};

 // ---------- 4. movable HUD (drag any bottom-right button, long press to unlock) ----------
 const HUDKEY='sbc_hud5';
 let edit=false;
 function loadHud(){try{return JSON.parse(localStorage.getItem(HUDKEY)||'{}')}catch(e){return {}}}
 function saveHud(o){try{localStorage.setItem(HUDKEY,JSON.stringify(o))}catch(e){}}
 const pos=loadHud();
 function applyHud(){
  for(const id in pos){const el=document.getElementById(id);if(!el)continue;
   el.style.position='fixed';el.style.left=pos[id][0]+'px';el.style.top=pos[id][1]+'px';
   el.style.right='auto';el.style.bottom='auto';el.style.margin='0'}
 }
 applyHud();
 function makeDraggable(el){
  if(!el||el.__lk5d)return;el.__lk5d=1;
  let sx=0,sy=0,ox=0,oy=0,dragging=false,lp=null;
  el.addEventListener('pointerdown',e=>{
   if(!edit)return;
   dragging=true;try{el.setPointerCapture&&el.setPointerCapture(e.pointerId)}catch(err){}
   const r=el.getBoundingClientRect();ox=r.left;oy=r.top;sx=e.clientX;sy=e.clientY;
   e.preventDefault();e.stopPropagation();
  },true);
  el.addEventListener('pointermove',e=>{
   if(!edit||!dragging)return;
   const nx=Math.max(0,Math.min(innerWidth-40,ox+(e.clientX-sx)));
   const ny=Math.max(0,Math.min(innerHeight-40,oy+(e.clientY-sy)));
   el.style.position='fixed';el.style.left=nx+'px';el.style.top=ny+'px';el.style.right='auto';el.style.bottom='auto';el.style.margin='0';
   pos[el.id]=[nx,ny];
   e.preventDefault();e.stopPropagation();
  },true);
  const end=e=>{ if(dragging){dragging=false;saveHud(pos);e.preventDefault();e.stopPropagation()} };
  el.addEventListener('pointerup',end,true);el.addEventListener('pointercancel',end,true);
 }
 const IDS=['cfire','caim','crel','czoom','cbr'];
 IDS.forEach(id=>makeDraggable(document.getElementById(id)));
 // toggle: long press on the FIRE button with two fingers is awkward; use the existing CODE row button "PAD"
 function setEdit(v){
  edit=v;
  const b=document.getElementById('cfire');
  if(b){b.style.outline=v?'2px dashed rgba(255,220,120,.95)':'';
        b.style.outlineOffset=v?'4px':''}
  try{toastMsg(v?'HUD edit: drag the buttons. Tap PAD again to save.':'HUD saved',1600)}catch(e){}
 }
 window.__lk5hud={toggle:()=>setEdit(!edit),reset:()=>{for(const id in pos)delete pos[id];saveHud(pos);location.reload()},edit:()=>edit};
 // hook the PAD button in the left menu if it exists
 try{
  const pads=[...document.querySelectorAll('div,button')].filter(d=>d.textContent&&d.textContent.trim()==='PAD'&&d.children.length===0);
  if(pads[0])pads[0].addEventListener('click',()=>setEdit(!edit));
 }catch(e){}

 // frame loop for the timers
 let lastT=performance.now();
 function loop(){const t=performance.now();const dt=Math.min(0.05,(t-lastT)/1000);lastT=t;try{tick(dt)}catch(e){}requestAnimationFrame(loop)}
 requestAnimationFrame(loop);
 }catch(e){console.log('lk5 fatal',e&&e.message)}
})();
