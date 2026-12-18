/*
 * Hissa — interactive first-screen composition.
 * Three volumetric forms built from the logo mark (flat side + rounded half-ellipse),
 * an orbit line with small glowing dots, mouse parallax with inertia, hover lift,
 * and a click that gathers the three forms into the Hissa mark and opens them again.
 *
 * Text and UI are plain HTML above the canvas and never move.
 */
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';

const host = document.getElementById('scene');
const hero = document.getElementById('first');
if (host && hero) init();

function init() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const touchLike = matchMedia('(hover: none), (pointer: coarse)');
  const narrow = matchMedia('(max-width: 720px)');
  const tablet = matchMedia('(max-width: 1100px)');
  const lite = () => touchLike.matches || narrow.matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { host.classList.add('no-webgl'); return; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps the brand colours true
  renderer.toneMappingExposure = 0.95;
  renderer.setClearColor(0xffffff, 0);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 22);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-6, 9, 10); scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9d6, 0.6));

  /* ---------- geometry: the logo "D" (16 high × 10 wide in the logo, here 3.2 × 2) ---------- */
  const H = 3.2, r = 0.3, cx = 0.34, rx = 1.66, ry = 1.6;
  const shape = new THREE.Shape();
  shape.moveTo(0, -H / 2 + r);
  shape.lineTo(0, H / 2 - r);
  shape.quadraticCurveTo(0, H / 2, r, H / 2);
  shape.lineTo(cx, H / 2);
  shape.absellipse(cx, 0, rx, ry, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(r, -H / 2);
  shape.quadraticCurveTo(0, -H / 2, 0, -H / 2 + r);
  function makeGeometry(isLite) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.8, bevelEnabled: true, bevelThickness: 0.34, bevelSize: 0.28,
      bevelSegments: isLite ? 5 : 9, curveSegments: isLite ? 28 : 48,
    });
    g.center(); g.computeVertexNormals();
    return g;
  }
  const MARK_W = 2.0; // flat edge to the tip of the curve

  /* ---------- materials ---------- */
  const COLORS = ['#FFB9B8', '#FF817A', '#FA514D'];
  const RICH = ['#FFA09E', '#FF6A61', '#F2362F']; // a touch more saturated for hover
  function makeMaterial(i, isLite) {
    const c = new THREE.Color(COLORS[i]);
    if (isLite) return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.2, envMapIntensity: 1 });
    return new THREE.MeshPhysicalMaterial({
      color: c, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12,
      transmission: 0.24, thickness: 1.6, ior: 1.38, attenuationColor: c, attenuationDistance: 2.2,
      sheen: 0.35, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.4, envMapIntensity: 1,
    });
  }

  /* soft coloured shadow under each form (one shared radial texture) */
  const shadowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  const forms = [];
  let isLiteNow = lite();
  const geo = { cur: makeGeometry(isLiteNow) };
  for (let i = 0; i < 3; i++) {
    const mat = makeMaterial(i, isLiteNow);
    const mesh = new THREE.Mesh(geo.cur, mat);
    mesh.userData.index = i;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowTex, color: COLORS[i], transparent: true, opacity: 0, depthWrite: false }));
    scene.add(shadow); scene.add(mesh);
    forms.push({
      mesh, mat, shadow, base: new THREE.Color(COLORS[i]), rich: new THREE.Color(RICH[i]),
      pose: {}, logo: {}, hover: 0, hoverV: 0,
      phase: [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28],
      period: [6.4, 7.6, 5.6][i], par: [0.9, 0.55, 1.15][i], // parallax intensity per form
    });
  }

  /* ---------- orbit line + glowing dots ---------- */
  const ORBIT_N = 160;
  const orbitPts = new Float32Array((ORBIT_N + 1) * 3);
  const orbitGeo = new THREE.BufferGeometry();
  orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPts, 3));
  const orbitMat = new THREE.LineBasicMaterial({ color: '#FF817A', transparent: true, opacity: 0 });
  const orbit = new THREE.Line(orbitGeo, orbitMat);
  const orbitGroup = new THREE.Group(); orbitGroup.add(orbit); scene.add(orbitGroup);
  const dotGeo = new THREE.SphereGeometry(1, 20, 16);
  const dots = [0, 0.37, 0.71].map((off, i) => {
    const m = new THREE.Mesh(dotGeo, new THREE.MeshPhysicalMaterial({ color: '#FF817A', emissive: '#FF817A', emissiveIntensity: 0.35, roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0 }));
    m.userData = { off, size: [0.22, 0.16, 0.19][i] };
    orbitGroup.add(m); return m;
  });
  const orbitR = { x: 1, y: 1 };
  const tmpV = new THREE.Vector3();
  function orbitPoint(t, out) { // t in 0..1 along the ellipse, in orbitGroup space
    const a = t * Math.PI * 2;
    return out.set(Math.cos(a) * orbitR.x, Math.sin(a) * orbitR.y, 0);
  }

  /* ---------- layout (re-run on resize) ---------- */
  let hw = 1, hh = 1, mode = 'desk';
  function layout() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const nextLite = lite();
    if (nextLite !== isLiteNow) { // swap to the lighter (or richer) build
      isLiteNow = nextLite;
      const g = makeGeometry(isLiteNow);
      forms.forEach((f, i) => { f.mat.dispose(); f.mat = makeMaterial(i, isLiteNow); f.mesh.material = f.mat; f.mesh.geometry = g; });
      geo.cur.dispose(); geo.cur = g;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isLiteNow ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    hh = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    hw = hh * camera.aspect;
    mode = narrow.matches ? 'mobile' : tablet.matches ? 'tablet' : 'desk';

    // form height as a share of the screen height
    const S = mode === 'mobile' ? Math.min(0.2 * 2 * hh, 0.42 * hw) / H
            : mode === 'tablet' ? 0.34 * 2 * hh / H
            : Math.min(0.4 * 2 * hh, 0.2 * 2 * hw) / H;
    const P = mode === 'mobile' ? [
      { x: -0.62 * hw, y: -0.7 * hh, z: 0, rx: 0.15, ry: 0.55, rz: -0.18, s: S },
      { x: 0.02 * hw, y: -0.58 * hh, z: -1.2, rx: -0.1, ry: -0.45, rz: 0.08, s: S * 1.15 },
      { x: 0.64 * hw, y: -0.74 * hh, z: 0.4, rx: 0.12, ry: -0.65, rz: 0.12, s: S * 1.05 },
    ] : [
      { x: -0.68 * hw, y: -0.1 * hh, z: 0, rx: 0.18, ry: 0.62, rz: -0.16, s: S * 0.9 },
      { x: -0.05 * hw, y: 0.5 * hh, z: -4, rx: -0.12, ry: -0.42, rz: 0.06, s: S * 1.05 },
      { x: 0.69 * hw, y: -0.14 * hh, z: 0.4, rx: 0.1, ry: -0.66, rz: 0.1, s: S },
    ];
    // the gathered Hissa mark: three D's side by side, facing the viewer
    const LS = (mode === 'mobile' ? 0.11 : 0.2) * 2 * hh / H;
    const ly = mode === 'mobile' ? -0.62 * hh : 0.02 * hh;
    forms.forEach((f, i) => {
      Object.assign(f.pose, P[i]);
      Object.assign(f.logo, { x: (i - 1) * MARK_W * LS * 1.02, y: ly, z: 1.5, rx: 0, ry: 0, rz: 0, s: LS });
    });
    // orbit: a wide tilted ellipse around the text
    orbitR.x = (mode === 'mobile' ? 0.95 : 0.86) * hw; orbitR.y = (mode === 'mobile' ? 0.2 : 0.42) * hh;
    for (let i = 0; i <= ORBIT_N; i++) { orbitPoint(i / ORBIT_N, tmpV); orbitPts.set([tmpV.x, tmpV.y, tmpV.z], i * 3); }
    orbitGeo.attributes.position.needsUpdate = true; orbitGeo.computeBoundingSphere();
    orbitGroup.position.set(0, mode === 'mobile' ? -0.6 * hh : 0.04 * hh, -1.5);
    orbitGroup.rotation.set(-0.16, 0, -0.1);
    const ds = Math.max(0.6, hh / 6);
    dots.forEach(d => d.scale.setScalar(d.userData.size * ds));
    if (!running) renderOnce();
  }

  /* ---------- input: parallax spring, hover, click ---------- */
  const mouse = { tx: 0, ty: 0, x: 0, y: 0, vx: 0, vy: 0 };
  const ndc = new THREE.Vector2(-9, -9);
  const ray = new THREE.Raycaster();
  let pointerIn = false, hovered = -1;
  function onMove(e) {
    if (lite()) return;
    const rect = host.getBoundingClientRect();
    if (e.clientY > rect.bottom + 40) { mouse.tx = mouse.ty = 0; pointerIn = false; return; }
    pointerIn = true;
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    wake();
  }
  function onLeave() { mouse.tx = mouse.ty = 0; pointerIn = false; ndc.set(-9, -9); wake(); }
  addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);

  let gather = null; // { t0 }
  const GATHER = { inn: 0.62, hold: 0.42, out: 0.78 };
  hero.addEventListener('click', e => {
    if (e.target.closest('a, button, input, select, label, [data-ui]')) return; // never steal UI clicks
    if (gather || reduce.matches) return; // guard against re-triggering mid-animation
    gather = { t0: performance.now() / 1000 };
    wake();
  });

  /* ---------- timing helpers ---------- */
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
  const lerp = (a, b, t) => a + (b - a) * t;

  let t0 = performance.now() / 1000;
  const INTRO = [{ d: 0, len: 1.0 }, { d: 0.22, len: 1.0 }, { d: 0.44, len: 1.0 }]; // forms
  const ORBIT_IN = { d: 1.05, len: 0.7 };
  const DOTS_IN = { d: 1.45, len: 0.5 };
  let last = performance.now() / 1000;
  let dotT = 0;

  function frame() {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - last); last = now;
    const t = reduce.matches ? 99 : now - t0;
    const still = reduce.matches;

    // pointer spring (inertia: keeps drifting a little after the mouse stops)
    const k = 18, damp = Math.exp(-7.5 * dt);
    mouse.vx = (mouse.vx + (mouse.tx - mouse.x) * k * dt) * damp;
    mouse.vy = (mouse.vy + (mouse.ty - mouse.y) * k * dt) * damp;
    mouse.x += mouse.vx * dt * 6; mouse.y += mouse.vy * dt * 6;

    // hover pick
    let pick = -1;
    if (pointerIn && !lite() && !gather) {
      ray.setFromCamera(ndc, camera);
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const hit = ray.intersectObject(forms[i].mesh, false)[0];
        if (hit && hit.distance < best) { best = hit.distance; pick = i; }
      }
    }
    if (pick !== hovered) { hovered = pick; hero.classList.toggle('over-form', pick >= 0); }

    // gather (click) progress 0..1..0
    let g = 0;
    if (gather) {
      const e = now - gather.t0;
      if (e < GATHER.inn) g = easeIO(e / GATHER.inn);
      else if (e < GATHER.inn + GATHER.hold) g = 1;
      else if (e < GATHER.inn + GATHER.hold + GATHER.out) g = 1 - easeIO((e - GATHER.inn - GATHER.hold) / GATHER.out);
      else { g = 0; gather = null; }
    }

    let anyMoving = !!gather || Math.abs(mouse.vx) + Math.abs(mouse.vy) > 1e-4 || Math.abs(mouse.tx - mouse.x) + Math.abs(mouse.ty - mouse.y) > 1e-3;

    forms.forEach((f, i) => {
      const p = f.pose, L = f.logo, m = f.mesh;
      // intro: slides in from its side, grows from small
      const it = still ? 1 : easeOut(clamp01((t - INTRO[i].d) / INTRO[i].len));
      if (it < 1) anyMoving = true;
      const fromX = [-0.5 * hw, 0, 0.5 * hw][i], fromY = [0, 0.35 * hh, 0][i];
      // hover spring (−1 pushed back, 0 rest, 1 lifted)
      const target = hovered === -1 ? 0 : hovered === i ? 1 : -0.6;
      f.hoverV = (f.hoverV + (target - f.hover) * 60 * dt) * Math.exp(-11 * dt);
      f.hover += f.hoverV * dt;
      if (Math.abs(target - f.hover) > 1e-3) anyMoving = true;
      const lift = Math.max(0, f.hover), push = Math.min(0, f.hover);
      // idle drift (5–8 s periods, independent per form)
      const w = (2 * Math.PI) / f.period, idle = still ? 0 : 1 - g;
      const fy = Math.sin(t * w + f.phase[0]) * 0.18 * p.s * idle;
      const frx = Math.sin(t * w * 0.8 + f.phase[1]) * 0.06 * idle;
      const fry = Math.sin(t * w * 0.6 + f.phase[2]) * 0.09 * idle;
      const fs = 1 + Math.sin(t * w * 0.7 + f.phase[1]) * 0.012 * idle;
      // parallax (each form its own intensity)
      const par = (still || lite()) ? 0 : f.par * (1 - g);
      const px = mouse.x * 0.55 * par * (hw / 10), py = -mouse.y * 0.35 * par * (hh / 6);
      const prx = mouse.y * 0.16 * par, pry = mouse.x * 0.28 * par;

      const x = lerp(lerp(p.x + fromX * (1 - it), L.x, g), 0, 0) + px * (1 - g);
      const y = lerp(p.y + fromY * (1 - it), L.y, g) + fy + py * (1 - g);
      const z = lerp(p.z, L.z, g) + (lift * 2.2 + push * 1.6) * (1 - g);
      m.position.set(x, y, z);
      m.rotation.set(lerp(p.rx, L.rx, g) + frx + prx, lerp(p.ry, L.ry, g) + fry + pry, lerp(p.rz, L.rz, g));
      m.scale.setScalar(lerp(p.s, L.s, g) * fs * (0.55 + 0.45 * it) * (1 + 0.07 * lift) * (1 + 0.03 * push));
      // richer colour and stronger reflections on hover
      f.mat.color.copy(f.base).lerp(f.rich, lift * 0.7);
      f.mat.envMapIntensity = 1 + lift * 0.7;
      f.mat.clearcoatRoughness = 0.12 - lift * 0.06;
      // shadow: a soft coloured blur under the form
      const sh = f.shadow, sw = MARK_W * m.scale.x * 1.9;
      sh.position.set(x, y - H * m.scale.y * 0.62, z - 1.2);
      sh.scale.set(sw, sw * 0.32, 1);
      sh.material.opacity = 0.22 * it * (1 - g * 0.6) * (1 - lift * 0.2);
    });

    // orbit + dots
    const oi = still ? 1 : easeOut(clamp01((t - ORBIT_IN.d) / ORBIT_IN.len));
    const di = still ? 1 : easeOut(clamp01((t - DOTS_IN.d) / DOTS_IN.len));
    if (oi < 1 || di < 1) anyMoving = true;
    orbitMat.opacity = 0.32 * oi * (1 - g * 0.7);
    orbitGroup.rotation.y = still ? 0 : mouse.x * 0.05;
    if (!still) dotT += dt * 0.018;
    dots.forEach(d => {
      orbitPoint((d.userData.off + dotT) % 1, d.position);
      d.material.opacity = di * (1 - g * 0.7);
    });
    if (!still) anyMoving = true; // idle never fully stops while visible

    renderer.render(scene, camera);
    return anyMoving;
  }

  /* ---------- loop control: pause when hidden or scrolled away ---------- */
  let running = false, visible = true;
  function start() { if (running) return; running = true; last = performance.now() / 1000; renderer.setAnimationLoop(() => { if (!frame() && reduce.matches) stop(); }); }
  function stop() { if (!running) return; running = false; renderer.setAnimationLoop(null); }
  function renderOnce() { frame(); }
  function wake() { if (visible && !document.hidden) start(); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible && !document.hidden ? start() : stop(); }).observe(hero);
  }
  document.addEventListener('visibilitychange', () => { document.hidden ? stop() : wake(); });
  reduce.addEventListener?.('change', () => { t0 = performance.now() / 1000 - 99; wake(); });

  let rt; const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { layout(); wake(); }, 60); };
  addEventListener('resize', onResize);
  new ResizeObserver(onResize).observe(host);

  layout();
  if (reduce.matches) { t0 = -99; renderOnce(); } else start();
  host.classList.add('ready');

  /* ---------- clean up ---------- */
  addEventListener('pagehide', () => {
    stop();
    removeEventListener('pointermove', onMove); removeEventListener('resize', onResize);
    forms.forEach(f => { f.mat.dispose(); f.shadow.geometry.dispose(); f.shadow.material.dispose(); });
    geo.cur.dispose(); shadowTex.dispose(); orbitGeo.dispose(); orbitMat.dispose(); dotGeo.dispose();
    dots.forEach(d => d.material.dispose()); env.dispose(); renderer.dispose();
  }, { once: true });
}
