// ===== look9: spatial audio, all synthesised in the browser, no files =====
// Positional sources for cars, police sirens and enemy gunshots; surface-driven
// footsteps for the player. Sources are pooled and capped so a busy street cannot
// pile up panners on a phone.
(function(){
  const S = { ok: 0, err: null, steps: 0, shots: 0, engines: 0, surf: '-', pool: 0, ctx: '' };
  window.__lk9 = S;
  try{
    const L = new THREE.AudioListener();
    cam.add(L);
    const ctx = L.context;
    S.ctx = ctx.state;
    const resume = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
    window.addEventListener('pointerdown', resume, { passive: true });
    window.addEventListener('touchstart', resume, { passive: true });

    const RATE = ctx.sampleRate;
    function buf(dur, fn){
      const n = Math.floor(RATE * dur);
      const b = ctx.createBuffer(1, n, RATE);
      fn(b.getChannelData(0), n);
      return b;
    }
    const rnd = () => Math.random() * 2 - 1;

    // ---- engine: low rumble, loopable
    const engBuf = buf(1.2, (d, n) => {
      let ph = 0, lp = 0;
      for (let i = 0; i < n; i++){
        const t = i / RATE;
        ph += 2 * Math.PI * (46 + 5 * Math.sin(t * 3.0)) / RATE;
        let v = Math.sin(ph) * 0.55 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3.02) * 0.1;
        lp = lp * 0.86 + rnd() * 0.14;
        v += lp * 0.35;
        const fade = Math.min(1, i / 400, (n - i) / 400);
        d[i] = v * 0.5 * fade;
      }
    });
    // ---- police siren: two tone sweep, loopable
    const sirBuf = buf(2.0, (d, n) => {
      let ph = 0;
      for (let i = 0; i < n; i++){
        const t = i / RATE;
        const f = 700 + 320 * Math.sin(2 * Math.PI * t * 0.5);
        ph += 2 * Math.PI * f / RATE;
        const v = Math.sin(ph) * 0.45 + Math.sin(ph * 2) * 0.12;
        const fade = Math.min(1, i / 600, (n - i) / 600);
        d[i] = v * fade;
      }
    });
    // ---- gunshot: crack + body + tail
    const shotBuf = buf(0.5, (d, n) => {
      let lp = 0;
      for (let i = 0; i < n; i++){
        const t = i / RATE;
        const env = Math.exp(-t * 26);
        lp = lp * 0.72 + rnd() * 0.28;
        const crack = rnd() * Math.exp(-t * 180) * 0.9;
        const body = Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 14) * 0.55;
        d[i] = (lp * env * 0.8 + crack + body) * 0.85;
      }
    });
    // ---- footsteps per surface
    function foot(kind){
      return buf(0.2, (d, n) => {
        let lp = 0, hp = 0;
        for (let i = 0; i < n; i++){
          const t = i / RATE;
          const w = rnd();
          if (kind === 'grass'){
            lp = lp * 0.90 + w * 0.10;
            d[i] = lp * Math.exp(-t * 16) * 0.9;
          } else if (kind === 'paving'){
            lp = lp * 0.55 + w * 0.45;
            d[i] = (lp * Math.exp(-t * 55) * 0.7 + Math.sin(2 * Math.PI * 2100 * t) * Math.exp(-t * 70) * 0.25) * 0.75;
          } else if (kind === 'kerb'){
            hp = w - lp; lp = lp * 0.6 + w * 0.4;
            d[i] = (hp * Math.exp(-t * 120) * 0.5 + Math.sin(2 * Math.PI * 1600 * t) * Math.exp(-t * 90) * 0.3) * 0.8;
          } else { // asphalt
            lp = lp * 0.7 + w * 0.3;
            d[i] = (lp * Math.exp(-t * 34) * 0.8 + Math.sin(2 * Math.PI * 130 * t) * Math.exp(-t * 40) * 0.25) * 0.8;
          }
        }
      });
    }
    const stepBuf = { asphalt: foot('asphalt'), paving: foot('paving'), grass: foot('grass'), kerb: foot('kerb') };

    // ---- pools (this is the cap: 5 engines + 4 one-shots, never more)
    function emitter(){
      const o = new THREE.Object3D();
      const p = new THREE.PositionalAudio(L);
      p.setRefDistance(3.5);
      p.setRolloffFactor(1.8);
      p.setDistanceModel('exponential');
      p.setMaxDistance(60);
      o.add(p);
      scene.add(o);
      return { o, p };
    }
    const engPool = [];
    for (let i = 0; i < 5; i++){
      const e = emitter();
      e.p.setLoop(true);
      e.p.setBuffer(engBuf);
      e.on = false;
      engPool.push(e);
    }
    const shotPool = [];
    for (let i = 0; i < 4; i++){
      const e = emitter();
      e.p.setBuffer(shotBuf);
      shotPool.push(e);
    }
    S.pool = engPool.length + shotPool.length;

    function shotAt(x, y, z, vol){
      const slot = shotPool.find(s => !s.p.isPlaying) || shotPool[0];
      slot.o.position.set(x, y, z);
      slot.p.stop();
      slot.p.setBuffer(shotBuf);
      slot.p.setVolume(vol === undefined ? 1 : vol);
      slot.p.play();
      S.shots++;
    }

    // ---- surface under the player, from the ground meshes the world already has
    const rc = new THREE.Raycaster();
    rc.far = 6;
    const down = new THREE.Vector3(0, -1, 0);
    const roadMats = [], paveMats = [];
    try{
      const m7 = (window.__lk2 && __lk2.g && __lk2.g.mats7) || null;
      if (m7){ roadMats.push(m7[4], m7[5]); paveMats.push(m7[6]); }
    }catch(e){}

    let grounds = [], lastScan = -99, scanX = 1e9, scanZ = 1e9;
    function scanGrounds(){
      grounds = [];
      try{
        scene.traverse(o => {
          if (!o.isMesh || !o.geometry || !o.material || o.isSprite) return;
          if (grounds.length > 400) return;
          const g = o.geometry;
          if (!g.boundingBox) g.computeBoundingBox();
          const bb = g.boundingBox;
          if (!bb) return;
          const h = bb.max.y - bb.min.y, w = bb.max.x - bb.min.x, d = bb.max.z - bb.min.z;
          if (h > 4 || w * d < 6) return;
          grounds.push(o);
        });
      }catch(e){}
      S.grounds = grounds.length;
    }
    function maybeScan(){
      const dx = px - scanX, dz = pz - scanZ;
      if (grounds.length < 3 || dx * dx + dz * dz > 900){ scanX = px; scanZ = pz; scanGrounds(); }
    }

    function classify(hit){
      let mat = hit.object && hit.object.material;
      if (Array.isArray(mat) && hit.face) mat = mat[hit.face.materialIndex];
      if (mat){
        if (roadMats.indexOf(mat) >= 0) return 'asphalt';
        if (paveMats.indexOf(mat) >= 0) return 'paving';
        const c = mat.color;
        if (c){
          const r0 = c.r, g0 = c.g, b0 = c.b;
          if (g0 > r0 * 1.12 && g0 > b0 * 1.08) return 'grass';
          if (r0 > 0.62 && g0 > 0.62 && b0 > 0.55) return 'paving';
          if (r0 > 0.75 && g0 > 0.75 && b0 > 0.72) return 'kerb';
        }
      }
      return 'asphalt';
    }

    let surf = 'asphalt', surfT = 0;
    function surfaceAt(x, z, y){
      maybeScan();
      if (!grounds.length) return surf;
      rc.set(new THREE.Vector3(x, y + 1.2, z), down);
      const hits = rc.intersectObjects(grounds, false);
      if (!hits.length) return surf;
      return classify(hits[0]);
    }

    // ---- footsteps driven by the player's own movement
    const stepAudio = new THREE.Audio(L);
    stepAudio.setBuffer(stepBuf.asphalt);
    let lastX = px, lastZ = pz, acc = 0, lastStep = 0;
    function footstep(kind){
      const now = performance.now();
      if (now - lastStep < 160) return;
      lastStep = now;
      try{
        stepAudio.stop();
        stepAudio.setBuffer(stepBuf[kind] || stepBuf.asphalt);
        stepAudio.setVolume(kind === 'grass' ? 0.32 : 0.5);
        stepAudio.play();
        S.steps++;
      }catch(e){}
    }

    // ---- enemy gunfire becomes positional
    try{
      const origEnemyShoot = enemyShoot;
      enemyShoot = function(e, d){
        try{ shotAt(e.x, e.y + 1.2, e.z, 0.9); }catch(err){}
        return origEnemyShoot(e, d);
      };
    }catch(e){}

    // ---- per-frame update
    let t = 0, lastT = performance.now();
    function tick(){
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      t += dt;
      try{
        // footsteps
        const dx = px - lastX, dz = pz - lastZ;
        const moved = Math.hypot(dx, dz);
        lastX = px; lastZ = pz;
        if (!drv && moved > 0.004 && moved < 3){
          acc += moved;
          if (acc > 0.85){
            acc = 0;
            if (t - surfT > 0.3){ surfT = t;  surf = surfaceAt(px, pz, py + jy); S.surf = surf; }
            footstep(surf);
          }
        } else if (drv) acc = 0.85;

        // cars: nearest five get an engine or a siren
        const cars = [];
        try{
          for (const a of agents){ if (a.m && a.m.visible !== false) cars.push({ x: a.m.position.x, z: a.m.position.z, v: a.v || 6, g: a.m.geometry }); }
          for (const c of CARS){ if (c.m) cars.push({ x: c.x, z: c.z, v: 0, g: c.m.geometry }); }
        }catch(e){}
        const cx = px, cz = pz;
        for (const c of cars){ c.d = Math.hypot(c.x - cx, c.z - cz); }
        cars.sort((a, b) => a.d - b.d);
        const near = cars.filter(c => c.d < 55).slice(0, engPool.length);
        for (let i = 0; i < engPool.length; i++){
          const e = engPool[i], c = near[i];
          if (!c){
            if (e.on){ try{ e.p.pause(); }catch(err){} e.on = false; }
            continue;
          }
          const isCop = c.g === CG[1];
          const wantSir = isCop && c.d < 40;
          if (e.buf !== (wantSir ? 'sir' : 'eng')){
            try{
              if (e.on) e.p.stop();
              e.p.setBuffer(wantSir ? sirBuf : engBuf);
              e.buf = wantSir ? 'sir' : 'eng';
              e.on = false;
            }catch(err){}
          }
          e.o.position.set(c.x, 0.65, c.z);
          if (!e.on){ try{ e.p.play(); e.on = true; }catch(err){} }
          try{ e.p.setPlaybackRate(wantSir ? 1 : 0.75 + Math.min(1, c.v / 14) * 0.75); }catch(err){}
        }
        S.engines = near.length;
        S.nearest = cars.length ? +cars[0].d.toFixed(1) : -1;
        S.near0 = near.length ? +near[0].d.toFixed(1) : -1;
        S.ok = 1;
      }catch(e){ S.err = e && e.message; }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    window.__lk9dbg = {
      surfaceAt: (x, z, y) => surfaceAt(x, z, y || 0),
      shotAt: shotAt, scan: scanGrounds, grounds: () => grounds.length,
      nudge: (dx, dz) => { px += dx; pz += dz; },
      foot: (k) => { footstep(k || surf); return S.steps; },
      diag: (x, z) => { maybeScan();
        rc.set(new THREE.Vector3(x, 1.2, z), down);
        const hits = rc.intersectObjects(grounds, false).slice(0, 3).map(h => {
          let m = h.object.material;
          if (Array.isArray(m) && h.face) m = m[h.face.materialIndex];
          return { y: +h.point.y.toFixed(2), mi: h.face ? h.face.materialIndex : -1,
                   col: (m && m.color) ? '#' + m.color.getHexString() : '-',
                   road: roadMats.indexOf(m) >= 0, pave: paveMats.indexOf(m) >= 0 };
        });
        return { cand: grounds.length, hits: hits }; },
      probe: (x, z) => {
        const r2 = new THREE.Raycaster(new THREE.Vector3(x, 6, z), new THREE.Vector3(0, -1, 0));
        const out = { n: scene.children.length, bad: [], hits: [] };
        for (let i = 0; i < scene.children.length; i++){
          const o = scene.children[i];
          if (!o) { out.bad.push([i, 'null']); continue; }
          try{
            const h = r2.intersectObject(o, true);
            if (h.length) out.hits.push([i, o.type, +h[0].point.y.toFixed(2), h[0].object.type,
              Array.isArray(h[0].object.material) ? h[0].object.material.length : 1,
              h[0].face ? h[0].face.materialIndex : -1]);
          }catch(e){ out.bad.push([i, o.type, e.message]); }
        }
        return out;
      },
      kdbg: () => { let n=-1, keys=[]; try{ n=cellsLoaded.size; keys=Array.from(cellsLoaded.keys()).slice(0,6); }catch(e){ return 'ERR '+e.message } return { px: px, pz: pz, k: Math.floor(px/50)+'_'+Math.floor(pz/50), n: n, keys: keys }; },
      counts: () => { let a = 0, c = 0; try{ a = agents.length; }catch(e){} try{ c = CARS.length; }catch(e){} return { agents: a, cars: c, grounds: grounds.length }; },
      stat: () => ({ steps: S.steps, shots: S.shots, engines: S.engines, surf: S.surf, ctx: ctx.state, nearest: S.nearest, near0: S.near0, grounds: S.grounds }),
      pull: () => { let n = 0; try{ for (const a of agents){ if (n >= 3) break; if (a.m && !a.ped){ a.x = px + 4 + n * 3; a.z = pz + 6; a.m.position.set(a.x, 0, a.z); n++; } } }catch(e){} return n; },
      pool: () => engPool.map(e => ({ on: e.on, buf: e.buf, d: e.p ? +e.o.position.distanceTo(cam.position).toFixed(1) : -1 })),
      ft: (ms) => new Promise(res => {
        const ts = []; let last = performance.now(); const end = last + (ms || 5000);
        (function f(){ const t = performance.now(); ts.push(t - last); last = t;
          if (t < end) requestAnimationFrame(f);
          else { ts.shift(); ts.sort((a, b) => a - b);
            const q = p => ts[Math.min(ts.length - 1, Math.floor(p * ts.length))];
            res({ n: ts.length, p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), p99: +q(0.99).toFixed(1), max: +ts[ts.length - 1].toFixed(1), over33: ts.filter(v => v > 33).length }); } })();
      })
    };
  }catch(e){ S.err = e && e.message; }
})();
