// Панели головоломок. Мир во время головоломки не ставится на паузу (кроме ввода игрока) —
// существо может подойти, пока вы возитесь со щитком.
import { el, clamp, rand } from '../core/utils.js';

function open(game, title, content, onClose) {
  game.enterPuzzleUI();
  return game.ui.modalPanel(title, content, { cls: 'puzzle', name: 'puzzle', onClose: () => { game.exitPuzzleUI(); onClose?.(); } });
}

/** Щит распределения нагрузки. consumers: [{id,name,load,on}], apply(states) → {ok, msg, trip} */
export function powerBoard(game, { title, capacity, consumers, apply, note }) {
  return new Promise((resolve) => {
    const state = Object.fromEntries(consumers.map((c) => [c.id, !!c.on]));
    const meter = el('div', { class: 'meter' }, el('i'));
    const total = el('span');
    const msg = el('div', { class: 'pz-msg' });
    const rows = el('div');
    const draw = () => {
      rows.innerHTML = '';
      let sum = 0;
      for (const c of consumers) {
        if (state[c.id]) sum += c.load;
        const t = el('button', { class: 'toggle' + (state[c.id] ? ' on' : '') }, state[c.id] ? 'ВКЛ' : 'ВЫКЛ');
        t.onclick = () => { state[c.id] = !state[c.id]; game.audio.play('switch', { bus: 'ui' }); draw(); };
        rows.appendChild(el('div', { class: 'pz-row' }, el('span', {}, c.name), el('span', { style: { color: '#8d9890' } }, (c.load ? c.load + ' кВт' : '')), t));
      }
      total.textContent = capacity ? `Нагрузка: ${sum} / ${capacity} кВт` : '';
      meter.style.display = capacity ? '' : 'none';
      meter.firstChild.style.width = clamp(sum / (capacity || 1), 0, 1) * 100 + '%';
      meter.classList.toggle('over', capacity && sum > capacity);
    };
    const go = el('button', { class: 'btn primary', style: { marginTop: '14px' } }, 'ПРИМЕНИТЬ');
    go.onclick = () => {
      const r = apply({ ...state });
      msg.textContent = r.msg || '';
      msg.classList.toggle('ok', !!r.ok);
      if (r.trip) {
        for (const k of Object.keys(state)) state[k] = false;
        draw();
      }
      if (r.ok && r.close) {
        setTimeout(() => { game.ui.closeModal(); }, 900);
        resolve(true);
      }
    };
    draw();
    open(game, title, el('div', {}, note ? el('div', { class: 'note' }, note) : null, rows, total, meter, go, msg), () => resolve(false));
  });
}

