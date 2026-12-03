// Окружение по зонам: туман, цветокоррекция, фоновые звуковые слои, акустика помещения,
// случайные (но контекстные) события окружения, базовое музыкальное настроение.
// Дополнительные звуки окружения по типу места (добавляются к событиям зоны).
const EXTRA = {
  any: [
    { sound: 'ventRattle', w: 1.2, min: 5, max: 14, up: 2.5, caption: 'Дребезжит вентиляционная решётка' },
    { sound: 'wallScratch', w: 0.8, min: 4, max: 9, volume: 0.45, caption: 'Царапанье внутри стены' },
    { sound: 'doorSlam', w: 0.6, min: 25, max: 45, volume: 0.7, caption: 'Где-то далеко хлопнула дверь' },
    { sound: 'runningSteps', w: 0.5, min: 18, max: 32, volume: 0.55, caption: 'Кто-то пробежал вдалеке', ch: 2 },
    { sound: 'whisper', w: 0.35, min: 4, max: 8, volume: 0.35, caption: 'Шёпот. Слов не разобрать', ch: 2 },
    { sound: 'distantWail', w: 0.3, min: 30, max: 50, volume: 0.5, caption: 'Далёкий протяжный вой', ch: 3 }
  ],
  tunnels: [{ sound: 'deepGroan', w: 0.7, min: 20, max: 40, caption: 'Тоннель стонет под давлением' }, { sound: 'bottleRoll', w: 0.5, min: 8, max: 16, caption: 'Где-то катится бутылка' }],
  residential: [{ sound: 'musicBox', w: 0.5, min: 10, max: 18, volume: 0.35, caption: 'Где-то играет заводная шкатулка' }, { sound: 'bottleRoll', w: 0.6, min: 6, max: 14, caption: 'Где-то катится бутылка' }],
  labs: [{ sound: 'chainRattle', w: 0.6, min: 8, max: 18, caption: 'Звякнули цепи' }],
  hydro: [{ sound: 'deepGroan', w: 1.2, min: 20, max: 45, caption: 'Стонут перегруженные конструкции' }, { sound: 'chainRattle', w: 0.6, min: 10, max: 24, caption: 'Звякнули цепи' }],
  cave: [{ sound: 'deepGroan', w: 1.4, min: 25, max: 60, caption: 'Порода стонет' }, { sound: 'distantWail', w: 0.5, min: 30, max: 60, volume: 0.45, caption: 'Далёкий вой из глубины' }],
  archive: [{ sound: 'musicBox', w: 0.4, min: 8, max: 16, volume: 0.3, caption: 'Шкатулка играет сама' }, { sound: 'wallScratch', w: 0.8, min: 4, max: 9, volume: 0.45, caption: 'Царапанье за стеллажами' }],
  core: [{ sound: 'deepGroan', w: 1, min: 15, max: 35, caption: 'Глубокий стон' }, { sound: 'whisper', w: 0.8, min: 3, max: 7, volume: 0.4, caption: 'Шёпот со всех сторон' }],
  elevator: []
};

export class EnvironmentDirector {
  constructor(game) {
    this.game = game;
    this.zone = null;
    this._t = 0;
    game.events.on('zone:enter', (z) => this.enterZone(z));
  }

  enterZone(z) {
    this.zone = z;
    const env = z.def.env || {};
    const g = this.game;
    g.scene.setFog(env.fog ?? 0x050607, env.fogDensity ?? 0.06);
    g.scene.scene.environmentIntensity = env.envIntensity ?? 0.2;
    g.lighting.hemi.intensity = env.ambient ?? 0.05;
    g.lighting.hemi.color.setHex(env.hemiColor ?? 0x9fb0c0);
    g.scene.fx.setGrade({ tint: env.tint || [1, 1, 1], saturation: env.saturation ?? 0.85, contrast: env.contrast ?? 1.05 });
    g.audio.setAmbience(env.ambience || 'tunnels');
    const ch = g.story?.chapter ?? 1;
    const extra = [...EXTRA.any, ...(EXTRA[env.ambience] || [])].filter((e) => !e.ch || ch >= e.ch);
    g.audio.setAmbientEvents(env.ambience === 'elevator' ? env.events || [] : [...(env.events || []), ...extra]);
    if (env.music && !g.story?.musicLock) g.audio.music?.setMood(env.music, 6);
    g.ai.setZone(z);
    g.minions?.setZone(z);
    g.ui.zoneTitle?.(z.def.name);
  }

  update(dt) {
    this._t -= dt;
    if (this._t > 0) return;
    this._t = 0.25;
    const g = this.game;
    const c = g.streaming.cellAt(g.player.pos);
    if (c) {
      g.audio.setAcoustic(c.cell.acoustic || 'room');
      g.ui.revealMap(c.zone.id, c.cell.c, c.cell.r);
    }
  }
}
