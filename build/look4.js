/* ===== LOOK v4: shooting feedback (sound, flash, recoil, hit marker) ===== */
(function(){
 try{
 const Q=new URLSearchParams(location.search);
 if(Q.get('look')==='off')return;

 // ---------- layered gunshot synth ----------
 let NB=null;
 function noiseBuf(a){ if(NB)return NB; const n=a.sampleRate*1.0;const b=a.createBuffer(1,n,a.sampleRate);const d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;NB=b;return b }
 const GUN={
  0:{cr:0.95,cl:2600,bd:0.11,bl:3600,bl2:520,bo:0.10,tl:0.22,tf:1100},  // pistol
  1:{cr:1.00,cl:3000,bd:0.09,bl:5200,bl2:700,bo:0.09,tl:0.26,tf:1300},  // rifle
  2:{cr:1.00,cl:2200,bd:0.18,bl:4200,bl2:380,bo:0.24,tl:0.62,tf:800},   // sniper
  3:{cr:0.85,cl:3200,bd:0.06,bl:5600,bl2:900,bo:0.06,tl:0.16,tf:1500},  // smg
  4:{cr:0.90,cl:1800,bd:0.22,bl:3000,bl2:300,bo:0.28,tl:0.50,tf:700}    // shotgun
 };
 let lastShot=0;
 function shot(k,vol){
  const a=(typeof ac==='function')?ac():null; if(!a)return;
  const now=performance.now(); if(now-lastShot<28)return; lastShot=now;
  const P=GUN[k]||GUN[0]; const v=(vol===undefined?1:vol);
  const t=a.currentTime; const nb=noiseBuf(a); const jit=0.92+Math.random()*0.16;
  // 1. crack (sharp transient)
  {const s=a.createBufferSource();s.buffer=nb;s.playbackRate.value=jit;
   const hp=a.createBiquadFilter();hp.type='highpass';hp.frequency.value=P.cl;
   const g=a.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.9*P.cr*v,t+0.002);
   g.gain.exponentialRampToValueAtTime(0.0001,t+0.045);
   s.connect(hp);hp.connect(g);g.connect(a.destination);s.start(t,Math.random()*0.5,0.09);s.stop(t+0.09)}
  // 2. body (swept lowpass)
  {const s=a.createBufferSource();s.buffer=nb;s.playbackRate.value=jit*0.9;
   const lp=a.createBiquadFilter();lp.type='lowpass';lp.frequency.setValueAtTime(P.bl,t);
   lp.frequency.exponentialRampToValueAtTime(P.bl2,t+P.bd*1.6);lp.Q.value=0.9;
   const g=a.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.75*v,t+0.004);
   g.gain.exponentialRampToValueAtTime(0.0001,t+P.bd*2.2);
   s.connect(lp);lp.connect(g);g.connect(a.destination);s.start(t,Math.random()*0.3,P.bd*2.4);s.stop(t+P.bd*2.4)}
  // 3. low boom
  {const o=a.createOscillator();o.type='sine';o.frequency.setValueAtTime(135*jit,t);
   o.frequency.exponentialRampToValueAtTime(42,t+P.bo);
   const g=a.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(P.bo*3.2*v,t+0.006);
   g.gain.exponentialRampToValueAtTime(0.0001,t+P.bo*1.8);
   o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+P.bo*1.9)}
  // 4. tail / room
  {const s=a.createBufferSource();s.buffer=nb;
   const bp=a.createBiquadFilter();bp.type='bandpass';bp.frequency.value=P.tf;bp.Q.value=0.7;
   const g=a.createGain();g.gain.setValueAtTime(0.0001,t+0.01);g.gain.exponentialRampToValueAtTime(0.22*P.tl*v,t+0.03);
   g.gain.exponentialRampToValueAtTime(0.0001,t+P.tl*2.0);
   s.connect(bp);bp.connect(g);g.connect(a.destination);s.start(t+0.005,Math.random()*0.4,P.tl*2.1);s.stop(t+P.tl*2.1)}
  // 5. mechanical click
  {const o=a.createOscillator();o.type='square';o.frequency.value=2100+Math.random()*400;
   const g=a.createGain();g.gain.setValueAtTime(0.09*v,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+0.05);
   o.connect(g);g.connect(a.destination);o.start(t+0.02);o.stop(t+0.06)}
 }
 try{ gunSnd=function(k,vol){ try{ shot(k,vol) }catch(e){} }; }catch(e){}

 // ---------- screen flash overlay ----------
 let fd=null;
 function flashDom(){ if(fd)return fd; fd=document.createElement('div');fd.id='lk4flash';
  fd.style.cssText='position:fixed;inset:0;z-index:45;pointer-events:none;opacity:0;transition:opacity 90ms ease-out;'
   +'background:radial-gradient(circle at 50% 62%, rgba(255,214,150,.55) 0%, rgba(255,190,120,.18) 26%, rgba(255,170,90,0) 58%);';
  document.body.appendChild(fd); return fd }
 let fT=0;
 function screenFlash(amt){ try{const d=flashDom();d.style.opacity=String(Math.min(0.85,amt));fT=0.07}catch(e){} }

 // ---------- muzzle flash: stronger, with a longer-lived light ----------
 try{
  const oldMF=muzzleFlash;
  muzzleFlash=function(p,big){
   oldMF(p,big);
   try{
    const b=(big||0.7);
    MF.scale.multiplyScalar(1.05);
    MF.userData.t=Math.max(MF.userData.t, Q.get('fire')?0.4:0.075);
    if(MFL){MFL.intensity=4.2;MFL.distance=22}
    screenFlash(0.35);
   }catch(e){}
  };
 }catch(e){}

 // ---------- recoil punch + hit marker ----------
 let rec=0, hitT=0;
 let hm=null;
 function hitDom(){
  if(hm)return hm;
  hm=document.createElement('div');hm.id='lk4hit';
  hm.style.cssText='position:fixed;left:50%;top:50%;width:40px;height:40px;margin:-20px 0 0 -20px;z-index:9999;pointer-events:none;opacity:0;transition:opacity 60ms linear;';
  for(const rot of [45,-45]){
   const b=document.createElement('div');
   b.style.cssText='position:absolute;left:18px;top:2px;width:4px;height:36px;background:#fff;border-radius:2px;'
    +'box-shadow:0 0 4px rgba(0,0,0,.85);transform:rotate('+rot+'deg);';
   hm.appendChild(b);
  }
  document.body.appendChild(hm);return hm }
 function showHit(head){ try{const d=hitDom();d.style.opacity='1';d.style.transform='scale('+(head?1.25:1)+')';hitT=0.22}catch(e){} }

 try{
  const oldShoot=shoot;
  shoot=function(){
   oldShoot();
   try{
    const W=(typeof WPN!=='undefined')?WPN[cbt.w]:null;
    const kick=W?W.kick:0.02;
    rec=Math.min(0.11,rec+kick*2.4+0.012);
    camPitch=Math.max(-0.45,camPitch-kick*0.9);
   }catch(e){}
  };
 }catch(e){}

 try{
  const oldDmg=(typeof dmgNum==='function')?dmgNum:null;
  if(oldDmg) dmgNum=function(p,dmg,head){ oldDmg(p,dmg,head); showHit(!!head) };
 }catch(e){}

 // per-frame: decay flash, recoil, hitmarker
 function step(dt){
  if(fT>0){fT-=dt;if(fT<=0&&fd)fd.style.opacity='0'}
  if(hitT>0){hitT-=dt;if(hitT<=0&&hm){hm.style.opacity='0';hm.style.transform='scale(1)'}}
  rec*=Math.pow(0.0009,dt); if(rec<0.0005)rec=0;
  if(MFL&&MFL.intensity>0.2){MFL.intensity=Math.max(0,MFL.intensity-dt*60)}
 }
 window.__lk4={shot:shot,hit:showHit,step:step,rec:()=>rec,pin:(v)=>{hitT=v?9999:0;if(v)showHit(false)}};
 // hook into the game's frame via rAF-independent timer
 let lastT=performance.now();
 function tick(){const t=performance.now();const dt=Math.min(0.05,(t-lastT)/1000);lastT=t;try{step(dt)}catch(e){}requestAnimationFrame(tick)}
 requestAnimationFrame(tick);
 }catch(e){console.log('lk4 fatal',e&&e.message)}
})();
