// Атмосфера: объёмный клубящийся туман (шум в мировых координатах, гуще у пола),
// световые столбы под лампами, реакция света на близость существа.
import * as THREE from 'three';
import { clamp, rand } from '../core/utils.js';

// ---------- Объёмный туман ----------
// Подменяем линейный туман three.js своим: fogNear = плотность, fogFar = время (или -1 — без шума).
// Так не нужны собственные uniform-ы в каждом материале.
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif
`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif
`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  float atmoHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
  float atmoNoise( vec3 x ) {
    vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( atmoHash( i ), atmoHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( atmoHash( i + vec3( 0, 1, 0 ) ), atmoHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( atmoHash( i + vec3( 0, 0, 1 ) ), atmoHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( atmoHash( i + vec3( 0, 1, 1 ) ), atmoHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
  }
#endif
`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogDens = fogNear;
    if ( fogFar >= 0.0 ) {
      vec3 fogRay = vFogWorld - cameraPosition;
      vec3 drift = vec3( fogFar * 0.07, - fogFar * 0.018, fogFar * 0.045 );
      float n = atmoNoise( ( cameraPosition + fogRay * 0.35 ) * 0.22 + drift )
              + atmoNoise( ( cameraPosition + fogRay * 0.75 ) * 0.22 + drift * 1.4 + 7.3 ) * 0.7
              + atmoNoise( vFogWorld * 0.9 + drift * 3.0 ) * 0.3;
      n /= 2.0;
      // у пола и в низинах туман гуще («стелется»)
      float low = clamp( ( cameraPosition.y + 0.4 - vFogWorld.y ) * 0.3, 0.0, 1.0 );
      fogDens *= ( 0.5 + 1.05 * n ) * ( 0.88 + 0.5 * low );
    }
    float fogFactor = 1.0 - exp( - fogDens * fogDens * vFogDepth * vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;

/** Туман сцены: интерфейс как у FogExp2 (color, density), но с клубящимся шумом. */
export class VolumetricFog {
  constructor(color, density) {
    this.isFog = true;
    this.name = '';
    this.color = new THREE.Color(color);
    this.density = density;
    this.time = 0;
    this.animated = true;
  }
  get near() {
    return this.density;
  }
  get far() {
    return this.animated ? this.time % 10000 : -1;
  }
  clone() {
    return new VolumetricFog(this.color, this.density);
  }
  toJSON() {
    return { type: 'FogExp2', name: this.name, color: this.color.getHex(), density: this.density };
  }
}

// ---------- Световые столбы под лампами ----------
const SHAFT_TIME = { value: 0 };
export const SHAFT_K = { value: 0.2 };
const shaftGeo = new Map();
function shaftGeometry(type) {
  if (!shaftGeo.has(type)) {
    const top = { tube: 0.2, panel: 0.35, strip: 0.12, orb: 0.22, cage: 0.12, shade: 0.16 }[type] ?? 0.14;
    const g = new THREE.CylinderGeometry(top, top * 4.5 + 0.6, 1, 24, 1, true);
    g.translate(0, -0.5, 0);
    if (type === 'tube') g.scale(1, 1, 3.2);
    if (type === 'strip') g.scale(1, 1, 5);
    if (type === 'panel') g.scale(1.6, 1, 1);
    shaftGeo.set(type, g);
  }
  return shaftGeo.get(type);
}
const SHAFT_VS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vD;
  void main(){
    vY = -position.y;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vec4 mv = viewMatrix * w;
    vD = -mv.z;
    vV = normalize(-mv.xyz);
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
const SHAFT_FS = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform float uI; uniform float uTime; uniform vec3 uColor; uniform float uK;
  varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vD;
  float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
  void main(){
    #include <logdepthbuf_fragment>
    float edge = pow(abs(dot(vN, vV)), 1.6);
    float fall = pow(1.0 - clamp(vY, 0.0, 1.0), 1.25);
    float dust = 0.55 + 0.75 * n3(vW * 1.7 + vec3(0.0, -uTime * 0.12, uTime * 0.05));
    float nearFade = smoothstep(0.4, 2.6, vD);
    float a = uI * edge * fall * dust * nearFade * uK;
    gl_FragColor = vec4(uColor * a, 1.0);
  }`;
const CEILING = new Set(['tube', 'panel', 'strip', 'orb', 'cage', 'shade']);

export class Atmosphere {
  constructor(game) {
    this.game = game;
    this.near = 0;
    this._v = new THREE.Vector3();
  }

  /** Добавляет световой столб к светильнику (вызывается LightingSystem при создании фикстур). */
  addShaft(zone, fx) {
    if (!CEILING.has(fx.type) || !(fx.intensity > 0)) return;
    const len = clamp(fx.range * 0.42, 2.2, 6.5);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uI: { value: 0 }, uK: SHAFT_K, uTime: SHAFT_TIME, uColor: { value: fx.color.clone().multiplyScalar(0.8).addScalar(0.12) } },
      vertexShader: SHAFT_VS,
      fragmentShader: SHAFT_FS
    });
    const m = new THREE.Mesh(shaftGeometry(fx.type), mat);
    m.position.copy(fx.pos);
    if (fx.type === 'tube' || fx.type === 'panel') m.position.y -= 0.03;
    m.rotation.y = fx.rot || 0;
    m.scale.set(1, len, 1);
    m.renderOrder = 3;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    zone.group.add(m);
    fx.shaft = m;
    fx.shaftK = clamp(fx.intensity / 6, 0.35, 1.3);
  }

  applySettings(s) {
    this.shafts = s.quality !== 'low' && s.particles !== false;
    const fog = this.game.scene.scene.fog;
    if (fog instanceof VolumetricFog) fog.animated = s.quality !== 'low';
  }

  update(dt) {
    const g = this.game;
    if (!this._applied && g.settings?.data) {
      this._applied = true;
      this.applySettings(g.settings.data);
    }
    SHAFT_TIME.value += dt;
    // близость существа: 0 — далеко, 1 — рядом
    const ep = g.ai?.active ? g.ai.echoPos() : null;
    const d = ep ? ep.distanceTo(g.player.pos) : 99;
    this.near = clamp(1 - (d - 3) / 15, 0, 1);
    this.echoPos = ep;
    // фонарь сбоит рядом с ним
    if (this.near > 0.45 && g.flashlight.on && Math.random() < dt * this.near * 0.35) g.flashlight.forcedFlicker = Math.max(g.flashlight.forcedFlicker, rand(0.06, 0.3));
    // адаптация глаз: в темноте зрачок медленно расширяется, на свету — быстро сужается
    const fx = g.scene.fx;
    const lit = clamp(g.lighting.lightLevelAt(g.player.pos) * 1.4 + g.flashlight.level * 0.35, 0, 1);
    const target = 1 + (1 - lit) * 0.28;
    const cur = fx.adapt || 1;
    fx.adapt = cur + (target - cur) * Math.min(1, dt * (target > cur ? 0.25 : 1.5));
    fx.fear = Math.max(this.near * 0.8, g.ai?.fearLevel ?? 0);
  }

  /** Вызывается LightingSystem для каждого светильника: сбои рядом с существом + яркость столба. */
  disturb(f, lvl, dt) {
    if (this.echoPos && lvl > 0.05) {
      const dsq = f.pos.distanceToSquared(this.echoPos);
      if (dsq < 144) {
        const k = 1 - Math.sqrt(dsq) / 12;
        f.dropT = (f.dropT || 0) - dt;
        if (f.dropT <= 0 && Math.random() < dt * (0.6 + k * 3)) f.dropT = rand(0.04, 0.22) + k * 0.2;
        if (f.dropT > 0) lvl *= 0.04;
        else lvl *= 1 - k * 0.35;
      }
    }
    if (f.shaft) {
      f.shaft.visible = this.shafts !== false && lvl > 0.02;
      f.shaft.material.uniforms.uI.value = lvl * f.shaftK;
    }
    return lvl;
  }
}
