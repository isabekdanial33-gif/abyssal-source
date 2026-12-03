import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// Процедурные 3D-модели предметов (для мира и для осмотра в инвентаре).
import * as THREE from 'three';
import { mat } from '../world/materials.js';
import { signTexture } from '../world/textures.js';

const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m);
const cyl = (r, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), typeof m === 'string' ? mat(m) : m);

const colorMat = (c, rough = 0.5, metal = 0.2, emissive) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...(emissive ? { emissive: new THREE.Color(emissive), emissiveIntensity: 1.5 } : {}) });

function makeItemModelBase(kind, opts = {}) {
  const g = new THREE.Group();
  switch (kind) {
    case 'crowbar': {
      const m = colorMat(0x8a1d14, 0.45, 0.6);
      const shaft = cyl(0.014, 0.7, m, 8);
      shaft.rotation.z = Math.PI / 2;
      g.add(shaft);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 12, Math.PI), m);
      hook.position.set(0.35, 0.05, 0);
      hook.rotation.z = -Math.PI / 2;
      g.add(hook);
      const tip = box(0.06, 0.02, 0.03, m);
      tip.position.set(-0.37, -0.01, 0);
      tip.rotation.z = 0.3;
      g.add(tip);
      break;
    }
    case 'flashlight': {
      const body = cyl(0.022, 0.16, colorMat(0x2a2d30, 0.45, 0.6), 14);
      body.rotation.z = Math.PI / 2;
      g.add(body);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.026, 0.06, 16), colorMat(0x3a3e42, 0.35, 0.8));
      head.rotation.z = -Math.PI / 2; // широкий раструб — вперёд
      head.position.x = 0.105;
      g.add(head);
      const lens = cyl(0.034, 0.004, colorMat(0xfff4dd, 0.1, 0, 0xfff0d0), 16);
      lens.rotation.z = Math.PI / 2;
      lens.position.x = 0.1335;
      lens.name = 'lens';
      g.add(lens);
      const btn = box(0.02, 0.008, 0.012, colorMat(0xb02018, 0.5, 0.2));
      btn.position.set(0, 0.024, 0);
      g.add(btn);
      break;
    }
    case 'multitool': {
      const b = box(0.1, 0.022, 0.03, colorMat(0x30353a, 0.4, 0.8));
      g.add(b);
      const blade = box(0.07, 0.008, 0.018, mat('steel'));
      blade.position.set(0.075, 0.004, 0);
      blade.rotation.z = 0.2;
      g.add(blade);
      break;
    }
    case 'fuse': {
      g.add(cyl(0.018, 0.08, colorMat(0xd8d0c0, 0.6, 0), 12).rotateZ(Math.PI / 2));
      for (const x of [-0.045, 0.045]) {
        const c = cyl(0.02, 0.012, mat('steel'), 12);
        c.rotation.z = Math.PI / 2;
        c.position.x = x;
        g.add(c);
      }
      break;
    }
    case 'battery': {
      g.add(cyl(0.017, 0.065, colorMat(0x1d4e2a, 0.4, 0.3), 14));
      const top = cyl(0.007, 0.006, mat('steel'), 8);
      top.position.y = 0.035;
      g.add(top);
      const band = cyl(0.0175, 0.015, colorMat(0xd8c040, 0.5, 0.2), 14);
      band.position.y = 0.012;
      g.add(band);
      break;
    }
    case 'medkit': {
      g.add(box(0.18, 0.08, 0.12, colorMat(0xd8d4cc, 0.6, 0)));
      const c1 = box(0.06, 0.081, 0.018, colorMat(0xb01818, 0.5, 0));
      const c2 = box(0.018, 0.081, 0.06, colorMat(0xb01818, 0.5, 0));
      c1.position.y = c2.position.y = 0.001;
      g.add(c1, c2);
      break;
    }
    case 'radio': {
      g.add(box(0.07, 0.16, 0.035, colorMat(0x222628, 0.5, 0.3)));
      const ant = cyl(0.006, 0.12, mat('rubber'), 6);
      ant.position.set(0.022, 0.13, 0);
      g.add(ant);
      const scr = box(0.05, 0.03, 0.002, colorMat(0x102018, 0.3, 0, 0x30a070));
      scr.position.set(0, 0.04, 0.018);
      g.add(scr);
      break;
    }
    case 'keycard': {
      const card = box(0.085, 0.003, 0.054, colorMat(opts.color || 0x3a7bd5, 0.4, 0.1));
      g.add(card);
      const chip = box(0.012, 0.0035, 0.01, colorMat(0xd0b040, 0.3, 0.9));
      chip.position.set(-0.025, 0.001, 0);
      g.add(chip);
      const stripe = box(0.085, 0.0034, 0.008, colorMat(0xeeeeee, 0.6, 0));
      stripe.position.z = 0.018;
      g.add(stripe);
      break;
    }
    case 'key': {
      const m = colorMat(0xb89a50, 0.35, 0.9);
      g.add(cyl(0.008, 0.06, m, 3).rotateZ(Math.PI / 2));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 14), m);
      ring.position.x = -0.045;
      g.add(ring);
      break;
    }
    case 'valve': {
      const m = colorMat(0xa01e14, 0.5, 0.5);
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 8, 20), m));
      for (let i = 0; i < 4; i++) {
        const s = box(0.24, 0.012, 0.012, m);
        s.rotation.z = (i * Math.PI) / 4;
        g.add(s);
      }
      break;
    }
    case 'drive': {
      g.add(box(0.12, 0.025, 0.08, colorMat(0x2b2f33, 0.35, 0.7)));
      const led = box(0.008, 0.004, 0.004, colorMat(0x111111, 0.4, 0, 0x30ff70));
      led.position.set(0.05, 0.014, 0.03);
      g.add(led);
      const lbl = box(0.06, 0.026, 0.04, colorMat(0xd8a020, 0.6, 0));
      lbl.position.set(-0.02, 0.001, 0);
      g.add(lbl);
      break;
    }
    case 'badge': {
      g.add(box(0.05, 0.003, 0.03, colorMat(0x8a8a80, 0.6, 0.8)));
      const ch = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.002, 4, 8), mat('steel'));
      ch.position.x = -0.03;
      g.add(ch);
      break;
    }
    case 'folder': {
      g.add(box(0.22, 0.012, 0.3, colorMat(0x8a1a14, 0.8, 0)));
      const p = box(0.2, 0.01, 0.28, mat('paper'));
      p.position.y = 0.004;
      g.add(p);
      break;
    }
    case 'paper': {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), new THREE.MeshStandardMaterial({ map: signTexture(opts.lines || ['', '— — — —', '— — —', '— — — —'], 'paper', 256, 362), roughness: 0.95, side: THREE.DoubleSide }));
      p.rotation.x = -Math.PI / 2;
      g.add(p);
      break;
    }
    case 'clipboard': {
      g.add(box(0.23, 0.008, 0.32, mat('wood')));
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.27), new THREE.MeshStandardMaterial({ map: signTexture(opts.lines || ['ЖУРНАЛ', '— — — —', '— — —'], 'paper', 256, 346), roughness: 0.95 }));
      p.rotation.x = -Math.PI / 2;
      p.position.set(0, 0.006, 0.01);
      g.add(p);
      const clip = box(0.08, 0.015, 0.03, mat('steel'));
      clip.position.set(0, 0.01, -0.14);
      g.add(clip);
      break;
    }
    case 'dictaphone': {
      g.add(box(0.05, 0.02, 0.11, colorMat(0x1e1e22, 0.4, 0.3)));
      const grill = box(0.035, 0.021, 0.03, mat('steel'));
      grill.position.z = -0.03;
      g.add(grill);
      const led = box(0.006, 0.022, 0.006, colorMat(0x111111, 0.4, 0, 0xff3020));
      led.position.set(0.015, 0, 0.04);
      g.add(led);
      break;
    }
    case 'bottle': {
      const m = new THREE.MeshStandardMaterial({ color: 0x3a6a3a, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.75 });
      g.add(cyl(0.035, 0.18, m, 12));
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 0.08, 10), m);
      neck.position.y = 0.13;
      g.add(neck);
      break;
    }
    case 'can': {
      g.add(cyl(0.033, 0.12, colorMat(0x8a2a20, 0.4, 0.8), 14));
      break;
    }
    case 'ration': {
      const b = box(0.16, 0.04, 0.11, colorMat(0x4a5236, 0.8, 0));
      g.add(b);
      const lab = box(0.1, 0.002, 0.06, colorMat(0xd8d0b0, 0.7, 0));
      lab.position.y = 0.021;
      g.add(lab);
      break;
    }
    case 'canned': {
      const c = cyl(0.04, 0.1, colorMat(opts.color ?? 0x9aa0a4, 0.35, 0.8), 14);
      g.add(c);
      break;
    }
    case 'waterbottle': {
      const b = cyl(0.033, 0.2, new THREE.MeshPhysicalMaterial({ color: opts.color ?? 0xbcd8e6, roughness: 0.1, transmission: 0.6, transparent: true, opacity: 0.75 }), 12);
      g.add(b);
      const cap = cyl(0.016, 0.025, colorMat(0x2a5ab0, 0.5, 0), 10);
      cap.position.y = 0.112;
      g.add(cap);
      break;
    }
    case 'chocolate': {
      g.add(box(0.15, 0.015, 0.07, colorMat(0x6a1e14, 0.6, 0)));
      break;
    }
    case 'axe': {
      const handle = cyl(0.016, 0.75, colorMat(0x3a2414, 0.8, 0), 8);
      handle.rotation.z = Math.PI / 2;
      g.add(handle);
      const red = colorMat(0x9a1a12, 0.45, 0.3);
      const head = box(0.08, 0.16, 0.02, red);
      head.position.set(0.33, 0.06, 0);
      g.add(head);
      const blade = box(0.03, 0.2, 0.012, colorMat(0xb8bcc0, 0.25, 0.9));
      blade.position.set(0.37, 0.07, 0);
      g.add(blade);
      const spike = box(0.09, 0.03, 0.02, red);
      spike.position.set(0.31, -0.04, 0);
      spike.rotation.z = -0.4;
      g.add(spike);
      break;
    }
    case 'pipe': {
      g.add(cyl(0.025, 0.5, mat('rust'), 8).rotateZ(Math.PI / 2));
      break;
    }
    default:
      g.add(box(0.1, 0.1, 0.1, 'metal'));
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

// Фотосканы предметов (Poly Haven, CC0): пока грузятся — показывается процедурная модель.
const PROPS = { flashlight: 'small_plastic_torch', crowbar: 'crowbar_01', axe: 'hatchet' };
const propCache = {};
const loadProp = (name) => (propCache[name] ||= new GLTFLoader().loadAsync(`./models/props/${name}.glb`));
export function makeItemModel(kind, opts = {}) {
  const g = makeItemModelBase(kind, opts);
  const prop = PROPS[kind];
  if (prop) {
    loadProp(prop).then((gltf) => {
      const m = gltf.scene.clone(true);
      m.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.name === 'lens') o.material = new THREE.MeshStandardMaterial({ color: 0xfff4dd, emissive: 0xfff0d0, emissiveIntensity: 0.05, roughness: 0.1 });
      });
      for (const c of [...g.children]) g.remove(c);
      g.add(m);
      g.userData.prop = true;
    }).catch((e) => console.info('[ItemModels] нет модели', prop, e?.message || e));
  }
  return g;
}
