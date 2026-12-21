/*
 * Hissa — intro scene, variant 3.
 * Recreates the reference timeline: a large phone with the Hissa app in the middle, the Hissa
 * wordmark behind it, small volumetric objects floating at different depths; the phone moves
 * toward the viewer and tilts as if in hand (screen tap), the objects scatter and come back,
 * then the scene dissolves into a clean light surface where the headline appears word by word.
 *
 * Three.js renders the scene, GSAP drives the timeline; HTML text and buttons stay on top.
 */
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { SVGLoader } from './vendor/three/SVGLoader.js';

const gsap = window.gsap;
const root = document.getElementById('first');
const host = document.getElementById('scene');
const textLayer = document.getElementById('words');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lite = matchMedia('(hover: none), (pointer: coarse), (max-width: 720px)').matches;

/* ------------------------------------------------------------------ renderer */
let renderer = null;
try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { renderer = null; }

const S = { // timeline-driven state (GSAP tweens these numbers)
  phone: { x: 0, y: -14, z: 0, rx: 0.5, ry: 0, rz: 0, s: 1 },
  scatter: 0, word: 0, wordY: 0, camZ: 16, fade: 0, tap: 0, pulse: 0,
};
let started = false;

if (!renderer || reduce) {
  root.classList.add('final');
  revealText(true);
} else {
  init();
}

