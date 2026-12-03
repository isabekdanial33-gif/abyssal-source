// Рендерер, сцена, камера, туман, окружение, постобработка, частицы пыли.
import * as THREE from 'three';
import { PostFX } from './PostFX.js';
import { VolumetricFog } from './Atmosphere.js';
import { updateMaterials } from '../world/materials.js';

export class SceneManager {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, logarithmicDepthBuffer: true });
    } catch (e) {
      throw new Error('WebGL недоступен: ' + e.message);
    }
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.info.autoReset = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new VolumetricFog(0x050607, 0.06);
    this.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 160);
    this.scene.add(this.camera);
    // слой «в руках»: кисть и предметы рисуются поверх мира и не входят в стены
    this.viewScene = new THREE.Scene();
    this.viewCam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 5);
    this.viewScene.add(this.viewCam);
    this.viewScene.add(new THREE.HemisphereLight(0xc8d2dc, 0x1a1612, 0.35));
    this.viewLight = new THREE.PointLight(0xfff1dc, 0, 2, 1.5);
    this.viewLight.position.set(0.1, 0.1, -0.3);
    this.viewCam.add(this.viewLight);
    this.fx = new PostFX(renderer, this.scene, this.camera, this.viewScene, this.viewCam);
    this.time = 0;
    this.fogTarget = { color: new THREE.Color(0x050607), density: 0.06 };
    this.makeEnvironment();
    this.dust = this.makeDust();
    this.camera.add(this.dust);
    window.addEventListener('resize', () => this.resize());
  }

  /** Тусклое окружение для отражений металла и воды (без «засветки» темноты). */
  makeEnvironment() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x020304);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const add = (c, x, y, z, sx, sy, sz) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c }));
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      env.add(m);
    };
    add(0x9ab0c0, 0, 6, 0, 8, 0.3, 1.5);
    add(0x6a2a20, -6, 2, 3, 0.3, 2, 2);
    add(0x304050, 5, 1, -4, 0.3, 3, 6);
    add(0x101418, 0, -4, 0, 30, 0.5, 30);
    this.scene.environment = pm.fromScene(env, 0.04).texture;
    this.scene.environmentIntensity = 0.25;
    pm.dispose();
  }

  makeDust() {
    const n = 700;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 7;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 5;
      pos[i * 3 + 2] = -Math.random() * 9 - 0.3;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uLight: { value: 1 },
        uCone: { value: Math.cos(0.42) },
        uDensity: { value: 1 },
        uPR: { value: 1 }
      },
      vertexShader: /* glsl */ `
        attribute float seed;
        uniform float uTime, uPR;
        varying float vA;
        uniform float uCone, uLight, uDensity;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * (0.1 + seed * 0.2) + seed * 40.0) * 0.4;
          p.y += mod(seed * 7.0 - uTime * (0.02 + seed * 0.05), 5.0) - 2.5 - position.y * 0.0;
          p.z += cos(uTime * 0.13 + seed * 13.0) * 0.3;
          vec3 dir = normalize(p);
          float inCone = smoothstep(uCone, uCone + 0.08, dot(dir, vec3(0.0, 0.0, -1.0)));
          float dist = length(p);
          vA = inCone * uLight * uDensity * smoothstep(9.0, 2.0, dist) * smoothstep(0.2, 0.8, dist) * (0.4 + seed * 0.6);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.2 + seed * 1.8) * uPR * (3.0 / max(0.5, -mv.z));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(c)) * vA * 0.5;
          gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a, a);
        }
      `
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    return pts;
  }

  applySettings(s) {
    const q = s.quality;
    this.quality = q;
    this.pixelRatio = Math.min(devicePixelRatio || 1, 2) * s.resolutionScale * (q === 'low' ? 0.8 : 1);
    this.renderer.shadowMap.enabled = s.shadows !== 'off' && q !== 'low';
    this.shadowSize = s.shadows === 'high' ? 2048 : 1024;
    this.camera.fov = s.fov;
    this.camera.far = s.drawDistance;
    this.camera.updateProjectionMatrix();
    this.drawDistance = s.drawDistance;
    this.fx.configure(s);
    this.dust.visible = s.particles !== false;
    this.game?.atmo?.applySettings(s);
    this.resize();
    // Материалы нужно пересобрать при переключении теней.
    this.scene.traverse((o) => {
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true));
    });
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio || 1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCam.aspect = w / h;
    this.viewCam.updateProjectionMatrix();
    this.fx.setSize(w, h, this.pixelRatio || 1);
    this.dust.material.uniforms.uPR.value = this.pixelRatio || 1;
  }

  setFog(color, density, instant = false) {
    this.fogTarget.color.set(color);
    // дальность прорисовки ограничивает минимальную плотность тумана
    this.fogTarget.density = density;
    if (instant) {
      this.scene.fog.color.copy(this.fogTarget.color);
      this.scene.fog.density = density;
    }
  }

  update(dt) {
    this.time += dt;
    const f = this.scene.fog;
    f.color.lerp(this.fogTarget.color, Math.min(1, dt * 0.8));
    const minD = 2.2 / Math.max(20, this.drawDistance || 80);
    f.density += (Math.max(this.fogTarget.density, minD) - f.density) * Math.min(1, dt * 0.8);
    this.scene.background = f.color;
    f.time = this.time;
    updateMaterials(this.time);
    this.dust.material.uniforms.uTime.value = this.time;
  }

  render(dt) {
    this.camera.updateMatrixWorld();
    this.viewCam.position.copy(this.camera.position);
    this.viewCam.quaternion.copy(this.camera.quaternion);
    const fl = this.game.flashlight;
    this.viewLight.intensity = fl ? 0.1 + fl.level * 0.3 : 0.1;
    this.fx.render(dt, this.time, this.game.settings?.data.reduceEffects);
  }
}
