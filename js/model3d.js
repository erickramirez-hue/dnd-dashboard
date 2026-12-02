// Modelo 3D del zorro del desierto (Zyron y nombres parecidos). Three.js r128 se carga bajo demanda
// desde cdnjs solo cuando hace falta; si no hay WebGL o red, la app sigue funcionando sin el modelo.
const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const MODEL_NAME = 'zyron';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** ¿El nombre se parece a «Zyron»? (Zyron prueba, Zyrón, Zyrone, Ziron, El gran Zyron…). */
export function nameLooksLikeZyron(name) {
  return norm(name).split(/\s+/).filter(Boolean).some((w) => w.startsWith(MODEL_NAME) || (w.length >= 4 && lev(w, MODEL_NAME) <= 1));
}
/** El modelo se usa en Zyron y similares, salvo que la ficha lo fuerce con profile.model3d = 'fox' | 'none'. */
export function hasFoxModel(ch) {
  const m = ch.profile.model3d;
  if (m === 'none') return false;
  if (m === 'fox') return true;
  return nameLooksLikeZyron(ch.profile.name);
}

let threePromise;
function loadThree() {
  if (window.THREE) return Promise.resolve(window.THREE);
  if (!threePromise) {
    threePromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = THREE_URL; s.async = true;
      s.onload = () => (window.THREE ? resolve(window.THREE) : reject(new Error('Three.js no se inicializó')));
      s.onerror = () => { threePromise = null; reject(new Error('No se pudo descargar Three.js (¿sin conexión?)')); };
      document.head.append(s);
    });
  }
  return threePromise;
}
function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

let inst = null;

