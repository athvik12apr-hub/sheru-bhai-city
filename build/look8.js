// ===== look8: Kenney CC0 car bodies (UV + shared colormap texture) =====
// Data comes from cars/ken/data.js (classic script, loaded before this module):
// window.CARBAKE holds quantised meshes, window.CARMAP the shared 12 KB colormap.
(function(){
  const status = { ok: [], swapped: 0, err: null, tex: 0 };
  window.__lk8 = status;
  try{
    if (!window.CARBAKE) { status.err = 'no CARBAKE'; return; }
    const oldArr = CG.map(g => g.uuid);
    const B = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

    const tex = new THREE.TextureLoader().load(window.CARMAP, t => { t.needsUpdate = true; status.tex = 1; });
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;

    const carMat = new THREE.MeshLambertMaterial({ map: tex });

    function build(d){
      const p = new Int16Array(B(d.p).buffer), n = new Int8Array(B(d.n).buffer),
            u = new Uint16Array(B(d.u).buffer), ix = new Uint16Array(B(d.i).buffer);
      const P = new Float32Array(p.length); for (let i = 0; i < p.length; i++) P[i] = p[i] / 1000;
      const N = new Float32Array(n.length); for (let i = 0; i < n.length; i++) N[i] = n[i] / 127;
      const U = new Float32Array(u.length); for (let i = 0; i < u.length; i++) U[i] = u[i] / 65535;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      g.computeBoundingBox(); g.computeBoundingSphere();
      return g;
    }

    const geos = {};
    for (const k in window.CARBAKE) geos[+k] = build(window.CARBAKE[k]);

    // 8 body types so street traffic stays mixed
    for (const k in geos) { CG[+k] = geos[k]; status.ok.push(+k); }

    scene.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      const i = oldArr.indexOf(o.geometry.uuid);
      if (i >= 0 && geos[i]) { o.geometry = geos[i]; o.material = carMat; status.swapped++; }
    });
    status.ready = 1;
  }catch(e){ status.err = e && e.message; }
})();
