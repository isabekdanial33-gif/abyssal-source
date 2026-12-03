// Точка входа.
import { GameEngine } from './core/GameEngine.js';
import { installCoop } from './coop/Coop.js';

const canvas = document.getElementById('game-canvas');
const ui = document.getElementById('ui-root');

function fatal(msg) {
  const d = document.createElement('div');
  d.className = 'err';
  d.innerHTML = `<div><h2>ABYSSAL — ошибка запуска</h2><p>${msg}</p><p style="color:#888">Нужен современный браузер с WebGL2 (Chrome, Edge, Firefox) и включённым аппаратным ускорением.</p></div>`;
  ui.appendChild(d);
}

const game = new GameEngine(canvas, ui);
window.__abyssal = game; // для отладки из консоли
if (location.search.includes('capture=1')) import('./dev/capture.js').then((m) => m.runCapture(game)).catch((e) => console.error(e));
game.boot().then(() => installCoop(game)).catch((e) => {
  console.error(e);
  fatal(e && e.message ? e.message : String(e));
});
