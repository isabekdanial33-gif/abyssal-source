// Режим съёмки материалов для Steam (запуск: ABYSSAL.exe --capture или ?capture=1).
// Рендерит ключевые сцены и собирает капсулы/скриншоты нужных Steam размеров.
import * as THREE from 'three';

const y = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

export async function runCapture(g) {
  while (g.mode !== 'splash') await y();
  const save = (name, cv) => {
    const data = cv.toDataURL('image/png');
    if (window.native?.saveImage) window.native.saveImage(name, data);
    else {
      const a = document.createElement('a');
      a.href = data;
      a.download = name;
      a.click();
    }
  };
  g.settings.data.voiceMode = 'off';
  g.settings.data.quality = 'high';
  g.settings.data.shadows = 'high';
  g.settings.data.grain = false;
  g.settings.data.subtitles = false;
  await g.audio.init();
  g.mode = 'menu';
  await g.toMainMenu(true);
  const p = g.newGame('normal');
  for (let i = 0; i < 30; i++) await y();
  await p;
  g.ui.closeModal();
  g.ui.showHUD(false);
  g.ui.showClickToPlay(false);
  const STEP = (n) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.input.endFrame(); } };
  const W = 1920, H = 1080;
  g.scene.renderer.setPixelRatio(1);
  g.scene.renderer.setSize(W, H, false);
  g.scene.camera.aspect = W / H;
  g.scene.camera.updateProjectionMatrix();
  g.scene.viewCam.aspect = W / H;
  g.scene.viewCam.updateProjectionMatrix();
  g.scene.fx.setSize(W, H, 1);
  const shot = async (set, spawn, zid, c, r, yaw, pitch, opts = {}) => {
    if (set) await g.story.travel(set, spawn, { hold: 10, cut: true });
    g.ui.showHUD(false);
    g.ui.showClickToPlay(false);
    g.dialogue.stopAll();
    opts.before?.();
    const z = g.streaming.get(zid);
    const pt = g.nav.center(z, c, r);
    g.player.spawn(new THREE.Vector3(pt.x + (opts.dx || 0), pt.y + 0.05, pt.z + (opts.dz || 0)), yaw, pitch);
    g.flashlight.available = true;
    if ((opts.flash ?? true) !== g.flashlight.on) g.flashlight.toggle(opts.flash ?? true);
    for (let i = 0; i < 20; i++) { STEP(6); await y(); }
    opts.after?.();
    g.player.trauma = 0;
    g.player.pitch = pitch;
    g.player.yaw = yaw;
    for (let i = 0; i < 200; i++) g.scene.update(0.05);
    g.player.updateCamera(0);
    g.lighting.update(0.016, g.scene.camera);
    g.scene.render(0.016);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.getContext('2d').drawImage(g.scene.renderer.domElement, 0, 0, W, H);
    return cv;
  };
  const shots = [];
  shots.push(await shot(null, null, 'A', 4, 4, Math.PI / 2 + 0.3, -0.05));
  g.flags.e_light = true;
  shots.push(await shot(['E'], 'spawn_E', 'E', 14, 11, -Math.PI / 2, 0.02, { before: () => g.lighting.setGroupState('E:platform', 'on') }));
  shots.push(await shot(['F', 'G', 'H'], 'spawn_F', 'G', 4, 14, -Math.PI / 2, 0.08));
  shots.push(await shot(null, null, 'F', 3, 20, -2.4, 0.1, { flash: false }));
  shots.push(await shot(['D'], 'spawn_D', 'D', 7, 8, -Math.PI / 2 - 0.3, 0.05));
  shots.push(await shot(['I'], 'spawn_I', 'I', 22, 11, -Math.PI / 2 - 0.15, 0.25, { flash: false }));
  // кадр с существом
  shots.push(await shot(['C'], null, 'C', 8, 6, -Math.PI / 2, 0.0, { after: () => {
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
    g.ai.pose(cam.position.clone().addScaledVector(f, 6).setY(g.player.pos.y), 2, { crouch: 0.3 });
    g.ai.updatePose(0.05);
  } }));
  shots.forEach((cv, i) => save(`screenshot_${i + 1}.png`, cv));

  // ---------- капсулы ----------
  const title = (ctx, w, h, size, subtitle = true, align = 'center', x = w / 2, yy = h / 2) => {
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ece5d3';
    ctx.shadowColor = 'rgba(0,0,0,.9)';
    ctx.shadowBlur = size * 0.4;
    ctx.font = `300 ${size}px Bahnschrift, "Arial Narrow", Arial`;
    const spaced = 'A B Y S S A L';
    ctx.fillText(spaced, x, yy);
    if (subtitle) {
      ctx.font = `300 ${Math.round(size * 0.22)}px Bahnschrift, Arial`;
      ctx.fillStyle = '#9fd3c7';
      ctx.fillText('B E L O W   T H E   S I L E N C E', x, yy + size * 0.72);
    }
    ctx.shadowBlur = 0;
  };
  const capsule = (name, w, h, src, opts = {}) => {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (src) {
      const s = Math.max(w / src.width, h / src.height) * (opts.zoom || 1);
      ctx.drawImage(src, (w - src.width * s) / 2 + (opts.ox || 0) * w, (h - src.height * s) / 2, src.width * s, src.height * s);
      const gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(0,0,0,0.15)');
      gr.addColorStop(1, 'rgba(0,0,0,0.75)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
    }
    if (opts.text !== false) title(ctx, w, h, opts.size || Math.min(w / 6.5, h / 3), opts.sub ?? true, 'center', w / 2, opts.ty ? h * opts.ty : h * 0.5);
    save(name, cv);
  };
  const hero = shots[6];
  capsule('header_capsule_920x430.png', 920, 430, hero);
  capsule('small_capsule_462x174.png', 462, 174, hero, { size: 62, sub: false });
  capsule('main_capsule_1232x706.png', 1232, 706, hero);
  capsule('vertical_capsule_748x896.png', 748, 896, hero, { zoom: 1.6, size: 96, ty: 0.75 });
  capsule('library_capsule_600x900.png', 600, 900, hero, { zoom: 1.7, size: 78, ty: 0.78 });
  capsule('library_hero_3840x1240.png', 3840, 1240, shots[2], { text: false });
  capsule('page_background_1438x810.png', 1438, 810, shots[3], { text: false });
  // логотип на прозрачном фоне
  {
    const cv = document.createElement('canvas');
    cv.width = 1280;
    cv.height = 720;
    title(cv.getContext('2d'), 1280, 720, 170);
    save('library_logo_1280x720.png', cv);
  }
  // иконка
  {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const c = cv.getContext('2d');
    c.fillStyle = '#05090a';
    c.fillRect(0, 0, 512, 512);
    const gr = c.createRadialGradient(256, 256, 20, 256, 256, 250);
    gr.addColorStop(0, '#16302c');
    gr.addColorStop(1, '#05090a');
    c.fillStyle = gr;
    c.fillRect(0, 0, 512, 512);
    c.strokeStyle = '#9fd3c7';
    c.lineWidth = 18;
    c.beginPath();
    c.arc(256, 256, 150, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#c2402f';
    c.beginPath();
    c.arc(256, 256, 38, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ece5d3';
    c.font = 'bold 120px Bahnschrift, Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    save('icon_512.png', cv);
  }
  document.title = 'CAPTURE DONE';
}