/** Кодовый замок. check(code) → true | строка ошибки */
export function keypad(game, { title, length = 4, check, hint }) {
  return new Promise((resolve) => {
    let code = '';
    const disp = el('div', { class: 'kpdisplay' }, '');
    const msg = el('div', { class: 'pz-msg' });
    const upd = () => (disp.textContent = code.padEnd(length, '·'));
    const press = (k) => {
      game.audio.play('keypad', { bus: 'ui' });
      if (k === 'C') code = '';
      else if (k === 'OK') {
        const r = check(code);
        if (r === true) {
          msg.textContent = 'ДОСТУП РАЗРЕШЁН';
          msg.classList.add('ok');
          game.audio.play('success', { bus: 'ui' });
          setTimeout(() => game.ui.closeModal(), 700);
          resolve(true);
          return;
        }
        msg.textContent = typeof r === 'string' ? r : 'НЕВЕРНЫЙ КОД';
        game.audio.play('error', { bus: 'ui' });
        code = '';
      } else if (code.length < length) code += k;
      upd();
    };
    const pad = el('div', { class: 'keypad' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((k) => el('button', { onclick: () => press(k) }, k)));
    const offKey = game.events.on('key', (c) => {
      const m = /^(Digit|Numpad)(\d)$/.exec(c);
      if (m) press(m[2]);
      else if (c === 'Enter' || c === 'NumpadEnter') press('OK');
      else if (c === 'Backspace') { code = code.slice(0, -1); upd(); }
    });
    upd();
    open(game, title, el('div', { style: { width: '320px' } }, hint ? el('div', { class: 'note' }, hint) : null, disp, pad, msg), () => { offKey(); resolve(false); });
  });
}

/** Настройка трёх резонаторов. */
export function resonators(game, { options, isCorrect, onSolved }) {
  return new Promise((resolve) => {
    const vals = [0, 0, 0];
    const msg = el('div', { class: 'pz-msg' });
    const dials = el('div', { class: 'row', style: { justifyContent: 'center', gap: '14px' } });
    const ctx = game.audio.ctx;
    const tone = (freqs, dur = 1.6) => {
      if (!ctx) return;
      const t = ctx.currentTime;
      for (const f of freqs) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const o2 = ctx.createOscillator();
        o2.frequency.value = f * 2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.18, t + 0.08);
        g.gain.setTargetAtTime(0, t + dur - 0.3, 0.15);
        const g2 = ctx.createGain();
        g2.gain.value = 0.25;
        o.connect(g);
        o2.connect(g2).connect(g);
        g.connect(game.audio.bus.sfx);
        o.start(t); o2.start(t);
        o.stop(t + dur + 0.5); o2.stop(t + dur + 0.5);
      }
    };
    const draw = () => {
      dials.innerHTML = '';
      vals.forEach((v, i) => {
        dials.appendChild(el('div', { class: 'dial' },
          el('div', { class: 'note' }, `ИЗЛУЧАТЕЛЬ ${i + 1}`),
          el('button', { class: 'btn', onclick: () => { vals[i] = (v + 1) % options.length; tone([options[vals[i]]], 0.8); draw(); } }, '▲'),
          el('div', { class: 'v' }, options[v] + ' Гц'),
          el('button', { class: 'btn', onclick: () => { vals[i] = (v - 1 + options.length) % options.length; tone([options[vals[i]]], 0.8); draw(); } }, '▼')));
      });
    };
    const test = el('button', { class: 'btn primary', style: { marginTop: '16px' } }, 'ПУСК ТРИАДЫ');
    test.onclick = () => {
      const f = vals.map((v) => options[v]);
      tone(f, 2.2);
      game.ai?.noise(game.player.pos, 9, 'resonator');
      if (isCorrect(f)) {
        msg.textContent = 'СТРУКТУРА: УСТОЙЧИВЫЙ ОТВЕТ. ИЗОЛЯЦИЯ СНЯТА.';
        msg.classList.add('ok');
        setTimeout(() => { game.ui.closeModal(); onSolved?.(); }, 1800);
        resolve(true);
      } else {
        msg.textContent = 'ОТВЕТ СТРУКТУРЫ: НЕТ. (ТИШИНА)';
        msg.classList.remove('ok');
      }
    };
    draw();
    open(game, 'Стенд резонаторов АР-3', el('div', {}, el('div', { class: 'note' }, 'Выставьте частоты излучателей и запустите триаду. Каждый поворот ручки воспроизводит тон.'), dials, test, msg), () => resolve(false));
  });
}

/** Восстановление аудиозаписи: переставить фрагменты в правильном порядке. */
export function audioRestore(game, { fragments, correct, speaker, onSolved }) {
  return new Promise((resolve) => {
    const order = [...fragments];
    // перемешиваем, но не оставляем в правильном порядке
    do order.sort(() => Math.random() - 0.5);
    while (order.map((f) => f.id).join() === correct.join());
    let sel = -1;
    const list = el('div');
    const msg = el('div', { class: 'pz-msg' });
    const draw = () => {
      list.innerHTML = '';
      order.forEach((f, i) => {
        const row = el('div', { class: 'frag' + (sel === i ? ' sel' : '') },
          el('span', { class: 'ts' }, f.ts),
          el('button', { class: 'btn', onclick: (e) => { e.stopPropagation(); game.dialogue.preview({ s: speaker, ch: 'rec', t: f.noisy }); } }, '▶'),
          el('span', {}, `Фрагмент ${String.fromCharCode(65 + fragments.indexOf(f))}`));
        row.onclick = () => {
          if (sel < 0) sel = i;
          else {
            [order[sel], order[i]] = [order[i], order[sel]];
            sel = -1;
            game.audio.play('uiClick', { bus: 'ui' });
          }
          draw();
        };
        list.appendChild(row);
      });
    };
    const go = el('button', { class: 'btn primary', style: { marginTop: '12px' } }, 'СОБРАТЬ ЗАПИСЬ');
    go.onclick = () => {
      if (order.map((f) => f.id).join() === correct.join()) {
        msg.textContent = 'ЗАПИСЬ ВОССТАНОВЛЕНА';
        msg.classList.add('ok');
        game.audio.play('success', { bus: 'ui' });
        setTimeout(() => { game.ui.closeModal(); onSolved?.(); }, 800);
        resolve(true);
      } else {
        msg.textContent = 'ОШИБКА СБОРКИ: НАРУШЕНА ХРОНОЛОГИЯ ФРАГМЕНТОВ';
        game.audio.play('error', { bus: 'ui' });
      }
    };
    draw();
    open(game, 'Аппаратная: восстановление записи', el('div', { style: { width: '620px' } },
      el('div', { class: 'note' }, 'Фрагменты повреждены, метки времени частично стёрты. Прослушайте каждый (▶) и расставьте по порядку: щёлкните по двум фрагментам, чтобы поменять их местами.'),
      list, go, msg), () => resolve(false));
  });
}

