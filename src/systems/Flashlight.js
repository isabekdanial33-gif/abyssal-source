// Фонарь: SpotLight с тенью, инерция луча, заряд батареи, перебои, световой конус и пыль.
import * as THREE from 'three';
import { clamp, damp, rand } from '../core/utils.js';

/** Узор луча настоящего фонаря: горячее пятно, тёмное кольцо, яркий ободок отражателя, царапины на стекле. */
function makeCookie() {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, 'rgb(235,228,215)');
  g.addColorStop(0.16, 'rgb(225,215,198)');
  g.addColorStop(0.3, 'rgb(170,160,145)');
  g.addColorStop(0.42, 'rgb(140,132,120)');
  g.addColorStop(0.5, 'rgb(205,195,178)');
  g.addColorStop(0.56, 'rgb(120,112,100)');
  g.addColorStop(0.8, 'rgb(60,55,48)');
  g.addColorStop(1, 'rgb(0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, N, N);
  // неровности стекла и пыль
  x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 260; i++) {
    const r = Math.random() * N * 0.45, a = Math.random() * Math.PI * 2;
    x.fillStyle = `rgba(${200 + Math.random() * 55 | 0},${200 + Math.random() * 55 | 0},${190 + Math.random() * 55 | 0},0.5)`;
    x.beginPath();
    x.arc(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r, Math.random() * 5 + 1, 0, Math.PI * 2);
    x.fill();
  }
  x.strokeStyle = 'rgba(150,145,135,0.6)';
  for (let i = 0; i < 6; i++) {
    x.lineWidth = Math.random() * 1.5 + 0.5;
    x.beginPath();
    const a = Math.random() * N, b = Math.random() * N;
    x.moveTo(a, b);
    x.lineTo(a + (Math.random() - 0.5) * 120, b + (Math.random() - 0.5) * 120);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Flashlight {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.on = false;
    this.battery = 100;
    this.drainPerSec = 100 / (8 * 60); // ~8 минут на полном заряде
    this.flickerTimer = 0;
    this.forcedFlicker = 0;
    this.level = 0;
    this.available = false; // получает в первой сцене

    const spot = new THREE.SpotLight(0xfff1dc, 0, 38, 0.6, 0.7, 1.2);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.camera.near = 0.05;
    spot.shadow.camera.far = 26;
    spot.shadow.bias = -0.0006;
    spot.shadow.normalBias = 0.02;
    spot.position.set(0.18, -0.16, 0.05);
    spot.map = makeCookie();
    this.spot = spot;
    this.target = new THREE.Object3D();
    this.target.position.set(0, 0, -5);
    camera.add(spot);
    camera.add(this.target);
    spot.target = this.target;
    // Мягкая подсветка вокруг (отражённый свет), чтобы рядом было не «чёрное пятно».
    this.fill = new THREE.PointLight(0xffe8cc, 0, 4.5, 2);
    this.fill.position.set(0, 0, -1.2);
    camera.add(this.fill);

    // Объёмный конус
    const coneGeo = new THREE.ConeGeometry(2.6, 9, 24, 1, true);
    coneGeo.translate(0, -4.5, 0);
    coneGeo.rotateX(-Math.PI / 2);
    this.cone = new THREE.Mesh(
      coneGeo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uI: { value: 0 }, uT: { value: 0 } },
        vertexShader: `varying float vZ; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){ vP = position; vZ = clamp(position.z / 9.0, 0.0, 1.0); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform float uI; uniform float uT; varying float vZ; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){ float edge = pow(abs(dot(vN, vV)), 1.5);
          float swirl = 0.6 + 0.4 * sin(vP.z * 2.3 - uT * 1.7 + sin(vP.x * 3.1 + uT * 0.9) * 1.5) * sin(vP.y * 2.7 + uT * 1.3);
          float a = uI * (1.0 - vZ) * (1.0 - vZ) * edge * 0.05 * swirl;
          gl_FragColor = vec4(vec3(1.0,0.94,0.85)*a, a); }`
      })
    );
    this.cone.position.copy(spot.position);
    this.cone.renderOrder = 4;
    this.cone.frustumCulled = false;
    camera.add(this.cone);
    this.sway = new THREE.Vector2();
  }

  toggle(force) {
    if (!this.available) return;
    const next = force ?? !this.on;
    if (next === this.on) return;
    if (next && this.battery <= 0) {
      this.game.audio.play('clickDead');
      this.game.ui.notify(this.game.t('hud.noBattery'));
      return;
    }
    this.on = next;
    this.game.audio.play(next ? 'flashOn' : 'flashOff');
    this.game.events.emit('flashlight', this.on);
  }

  addBattery(amount) {
    this.battery = clamp(this.battery + amount, 0, 100);
  }

  /** Принудительный перебой (события ужаса, приближение существа). */
  stutter(duration = 0.8) {
    if (this.on) this.forcedFlicker = Math.max(this.forcedFlicker, duration);
  }
  /** Фонарь гаснет полностью на время (существо рядом «глушит» его). */
  kill(duration = 3) {
    if (this.on) this.deadT = Math.max(this.deadT || 0, duration);
  }

  setShadow(enabled, size) {
    this.spot.castShadow = enabled;
    if (this.spot.shadow.mapSize.x !== size) {
      this.spot.shadow.mapSize.set(size, size);
      this.spot.shadow.map?.dispose();
      this.spot.shadow.map = null;
    }
  }

  update(dt, lookDelta, moveAmount) {
    const s = this.game.settings.data;
    // разряд
    if (this.on) {
      this.battery = Math.max(0, this.battery - this.drainPerSec * dt * (this.game.difficulty?.batteryDrain ?? 1) * (this.drainK ?? 1));
      if (this.battery <= 0) {
        this.on = false;
        this.game.audio.play('flashOff');
        this.game.ui.notify(this.game.t('hud.batteryDead'));
      }
    }
    let target = this.on ? 1 : 0;
    if (this.on) {
      // слабая батарея — перебои
      if (this.battery < 15) {
        this.flickerTimer -= dt;
        if (this.flickerTimer <= 0) {
          this.flickerTimer = rand(0.5, 4) * (this.battery / 15 + 0.2);
          this.forcedFlicker = Math.max(this.forcedFlicker, rand(0.05, 0.25));
        }
        target *= 0.55 + this.battery / 33;
      }
      if (this.deadT > 0) {
        this.deadT -= dt;
        target = 0;
      }
      if (this.forcedFlicker > 0) {
        this.forcedFlicker -= dt;
        target *= Math.random() < 0.5 ? 0.05 : 0.8;
      }
    }
    this.level = this.on ? target : damp(this.level, 0, 30, dt);
    const intensity = (s.flashIntensity ?? 1) * (this.powerK ?? 1);
    this.spot.distance = 26 + 14 * (this.powerK ?? 1);
    this.spot.intensity = 30 * this.level * intensity;
    this.fill.intensity = 1.2 * this.level * intensity;
    // подсветка не должна оказаться внутри стены, когда игрок стоит вплотную
    if (this.level > 0.01 && this.game.physics) {
      const cp = this.camera.getWorldPosition(this._cp || (this._cp = new THREE.Vector3()));
      const cd = this.camera.getWorldDirection(this._cd || (this._cd = new THREE.Vector3()));
      const hit = this.game.physics.raycast(cp.x, cp.y, cp.z, cd.x, cd.y, cd.z, 1.4, (c) => c.blocksSight !== false && !c.isDoorOpen);
      const fz = hit ? Math.max(0.05, hit.dist * 0.55) : 1.2;
      this.fill.position.z = damp(this.fill.position.z, -fz, 12, dt);
      this.wallDist = hit ? hit.dist : 9;
      // вплотную к стене пятно не «выжигает» кадр
      const near = clamp(this.wallDist / 1.3, 0.3, 1);
      this.spot.intensity *= near;
      this.fill.intensity *= near;
    }
    this.cone.material.uniforms.uI.value = this.level * (s.reduceEffects ? 0.4 : 1);
    this.cone.material.uniforms.uT.value += dt;
    this.cone.visible = this.level > 0.01;
    this.game.scene.dust.material.uniforms.uLight.value = this.level;
    // инерция луча: отстаёт от камеры при повороте и покачивается при ходьбе
    const k = Math.min(1, dt * 10);
    this.sway.x = damp(this.sway.x, clamp(-lookDelta[0] * 0.0025, -0.12, 0.12), 8, dt);
    this.sway.y = damp(this.sway.y, clamp(lookDelta[1] * 0.0025, -0.1, 0.1), 8, dt);
    const t = performance.now() / 1000;
    const bob = moveAmount * 0.015;
    this.target.position.set(this.sway.x * 5 + Math.sin(t * 6) * bob, this.sway.y * 5 + Math.abs(Math.cos(t * 6)) * bob - 0.15, -5);
    this.cone.position.copy(this.spot.position);
    this.cone.lookAt(this.camera.localToWorld(this.target.position.clone()));
    void k;
  }
}
