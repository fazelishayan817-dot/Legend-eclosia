'use strict';
/* ============================================================
   ÉCLOSIA HD-2D : rendu 3D de tout le monde ouvert (Three.js r128)
   - chaque carte du jeu (villes, routes, grottes, intérieurs, grand continent) est
     reconstruite en 3D : sol en tuiles, blocs en relief, arbres, bâtiments, eau animée
   - joueur et PNJ en billboards (mêmes dessins que la 2D) avec ombres réelles
   - cycle jour/nuit, météo, lampadaires, post-traitement (profondeur de champ, lueur)
   - en cas de souci, retour automatique au rendu 2D d'origine
   ============================================================ */
(function () {
  const T = window.THREE;
  const H3 = window.H3D = { mode: 2, ok: false, failed: false, err: null, battle3D: false };   // 0 = 2D, 1 = 3D, 2 = 3D + effets
  try { const v = localStorage.getItem('eclosia_hd3d'); if (v != null) H3.mode = +v; } catch (e) { }
  // qualité : basse (téléphones modestes), moyenne, haute
  const QUALITY = {
    basse:   { ground: 1, props: 0, smoke: 0, birds: 0, glow: 1, cloud: 0, ratio: 1, shadow: 1024 },
    moyenne: { ground: 1, props: 1, smoke: 1, birds: 1, glow: 1, cloud: 1, ratio: 1.35, shadow: 1536 },
    haute:   { ground: 1, props: 1, smoke: 1, birds: 1, glow: 1, cloud: 1, ratio: 1.75, shadow: 2048 },
  };
  H3.quality = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent || '') ? 'moyenne' : 'haute';
  try { const q = localStorage.getItem('eclosia_q3d'); if (QUALITY[q]) H3.quality = q; } catch (e) { }
  const Q = () => QUALITY[H3.quality] || QUALITY.haute;
  H3.setQuality = q => { if (!QUALITY[q]) return; H3.quality = q; try { localStorage.setItem('eclosia_q3d', q); } catch (e) { } H3.rebuild = true; if (typeof H3._resize === 'function') H3._resize(); };
  if (!T) { H3.failed = true; H3.err = 'Three.js absent'; return; }

  const lerp = (a, b, k) => a + (b - a) * k;
  const h2r = h => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  const mix = (a, b, k) => { const A = h2r(a), B = h2r(b); return [lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)]; };
  // matériau standard + découpe en pointillés devant le joueur (bâtiments hauts) + ombres des nuages
  const CUT = { uCutP: { value: new T.Vector3(0, -99, 0) }, uCutA: { value: 1 }, uCutOn: { value: 0 }, uCloud: { value: 0 }, uCT: { value: 0 } };
  function patchStd(sh) {
    Object.assign(sh.uniforms, CUT);
    sh.vertexShader = 'varying vec3 vWp; varying vec4 vCp;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
      wq = instanceMatrix * wq;
      #endif
      vWp = (modelMatrix * wq).xyz; vCp = gl_Position;`);
    sh.fragmentShader = 'uniform vec3 uCutP; uniform float uCutA, uCutOn, uCloud, uCT; varying vec3 vWp; varying vec4 vCp;\nfloat cHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }\nfloat cN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(cHash(i), cHash(i+vec2(1,0)), f.x), mix(cHash(i+vec2(0,1)), cHash(i+vec2(1,1)), f.x), f.y); }\n' +
      sh.fragmentShader.replace('void main() {', `void main() {
        if (uCutOn > 0.5 && vWp.y > 0.32) {
          vec2 d = vCp.xy / vCp.w - uCutP.xy; d.x *= uCutA; float r = length(d * vec2(1.0, 0.62));
          float k = smoothstep(0.30, 0.17, r) * step(vCp.z / vCp.w, uCutP.z - 0.002);
          vec2 q = mod(floor(gl_FragCoord.xy), 4.0); float bay = fract(q.x * 0.5 + q.y * 0.25 + q.x * q.y * 0.0625 + 0.03);
          if (k > 0.0 && bay < k * 0.82) discard;
        }`).replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uCloud > 0.0) { float cl = cN(vWp.xz * 0.045 + vec2(uCT * 0.012, uCT * 0.007)) * 0.7 + cN(vWp.xz * 0.11 + vec2(uCT * 0.02, 0.0)) * 0.3; gl_FragColor.rgb *= 1.0 - uCloud * smoothstep(0.5, 0.72, cl); }`);
  }
  const std = o => { const m = new T.MeshStandardMaterial(o); m.onBeforeCompile = patchStd; return m; };
  function ctex(c, pixel) {
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding;
    if (pixel) { t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false; }
    else { t.anisotropy = 4; }
    return t;
  }

  /* ---------- Moteur ---------- */
  let R = null, scene, camera, glc, post, sun, hemi, amb, look, slots = [], lampLights = [], halo;
  let world = null;   // carte courante en 3D
  let BLOB_G = null, BLOB_M = null;
  let life = null, lastT = 0, envK = { night: 0, rain: 0, fog: 0, snow: 0, pollen: 0 };
  const CELLW = 40, CELLH = 48, NSLOT = 32, CHAR = 1.25, LEAN = Math.PI / 4;   // LEAN : inclinaison des personnages (45°)   // CHAR : taille des personnages par rapport aux cases (façon HD-2D)
  function init() {
    const screen = document.getElementById('screen'), cv = document.getElementById('cv'); if (!screen || !cv) return false;
    glc = document.createElement('canvas'); glc.id = 'gl3d';
    glc.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:0';
    screen.insertBefore(glc, cv); cv.style.position = 'relative'; cv.style.zIndex = '1';
    R = new T.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: 'high-performance' });
    R.outputEncoding = T.sRGBEncoding; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene(); scene.background = new T.Color('#9fd0f0'); scene.fog = new T.FogExp2('#9fd0f0', 0.01);
    camera = new T.PerspectiveCamera(36, 1.5, 0.1, 300); look = new T.Vector3();
    amb = new T.AmbientLight('#8090b0', 0.12); hemi = new T.HemisphereLight('#cfe8ff', '#6a7a4a', 0.55);
    sun = new T.DirectionalLight('#fff3dc', 1.35); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 }); sun.shadow.camera.updateProjectionMatrix();
    scene.add(amb, hemi, sun, sun.target);
    for (let i = 0; i < 6; i++) { const L = new T.PointLight('#ffc878', 0, 6, 2); scene.add(L); lampLights.push(L); }
    // personnages : une petite toile par emplacement, dessinée à la résolution d'origine des sprites
    // (hero_ow.png, npc_atlas.png, nova_ow.png…, 1 pixel du sprite = 1 pixel de texture), redessinée seulement quand l'image change
    slots.blobs = [];
    const bc = mkCanvas(32, 32), bx = bc.getContext('2d'), gr = bx.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); bx.fillStyle = gr; bx.fillRect(0, 0, 32, 32);
    BLOB_G = new T.PlaneGeometry(0.85, 0.5); BLOB_G.rotateX(-Math.PI / 2); BLOB_M = new T.MeshBasicMaterial({ map: ctex(bc), transparent: true, depthWrite: false });
    const pg = new T.PlaneGeometry(CELLW / 16 * CHAR, CELLH / 16 * CHAR);
    for (let i = 0; i < NSLOT; i++) {
      const cv = mkCanvas(CELLW * 4, CELLH * 4), tx = new T.CanvasTexture(cv); tx.encoding = T.sRGBEncoding; tx.generateMipmaps = false; tx.minFilter = T.LinearFilter; tx.magFilter = T.NearestFilter;
      const mat = std({ map: tx, transparent: true, alphaTest: 0.3, roughness: 0.9 });
      // personnage incliné vers l'arrière (façon HD-2D), mais profondeur calculée comme s'il était debout :
      // il reste devant le mur ou le meuble situé derrière lui, au lieu d'y enfoncer la tête
      const uni = { uFoot: { value: new T.Vector3() }, uBack: { value: new T.Vector2(0, -1) }, uLean: { value: LEAN } };
      mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, uni);
        sh.vertexShader = 'uniform vec3 uFoot; uniform vec2 uBack; uniform float uLean;\n' + sh.vertexShader.replace('#include <project_vertex>', `
          vec4 wv = modelMatrix * vec4(transformed, 1.0);
          float hh = wv.y - uFoot.y;   // sans borne : le plan est un seul quadrilatère, tout doit pivoter autour des pieds
          vec3 tw = vec3(wv.x + uBack.x * hh * sin(uLean), uFoot.y + hh * cos(uLean), wv.z + uBack.y * hh * sin(uLean));
          vec4 mvPosition = viewMatrix * vec4(tw, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vec4 cvz = projectionMatrix * viewMatrix * wv;
          gl_Position.z = cvz.z / cvz.w * gl_Position.w;`); };
      const m = new T.Mesh(pg, mat); m.castShadow = false;   // l'ombre ronde (blob) suffit : l'ombre portée d'un sprite plat tombait une demi-case devant les pieds
      m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tx, alphaTest: 0.5 });
      m.position.y = (CELLH / 32 - 6 / 16) * CHAR;
      const piv = new T.Group(); piv.add(m); piv.visible = false; scene.add(piv);
      piv.userData = { cv, ctx: cv.getContext('2d'), tx, mesh: m, sig: '', uni }; slots.push(piv);
      const bl = new T.Mesh(BLOB_G, BLOB_M); bl.visible = false; scene.add(bl); slots.blobs.push(bl);
    }
    halo = new T.Mesh(new T.RingGeometry(0.34, 0.47, 40), new T.MeshBasicMaterial({ color: '#fff8e0', transparent: true, depthWrite: false, toneMapped: false })); halo.rotation.x = -Math.PI / 2; scene.add(halo);
    buildWeather(); post = makePost(); try { life = H3._life = makeLife(); } catch (e) { console.warn('vie', e); }
    new ResizeObserver(resize).observe(screen); resize();
    H3.ok = true; return true;
  }
  H3._resize = () => resize();
  function resize() {
    if (!R) return; const s = document.getElementById('screen'), w = s.clientWidth || 240, h = s.clientHeight || 160;
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q().ratio)); if (sun && sun.shadow.mapSize.x !== Q().shadow) { sun.shadow.mapSize.set(Q().shadow, Q().shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } R.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.resize(w, h);
  }

  /* ---------- Eau ---------- */
  const WU = { uT: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 } };
  const WATER = new T.ShaderMaterial({
    uniforms: WU, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aEdge; varying vec3 vW; varying vec2 vUv; varying vec4 vE; void main(){ vec4 p = vec4(position,1.0);
      vUv = position.xz + 0.5; vE = aEdge;
      #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      #endif
      vec4 w = modelMatrix * p; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uT, uNight, uRain; varying vec3 vW; varying vec2 vUv; varying vec4 vE;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float w = sin(vW.x*3.1+uT*1.3)*sin(vW.z*2.7-uT*1.1) + 0.5*sin((vW.x+vW.z)*5.3+uT*2.2);
        float rip = n2(vW.xz*2.2 + vec2(uT*0.35, uT*0.22)) + 0.5*n2(vW.xz*5.0 - vec2(uT*0.5, 0.0));
        // eau profonde : plus sombre au centre, turquoise près des rives
        float shore = max(max(vE.x*(1.0-vUv.y), vE.z*vUv.y), max(vE.y*vUv.x, vE.w*(1.0-vUv.x)));
        vec3 deep = vec3(0.04,0.17,0.3), shal = vec3(0.12,0.45,0.52);
        vec3 c = mix(deep, shal, clamp(shore*0.9 + 0.12*w, 0.0, 1.0));
        // reflet du ciel selon l'angle de vue (Fresnel)
        vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vec3(0.12*cos(vW.x*3.1+uT*1.3)+0.25*(rip-0.75), 1.0, 0.12*sin(vW.z*2.7-uT*1.1)));
        float fr = 0.08 + 0.92*pow(1.0 - max(dot(V, N), 0.0), 4.0);
        vec3 sky = mix(vec3(0.62,0.78,0.92), vec3(0.08,0.1,0.22), uNight);
        c = mix(c, sky, clamp(fr*0.9, 0.0, 0.5));
        float sp = pow(max(dot(reflect(-V, N), normalize(vec3(-0.4,0.8,0.45))), 0.0), 60.0) * (1.0-uNight);
        c += sp*0.9;
        // écume le long des quais et des berges
        float fe = 0.0;
        if (vE.x > 0.5) fe = max(fe, smoothstep(0.78, 1.0, 1.0-vUv.y));
        if (vE.z > 0.5) fe = max(fe, smoothstep(0.78, 1.0, vUv.y));
        if (vE.y > 0.5) fe = max(fe, smoothstep(0.78, 1.0, vUv.x));
        if (vE.w > 0.5) fe = max(fe, smoothstep(0.78, 1.0, 1.0-vUv.x));
        fe *= smoothstep(0.35, 0.8, n2(vW.xz*7.0 + vec2(uT*0.6, -uT*0.4)) + 0.3*sin(uT*2.0 + vW.x*4.0));
        c = mix(c, vec3(0.92,0.96,0.98), fe*0.85);
        float a = 0.88 + 0.08*fr + fe*0.1;
        if (uRain > 0.01) { vec2 cl = floor(vW.xz*1.5); float ph = fract(uT*0.9 + h(cl)); float d = length(fract(vW.xz*1.5)-0.5); c += smoothstep(0.04,0.0,abs(d-ph*0.45))*(1.0-ph)*uRain*0.5; }
        gl_FragColor = vec4(c * mix(1.0, 0.45, uNight), clamp(a, 0.0, 0.95)); }`,
  });

  /* ---------- Construction d'une carte en 3D ---------- */
  const CH = 16;
  const BLOCK_H = { w: 1.35, W: 1.35, 9: 1.35, '@': 1.35, K: 0.82, Z: 1.5, X: 0.8, U: 0.42, I: 1.3, y: 1.4, R: 0.95, r: 0.42, F: 0.5, b: 0.62, S: 0.55, c: 0.72, C: 0.75, B: 1.2, t: 0.56, p: 0.6, G: 0.9, V: 0.9 };
  const VSCALE = { house: 1.42, home: 1.42, res: 1.42, center: 1.35, shop: 1.35, lab: 1.35, gym: 1.3, league: 1.3, office: 1.7, mall: 1.25, factory: 1.2, casino: 1.2 };
  const SKIP_BLOCK = new Set(['T', 'x', 'D', '~', 'L']);
  function instanced(geo, mat, items, cast = true, recv = true) {
    const m = new T.InstancedMesh(geo, mat, Math.max(1, items.length)); m.count = items.length; const O = new T.Object3D();
    items.forEach((it, i) => { O.position.set(it[0], it[1], it[2]); O.rotation.set(0, it[3] || 0, 0); const s = it[4] || 1; O.scale.set(s * (it[5] || 1), s * (it[6] || 1), s * (it[7] || 1)); O.updateMatrix(); m.setMatrixAt(i, O.matrix); });
    m.instanceMatrix.needsUpdate = true; m.castShadow = cast; m.receiveShadow = recv; return m;
  }
  const MAT_CACHE = {};
  function blockMats(ch, pal) {
    const k = pal + '|' + ch; if (MAT_CACHE[k]) return MAT_CACHE[k];
    const top = ctex(tileHD(ch, pal, 0, 0)), side = std({ map: top, color: '#b8b0a8', roughness: 0.9 }), tm = std({ map: top, roughness: 0.85 });
    return (MAT_CACHE[k] = [side, side, tm, side, side, side]);
  }
  function leafCanvas(P, snow) {
    // feuillage : des centaines de petites feuilles rondes, ombres et reflets
    const c = mkCanvas(64, 64), x = c.getContext('2d'), r = rng(7); x.fillStyle = dhex(P.tr, 0.12); x.fillRect(0, 0, 64, 64);
    const cols = [dhex(P.tr, 0.25), P.tr2, P.tr, P.tr3, lhex(P.tr, 0.12), P.tr2];
    for (let i = 0; i < 900; i++) {
      const px = r() * 64, py = r() * 64, rr = 1.2 + r() * 2.2, a = r() * 3.14;
      x.fillStyle = cols[Math.floor(r() * cols.length)];
      for (const [ox, oy] of [[0, 0], [64, 0], [-64, 0], [0, 64], [0, -64]]) { x.beginPath(); x.ellipse(px + ox, py + oy, rr, rr * 0.6, a, 0, 7); x.fill(); }
    }
    x.fillStyle = 'rgba(255,255,230,.18)'; for (let i = 0; i < 120; i++) x.fillRect(Math.floor(r() * 64), Math.floor(r() * 64), 1, 1);
    if (snow) { for (let i = 0; i < 160; i++) { x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(r() * 64, r() * 28, 2 + r() * 2, 1.2, 0, 0, 7); x.fill(); } }
    return c;
  }
  // touffe d'herbe haute dessinée comme la tuile 2D (mêmes brins courbes), sur fond transparent
  function bladeCanvas(P) {
    const c = mkCanvas(64, 40), x = c.getContext('2d'), r = rng(9);
    x.scale(2, 2); x.lineCap = 'round';
    for (let q = 0; q < 4; q++) {
      const bx = 4 + q * 8 + r() * 2, by = 16 + r() * 2;
      for (let k = -2; k <= 2; k++) {
        x.strokeStyle = k === 0 ? lhex(P.tg, 0.25) : (k < 0 ? P.tg : P.tg2); x.lineWidth = 2.2;
        x.beginPath(); x.moveTo(bx + k * 1.6, by + 4); x.quadraticCurveTo(bx + k * 2.6, by - 4, bx + k * 3.2, by - 12 + Math.abs(k) * 1.5); x.stroke();
      }
    }
    return c;
  }
  function chunkGround(m, cx, cy) {
    const S = 2, c = mkCanvas(CH * TS * S, CH * TS * S), x = c.getContext('2d');
    x.scale(S, S); x.translate(-cx * CH * TS, -cy * CH * TS);
    const x0 = cx * CH, y0 = cy * CH, x1 = Math.min(m.w, x0 + CH), y1 = Math.min(m.h, y0 + CH);
    const base = m.kind === 'int' ? null : '.';
    for (let y = y0; y < y1; y++) for (let xx = x0; xx < x1; xx++) {
      let ch = m.t[y][xx]; if ((ch === 'T' || ch === 'L' || ch === 'R' || ch === 'r' || ch === 'b') && base) ch = base;
      x.drawImage(tileHD(ch, m.palAt ? m.palAt(xx, y) : m.pal, hashStr(xx + ',' + y) % 4, 0), xx * TS, y * TS, TS, TS);
      if (m.kind === 'town' && Q().ground) try { townGround(x, m, xx, y, m.t[y][xx]); } catch (e) { }
    }
    if (m.kind !== 'int' && typeof softenEdges === 'function') { try {
      if (m.palAt) { for (let y = y0; y < y1; y++) for (let xx = x0; xx < x1; xx++) softenEdges(x, m, getPal(m.palAt(xx, y)), xx, y, xx + 1, y + 1); }
      else softenEdges(x, m, getPal(m.pal), x0, y0, x1, y1); } catch (e) { } }
    return c;
  }
  /* ---------- Sol des villes : pavés, dalles ou asphalte, bordures, gazon tondu, herbe usée ---------- */
  const isPaved = c => c === ',' || c === 'D' || c === 'x';
  function townStyle(m) { return ['pave', 'dalle', 'pave', 'beton'][hashStr(m.id + ':sol') % 4]; }
  function isAvenue(m, x, y) { const A = m.avenues; if (!A) return false; return (A.rows.includes(y) && (x >= 26 || y > 21)) || (A.cols.includes(x) && (y >= 20 || x >= 28)); }
  function townGround(x, m, tx, ty, c) {
    const X = tx * TS, Y = ty * TS, r = rng(hashStr(m.id + tx + ',' + ty + 'sol')), at = (dx, dy) => { const row = m.t[ty + dy]; return row ? row[tx + dx] : undefined; };
    if (c === ',' ) {
      if (isAvenue(m, tx, ty)) {   // asphalte grenu, marquage au milieu de l'avenue
        x.fillStyle = '#5c5e64'; x.fillRect(X, Y, TS, TS);
        for (let i = 0; i < 26; i++) { x.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.1)'; x.fillRect(X + r() * TS, Y + r() * TS, 0.6, 0.6); }
        const A = m.avenues, hz = A.rows.includes(ty) && A.rows.includes(ty + 1), vt = A.cols.includes(tx) && A.cols.includes(tx + 1);
        x.fillStyle = 'rgba(240,236,220,.8)';
        if (hz && !A.cols.includes(tx)) { if (tx % 2) x.fillRect(X + 2, Y + TS - 0.6, TS - 4, 1.2); }
        else if (vt && !A.rows.includes(ty)) { if (ty % 2) x.fillRect(X + TS - 0.6, Y + 2, 1.2, TS - 4); }
      } else {
        const st = townStyle(m);
        const base = st === 'dalle' ? [196, 188, 172] : st === 'beton' ? [186, 186, 182] : [178, 162, 142];
        x.fillStyle = `rgb(${base})`; x.fillRect(X, Y, TS, TS);
        const n = st === 'pave' ? 4 : 2, sz = TS / n;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const off = st === 'pave' && j % 2 ? sz / 2 : 0, v = (r() - 0.5) * 26;
          x.fillStyle = `rgb(${base.map(b => Math.round(b + v))})`; x.fillRect(X + i * sz + off + 0.4, Y + j * sz + 0.4, sz - 0.8, sz - 0.8);
          if (off && i === n - 1) x.fillRect(X + 0.4, Y + j * sz + 0.4, off - 0.8, sz - 0.8);
          x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(X + i * sz + off + 0.4, Y + j * sz + 0.4, sz - 0.8, 0.5);
        }
        for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(60,50,40,.08)'; x.beginPath(); x.arc(X + r() * TS, Y + r() * TS, 1 + r() * 2.5, 0, 7); x.fill(); }
      }
      // bordure de trottoir côté herbe
      x.fillStyle = '#d8d4cc';
      const g = d => { const cc = at(...d); return cc !== undefined && !isPaved(cc) && cc !== '=' && cc !== '~' && cc !== 'S' && cc !== 'L'; };
      if (g([0, -1])) x.fillRect(X, Y, TS, 1.3); if (g([0, 1])) x.fillRect(X, Y + TS - 1.3, TS, 1.3);
      if (g([-1, 0])) x.fillRect(X, Y, 1.3, TS); if (g([1, 0])) x.fillRect(X + TS - 1.3, Y, 1.3, TS);
    } else if (c === '.' || c === 'T' || c === 'f' || c === 'L') {
      // gazon tondu : bandes alternées
      x.fillStyle = (Math.floor(tx / 2) % 2) ? 'rgba(255,255,255,.06)' : 'rgba(0,40,0,.05)'; x.fillRect(X, Y, TS, TS);
      // herbe usée le long des chemins (piétinée)
      const near = [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(d => isPaved(at(...d) || ''));
      for (const [dx, dy] of near) if (r() < 0.55) {
        const gx = X + TS / 2 + dx * TS * 0.42, gy = Y + TS / 2 + dy * TS * 0.42, gr = x.createRadialGradient(gx, gy, 0, gx, gy, TS * 0.45);
        gr.addColorStop(0, 'rgba(150,128,92,.42)'); gr.addColorStop(1, 'rgba(150,128,92,0)'); x.fillStyle = gr; x.fillRect(X, Y, TS, TS);
      }
    }
  }
  // relief doux : herbe un peu bombée, chemins plats, eau en creux (2 sommets par case)
  const TH = { '~': -0.3, ',': 0, '=': 0, 's': 0.0, 'D': 0, 'x': 0 };
  // collines douces dans la nature, jamais près d'un chemin, d'une maison ou de l'eau
  const HILLY = new Set(['.', '"', 'T', 'b', 'r', 'R', 'f', 's']);
  function hillAt(m, x, y) {
    if (m.kind === 'int' || m.env === 'sacred') return 0;
    for (let r = 1; r <= 2; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const row = m.t[y + dy], c = row && row[x + dx]; if (c == null) continue;
      if (!HILLY.has(c)) return r === 1 ? 0 : 0.45 * hillN(m, x, y);
    }
    return hillN(m, x, y);
  }
  const hillN = (m, x, y) => 0.24 * Math.max(0, hn3(x * 0.13, 0, y * 0.13, m.w * 31 + m.h) - 0.3) / 0.7;
  function tileH(m, x, y) { if (m.kind === 'int') return 0; x = Math.max(0, Math.min(m.w - 1, x)); y = Math.max(0, Math.min(m.h - 1, y)); const c = m.t[y][x]; return c in TH ? TH[c] : 0.035 + hillAt(m, x, y); }
  H3.groundAt = (x, y) => (RT.map ? Math.max(0, tileH(RT.map, Math.round(x), Math.round(y))) : 0);
  function reliefGeometry(m, x0, y0, cw, chh) {
    const g = new T.PlaneGeometry(cw, chh, cw * 2, chh * 2); g.rotateX(-Math.PI / 2); g.translate(x0 + cw / 2 - 0.5, 0, y0 + chh / 2 - 0.5);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Z = p.getZ(i), fx = X + 0.5, fz = Z + 0.5;
      const onX = Math.abs(fx - Math.round(fx)) < 1e-3, onZ = Math.abs(fz - Math.round(fz)) < 1e-3;
      const xs = onX ? [Math.round(fx) - 1, Math.round(fx)] : [Math.floor(fx)], zs = onZ ? [Math.round(fz) - 1, Math.round(fz)] : [Math.floor(fz)];
      let h = 0, n = 0, lo = 0; for (const a of xs) for (const b of zs) { const v = tileH(m, a, b); h += v; n++; lo = Math.min(lo, v); }
      p.setY(i, lo < -0.1 && (onX || onZ) ? (h / n + lo) / 2 : h / n);
    }
    g.computeVertexNormals(); return g;
  }
  function plankCanvas(base, carve) {
    const c = mkCanvas(64, 32), x = c.getContext('2d'), r = rng(31); x.fillStyle = base; x.fillRect(0, 0, 64, 32);
    for (let y = 0; y < 32; y += 8) { x.fillStyle = dhex(base, 0.18); x.fillRect(0, y + 7, 64, 1); x.fillStyle = lhex(base, 0.1); x.fillRect(0, y, 64, 1); }
    for (let i = 0; i < 40; i++) { x.fillStyle = dhex(base, 0.08 + r() * 0.1); x.fillRect(Math.floor(r() * 64), Math.floor(r() * 32), 3 + Math.floor(r() * 6), 1); }
    if (carve) { x.fillStyle = 'rgba(60,35,15,.75)'; [[10, 9, 44], [10, 15, 36], [10, 21, 40]].forEach(([a, b, w]) => x.fillRect(a, b, w, 2)); x.strokeStyle = dhex(base, 0.35); x.lineWidth = 2; x.strokeRect(1, 1, 62, 30); }
    return c;
  }
  function runnerCanvas() { const c = mkCanvas(64, 16), x = c.getContext('2d'); x.fillStyle = '#e8dcc8'; x.fillRect(0, 0, 64, 16); x.fillStyle = '#a84a3a'; x.fillRect(0, 2, 64, 2); x.fillRect(0, 12, 64, 2); for (let i = 2; i < 64; i += 6) x.fillRect(i, 7, 3, 2); return c; }
  function rugCanvas() { const c = mkCanvas(128, 96), x = c.getContext('2d'), cols = [['#8a3a3a', '#d8b878'], ['#3a5a8a', '#e0d0a8'], ['#4a6a3a', '#e8d8b0']][Math.floor(Math.random() * 3)];
    x.fillStyle = cols[0]; x.fillRect(4, 4, 120, 88); x.strokeStyle = cols[1]; x.lineWidth = 4; x.strokeRect(12, 12, 104, 72); x.lineWidth = 2; x.strokeRect(20, 20, 88, 56);
    x.fillStyle = cols[1]; x.beginPath(); x.moveTo(64, 30); x.lineTo(84, 48); x.lineTo(64, 66); x.lineTo(44, 48); x.closePath(); x.fill();
    x.fillStyle = cols[0]; x.beginPath(); x.arc(64, 48, 7, 0, 7); x.fill();
    x.strokeStyle = cols[1]; x.lineWidth = 1; for (let i = 6; i < 122; i += 3) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 4); x.moveTo(i, 92); x.lineTo(i, 96); x.stroke(); } return c; }
  function propMats(W) {
    if (W.res.props) return W.res.props;
    const bk = mkCanvas(64, 64), bx = bk.getContext('2d'), r = rng(5), cols = ['#c4553e', '#4a8fe0', '#58b35a', '#e9c43a', '#a35cc6', '#e8e0d0', '#3a6a8a'];
    bx.fillStyle = '#4a3020'; bx.fillRect(0, 0, 64, 64);
    for (const sy of [4, 24, 44]) { let xx = 3; while (xx < 60) { const w = 3 + Math.floor(r() * 4), h = 12 + Math.floor(r() * 6); bx.fillStyle = cols[Math.floor(r() * cols.length)]; bx.fillRect(xx, sy + 18 - h, w, h); bx.fillStyle = 'rgba(255,255,255,.25)'; bx.fillRect(xx, sy + 18 - h + 3, w, 1); xx += w + 1; } bx.fillStyle = '#6a4a30'; bx.fillRect(0, sy + 18, 64, 2); }
    const sc = mkCanvas(32, 32), sx = sc.getContext('2d'), gsc = sx.createLinearGradient(0, 0, 0, 32); gsc.addColorStop(0, '#9af0ff'); gsc.addColorStop(1, '#3aa8d0'); sx.fillStyle = gsc; sx.fillRect(0, 0, 32, 32); sx.fillStyle = 'rgba(255,255,255,.7)'; sx.fillRect(4, 6, 14, 2); sx.fillRect(4, 11, 20, 2); sx.fillRect(4, 16, 10, 2);
    const scr = ctex(sc);
    const tvc = mkCanvas(32, 20), tvx = tvc.getContext('2d'), tg = tvx.createLinearGradient(0, 0, 0, 20); tg.addColorStop(0, '#7fd0ff'); tg.addColorStop(1, '#3a7ad0'); tvx.fillStyle = tg; tvx.fillRect(0, 0, 32, 20); tvx.fillStyle = '#58b35a'; tvx.fillRect(0, 13, 32, 7); tvx.fillStyle = '#ffe08a'; tvx.beginPath(); tvx.arc(24, 6, 3, 0, 7); tvx.fill();
    const tvTex = ctex(tvc);
    return (W.res.props = {
      darkWood: std({ map: ctex(plankCanvas('#6a4a30')), roughness: 0.85 }), lightWood: std({ map: ctex(plankCanvas('#b8885a')), roughness: 0.7 }),
      signBoard: std({ map: ctex(plankCanvas('#c89a62', true)), roughness: 0.8 }), counter: std({ map: ctex(plankCanvas('#8a5a3c')), roughness: 0.75 }),
      metal: std({ color: '#3a4450', metalness: 0.4, roughness: 0.45 }), screen: std({ map: scr, emissiveMap: scr, emissive: '#ffffff', emissiveIntensity: 0.9, toneMapped: false }),
      runner: std({ map: ctex(runnerCanvas()), roughness: 0.95 }), vase: std({ color: '#3a6a9a', roughness: 0.25, metalness: 0.1 }), flower: std({ color: '#f07090', roughness: 0.7 }),
      rug: std({ map: ctex(rugCanvas()), roughness: 1, transparent: true }), soil: std({ color: '#4a3424', roughness: 1 }),
      books: std({ map: ctex(bk), roughness: 0.85 }), pot: std({ color: '#b0603a', roughness: 0.8, side: T.DoubleSide }), plant: std({ color: '#3a9a48', roughness: 0.8, flatShading: true }),
      stone: std({ color: '#7a7a86', roughness: 0.9 }), stoneLight: std({ color: '#a8a8b4', roughness: 0.6, metalness: 0.1 }),
      linen: std({ color: '#f4f0e8', roughness: 0.95 }), blanket: ['#4a7ac8', '#c85a6a', '#5aa86a', '#d89a3a'].map(c => std({ color: c, roughness: 0.95 })),
      clothes: ['#c84a5a', '#3a6ac8', '#e9c43a', '#2a2a30', '#58b35a', '#f2f2f2'].map(c => std({ color: c, roughness: 0.9 })),
      fabric: ['#7a4a8a', '#3a6a8a', '#8a4a3a', '#4a7a5a'].map(c => std({ color: c, roughness: 0.95 })), plastic: std({ color: '#eeeaf2', roughness: 0.4 }), pink: std({ color: '#f06a8a', roughness: 0.45 }),
      metalLight: std({ color: '#c4c8d0', metalness: 0.3, roughness: 0.5 }), goods: std({ map: ctex(tileHD('H', 'int', 1, 0)), roughness: 0.8 }), tv: std({ map: tvTex, emissiveMap: tvTex, emissive: '#ffffff', emissiveIntensity: 0.8, toneMapped: false }),
    });
  }
  /* ---------- Formes organiques : arbres, rochers, buissons ----------
     Des volumes lissés et déformés par un bruit doux (plus de facettes),
     plusieurs espèces d'arbres selon le biome, du vent dans les feuillages,
     des couleurs dégradées (ombre en bas, lumière en haut). */
  function hn3(x, y, z, s) {
    const f = t => t * t * (3 - 2 * t), L = (a, b, t) => a + (b - a) * t;
    const h = (i, j, k) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440670441) + Math.imul(s, 2246822519 | 0); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = f(x - xi), yf = f(y - yi), zf = f(z - zi);
    return L(L(L(h(xi, yi, zi), h(xi + 1, yi, zi), xf), L(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), xf), yf),
      L(L(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), xf), L(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), xf), yf), zf);
  }
  const nonIdx = g => (g.index ? g.toNonIndexed() : g);
  // normales moyennées par position : surface lisse, sans facettes
  function smoothNormals(g) {
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, acc = new Map();
    const key = i => Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500);
    for (let i = 0; i < p.count; i++) { const k = key(i), a = acc.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); acc.set(k, a); }
    for (let i = 0; i < p.count; i++) { const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
    n.needsUpdate = true; return g;
  }
  function place(g, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rz = 0, rx = 0) {
    const q = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), q, new T.Vector3(sx, sy, sz))); return g;
  }
  // couleur par sommet : fn(x, y, z, ny) -> [r, g, b]
  function paint(g, fn) {
    const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const v = fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getY(i) : 0); c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); return g;
  }
  function merge(list) {
    let N = 0; list.forEach(g => { N += g.attributes.position.count; });
    const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), U = new Float32Array(N * 2), C = new Float32Array(N * 3).fill(1);
    let o = 0;
    for (const g of list) {
      const c = g.attributes.position.count;
      P.set(g.attributes.position.array, o * 3); Nn.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2);
      if (g.attributes.color) C.set(g.attributes.color.array, o * 3);
      o += c;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(Nn, 3));
    out.setAttribute('uv', new T.BufferAttribute(U, 2)); out.setAttribute('color', new T.BufferAttribute(C, 3));
    out.computeBoundingSphere(); return out;
  }
  // boule bosselée (feuillage, rocher)
  function blob(r, detail, amp, seed, freq = 2.2) {
    const g = nonIdx(new T.IcosahedronGeometry(r, detail)), p = g.attributes.position, v = new T.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const d = 1 + amp * (hn3(v.x * freq + 10, v.y * freq + 20, v.z * freq + 30, seed) - 0.5) * 2 + amp * 0.5 * (hn3(v.x * freq * 2.3, v.y * freq * 2.3, v.z * freq * 2.3, seed + 7) - 0.5);
      p.setXYZ(i, v.x * r * d, v.y * r * d, v.z * r * d);
    }
    return smoothNormals(g);
  }
  const shade = (base, lo, hi) => (y, y0, y1) => { const k = Math.max(0, Math.min(1, (y - y0) / (y1 - y0))); const s = lo + (hi - lo) * k; return [base[0] * s, base[1] * s, base[2] * s]; };
  // tronc conique un peu tordu, écorce plus sombre en bas
  function trunkGeo(h, r0, r1, bend, seed, seg = 7) {
    const g = nonIdx(new T.CylinderGeometry(r1, r0, h, seg, 5, true)); g.translate(0, h / 2, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y / h; p.setX(i, p.getX(i) + bend * Math.sin(k * 2.6 + seed) * k); p.setZ(i, p.getZ(i) + bend * 0.6 * Math.cos(k * 2.1 + seed) * k); }
    smoothNormals(g); const sh = shade([1, 1, 1], 0.55, 1.05); return paint(g, (x, y) => sh(y, 0, h));
  }
  const TREE_KINDS = ['feuillu', 'sapin', 'ovale', 'palmier', 'cactus', 'mort'];
  // chaque espèce : un tronc et une couronne, base au sol (y = 0)
  function treeGeo(kind, snow) {
    const S = snow ? [1, 1, 1] : null, snowy = (c, ny, y, y0) => (S && ny > 0.35 && y > y0 ? [0.95, 0.97, 1] : c);
    if (kind === 'feuillu') {
      const parts = [[0.62, 0, 1.3, 0, 1], [0.46, 0.34, 1.05, 0.12, 2], [0.44, -0.3, 1.1, -0.16, 3], [0.4, 0.06, 1.74, -0.04, 4], [0.36, -0.1, 1.5, 0.34, 5]]
        .map(([r, x, y, z, s]) => place(blob(r, 1, 0.2, s), x, y, z, 1, 0.9, 1));
      const crown = merge(parts), sh = shade([1, 1, 1], 0.55, 1.12);
      paint(crown, (x, y, z, ny) => snowy(sh(y + ny * 0.12, 0.7, 2.1), ny, y, 1.3));
      const t1 = trunkGeo(1.2, 0.15, 0.08, 0.06, 1), br = place(trunkGeo(0.5, 0.06, 0.03, 0.02, 2, 5), 0.06, 0.75, 0, 1, 1, 1, 0, -0.9);
      return { crown, trunk: merge([t1, br]), sway: 0.05 };
    }
    if (kind === 'ovale') {
      const crown = merge([place(blob(0.42, 1, 0.16, 11), 0, 1.5, 0, 1, 2.0, 1), place(blob(0.3, 1, 0.2, 12), 0.08, 2.15, 0.04, 1, 1.4, 1)]), sh = shade([1, 1, 1], 0.58, 1.1);
      paint(crown, (x, y, z, ny) => snowy(sh(y, 0.8, 2.5), ny, y, 1.5));
      return { crown, trunk: trunkGeo(1.0, 0.1, 0.06, 0.03, 3), sway: 0.045 };
    }
    if (kind === 'sapin') {
      const tiers = [[0.7, 0.85, 0.55], [0.56, 0.8, 1.05], [0.42, 0.72, 1.5], [0.26, 0.6, 1.92]].map(([r, h, y], i) => {
        const g = nonIdx(new T.ConeGeometry(r, h, 12, 3, true)), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const X = p.getX(k), Z = p.getZ(k), Y = p.getY(k), a = Math.atan2(Z, X), low = (h / 2 - Y) / h;
          const j = 1 + 0.16 * Math.sin(a * 7 + i * 1.7) * low + 0.1 * (hn3(X * 3, Y * 3, Z * 3, 20 + i) - 0.5);
          p.setXYZ(k, X * j, Y - (low > 0.95 ? 0.06 * (1 + Math.sin(a * 7 + i)) : 0), Z * j); }
        smoothNormals(g); g.translate(0, y + h / 2, 0); return g; });
      const crown = merge(tiers);
      paint(crown, (x, y, z, ny) => { const t = ((y - 0.55) % 0.47) / 0.47, s = 0.5 + 0.55 * Math.max(0, Math.min(1, t)) + 0.15 * (y / 2.5); return snowy([s, s, s], ny, y, 0.5); });
      return { crown, trunk: trunkGeo(0.9, 0.12, 0.07, 0.01, 4), sway: 0.03 };
    }
    if (kind === 'palmier') {
      const h = 2.0, tr = nonIdx(new T.CylinderGeometry(0.07, 0.12, h, 8, 10, true)); tr.translate(0, h / 2, 0);
      const p = tr.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y / h, ring = 1 + 0.12 * (((y * 7) % 1) < 0.35 ? 1 : 0); p.setXYZ(i, p.getX(i) * ring + 0.45 * k * k, y, p.getZ(i) * ring); }
      smoothNormals(tr); const sh = shade([1, 1, 1], 0.7, 1.05); paint(tr, (x, y) => { const v = sh(y, 0, h); return [v[0] * 1.1, v[1], v[2] * 0.85]; });
      const fronds = [];
      for (let k = 0; k < 8; k++) {
        // palme : large au milieu, pointue au bout, qui retombe en arc ; nervure centrale en creux
        const L = 0.95 + (k % 3) * 0.12, f = nonIdx(new T.PlaneGeometry(1, 1, 10, 4)); f.translate(0.5, 0, 0);
        const q = f.attributes.position;
        for (let i = 0; i < q.count; i++) { const u = q.getX(i), w = q.getY(i), wid = 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - 0.25 * u) * (1 + 0.12 * Math.sin(u * 40));
          q.setXYZ(i, u * L, 0.25 * u - 0.95 * u * u * L - 0.06 * Math.abs(w) * 2, w * wid); }
        smoothNormals(f);
        place(f, 0.45, h + 0.02, 0, 1, 1, 1, k / 8 * Math.PI * 2 + (k % 2) * 0.25, 0.1 * (k % 3) - 0.05);
        fronds.push(f);
      }
      const crown = merge(fronds); paint(crown, (x, y) => { const s = 0.6 + 0.5 * Math.max(0, Math.min(1, (y - 1.4) / 0.7)); return [s, s, s]; });
      return { crown, trunk: tr, sway: 0.08, double: true };
    }
    if (kind === 'cactus') {
      const col = (r, h) => { const g = nonIdx(new T.CylinderGeometry(r, r * 1.05, h, 12, 4, true)); g.translate(0, h / 2, 0);
        const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), j = 1 + 0.08 * Math.cos(a * 8); p.setX(i, p.getX(i) * j); p.setZ(i, p.getZ(i) * j); }
        const top = nonIdx(new T.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)); top.translate(0, h, 0);
        return smoothNormals(merge([smoothNormals(g), top])); };
      const crown = merge([col(0.17, 1.3), place(col(0.1, 0.45), 0.3, 0.6, 0), place(col(0.09, 0.3), -0.27, 0.8, 0.05), place(col(0.09, 0.28), 0.16, 0.66, 0, 1, 1, 1, 0, -Math.PI / 2), place(col(0.08, 0.22), -0.12, 0.88, 0.05, 1, 1, 1, 0, Math.PI / 2)]);
      paint(crown, (x, y, z) => { const a = Math.atan2(z, x), s = 0.7 + 0.25 * (y / 1.5) + 0.08 * Math.cos(a * 8); return [s * 0.85, s, s * 0.8]; });
      return { crown, trunk: null, sway: 0 };
    }
    // arbre mort (volcan) : tronc et branches nues
    const parts = [trunkGeo(1.3, 0.13, 0.05, 0.08, 7)];
    [[0.5, 0.75, 0.8, 0.3], [0.45, 0.95, -0.9, 2.2], [0.35, 1.1, 0.7, 4.1], [0.3, 0.6, -0.7, 5.3]].forEach(([l, y, rz, ry], i) => parts.push(place(trunkGeo(l, 0.05, 0.015, 0.04, 9 + i, 5), 0, y, 0, 1, 1, 1, ry, rz)));
    return { crown: null, trunk: merge(parts), sway: 0 };
  }
  function rockGeo(i, snow, moss) {
    const g = blob(0.5, 2, 0.26, 40 + i * 13, 1.7), p = g.attributes.position, R = rng(70 + i), v = new T.Vector3();
    // pierre fendue : quelques plans de taille qui aplatissent des faces
    const cuts = Array.from({ length: 5 }, () => { const a = R() * 6.28, e = (R() - 0.2) * 1.2; return [new T.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), 0.3 + R() * 0.12]; });
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      for (const [n, d] of cuts) { const t = v.dot(n); if (t > d) v.addScaledVector(n, d - t); }
      const y = v.y; p.setXYZ(k, v.x, (y < -0.2 ? -0.2 - (y + 0.2) * 0.2 : y) * (0.72 + i * 0.08), v.z);
    }
    smoothNormals(g);
    return paint(g, (x, y, z, ny) => {
      const n = 0.7 + 0.4 * hn3(x * 7, y * 7, z * 7, 50 + i), s = n * (0.5 + 0.42 * Math.max(0, y + 0.3) + 0.12 * ny);
      if (snow && ny > 0.45) return [0.96, 0.97, 1];
      if (moss && ny > 0.55) { const m = (ny - 0.55) * 1.6 * hn3(x * 4, 1, z * 4, 60); return [s * (1 - m * 0.55), s * (1 - m * 0.15), s * (1 - m * 0.65)]; }
      return [s, s, s];
    });
  }
  function bushGeo(snow) {
    const parts = [[0.34, 0, 0.3, 0, 31], [0.27, 0.24, 0.24, 0.08, 32], [0.26, -0.22, 0.23, -0.1, 33], [0.22, 0.03, 0.52, 0.04, 34], [0.22, 0.05, 0.25, 0.26, 35]]
      .map(([r, x, y, z, s]) => place(blob(r, 1, 0.22, s), x, y, z, 1, 0.85, 1));
    const g = merge(parts), sh = shade([1, 1, 1], 0.5, 1.1);
    return paint(g, (x, y, z, ny) => (snow && ny > 0.4 && y > 0.35 ? [0.95, 0.97, 1] : sh(y, 0.05, 0.75)));
  }
  // bloc aux arêtes adoucies, UV par face (texture de la tuile sur chaque face)
  function bevelBox(b) {
    const s = new T.Shape(), h = 0.5 - b; s.moveTo(-h, -h); s.lineTo(h, -h); s.lineTo(h, h); s.lineTo(-h, h); s.lineTo(-h, -h);
    const g = nonIdx(new T.ExtrudeGeometry(s, { depth: 1 - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 1 }));
    g.translate(0, 0, -(1 - 2 * b) / 2); g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      const [u, v] = ay > 0.6 ? [x + 0.5, 0.5 - z] : ax > 0.6 ? [z + 0.5, y + 0.5] : [x + 0.5, y + 0.5]; uv[i * 2] = u; uv[i * 2 + 1] = v; }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return g;
  }
  function swayMat(mt, amp) {
    if (!amp) return mt;
    mt.onBeforeCompile = sh => {
      sh.uniforms.uT = WU.uT;
      sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float sw = max(0.0, position.y - 0.5) * ${amp.toFixed(3)}; vec4 ip = instanceMatrix[3];
        transformed.x += sin(uT * 1.3 + ip.x * 0.7 + ip.z * 0.5) * sw; transformed.z += cos(uT * 1.1 + ip.x * 0.4 + ip.z * 0.3) * sw * 0.6;`);
    };
    mt.customProgramCacheKey = () => 'sway' + amp;
    return mt;
  }
  const geoRes = (W, k, fn) => (W.res['g_' + k] ||= fn());
  function treeKind(m, x, y, cpal, v) {
    const b = m.biomeAt ? m.biomeAt(x, y) : null;
    if (b === 'desert') return v < 0.85 ? 'cactus' : 'mort';
    if (b === 'volcan') return v < 0.7 ? 'mort' : 'sapin';
    if (b === 'neige' || cpal === 'neige') return v < 0.85 ? 'sapin' : 'ovale';
    if (b === 'montagne') return v < 0.65 ? 'sapin' : v < 0.85 ? 'ovale' : 'feuillu';
    if (b === 'plage') return v < 0.65 ? 'palmier' : 'feuillu';
    if (b === 'jungle') return v < 0.2 ? 'palmier' : 'feuillu';
    return v < 0.58 ? 'feuillu' : v < 0.78 ? 'ovale' : 'sapin';
  }
  // forêt : une série d'instances par espèce, teinte légèrement différente pour chaque arbre
  function addTrees(parent, W, list, P, snow, RS) {
    const by = {}; list.forEach(t => (by[t.k] ||= []).push(t));
    const col = new T.Color();
    for (const k in by) {
      const L = by[k], gk = 'tree_' + k + (snow ? '_n' : ''), G = W.res[gk] ||= treeGeo(k, snow);
      W.res[gk + '_c'] = G.crown; W.res[gk + '_t'] = G.trunk;   // partagées entre les blocs : jamais libérées en route
      const lt = RS.leafTex ||= ctex(leafCanvas(P, false));
      if (G.trunk) {
        const tm = RS['trunk_' + k] ||= std({ color: k === 'palmier' ? '#9a7a52' : k === 'mort' ? '#5a4a40' : P.trk, vertexColors: true, roughness: 1 });
        parent.add(instanced(G.trunk, tm, L.map(t => [t.x, t.h, t.y, t.a, t.s])));
      }
      if (G.crown) {
        const cm = RS['crown_' + k] ||= swayMat(std({ map: k === 'cactus' ? null : lt, color: k === 'cactus' ? '#5a9a4a' : '#ffffff', vertexColors: true, roughness: 0.85, side: G.double ? T.DoubleSide : T.FrontSide }), G.sway);
        const im = instanced(G.crown, cm, L.map(t => [t.x, t.h, t.y, t.a, t.s]));
        L.forEach((t, i) => { const v = 0.84 + t.c * 0.26; col.setRGB(v * (0.94 + t.c * 0.1), v, v * (0.92 + (1 - t.c) * 0.12)); im.setColorAt(i, col); });
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        parent.add(im);
      }
    }
  }
  function buildChunk(W, cx, cy) {
    const m = W.map, g = new T.Group();
    const x0 = cx * CH, y0 = cy * CH, x1 = Math.min(m.w, x0 + CH), y1 = Math.min(m.h, y0 + CH), cw = x1 - x0, chh = y1 - y0;
    const cpal = m.palAt ? m.palAt(Math.min(m.w - 1, x0 + (CH >> 1)), Math.min(m.h - 1, y0 + (CH >> 1))) : m.pal, P = getPal(cpal), RS = W.res[cpal] ||= {};
    const gt = ctex(chunkGround(m, cx, cy)); gt.repeat.set(cw / CH, chh / CH); gt.offset.set(0, 1 - chh / CH);
    const gm = std({ map: gt, roughness: 0.95 }); gm.userData.base = 0.95; W.groundMats.push(gm);
    const ground = new T.Mesh(reliefGeometry(m, x0, y0, cw, chh), gm); ground.receiveShadow = true; g.add(ground);
    const by = {}, trees = [], tall = [], water = [], lamps = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const ch = m.t[y][x];
      if (ch === 'T') trees.push([x, y]); else if (ch === '"') tall.push([x, y]); else if (ch === '~') water.push([x, y]); else if (ch === 'L') lamps.push([x, y]);
      else if ((SOLID.has(ch) && !SKIP_BLOCK.has(ch)) || ch === '7' || ch === '#' || ch === '%') (by[ch] ||= []).push([x, y]);
    }
    const box = W.res.box ||= new T.BoxGeometry(1, 1, 1), rr = rng(hashStr(m.id + ':props' + cx + ',' + cy));
    const bioC = m.biomeAt ? m.biomeAt(Math.min(m.w - 1, x0 + (CH >> 1)), Math.min(m.h - 1, y0 + (CH >> 1))) : null;
    for (const ch in by) {
      const cells = by[ch];
      if (ch === 'r' || ch === 'R') { const big = ch === 'R', snow = cpal === 'neige' || bioC === 'neige', moss = !snow && !['desert', 'volcan', 'plage'].includes(bioC);
        const rm = RS.rockM ||= std({ color: P.rk, vertexColors: true, roughness: 0.92 }), col = new T.Color(), sets = [[], [], []];
        cells.forEach(([x, y]) => sets[Math.floor(rr() * 3)].push([x + (rr() - 0.5) * 0.14, (big ? 0.3 : 0.13) + tileH(m, x, y), y + (rr() - 0.5) * 0.14, rr() * 6, big ? 1.12 : 0.6, 1 + (rr() - 0.5) * 0.2, big ? 1.05 : 0.8, 1 + (rr() - 0.5) * 0.2]));
        sets.forEach((it, i) => { if (!it.length) return; const im = instanced(geoRes(W, 'rock' + i + (snow ? 'n' : moss ? 'm' : ''), () => rockGeo(i, snow, moss)), rm, it);
          it.forEach((_, j) => { const v = 0.86 + rr() * 0.22; col.setRGB(v, v * (0.98 + rr() * 0.04), v * (0.95 + rr() * 0.08)); im.setColorAt(j, col); }); if (im.instanceColor) im.instanceColor.needsUpdate = true; g.add(im); });
        continue; }
      if (ch === 'b') { const snow = cpal === 'neige' || bioC === 'neige'; RS.bush ||= swayMat(std({ map: ctex(leafCanvas(P, false)), vertexColors: true, roughness: 0.88 }), 0.04);
        const im = instanced(geoRes(W, 'bush' + (snow ? 'n' : ''), () => bushGeo(snow)), RS.bush, cells.map(([x, y]) => [x + (rr() - 0.5) * 0.1, tileH(m, x, y), y + (rr() - 0.5) * 0.1, rr() * 6, 0.95 + rr() * 0.2, 1.1, 0.95, 1.1])), col = new T.Color();
        cells.forEach((_, j) => { const v = 0.85 + rr() * 0.25; col.setRGB(v, v, v * (0.9 + rr() * 0.15)); im.setColorAt(j, col); }); if (im.instanceColor) im.instanceColor.needsUpdate = true; g.add(im); continue; }
      if (ch === 'F') { const wd = W.res.wood ||= std({ color: '#9a7048', roughness: 0.85, vertexColors: false }), isF = (x, y) => m.t[y] && m.t[y][x] === 'F', rails = [];
        g.add(instanced(W.res.postG ||= (() => { const a = smoothNormals(nonIdx(new T.CylinderGeometry(0.055, 0.065, 0.56, 8, 1, true))), b = nonIdx(new T.ConeGeometry(0.058, 0.1, 8)); b.translate(0, 0.33, 0); b.computeVertexNormals(); return merge([a, b]); })(), wd, cells.map(([x, y]) => [x, 0.28, y, (x * 7 + y) % 6])));
        cells.forEach(([x, y]) => { const hz = isF(x - 1, y) || isF(x + 1, y) || !(isF(x, y - 1) || isF(x, y + 1)); for (const yy of [0.22, 0.44]) rails.push(hz ? [x, yy, y, 0, 1, 1, 0.07, 0.06] : [x, yy, y, 0, 1, 0.06, 0.07, 1]); });
        g.add(instanced(box, wd, rails)); continue; }
      if (ch === 'S') { const M = propMats(W);
        // deux poteaux, panneau en planches légèrement incliné vers la caméra, petit toit
        g.add(instanced(box, M.darkWood, cells.flatMap(([x, y]) => [[x - 0.3, 0.36, y, 0, 1, 0.08, 0.72, 0.08], [x + 0.3, 0.36, y, 0, 1, 0.08, 0.72, 0.08]])));
        g.add(instanced(box, M.signBoard, cells.map(([x, y]) => [x, 0.66, y + 0.03, 0, 1, 0.86, 0.46, 0.07])));
        g.add(instanced(box, M.darkWood, cells.map(([x, y]) => [x, 0.93, y + 0.03, 0, 1, 0.96, 0.06, 0.16]))); continue; }
      if (ch === 'c') { const M = propMats(W);   // comptoir : caisson + plateau qui dépasse
        g.add(instanced(box, M.counter, cells.map(([x, y]) => [x, 0.33, y, 0, 1, 1, 0.66, 0.62])));
        g.add(instanced(box, M.lightWood, cells.map(([x, y]) => [x, 0.69, y, 0, 1, 1.04, 0.07, 0.74])));
        g.add(instanced(box, M.darkWood, cells.map(([x, y]) => [x, 0.06, y + 0.29, 0, 1, 1.0, 0.12, 0.05])));   // plinthe
        const reg = cells.filter((_, i) => i % 3 === 1); if (reg.length) { g.add(instanced(box, M.metal, reg.map(([x, y]) => [x, 0.8, y - 0.08, 0.2, 1, 0.34, 0.16, 0.26]))); g.add(instanced(box, M.screen, reg.map(([x, y]) => [x, 0.93, y - 0.16, 0.2, 1, 0.22, 0.12, 0.03]), false)); }
        continue; }
      if (ch === 'C') { const M = propMats(W);   // PC : bureau, écran lumineux, clavier
        g.add(instanced(box, M.lightWood, cells.map(([x, y]) => [x, 0.36, y, 0, 1, 0.9, 0.72, 0.6])));
        g.add(instanced(box, M.metal, cells.map(([x, y]) => [x, 0.98, y - 0.08, 0, 1, 0.62, 0.48, 0.12])));
        g.add(instanced(box, M.screen, cells.map(([x, y]) => [x, 0.98, y - 0.015, 0, 1, 0.52, 0.38, 0.01]), false));
        g.add(instanced(box, M.metal, cells.map(([x, y]) => [x, 0.74, y + 0.14, 0, 1, 0.5, 0.03, 0.16]))); W.screens.push(M.screen); continue; }
      if (ch === 'B') { const M = propMats(W);   // bibliothèque contre le mur du fond
        g.add(instanced(box, [M.darkWood, M.darkWood, M.darkWood, M.darkWood, M.books, M.darkWood], cells.map(([x, y]) => [x, 0.72, y - 0.22, 0, 1, 0.96, 1.44, 0.5])));
        g.add(instanced(box, M.darkWood, cells.flatMap(([x, y]) => [[x, 1.47, y - 0.2, 0, 1, 1.02, 0.07, 0.56], [x, 0.05, y - 0.2, 0, 1, 1.0, 0.1, 0.54]])));   // corniche et plinthe
        g.add(instanced(box, M.darkWood, cells.flatMap(([x, y]) => [0.28, 0.76, 1.22].map(h => [x, h, y + 0.03, 0, 1, 0.96, 0.035, 0.04])))); continue; }   // tranches des étagères
      if (ch === 't') { const M = propMats(W);   // table : plateau + 4 pieds
        g.add(instanced(box, M.lightWood, cells.map(([x, y]) => [x, 0.52, y, 0, 1, 0.92, 0.07, 0.72])));
        g.add(instanced(box, M.darkWood, cells.flatMap(([x, y]) => [[-0.38, -0.28], [0.38, -0.28], [-0.38, 0.28], [0.38, 0.28]].map(([a, b2]) => [x + a, 0.25, y + b2, 0, 1, 0.07, 0.5, 0.07]))));
        // chemin de table, vase fleuri, tapis dessous
        g.add(instanced(box, M.runner, cells.map(([x, y]) => [x, 0.56, y, 0, 1, 0.94, 0.012, 0.3]), false));
        const vs = cells.filter((_, i) => i % 2 === 0);
        g.add(instanced(W.res.vaseG ||= new T.LatheGeometry([[0.0, 0], [0.06, 0], [0.08, 0.06], [0.05, 0.14], [0.035, 0.18], [0.045, 0.2]].map(([a, b2]) => new T.Vector2(a, b2)), 12), M.vase, vs.map(([x, y]) => [x + 0.12, 0.56, y])));
        g.add(instanced(W.res.flG ||= new T.IcosahedronGeometry(0.07, 0), M.flower, vs.map(([x, y]) => [x + 0.12, 0.8, y, rr() * 6, 1, 1.2, 0.8, 1.2]), false));
        g.add(instanced(W.res.rugG ||= (() => { const q = new T.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); return q; })(), M.rug, cells.map(([x, y]) => [x, 0.012, y, 0, 1, 1.9, 1, 1.6]), false)); continue; }
      if (ch === 'p') { const M = propMats(W);   // plante en pot
        g.add(instanced(W.res.potL ||= new T.LatheGeometry([[0.0, 0], [0.14, 0], [0.19, 0.3], [0.22, 0.31], [0.22, 0.36], [0.18, 0.36]].map(([a, b2]) => new T.Vector2(a, b2)), 14), M.pot, cells.map(([x, y]) => [x, 0, y])));
        g.add(instanced(W.res.soilG ||= new T.CircleGeometry(0.18, 12).rotateX(-Math.PI / 2), M.soil, cells.map(([x, y]) => [x, 0.33, y]), false));
        g.add(instanced(W.res.leafG ||= new T.IcosahedronGeometry(0.3, 1), M.plant, cells.flatMap(([x, y]) => [[x, 0.62, y, rr() * 6, 0.85, 1, 1.25, 1], [x - 0.13, 0.5, y + 0.06, rr() * 6, 0.6], [x + 0.14, 0.52, y - 0.04, rr() * 6, 0.55]]))); continue; }
      if (ch === 'G') { const M = propMats(W), em = W.res.gemM ||= std({ color: '#ffffff', emissive: P.gfl || '#e9c43a', emissiveIntensity: 0.9 });   // statue d'arène
        g.add(instanced(box, M.stone, cells.map(([x, y]) => [x, 0.15, y, 0, 1, 0.8, 0.3, 0.8])));
        g.add(instanced(W.res.colG ||= new T.CylinderGeometry(0.2, 0.24, 1.1, 8), M.stoneLight, cells.map(([x, y]) => [x, 0.85, y])));
        g.add(instanced(W.res.gemG ||= new T.OctahedronGeometry(0.2), em, cells.map(([x, y]) => [x, 1.6, y]), false)); W.spinMats.push(em); continue; }
      if (ch === 'Y') { const M = propMats(W), bl = M.blanket;   // lit : cadre, matelas, couverture, oreiller, tête de lit
        g.add(instanced(box, M.darkWood, cells.map(([x, y]) => [x, 0.14, y, 0, 1, 0.9, 0.28, 0.98])));
        g.add(instanced(box, M.linen, cells.map(([x, y]) => [x, 0.33, y + 0.02, 0, 1, 0.84, 0.12, 0.92])));
        cells.forEach(([x, y], i) => g.add(instanced(box, bl[((hashStr(m.id) >>> 0) + x + y) % bl.length], [[x, 0.41, y + 0.14, 0, 1, 0.88, 0.07, 0.68]])));
        g.add(instanced(box, M.linen, cells.map(([x, y]) => [x, 0.43, y - 0.3, 0, 1, 0.6, 0.1, 0.22])));
        g.add(instanced(box, M.darkWood, cells.map(([x, y]) => [x, 0.38, y - 0.46, 0, 1, 0.92, 0.76, 0.08]))); continue; }
      if (ch === 'E') { const M = propMats(W), f = M.fabric[(hashStr(m.id) >>> 2) % M.fabric.length];   // canapé tourné vers le fond de la pièce
        g.add(instanced(box, f, cells.map(([x, y]) => [x, 0.2, y, 0, 1, 0.98, 0.4, 0.74])));
        g.add(instanced(box, f, cells.map(([x, y]) => [x, 0.5, y + 0.28, 0, 1, 0.98, 0.5, 0.18])));
        const isE = (x, y) => m.t[y] && m.t[y][x] === 'E', arms = [];
        cells.forEach(([x, y]) => { if (!isE(x - 1, y)) arms.push([x - 0.44, 0.36, y, 0, 1, 0.12, 0.3, 0.74]); if (!isE(x + 1, y)) arms.push([x + 0.44, 0.36, y, 0, 1, 0.12, 0.3, 0.74]); });
        if (arms.length) g.add(instanced(box, f, arms)); continue; }
      if (ch === 'h') { const M = propMats(W), isT = (x, y) => m.t[y] && m.t[y][x] === 't', backs = [];   // chaise, dossier à l'opposé de la table
        g.add(instanced(box, M.lightWood, cells.map(([x, y]) => [x, 0.36, y, 0, 1, 0.5, 0.06, 0.5])));
        g.add(instanced(box, M.darkWood, cells.flatMap(([x, y]) => [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([a, b2]) => [x + a, 0.18, y + b2, 0, 1, 0.05, 0.36, 0.05]))));
        cells.forEach(([x, y]) => { if (isT(x + 1, y)) backs.push([x - 0.23, 0.6, y, 0, 1, 0.05, 0.5, 0.5]); else if (isT(x - 1, y)) backs.push([x + 0.23, 0.6, y, 0, 1, 0.05, 0.5, 0.5]); else if (isT(x, y + 1)) backs.push([x, 0.6, y - 0.23, 0, 1, 0.5, 0.5, 0.05]); else backs.push([x, 0.6, y + 0.23, 0, 1, 0.5, 0.5, 0.05]); });
        g.add(instanced(box, M.darkWood, backs)); continue; }
      if (ch === 'v') { const M = propMats(W);   // télévision sur meuble bas
        g.add(instanced(box, M.darkWood, cells.map(([x, y]) => [x, 0.2, y - 0.1, 0, 1, 0.92, 0.4, 0.5])));
        g.add(instanced(box, M.metal, cells.map(([x, y]) => [x, 0.72, y - 0.18, 0, 1, 0.86, 0.56, 0.06])));
        g.add(instanced(box, M.tv, cells.map(([x, y]) => [x, 0.72, y - 0.145, 0, 1, 0.78, 0.48, 0.01]), false));
        g.add(instanced(box, M.metal, cells.map(([x, y]) => [x, 0.43, y - 0.18, 0, 1, 0.2, 0.06, 0.2]))); W.screens.push(M.tv); continue; }
      if (ch === 'Q') { const M = propMats(W);   // machine de soin : socle blanc, bandeau rose, six logements de Sphères
        g.add(instanced(box, M.plastic, cells.map(([x, y]) => [x, 0.42, y, 0, 1, 0.92, 0.84, 0.7])));
        g.add(instanced(box, M.pink, cells.map(([x, y]) => [x, 0.86, y, 0, 1, 0.94, 0.06, 0.72])));
        g.add(instanced(box, M.screen, cells.map(([x, y]) => [x, 0.6, y + 0.355, 0, 1, 0.5, 0.22, 0.01]), false));
        g.add(instanced(W.res.slotG ||= new T.SphereGeometry(0.075, 10, 8), M.pink, cells.flatMap(([x, y]) => [0, 1, 2, 3, 4, 5].map(i => [x - 0.24 + (i % 3) * 0.24, 0.93, y - 0.12 + Math.floor(i / 3) * 0.22]))));
        W.screens.push(M.screen); continue; }
      if (ch === 'K') {   // cuisine : meubles bas à portes, plan de travail avec plaques ou évier
        const fc = W.res.kitFront ||= (() => { const c = mkCanvas(32, 32), x = c.getContext('2d'); x.fillStyle = '#e8e2d6'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#cfc7b8'; x.fillRect(1, 3, 14, 27); x.fillRect(17, 3, 14, 27); x.fillStyle = '#8a8478'; x.fillRect(12, 12, 2, 6); x.fillRect(18, 12, 2, 6); return std({ map: ctex(c), roughness: 0.7 }); })();
        const plain = W.res.kitSide ||= std({ color: '#e0d9cc', roughness: 0.7 });
        cells.forEach(([x, y]) => { const top = std({ map: ctex(tileHD('K', cpal, (x + y) % 2, 0)), roughness: 0.5 });
          g.add(instanced(box, [plain, plain, top, plain, fc, plain], [[x, 0.41, y, 0, 1, 1, 0.82, 1]])); }); continue; }
      if (ch === '#' || ch === '%') { const M = propMats(W), wood = !P.fs || ['bois', 'clair', 'sombre', 'tomette'].includes(P.fs), sm = wood ? M.lightWood : M.stoneLight, rail = wood ? M.darkWood : M.metal;
        if (ch === '#') g.add(instanced(box, sm, cells.flatMap(([x, y]) => [0, 1, 2, 3].map(i => [x, (i + 1) * 0.16, y + 0.375 - i * 0.25, 0, 1, 0.86, (i + 1) * 0.32, 0.25]))));   // marches qui montent vers le mur
        g.add(instanced(box, rail, cells.flatMap(([x, y]) => [[x - 0.46, 0.45, y, 0, 1, 0.06, 0.9, 1], [x + 0.46, 0.45, y, 0, 1, 0.06, 0.9, 1]]))); continue; }
      if (ch === '7') { const M = propMats(W), gl = W.res.glassM ||= std({ color: '#9fd4f0', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false });   // escalator : rampes vitrées, main courante noire
        g.add(instanced(box, gl, cells.flatMap(([x, y]) => [[x - 0.48, 0.45, y, 0, 1, 0.04, 0.8, 1], [x + 0.48, 0.45, y, 0, 1, 0.04, 0.8, 1]]), false));
        g.add(instanced(box, W.res.railM ||= std({ color: '#1e2028', roughness: 0.4 }), cells.flatMap(([x, y]) => [[x - 0.48, 0.88, y, 0, 1, 0.08, 0.06, 1], [x + 0.48, 0.88, y, 0, 1, 0.08, 0.06, 1]]))); continue; }
      if (ch === '5') { const M = propMats(W);   // banc : assise en lattes, pieds métal
        g.add(instanced(box, M.lightWood, cells.map(([x, y]) => [x, 0.4, y, 0, 1, 1, 0.08, 0.42])));
        g.add(instanced(box, M.metal, cells.flatMap(([x, y]) => [[x - 0.42, 0.2, y, 0, 1, 0.06, 0.4, 0.36], [x + 0.42, 0.2, y, 0, 1, 0.06, 0.4, 0.36]]))); continue; }
      if (ch === '0') { const M = propMats(W), cc = M.clothes, hang = [];   // portant de vêtements
        g.add(instanced(box, M.metal, cells.flatMap(([x, y]) => [[x - 0.44, 0.62, y, 0, 1, 0.04, 1.24, 0.04], [x + 0.44, 0.62, y, 0, 1, 0.04, 1.24, 0.04], [x, 1.22, y, 0, 1, 0.92, 0.04, 0.04], [x, 0.03, y, 0, 1, 0.96, 0.06, 0.4]])));
        cells.forEach(([x, y]) => { for (let i = 0; i < 6; i++) hang.push([i, [x - 0.33 + i * 0.13, 0.86, y, 0, 1, 0.1, 0.62, 0.42]]); });
        cc.forEach((mt, k) => { const it = hang.filter(h => h[0] % cc.length === k).map(h => h[1]); if (it.length) g.add(instanced(box, mt, it)); }); continue; }
      if (ch === '6') { const M = propMats(W), wm = W.res.fountW ||= std({ color: '#5fb4f0', emissive: '#2a70b0', emissiveIntensity: 0.35, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
        const is6 = (x, y) => m.t[y] && m.t[y][x] === '6', rim = [];
        cells.forEach(([x, y]) => { if (!is6(x - 1, y)) rim.push([x - 0.45, 0.22, y, 0, 1, 0.1, 0.44, 1]); if (!is6(x + 1, y)) rim.push([x + 0.45, 0.22, y, 0, 1, 0.1, 0.44, 1]); if (!is6(x, y - 1)) rim.push([x, 0.22, y - 0.45, 0, 1, 1, 0.44, 0.1]); if (!is6(x, y + 1)) rim.push([x, 0.22, y + 0.45, 0, 1, 1, 0.44, 0.1]); });
        g.add(instanced(box, M.stoneLight, rim)); g.add(instanced(box, wm, cells.map(([x, y]) => [x, 0.3, y, 0, 1, 1, 0.02, 1]), false));
        const jets = cells.filter(([x, y]) => is6(x - 1, y) && is6(x + 1, y));
        if (jets.length) { g.add(instanced(W.res.jetG ||= new T.CylinderGeometry(0.12, 0.2, 0.9, 10), M.stoneLight, jets.map(([x, y]) => [x, 0.65, y])));
          g.add(instanced(W.res.sprayG ||= new T.SphereGeometry(0.28, 12, 8), wm, jets.map(([x, y]) => [x, 1.2, y, 0, 1, 1, 0.7, 1]), false)); }
        continue; }
      if (ch === '8') { const M = propMats(W), gl = W.res.glassM ||= std({ color: '#9fd4f0', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false });   // vitrine
        g.add(instanced(box, M.metalLight, cells.map(([x, y]) => [x, 0.3, y, 0, 1, 0.92, 0.6, 0.62])));
        g.add(instanced(box, gl, cells.map(([x, y]) => [x, 0.85, y, 0, 1, 0.9, 0.5, 0.6]), false));
        cells.forEach(([x, y]) => g.add(instanced(box, M.clothes[(x * 3 + y) % M.clothes.length], [[x, 0.74, y, 0.5, 1, 0.3, 0.28, 0.3]]))); continue; }
      if (ch === 'H') { const M = propMats(W);   // rayon : marchandises des deux côtés
        g.add(instanced(box, [M.metalLight, M.metalLight, M.metalLight, M.metalLight, M.goods, M.goods], cells.map(([x, y]) => [x, 0.62, y, 0, 1, 0.96, 1.24, 0.62]))); continue; }
      const h = BLOCK_H[ch] || 0.6; g.add(instanced(W.res.bevel ||= bevelBox(0.06), blockMats(ch, cpal), cells.map(([x, y]) => [x, h / 2, y, 0, 1, 1, h, 1])));
    }
    if (trees.length) {
      const r = rng(hashStr(m.id + cx + ',' + cy)), snow = cpal === 'neige' || bioC === 'neige';
      addTrees(g, W, trees.map(([x, y]) => ({ x: x + (r() - 0.5) * 0.26, y: y + (r() - 0.5) * 0.26, h: tileH(m, x, y) - 0.02, s: 0.8 + r() * 0.45, a: r() * 6.28, c: r(), k: treeKind(m, x, y, cpal, r()) })), P, snow, RS);
    }
    if (tall.length) {
      RS.blade ||= (() => { const mt = std({ map: ctex(bladeCanvas(P)), side: T.DoubleSide, alphaTest: 0.4, roughness: 0.9 });
        mt.onBeforeCompile = sh => { sh.uniforms.uT = WU.uT; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float sw = (position.y + 0.3) * 0.12; vec4 ip = instanceMatrix[3]; transformed.x += sin(uT*2.0 + ip.x*1.7 + ip.z) * sw;`); }; return mt; })();
      // deux rangées de cartes debout, tournées vers la caméra (effet 2.5D)
      const pg = W.res.pg ||= new T.PlaneGeometry(1.06, 0.66), r = rng(4 + cx * 7 + cy), it = [];
      tall.forEach(([x, y]) => { const hy = 0.3 + tileH(m, x, y) - 0.035; it.push([x + (r() - 0.5) * 0.12, hy, y - 0.18, 0, 1]); it.push([x + (r() - 0.5) * 0.12, hy, y + 0.22, 0, 1]); });
      g.add(instanced(pg, RS.blade, it, false));
    }
    if (water.length) { const wg = W.res.wg ||= (() => { const q = new T.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); return q; })(); const wm = instanced(wg, WATER, water.map(([x, y]) => [x, -0.09, y]), false, false);
      const isW = (x, y) => { const c = m.t[y] && m.t[y][x]; return c === undefined || c === '~' || c === '='; };
      wm.geometry = wg.clone(); wm.geometry.setAttribute('aEdge', new T.InstancedBufferAttribute(new Float32Array(water.flatMap(([x, y]) => [isW(x, y - 1) ? 0 : 1, isW(x + 1, y) ? 0 : 1, isW(x, y + 1) ? 0 : 1, isW(x - 1, y) ? 0 : 1])), 4));
      g.add(wm); }
    if (lamps.length) {   // réverbère : socle, mât, lanterne vitrée lumineuse, chapeau
      W.res.lamp ||= [std({ color: '#2c2c34', metalness: 0.6, roughness: 0.4 }), std({ color: '#fff4d0', emissive: '#ffc46a', emissiveIntensity: 0.3, transparent: true, opacity: 0.92 })];
      W.lampHeads.push(W.res.lamp[1]);
      const bx = W.res.box ||= new T.BoxGeometry(1, 1, 1);
      g.add(instanced(bx, W.res.lamp[0], lamps.map(([x, y]) => [x, 0.08, y, 0, 1, 0.26, 0.16, 0.26])));
      g.add(instanced(W.res.post ||= new T.CylinderGeometry(0.04, 0.06, 1.6, 6), W.res.lamp[0], lamps.map(([x, y]) => [x, 0.9, y])));
      g.add(instanced(bx, W.res.lamp[1], lamps.map(([x, y]) => [x, 1.82, y, 0.78, 1, 0.22, 0.3, 0.22]), false));
      g.add(instanced(W.res.capG ||= new T.ConeGeometry(0.22, 0.16, 4), W.res.lamp[0], lamps.map(([x, y]) => [x, 2.04, y, 0.78])));
      lamps.forEach(l => W.lamps.push(l));
    }
    // bâtiments dont le coin est dans ce bloc
    for (const b of m.buildings) if (b.x >= x0 && b.x < x1 && b.y >= y0 && b.y < y1) {
      // bâtiments plus hauts (proportions plus proches du réel : maison ≈ 3 personnages)
      b._vs = m.kind === 'int' ? 1 : (VSCALE[b.kind] || 1.3);
      const bg = buildBuilding(b, W); if (b._vs !== 1 && !(b.flat && b.kind === 'office')) bg.scale.y = b._vs; g.add(bg);
      try { addContactShadow(W, g, b); } catch (e) { }
    }
    return g;
  }
  // Bâtiment : façade (murs + fenêtres du dessin 2D), vrai toit à deux pans couvert des tuiles du dessin,
  // fenêtres lumineuses la nuit, débord de toit et soubassement
  /* ---------- Bâtiments : détails en relief ----------
     La façade dessinée reste la même, mais on lui ajoute du volume :
     soubassement en pierre, poteaux d'angle, appuis et linteaux autour des vraies
     fenêtres (repérées sur le dessin), volets, toit épais avec faîtage, rives et
     gouttière, cheminée, auvent et lanternes à la porte ; bandeaux d'étage,
     marquise et équipements de toit pour les grands bâtiments. */
  function avgColor(cv) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { if (d[i + 3] < 200) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    n = n || 1; const h = v => Math.round(v / n).toString(16).padStart(2, '0'); return '#' + h(r) + h(g) + h(b);
  }
  function stoneCanvas() {
    const c = mkCanvas(64, 32), x = c.getContext('2d'), r = rng(12); x.fillStyle = '#8a8478'; x.fillRect(0, 0, 64, 32);
    for (let row = 0; row < 4; row++) { let xx = -(row % 2) * 6; while (xx < 64) { const w = 9 + Math.floor(r() * 8), v = 120 + Math.floor(r() * 50); x.fillStyle = `rgb(${v},${v - 6},${v - 16})`; x.fillRect(xx + 1, row * 8 + 1, w - 1, 7); xx += w; } }
    return c;
  }
  function brickCanvas() {
    const c = mkCanvas(32, 32), x = c.getContext('2d'), r = rng(13); x.fillStyle = '#d8c8b0'; x.fillRect(0, 0, 32, 32);
    for (let row = 0; row < 8; row++) for (let k = -1; k < 4; k++) { const v = r(); x.fillStyle = v < 0.3 ? '#9a4a3a' : v < 0.7 ? '#b05a42' : '#8a4234'; x.fillRect(k * 10 + (row % 2) * 5 + 1, row * 4 + 1, 9, 3); }
    return c;
  }
  function shutterCanvas(col) {
    const c = mkCanvas(16, 32), x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 16, 32);
    x.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 3; y < 30; y += 3) x.fillRect(2, y, 12, 1);
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.strokeRect(0.5, 0.5, 15, 31); return c;
  }
  // vitres de la façade : zones connexes du masque d'émission, regroupées par fenêtre
  function findWindows(od) {
    const W0 = od.width, H0 = od.height, st = 2, gw = Math.floor(W0 / st), gh = Math.floor(H0 / st);
    const on = (x, y) => od.data[((y * st) * W0 + x * st) * 4] > 128, seen = new Uint8Array(gw * gh); let out = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      if (seen[y * gw + x] || !on(x, y)) continue;
      let x0 = x, x1 = x, y0 = y, y1 = y; const q = [[x, y]]; seen[y * gw + x] = 1;
      while (q.length) { const [a, c] = q.pop(); if (a < x0) x0 = a; if (a > x1) x1 = a; if (c < y0) y0 = c; if (c > y1) y1 = c;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = a + dx, ny = c + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh || seen[ny * gw + nx] || !on(nx, ny)) continue; seen[ny * gw + nx] = 1; q.push([nx, ny]); } }
      out.push([x0, y0, x1 + 1, y1 + 1]);
    }
    // les carreaux d'une même fenêtre (séparés par des croisillons) ne font qu'un
    let merged = true;
    while (merged) { merged = false;
      for (let i = 0; i < out.length && !merged; i++) for (let j = i + 1; j < out.length && !merged; j++) { const A = out[i], B = out[j];
        if (A[0] <= B[2] + 3 && B[0] <= A[2] + 3 && A[1] <= B[3] + 3 && B[1] <= A[3] + 3) { out[i] = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])]; out.splice(j, 1); merged = true; } } }
    return out.filter(([a, b, c, d]) => c - a >= 3 && d - b >= 3).map(([a, b, c, d]) => ({ x0: a / gw, x1: c / gw, y0: b / gh, y1: d / gh }));
  }
  /* ---------- Matières réalistes : murs selon la ville, tuiles en relief, vitres ---------- */
  const WALL_STYLES = {
    neige: ['bois', 'pierre', 'bois'], desert: ['crepi', 'crepi', 'pierre'], plage: ['crepi', 'bois', 'crepi'],
    volcan: ['pierre', 'brique'], montagne: ['pierre', 'bois', 'pierre', 'crepi'], marais: ['bois', 'colombage'], jungle: ['bois', 'crepi'],
    envers: ['bois', 'pierre', 'colombage'], cendre: ['pierre', 'brique', 'pierre'], ruine: ['pierre'], abysse: ['pierre'], grotte: ['pierre'], avant: ['crepi', 'bois', 'crepi'], reve: ['crepi'], neo: ['crepi'], unae: ['pierre', 'bois'], tour: ['pierre', 'crepi'], def: ['crepi', 'colombage', 'brique', 'pierre', 'bois', 'crepi']
  };
  const CREPI = { def: ['#efe6d2', '#f2dcc4', '#e8e0cc', '#f0e4c0', '#e6d8d0'], desert: ['#e8cfa0', '#e2c08a', '#eed8b0'], plage: ['#f6f2ea', '#eef4f2', '#f4ecdc'], avant: ['#f6f2ea', '#eef4f2', '#f4ecdc'], reve: ['#f4dcef', '#dce6f8', '#e8f4e4', '#f8ecd8'], neo: ['#f8f8fa', '#eef6f8', '#f2f8f0'], envers: ['#8a8278', '#7a746e'], tour: ['#e8e2d6'] };
  const BOIS = { def: ['#a86a4a', '#8a6a4a', '#6a7a8a', '#9a5a4a', '#c8b89a'], neige: ['#8a4a3a', '#6a5040', '#4a5a6a'], plage: ['#a8c8d8', '#e8d8b8', '#b8d8c0'], avant: ['#a8c8d8', '#e8d8b8', '#b8d8c0'], envers: ['#3e3446', '#4a3a3a', '#34403a'], unae: ['#8a6a4a', '#7a5a3a', '#9a7a52'] };
  function wallStyle(b, m) {
    const pal = (m.palAt ? m.palAt(b.x, b.y) : m.pal) || 'def', h = hashStr((m.id || '') + ':' + b.x + ',' + b.y);
    const list = WALL_STYLES[pal] || WALL_STYLES.def, kind = list[h % list.length];
    const pick = (o) => { const l = o[pal] || o.def; return l[(h >>> 4) % l.length]; };
    return { kind, col: kind === 'crepi' || kind === 'colombage' ? pick(CREPI) : kind === 'bois' ? pick(BOIS) : null, seed: h, dark: ['volcan', 'envers', 'cendre', 'ruine', 'abysse', 'grotte'].includes(pal) };
  }
  // motif de mur dessiné en unités du monde (sx, sy : pixels par unité) ; renvoie couleur et relief
  function wallPattern(w, h, sx, sy, st, Hw, Wu) {
    const C = mkCanvas(w, h), c = C.getContext('2d'), Hc = mkCanvas(w, h), hc = Hc.getContext('2d'), r = rng(st.seed + 5);
    const R = (x, y, ww, hh, col, hv) => { c.fillStyle = col; c.fillRect(x * sx, h - (y + hh) * sy, ww * sx, hh * sy); if (hv != null) { hc.fillStyle = `rgb(${hv},${hv},${hv})`; hc.fillRect(x * sx, h - (y + hh) * sy, ww * sx, hh * sy); } };
    const vary = (hex, k) => { const [a, b2, d] = hex2rgb(hex), f = 1 + (r() - 0.5) * k; return `rgb(${Math.min(255, a * f) | 0},${Math.min(255, b2 * f) | 0},${Math.min(255, d * f) | 0})`; };
    const speck = (n, a) => { for (let i = 0; i < n; i++) { const v = r() < 0.5 ? 0 : 255; c.fillStyle = `rgba(${v},${v},${v},${a * r()})`; const s2 = 1 + r() * 1.6; c.fillRect(r() * w, r() * h, s2, s2); } };
    hc.fillStyle = '#808080'; hc.fillRect(0, 0, w, h);
    if (st.kind === 'brique') {
      R(0, 0, Wu, Hw, '#cfc6b8', 70); const bh = 0.075, bl = 0.22;
      for (let y = 0, row = 0; y < Hw; y += bh, row++) for (let x = -(row % 2) * bl / 2; x < Wu; x += bl) { const v = r(); R(x + 0.008, y + 0.008, bl - 0.016, bh - 0.016, vary(v < 0.25 ? '#8e4434' : v < 0.7 ? '#a8533e' : '#b8664a', 0.18), 150 + (r() * 40 | 0)); }
      speck(w * h / 40, 0.12);
    } else if (st.kind === 'pierre') {
      R(0, 0, Wu, Hw, st.dark ? '#4a4448' : '#c8c0b0', 60);
      for (let y = 0; y < Hw;) { const ch = 0.16 + r() * 0.1; for (let x = -r() * 0.3; x < Wu;) { const cw2 = 0.22 + r() * 0.32, base = st.dark ? ['#5e585c', '#6a6266', '#545056'] : ['#a8a090', '#b8ae9a', '#9a9488', '#c0b6a2', '#8e8a80'];
        R(x + 0.012, y + 0.012, cw2 - 0.024, ch - 0.024, vary(base[(r() * base.length) | 0], 0.16), 140 + (r() * 70 | 0)); x += cw2; } y += ch; }
      speck(w * h / 25, 0.18);
    } else if (st.kind === 'appareil') {
      // pierre de taille : grands blocs réguliers, joints fins
      R(0, 0, Wu, Hw, dhex(st.col, 0.2), 70); const bh = 0.3, bl = 0.62;
      for (let y = 0, row = 0; y < Hw; y += bh, row++) for (let x = -(row % 2) * bl / 2; x < Wu; x += bl) R(x + 0.01, y + 0.01, bl - 0.02, bh - 0.02, vary(st.col, 0.06), 160 + (r() * 20 | 0));
      speck(w * h / 30, 0.08);
      if (st.gold) { R(0, Hw - 0.12, Wu, 0.06, '#c9a845', 200); R(0, 0.3, Wu, 0.05, '#c9a845', 200); }
    } else if (st.kind === 'bois') {
      const ph = 0.14; R(0, 0, Wu, Hw, dhex(st.col, 0.3), 60);
      for (let y = 0; y < Hw; y += ph) { const col = vary(st.col, 0.08); R(0, y, Wu, ph, col);
        const gy0 = h - (y + ph) * sy, gy1 = h - y * sy, gr = hc.createLinearGradient(0, gy0, 0, gy1); gr.addColorStop(0, '#606060'); gr.addColorStop(0.85, '#d0d0d0'); gr.addColorStop(1, '#303030'); hc.fillStyle = gr; hc.fillRect(0, gy0, w, gy1 - gy0);
        c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(0, gy1 - Math.max(1, sy * 0.018), w, Math.max(1, sy * 0.018));
        for (let k = 0; k < 6; k++) { c.fillStyle = 'rgba(0,0,0,.06)'; c.fillRect(r() * w, gy0 + r() * (gy1 - gy0), 10 + r() * 40, 1); } }
      for (let x = 1.6 + r(); x < Wu; x += 1.6 + r() * 0.8) R(x, 0, 0.012, Hw, 'rgba(0,0,0,.25)');
    } else {
      // crépi, et colombages posés dessus
      R(0, 0, Wu, Hw, st.col, 128);
      for (let i = 0; i < 18; i++) { const x = r() * w, y = r() * h, rr = 10 + r() * 40, g2 = c.createRadialGradient(x, y, 0, x, y, rr); g2.addColorStop(0, `rgba(${r() < 0.5 ? '120,100,80' : '255,255,255'},${0.05 + r() * 0.05})`); g2.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g2; c.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
      speck(w * h / 10, 0.07);
      for (let i = 0; i < w * h / 30; i++) { const v = 118 + (r() * 22 | 0), s3 = 2 + r() * 3; hc.fillStyle = `rgba(${v},${v},${v},.5)`; hc.beginPath(); hc.arc(r() * w, r() * h, s3, 0, 7); hc.fill(); }
      if (st.kind === 'colombage') {
        const beam = '#5a3e2a', bw2 = 0.09, B2 = (x, y, ww, hh) => R(x, y, ww, hh, vary(beam, 0.12), 190);
        B2(0, 0.26, Wu, bw2); B2(0, Hw - bw2, Wu, bw2); if (Hw > 1.5) B2(0, Hw * 0.52, Wu, bw2 * 0.9);
        const posts = Math.max(2, Math.round(Wu / 1.1)); for (let k = 0; k <= posts; k++) B2(k * (Wu - bw2) / posts, 0.26, bw2, Hw - 0.26);
        c.save(); c.lineWidth = bw2 * sx * 0.9; c.lineCap = 'butt'; hc.save(); hc.lineWidth = c.lineWidth;
        for (let k = 0; k < posts; k++) if ((k + st.seed) % 2 === 0) { const xa = k * (Wu - bw2) / posts + bw2, xb = (k + 1) * (Wu - bw2) / posts, ya = 0.3, yb = Math.min(Hw - bw2, Hw > 1.5 ? Hw * 0.52 : Hw - bw2);
          for (const [cc, col] of [[c, vary(beam, 0.1)], [hc, '#bebebe']]) { cc.strokeStyle = col; cc.beginPath(); if (k % 4 === 0) { cc.moveTo(xa * sx, h - ya * sy); cc.lineTo(xb * sx, h - yb * sy); } else { cc.moveTo(xb * sx, h - ya * sy); cc.lineTo(xa * sx, h - yb * sy); } cc.stroke(); } }
        c.restore(); hc.restore();
      }
    }
    // salissures au pied du mur et ombre sous le toit
    const gd = c.createLinearGradient(0, h, 0, h - 0.5 * sy); gd.addColorStop(0, 'rgba(60,50,40,.3)'); gd.addColorStop(1, 'rgba(60,50,40,0)'); c.fillStyle = gd; c.fillRect(0, h - 0.5 * sy, w, 0.5 * sy);
    const gt = c.createLinearGradient(0, 0, 0, 0.35 * sy); gt.addColorStop(0, 'rgba(0,0,0,.28)'); gt.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gt; c.fillRect(0, 0, w, 0.35 * sy);
    return { C, Hc };
  }
  // façade : le dessin d'origine (fenêtres, porte) sur le nouveau mur ; seules les zones de mur clair sont remplacées
  function restyleFacade(wallC, st, bw, Hw) {
    const k = 2, w = wallC.width * k, h = wallC.height * k, F = mkCanvas(w, h), f = F.getContext('2d'); f.imageSmoothingEnabled = false; f.drawImage(wallC, 0, 0, w, h);
    const { C, Hc } = wallPattern(w, h, w / bw, h / Hw, st, Hw, bw), src = f.getImageData(0, 0, w, h), pat = C.getContext('2d').getImageData(0, 0, w, h), hp = Hc.getContext('2d').getImageData(0, 0, w, h), D = src.data;
    for (let i = 0; i < D.length; i += 4) { const r2 = D[i], g2 = D[i + 1], b2 = D[i + 2], mx = Math.max(r2, g2, b2), mn = Math.min(r2, g2, b2);
      const wall = D[i + 3] > 200 && mn > 168 && mx - mn < 52 && !(b2 > r2 + 30);
      if (wall) { D[i] = pat.data[i]; D[i + 1] = pat.data[i + 1]; D[i + 2] = pat.data[i + 2]; } else { hp.data[i] = hp.data[i + 1] = hp.data[i + 2] = 150; } }
    const Hraw = mkCanvas(w, h); Hraw.getContext('2d').drawImage(Hc, 0, 0);
    f.putImageData(src, 0, 0); Hc.getContext('2d').putImageData(hp, 0, 0);
    return { F, B: Hc, side: C, sideB: Hraw };
  }
  // tuiles en relief (canal ou ardoise) sur un pan : rangées qui se chevauchent, teinte de chaque tuile un peu différente
  function roofTiles(D, colHex, kind, seed) {
    const pos = [], col = [], r = rng(seed), base = hex2rgb(colHex).map(v => v / 255);
    const slope = (back) => { const z0 = back ? D.Bk : D.F, dz = D.Z - z0, dy = D.Y1 - D.Y0, len = Math.hypot(dz, dy), ny = Math.abs(dz) / len, nz = (back ? -1 : 1) * dy / len;
      const P = (x, t, o) => [x, D.Y0 + dy * t + ny * o, z0 + dz * t + nz * o];
      const rows = Math.max(4, Math.round(len / (kind === 'ardoise' ? 0.17 : 0.21))), tw = kind === 'ardoise' ? 0.24 : 0.2, nt = Math.max(3, Math.round((D.R - D.L) / tw)), tws = (D.R - D.L) / nt, seg = kind === 'ardoise' ? 1 : 3, lift = kind === 'ardoise' ? 0.025 : 0.045;
      for (let row = 0; row < rows; row++) { const t0 = row / rows, t1 = Math.min(1, (row + 1.25) / rows), off = (row % 2) * 0.5;
        for (let k = -1; k < nt; k++) { const xa = Math.max(D.L, D.L + (k + off) * tws), xb = Math.min(D.R, D.L + (k + 1 + off) * tws); if (xb - xa < 0.01) continue;
          const v = 0.82 + r() * 0.3, tint = [v * (0.97 + r() * 0.06), v, v * (0.95 + r() * 0.08)], eave = 0.78 + 0.22 * Math.min(1, t0 * 3), gap = kind === 'ardoise' ? 0.008 : 0, tl = (r() - 0.5) * 0.012;
          const cv = (u, up) => { const s2 = eave * (up ? 1.0 : 0.82); return [base[0] * tint[0] * s2, base[1] * tint[1] * s2, base[2] * tint[2] * s2]; };
          for (let sg = 0; sg < seg; sg++) { const ua = sg / seg, ub = (sg + 1) / seg, x0 = xa + gap + (xb - xa - 2 * gap) * ua, x1 = xa + gap + (xb - xa - 2 * gap) * ub;
            const bump = u => (kind === 'ardoise' ? 0 : 0.05 * Math.sin(Math.PI * u)), oa = 0.012 + bump(ua), ob = 0.012 + bump(ub);
            const A = P(x0, t0, oa + lift + tl), B2 = P(x1, t0, ob + lift + tl), C2 = P(x1, t1, ob), E = P(x0, t1, oa);
            const ca = cv(ua, 0), cb = cv(ub, 0), cc = cv(ub, 1), ce = cv(ua, 1);
            const quad = (a, b3, c3, d, q1, q2, q3, q4) => { if (back) { pos.push(...a, ...c3, ...b3, ...a, ...d, ...c3); col.push(...q1, ...q3, ...q2, ...q1, ...q4, ...q3); } else { pos.push(...a, ...b3, ...c3, ...a, ...c3, ...d); col.push(...q1, ...q2, ...q3, ...q1, ...q3, ...q4); } };
            quad(A, B2, C2, E, ca, cb, cc, ce);
            // tranche de la tuile (bord bas), plus sombre
            const A0 = P(x0, t0, 0.012 + bump(ua) * 0.3), B0 = P(x1, t0, 0.012 + bump(ub) * 0.3), dk = ca.map(v2 => v2 * 0.45);
            quad(A0, B0, B2, A, dk, dk, dk, dk);
          } } } };
    slope(false); slope(true);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }
  let ENV = null;
  function envMap() {
    if (ENV || !R) return ENV;
    const c = mkCanvas(256, 128), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#6a9ad8'); g.addColorStop(0.42, '#cfe4f4'); g.addColorStop(0.5, '#f4f0e8'); g.addColorStop(0.56, '#8a9a7a'); g.addColorStop(1, '#4a5040'); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    x.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(i * 30 + 10, 22 + (i % 3) * 8, 18, 5, 0, 0, 7); x.fill(); }
    const t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.encoding = T.sRGBEncoding;
    const pm = new T.PMREMGenerator(R); ENV = pm.fromEquirectangular(t).texture; pm.dispose(); t.dispose(); return ENV;
  }
  function detailKit(W, g) {
    const M = W.res.detM ||= {}, mat = (k, o) => (M[k] ||= std(o)), bx = W.res.bevel ||= bevelBox(0.06), box = W.res.box ||= new T.BoxGeometry(1, 1, 1);
    const add = (geo, m, sx, sy, sz, x, y, z, ry = 0, rz = 0, rx = 0, cast = true) => { const o = new T.Mesh(geo, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = cast; o.receiveShadow = true; g.add(o); return o; };
    const lantern = () => { const L = M.lantern ||= std({ color: '#fff4d0', emissive: '#ffc46a', emissiveIntensity: 0.3, transparent: true, opacity: 0.95 }); if (!W.lampHeads.includes(L)) W.lampHeads.push(L); return L; };
    return { mat, bx, box, add, lantern, cyl: W.res.cylG ||= new T.CylinderGeometry(0.5, 0.5, 1, 12) };
  }
  function houseDetails(b, W, g, D) {
    const { mat, bx, box, add, lantern, cyl } = detailKit(W, g), R2 = rng(hashStr('maison' + b.x + ',' + b.y));
    const bw = b.w - 0.06, fx = D.cxm - bw / 2, house = !['gym', 'league', 'center', 'shop', 'mart'].includes(b.kind);
    const roofCol = avgColor(D.roofC), rdark = mat('rd' + roofCol, { color: dhex(roofCol, 0.35), roughness: 0.8 }), post = mat('post' + D.wall, { color: dhex(D.wall, 0.32), roughness: 0.85 });
    // soubassement de pierre et poteaux d'angle
    add(bx, mat('stone', { map: ctex(stoneCanvas()), roughness: 0.95 }), bw + 0.12, 0.26, D.depth + 0.12, D.cxm, 0.13, D.zb + D.depth / 2);
    for (const px of [fx + 0.06, fx + bw - 0.06]) for (const pz of [D.zf, D.zb]) add(bx, post, 0.14, D.Hw, 0.14, px, D.Hw / 2, pz);
    // fenêtres : appui, linteau, volets
    const sill = mat('sill', { color: '#ece4d4', roughness: 0.8 }), sc = ['#3a6a8a', '#5a8a4a', '#8a4a3a', '#6a5a8a', '#2f4f6f'][hashStr(b.kind + b.x + b.y) % 5];
    const shut = mat('shut' + sc, { map: ctex(shutterCanvas(sc)), roughness: 0.8 });
    const trimC = D.st && D.st.kind === 'bois' ? '#f4f0e6' : D.st && D.st.kind === 'colombage' ? '#5a3e2a' : '#f0ebe0', trim = mat('trim' + trimC, { color: trimC, roughness: 0.6 });
    const glass = mat('glass', { color: '#20303e', metalness: 0.9, roughness: 0.06, envMap: envMap(), envMapIntensity: 1.2, transparent: true, opacity: 0.5, depthWrite: false });
    W.glass ||= []; if (!W.glass.includes(glass)) W.glass.push(glass);
    for (const w of findWindows(D.od)) {
      const x0 = fx + w.x0 * bw, x1 = fx + w.x1 * bw, yt = D.Hw * (1 - w.y0), yb = D.Hw * (1 - w.y1), ww = x1 - x0, cx = (x0 + x1) / 2, wh = yt - yb, cy = (yt + yb) / 2;
      if (yb < 0.2 || ww > 2.4 || wh < 0.08) continue;
      add(bx, sill, ww + 0.16, 0.06, 0.16, cx, yb - 0.04, D.zf + 0.07);
      add(box, sill, ww + 0.12, 0.06, 0.07, cx, yt + 0.035, D.zf + 0.035, 0, 0, 0, false);
      // embrasure : cadre en relief, croisillons, vitre qui reflète le ciel
      const ft = 0.045, fd = 0.05;
      add(box, trim, ft, wh + ft, fd, x0 - ft / 2 + 0.01, cy, D.zf + fd / 2, 0, 0, 0, false); add(box, trim, ft, wh + ft, fd, x1 + ft / 2 - 0.01, cy, D.zf + fd / 2, 0, 0, 0, false);
      add(box, trim, ww, 0.03, 0.02, cx, cy, D.zf + 0.02, 0, 0, 0, false); add(box, trim, 0.025, wh, 0.02, cx, cy, D.zf + 0.02, 0, 0, 0, false);
      add(W.res.planeG ||= new T.PlaneGeometry(1, 1), glass, ww, wh, 1, cx, cy, D.zf + 0.012, 0, 0, 0, false);
      if (house && ww < 0.9) { const sw = Math.min(0.24, ww * 0.5), sh = yt - yb; for (const sx of [x0 - sw / 2 - 0.02, x1 + sw / 2 + 0.02]) add(box, shut, sw, sh, 0.03, sx, (yt + yb) / 2, D.zf + 0.025, 0, 0, 0, false); }
    }
    // toit : épaisseur, faîtage, rives, gouttière
    for (const zz of [D.F, D.Bk]) add(box, rdark, D.R - D.L, 0.1, 0.08, (D.L + D.R) / 2, D.Y0 - 0.04, zz);
    add(cyl, rdark, 0.15, D.R - D.L + 0.04, 0.15, (D.L + D.R) / 2, D.Y1 + 0.02, D.Z, 0, Math.PI / 2);
    const sl = Math.hypot(D.F - D.Z, D.Y1 - D.Y0), ang = Math.atan2(D.Y1 - D.Y0, D.F - D.Z);
    for (const xx of [D.L, D.R]) { add(box, rdark, 0.08, 0.1, sl, xx, (D.Y0 + D.Y1) / 2, (D.F + D.Z) / 2, 0, 0, ang); add(box, rdark, 0.08, 0.1, sl, xx, (D.Y0 + D.Y1) / 2, (D.Bk + D.Z) / 2, 0, 0, -ang); }
    const metal = mat('gutter', { color: '#8a8e96', metalness: 0.5, roughness: 0.4 });
    add(cyl, metal, 0.07, D.R - D.L, 0.07, (D.L + D.R) / 2, D.Y0 - 0.12, D.F + 0.02, 0, Math.PI / 2, 0, false);
    add(cyl, metal, 0.06, D.Y0, 0.06, fx + bw + 0.04, D.Y0 / 2, D.zf + 0.05, 0, 0, 0, false);
    // cheminée de briques sur le pan arrière
    if (house && R2() < 0.75) {
      const cx = D.L + 0.7 + R2() * Math.max(0.1, D.R - D.L - 1.4), cz = D.Z - 0.4 * (D.Z - D.Bk), ry = D.Y0 + (D.Y1 - D.Y0) * (cz - D.Bk) / (D.Z - D.Bk);
      const brick = mat('brick', { map: ctex(brickCanvas()), bumpMap: ctex(brickCanvas()), bumpScale: 0.6, roughness: 0.9 }), capM = mat('cap', { color: '#6a625a', roughness: 0.85 });
      add(box, brick, 0.34, 1.0, 0.34, cx, ry + 0.25, cz);
      add(box, brick, 0.42, 0.1, 0.42, cx, ry + 0.72, cz); add(box, brick, 0.38, 0.08, 0.38, cx, ry + 0.8, cz);
      add(box, capM, 0.44, 0.04, 0.44, cx, ry + 0.86, cz);
      add(box, mat('flash', { color: '#4a4e56', metalness: 0.5, roughness: 0.5 }), 0.4, 0.05, 0.42, cx, ry + 0.02, cz, 0, 0, 0, false);
      const pot = W.res.potG ||= (() => { const pts = [[0.07, 0], [0.075, 0.12], [0.06, 0.16], [0.07, 0.2], [0.05, 0.2]].map(([a, b2]) => new T.Vector2(a, b2)); return new T.LatheGeometry(pts, 12); })();
      const potM = mat('pot', { color: '#b0603e', roughness: 0.8, side: T.DoubleSide });
      add(pot, potM, 1, 1, 1, cx - 0.08, ry + 0.88, cz); add(pot, potM, 0.9, 0.85, 0.9, cx + 0.09, ry + 0.88, cz + 0.02);
      (W.chimneys ||= []).push([cx, (ry + 1.08) * (b._vs || 1), cz, R2() * 10]);
    }
    // porte : auvent sur consoles et deux lanternes
    const doorTop = Math.min(D.Hw * 0.85, D.Hw * TS / D.wallHpx + 0.04);
    const HV = D.HV || {}, plainAwning = !HV.veranda && !['shop', 'center', 'gym', 'league'].includes(b.kind);
    if (plainAwning) { add(box, rdark, 1.25, 0.06, 0.55, b.door[0], doorTop + 0.14, D.zf + 0.27, 0, 0, 0.28);
      for (const s of [-0.5, 0.5]) add(box, post, 0.05, 0.22, 0.05, b.door[0] + s, doorTop + 0.02, D.zf + 0.12, 0, 0, -0.6, false); }
    for (const s of [-0.72, 0.72]) { add(box, mat('lampF', { color: '#2c2c34', metalness: 0.6, roughness: 0.4 }), 0.13, 0.04, 0.13, b.door[0] + s, doorTop + 0.02, D.zf + 0.07, 0, 0, 0, false);
      add(box, lantern(), 0.1, 0.16, 0.1, b.door[0] + s, doorTop - 0.08, D.zf + 0.07, 0, 0, 0, false); }
    // encadrement de porte
    for (const s of [-0.36, 0.36]) add(box, trim, 0.07, doorTop + 0.02, 0.06, b.door[0] + s, (doorTop + 0.02) / 2, D.zf + 0.03, 0, 0, 0, false);
    add(box, trim, 0.8, 0.08, 0.07, b.door[0], doorTop + 0.04, D.zf + 0.035, 0, 0, 0, false);
    // emblème du toit (centre, boutique, labo...) : médaillon posé sur les tuiles
    if (D.tiled && ['center', 'shop', 'lab', 'gym', 'league'].includes(b.kind)) {
      const S2 = D.roofC.width / b.w / TS, ex = D.roofC.width / 2, ey = D.roofPx * 0.45 * S2, rr = 9 * S2, ec = mkCanvas(64, 64), e2 = ec.getContext('2d');
      e2.beginPath(); e2.arc(32, 32, 31, 0, 7); e2.clip(); e2.drawImage(D.roofC, ex - rr, ey - rr, rr * 2, rr * 2, 0, 0, 64, 64);
      e2.lineWidth = 3; e2.strokeStyle = 'rgba(40,30,30,.6)'; e2.beginPath(); e2.arc(32, 32, 30, 0, 7); e2.stroke();
      const t = 0.55, dz = D.Z - D.F, dy = D.Y1 - D.Y0, len = Math.hypot(dz, dy), ny = -dz / len, nz = dy / len;
      add(W.res.discG ||= new T.CircleGeometry(0.5, 28), std({ map: ctex(ec), transparent: true, roughness: 0.5 }), 0.8, 0.8, 1, D.cxm, D.Y0 + dy * t + ny * 0.1, D.F + dz * t + nz * 0.1, 0, 0, -Math.asin(ny), false);
    }
    try { moreDetails(b, W, g, D, doorTop, { mat, bx, box, add, cyl, trim, rdark, post, glass, R2, fx, bw }); } catch (e) { console.warn('détails +', e); }
    // arènes et Ligue : colonnes de part et d'autre de l'entrée
    if (b.kind === 'gym' || b.kind === 'league') {
      const col = mat('column', { color: '#ece6dc', roughness: 0.55 });
      for (const s of [-0.95, 0.95]) { add(cyl, col, 0.24, D.Hw * 0.95, 0.24, b.door[0] + s, D.Hw * 0.475, D.zf + 0.2); add(bx, col, 0.34, 0.1, 0.34, b.door[0] + s, D.Hw * 0.95 + 0.05, D.zf + 0.2); add(bx, col, 0.34, 0.1, 0.34, b.door[0] + s, 0.05, D.zf + 0.2); }
    }
  }
  // formes des maisons (étage, lucarnes, véranda) et signes des bâtiments publics
  function moreDetails(b, W, g, D, doorTop, K) {
    const { mat, bx, box, add, cyl, trim, rdark, post, glass, R2, fx, bw } = K, HV = D.HV || {}, wood = mat('deck', { color: '#9a7452', roughness: 0.85 });
    const tileM = mat('tileFlat' + D.roofCol, { color: D.roofCol, roughness: 0.8 });
    if (HV.etage) add(box, mat('band', { color: '#ece4d4', roughness: 0.7 }), bw + 0.06, 0.07, 0.09, D.cxm, D.Hw * HV.band - 0.02, D.zf + 0.045, 0, 0, 0, false);
    // lucarnes sur le pan avant : petit mur, fenêtre, toit à deux pans
    if (HV.lucarnes) {
      const dz = D.Z - D.F, dy = D.Y1 - D.Y0, n = bw > 4.5 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const x = n === 1 ? D.cxm + 0.9 : D.cxm + (k ? 1.3 : -1.3), t0 = 0.22, zd = D.F + dz * t0, yb = D.Y0 + dy * t0, hh = 0.62, tt = Math.min(0.95, t0 + hh / dy), zt = D.F + dz * tt, dd = zd - zt + 0.05;
        add(box, D.side, 0.78, hh + 0.12, dd, x, yb + (hh - 0.12) / 2, zd - dd / 2);
        const pr = W.res.prism3 ||= (() => { const c = new T.CylinderGeometry(0.5, 0.5, 1, 3, 1); c.rotateX(Math.PI / 2); c.rotateZ(Math.PI); c.translate(0, 0.25, 0); return c; })();
        add(pr, tileM, 1.08, 0.62, dd + 0.12, x, yb + hh - 0.01, zd - dd / 2 + 0.06);
        add(box, rdark, 0.07, 0.07, dd + 0.14, x, yb + hh + 0.45, zd - dd / 2 + 0.06, 0, 0, Math.PI / 4);
        const ww = 0.42, wh = 0.38, cy = yb + 0.34;
        add(W.res.planeG ||= new T.PlaneGeometry(1, 1), glass, ww, wh, 1, x, cy, zd + 0.004, 0, 0, 0, false);
        for (const s of [-1, 1]) add(box, trim, 0.05, wh + 0.05, 0.05, x + s * (ww / 2 + 0.02), cy, zd + 0.02, 0, 0, 0, false);
        add(box, trim, ww + 0.1, 0.05, 0.05, x, cy + wh / 2 + 0.02, zd + 0.02, 0, 0, 0, false); add(box, trim, ww + 0.14, 0.05, 0.1, x, cy - wh / 2 - 0.02, zd + 0.04, 0, 0, 0, false);
        add(box, trim, 0.025, wh, 0.02, x, cy, zd + 0.012, 0, 0, 0, false);
      }
    }
    // véranda : plancher, poteaux, garde-corps, appentis
    if (HV.veranda) {
      const L = D.cxm - bw / 2 + 0.15, Rr = D.cxm + bw / 2 - 0.15, dep = 0.85, zz = D.zf + dep, top = Math.min(D.Hw * 0.92, doorTop + 0.42);
      add(bx, wood, Rr - L + 0.1, 0.1, dep, (L + Rr) / 2, 0.05, D.zf + dep / 2);
      const posts = [L, Rr]; for (let x = L + 1.1; x < Rr - 0.5; x += 1.1) if (Math.abs(x - b.door[0]) > 0.55) posts.push(x);
      [b.door[0] - 0.5, b.door[0] + 0.5].forEach(x => posts.push(x));
      const pm = mat('vpost', { color: '#f2eee4', roughness: 0.7 });
      posts.forEach(x => add(box, pm, 0.08, top - 0.02, 0.08, x, top / 2, zz - 0.06));
      const sp = posts.slice().sort((a, c) => a - c);
      for (let i = 0; i < sp.length - 1; i++) { const a = sp[i], c = sp[i + 1]; if (a < b.door[0] && c > b.door[0]) continue;
        add(box, pm, c - a, 0.05, 0.05, (a + c) / 2, 0.48, zz - 0.06, 0, 0, 0, false);
        for (let x = a + 0.14; x < c - 0.08; x += 0.14) add(box, pm, 0.025, 0.36, 0.025, x, 0.29, zz - 0.06, 0, 0, 0, false); }
      const ang = Math.atan2(0.22, dep + 0.15); add(box, tileM, Rr - L + 0.3, 0.06, dep + 0.25, (L + Rr) / 2, top + 0.13, D.zf + dep / 2 + 0.05, 0, 0, ang);
      add(box, rdark, Rr - L + 0.32, 0.1, 0.04, (L + Rr) / 2, top + 0.02, zz + 0.12, 0, 0, 0, false);
    }
    // boutique : store rayé à lambrequin festonné et enseigne
    if (b.kind === 'shop') {
      const sc = mkCanvas(64, 32), x2 = sc.getContext('2d'); for (let i = 0; i < 8; i++) { x2.fillStyle = i % 2 ? '#fbf7ee' : D.roofCol; x2.fillRect(i * 8, 0, 8, 32); }
      const stripe = mat('stripe' + D.roofCol, { map: ctex(sc), roughness: 0.9, side: T.DoubleSide });
      const wdt = Math.min(bw - 0.4, 3.2), ang = 0.5;
      add(box, stripe, wdt, 0.03, 0.8, b.door[0], doorTop + 0.22, D.zf + 0.36, 0, 0, ang);
      const val = W.res.valG ||= (() => { const sh = new T.Shape(); sh.moveTo(0, 0); for (let i = 0; i <= 16; i++) { const x = i / 16; sh.lineTo(x, 0); } sh.lineTo(1, -0.1); for (let i = 16; i >= 0; i--) { const x = i / 16; sh.quadraticCurveTo(x + 1 / 32, -0.22, x, -0.1); } sh.lineTo(0, 0);
        const gg = new T.ShapeGeometry(sh); gg.translate(-0.5, 0, 0); return gg; })();
      add(val, stripe, wdt, 1, 1, b.door[0], doorTop + 0.03, D.zf + 0.72, 0, 0, 0, false);
      const sgn = mkCanvas(128, 32), s2 = sgn.getContext('2d'); s2.fillStyle = '#3a2a1e'; s2.fillRect(0, 0, 128, 32); s2.fillStyle = '#f6d05a'; s2.font = 'bold 20px sans-serif'; s2.textAlign = 'center'; s2.textBaseline = 'middle'; s2.fillText('BOUTIQUE', 64, 17);
      add(box, std({ map: ctex(sgn), roughness: 0.6 }), 1.5, 0.36, 0.05, b.door[0], D.Hw - 0.28, D.zf + 0.04, 0, 0, 0, false);
    }
    // centre de soins : marquise vitrée et caisson lumineux à croix
    if (b.kind === 'center') {
      const steel = mat('steel', { color: '#c8ccd2', metalness: 0.6, roughness: 0.35 });
      add(bx, glass, 2.0, 0.05, 0.9, b.door[0], doorTop + 0.2, D.zf + 0.45);
      add(box, steel, 2.04, 0.07, 0.06, b.door[0], doorTop + 0.18, D.zf + 0.9, 0, 0, 0, false);
      for (const s of [-0.95, 0.95]) add(box, steel, 0.05, 0.05, 0.9, b.door[0] + s, doorTop + 0.18, D.zf + 0.45, 0, 0, 0, false);
      const lc = mkCanvas(64, 64), l2 = lc.getContext('2d'); l2.fillStyle = '#ffffff'; l2.fillRect(0, 0, 64, 64); l2.fillStyle = '#e0505a'; l2.fillRect(24, 10, 16, 44); l2.fillRect(10, 24, 44, 16);
      const lm = mat('cross', { map: ctex(lc), emissive: '#ffffff', emissiveMap: ctex(lc), emissiveIntensity: 0.35, roughness: 0.4 }); if (!W.lampHeads.includes(lm)) W.lampHeads.push(lm);
      add(box, lm, 0.5, 0.5, 0.12, b.door[0] + 1.35, D.Hw - 0.35, D.zf + 0.08);
    }
    // labo : panneaux solaires et antenne parabolique
    if (b.kind === 'lab') {
      const dz = D.Z - D.Bk, dy = D.Y1 - D.Y0, ang = Math.atan2(dy, -dz), pc = mkCanvas(64, 32), p2 = pc.getContext('2d');
      p2.fillStyle = '#1a2a4a'; p2.fillRect(0, 0, 64, 32); p2.strokeStyle = '#8a9ab8'; p2.lineWidth = 1; for (let x = 0; x <= 64; x += 8) { p2.beginPath(); p2.moveTo(x, 0); p2.lineTo(x, 32); p2.stroke(); } for (let y = 0; y <= 32; y += 8) { p2.beginPath(); p2.moveTo(0, y); p2.lineTo(64, y); p2.stroke(); }
      const sol = mat('solar', { map: ctex(pc), metalness: 0.5, roughness: 0.25 });
      const dzf = D.Z - D.F, angF = Math.atan2(dy, dzf);
      const lenF = Math.hypot(dzf, dy), nyF = -dzf / lenF, nzF = dy / lenF, frame = mat('solarF', { color: '#c8ccd2', metalness: 0.6, roughness: 0.4 });
      for (const s of [-1.4, 0, 1.4]) { if (Math.abs(s) > bw / 2 - 0.9) continue; const t = 0.42, px = D.cxm + s, py = D.Y0 + dy * t + nyF * 0.17, pz = D.F + dzf * t + nzF * 0.17;
        add(box, frame, 1.28, 0.05, 0.86, px, py - nyF * 0.02, pz - nzF * 0.02, 0, 0, -angF); add(box, sol, 1.2, 0.03, 0.78, px, py + nyF * 0.02, pz + nzF * 0.02, 0, 0, -angF); }
      const dish = W.res.dishG ||= new T.SphereGeometry(0.35, 16, 8, 0, Math.PI * 2, 0, 1.0);
      add(cyl, mat('steel', { color: '#c8ccd2', metalness: 0.6, roughness: 0.35 }), 0.05, 0.5, 0.05, D.cxm + bw / 2 - 0.8, D.Y1 + 0.25, D.Z);
      add(dish, mat('dish', { color: '#eef0f2', roughness: 0.4, side: T.DoubleSide }), 1, 1, 1, D.cxm + bw / 2 - 0.8, D.Y1 + 0.55, D.Z, 0.6, 0, -2.2);
    }
    // arène et Ligue : marches, bannières aux couleurs du type
    if (b.kind === 'gym' || b.kind === 'league') {
      const stoneM = mat('stairs', { color: '#d8d0c0', roughness: 0.85 });
      for (let i = 0; i < 3; i++) add(bx, stoneM, 2.2 - i * 0.25, 0.08, 0.3 - i * 0.07 + 0.2, b.door[0], 0.04 + i * 0.08, D.zf + 0.32 - i * 0.07);
      const bc = (TC && b.type && TC[b.type]) || b.emblem || (b.kind === 'league' ? '#c9a845' : '#5a7ad8');
      const ban = mkCanvas(32, 96), x3 = ban.getContext('2d'); x3.fillStyle = bc; x3.fillRect(0, 0, 32, 84); x3.beginPath(); x3.moveTo(0, 84); x3.lineTo(16, 96); x3.lineTo(32, 84); x3.fill();
      x3.fillStyle = 'rgba(255,255,255,.85)'; x3.beginPath(); x3.moveTo(16, 30); x3.lineTo(26, 42); x3.lineTo(16, 54); x3.lineTo(6, 42); x3.closePath(); x3.fill(); x3.fillStyle = '#c9a845'; x3.fillRect(0, 0, 32, 4); x3.fillRect(0, 78, 32, 3);
      const bm = std({ map: ctex(ban), transparent: true, alphaTest: 0.5, roughness: 0.9, side: T.DoubleSide });
      for (const s of [-1.9, 1.9]) if (Math.abs(s) < bw / 2 - 0.2) { add(W.res.planeG ||= new T.PlaneGeometry(1, 1), bm, 0.42, 1.2, 1, b.door[0] + s, D.Hw - 0.78, D.zf + 0.06, 0, 0, 0, false); add(cyl, mat('rod', { color: '#3a3438', metalness: 0.6 }), 0.03, 0.55, 0.03, b.door[0] + s, D.Hw - 0.16, D.zf + 0.07, 0, Math.PI / 2, 0, false); }
    }
  }
  function flatMore(b, W, g, D, K) {
    const { mat, bx, box, add, cyl, R2, bw, top, metal } = K;
    if (b.kind === 'office') {
      // ailettes verticales en aluminium sur la façade, hall vitré au pied
      const fin = mat('fin', { color: '#c8d0dc', metalness: 0.7, roughness: 0.3 }), items = [];
      for (let x = D.cxm - bw / 2 + 0.05; x <= D.cxm + bw / 2; x += 0.5) items.push([x, D.Hw / 2 + 0.3, D.zf + 0.04, 0, 1, 0.04, D.Hw - 0.6, 0.08]);
      g.add(instanced(W.res.box, fin, items, false, true));
      add(box, mat('lobby', { color: '#1a2a3a', metalness: 0.8, roughness: 0.08, envMap: envMap() }), bw - 0.3, 0.55, 0.02, D.cxm, 0.3, D.zf + 0.01, 0, 0, 0, false);
    } else if (b.kind === 'factory') {
      // toit en sheds : versants de tôle ondulée, verrières tournées vers l'arrière
      const tc = mkCanvas(64, 64), t2 = tc.getContext('2d'); for (let x = 0; x < 64; x += 4) { t2.fillStyle = x % 8 ? '#9aa0a8' : '#7a8088'; t2.fillRect(x, 0, 4, 64); }
      const tin = mat('tin', { map: ctex(tc), metalness: 0.5, roughness: 0.45, bumpMap: ctex(tc), bumpScale: 0.4 }), gl = mat('shedGlass', { color: '#8ab8d8', metalness: 0.5, roughness: 0.15, envMap: envMap(), emissive: '#ffd890', emissiveIntensity: 0 });
      if (!W.windows.includes(gl)) W.windows.push(gl);
      const n = Math.max(2, Math.round(D.depth / 1.1)), dz = D.depth / n, hh = 0.5;
      for (let i = 0; i < n; i++) { const z0 = D.zf - i * dz, z1 = z0 - dz, len = Math.hypot(dz, hh), ang = Math.atan2(hh, dz);
        add(box, tin, bw - 0.1, 0.04, len, D.cxm, top + hh / 2, (z0 + z1) / 2, 0, 0, ang);
        add(box, gl, bw - 0.1, hh, 0.03, D.cxm, top + hh / 2, z1 + 0.015, 0, 0, 0, false); }
      // tuyaux le long de la façade
      const pipe = mat('pipe', { color: '#8a7a6a', metalness: 0.5, roughness: 0.5 });
      add(cyl, pipe, 0.09, D.Hw - 0.2, 0.09, D.cxm - bw / 2 + 0.25, D.Hw / 2, D.zf + 0.08, 0, 0, 0, false);
      add(cyl, pipe, 0.07, bw * 0.6, 0.07, D.cxm, D.Hw - 0.3, D.zf + 0.08, 0, Math.PI / 2, 0, false);
    } else if (b.kind === 'casino') {
      // marquise d'entrée bordée d'ampoules, guirlande d'ampoules au bord du toit
      const bulb = mat('bulb', { color: '#fff0c0', emissive: '#ffc860', emissiveIntensity: 0.4, roughness: 0.3 }); if (!W.lampHeads.includes(bulb)) W.lampHeads.push(bulb);
      const sph = W.res.bulbG ||= new T.SphereGeometry(0.04, 8, 6), items = [];
      for (let x = D.cxm - bw / 2 + 0.1; x <= D.cxm + bw / 2; x += 0.2) items.push([x, D.Hw + 0.04, D.zf + 0.06]);
      const cw2 = 2.4; for (let x = b.door[0] - cw2 / 2; x <= b.door[0] + cw2 / 2; x += 0.16) items.push([x, 1.12, D.zf + 1.02]);
      for (let z = D.zf + 0.1; z <= D.zf + 1.02; z += 0.16) { items.push([b.door[0] - cw2 / 2, 1.12, z]); items.push([b.door[0] + cw2 / 2, 1.12, z]); }
      g.add(instanced(sph, bulb, items, false, false));
      add(bx, mat('marquee', { color: '#8a1a3a', roughness: 0.5 }), cw2, 0.16, 1.0, b.door[0], 1.24, D.zf + 0.52);
      add(box, mat('gold', { color: '#c9a845', metalness: 0.8, roughness: 0.3 }), cw2 + 0.04, 0.05, 1.02, b.door[0], 1.34, D.zf + 0.52, 0, 0, 0, false);
      const red = mat('carpet', { color: '#a01a2a', roughness: 0.9 }); add(box, red, 1.0, 0.02, 1.2, b.door[0], 0.01, D.zf + 0.6, 0, 0, 0, false);
    } else if (b.kind === 'mall') {
      // grande verrière d'entrée en avancée
      const gl = mat('skyGlass2', { color: '#9fd4f0', roughness: 0.08, metalness: 0.4, envMap: envMap(), transparent: true, opacity: 0.5 }), fr = mat('mallFr', { color: '#e8ecf0', metalness: 0.5, roughness: 0.3 });
      add(box, gl, 2.4, 1.3, 0.04, b.door[0], 0.75, D.zf + 0.9, 0, 0, 0, false);
      for (const sxx of [-1.2, 1.2]) add(box, gl, 0.04, 1.3, 0.9, b.door[0] + sxx, 0.75, D.zf + 0.45, 0, 0, 0, false);
      add(box, gl, 2.44, 0.04, 0.94, b.door[0], 1.42, D.zf + 0.45, 0, 0, 0, false);
      for (const sxx of [-1.2, -0.4, 0.4, 1.2]) add(box, fr, 0.05, 1.42, 0.05, b.door[0] + sxx, 0.71, D.zf + 0.9, 0, 0, 0, false);
      add(box, fr, 2.5, 0.06, 0.06, b.door[0], 1.42, D.zf + 0.9, 0, 0, 0, false);
    }
  }
  function flatDetails(b, W, g, D) {
    const { mat, bx, box, add, cyl } = detailKit(W, g), R2 = rng(hashStr('tour' + b.x + ',' + b.y)), bw = b.w - 0.06;
    const ledge = mat('ledge' + b.kind, { color: b.kind === 'office' ? '#4a5568' : b.kind === 'factory' ? '#6a4a40' : '#ece4d4', roughness: 0.7, metalness: b.kind === 'office' ? 0.3 : 0 });
    // bandeaux entre les rangées de la façade
    if (b.kind !== 'office') for (let i = 1; i < b.h; i++) add(box, ledge, bw + 0.08, 0.05, 0.1, D.cxm, D.Hw * i / b.h, D.zf + 0.04, 0, 0, 0, false);
    // marquise d'entrée sur deux poteaux
    const rowH = D.Hw / b.h, dark = mat('canopy', { color: '#3a3e46', metalness: 0.5, roughness: 0.4 });
    if (b.kind === 'office' || b.kind === 'factory') { add(bx, dark, 1.9, 0.08, 0.85, b.door[0], rowH + 0.06, D.zf + 0.42);
      for (const s of [-0.85, 0.85]) add(cyl, dark, 0.06, rowH + 0.06, 0.06, b.door[0] + s, (rowH + 0.06) / 2, D.zf + 0.8, 0, 0, 0, false); }
    // toit : groupes de climatisation, réservoir d'eau, verrières ou bouches d'aération
    const top = D.Hw + 0.02, metal = mat('roofMetal', { color: '#b8bcc4', metalness: 0.4, roughness: 0.5 }), fan = mat('fan', { color: '#3a3e46', roughness: 0.6 });
    const spot = () => [D.cxm + (R2() - 0.5) * (bw - 1.2), D.zb + 0.5 + R2() * Math.max(0.1, D.depth - 1)];
    for (let k = 0; k < (b.kind === 'factory' ? 0 : 2 + Math.floor(R2() * 2)); k++) { const [x, z] = spot(); add(bx, metal, 0.55, 0.32, 0.4, x, top + 0.16, z); add(cyl, fan, 0.3, 0.03, 0.3, x, top + 0.33, z, 0, 0, 0, false); }
    try { flatMore(b, W, g, D, { mat, bx, box, add, cyl, R2, bw, top, metal }); } catch (e) { console.warn('immeuble +', e); }
    if (b.kind === 'office') {
      const [x, z] = spot(), wood = mat('tank', { color: '#7a5a3e', roughness: 0.85 });
      for (const [dx, dz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) add(cyl, metal, 0.05, 0.5, 0.05, x + dx, top + 0.25, z + dz, 0, 0, 0, false);
      add(cyl, wood, 0.7, 0.6, 0.7, x, top + 0.8, z); add(W.res.tankCap ||= new T.ConeGeometry(0.38, 0.25, 12), wood, 1, 1, 1, x, top + 1.22, z);
    } else if (b.kind === 'mall') {
      const glass = mat('skyGlass', { color: '#9fd4f0', roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.55 });
      for (let k = 0; k < 2; k++) add(W.res.prismG ||= (() => { const p = new T.CylinderGeometry(0.5, 0.5, 1, 3, 1); p.rotateZ(Math.PI / 2); return p; })(), glass, Math.min(2.5, bw * 0.3), 0.5, 0.7, D.cxm + (k ? 1 : -1) * bw * 0.22, top + 0.18, D.zb + D.depth * 0.5);
    } else if (b.kind === 'factory' && false) {
      for (let k = 0; k < 3; k++) { const [x, z] = spot(); add(cyl, metal, 0.18, 0.5, 0.18, x, top + 0.25, z); add(W.res.ventCap ||= new T.ConeGeometry(0.16, 0.14, 10), metal, 1, 1, 1, x, top + 0.56, z); }
    }
  }
  function buildBuilding(b, W) {
    if (b.flat) return buildFlat(b, W);
    const S = 2, cw = b.w * TS * S, chh = b.h * TS * S, full = mkCanvas(cw, chh), fx = full.getContext('2d');
    fx.scale(S, S); fx.translate(-b.x * TS, -b.y * TS); drawBuilding(fx, b);
    const roofPx = Math.round(b.h * TS * 0.52) * S;                       // même proportion que drawBuilding
    let wallC = mkCanvas(cw, chh - roofPx + 4 * S), wx = wallC.getContext('2d'); wx.drawImage(full, 0, roofPx - 4 * S, cw, wallC.height, 0, 0, cw, wallC.height);
    // maisons : plusieurs formes (étage, lucarnes, véranda)
    const hv = hashStr('forme' + (W.map.id || '') + b.x + ',' + b.y) % 6, isHouse = b.kind === 'house' || b.kind === 'home';
    const HV = { etage: isHouse && (hv === 1 || hv === 4 || hv === 5), lucarnes: isHouse && (hv === 2 || hv === 4), veranda: isHouse && (hv === 3 || hv === 5) };
    const H0px = wallC.height;
    if (HV.etage) { const ext = 14 * S, w2 = mkCanvas(cw, wallC.height + ext), x2 = w2.getContext('2d'); x2.drawImage(wallC, 0, 0, cw, 18 * S, 0, 0, cw, 18 * S); x2.drawImage(wallC, 0, 4 * S, cw, wallC.height - 4 * S, 0, 18 * S, cw, wallC.height - 4 * S);
      { const dc = b.door[0] - b.x, sc = dc > 0 ? dc - 1 : dc + 1, cs = TS * S; x2.drawImage(wallC, sc * cs, 4 * S, cs, 14 * S, dc * cs, 4 * S, cs, 14 * S); } wallC = w2; wx = x2; HV.band = 1 - 18 * S / w2.height; }
    const hk = wallC.height / H0px;
    const roofC = mkCanvas(cw, roofPx), rx = roofC.getContext('2d'); rx.drawImage(full, 0, 0, cw, roofPx, 0, 0, cw, roofPx);
    // carte d'émission : seulement les vitres
    const em = mkCanvas(wallC.width, wallC.height), ex = em.getContext('2d'), id = wx.getImageData(0, 0, wallC.width, wallC.height), od = ex.createImageData(wallC.width, wallC.height);
    for (let i = 0; i < id.data.length; i += 4) { const r = id.data[i], g = id.data[i + 1], bl = id.data[i + 2]; const glass = bl > 180 && g > 150 && r < 190 && bl > r + 40; od.data[i] = glass ? 255 : 0; od.data[i + 1] = glass ? 200 : 0; od.data[i + 2] = glass ? 120 : 0; od.data[i + 3] = 255; }
    ex.putImageData(od, 0, 0);
    const wall = b.kind === 'gym' || b.kind === 'league' ? '#e8e2d8' : '#f2ead8';
    const Hw0 = Math.max(1.1, b.h * 0.5) * hk, restyle = b.kind !== 'casino';
    const st = b.kind === 'gym' ? { kind: 'appareil', col: '#e2d8c6', seed: hashStr('g' + b.x) } : b.kind === 'league' ? { kind: 'appareil', col: '#f0eadf', gold: true, seed: 7 }
      : b.kind === 'center' ? { kind: 'crepi', col: '#f6f4ee', seed: hashStr('c' + b.x) } : b.kind === 'lab' ? { kind: 'crepi', col: '#f0f2f2', seed: 3 } : wallStyle(b, W.map);
    let RS2 = null; try { if (restyle) RS2 = restyleFacade(wallC, st, b.w - 0.06, Hw0); } catch (e) { console.warn('mur', e); }
    const front = std({ map: ctex(RS2 ? RS2.F : wallC), emissiveMap: ctex(em), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.88 });
    if (RS2) { front.bumpMap = ctex(RS2.B); front.bumpScale = st.kind === 'crepi' ? 0.12 : 0.45; }
    W.windows.push(front);
    // côtés : mur uni avec soubassement
    const sideC = mkCanvas(64, 64), sx = sideC.getContext('2d'); sx.fillStyle = wall; sx.fillRect(0, 0, 64, 64); sx.fillStyle = '#d8ccb4'; sx.fillRect(0, 52, 64, 12); sx.fillStyle = 'rgba(0,0,0,.06)'; for (let y = 8; y < 52; y += 10) sx.fillRect(0, y, 64, 1);
    const rep = t => { t.wrapS = T.RepeatWrapping; t.repeat.x = Math.max(1.2, b.h - 1.2) / (b.w - 0.06); return t; };
    const side = RS2 ? std({ map: rep(ctex(RS2.side)), bumpMap: rep(ctex(RS2.sideB)), bumpScale: st.kind === 'crepi' ? 0.12 : 0.45, roughness: 0.9 }) : std({ map: ctex(sideC), roughness: 0.9 });
    const depth = Math.max(1.2, b.h - 1.2), Hw = Math.max(1.1, b.h * 0.5) * hk, x0 = b.x - 0.5, cxm = b.x + b.w / 2 - 0.5, zf = b.y - 0.5 + depth, zb = b.y - 0.5;
    const g = new T.Group();
    const body = new T.Mesh(new T.BoxGeometry(b.w - 0.06, Hw, depth), [side, side, side, side, front, side]); body.position.set(cxm, Hw / 2, zb + depth / 2); body.castShadow = body.receiveShadow = true; g.add(body);
    // toit à deux pans (faîtage parallèle à la façade), débord de 0.25
    const ov = 0.25, rh = Math.min(1.6, 0.55 + depth * 0.32), L = x0 - ov + 0.03, R = x0 + b.w + ov - 0.03, F = zf + ov, Bk = zb - ov, Z = (zf + zb) / 2, Y0 = Hw, Y1 = Hw + rh;
    const pos = [], uv = [], q = (a, b2, c, d, ua) => { pos.push(...a, ...b2, ...c, ...a, ...c, ...d); uv.push(...ua[0], ...ua[1], ...ua[2], ...ua[0], ...ua[2], ...ua[3]); };
    q([L, Y0, F], [R, Y0, F], [R, Y1, Z], [L, Y1, Z], [[0, 0], [1, 0], [1, 1], [0, 1]]);           // pan avant
    q([R, Y0, Bk], [L, Y0, Bk], [L, Y1, Z], [R, Y1, Z], [[0, 0], [1, 0], [1, 1], [0, 1]]);         // pan arrière
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); rg.computeVertexNormals();
    const roofCol = avgColor(roofC), tileKind = st.kind === 'pierre' || st.kind === 'bois' || W.map.pal === 'neige' ? 'ardoise' : 'canal';
    let roofMat = std({ map: ctex(roofC), roughness: 0.75, side: T.DoubleSide });
    if (b.kind !== 'casino') { try { const tg = roofTiles({ L, R, F, Bk, Z, Y0, Y1 }, tileKind === 'ardoise' ? dhex(roofCol, 0.12) : roofCol, tileKind, hashStr('toit' + b.x + ',' + b.y));
      const tm = new T.Mesh(tg, W.res.tileM ||= std({ vertexColors: true, roughness: 0.82 })); tm.castShadow = true; tm.receiveShadow = true; g.add(tm);
      roofMat = std({ color: dhex(roofCol, 0.55), roughness: 0.9, side: T.DoubleSide }); } catch (e) { console.warn('tuiles', e); } }
    const roof = new T.Mesh(rg, roofMat); roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
    // pignons
    const gp = [], gl = (x) => gp.push(x, Y0, zf, x, Y0, zb, x, Y1, Z);
    gl(x0 + 0.03); gl(x0 + b.w - 0.03);
    const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(gp, 3)); gg.computeVertexNormals();
    { const p3 = gg.attributes.position, uvs = []; for (let i = 0; i < p3.count; i++) uvs.push((p3.getZ(i) - zb) / depth, p3.getY(i) / Hw); gg.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); }
    g.add(Object.assign(new T.Mesh(gg, RS2 ? side : std({ color: wall, roughness: 0.9, side: T.DoubleSide })), { castShadow: true }));
    if (RS2) side.side = T.DoubleSide;
    // marche devant la porte
    const step = new T.Mesh(W.res.box ||= new T.BoxGeometry(1, 1, 1), W.res.stepM ||= std({ color: '#b8ad9c', roughness: 0.9 })); step.scale.set(1.1, 0.08, 0.35); step.position.set(b.door[0], 0.04, zf + 0.18); step.receiveShadow = true; g.add(step);
    if (b.kind === 'gym' || b.kind === 'league') { const gem = new T.Mesh(new T.OctahedronGeometry(0.32), std({ color: '#ffffff', emissive: TC && b.type && TC[b.type] ? TC[b.type] : '#9a7aff', emissiveIntensity: 1.2 })); gem.position.set(cxm, Y1 + 0.5, Z); gem.userData.spin = 1; g.add(gem); W.spin.push(gem); }
    try { houseDetails(b, W, g, { cxm, zf, zb, depth, Hw, Y0, Y1, Z, L, R, F, Bk, roofC, od, wall, wallHpx: wallC.height / S, st, tiled: b.kind !== 'casino', roofPx: roofPx / S, HV, side, roofCol }); } catch (e) { console.warn('détails maison', e); }
    return g;
  }
  // flancs des grands bâtiments : dessinés à l'échelle de la face (wu × hu unités), avec carte d'émission pour la nuit
  function flatSide(b, wu, hu, seed) {
    const k = 48, w = Math.min(1024, Math.max(32, Math.round(wu * k))), h = Math.min(1024, Math.max(32, Math.round(hu * k))), sx = w / wu, sy = h / hu;
    const C = mkCanvas(w, h), c = C.getContext('2d'), E = mkCanvas(w, h), e = E.getContext('2d'), r = rng(seed);
    e.fillStyle = '#000'; e.fillRect(0, 0, w, h);
    const R = (x, y, ww, hh, col, cx = c) => { cx.fillStyle = col; cx.fillRect(x * sx, h - (y + hh) * sy, ww * sx, hh * sy); };
    if (b.kind === 'office') {
      R(0, 0, wu, hu, '#2a3a52'); const fh = 0.55;
      for (let y = 0.1; y < hu - 0.2; y += fh) { R(0, y, wu, 0.12, '#8a96a8');
        for (let x = 0.05; x < wu - 0.1; x += 0.42) { const lit = r() < 0.45, g2 = c.createLinearGradient(0, h - (y + fh) * sy, 0, h - (y + 0.12) * sy); g2.addColorStop(0, '#5a7aa0'); g2.addColorStop(1, '#2e4466');
          c.fillStyle = g2; c.fillRect((x + 0.03) * sx, h - (y + fh - 0.02) * sy, 0.36 * sx, (fh - 0.16) * sy); if (lit) R(x + 0.03, y + 0.14, 0.36, fh - 0.16, r() < 0.5 ? '#ffe2a0' : '#fff2d0', e); } }
      for (let x = 0.05; x < wu; x += 0.42) R(x, 0, 0.03, hu, '#b8c2d0');
    } else if (b.kind === 'mall') {
      R(0, 0, wu, hu, '#ece6da'); for (let x = 0.6; x < wu; x += 0.6) R(x, 0, 0.02, hu, 'rgba(0,0,0,.08)');
      R(0, hu - 0.35, wu, 0.22, '#2a9a6a'); R(0, 0, wu, 0.18, '#b8b0a2');
      for (let x = 0.5; x < wu - 0.9; x += 1.6) { R(x, 0.5, 0.9, 0.7, '#7aa8c8'); R(x + 0.02, 0.52, 0.86, 0.66, '#a8d0ea'); R(x + 0.04, 0.54, 0.82, 0.62, '#ffe8b8', e); }
    } else if (b.kind === 'factory') {
      const st = { kind: 'brique', seed }, P = wallPattern(w, h, sx, sy, st, hu, wu); c.drawImage(P.C, 0, 0);
      for (let x = 0.4; x < wu - 0.5; x += 0.9) { R(x, hu - 0.75, 0.55, 0.4, '#3a3e46'); R(x + 0.03, hu - 0.72, 0.49, 0.34, '#8ab8d8'); R(x + 0.03, hu - 0.72, 0.49, 0.34, '#ffd890', e); R(x - 0.02, hu - 0.78, 0.59, 0.05, '#d8ccb8'); }
      R(wu - 0.2, 0, 0.06, hu, '#6a6e76');
    } else if (b.kind === 'casino') {
      R(0, 0, wu, hu, '#3a1a4a'); for (let x = 0.15; x < wu; x += 0.9) { R(x, 0, 0.12, hu, '#c9a845'); for (let y = 0.3; y < hu - 0.2; y += 0.3) { c.fillStyle = '#ffe8a0'; c.beginPath(); c.arc((x + 0.06) * sx, h - y * sy, 2.5, 0, 7); c.fill(); e.fillStyle = '#ffd070'; e.beginPath(); e.arc((x + 0.06) * sx, h - y * sy, 3, 0, 7); e.fill(); } }
      R(0, hu - 0.2, wu, 0.12, '#c9a845'); R(0, 0, wu, 0.15, '#2a1030');
    } else { R(0, 0, wu, hu, b.side || '#e6dccb'); }
    return { C, E };
  }
  function flatSideMat(b, W, wu, hu, seed) {
    const { C, E } = flatSide(b, wu, hu, seed), glassy = b.kind === 'office';
    const m = std({ map: ctex(C), emissive: '#ffffff', emissiveMap: ctex(E), emissiveIntensity: 0, roughness: glassy ? 0.22 : 0.85, metalness: glassy ? 0.45 : 0, envMap: glassy ? envMap() : null, bumpMap: b.kind === 'factory' ? ctex(C) : null, bumpScale: 0.3 });
    W.windows.push(m); return m;
  }
  // tours de bureaux, centres commerciaux, usines : volume haut, toit plat, façade dessinée en 2D
  function buildFlat(b, W) {
    const S = 2, cw = b.w * TS * S; let chh = b.h * TS * S, full = mkCanvas(cw, chh), fx = full.getContext('2d');
    fx.scale(S, S); fx.translate(-b.x * TS, -b.y * TS); drawBuilding(fx, b);
    if (b.kind === 'office' && (b._vs || 1) > 1) {   // tour plus haute : on répète les étages du milieu (fenêtres non étirées)
      const K = b._vs, H2 = Math.round(chh * K), c2 = mkCanvas(cw, H2), x2 = c2.getContext('2d'), top = Math.round(chh * 0.22), bot = Math.round(chh * 0.3), mid = chh - top - bot;
      x2.drawImage(full, 0, 0, cw, top, 0, 0, cw, top);
      for (let y = top; y < H2 - bot; y += mid) x2.drawImage(full, 0, top, cw, Math.min(mid, H2 - bot - y), 0, y, cw, Math.min(mid, H2 - bot - y));
      x2.drawImage(full, 0, chh - bot, cw, bot, 0, H2 - bot, cw, bot);
      full = c2; fx = x2; chh = H2;
    }
    const em = mkCanvas(cw, chh), ex = em.getContext('2d'), id = fx.getImageData(0, 0, cw, chh), od = ex.createImageData(cw, chh);
    for (let i = 0; i < id.data.length; i += 4) { const r = id.data[i], g = id.data[i + 1], bl = id.data[i + 2]; const glass = bl > 150 && bl > r + 30 && g > 110; od.data[i] = glass ? 255 : 0; od.data[i + 1] = glass ? 210 : 0; od.data[i + 2] = glass ? 140 : 0; od.data[i + 3] = 255; }
    ex.putImageData(od, 0, 0);
    const front = std({ map: ctex(full), emissiveMap: ctex(em), emissive: '#ffffff', emissiveIntensity: 0, roughness: b.kind === 'office' ? 0.35 : 0.8, metalness: b.kind === 'office' ? 0.25 : 0 }); W.windows.push(front);
    const side = std({ color: b.side || (b.kind === 'office' ? '#3e5878' : b.kind === 'factory' ? '#9a5242' : '#e6dccb'), roughness: 0.85 });
    const tc = mkCanvas(128, 128), tx = tc.getContext('2d'), tr = rng(hashStr(b.x + ':' + b.y));
    tx.fillStyle = b.kind === 'office' ? '#5a5e66' : b.kind === 'factory' ? '#74747c' : '#b8b2a6'; tx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 60; i++) { tx.fillStyle = `rgba(0,0,0,${0.03 + tr() * 0.05})`; tx.fillRect(tr() * 128, tr() * 128, 6 + tr() * 10, 2); }
    if (b.kind === 'mall') { for (let k = 0; k < 4; k++) { tx.fillStyle = '#5a7a90'; tx.fillRect(14 + k * 28, 30, 18, 68); tx.fillStyle = '#9fd0f0'; tx.fillRect(16 + k * 28, 32, 14, 64); } }
    else if (b.kind === 'factory') { for (let y = 8; y < 128; y += 16) { tx.fillStyle = '#5e5e66'; tx.fillRect(0, y, 128, 6); tx.fillStyle = '#9fd0f0'; tx.fillRect(0, y + 6, 128, 2); } }
    else { tx.strokeStyle = '#e8e8e8'; tx.lineWidth = 5; tx.beginPath(); tx.arc(64, 64, 34, 0, 7); tx.stroke(); tx.fillStyle = '#e8e8e8'; tx.fillRect(48, 44, 7, 40); tx.fillRect(73, 44, 7, 40); tx.fillRect(48, 60, 32, 7); }
    for (let k = 0; k < 3; k++) { const ux = 10 + tr() * 100, uy = 6 + tr() * 16; tx.fillStyle = '#8a8e96'; tx.fillRect(ux, uy, 14, 10); tx.fillStyle = '#4a4e56'; tx.beginPath(); tx.arc(ux + 7, uy + 5, 3.5, 0, 7); tx.fill(); }
    const top = std({ map: ctex(tc), roughness: 0.9 });
    const depth = Math.max(1.2, b.h - 1.2), Hw = (b.floors || Math.max(1.4, b.h * 0.55)) * (b.kind === 'office' ? (b._vs || 1) : 1), cxm = b.x + b.w / 2 - 0.5, zb = b.y - 0.5, zf = zb + depth;
    const g = new T.Group();
    let sideM = side, backM = side; try { sideM = flatSideMat(b, W, depth, Hw, hashStr('s' + b.x + b.y)); backM = flatSideMat(b, W, b.w - 0.06, Hw, hashStr('k' + b.x + b.y)); } catch (e) { console.warn('flancs', e); }
    if (b.kind === 'office') { front.envMap = envMap(); front.metalness = 0.35; front.roughness = 0.25; }
    const body = new T.Mesh(new T.BoxGeometry(b.w - 0.06, Hw, depth), [sideM, sideM, top, side, front, backM]); body.position.set(cxm, Hw / 2, zb + depth / 2); body.castShadow = body.receiveShadow = true; g.add(body);
    W.res.rimM ||= std({ color: '#5a5a62', roughness: 0.8 }); const bx3 = W.res.box ||= new T.BoxGeometry(1, 1, 1);
    for (const [sx, sz, px, pz] of [[b.w + 0.05, 0.1, cxm, zb], [b.w + 0.05, 0.1, cxm, zb + depth], [0.1, depth, cxm - b.w / 2 + 0.02, zb + depth / 2], [0.1, depth, cxm + b.w / 2 - 0.02, zb + depth / 2]]) { const r = new T.Mesh(bx3, W.res.rimM); r.scale.set(sx, 0.16, sz); r.position.set(px, Hw + 0.08, pz); g.add(r); }
    if (b.kind === 'factory') {   // cheminées
      const cm = W.res.chimM ||= std({ color: '#8a5a4a', roughness: 0.9 });
      for (const k of [0.25, 0.75]) { const ch = new T.Mesh(W.res.chimG ||= new T.CylinderGeometry(0.22, 0.28, 2.2, 10), cm); ch.position.set(b.x - 0.5 + b.w * k, Hw + 1.1, zb + depth * 0.35); ch.castShadow = true; g.add(ch); (W.chimneys ||= []).push([b.x - 0.5 + b.w * k, (Hw + 2.25) * (b._vs || 1), zb + depth * 0.35, k * 7, 1]); }
    }
    if (b.kind === 'office') {    // antenne et local technique sur le toit
      const ant = new T.Mesh(W.res.antG ||= new T.CylinderGeometry(0.03, 0.05, 1.2, 6), W.res.rimM); ant.position.set(cxm + b.w * 0.2, Hw + 0.7, zb + depth * 0.5); g.add(ant);
      const hut = new T.Mesh(W.res.box, W.res.rimM); hut.scale.set(b.w * 0.35, 0.45, depth * 0.35); hut.position.set(cxm - b.w * 0.15, Hw + 0.3, zb + depth * 0.45); hut.castShadow = true; g.add(hut);
    }
    const step = new T.Mesh(W.res.box ||= new T.BoxGeometry(1, 1, 1), W.res.stepM ||= std({ color: '#b8ad9c', roughness: 0.9 })); step.scale.set(1.1, 0.08, 0.35); step.position.set(b.door[0], 0.04, zf + 0.18); step.receiveShadow = true; g.add(step);
    try { flatDetails(b, W, g, { cxm, zf, zb, depth, Hw }); } catch (e) { console.warn('détails immeuble', e); }
    return g;
  }
  // intérieur : murs latéraux pleine hauteur et plinthe basse à l'avant (sauf devant la porte), pour une vraie pièce fermée
  function buildRoomShell(W) {
    const m = W.map, mats = blockMats('w', m.pal), box = W.res.box ||= new T.BoxGeometry(1, 1, 1), h = BLOCK_H.w, side = [], front = [];
    for (let y = 0; y < m.h; y++) { side.push([-1, h / 2, y, 0, 1, 1, h, 1]); side.push([m.w, h / 2, y, 0, 1, 1, h, 1]); }
    const exits = new Set(m.warps.filter(w => w.y === m.h - 1).map(w => w.x));
    for (let x = -1; x <= m.w; x++) if (!exits.has(x)) front.push([x, 0.14, m.h - 0.38, 0, 1, 1, 0.28, 0.24]);
    W.group.add(instanced(box, mats, side)); W.group.add(instanced(box, mats, front));
    // murs du fond : plinthe, tableaux et appliques
    try { const M = propMats(W), r = rng(hashStr(m.id + ':deco')), base = [], frames = [], arts = [], isWall = c => c === 'w' || c === 'W';
      for (let y = 0; y < m.h - 1; y++) for (let x = 0; x < m.w; x++) if (isWall(m.t[y][x]) && !SOLID.has(m.t[y + 1][x]) && m.t[y + 1][x] !== 'D') {
        base.push([x, 0.06, y + 0.52, 0, 1, 1, 0.12, 0.04]);
        if ((x + y) % 4 === 1 && r() < 0.8) { frames.push([x, 0.95, y + 0.52, 0, 1, 0.56, 0.44, 0.03]); arts.push([x, 0.95, y + 0.54, 0, 1, 0.46, 0.34, 0.01]); }
      }
      if (base.length) W.group.add(instanced(box, M.darkWood, base, false));
      if (frames.length) { W.group.add(instanced(box, M.frame ||= std({ color: '#b08a3a', metalness: 0.5, roughness: 0.4 }), frames, false));
        M.art ||= [0, 1, 2].map(i => std({ map: ctex(artCanvas(i)), roughness: 0.8 }));
        [0, 1, 2].forEach(i => { const a = arts.filter((_, j) => j % 3 === i); if (a.length) W.group.add(instanced(box, M.art[i], a, false)); }); }
    } catch (e) { console.warn('déco', e); }
  }
  function artCanvas(i) {   // petits tableaux : paysage, mer, nature morte
    const c = mkCanvas(48, 36), x = c.getContext('2d');
    if (i === 0) { const g = x.createLinearGradient(0, 0, 0, 36); g.addColorStop(0, '#9fd0f0'); g.addColorStop(1, '#f0e0b0'); x.fillStyle = g; x.fillRect(0, 0, 48, 36); x.fillStyle = '#5a8a4a'; x.beginPath(); x.moveTo(0, 26); x.quadraticCurveTo(14, 12, 28, 24); x.quadraticCurveTo(38, 16, 48, 22); x.lineTo(48, 36); x.lineTo(0, 36); x.fill(); x.fillStyle = '#f8e070'; x.beginPath(); x.arc(38, 9, 4, 0, 7); x.fill(); }
    else if (i === 1) { x.fillStyle = '#f0b080'; x.fillRect(0, 0, 48, 18); x.fillStyle = '#2a5a8a'; x.fillRect(0, 18, 48, 18); x.fillStyle = '#ffe0a0'; x.beginPath(); x.arc(24, 18, 6, Math.PI, 0); x.fill(); x.fillStyle = 'rgba(255,255,255,.4)'; for (let k = 0; k < 6; k++) x.fillRect(8 + k * 6, 21 + k * 2, 10 - k, 1); }
    else { x.fillStyle = '#3a2a24'; x.fillRect(0, 0, 48, 36); x.fillStyle = '#c04a3a'; x.beginPath(); x.arc(18, 24, 6, 0, 7); x.fill(); x.fillStyle = '#e0b030'; x.beginPath(); x.arc(28, 25, 5, 0, 7); x.fill(); x.fillStyle = '#6a9a4a'; x.beginPath(); x.arc(23, 18, 5, 0, 7); x.fill(); x.fillStyle = '#8a6a4a'; x.fillRect(8, 29, 32, 3); }
    return c;
  }
  /* ---------- Ombre de contact au pied des bâtiments ---------- */
  function aoTex(W) {
    return W.res.aoT ||= (() => { const c = mkCanvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 6, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.6, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return ctex(c); })();
  }
  function addContactShadow(W, g, b) {
    const depth = Math.max(1.2, b.h - 1.2), cx = b.x + b.w / 2 - 0.5, cz = b.y - 0.5 + depth / 2;
    const mt = W.res.aoM ||= new T.MeshBasicMaterial({ map: aoTex(W), transparent: true, depthWrite: false, opacity: 0.8 });
    const q = new T.Mesh(W.res.aoG ||= (() => { const p = new T.PlaneGeometry(1, 1); p.rotateX(-Math.PI / 2); return p; })(), mt);
    q.scale.set(b.w + 1.1, 1, depth + 1.1); q.position.set(cx, 0.015, cz); q.renderOrder = 1; g.add(q);
    if (Q().props && W.map.kind === 'town') try { streetProps(W, g, b, depth); } catch (e) { console.warn('mobilier', e); }
  }
  /* ---------- Mobilier urbain et voitures (bande pavée devant les façades) ---------- */
  const CAR_COLS = ['#c43a3a', '#2f5fa8', '#e8e6e0', '#2a2c30', '#8a9098', '#3a7a4a', '#d8a030', '#6a3a8a'];
  function streetProps(W, g, b, depth) {
    const R2 = rng(hashStr(W.map.id + ':meuble' + b.x + ',' + b.y)), zf = b.y - 0.5 + depth, zs = b.y + b.h - 0.5, zm = (zf + zs) / 2, dc = b.door[0];
    const box = W.res.box ||= new T.BoxGeometry(1, 1, 1), cyl = W.res.cyl8 ||= new T.CylinderGeometry(0.5, 0.5, 1, 10), sph = W.res.sph ||= new T.IcosahedronGeometry(0.5, 1);
    const M = (k, o) => W.res['pm_' + k] ||= std(o);
    const put = (geo, mt, sx, sy, sz, x, y, z, ry = 0) => { const o = new T.Mesh(geo, mt); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
    const free = [], L = b.x - 0.5 + 0.3, Rr = b.x + b.w - 0.5 - 0.3;
    const okX = (x, half) => Math.abs(x - dc) > 0.7 + half && x - half > L - 0.2 && x + half < Rr + 0.2;
    const house = b.kind === 'house' || b.kind === 'home';
    if (house && b.bare) return;
    if (house) {
      // boîte aux lettres, haie basse et jardinières de chaque côté de l'allée
      const mx = dc + (R2() < 0.5 ? -0.85 : 0.85);
      put(box, M('mbp', { color: '#5a4a3a', roughness: 0.8 }), 0.06, 0.55, 0.06, mx, 0.27, zs - 0.12);
      put(box, M('mbx', { color: ['#e0b030', '#c44a3a', '#3a5a8a'][hashStr(W.map.id) % 3], roughness: 0.5, metalness: 0.2 }), 0.26, 0.2, 0.18, mx, 0.62, zs - 0.12);
      const hedge = M('hedge', { color: '#4e7a3a', roughness: 1 });
      for (const side of [-1, 1]) {
        const a = side < 0 ? L - 0.15 : dc + 1.05, c = side < 0 ? dc - 1.05 : Rr + 0.15; if (c - a < 0.4) continue;
        if (R2() < 0.6) { const n = Math.max(1, Math.round((c - a) / 0.42)); for (let i = 0; i < n; i++) put(sph, hedge, 0.46, 0.42 + R2() * 0.08, 0.36, a + (i + 0.5) * (c - a) / n, 0.2, zs - 0.18); }
        else { const n = Math.max(1, Math.floor((c - a) / 0.7)); for (let i = 0; i < n; i++) { const x = a + (i + 0.5) * (c - a) / n;
          put(box, M('plnt', { color: '#9a6a4a', roughness: 0.9 }), 0.42, 0.24, 0.3, x, 0.12, zs - 0.2);
          put(sph, M('fl' + (i % 3), { color: ['#e86a8a', '#f0d050', '#b070e0'][i % 3], roughness: 0.8 }), 0.4, 0.22, 0.28, x, 0.3, zs - 0.2); } }
      }
      return;
    }
    if (['office', 'mall', 'factory', 'casino', 'center', 'shop'].includes(b.kind)) {
      // bancs, poubelle, vélos ; voitures garées devant les tours, les Galeries et l'usine
      const wood = M('bench', { color: '#8a5a3a', roughness: 0.8 }), iron = M('iron', { color: '#2a2c30', metalness: 0.5, roughness: 0.4 });
      const bench = x => { put(box, wood, 0.9, 0.05, 0.28, x, 0.3, zs - 0.25); put(box, wood, 0.9, 0.22, 0.04, x, 0.45, zs - 0.12); for (const s of [-0.38, 0.38]) put(box, iron, 0.05, 0.3, 0.28, x + s, 0.15, zs - 0.22); };
      const bin = x => { put(cyl, M('bin', { color: '#3a5a3a', roughness: 0.6, metalness: 0.2 }), 0.3, 0.5, 0.3, x, 0.25, zs - 0.2); put(cyl, iron, 0.32, 0.04, 0.32, x, 0.51, zs - 0.2); };
      const car = (x, col) => {
        const body = std({ color: col, metalness: 0.45, roughness: 0.32 }), glass = M('cglass', { color: '#2a3a4a', metalness: 0.6, roughness: 0.1 }), tyre = M('tyre', { color: '#18181a', roughness: 0.9 });
        put(box, body, 1.5, 0.3, 0.72, x, 0.32, zm); put(box, body, 0.86, 0.28, 0.66, x - 0.08, 0.6, zm); put(box, glass, 0.88, 0.2, 0.68, x - 0.08, 0.6, zm);
        put(box, M('cl', { color: '#fff2c0', emissive: '#ffe0a0', emissiveIntensity: 0.4 }), 0.04, 0.08, 0.16, x + 0.75, 0.36, zm - 0.22); put(box, M('cl', {}), 0.04, 0.08, 0.16, x + 0.75, 0.36, zm + 0.22);
        for (const [dx, dz] of [[-0.48, -0.36], [0.48, -0.36], [-0.48, 0.36], [0.48, 0.36]]) { const w = put(cyl, tyre, 0.3, 0.12, 0.3, x + dx, 0.17, zm + dz); w.rotation.x = Math.PI / 2; }
      };
      const slots = []; for (let x = L + 0.8; x <= Rr - 0.8; x += 1.75) if (okX(x, 0.8)) slots.push(x);
      const wantCars = b.kind === 'office' || b.kind === 'mall' || b.kind === 'factory';
      slots.forEach((x, i) => { const k = R2(); if (wantCars && k < 0.6) car(x, CAR_COLS[Math.floor(R2() * CAR_COLS.length)]); else if (k < 0.8) bench(x); else bin(x); });
      if (!slots.length) { const x = dc + 1.1; if (okX(x, 0.2)) bin(x); }
    }
  }
  /* ---------- Vie : fumée des cheminées, oiseaux, halos des lampes ---------- */
  function smokeTex() { return smokeTex.t ||= (() => { const c = mkCanvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(235,235,235,.7)'); g.addColorStop(0.5, 'rgba(220,220,225,.35)'); g.addColorStop(1, 'rgba(220,220,225,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return ctex(c); })(); }
  function makeLife() {
    const N = 260, sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3));
    const smoke = new T.Points(sg, new T.PointsMaterial({ size: 0.9, map: smokeTex(), transparent: true, depthWrite: false, opacity: 0.55, color: '#e8e8ec' }));
    smoke.frustumCulled = false; scene.add(smoke);
    const bc = mkCanvas(32, 16), bx = bc.getContext('2d'); bx.strokeStyle = '#24242a'; bx.lineWidth = 2.4; bx.lineCap = 'round'; bx.beginPath(); bx.moveTo(2, 4); bx.quadraticCurveTo(9, 2, 16, 10); bx.quadraticCurveTo(23, 2, 30, 4); bx.stroke();
    const birdM = new T.SpriteMaterial({ map: ctex(bc), transparent: true, depthWrite: false }), birds = [];
    for (let i = 0; i < 9; i++) { const sp = new T.Sprite(birdM); sp.scale.set(0.34, 0.17, 1); scene.add(sp); birds.push(sp); }
    const gc = mkCanvas(64, 64), gx = gc.getContext('2d'), gg = gx.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,220,150,.9)'); gg.addColorStop(0.25, 'rgba(255,190,110,.45)'); gg.addColorStop(1, 'rgba(255,170,80,0)'); gx.fillStyle = gg; gx.fillRect(0, 0, 64, 64);
    const glowM = new T.SpriteMaterial({ map: ctex(gc), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, fog: false });
    const glow = { visible: false, material: glowM, sprites: Array.from({ length: 24 }, () => { const sp = new T.Sprite(glowM); sp.scale.set(1.9, 1.9, 1); sp.visible = false; scene.add(sp); return sp; }) };
    return { smoke, sv: Array.from({ length: N }, () => [0, 0, 0, Math.random(), -1]), birds, flock: { x: 0, z: 0, a: 0, t: 0 }, glow };
  }
  function updateLife(W, L, now, dt, px, pz, n, outdoor) {
    const q = Q();
    // fumée : chaque cheminée proche émet des bouffées qui montent et dérivent avec le vent
    const ch = (W.chimneys || []).filter(c => Math.abs(c[0] - px) < 18 && Math.abs(c[2] - pz) < 16);
    L.smoke.visible = !!(q.smoke && outdoor && ch.length);
    if (L.smoke.visible) { const a = L.smoke.geometry.attributes.position.array;
      L.sv.forEach((v, i) => { v[3] += dt * (0.22 + (i % 5) * 0.03);
        if (v[3] >= 1 || v[4] < 0 || !ch[v[4]]) { v[3] = v[3] >= 1 ? 0 : Math.random(); v[4] = i % ch.length; }
        const c = ch[v[4]], k = v[3], big = c[4] ? 1.6 : 1;
        a.set([c[0] + k * 1.6 * big + Math.sin(now * 0.8 + i) * 0.12 * k, c[1] + k * 2.6 * big, c[2] - k * 0.5], i * 3); });
      L.smoke.geometry.attributes.position.needsUpdate = true; L.smoke.material.opacity = 0.42 * (1 - n * 0.5) * (1 - envK.rain * 0.6); L.smoke.material.size = 1.1; }
    // oiseaux : une petite volée qui traverse le ciel de temps en temps (le jour)
    const fl = L.flock, showB = q.birds && outdoor && n < 0.6 && envK.rain < 0.3;
    fl.t -= dt; if (fl.t <= 0) { fl.t = 14 + Math.random() * 12; fl.a = Math.random() * 6.28; fl.x = px - Math.cos(fl.a) * 22; fl.z = pz - 6 - Math.sin(fl.a) * 10; fl.y = 5 + Math.random() * 2.5; }
    fl.x += Math.cos(fl.a) * dt * 3.2; fl.z += Math.sin(fl.a) * dt * 1.4;
    L.birds.forEach((b, i) => { b.visible = showB; if (!showB) return; const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
      b.position.set(fl.x - Math.cos(fl.a) * row * 0.7 + side * Math.sin(fl.a) * row * 0.45, fl.y + Math.sin(now * 3 + i) * 0.12, fl.z - Math.sin(fl.a) * row * 0.7 - side * Math.cos(fl.a) * row * 0.45);
      const flap = 0.5 + 0.5 * Math.sin(now * 11 + i * 1.7); b.scale.set(0.34, 0.06 + flap * 0.13, 1); });
    // halos chauds autour des réverbères et des lanternes la nuit
    L.glow.visible = !!(q.glow && outdoor && n > 0.15);
    const near = L.glow.visible ? W.lamps.map(l => [l, (l[0] - px) ** 2 + (l[1] - pz) ** 2]).filter(e => e[1] < 400).sort((a, b) => a[1] - b[1]) : [];
    L.glow.sprites.forEach((sp, i) => { const e = near[i]; sp.visible = !!e; if (e) sp.position.set(e[0][0], 1.84, e[0][1]); });
    L.glow.material.opacity = Math.min(1, Math.max(0, (n - 0.15) * 1.6)) * 0.75;
  }
  function makeWorld(m) {
    const W = { map: m, layers: m.layers, group: new T.Group(), chunks: new Map(), res: {}, groundMats: [], windows: [], lampHeads: [], lamps: [], spin: [], spinMats: [], screens: [], building: false };
    scene.add(W.group);
    W.nx = Math.ceil(m.w / CH); W.ny = Math.ceil(m.h / CH); W.lazy = W.nx * W.ny > 20;
    try { buildBorder(W); } catch (e) { console.warn('bordure', e); }
    if (!W.lazy) for (let cy = 0; cy < W.ny; cy++) for (let cx = 0; cx < W.nx; cx++) { const c = buildChunk(W, cx, cy); W.chunks.set(cx + ',' + cy, c); W.group.add(c); }
    return W;
  }
  function buildBorder(W) {
    const m = W.map; if (m.kind === 'int') return buildRoomShell(W);
    const P = getPal(m.pal), base = m.border === 'T' ? '.' : m.border === 'R' || m.border === 'V' ? 'R' : m.border;
    // sol au-delà de la carte (répété)
    const bt = new T.CanvasTexture(tileHD(base === 'R' ? '.' : base, m.pal, 0, 0)); bt.encoding = T.sRGBEncoding; bt.wrapS = bt.wrapT = T.RepeatWrapping; bt.repeat.set(m.w + 80, m.h + 80);
    // cadre de sol autour de la carte (pas dessous : il cacherait le fond des bassins)
    const bm = std({ map: bt, roughness: 1, color: base === 'R' ? '#6a6270' : '#d8e8d0' }), Mg = 40;
    [[-0.5 - Mg, -0.5 - Mg, m.w + 2 * Mg, Mg], [-0.5 - Mg, m.h - 0.5, m.w + 2 * Mg, Mg], [-0.5 - Mg, -0.5, Mg, m.h], [m.w - 0.5, -0.5, Mg, m.h]].forEach(([x0, z0, w, d]) => {
      const t2 = bt.clone(); t2.needsUpdate = true; t2.repeat.set(w, d); const mt = bm.clone(); mt.map = t2;
      const pl = new T.Mesh(new T.PlaneGeometry(w, d), mt); pl.rotation.x = -Math.PI / 2; pl.position.set(x0 + w / 2, -0.02, z0 + d / 2); pl.receiveShadow = true; W.group.add(pl); });
    if (m.big || W.lazy) { const u = new T.Mesh(new T.PlaneGeometry(m.w, m.h), bm.clone()); u.material.map = bt.clone(); u.material.map.needsUpdate = true; u.material.map.repeat.set(m.w, m.h); u.rotation.x = -Math.PI / 2; u.position.set(m.w / 2 - 0.5, -0.42, m.h / 2 - 0.5); W.group.add(u); }
    if (m.big) return;
    const r = rng(hashStr(m.id + ':border')), ring = [], E = 7;
    for (let y = -E; y < m.h + E; y++) for (let x = -E; x < m.w + E; x++) { if (x >= 0 && y >= 0 && x < m.w && y < m.h) continue; ring.push([x + (r() - 0.5) * 0.5, y + (r() - 0.5) * 0.5, 0.85 + r() * 0.5, r() * 6]); }
    if (m.border === 'T') {
      const snow = m.pal === 'neige', RS = W.res[m.pal] ||= {};
      addTrees(W.group, W, ring.map(t => ({ x: t[0], y: t[1], h: 0, s: t[2], a: t[3], c: (t[3] * 7) % 1, k: snow ? 'sapin' : ['feuillu', 'feuillu', 'ovale', 'sapin'][Math.floor((t[3] * 13) % 4)] })), P, snow, RS);
    } else {
      const rm = std({ color: P.rk || '#7a7070', vertexColors: true, roughness: 0.92 }), sets = [[], [], []];
      ring.forEach((t, i) => sets[i % 3].push([t[0], 0.55 * t[2], t[1], t[3], t[2] * 1.5, 1, 1.3, 1]));
      sets.forEach((it, i) => W.group.add(instanced(geoRes(W, 'rock' + i + 'b', () => rockGeo(i, m.pal === 'neige', false)), rm, it)));
    }
  }
  function disposeWorld(W) {
    scene.remove(W.group);
    W.group.traverse(o => { if (o.geometry && !Object.values(W.res).includes(o.geometry)) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(mt => { if (mt === WATER) return; if (mt.map && mt.map !== slots.atlas) mt.map.dispose(); mt.dispose(); }); });
  }
  function streamChunks(W, px, py) {
    if (!W.lazy) return;
    const ccx = Math.floor(px / CH), ccy = Math.floor(py / CH); let built = 0;
    const RR = W.map.kind === 'town' ? 2 : 1;   // en ville : on prépare aussi les îlots voisins (cités de 150 m)
    for (let r = 0; r <= RR && built < 1; r++) for (let dy = -r; dy <= r && built < 1; dy++) for (let dx = -r; dx <= r && built < 1; dx++) {
      const cx = ccx + dx, cy = ccy + dy, k = cx + ',' + cy; if (cx < 0 || cy < 0 || cx >= W.nx || cy >= W.ny || W.chunks.has(k)) continue;
      const c = buildChunk(W, cx, cy); W.chunks.set(k, c); W.group.add(c); built++;
    }
    for (const [k, c] of W.chunks) { const [cx, cy] = k.split(',').map(Number); if (Math.abs(cx - ccx) > 2 || Math.abs(cy - ccy) > 2) { W.group.remove(c); c.traverse(o => { if (o.geometry && !Object.values(W.res).includes(o.geometry)) o.geometry.dispose(); }); W.chunks.delete(k); } }
  }

  /* ---------- Météo ---------- */
  let rain, rainV, flakes, flakeV, pollen, pollenV;
  function pts(n, size, color, add) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const c = mkCanvas(32, 32), x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const p = new T.Points(g, new T.PointsMaterial({ size, color, map: ctex(c), transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending })); p.frustumCulled = false; scene.add(p); return p;
  }
  function buildWeather() {
    const N = 1200, g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 6), 3));
    rain = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0, depthWrite: false })); rain.frustumCulled = false; scene.add(rain);
    rainV = Array.from({ length: N }, () => [Math.random(), Math.random(), Math.random()]);
    flakes = pts(500, 0.12, '#ffffff', false); flakeV = Array.from({ length: 500 }, () => [Math.random(), Math.random(), Math.random(), Math.random() * 6]);
    pollen = pts(220, 0.08, '#fff2a8', true); pollenV = Array.from({ length: 220 }, () => [Math.random() * 28 - 14, Math.random() * 4, Math.random() * 28 - 14, Math.random() * 6]);
  }
  function weatherFor(m) {
    if (m.kind === 'int' || m.kind === 'cave' || m.outdoor === false) return 'none';
    if (m.pal === 'neige') return 'neige';
    if (!m.biomeAt) { const sl = Math.floor(((G && G.time) || 0) / 240) % 3; if (m.pal === 'volcan') return 'brume'; if (m.pal === 'desert' || m.pal === 'plage') return 'clair'; if (m.pal === 'marais') return sl ? 'brume' : 'pluie'; if (m.pal === 'jungle') return sl === 2 ? 'clair' : 'pluie'; }
    if (m.biomeAt && RT.P) { const b = m.biomeAt(RT.P.x, RT.P.y), sl = Math.floor(((G && G.time) || 0) / 240) % 3;
      if (b === 'neige') return 'neige'; if (b === 'marais') return sl ? 'brume' : 'pluie'; if (b === 'volcan') return 'brume';
      if (b === 'desert' || b === 'plage') return 'clair'; if (b === 'jungle') return sl === 2 ? 'clair' : 'pluie'; }
    const slot = Math.floor(((G && G.time) || 0) / 240), h = hashStr(m.reg + ':' + slot) % 10;
    return h < 5 ? 'clair' : h < 7 ? 'pollen' : h < 9 ? 'pluie' : 'brume';
  }

  /* ---------- Personnages (atlas dessiné avec les fonctions 2D du jeu) ---------- */
  function drawPlayerCell(x, P, sx, sy) {
    const camX = P.px - sx, camY = P.py - sy - 4;
    if (P.surf) { x.fillStyle = '#2a6aa8'; x.beginPath(); x.ellipse(sx + 8, sy + 14, 9, 5, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#8ac8f2'; x.fillRect(sx + 1, sy + 12, 14, 2); }
    if (P.bike && !P.surf && typeof heroBike === 'function' && heroBike(P.dir, RT.frame)) { const bk = heroBike(P.dir, P.moving ? RT.frame : 0); x.drawImage(bk, sx - 5, sy - 7, 26, 26); }
    else if (!P.surf && typeof drawPlayerWalk === 'function') drawPlayerWalk(x, P, sx, sy, camX, camY);
    else { const fr = P.moving && P.prog >= 4 && P.prog < 12 ? (P.step ? 1 : 2) : 0; x.drawImage(personSprite(PALS[G.look] || PALS.player, P.dir, P.surf ? 0 : fr), sx, sy, 16, 16); }
  }
  function drawNpcCell(x, n, sx, sy) {
    if (n.kind === 'item') { drawSphere(x, sx + 8, sy + 9, 4); return; }
    if (n.kind === 'ball') { drawSphere(x, sx + 8, sy + 6, 4); return; }
    if (n.kind === 'legend') { if (typeof drawLegendLive === 'function' && drawLegendLive(x, n, sx, sy)) return; const img = monSprite(LEGENDS[n.legend].sp, false); x.globalAlpha = 0.9; x.drawImage(img, sx - 12, sy - 24 + Math.sin(RT.frame / 20) * 2, 40, 40); x.globalAlpha = 1; return; }
    if (n.kind === 'lore') { drawLoreObj(x, n, sx, sy); return; }
    if (n.draw) { n.draw(x, sx, sy); return; }
    if (!(typeof drawNpcLive === 'function' && drawNpcLive(x, n, sx, sy))) x.drawImage(personSprite(n.pal || NPC_PALS[0], n.dir, n.frame), sx, sy - 4, 16, 16);
    if (n.sleep != null && typeof drawSleep === 'function') drawSleep(x, n, sx, sy);
  }
  // signature de l'image : on ne redessine (et ne renvoie au GPU) que si elle change
  function sigOf(e, P) {
    if (e.p) { const g = typeof gaitOf === 'function' ? gaitOf(P.dist || 0, P.moving, typeof playerRunning === 'function' && playerRunning(P)).frame : 0;
      return 'p' + P.dir + g + (P.bike ? 'b' + (P.moving ? RT.frame : 0) : '') + (P.surf ? 's' : '') + (P.moving ? RT.frame >> 1 : RT.frame >> 3) + (G.look || ''); }
    const n = e.n;
    if (n.kind === 'npc' || n.kind === 'trainer' || !n.kind) { if (n.draw || n.sleep != null) return 'x' + RT.frame; const k = typeof npcKey === 'function' ? npcKey(n) : null; return 'n' + (k || n.src) + n.dir + (n.frame || 0); }
    return 'x' + RT.frame;
  }
  function drawSlot(slot, e, P) {
    const u = slot.userData, sc = u.cv.width / CELLW, x = u.ctx;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, u.cv.width, u.cv.height);
    x.setTransform(sc, 0, 0, sc, 0, 0); x.imageSmoothingEnabled = false;
    const oldPS = typeof PS === 'number' ? PS : null; if (oldPS != null && oldPS < sc) PS = sc;   // sprites générés à pleine résolution (cache séparé de la 2D)
    try {
      if (e.p) drawPlayerCell(x, P, 12, 26);
      else { const n = e.n, k = (n.kind === 'npc' || n.kind === 'trainer' || !n.kind) && !n.draw && typeof npcKey === 'function' ? npcKey(n) : null, img = k && typeof npcImgSprite === 'function' ? npcImgSprite(k, n.dir, n.frame || 0) : null;
        if (img) x.drawImage(img, 12, 26, 16, 16); else drawNpcCell(x, n, 12, 30); }
    } catch (err) { }
    if (oldPS != null) PS = oldPS;
    // les pieds du dessin touchent le sol : on cale le bas du sprite sur la case (sinon le perso semble flotter une demi-case plus loin)
    if (e.p || (e.n && (e.n.kind === 'npc' || e.n.kind === 'trainer' || !e.n.kind))) {
      try { const H = u.cv.height, Wd = u.cv.width, y0 = H >> 1, d = x.getImageData(0, y0, Wd, H - y0).data; let foot = 0;
        for (let yy = H - y0 - 1; yy >= 0 && !foot; yy--) { const r = yy * Wd * 4; for (let xx = 3; xx < Wd * 4; xx += 4) if (d[r + xx] > 60) { foot = y0 + yy + 1; break; } }
        if (foot) { const PH = CELLH / 16 * CHAR; u.mesh.position.y = foot / H * PH - PH / 2 - 0.04; } } catch (err) { }
    }
    u.tx.needsUpdate = true;
  }
  // un sprite fait un peu plus d'une case de large : contre un mur ou un meuble haut sur le côté, on le décale légèrement
  const TALL_SIDE = new Set(['w', 'W', 'B', 'H', 'I', 'Z', 'y', 'V', 'R']);
  function sideNudge(X, Y) {
    const x = Math.round(X), y = Math.round(Y), f = X - x; if (Math.abs(f) > 0.05) return 0;
    const tall = (xx) => TALL_SIDE.has(tileAt(xx, y)) || (RT.map.kind === 'int' && (xx < 0 || xx >= RT.map.w));
    const l = tall(x - 1), r = tall(x + 1); return l && !r ? 0.14 : r && !l ? -0.14 : 0;
  }
  let camYaw = 0, camStretch = 1;
  const _eul = new T.Euler();
  function drawActors() {
    _eul.setFromQuaternion(camera.quaternion, 'YXZ'); camYaw = _eul.y; camStretch = Math.min(1.42, 1 / Math.max(0.5, Math.cos(Math.abs(_eul.x) - (H3.lean != null ? H3.lean : LEAN))));
    const bx = -Math.sin(camYaw), bz = -Math.cos(camYaw);
    const P = RT.P, sc = Math.max(4, Math.min(8, typeof PS === 'number' ? PS : 4));
    const list = [{ p: true, X: P.px / TS, Y: P.py / TS }];
    for (const n of RT.npcs) { const X = n.px / TS, Y = n.py / TS; if (Math.abs(X - list[0].X) < 16 && Math.abs(Y - list[0].Y) < 13) list.push({ n, X, Y }); }
    list.length = Math.min(list.length, NSLOT);
    list.forEach((e, i) => {
      const s = slots[i], u = s.userData;
      if (u.cv.width !== CELLW * sc) { u.cv.width = CELLW * sc; u.cv.height = CELLH * sc; u.tx.dispose(); u.sig = ''; }
      const sig = sigOf(e, P); if (sig !== u.sig) { u.sig = sig; drawSlot(s, e, P); }
      // personnages debout (verticaux, tournés vers la caméra seulement à l'horizontale) : un sprite incliné vers la caméra
      // plongeait la tête dans le mur ou le meuble situé derrière lui. La hauteur est compensée pour garder les proportions à l'écran.
      const gy = H3.groundAt(e.X, e.Y); s.visible = true; s.position.set(e.X + sideNudge(e.X, e.Y), gy, e.Y); s.rotation.set(0, camYaw, 0); u.uni.uFoot.value.set(s.position.x, gy, e.Y); u.uni.uBack.value.set(bx, bz); u.uni.uLean.value = H3.lean != null ? H3.lean : LEAN;
      // respiration des PNJ immobiles (faite en 3D, sans redessiner)
      const br = !e.p && e.n && !e.n.mv && (e.n.kind === 'npc' || e.n.kind === 'trainer') ? 1 + Math.sin(RT.frame / 26 + (e.n.hx || 0) * 1.3 + (e.n.hy || 0)) * 0.012 : 1;
      s.scale.set(1 / br, br * camStretch, 1);
      const bl = slots.blobs[i], nk = e.n && e.n.kind; bl.visible = !(e.p && P.surf) && nk !== 'legend'; bl.position.set(e.X, gy + 0.02, e.Y + 0.05);
    });
    for (let i = list.length; i < NSLOT; i++) { slots[i].visible = false; slots.blobs[i].visible = false; slots[i].userData.sig = ''; }
  }

  /* ---------- Image ---------- */
  function render3D() {
    const m = RT.map, P = RT.P, now = performance.now() / 1000, dt = Math.min(0.1, lastT ? now - lastT : 0.016); lastT = now;
    if (!world || world.map !== m || world.layers !== m.layers || H3.rebuild) { H3.rebuild = false; if (world) disposeWorld(world); world = makeWorld(m); look.set(P.px / TS, 0.4, P.py / TS); world.snap = true; }
    const px = P.px / TS, pz = P.py / TS; streamChunks(world, px, pz);
    // ambiance
    const tod = typeof timeOfDay === 'function' ? timeOfDay() : 'day', outdoor = m.kind !== 'int' && m.kind !== 'cave' && m.outdoor !== false;
    const nightT = !outdoor ? (m.kind === 'cave' ? 0.75 : 0.15) : tod === 'night' ? 1 : tod === 'evening' ? 0.45 : tod === 'morning' ? 0.15 : 0;
    const wx = weatherFor(m), k = Math.min(1, dt * 0.6); H3.weather = wx;
    envK.night = lerp(envK.night, nightT, world.snap ? 1 : k);
    for (const [key, on] of [['rain', wx === 'pluie'], ['fog', wx === 'brume' || wx === 'pluie'], ['snow', wx === 'neige'], ['pollen', wx === 'pollen' || wx === 'clair']]) envK[key] = lerp(envK[key], on ? (key === 'fog' && wx === 'pluie' ? 0.45 : key === 'pollen' && wx === 'clair' ? 0.35 : 1) : 0, world.snap ? 1 : k);
    const n = envK.night, dusk = tod === 'evening' ? 1 : tod === 'morning' ? 0.6 : 0;
    let sky = outdoor ? (n > 0.5 ? mix('#f09a6a', '#0b1330', (n - 0.5) * 2) : mix('#9fd0f0', '#f09a6a', Math.min(1, dusk * 0.7 + n))) : m.kind === 'cave' ? h2r('#0c0a10') : h2r('#141018');
    const gr = h2r('#8a9aa8'), wet = envK.rain * 0.5 + envK.fog * 0.45; if (outdoor) sky = sky.map((v, i) => lerp(v, gr[i] * (1 - n * 0.85), wet));
    scene.background.setRGB(...sky); scene.fog.color.setRGB(...sky);
    scene.fog.density = m.kind === 'int' ? 0.0 : m.kind === 'cave' ? 0.06 : 0.015 + envK.fog * 0.04 + envK.rain * 0.01 + envK.snow * 0.012;   // brume légère au loin
    // soleil qui suit l'heure réelle : levé à l'est (6 h), haut à midi, couchant à l'ouest (20 h) ; la lune ensuite
    { const d = new Date(), hr = d.getHours() + d.getMinutes() / 60, day = hr >= 6 && hr <= 20, a = day ? (hr - 6) / 14 * Math.PI : ((hr + 24 - 20) % 24) / 10 * Math.PI;
      const el = Math.max(0.28, Math.sin(a)), az = Math.cos(a);
      sun.position.set(px + az * 14, 3 + el * 14, pz + 7 - el * 2); sun.target.position.set(px, 0, pz); }
    sun.color.setRGB(...(n > 0.8 ? h2r('#9fb4ff') : mix('#fff3dc', '#ffae6a', dusk)));
    sun.intensity = (outdoor ? lerp(1.35, 0.22, n) * (1 - envK.rain * 0.45) : m.kind === 'cave' ? 0.12 : 0.55); sun.castShadow = H3.mode === 2;
    hemi.intensity = outdoor ? lerp(0.6, 0.25, n) : m.kind === 'cave' ? 0.25 : 0.75;
    hemi.color.setRGB(...(outdoor ? mix('#cfe8ff', '#3a4a8a', n) : m.kind === 'cave' ? h2r('#5a5a8a') : h2r('#fff0d8')));
    hemi.groundColor.setRGB(...(outdoor ? mix('#6a7a4a', '#1a1a2a', n) : h2r('#4a3a2a')));
    amb.intensity = m.kind === 'cave' ? 0.08 : 0.12;
    WU.uT.value = now; WU.uNight.value = n; WU.uRain.value = envK.rain;
    world.windows.forEach(w => (w.emissiveIntensity = outdoor ? n * 1.6 : 0)); (world.glass || []).forEach(g => (g.opacity = 0.5 - n * 0.38));
    world.spin.forEach(o => (o.rotation.y = now));
    world.spinMats.forEach(mt => (mt.emissiveIntensity = 0.7 + Math.sin(now * 2) * 0.3));
    world.screens.forEach(mt => (mt.emissiveIntensity = 0.8 + Math.sin(now * 7) * 0.05));
    world.lampHeads.forEach(h => (h.emissiveIntensity = 0.3 + n * 3));
    world.groundMats.forEach(g => { g.roughness = g.userData.base - envK.rain * 0.5; g.metalness = envK.rain * 0.15; g.color.setScalar(1 - envK.rain * 0.22); });
    // lampadaires (6 plus proches) et lanterne du joueur dans les grottes
    const near = world.lamps.map(l => [l, (l[0] - px) ** 2 + (l[1] - pz) ** 2]).sort((a, b) => a[1] - b[1]);
    lampLights.forEach((L, i) => {
      if (m.kind === 'cave' && i === 0) { L.position.set(px, 1.6, pz + 0.3); L.intensity = 1.6; L.distance = 9; L.color.set('#ffd8a0'); return; }
      const l = near[i]; L.distance = 6; L.color.set('#ffc878'); if (l) { L.position.set(l[0][0], 1.7, l[0][1]); L.intensity = n * 1.6; } else L.intensity = 0;
    });
    // météo
    const fx = px, fz = pz;
    rain.visible = envK.rain > 0.02; if (rain.visible) { const a = rain.geometry.attributes.position.array; rainV.forEach((v, i) => { v[1] -= dt * 1.6; if (v[1] < 0) { v[1] += 1; v[0] = Math.random(); v[2] = Math.random(); } const X = fx - 14 + v[0] * 28, Z = fz - 12 + v[2] * 24, Y = v[1] * 12; a.set([X, Y, Z, X - 0.05, Y - 0.4, Z + 0.02], i * 6); }); rain.geometry.attributes.position.needsUpdate = true; rain.material.opacity = envK.rain * 0.5; }
    flakes.visible = envK.snow > 0.02; if (flakes.visible) { const a = flakes.geometry.attributes.position.array; flakeV.forEach((v, i) => { v[1] -= dt * 0.12; v[3] += dt; if (v[1] < 0) { v[1] += 1; v[0] = Math.random(); v[2] = Math.random(); } a.set([fx - 14 + v[0] * 28 + Math.sin(v[3]) * 0.4, v[1] * 10, fz - 12 + v[2] * 24], i * 3); }); flakes.geometry.attributes.position.needsUpdate = true; flakes.material.opacity = envK.snow * 0.9; }
    pollen.visible = envK.pollen > 0.05 && envK.rain < 0.5; if (pollen.visible) { const a = pollen.geometry.attributes.position.array; pollenV.forEach((v, i) => { v[3] += dt * 0.5; a.set([fx + v[0] + Math.sin(v[3] + now * 0.3) * 0.8, 0.4 + v[1] + Math.sin(now * 0.7 + i) * 0.3, fz + v[2] + Math.cos(v[3]) * 0.6], i * 3); }); pollen.geometry.attributes.position.needsUpdate = true; pollen.material.opacity = envK.pollen * (0.5 + n * 0.4); }
    // personnages
    drawActors();
    // halo sous la case visée
    if (!H3.field && !P.moving && !RT.busy && !(UI.stack && UI.stack.length)) { const [dx, dy] = DXY[P.dir], tx = P.x + dx, ty = P.y + dy, t = tileAt(tx, ty);
      const inter = !!RT.npcs.find(nn => nn.x === tx && nn.y === ty) || 'SCB~btc'.includes(t);
      halo.visible = true; halo.position.set(tx, 0.04 + Math.max(H3.groundAt(tx, ty), t === '~' ? -0.08 : 0), ty); const kk = 0.5 + 0.5 * Math.sin(now * 4); halo.scale.setScalar(inter ? 1 + kk * 0.08 : 0.9); halo.material.opacity = inter ? 0.55 + kk * 0.35 : 0.2;
    } else halo.visible = false;
    // caméra : 45°, suivi doux
    if (H3.field) { const c = H3.field.cam(now, dt); camera.position.set(...c.pos); look.set(...c.look); camera.lookAt(look); H3.field.hook(dt, now); }
    else {
      const indoor = m.kind === 'int', dist = indoor ? 6.6 : 9.4, hgt = indoor ? 6.4 : m.kind === 'town' ? 8.8 : 7.6;   // un peu plus haut en ville : les bâtiments sont plus grands
      const tp = [px, hgt, pz + dist], kc = world.snap ? 1 : 1 - Math.exp(-dt * 5);
      camera.position.set(lerp(camera.position.x, tp[0], kc), lerp(camera.position.y, tp[1], kc), lerp(camera.position.z, tp[2], kc));
      look.set(lerp(look.x, px, kc), lerp(look.y, 0.4, kc), lerp(look.z, pz, kc)); camera.lookAt(look);
    }
    // découpe devant le joueur : les bâtiments hauts ne le cachent plus
    camera.updateMatrixWorld(); { const v = new T.Vector3(px, 0.75, pz).project(camera); CUT.uCutP.value.set(v.x, v.y, v.z); CUT.uCutA.value = camera.aspect; CUT.uCutOn.value = H3.field || m.kind === 'int' ? 0 : 1; }
    CUT.uCloud.value = outdoor && Q().cloud ? 0.16 * (1 - n) * (1 - envK.rain) : 0; CUT.uCT.value = now;
    if (life) try { updateLife(world, life, now, dt, px, pz, n, outdoor && !H3.field); } catch (e) { }
    world.snap = false;
    if (H3.mode === 2 && post.ok) post.render(H3.field ? 0.45 : outdoor ? 1 : 0.6, 0.35 + n * 0.35); else { R.setRenderTarget(null); R.render(scene, camera); }
  }
  function project(wx, wy, wz) { const v = new T.Vector3(wx, wy, wz).project(camera); return [(v.x + 1) * 120, (1 - v.y) * 80]; }

  /* ---------- Post-traitement : flou de profondeur (maquette), lueur, vignette ---------- */
  function makePost() {
    const out = { ok: false, resize() { }, render() { } };
    try {
      const gl2 = R.capabilities.isWebGL2, RT_ = gl2 && T.WebGLMultisampleRenderTarget ? T.WebGLMultisampleRenderTarget : T.WebGLRenderTarget;
      const main = new RT_(4, 4), a = new T.WebGLRenderTarget(4, 4, { depthBuffer: false }), b = new T.WebGLRenderTarget(4, 4, { depthBuffer: false });
      const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
      const blur = new T.ShaderMaterial({ uniforms: { tIn: { value: null }, uDir: { value: new T.Vector2() } }, vertexShader: V, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv; void main(){ vec3 c = texture2D(tIn, vUv).rgb*0.227;
          c += (texture2D(tIn, vUv+uDir*1.3846).rgb + texture2D(tIn, vUv-uDir*1.3846).rgb)*0.3162; c += (texture2D(tIn, vUv+uDir*3.2308).rgb + texture2D(tIn, vUv-uDir*3.2308).rgb)*0.0703; gl_FragColor = vec4(c,1.0); }` });
      const comp = new T.ShaderMaterial({ uniforms: { tS: { value: main.texture }, tB: { value: b.texture }, uTilt: { value: 1 }, uBloom: { value: 0.4 } }, vertexShader: V, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D tS, tB; uniform float uTilt, uBloom; varying vec2 vUv;
          vec3 srgb(vec3 c){ c = clamp(c,0.0,1.0); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
          void main(){ vec3 s = texture2D(tS, vUv).rgb, bl = texture2D(tB, vUv).rgb; float f = smoothstep(0.24, 0.0, vUv.y) + smoothstep(0.68, 1.0, vUv.y);
            vec3 c = mix(s, bl, clamp(f*uTilt, 0.0, 1.0)); c += max(bl - 0.7, 0.0) * uBloom; c *= mix(0.72, 1.0, smoothstep(0.9, 0.3, length(vUv-0.5)));
            gl_FragColor = vec4(srgb(c), 1.0); }` });
      const quad = new T.Mesh(new T.PlaneGeometry(2, 2), blur); quad.frustumCulled = false; const qs = new T.Scene(); qs.add(quad); const qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      out.resize = (w, h) => { const pr = R.getPixelRatio(), W = Math.max(4, Math.floor(w * pr)), H = Math.max(4, Math.floor(h * pr)); main.setSize(W, H); a.setSize(W >> 1, H >> 1); b.setSize(W >> 1, H >> 1); };
      out.render = (tilt, bloom, scn, cam) => {
        R.setRenderTarget(main); R.render(scn || scene, cam || camera);
        const pass = (s, d, dx, dy) => { quad.material = blur; blur.uniforms.tIn.value = s.texture; blur.uniforms.uDir.value.set(dx / d.width, dy / d.height); R.setRenderTarget(d); R.render(qs, qc); };
        pass(main, a, 1, 0); pass(a, b, 0, 1); pass(b, a, 2, 0); pass(a, b, 0, 2);
        comp.uniforms.uTilt.value = tilt; comp.uniforms.uBloom.value = bloom; quad.material = comp; R.setRenderTarget(null); R.render(qs, qc);
      };
      out.ok = true;
    } catch (e) { console.warn('post-traitement indisponible', e); }
    return out;
  }


  H3.debug = () => ({ wall: (b, m) => wallStyle(b, m || RT.map), facade: (b, m) => { const st = wallStyle(b, m || RT.map), c = mkCanvas(b.w * TS * 2, b.h * TS); c.getContext('2d').fillStyle = '#f2ead8'; c.getContext('2d').fillRect(0, 0, c.width, c.height); return Object.assign(restyleFacade(c, st, b.w - 0.06, Math.max(1.1, b.h * 0.5)), { st }); }, info: () => R && Object.assign({}, R.info.render, R.info.memory), atlas: slots[0] && slots[0].userData.cv, slots: () => slots.map(s => s.userData.cv), chunk: (cx, cy) => chunkGround(RT.map, cx, cy), building: b => { const c = mkCanvas(b.w * TS * 2, b.h * TS * 2), x = c.getContext('2d'); x.scale(2, 2); x.translate(-b.x * TS, -b.y * TS); drawBuilding(x, b); return c; } });
  /* ---------- Branchement sur le jeu ---------- */
  function fail(e) {
    console.error('Rendu 3D désactivé :', e); H3.failed = true; H3.err = String(e && e.message || e);
    if (glc) glc.style.display = 'none';
    try { if (typeof toast === 'function') toast('Rendu 3D indisponible : retour en 2D.'); } catch (e2) { }
  }
  const _draw = drawOverworld;
  drawOverworld = function (x) {
    if (H3.mode === 0 || H3.failed) { if (glc) glc.style.display = 'none'; return _draw(x); }
    try {
      if (!R && !init()) return _draw(x);
      glc.style.display = 'block'; H3.battleOn = false; H3.field = null; if (BS && BS.actors.parent === scene) scene.remove(BS.actors);
      if (!H3.shadow) { H3.shadow = mkCanvas(240, 160); H3.shadowCtx = H3.shadow.getContext('2d'); }
      H3.shadowCtx.setTransform(1, 0, 0, 1, 0, 0); H3.shadowCtx.imageSmoothingEnabled = false; _draw(H3.shadowCtx);
      render3D();
      x.clearRect(0, 0, 240, 160);
      if (RT.bubble) { const n = RT.bubble.npc, [sx0, sy0] = project(n.px / TS, 2.05, n.py / TS), sx = sx0 - 8, sy = sy0 - 6;
        x.fillStyle = '#ffffff'; x.fillRect(sx + 3, sy, 10, 11); x.strokeStyle = '#22202a'; x.strokeRect(sx + 3.5, sy + 0.5, 9, 10); x.fillStyle = '#d84a3a'; x.fillRect(sx + 7, sy + 2, 2, 5); x.fillRect(sx + 7, sy + 8, 2, 1); }
    } catch (e) { fail(e); return _draw(x); }
  };

  /* ============================================================
     COMBATS EN 2.5D : arène 3D, créatures animées (mêmes dessins), travellings,
     éclats de particules, tremblements sur les coups puissants
     ============================================================ */
  let BS = null;   // scène de combat
  function initBattle() {
    const sc = new T.Scene(); sc.fog = new T.FogExp2('#b8d8f0', 0.025); sc.background = new T.Color('#b8d8f0');
    const cam = new T.PerspectiveCamera(38, camera.aspect, 0.1, 200);
    const hemi2 = new T.HemisphereLight('#e8f4ff', '#6a7a4a', 0.7), sun2 = new T.DirectionalLight('#fff3dc', 1.25), amb2 = new T.AmbientLight('#8090b0', 0.15);
    sun2.position.set(-4, 9, 6); sun2.castShadow = true; sun2.shadow.mapSize.set(1024, 1024); Object.assign(sun2.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 }); sun2.shadow.camera.updateProjectionMatrix(); sun2.shadow.bias = -0.0006;
    sc.add(hemi2, sun2, amb2);
    const ground = new T.Mesh(new T.CircleGeometry(10, 48), std({ roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; sc.add(ground);
    const back = new T.Mesh(new T.CylinderGeometry(13, 13, 9, 48, 1, true, Math.PI * 0.62, Math.PI * 0.76), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, toneMapped: false })); back.position.set(0, 3.2, 0); sc.add(back);
    const actors = new T.Group(); sc.add(actors);
    const plat = (x, z, r) => { const m = new T.Mesh(platGeo(r, Math.round(x * 10)), std({ roughness: 0.95, vertexColors: true })); m.position.set(x, 0.06, z); m.receiveShadow = true; sc.add(m); return m; };
    const pf = plat(2.1, -1.5, 1.35), pp = plat(-1.8, 1.9, 1.5);
    const mk = () => { const cv = mkCanvas(320, 320), tx = new T.CanvasTexture(cv); tx.encoding = T.sRGBEncoding;
      const mat = std({ map: tx, transparent: true, alphaTest: 0.25, roughness: 0.85, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0, side: T.DoubleSide });
      const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), mat); mesh.castShadow = true; mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tx, alphaTest: 0.5 });
      const g = new T.Group(); g.add(mesh); actors.add(g); return { cv, ctx: cv.getContext('2d'), tx, mat, mesh, g }; };
    // particules
    const NP = 300, pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array(NP * 3), 3)); pg.setAttribute('color', new T.BufferAttribute(new Float32Array(NP * 3), 3));
    const dc = mkCanvas(32, 32), dx = dc.getContext('2d'), gr = dx.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); dx.fillStyle = gr; dx.fillRect(0, 0, 32, 32);
    const parts = new T.Points(pg, new T.PointsMaterial({ size: 0.22, vertexColors: true, map: ctex(dc), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })); parts.frustumCulled = false; actors.add(parts);
    const rim = new T.DirectionalLight('#9ac8ff', 0.55); rim.position.set(3, 4, -8); sc.add(rim);
    const deco = new T.Group(); sc.add(deco);
    const bc = mkCanvas(32, 32), bx2 = bc.getContext('2d'), bg2 = bx2.createRadialGradient(16, 16, 0, 16, 16, 16); bg2.addColorStop(0, 'rgba(0,0,0,.55)'); bg2.addColorStop(1, 'rgba(0,0,0,0)'); bx2.fillStyle = bg2; bx2.fillRect(0, 0, 32, 32);
    const blobM = new T.MeshBasicMaterial({ map: ctex(bc), transparent: true, depthWrite: false }), blobG = new T.PlaneGeometry(1, 1); blobG.rotateX(-Math.PI / 2);
    const bf = new T.Mesh(blobG, blobM), bp = new T.Mesh(blobG, blobM); bf.position.set(2.1, 0.13, -1.5); bp.position.set(-1.8, 0.13, 1.9); actors.add(bf, bp);
    BS = { actors, sc, cam, sun: sun2, hemi: hemi2, rim, deco, bf, bp, ground, back, pf, pp, f: mk(), p: mk(), parts, PV: Array.from({ length: NP }, () => ({ life: 0 })), pi: 0, key: '', b: null, t0: 0, shake: 0, look: new T.Vector3(), push: 0 };
  }
  const FPOS = [2.1, 0, -1.5], PPOS = [-1.8, 0, 1.9];   // positions courantes (terrain ou arène)
  function emit(at, color, n, mode) {
    const c = h2r(color || '#ffffff');
    for (let k = 0; k < n; k++) { const p = BS.PV[BS.pi = (BS.pi + 1) % BS.PV.length], a = Math.random() * 6.28, sp = mode === 'up' ? 0.5 : 1.8 + Math.random() * 2.6;
      Object.assign(p, { x: at[0] + (mode === 'up' ? (Math.random() - 0.5) * 1.6 : 0), y: (at[1] || 1.1) + (mode === 'up' ? -0.9 : 0), z: at[2], vx: Math.cos(a) * sp, vy: mode === 'up' ? 1.6 + Math.random() : (Math.random() - 0.15) * 3.2, vz: Math.sin(a) * sp * 0.6, life: 0.6 + Math.random() * 0.5, g: mode === 'up' ? -0.3 : 4.5, c }); }
  }
  // on suit les attaques du combat d'origine pour ajouter les effets 3D
  try {
    const _aa = animAttack; animAttack = async function (side, mv) {
      if (BS && H3.battleOn && mv) { const from = side === 'p' ? PPOS : FPOS, to = side === 'p' ? FPOS : PPOS, col = TC[mv.t] || '#ffffff';
        BS.push = side === 'p' ? 1 : -1; BS.lastCol = col;
        if (mv.c === 's') { BS.proj = { from: from.slice(), to: to.slice(), t: 0, col }; } else if (mv.c !== 'p') emit([from[0], from[1] + 1.2, from[2]], col, 26, 'up'); }
      return _aa(side, mv);
    };
    const _ah = animHit; animHit = async function (side, eff) {
      if (BS && H3.battleOn) { const at = side === 'p' ? PPOS : FPOS; emit([at[0], at[1] + 1.2, at[2]], BS.lastCol || '#ffffff', eff > 1 ? 70 : 38); BS.shake = Math.max(BS.shake, eff > 1 ? 0.55 : 0.2); }
      return _ah(side, eff);
    };
    const _as = animSend; animSend = async function (side) { if (BS && H3.battleOn) { const at = side === 'p' ? PPOS : FPOS; emit([at[0], at[1] + 1.1, at[2]], '#ffffff', 30); } return _as(side); };
  } catch (e) { }
  function battleEnvTex(key) {
    BS.cache ||= {}; if (BS.cache[key]) return BS.cache[key];
    const bg = battleBG(B.env, B.tod, B.reg);
    const sky = mkCanvas(480, 200), sx = sky.getContext('2d'); sx.imageSmoothingEnabled = true; sx.drawImage(bg, 0, 0, 240, 84, 0, 0, 480, 200);
    const gc = mkCanvas(128, 128), gx = gc.getContext('2d'); gx.imageSmoothingEnabled = true; gx.drawImage(bg, 0, 118, 240, 40, 0, 0, 128, 128);
    const st = gx.getImageData(64, 64, 1, 1).data, plat = bg.getContext('2d').getImageData(178, 72, 1, 1).data;
    const g = new T.CanvasTexture(gc); g.encoding = T.sRGBEncoding; g.wrapS = g.wrapT = T.RepeatWrapping; g.repeat.set(5, 5);
    const sk = new T.CanvasTexture(sky); sk.encoding = T.sRGBEncoding;
    return (BS.cache[key] = { g, sk, fog: [st[0] / 255, st[1] / 255, st[2] / 255], sky0: sx.getImageData(240, 4, 1, 1).data, plat: `rgb(${plat[0]},${plat[1]},${plat[2]})` });
  }
  // plateforme de combat : disque de terre au bord irrégulier, légèrement bombé, flancs plus sombres
  function platGeo(r, seed) {
    const g = nonIdx(new T.CylinderGeometry(r, r * 1.1, 0.2, 56, 3)), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.hypot(x, z), a = Math.atan2(z, x);
      const j = d > 0.01 ? 1 + 0.07 * (hn3(Math.cos(a) * 2.5 + 5, Math.sin(a) * 2.5 + 5, y * 2, seed) - 0.5) * 2 + 0.025 * Math.sin(a * 11 + seed) : 1;
      const top = y > 0.09 ? 0.05 * (1 - (d / r) * (d / r)) : 0;
      p.setXYZ(i, x * j, y + top + (y < 0 ? 0 : 0.02 * (hn3(x * 3, 0, z * 3, seed + 3) - 0.5)), z * j); }
    g.computeVertexNormals(); g.translate(0, 0.04, 0);
    return paint(g, (x, y, z, ny) => { const n = 0.85 + 0.25 * hn3(x * 5, y * 5, z * 5, seed + 9); const s = ny > 0.6 ? n * (1 - 0.18 * Math.hypot(x, z) / r) : n * (0.5 + 0.4 * (y + 0.06) / 0.3); return [s, s, s]; });
  }
  function buildDeco(env) {
    const d = BS.deco, RC = BS.res ||= {};
    while (d.children.length) { const c = d.children.pop(); if (c.geometry && !c.userData.keep) c.geometry.dispose(); }
    const g = (k, fn) => (RC[k] ||= fn());
    const r = rng(hashStr('deco' + env)), ring = (n, r0, r1, a0 = 0.5, a1 = 2.65) => Array.from({ length: n }, () => { const a = a0 + r() * (a1 - a0), rr = r0 + r() * (r1 - r0); return [Math.cos(a) * rr, -Math.sin(a) * rr, 0.8 + r() * 0.6, r() * 6]; });
    const put = (geo, mat, list, y = 0, sy = 1, tint) => { const im = instanced(geo, mat, list.map(t => [t[0], y * t[2], t[1], t[3], t[2], 1, sy, 1])); im.userData.keep = true;
      if (tint) { const c = new T.Color(); list.forEach((t, i) => { const v = 1 - tint + r() * tint * 2; c.setRGB(v, v * (0.97 + r() * 0.06), v * (0.94 + r() * 0.08)); im.setColorAt(i, c); }); if (im.instanceColor) im.instanceColor.needsUpdate = true; }
      d.add(im); return im; };
    const vm = (color, o = {}) => std(Object.assign({ color, vertexColors: true, roughness: 0.9 }, o));
    const leafT = (tr) => g('leafT' + tr, () => ctex(leafCanvas({ tr, tr2: lhex(tr, 0.1), tr3: dhex(tr, 0.12) }, false)));
    const trees = (kind, snow, list, leaf, trunkC) => { const G = g('tree_' + kind + (snow ? 'n' : ''), () => treeGeo(kind, snow));
      if (G.trunk) put(G.trunk, vm(trunkC || '#6a4a2e', { roughness: 1 }), list);
      if (G.crown) put(G.crown, vm(kind === 'cactus' ? '#5a9a4a' : '#ffffff', { map: kind === 'cactus' ? null : leafT(leaf), side: G.double ? T.DoubleSide : T.FrontSide }), list, 0, 1, 0.12); };
    const rocks = (list, color, snow, moss) => [0, 1, 2].forEach(i => { const L = list.filter((_, k) => k % 3 === i); if (L.length) put(g('rock' + i + (snow ? 'n' : '') + (moss ? 'm' : ''), () => rockGeo(i, snow, moss)), vm(color, { roughness: 0.95 }), L, 0.12, 1, 0.1); });
    const bushes = (list, color, snow) => put(g('bush' + (snow ? 'n' : ''), () => bushGeo(snow)), vm(color), list, 0, 1, 0.12);
    const tuft = () => g('tuft', () => { const parts = []; for (let k = 0; k < 5; k++) { const c = nonIdx(new T.ConeGeometry(0.035, 0.32 + (k % 3) * 0.08, 3)); c.translate(0, 0.16, 0); parts.push(place(c, Math.cos(k * 1.3) * 0.06, 0, Math.sin(k * 1.3) * 0.06, 1, 1, 1, k, (k - 2) * 0.18)); }
      const m = merge(parts); return paint(m, (x, y) => { const s = 0.55 + y * 1.5; return [s, s, s]; }); });
    if (env === 'grass' || env === 'sacred') {
      const sac = env === 'sacred', far = ring(18, 7.5, 10.5);
      trees('feuillu', false, far.filter((_, i) => i % 3), sac ? '#7ab890' : '#4a8f3e');
      trees('ovale', false, far.filter((_, i) => !(i % 3)), sac ? '#8ac8a8' : '#3f8a46');
      bushes(ring(14, 4.5, 7.5, -0.2, 3.3), sac ? '#7ab898' : '#4f9a42');
      rocks(ring(6, 4, 7.5, -0.3, 3.4), '#9a9488', false, true);
      put(tuft(), vm(sac ? '#8ac8a0' : '#5fa84a'), ring(70, 2.4, 7, -0.3, 3.4), 0, 1, 0.15);
      put(g('flower', () => merge([place(nonIdx(new T.CylinderGeometry(0.008, 0.008, 0.22, 3)), 0, 0.11, 0), place(blob(0.05, 0, 0.1, 81), 0, 0.24, 0, 1, 0.6, 1)])), vm(sac ? '#f0d0ff' : '#ffd86a', { emissive: sac ? '#a080c0' : '#ffb84a', emissiveIntensity: 0.25 }), ring(28, 2.6, 6.5, -0.3, 3.4), 0, 1, 0.1);
    } else if (env === 'cave') {
      rocks(ring(16, 6, 10), '#6a6272');
      const stal = g('stal', () => { const c = nonIdx(new T.ConeGeometry(0.32, 1.8, 9, 6)), p = c.attributes.position; c.translate(0, 0.9, 0);
        for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.18 * (hn3(p.getX(i) * 4, y * 3, p.getZ(i) * 4, 90) - 0.5) * 2; p.setX(i, p.getX(i) * k + 0.05 * Math.sin(y * 2)); p.setZ(i, p.getZ(i) * k); }
        smoothNormals(c); return paint(c, (x, y) => { const s = 0.45 + 0.35 * y / 1.8; return [s, s, s]; }); });
      put(stal, vm('#625a6e', { roughness: 0.8 }), ring(14, 4.5, 9.5, -0.2, 3.3), 0, 1, 0.15);
      const crys = g('crys', () => { const parts = []; [[0, 0.9, 0, 0], [0.18, 0.6, 0.4, 0.1], [-0.16, 0.5, -0.45, -0.1], [0.05, 0.45, 0.15, 0.55]].forEach(([x, h, rz, rx], i) => { const c = nonIdx(new T.CylinderGeometry(0, 0.11, h, 6)); c.translate(0, h / 2, 0); parts.push(place(c, x, 0, (i % 2) * 0.08, 1, 1, 1, i, rz, rx)); });
        const m = merge(parts); m.computeVertexNormals(); return paint(m, (x, y) => { const s = 0.7 + 0.5 * y; return [s, s, s]; }); });
      put(crys, vm('#9a8ac8', { emissive: '#6a5ab8', emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.1 }), ring(9, 3.5, 7.5, -0.3, 3.4));
    } else if (env === 'snow') {
      trees('sapin', true, ring(18, 7.5, 10.5), '#2f5a4a', '#5a4a3e');
      rocks(ring(8, 4, 8, -0.3, 3.4), '#8a8e98', true);
      bushes(ring(10, 3.5, 7, -0.3, 3.4), '#3a6a52', true);
      put(g('drift', () => paint(place(blob(0.5, 1, 0.12, 95), 0, 0, 0, 1, 0.28, 1), () => [1, 1, 1])), vm('#f4f8ff', { roughness: 0.7 }), ring(14, 2.8, 7, -0.3, 3.4), 0, 1, 0.04);
    } else if (env === 'water') {
      rocks(ring(10, 4, 8.5), '#8a7a6a', false, true);
      put(g('lily', () => { const c = nonIdx(new T.CircleGeometry(0.28, 14, 0.3, Math.PI * 2 - 0.4)); c.rotateX(-Math.PI / 2); c.translate(0, 0.02, 0); return paint(c, () => [1, 1, 1]); }), vm('#4a9a4a'), ring(16, 3, 7.5, -0.3, 3.4), 0, 1, 0.15);
      put(tuft(), vm('#6a9a4a'), ring(24, 6, 9), 0, 2.2, 0.15);
    } else if (env === 'indoor') {
      // colonnes : base, fût cannelé, chapiteau
      const colG = g('column', () => { const shaft = nonIdx(new T.CylinderGeometry(0.3, 0.33, 3.4, 16, 1, true)), p = shaft.attributes.position;
        for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.05 * Math.max(0, Math.cos(a * 8)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
        smoothNormals(shaft); shaft.translate(0, 2.05, 0);
        const base = nonIdx(new T.BoxGeometry(0.85, 0.2, 0.85)); base.translate(0, 0.1, 0);
        const torus = nonIdx(new T.CylinderGeometry(0.38, 0.42, 0.15, 16)); torus.translate(0, 0.27, 0);
        const cap = nonIdx(new T.CylinderGeometry(0.46, 0.32, 0.25, 16)); cap.translate(0, 3.87, 0);
        const ab = nonIdx(new T.BoxGeometry(0.95, 0.16, 0.95)); ab.translate(0, 4.07, 0);
        const m = merge([base, torus, shaft, cap, ab]); return paint(m, (x, y) => { const s = 0.75 + 0.25 * Math.min(1, y / 4); return [s, s, s]; }); });
      put(colG, vm('#d8d0e8', { roughness: 0.5 }), ring(10, 7.5, 9), 0, 1, 0.05);
      put(g('vase', () => { const pts = [[0, 0], [0.18, 0], [0.22, 0.1], [0.3, 0.35], [0.22, 0.6], [0.16, 0.7], [0.2, 0.78]].map(([a, b]) => new T.Vector2(a, b)); return paint(nonIdx(new T.LatheGeometry(pts, 14)), (x, y) => [0.7 + y * 0.4, 0.7 + y * 0.4, 0.7 + y * 0.4]); }), vm('#c8a87a', { roughness: 0.6 }), ring(6, 5, 7), 0, 1, 0.08);
    }
  }
  const AF = [2.1, 0, -1.5], AP = [-1.8, 0, 1.9];
  // créatures, ombres, projectiles et particules (communs au terrain et à l'arène)
  function updateActors(cam, dt, now) {
    const t = RT.frame / 60, variant = (s, ph) => s.flash > 0 ? 'hurt' : s.act ? 'open' : ((RT.frame + ph) % 220) < 9 ? 'blink' : '';
    const right = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const side = (S, m, back, pos, size, ph) => {
      const s = back ? B.spr.p : B.spr.f, show = m && s.vis && !(s.flash && Math.floor(s.flash * 10) % 2 === 1);
      S.g.visible = !!(m && s.vis); if (!m || !s.vis) return;
      const img = battleMon(m.sp, m.shiny, back, variant(s, ph)), x = S.ctx; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 320, 320);
      try { if (typeof galAnim === 'function' && SP[m.sp]) galAnim(x, img, 0, 0, 320, 320, t + (back ? 0 : 0.9), { sp: m.sp, act: s.act, pop: s.pop || 0, hurt: s.flash > 0, back }); else x.drawImage(img, 0, 0, 320, 320); } catch (e) { x.drawImage(img, 0, 0, 320, 320); }
      S.tx.needsUpdate = true;
      const sc = (s.scale || 1) * (1 + 0.08 * (s.pop || 0)) * size;
      S.g.position.set(pos[0] + right.x * s.x / 30, pos[1] - s.y / 30, pos[2] + right.z * s.x / 30);
      S.g.quaternion.copy(cam.quaternion); S.g.scale.set(sc, sc, sc); S.mesh.position.y = 0.5 - 0.06;
      S.mat.opacity = s.a == null ? 1 : s.a; S.mat.visible = !!show; S.mat.emissiveIntensity = s.flash > 0 ? 0.9 : 0; S.mat.emissive.set(s.flash > 0 && Math.floor(s.flash * 14) % 2 ? '#ff5a4a' : '#ffffff');
    };
    const field = !!H3.field;
    side(BS.f, fm(), false, FPOS, field ? 2.2 : 2.6, 0); side(BS.p, B.spr.p.vis ? pm() : null, true, PPOS, field ? 2.4 : 3.0, 97);
    BS.bf.visible = BS.f.g.visible; BS.bp.visible = BS.p.g.visible;
    BS.bf.position.set(BS.f.g.position.x, FPOS[1] + 0.04, BS.f.g.position.z); BS.bf.scale.set(field ? 1.8 : 2.2, 1, field ? 1.1 : 1.3);
    BS.bp.position.set(BS.p.g.position.x, PPOS[1] + 0.04, BS.p.g.position.z); BS.bp.scale.set(field ? 2 : 2.5, 1, field ? 1.2 : 1.4);
    if (BS.proj) { const P = BS.proj; P.t += dt * 2.2; const k = Math.min(1, P.t); const x = lerp(P.from[0], P.to[0], k), z = lerp(P.from[2], P.to[2], k), y = lerp(P.from[1], P.to[1], k) + 1.1 + Math.sin(k * Math.PI) * 0.8; emit([x, y, z], P.col, 6); if (k >= 1) BS.proj = null; }
    const pa = BS.parts.geometry.attributes.position.array, ca = BS.parts.geometry.attributes.color.array;
    BS.PV.forEach((p, i) => { if (p.life > 0) { p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = Math.max(0, Math.min(1, p.life * 2)); pa[i * 3] = p.x; pa[i * 3 + 1] = p.y; pa[i * 3 + 2] = p.z; ca[i * 3] = p.c[0] * f; ca[i * 3 + 1] = p.c[1] * f; ca[i * 3 + 2] = p.c[2] * f; } else pa[i * 3 + 1] = -99; });
    BS.parts.geometry.attributes.position.needsUpdate = true; BS.parts.geometry.attributes.color.needsUpdate = true;
  }
  // caméra de combat sur le terrain : part de la caméra d'exploration, s'écarte, se balance, suit les attaques
  function fieldCam(now, dt) {
    const e = Math.min(1, (now - BS.t0) / 1.3), ease = 1 - Math.pow(1 - e, 3); BS.push *= Math.pow(0.18, dt);
    const cx = (FPOS[0] + PPOS[0]) / 2 + 0.1, cz = (FPOS[2] + PPOS[2]) / 2, gy = H3.groundAt(cx, cz);
    const ang = 0.42 + Math.sin(now * 0.22) * 0.05 + BS.push * 0.12, rad = 9.2 - Math.abs(BS.push) * 1.1, hg = 4.4 - Math.abs(BS.push) * 0.4;
    const tp = [cx - Math.sin(ang) * rad, gy + hg, cz + Math.cos(ang) * rad], tl = [cx + BS.push * 0.9, gy + 1.0, cz - BS.push * 0.5];
    const pos = [lerp(BS.camFrom.x, tp[0], ease), lerp(BS.camFrom.y, tp[1], ease), lerp(BS.camFrom.z, tp[2], ease)], lk = [lerp(BS.lookFrom.x, tl[0], ease), lerp(BS.lookFrom.y, tl[1], ease), lerp(BS.lookFrom.z, tl[2], ease)];
    if (BS.shake > 0) { pos[0] += (Math.random() - 0.5) * BS.shake * 0.5; pos[1] += (Math.random() - 0.5) * BS.shake * 0.5; BS.shake = Math.max(0, BS.shake - dt * 1.6); }
    return { pos, look: lk };
  }
  function renderBattle3D() {
    if (!BS) initBattle();
    const now = performance.now() / 1000, dt = Math.min(0.1, BS.lt ? now - BS.lt : 0.016); BS.lt = now;
    // le combat se joue sur place, dans le vrai décor de la carte (façon HD-2D) ; l'arène ne sert que s'il n'y a pas de carte 3D
    const field = !!(world && world.map === RT.map && RT.P);
    if (BS.b !== B) { BS.b = B; BS.t0 = now; BS.shake = 0; BS.proj = null; BS.spots = null; BS.PV.forEach(p => (p.life = 0));
      if (field) { BS.A = [RT.P.px / TS, RT.P.py / TS]; BS.camFrom = camera.position.clone(); BS.lookFrom = look.clone(); } }
    if (field && BS.A && !BS.spots) {
      // emplacements libres (pas dans un arbre, un mur ou l'eau) pour les deux créatures
      const [ax, az] = BS.A, free = (x, z) => { const c = tileAt(Math.round(x), Math.round(z)); return c && !SOLID.has(c) && c !== 'x' && c !== 'D'; };
      const fc = [[1.1, -4.3], [-1.0, -4.2], [2.2, -3.4], [0.2, -3.6], [1.4, -2.8], [-1.6, -3.0], [0.4, -2.4]].find(([dx, dz]) => free(ax + dx, az + dz));
      const pc = [[-0.8, -1.2], [0.8, -1.1], [-1.2, -0.4], [0, -0.9]].find(([dx, dz]) => free(ax + dx, az + dz));
      BS.spots = fc && pc ? { f: fc, p: pc } : 'arena';
    }
    if (field && BS.A && BS.spots !== 'arena') {
      const [ax, az] = BS.A, { f: fc, p: pc } = BS.spots;
      FPOS[0] = ax + fc[0]; FPOS[2] = az + fc[1]; FPOS[1] = H3.groundAt(FPOS[0], FPOS[2]);
      PPOS[0] = ax + pc[0]; PPOS[2] = az + pc[1]; PPOS[1] = H3.groundAt(PPOS[0], PPOS[2]);
      if (BS.actors.parent !== scene) scene.add(BS.actors);
      H3.field = { cam: fieldCam, hook: (d, n) => updateActors(camera, d, n) };
      render3D(); return;
    }
    H3.field = null; for (let i = 0; i < 3; i++) { FPOS[i] = AF[i]; PPOS[i] = AP[i]; }
    if (BS.actors.parent !== BS.sc) BS.sc.add(BS.actors);
    const key = B.env + B.tod + B.reg;
    if (BS.key !== key) { BS.key = key; buildDeco(B.env); const E = battleEnvTex(key); BS.ground.material.map = E.g; BS.ground.material.needsUpdate = true; BS.back.material.map = E.sk; BS.back.material.needsUpdate = true;
      BS.pf.material.color.set(E.plat); BS.pp.material.color.set(E.plat); const s0 = E.sky0; BS.sc.background.setRGB(s0[0] / 255, s0[1] / 255, s0[2] / 255); BS.sc.fog.color.copy(BS.sc.background); }
    const night = B.tod === 'night' ? 1 : B.tod === 'evening' ? 0.4 : 0;
    BS.sun.intensity = lerp(1.25, 0.45, night); BS.hemi.intensity = lerp(0.7, 0.4, night); BS.sun.castShadow = H3.mode === 2;
    updateActors(BS.cam, dt, now);
    const e = Math.min(1, (now - BS.t0) / 1.4), ease = 1 - Math.pow(1 - e, 3);
    BS.push *= Math.pow(0.18, dt);
    const ang = lerp(1.35, 0.46, ease) + Math.sin(now * 0.22) * 0.06 + BS.push * 0.12, rad = lerp(16, 10.8, ease) - Math.abs(BS.push) * 1.2, hg = lerp(8, 3.9, ease) - Math.abs(BS.push) * 0.4;
    BS.cam.position.set(-Math.sin(ang) * rad, hg, Math.cos(ang) * rad); BS.look.set(0.25 + BS.push * 0.9, 0.95, -0.05 - BS.push * 0.5); BS.cam.lookAt(BS.look);
    if (BS.shake > 0) { BS.cam.position.x += (Math.random() - 0.5) * BS.shake * 0.5; BS.cam.position.y += (Math.random() - 0.5) * BS.shake * 0.5; BS.shake = Math.max(0, BS.shake - dt * 1.6); }
    BS.cam.aspect = camera.aspect; BS.cam.updateProjectionMatrix();
    if (H3.mode === 2 && post.ok) post.render(0.5, 0.45, BS.sc, BS.cam); else { R.setRenderTarget(null); R.render(BS.sc, BS.cam); }
  }
  function projB(v) { const p = new T.Vector3(...v).project(H3.field ? camera : BS.cam); return [(p.x + 1) * 120, (1 - p.y) * 80]; }
  const _drawB = drawBattle;
  drawBattle = function (x) {
    if (!H3.battle3D || H3.mode === 0 || H3.failed || !B) { H3.battleOn = false; if (glc) glc.style.display = 'none'; return _drawB(x); }   // combats en 2D (choix du joueur)
    try {
      if (!R && !init()) { H3.battleOn = false; return _drawB(x); }
      H3.battleOn = true; glc.style.display = 'block';
      renderBattle3D();
      x.clearRect(0, 0, 240, 160);
      // éléments 2D par-dessus : dresseur, sphère lancée, étincelles, flash
      const F = projB([FPOS[0], 1.2, FPOS[2]]), Pp = projB([PPOS[0], 1.3, PPOS[2]]);
      const map = (X, Y) => [Pp[0] + (X - 62) * (F[0] - Pp[0]) / (178 - 62), Pp[1] + (Y - 84) * (F[1] - Pp[1]) / (40 - 84)];
      if (B.trainerShow) { const tp = (B.trainerPal === PALS.rival && typeof novaBust === 'function' && novaBust(192)) || (B.trainer && B.trainer.sprKey && typeof npcImgSprite === 'function' && npcImgSprite(B.trainer.sprKey, 'down', 0)) || personSprite(B.trainerPal || NPC_PALS[0], 'down', 0); x.drawImage(tp, 154 + B.trainerShow.x, 4, 48, 48); }
      if (B.ball) { const [bx, by] = map(B.ball.x, B.ball.y); drawSphere(x, Math.round(bx), Math.round(by), 5); }
      if (B.sparkle > 0) { x.fillStyle = '#fff6b0'; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + B.sparkle * 4; x.fillRect(F[0] + Math.cos(a) * 30 * B.sparkle, F[1] + Math.sin(a) * 26 * B.sparkle, 2, 2); } }
      if (B.screenFlash) { x.fillStyle = `rgba(255,255,255,${B.screenFlash})`; x.fillRect(0, 0, 240, 160); }
    } catch (e) { fail(e); H3.battleOn = false; return _drawB(x); }
  };

  // hors du monde et des combats (cinématiques, titre), le canvas 3D est masqué
  const hideGl = () => { if (glc && RT.mode !== 'overworld' && !(RT.mode === 'battle' && H3.battleOn)) glc.style.display = 'none'; requestAnimationFrame(hideGl); };
  requestAnimationFrame(hideGl);

  // bouton 2D / 3D / 3D + effets
  function modeLabel() { return ['2D', '3D', 'HD-2D'][H3.mode]; }
  window.addEventListener('DOMContentLoaded', () => {
    const s = document.getElementById('screen'); if (!s) return;
    const b = document.createElement('button'); b.id = 'hd3dbtn'; b.textContent = modeLabel();
    b.title = 'Changer de rendu : 2D, 3D, HD-2D (3D + effets)';
    b.addEventListener('click', e => { e.stopPropagation(); H3.mode = (H3.mode + 1) % 3; if (H3.mode) H3.failed = false; b.textContent = modeLabel(); try { localStorage.setItem('eclosia_hd3d', H3.mode); } catch (e2) { } });
    s.appendChild(b);
  });
})();