function build(THREE) {
  const stage = document.createElement('div');
  stage.className = 'model-stage';
  stage.setAttribute('role', 'img');
  stage.setAttribute('aria-label', 'Modelo 3D de un zorro del desierto forajido con gabardina y sombrero, rodeado de cartas que emanan magia roja, azul, amarilla y verde. Arrastra para girarlo.');
  let W = 680, H = 480;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);   // false: el CSS manda el tamaño (100 % del contenedor), así no fuerza el ancho en móvil
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  stage.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0e1f);
  scene.fog = new THREE.Fog(0x0a0e1f, 12, 40);
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 100);
  camera.position.set(0, 1.7, 8.2);
  const look = new THREE.Vector3(0, 2.1, 0);
  const rig = new THREE.Group(); scene.add(rig);

  scene.add(new THREE.HemisphereLight(0x6f86c9, 0x3b2a20, 0.55));
  const key = new THREE.DirectionalLight(0xffc98a, 1.5);
  key.position.set(4, 7, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x6aa8ff, 1.6); rim.position.set(-5, 5, -6); scene.add(rim);

  const M = (c, r, e, ei) => new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.7 : r, emissive: e || 0x000000, emissiveIntensity: ei || 0 });
  const fur = M(0xe0a362, 0.85), cream = M(0xf6e4c4, 0.85), coat = M(0x7a3f2c, 0.75), coat2 = M(0x94553b, 0.75), dark = M(0x2a211c, 0.8), leather = M(0x1c1511, 0.6);
  const add = (g, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const limb = (g, a, b, r, mat) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 16), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    m.castShadow = true; g.add(m); return m;
  };

  const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 64), M(0x4a382b, 1));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; rig.add(ground);

  const fox = new THREE.Group(); rig.add(fox);
  const body = add(fox, new THREE.CylinderGeometry(0.62, 1.15, 2.3, 32, 1, true), coat, 0, 1.15, 0);
  body.material.side = THREE.DoubleSide;
  add(fox, new THREE.CylinderGeometry(0.5, 0.62, 0.5, 24), coat, 0, 2.3, 0);
  add(fox, new THREE.BoxGeometry(0.34, 2.1, 0.05), dark, 0, 1.2, 0.82).rotation.x = -0.05;
  add(fox, new THREE.CylinderGeometry(0.64, 0.64, 0.14, 32), leather, 0, 1.25, 0).scale.set(1, 1, 0.98);
  add(fox, new THREE.BoxGeometry(0.2, 0.2, 0.06), M(0xd9b04a, 0.3), 0, 1.25, 0.7);
  const cl = add(fox, new THREE.ConeGeometry(0.4, 0.9, 4), coat2, -0.45, 2.55, 0.25); cl.rotation.set(0.1, 0.4, 0.35);
  const cr = add(fox, new THREE.ConeGeometry(0.4, 0.9, 4), coat2, 0.45, 2.55, 0.25); cr.rotation.set(0.1, -0.4, -0.35);
  const scarf = add(fox, new THREE.TorusGeometry(0.5, 0.16, 12, 32), M(0xe0b64a, 0.8), 0, 2.5, 0.05); scarf.rotation.x = Math.PI / 2;
  const scarfTail = add(fox, new THREE.BoxGeometry(0.2, 0.8, 0.05), M(0xe0b64a, 0.8), 0.3, 2.15, 0.5); scarfTail.rotation.z = 0.2;

  const head = new THREE.Group(); head.position.set(0, 2.85, 0); fox.add(head);
  add(head, new THREE.SphereGeometry(0.66, 32, 24), fur, 0, 0, 0).scale.set(1, 0.88, 0.95);
  add(head, new THREE.SphereGeometry(0.34, 24, 20), cream, 0, -0.14, 0.46).scale.set(1, 0.8, 1.15);
  add(head, new THREE.SphereGeometry(0.075, 16, 12), leather, 0, -0.02, 0.84);
  add(head, new THREE.SphereGeometry(0.24, 16, 12), cream, -0.5, -0.2, 0.2).scale.set(1, 0.8, 0.6);
  add(head, new THREE.SphereGeometry(0.24, 16, 12), cream, 0.5, -0.2, 0.2).scale.set(1, 0.8, 0.6);
  const eyeMat = M(0xffc23a, 0.3, 0xffa500, 0.9);
  [-1, 1].forEach((s) => {
    add(head, new THREE.SphereGeometry(0.12, 16, 12), eyeMat, s * 0.26, 0.1, 0.52).scale.set(1, 0.7, 0.6);
    add(head, new THREE.BoxGeometry(0.03, 0.1, 0.02), leather, s * 0.26, 0.1, 0.585);
    const br = add(head, new THREE.BoxGeometry(0.28, 0.05, 0.04), leather, s * 0.26, 0.24, 0.55); br.rotation.z = -s * 0.35;
    const ear = add(head, new THREE.ConeGeometry(0.28, 1.0, 4), fur, s * 0.52, 0.75, -0.05); ear.rotation.z = -s * 0.35;
    const ei = add(head, new THREE.ConeGeometry(0.16, 0.7, 4), M(0x9b5a45, 0.8), s * 0.52, 0.72, 0.06); ei.rotation.z = -s * 0.35;
  });
  const hat = new THREE.Group(); hat.position.set(0, 0.42, 0); hat.rotation.set(0.14, 0, 0.07); head.add(hat);
  const brim = add(hat, new THREE.CylinderGeometry(1.7, 1.7, 0.07, 48), dark, 0, 0, 0); brim.scale.set(1, 1, 0.85);
  const rimUp = add(hat, new THREE.TorusGeometry(1.7, 0.05, 8, 48), dark, 0, 0.03, 0); rimUp.rotation.x = Math.PI / 2; rimUp.scale.set(1, 0.85, 1);
  add(hat, new THREE.CylinderGeometry(0.62, 0.78, 0.85, 32), dark, 0, 0.45, 0);
  add(hat, new THREE.CylinderGeometry(0.64, 0.64, 0.1, 32), M(0x9a2f2f, 0.6), 0, 0.2, 0).scale.set(1.0, 1, 1.03);
  add(hat, new THREE.BoxGeometry(0.12, 0.16, 0.05), M(0xd9b04a, 0.3), 0, 0.2, 0.78);

  const shL = new THREE.Vector3(-0.72, 2.15, 0.05), shR = new THREE.Vector3(0.72, 2.15, 0.05);
  const hL = new THREE.Vector3(-0.85, 1.75, 1.05), hR = new THREE.Vector3(0.85, 1.75, 1.05);
  const eL = new THREE.Vector3(-1.05, 1.65, 0.4), eR = new THREE.Vector3(1.05, 1.65, 0.4);
  limb(fox, shL, eL, 0.24, coat); limb(fox, eL, hL, 0.2, coat); limb(fox, shR, eR, 0.24, coat); limb(fox, eR, hR, 0.2, coat);
  [hL, hR].forEach((p) => add(fox, new THREE.SphereGeometry(0.2, 16, 12), fur, p.x, p.y, p.z));
  [shL, eL, shR, eR].forEach((p) => add(fox, new THREE.SphereGeometry(0.26, 16, 12), coat, p.x, p.y, p.z));

  const tail = new THREE.Group(); fox.add(tail); const tailParts = [];
  for (let i = 0; i < 11; i++) {
    const r = 0.18 + Math.sin(i / 10 * Math.PI) * 0.28 + 0.05;
    const m = add(tail, new THREE.SphereGeometry(r, 16, 12), i > 8 ? cream : M(0xc98b4a, 0.85), 0, 0, 0); m.userData.i = i; tailParts.push(m);
  }
  [[-1.9, 0.15, -1.4], [1.7, 0.1, -1.6], [-3.2, 0.4, 1.0]].forEach((p, k) => {
    const rk = add(rig, new THREE.DodecahedronGeometry(0.5 + k * 0.2, 0), M(0x6a5240, 1), p[0], p[1], p[2]); rk.rotation.set(k, k * 2, 0);
  });

  const cols = [0xff3b30, 0x2f8cff, 0xffd21f, 0x2fe07a];
  const glowTex = () => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  };
  const gt = glowTex();
  const C = new THREE.Vector3(0, 2.0, 1.35);
  const cards = [];
  cols.forEach((c) => {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(0.62, 0.9, 0.02), M(0xf6ecd6, 0.5), 0, 0, 0);
    add(g, new THREE.BoxGeometry(0.54, 0.82, 0.03), M(c, 0.4, c, 0.9), 0, 0, 0);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.13, 4), new THREE.MeshBasicMaterial({ color: 0xfff6dd })); d.position.z = 0.02; g.add(d);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9 })); sp.scale.set(2.6, 2.6, 1); g.add(sp);
    g.add(new THREE.PointLight(c, 2.2, 7));
    rig.add(g); cards.push(g);
  });

  const N = 520, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), pd = [];
  for (let i = 0; i < N; i++) {
    const k = i % 4, cc = new THREE.Color(cols[k]); col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    pd.push({ a: Math.random() * 6.28, r: 0.4 + Math.random() * 1.6, h: Math.random() * 4, s: 0.4 + Math.random() * 0.9, w: 0.5 + Math.random() * 1.2 });
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  rig.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, map: gt, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })));

  const rings = [];
  cols.forEach((c, i) => {
    const rg = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.55, 48, 1, i * Math.PI / 2 + 0.08, Math.PI / 2 - 0.16), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    rg.rotation.x = -Math.PI / 2; rg.position.y = 0.03; rig.add(rg); rings.push(rg);
  });
  const rg2 = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.16, 64), new THREE.MeshBasicMaterial({ color: 0xffe7b0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  rg2.rotation.x = -Math.PI / 2; rg2.position.y = 0.03; rig.add(rg2);

  const moon = new THREE.Mesh(new THREE.SphereGeometry(3.2, 32, 24), new THREE.MeshBasicMaterial({ color: 0xf1e3b8, fog: false })); moon.position.set(-9, 8, -22); scene.add(moon);
  const mh = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: 0xf1e3b8, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.5, fog: false })); mh.scale.set(18, 18, 1); mh.position.copy(moon.position); scene.add(mh);
  const sg = new THREE.BufferGeometry(), sp = new Float32Array(600 * 3);
  for (let i = 0; i < 600; i++) {
    const u = Math.random() * 6.28, v = Math.random() * 0.9 + 0.1, rr = 45;
    sp[i * 3] = Math.cos(u) * rr * Math.sqrt(1 - v * v); sp[i * 3 + 1] = v * rr * 0.8 + 2; sp[i * 3 + 2] = -Math.abs(Math.sin(u)) * rr * Math.sqrt(1 - v * v) - 5;
  }
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.18, color: 0xdfe8ff, fog: false })));

  // arrastrar para girar (en táctil solo horizontal, para no bloquear el scroll de la página)
  let dragging = false, lx = 0, ly = 0, ry = 0, rx = 0, tryy = 0, trx = 0;
  const cv = renderer.domElement; cv.style.touchAction = 'pan-y'; cv.style.display = 'block';
  cv.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; stage.style.cursor = 'grabbing'; try { cv.setPointerCapture(e.pointerId); } catch { /* noop */ } });
  const end = () => { dragging = false; stage.style.cursor = 'grab'; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointermove', (e) => { if (!dragging) return; tryy += (e.clientX - lx) * 0.008; trx += (e.clientY - ly) * 0.004; trx = Math.max(-0.25, Math.min(0.35, trx)); lx = e.clientX; ly = e.clientY; });

  const clock = new THREE.Clock();
  let running = false;
  function frame() {
    if (!stage.isConnected) { running = false; return; } // fuera de pantalla: se pausa
    const t = clock.getElapsedTime();
    if (!dragging) tryy *= 0.985;
    ry += (tryy - ry) * 0.1; rx += (trx - rx) * 0.1;
    rig.rotation.y = ry + Math.sin(t * 0.3) * 0.18;
    camera.position.y = 1.7 + rx * 6; camera.lookAt(look);
    fox.position.y = Math.sin(t * 1.6) * 0.03;
    head.rotation.y = Math.sin(t * 0.7) * 0.12; head.rotation.z = Math.sin(t * 0.9) * 0.03;
    body.rotation.y = Math.sin(t * 1.2) * 0.03;
    tailParts.forEach((m) => { const i = m.userData.i, s = i / 10; m.position.set(0.15 + Math.sin(t * 1.5 - i * 0.4) * 0.25 * s + s * 0.9, 0.55 + s * 0.9 + Math.sin(t * 1.2 + i * 0.3) * 0.05, -0.95 - s * 1.15); });
    cards.forEach((g, i) => { const a = t * 0.9 + i * Math.PI / 2; g.position.set(C.x + Math.cos(a) * 1.25, C.y + Math.sin(a) * 0.32 + Math.sin(t * 2 + i) * 0.06 + 0.2, C.z + Math.sin(a) * 0.55); g.lookAt(camera.position); g.rotateZ(Math.sin(a) * 0.35); });
    const p = pg.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const d = pd[i]; d.h += d.s * 0.012; if (d.h > 4.2) { d.h = 0; d.a = Math.random() * 6.28; }
      const a = d.a + t * d.w * 0.6, rr = d.r * (0.6 + d.h * 0.18);
      p[i * 3] = C.x + Math.cos(a) * rr * (1 + 0.15 * Math.sin(t + i)); p[i * 3 + 1] = C.y - 0.2 + d.h; p[i * 3 + 2] = C.z + Math.sin(a) * rr * 0.7;
    }
    pg.attributes.position.needsUpdate = true;
    rings.forEach((r, i) => { r.rotation.z = t * 0.25 * (i % 2 ? -1 : 1) + i; });
    rg2.rotation.z = -t * 0.1;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  const resize = (h) => {
    if (h) H = h;
    const w = stage.clientWidth; if (!w) return;
    W = w; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  };
  new ResizeObserver(() => resize()).observe(stage);
  return { stage, resize, run() { if (!running) { running = true; requestAnimationFrame(frame); } } };
}

