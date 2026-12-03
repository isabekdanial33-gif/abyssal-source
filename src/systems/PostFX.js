// Постобработка: bloom (по качеству), финальный проход с цветокоррекцией, виньеткой,
// зерном, хроматической аберрацией при ранении и затемнением, затем OutputPass (тонмаппинг).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.9 },
    uGrain: { value: 0.05 },
    uAberration: { value: 0.0 },
    uDamage: { value: 0.0 },
    uFade: { value: 0.0 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uSaturation: { value: 0.85 },
    uContrast: { value: 1.05 },
    uLift: { value: 0.0 },
    uDistort: { value: 0.0 },
    uFear: { value: 0.0 },
    uSplit: { value: 1.0 },
    uRes: { value: new THREE.Vector2(1, 1) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uAberration, uDamage, uFade, uSaturation, uContrast, uLift, uDistort, uFear, uSplit;
    uniform vec3 uTint;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      if (uDistort > 0.0) {
        uv.x += sin(uv.y * 40.0 + uTime * 9.0) * 0.004 * uDistort;
        uv.y += sin(uv.x * 27.0 - uTime * 6.0) * 0.003 * uDistort;
      }
      vec2 c = uv - 0.5;
      float ab = uAberration * 0.006;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;
      col += uLift;
      // цветокоррекция
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      col = (col - 0.18) * uContrast + 0.18;
      col *= uTint;
      col = max(col, 0.0);
      // раздельное тонирование: холодные тени, тёплые света (киношная «грязная» плёнка)
      float lg = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 split = mix(vec3(0.9, 1.0, 1.08), vec3(1.06, 1.0, 0.92), smoothstep(0.04, 0.5, lg));
      col *= mix(vec3(1.0), split, uSplit);
      // страх: мир блекнет, края темнеют в такт пульсу
      col = mix(col, vec3(lg), uFear * 0.35);
      // ранение
      float r = length(c);
      col = mix(col, col * vec3(1.2, 0.25, 0.2) + vec3(0.08, 0.0, 0.0) * smoothstep(0.25, 0.75, r), uDamage * smoothstep(0.15, 0.8, r));
      // виньетка
      col *= mix(1.0, smoothstep(0.85, 0.2, r), uVignette);
      float pulse = 0.75 + 0.25 * sin(uTime * (5.0 + uFear * 4.0));
      col *= 1.0 - uFear * pulse * 0.55 * smoothstep(0.25, 0.8, r);
      // зерно (во «включённом» диапазоне яркости)
      float g = hash(uv * uRes + fract(uTime * 13.37) * 100.0) - 0.5;
      col += g * uGrain * (0.35 + l);
      col *= 1.0 - uFade;
      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class PostFX {
  constructor(renderer, scene, camera, viewScene, viewCam) {
    this.renderer = renderer;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    // объёмное затенение (кинематографический режим)
    try {
      this.ao = new GTAOPass(scene, camera, 960, 540);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.blendIntensity = 0.85;
      this.ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
      this.ao.enabled = false;
      this.composer.addPass(this.ao);
    } catch (e) {
      console.warn('[PostFX] AO недоступен', e);
      this.ao = null;
    }
    if (viewScene) {
      this.viewPass = new RenderPass(viewScene, viewCam);
      this.viewPass.clear = false;
      this.viewPass.clearDepth = true;
      this.composer.addPass(this.viewPass);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.6, 0.82);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.u = this.final.uniforms;
    this.state = { damage: 0, aberration: 0, fade: 0, distort: 0 };
    this.fear = 0;
    this._fear = 0;
  }
  setScene(scene, camera) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
  }
  configure(settings) {
    const cine = settings.quality === 'cinematic';
    this.cinematic = cine;
    this.bloom.enabled = settings.bloom && settings.quality !== 'low';
    this.bloom.strength = cine ? 0.8 : settings.quality === 'ultra' ? 0.65 : 0.55;
    if (this.ao) this.ao.enabled = cine;
    this.u.uGrain.value = settings.grain ? (cine ? 0.06 : 0.045) : 0.0;
    this.u.uVignette.value = settings.vignette ? (cine ? 1.0 : 0.85) : 0.25;
    this.baseAberration = cine && !settings.reduceEffects ? 0.18 : 0;
    this.u.uLift.value = (settings.brightness - 1) * 0.02;
    this.baseExposure = 0.85 + (settings.brightness - 1) * 0.6;
    this.renderer.toneMappingExposure = this.baseExposure * (this.adapt || 1);
  }
  setGrade({ tint, saturation, contrast }) {
    const c = this.cinematic;
    if (tint) this.u.uTint.value.set(tint[0] * (c ? 1.02 : 1), tint[1], tint[2] * (c ? 0.96 : 1));
    if (saturation != null) this.u.uSaturation.value = saturation * (c ? 0.88 : 1);
    if (contrast != null) this.u.uContrast.value = contrast * (c ? 1.1 : 1);
  }
  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set((w * pr) / 2, (h * pr) / 2);
    this.ao?.setSize(w * pr, h * pr);
    this.u.uRes.value.set(w * pr, h * pr);
  }
  render(dt, t, reduceEffects) {
    this.u.uTime.value = t;
    this.u.uDamage.value = this.state.damage;
    this.u.uAberration.value = reduceEffects ? 0 : Math.max(this.state.aberration, this.baseAberration || 0);
    this.u.uFade.value = this.state.fade;
    this.u.uDistort.value = reduceEffects ? 0 : this.state.distort;
    this._fear += (this.fear - this._fear) * Math.min(1, dt * 2);
    this.u.uFear.value = reduceEffects ? this._fear * 0.4 : this._fear;
    if (this.baseExposure) this.renderer.toneMappingExposure = this.baseExposure * (this.adapt || 1);
    this.composer.render(dt);
  }
}