/** Пуск насосов в правильном порядке. */
export function pumps(game, { pumps: list, correct, onWrong, onSolved }) {
  return new Promise((resolve) => {
    const started = [];
    const msg = el('div', { class: 'pz-msg' });
    const rows = el('div');
    const draw = () => {
      rows.innerHTML = '';
      for (const p of list) {
        const on = started.includes(p.id);
        const b = el('button', { class: 'toggle' + (on ? ' on' : '') }, on ? 'РАБОТА' : 'ПУСК');
        b.disabled = on;
        b.onclick = () => {
          started.push(p.id);
          game.audio.play('lever', { bus: 'ui' });
          const k = started.length - 1;
          if (correct[k] !== p.id) {
            msg.textContent = 'КАВИТАЦИЯ! АВАРИЙНЫЙ ОСТАНОВ ВСЕХ АГРЕГАТОВ.';
            msg.classList.remove('ok');
            started.length = 0;
            onWrong?.();
          } else if (started.length === correct.length) {
            msg.textContent = 'ВСЕ АГРЕГАТЫ В РАБОТЕ. ОСУШЕНИЕ РЕЗЕРВУАРА.';
            msg.classList.add('ok');
            setTimeout(() => { game.ui.closeModal(); onSolved?.(); }, 1200);
            resolve(true);
          } else msg.textContent = `${p.name}: пуск нормальный.`;
          draw();
        };
        rows.appendChild(el('div', { class: 'pz-row' }, el('span', {}, p.name), el('span', { style: { color: '#d8a51e' } }, `противодавление ${p.pressure} бар`), b));
      }
    };
    draw();
    open(game, 'Насосная станция НС-1', el('div', {}, el('div', { class: 'note' }, 'Манометры напорного коллектора показаны рядом с каждым агрегатом.'), rows, msg), () => resolve(false));
  });
}

/** Уравнительный клапан шлюза: удерживать давление в зелёной зоне. */
export function pressureValve(game, { need = 12, onFail, onSolved }) {
  return new Promise((resolve) => {
    const cv = el('canvas', { class: 'gauge', width: 600, height: 320 });
    const msg = el('div', { class: 'pz-msg' }, 'Удерживайте ЛКМ / ПРОБЕЛ, чтобы открывать клапан. Отпустите — давление падает.');
    const prog = el('div', { class: 'meter' }, el('i'));
    let p = 0.2, v = 0, inGreen = 0, out = 0, holding = false, done = false, raf = 0, last = performance.now(), drift = 0, driftT = 0;
    const down = (e) => { if (e.type === 'keydown' && e.code !== 'Space') return; holding = true; e.preventDefault?.(); };
    const up = (e) => { if (e.type === 'keyup' && e.code !== 'Space') return; holding = false; };
    cv.addEventListener('mousedown', down);
    window.addEventListener('mouseup', up);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    const g = cv.getContext('2d');
    const hiss = game.audio.loop('loop_water', { bus: 'sfx', volume: 0 });
    const lo = 0.45, hi = 0.7;
    const stop = () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('mousedown', down);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      hiss?.stop();
    };
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      driftT -= dt;
      if (driftT <= 0) { driftT = rand(0.6, 1.6); drift = rand(-0.35, 0.35); }
      v += ((holding ? 0.55 : -0.45) + drift) * dt;
      v *= 0.96;
      p = clamp(p + v * dt * 1.6, 0, 1);
      hiss?.setVolume(p * 0.5, 0.05);
      if (p >= lo && p <= hi) { inGreen += dt; out = 0; } else if (inGreen > 0) out += dt;
      if (out > 2) {
        inGreen = 0;
        out = 0;
        msg.textContent = 'АВАРИЙНОЕ ЗАКРЫТИЕ. Цикл сброшен.';
        game.audio.play('breaker');
        onFail?.();
        p = 0.2;
        v = 0;
      }
      prog.firstChild.style.width = clamp(inGreen / need, 0, 1) * 100 + '%';
      // рисуем манометр
      g.clearRect(0, 0, 600, 320);
      g.lineWidth = 26;
      const arc = (a, b, c) => { g.strokeStyle = c; g.beginPath(); g.arc(300, 290, 230, Math.PI + a * Math.PI, Math.PI + b * Math.PI); g.stroke(); };
      arc(0, lo, '#5a2420'); arc(lo, hi, '#2c6a48'); arc(hi, 1, '#5a2420');
      const ang = Math.PI + p * Math.PI;
      g.strokeStyle = '#e8e1d0';
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(300, 290); g.lineTo(300 + Math.cos(ang) * 210, 290 + Math.sin(ang) * 210); g.stroke();
      g.fillStyle = '#9fd3c7'; g.font = '26px Consolas'; g.fillText((p * 8).toFixed(1) + ' бар', 240, 250);
      if (inGreen >= need && !done) {
        done = true;
        msg.textContent = 'ДАВЛЕНИЕ ВЫРОВНЕНО. ШЛЮЗ ОТКРЫВАЕТСЯ.';
        msg.classList.add('ok');
        stop();
        setTimeout(() => { game.ui.closeModal(); onSolved?.(); }, 900);
        resolve(true);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    open(game, 'Уравнительный клапан ШЛ-2', el('div', { style: { width: '620px' } }, cv, prog, msg), () => { stop(); if (!done) resolve(false); });
  });
}