/** Coloca el visor 3D dentro de `slot` (el mismo canvas se reutiliza entre pantallas). */
export async function attachFox(slot, { height = 460 } = {}) {
  // En pantallas estrechas el visor no debe ser mucho más alto que ancho: proporción ~1:1,1 con un mínimo cómodo.
  const narrow = Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth);
  if (narrow < 700) height = Math.min(height, Math.max(280, Math.round(narrow * 1.05)));
  slot.style.minHeight = height + 'px';
  if (inst && slot.isConnected) { // ya cargado: se mueve al instante, sin parpadeo
    slot.append(inst.stage); inst.stage.style.height = height + 'px'; inst.resize(height); inst.run(); return true;
  }
  slot.textContent = 'Invocando al zorro…'; slot.classList.add('model-loading');
  try {
    if (!webglOk()) throw new Error('Tu navegador no tiene WebGL activado.');
    const THREE = await loadThree();
    if (!inst) inst = build(THREE);
  } catch (e) {
    if (slot.isConnected) { slot.classList.remove('model-loading'); slot.classList.add('model-error'); slot.textContent = `No se pudo mostrar el modelo 3D: ${e.message}`; }
    return false;
  }
  if (!slot.isConnected) return false; // la pantalla cambió mientras cargaba
  slot.classList.remove('model-loading'); slot.textContent = '';
  inst.stage.style.height = height + 'px';
  slot.append(inst.stage);
  inst.resize(height); inst.run();
  return true;
}