function init() {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0xffffff, 0);
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0, 16);
  const pm = new THREE.PMREMGenerator(renderer);
  const envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  scene.environment = envTex;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd2cc, 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-5, 8, 14);
  key.castShadow = !lite;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 2, far: 40 });
  key.shadow.radius = 6; key.shadow.bias = -0.0006;
  scene.add(key);

  const disposables = [envTex];
  const track = x => (disposables.push(x), x);
  const roundRect = (w, h, r) => {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  };
  const texLoader = new THREE.TextureLoader();

  /* ------------------------------------------------------------ the phone */
  const phone = new THREE.Group(); scene.add(phone);
  const PH = 9.8, PW = PH * 0.47;
  const body = new THREE.Mesh(
    track(new THREE.ExtrudeGeometry(roundRect(PW, PH, 0.78), { depth: 0.34, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 6, curveSegments: 24 })),
    track(new THREE.MeshPhysicalMaterial({ color: '#2a2b33', metalness: 0.85, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.2 })));
  body.geometry.translate(0, 0, -0.42); body.castShadow = !lite; phone.add(body);
  const screenGeo = track(new THREE.ShapeGeometry(roundRect(PW - 0.24, PH - 0.24, 0.64), 24));
  { // planar UVs for the rounded screen
    const p = screenGeo.attributes.position, uv = screenGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + (PW - 0.24) / 2) / (PW - 0.24), (p.getY(i) + (PH - 0.24) / 2) / (PH - 0.24));
  }
  const screenTex = track(texLoader.load('assets/screen-home.webp'));
  screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 4;
  const screen = new THREE.Mesh(screenGeo, track(new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })));
  screen.position.z = 0.002; phone.add(screen);
  // objects in front cast soft shadows onto the screen
  const screenShadow = new THREE.Mesh(screenGeo, track(new THREE.ShadowMaterial({ opacity: 0.18 })));
  screenShadow.position.z = 0.004; screenShadow.receiveShadow = !lite; phone.add(screenShadow);
  // glass sheen
  const sheenTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.06)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256); return track(new THREE.CanvasTexture(c));
  })();
  const sheen = new THREE.Mesh(screenGeo, track(new THREE.MeshBasicMaterial({ map: sheenTex, transparent: true, depthWrite: false })));
  sheen.position.z = 0.006; phone.add(sheen);
  // touch ripple on the screen
  const ripple = new THREE.Mesh(track(new THREE.RingGeometry(0.2, 0.34, 48)), track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })));
  ripple.position.set(0, -3.05, 0.01); phone.add(ripple); // over «Оплатить по QR»

  /* ------------------------------------------------- wordmark behind the phone */
  const wordmark = new THREE.Group(); scene.add(wordmark);
  const letters = []; // { mesh, x }
  fetch('assets/logo-hissa.svg').then(r => r.text()).then(svg => {
    const data = new SVGLoader().parse(svg);
    const cols = { 'Mark 1': '#FFB9B8', 'Mark 2': '#FF817A', 'Mark 3': '#FA514D', Wordmark: '#FF6A60' };
    const mats = {};
    const k = 0.085;
    data.paths.forEach(path => {
      const id = path.userData?.node?.id || 'Wordmark';
      const mat = mats[id] ||= track(new THREE.MeshPhysicalMaterial({ color: cols[id] || '#FF6A60', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.5, sheenColor: new THREE.Color('#ffffff'), envMapIntensity: 1.1 }));
      SVGLoader.createShapes(path).forEach(shape => {
        const g = track(new THREE.ExtrudeGeometry(shape, { depth: 7, bevelEnabled: true, bevelThickness: 1.4, bevelSize: 0.7, bevelSegments: 4, curveSegments: 10 }));
        g.computeBoundingBox(); const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2;
        g.translate(-cx, -cy, -3.5);
        const m = new THREE.Mesh(g, mat); m.scale.set(k, -k, k);
        const pivot = new THREE.Group(); pivot.add(m);
        pivot.userData.home = new THREE.Vector3((cx - 66) * k, -(cy - 16) * k, 0);
        pivot.position.copy(pivot.userData.home);
        wordmark.add(pivot); letters.push({ obj: pivot, x: cx, h: 0, hv: 0, base: mat.color.clone(), mat, drop: 0 });
      });
    });
    letters.sort((a, b) => a.x - b.x);
    letters.forEach((l, i) => { l.drop = 0; l.i = i; });
    if (started) dropLetters(0.1);
  });

  /* ---------------------------------------------------- decorative objects */
  const MAT = {
    pink: track(new THREE.MeshPhysicalMaterial({ color: '#FFB9B8', roughness: 0.2, clearcoat: 1, sheen: 0.6, sheenColor: new THREE.Color('#fff'), transmission: lite ? 0 : 0.2, thickness: 1 })),
    coral: track(new THREE.MeshPhysicalMaterial({ color: '#FF817A', roughness: 0.2, clearcoat: 1, sheen: 0.5, sheenColor: new THREE.Color('#fff') })),
    red: track(new THREE.MeshPhysicalMaterial({ color: '#FA514D', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 })),
    gold: track(new THREE.MeshPhysicalMaterial({ color: '#F4C24E', metalness: 1, roughness: 0.28, clearcoat: 0.6 })),
    pearl: track(new THREE.MeshPhysicalMaterial({ color: '#fff4f2', roughness: 0.15, clearcoat: 1, iridescence: 0.8, iridescenceIOR: 1.4 })),
    ink: track(new THREE.MeshPhysicalMaterial({ color: '#1e1d2b', roughness: 0.3, metalness: 0.4, clearcoat: 1 })),
    white: track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })),
  };
  // the logo "D": flat side + half ellipse (16 × 10 in the logo)
  const dShape = (() => {
    const H = 1.6, r = 0.15, s = new THREE.Shape();
    s.moveTo(0, -H / 2 + r); s.lineTo(0, H / 2 - r); s.quadraticCurveTo(0, H / 2, r, H / 2); s.lineTo(0.17, H / 2);
    s.absellipse(0.17, 0, 0.83, 0.8, Math.PI / 2, -Math.PI / 2, true); s.lineTo(r, -H / 2); s.quadraticCurveTo(0, -H / 2, 0, -H / 2 + r); return s;
  })();
  const G = {
    d: track(new THREE.ExtrudeGeometry(dShape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.14, bevelSegments: 6, curveSegments: 32 })).center(),
    card: track(new THREE.ExtrudeGeometry(roundRect(1.9, 1.2, 0.14), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3 })).center(),
    coin: track(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 48)).rotateX(Math.PI / 2),
    coinRim: track(new THREE.TorusGeometry(0.55, 0.05, 12, 48)),
    bag: track(new THREE.ExtrudeGeometry(roundRect(1.25, 1.35, 0.16), { depth: 0.42, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 4 })).center(),
    handle: track(new THREE.TorusGeometry(0.32, 0.055, 12, 32, Math.PI)),
    ring: track(new THREE.TorusGeometry(0.2, 0.075, 14, 32)),
    bar: track(new THREE.CapsuleGeometry(0.065, 1.05, 6, 12)),
    star: (() => { const s = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 2, r = i % 2 ? 0.24 : 0.75; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return track(new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3 })).center(); })(),
  };
  // white hissa logo for the mini cards
  const logoTex = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const t = track(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
    const img = new Image(); img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, 512, 124); t.needsUpdate = true; }; img.src = 'assets/logo-hissa-white.png'; return t;
  })();
  const logoPlane = track(new THREE.PlaneGeometry(0.8, 0.2));
  const logoMat = track(new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, depthWrite: false }));

  function makeItem(kind) {
    const g = new THREE.Group();
    const add = (geo, mat, f) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !lite; f && f(m); g.add(m); return m; };
    if (kind.startsWith('d-')) add(G.d, MAT[kind.slice(2)]);
    else if (kind === 'card' || kind === 'card-ink') { add(G.card, kind === 'card' ? MAT.red : MAT.ink); add(logoPlane, logoMat, m => m.position.set(0.42, 0.33, 0.07)); }
    else if (kind === 'coin') { add(G.coin, MAT.gold); add(G.coinRim, MAT.gold); add(G.d, MAT.gold, m => { m.scale.setScalar(0.32); m.position.z = 0.1; }); }
    else if (kind === 'bag') { add(G.bag, MAT.coral); add(G.handle, MAT.red, m => m.position.y = 0.66); }
    else if (kind === 'pct') { add(G.ring, MAT.red, m => m.position.set(-0.32, 0.32, 0)); add(G.ring, MAT.red, m => m.position.set(0.32, -0.32, 0)); add(G.bar, MAT.red, m => m.rotation.z = -Math.PI / 4); }
    else if (kind === 'star') add(G.star, MAT.pearl);
    scene.add(g); return g;
  }
  // positions follow the reference: around the phone, at different depths (some in front, some behind)
  const LAYOUT = [
    { k: 'd-pink', p: [-4.7, 2.0, 1.6], r: [0.3, 0.6, -0.2], s: 1.0, ring: true },
    { k: 'card', p: [-3.6, -1.2, 2.8], r: [0.2, 0.5, 0.25], s: 1.0 },
    { k: 'coin', p: [-2.3, 3.3, 3.2], r: [0.4, -0.5, 0], s: 0.8 },
    { k: 'bag', p: [-5.4, -3.0, 0.4], r: [0.15, 0.45, -0.12], s: 0.95, ring: true },
    { k: 'd-red', p: [4.3, -2.2, 2.2], r: [-0.2, -0.6, 0.25], s: 1.05 },
    { k: 'card-ink', p: [4.9, 1.3, -0.8], r: [0.25, -0.6, -0.2], s: 1.0, ring: true },
    { k: 'coin', p: [3.0, 3.5, 1.2], r: [-0.3, 0.6, 0], s: 0.7 },
    { k: 'pct', p: [5.6, -0.4, 1.0], r: [0.2, -0.4, 0], s: 0.8 },
    { k: 'star', p: [5.7, 3.5, -0.2], r: [0, 0.3, 0.2], s: 0.7 },
    { k: 'd-coral', p: [-1.1, -4.3, 3.6], r: [0.4, 0.3, 0.3], s: 0.8, ring: true },
    { k: 'coin', p: [2.4, -3.8, 3.4], r: [0.5, 0.4, 0], s: 0.75 },
    { k: 'star', p: [-5.6, 3.9, -0.6], r: [0, -0.2, -0.3], s: 0.55 },
  ].filter((_, i) => !lite || [0, 1, 2, 4, 5, 9, 10].includes(i));
  const ringMat = track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
  const ringGeo = track(new THREE.RingGeometry(1.02, 1.05, 96));
  const items = LAYOUT.map((d, i) => {
    const obj = makeItem(d.k);
    let ring = null;
    if (d.ring) { ring = new THREE.Mesh(ringGeo, ringMat); scene.add(ring); }
    const home = new THREE.Vector3(...d.p);
    return { obj, ring, home, rot: new THREE.Euler(...d.r), s: d.s, pop: 0, h: 0, hv: 0,
      seed: [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28], period: 5 + (i % 4) * 0.8,
      par: 0.35 + (home.z + 1) * 0.12, // nearer objects react more
      spin: (i % 2 ? 1 : -1) * (0.15 + (i % 3) * 0.05),
      mats: obj.children.map(m => m.material) };
  });

  /* ------------------------------------------------------------ layout */
  let mobileScale = 1;
  function layout() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // keep the composition inside narrow screens
    mobileScale = Math.min(1, camera.aspect / 1.25);
  }
  layout();
  const ro = new ResizeObserver(layout); ro.observe(host);

  /* ------------------------------------------------------------ input */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const ndc = new THREE.Vector2(9, 9), ray = new THREE.Raycaster();
  let pointer = false;
  const onMove = e => {
    if (lite) return;
    const r = host.getBoundingClientRect();
    mouse.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
    ndc.set(mouse.tx, -mouse.ty); pointer = true;
  };
  const onLeave = () => { mouse.tx = mouse.ty = 0; pointer = false; ndc.set(9, 9); };
  addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);

  let busy = false;
  root.addEventListener('click', e => {
    if (e.target.closest('a,button,input,[data-ui]') || busy || S.fade > 0.05 || !started) return;
    busy = true; // phone tap + synchronized pulse of all objects
    gsap.timeline({ onComplete: () => { busy = false; } })
      .to(S.phone, { rx: '-=0.18', z: '+=0.8', duration: 0.28, ease: 'power2.out' }, 0)
      .to(S, { tap: 1, duration: 0.5, ease: 'power2.out' }, 0.12)
      .to(S, { pulse: 1, duration: 0.35, ease: 'power3.out' }, 0.1)
      .to(S.phone, { rx: '+=0.18', z: '-=0.8', duration: 0.7, ease: 'elastic.out(1,0.6)' }, 0.32)
      .to(S, { pulse: 0, duration: 0.9, ease: 'elastic.out(1,0.55)' }, 0.45)
      .set(S, { tap: 0 });
  });

  /* ------------------------------------------------------------ timeline */
  function dropLetters(at) {
    letters.forEach(l => gsap.fromTo(l, { drop: 0 }, { drop: 1, duration: 0.9, ease: 'back.out(1.8)', delay: at + l.i * 0.06 }));
  }
  const tl = gsap.timeline({ paused: true });
  const BASE = { x: 0, y: -2.5, z: 0, rx: 0.06, ry: 0, rz: 0, s: 1 };
  tl.to(S.phone, { ...BASE, duration: 1.3, ease: 'power3.out' }, 0)
    .add(() => dropLetters(0), 0.3);
  items.forEach((it, i) => tl.to(it, { pop: 1, duration: 0.9, ease: 'back.out(2)' }, 0.25 + i * 0.05));
  // stage 2 — the phone comes toward the viewer, tilts as if in hand, the screen is tapped
  tl.to(S.phone, { x: 0.3, y: -0.9, z: 3.6, rx: -0.38, ry: 0.24, rz: -0.07, duration: 1.0, ease: 'power2.inOut' }, 3.4)
    .to(S, { scatter: 1, duration: 1.0, ease: 'power2.inOut' }, 3.4)
    .to(S, { word: 1, duration: 0.8, ease: 'power2.in' }, 3.4)
    .to(S, { tap: 1, duration: 0.55, ease: 'power2.out' }, 3.95)
    .set(S, { tap: 0 }, 4.55)
  // back to the start; objects fly home, passing in front of and behind the phone
    .to(S.phone, { ...BASE, duration: 1.25, ease: 'power3.inOut' }, 4.4)
    .to(S, { scatter: 0, duration: 1.4, ease: 'back.out(1.4)' }, 4.45)
    .to(S, { word: 0, duration: 0.01 }, 4.5)
    .add(() => dropLetters(0), 4.5)
  // transition — push in, the scene dissolves into a clean light surface
    .to(S, { camZ: 9.5, duration: 0.7, ease: 'power2.in' }, 6.0)
    .to(S, { fade: 1, duration: 0.6, ease: 'power1.in' }, 6.05)
    .add(() => revealText(false), 6.45);

  if (/[?&]debug\b/.test(location.search)) window.__seek = t => { started = true; tl.pause(); tl.seek(t, false); };

  /* ------------------------------------------------------------ frame */
  const tmp = new THREE.Vector3();
  let last = performance.now() / 1000, t0 = last, running = false;
  function frame() {
    const now = performance.now() / 1000, dt = Math.min(0.05, now - last); last = now;
    const t = now - t0;
    // pointer with inertia
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-4 * dt));
    mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-4 * dt));
    const ms = mobileScale;

    // phone
    const P = S.phone;
    phone.position.set(P.x * ms, P.y + Math.sin(t * 0.9) * 0.06, P.z);
    phone.rotation.set(P.rx + mouse.y * 0.1 + Math.sin(t * 0.7) * 0.015, P.ry + mouse.x * 0.16, P.rz);
    phone.scale.setScalar(P.s * (0.7 + 0.3 * ms));
    ripple.material.opacity = S.tap > 0 ? (1 - S.tap) * 0.9 : 0;
    ripple.scale.setScalar(1 + S.tap * 5);

    // wordmark: letters drop from above, lift on hover, fade back during the close-up
    wordmark.position.set(0, 3.35 - S.word * 1.2 + mouse.y * -0.15, -2.4 - S.word * 2);
    wordmark.rotation.set(mouse.y * 0.05, mouse.x * 0.1, 0);
    wordmark.scale.setScalar(0.86 * (0.45 + 0.55 * ms));
    // hover pick
    let hit = null;
    if (pointer && S.fade < 0.05 && !lite) {
      ray.setFromCamera(ndc, camera);
      const targets = items.map(i => i.obj).concat(letters.map(l => l.obj));
      const h = ray.intersectObjects(targets, true)[0];
      if (h) { let o = h.object; while (o.parent && o.parent !== scene && o.parent !== wordmark) o = o.parent; hit = o; }
    }
    root.classList.toggle('over', !!hit);
    letters.forEach(l => {
      const target = l.obj === hit ? 1 : 0;
      l.hv = (l.hv + (target - l.h) * 70 * dt) * Math.exp(-12 * dt); l.h += l.hv * dt;
      const d = l.drop, home = l.obj.userData.home;
      l.obj.position.set(home.x, home.y + (1 - d) * 4, home.z + l.h * 2.2);
      l.obj.rotation.set((1 - d) * -1.2 + Math.sin(t * 0.8 + l.i) * 0.04, Math.sin(t * 0.6 + l.i * 0.7) * 0.08, 0);
      l.obj.scale.setScalar(Math.max(0.001, d) * (1 + l.h * 0.12));
      l.mat.emissive.setRGB(l.h * 0.12, l.h * 0.04, l.h * 0.03);
    });

    // objects: idle float + parallax + scatter + hover + click pulse
    items.forEach((it, i) => {
      const target = it.obj === hit ? 1 : 0;
      it.hv = (it.hv + (target - it.h) * 70 * dt) * Math.exp(-12 * dt); it.h += it.hv * dt;
      const w = (2 * Math.PI) / it.period, f = it.seed;
      const out = 1 + S.scatter * 0.75 + S.pulse * 0.22;
      tmp.copy(it.home);
      const x = tmp.x * out * ms + mouse.x * it.par * 0.9;
      const y = (tmp.y - 0.2) * out + Math.sin(t * w + f[0]) * 0.22 - mouse.y * it.par * 0.6;
      // while scattering, front objects swing behind the phone and back objects come forward
      const z = tmp.z + Math.sin(S.scatter * Math.PI) * (tmp.z > 1 ? -4.5 : 3.5) + it.h * 1.6 + S.pulse * 0.6;
      it.obj.position.set(x, y, z);
      it.obj.rotation.set(it.rot.x + Math.sin(t * w * 0.8 + f[1]) * 0.18 + S.scatter * 2.2 * it.spin,
                          it.rot.y + t * it.spin * 0.6 + mouse.x * 0.3 + S.scatter * 3 * it.spin,
                          it.rot.z + Math.sin(t * w * 0.6 + f[2]) * 0.12);
      const sc = it.s * it.pop * (1 + Math.sin(t * w * 0.7 + f[1]) * 0.02) * (1 + it.h * 0.16) * (0.85 + 0.15 * ms);
      it.obj.scale.setScalar(Math.max(0.0001, sc));
      it.mats.forEach(m => { m.envMapIntensity = 1 + it.h * 0.9; if (m.emissive) m.emissive.setRGB(it.h * 0.1, it.h * 0.04, it.h * 0.03); });
      if (it.ring) { // thin orbit circle around the object, always facing the viewer
        it.ring.position.set(x, y, z - 0.3); it.ring.quaternion.copy(camera.quaternion);
        it.ring.scale.setScalar(Math.max(0.0001, sc * (1.25 + Math.sin(t * 1.2 + f[0]) * 0.04)));
        it.ring.material.opacity = 0.5;
      }
    });

    camera.position.z = S.camZ * (ms < 1 ? 1 + (1 - ms) * 0.5 : 1); camera.lookAt(0, 0, 0);
    host.style.opacity = String(1 - S.fade);
    host.style.filter = S.fade > 0 ? `blur(${(S.fade * 14).toFixed(1)}px)` : '';
    renderer.render(scene, camera);
    if (S.fade >= 1) { stop(); }
  }
  function start() { running = true; last = performance.now() / 1000; renderer.setAnimationLoop(frame); }
  function stop() { running = false; renderer.setAnimationLoop(null); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); tl.pause(); } else if (S.fade < 1) { start(); if (started) tl.resume(); } });

  // start when textures are ready (or after 1.2 s at the latest)
  let go = false;
  const begin = () => { if (go) return; go = true; started = true; root.classList.add('playing'); t0 = performance.now() / 1000; renderer.setAnimationLoop(frame); tl.play(0); };
  THREE.DefaultLoadingManager.onLoad = begin;
  setTimeout(begin, 1200);

  /* ------------------------------------------------------------ skip / replay */
  function skip() { if (S.fade >= 1) return; tl.progress(1); S.fade = 1; frame(); revealText(true); }
  document.getElementById('skip').addEventListener('click', skip);
  addEventListener('wheel', skip, { passive: true });
  addEventListener('keydown', e => { if (e.key !== 'Tab') skip(); });
  document.getElementById('again').addEventListener('click', e => {
    e.stopPropagation();
    hideText();
    Object.assign(S, { scatter: 0, word: 0, camZ: 16, fade: 0, tap: 0, pulse: 0 });
    Object.assign(S.phone, { x: 0, y: -14, z: 0, rx: 0.5, ry: 0, rz: 0, s: 1 });
    items.forEach(it => it.pop = 0); letters.forEach(l => l.drop = 0);
    root.classList.remove('final'); start(); tl.play(0);
  });

  addEventListener('pagehide', () => {
    stop(); ro.disconnect(); removeEventListener('pointermove', onMove);
    disposables.forEach(d => d.dispose?.()); Object.values(G).forEach(g => g.dispose?.());
    letters.forEach(l => l.obj.children.forEach(m => m.geometry.dispose()));
    renderer.dispose();
  }, { once: true });
}

/* ------------------------------------------------------------ text */
let textTl = null;
function revealText(instant) {
  root.classList.add('final');
  const words = textLayer.querySelectorAll('.w');
  const rest = document.querySelectorAll('[data-after]');
  textTl?.kill();
  if (instant || !gsap) {
    words.forEach(w => { w.style.opacity = 1; w.style.transform = 'none'; w.classList.remove('hot'); });
    rest.forEach(el => { el.style.opacity = 1; el.style.transform = 'none'; });
    return;
  }
  textTl = gsap.timeline();
  // like the reference: each word arrives in the accent colour, then settles to ink
  words.forEach((w, i) => {
    const at = i * 0.34;
    textTl.fromTo(w, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, at)
      .add(() => w.classList.add('hot'), at)
      .add(() => w.classList.remove('hot'), at + 0.5);
  });
  const end = words.length * 0.34 + 0.2;
  textTl.fromTo(rest, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', stagger: 0.14 }, end);
}
function hideText() {
  textTl?.kill();
  textLayer.querySelectorAll('.w').forEach(w => { w.style.opacity = 0; });
  document.querySelectorAll('[data-after]').forEach(el => { el.style.opacity = 0; });
}
