// Четыре концовки: у каждой своя постановка, звук, диалог, финальный кадр и титры.
import * as THREE from 'three';

export function installEndings(game) {
  const S = game.story;
  const freeze = (g, on) => {
    g.player.frozen = on;
    g.ai.configure({ enabled: !on });
    if (on) g.ai.toDormant(true);
  };
  const shake = (g, sec, amt = 0.3) => {
    const t0 = performance.now();
    const id = setInterval(() => {
      g.player.addTrauma(amt);
      if (performance.now() - t0 > sec * 1000) clearInterval(id);
    }, 120);
  };

  S.endings = {
    // А — эвакуация: капсула поднимается; исход зависит от верификации
    async A(g) {
      freeze(g, true);
      g.audio.music.setMood('finale', 2);
      g.audio.play('door_heavy');
      await S.wait(2.5);
      g.audio.play('powerUp', { volume: 1 });
      const ride = g.audio.loop('loop_train', { volume: 0.7 });
      shake(g, 6, 0.25);
      await S.fade(0.85, 3);
      await g.dialogue.play('end_a_good');
      ride?.stop();
      g.audio.play('stinger');
      await S.fade(1, 1);
      g.ui.endingText('ЭВАКУАЦИЯ\n\nКапсула достигла поверхности.\nВоронцов А.С. — состояние стабильное.\nГолосовой анализ: совпадение двух профилей.', true);
      await S.wait(6);
    },
    async A2(g) {
      freeze(g, true);
      g.audio.play('door_heavy');
      await S.wait(2);
      g.audio.play('powerUp');
      const ride = g.audio.loop('loop_train', { volume: 0.7 });
      shake(g, 3, 0.25);
      await S.wait(3);
      ride?.stop();
      g.flashlight.on = false;
      g.lighting.blackout(g.player.pos, 50, 30);
      await g.dialogue.play('end_a_bad', { anchors: { near: g.player.pos.clone().setY(g.player.pos.y + 3) } });
      S.scare({ dur: 0.8 });
      await S.fade(1, 0.6);
      g.ui.endingText('ЭВАКУАЦИЯ\n\nКапсула остановилась на глубине 1 040 метров.\nСигнал маяка: три удара, пауза, три удара.', true);
      await S.wait(6);
    },
    // Б — изоляция: ядро запечатано, Алексей остаётся
    async B(g) {
      freeze(g, true);
      g.audio.play('loop_alarm');
      const alarm = g.audio.loop('loop_alarm', { volume: 0.4 });
      for (const f of g.lighting.fixtures) f.state = 'pulse';
      for (const d of g.streaming.get('I')?.doors || []) d.close('script');
      shake(g, 4, 0.2);
      await g.dialogue.play('end_b', { anchors: { near: g.player.pos.clone().add(new THREE.Vector3(3, 1, 0)) } });
      alarm?.stop();
      g.audio.music.setMood('calm', 4);
      await S.fade(1, 4);
      g.ui.endingText('ИЗОЛЯЦИЯ\n\nNADIR-9 запечатан. Нижние ярусы затоплены.\nАварийный маяк передаёт одно слово:\nТИХО.', true);
      await S.wait(7);
    },
    // В — передача: данные ушли наверх, но что именно было отправлено?
    async C(g) {
      freeze(g, true);
      g.audio.play('radioOn');
      g.ui.notify('Передача массива…', 4);
      const fx = g.scene.fx.state;
      for (let i = 0; i <= 10; i++) {
        fx.distort = i / 10;
        await S.wait(0.4);
      }
      await g.dialogue.play('end_c');
      g.audio.play('stinger');
      await S.fade(1, 1.5);
      g.ui.endingText('ПЕРЕДАЧА\n\nСигнал принят. Его расшифровывают до сих пор.\nВ каждом фрагменте — голоса. Ваш тоже.', true);
      await S.wait(6);
    },
    // Г — источник (секретная): Алексей входит в структуру и становится предупреждением
    async D(g) {
      freeze(g, true);
      g.audio.music.setMood('revelation', 3);
      await g.dialogue.play('end_d').catch(() => {});
      await S.fade(1, 3);
      // возвращение к началу: кабина лифта
      const car = g.streaming.anchor('replica_car') || g.streaming.anchor('spawn_I');
      g.player.spawn(car.clone().setY(car.y + 0.05), Math.PI);
      g.flashlight.on = false;
      await S.wait(1);
      await S.fade(0, 3);
      g.audio.play('staticBurst', { bus: 'dialogue' });
      await S.wait(3);
      await S.fade(1, 3);
      g.ui.endingText('ИСТОЧНИК\n\nСпасательная группа 3. Сутки 21.\nГрузовой лифт Л-1. Интерком оживает.\n\n«...если ты меня слышишь, не включай основное освещение».', true);
      await S.wait(8);
    }
  };
  // Обход «Начать с главы» не нужен: концовки вызываются из пульта ядра.
  S.calls.dummyEnding = () => {};
}