/** Верификация сообщений: отметить подлинные. */
export function verification(game, { messages, onSolved, onFail }) {
  return new Promise((resolve) => {
    const marks = {};
    const list = el('div');
    const msg = el('div', { class: 'pz-msg' });
    const draw = () => {
      list.innerHTML = '';
      messages.forEach((m, i) => {
        const real = el('button', { class: 'toggle' + (marks[m.id] === true ? ' on' : '') }, 'ПОДЛИН.');
        const fake = el('button', { class: 'toggle' + (marks[m.id] === false ? ' on' : ''), style: { width: '90px' } }, 'ПОДДЕЛКА');
        real.onclick = () => { marks[m.id] = true; draw(); };
        fake.onclick = () => { marks[m.id] = false; draw(); };
        list.appendChild(el('div', { class: 'vmsg' },
          el('div', { class: 'vt' }, `#${i + 1}  «${m.text}»`),
          el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => game.dialogue.preview({ s: m.real ? 'elena' : 'echo', ch: 'radio', t: m.text.replace(/\[[^\]]*\]/g, '…') }) }, '▶ прослушать'), real, fake)));
      });
    };
    const go = el('button', { class: 'btn primary', style: { marginTop: '10px' } }, 'ОТПРАВИТЬ РАЗМЕТКУ');
    go.onclick = () => {
      if (messages.some((m) => marks[m.id] === undefined)) {
        msg.textContent = 'Разметьте все сообщения.';
        return;
      }
      if (messages.every((m) => marks[m.id] === m.real)) {
        msg.textContent = 'РАЗМЕТКА ПРИНЯТА.';
        msg.classList.add('ok');
        setTimeout(() => { game.ui.closeModal(); onSolved?.(); }, 900);
        resolve(true);
      } else {
        msg.textContent = 'РАЗМЕТКА ОТКЛОНЕНА.';
        game.audio.play('error', { bus: 'ui' });
        onFail?.();
      }
    };
    draw();
    open(game, 'Верификация сообщений оператора', el('div', { style: { width: '720px' } }, el('div', { class: 'note' }, 'Отметьте каждое сообщение как подлинное или поддельное.'), list, go, msg), () => resolve(false));
  });
}

/** Финальный пульт: выбор концовки. options: [{id, label, desc, enabled}] */
export function finalConsole(game, options) {
  return new Promise((resolve) => {
    const list = el('div', { style: { width: '680px' } });
    for (const o of options) {
      const b = el('div', { class: 'slot' + (o.enabled ? '' : ' bad'), onclick: () => { if (!o.enabled) return; resolve(o.id); game.ui.closeModal(); } },
        el('div', {}, o.label, el('div', { class: 'meta' }, o.desc)));
      list.appendChild(b);
    }
    open(game, 'ЦЕНТРАЛЬНЫЙ ПУЛЬТ ЯДРА', list, () => resolve(null));
  });
}

/** Текст терминала (просмотр записей, журналов). */
export function terminalText(game, title, text) {
  return new Promise((resolve) => {
    open(game, title, el('pre', { style: { whiteSpace: 'pre-wrap', width: '640px', color: '#8fe0c8', fontFamily: 'Consolas, monospace', fontSize: '15px', lineHeight: '1.5' } }, text), () => resolve());
  });
}
