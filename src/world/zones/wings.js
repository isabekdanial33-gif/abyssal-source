// Новые крылья комплекса — по одному большому крылу на главу (генерируются wingGen.js).
import { makeWing } from './wingGen.js';
import B from './zoneB.js';
import C from './zoneC.js';
import D from './zoneD.js';
import F from './zoneF.js';
import I from './zoneI.js';

export const B2 = makeWing({
  id: 'B2', name: 'Склады секции B', title: 'СКЛАДЫ СЕКЦИИ B', prefix: 'Б-', phrase: '«Пайки — по описи. Батареи — под роспись». Описи никто не вёл уже неделю.',
  seed: 1201, W: 38, H: 32, hall: 'storage', entry: { side: 'n', at: 28 },
  rooms: [['storage', 4], ['maint', 2], ['office', 1], ['kitchen', 0.6]],
  style: { ...B.style }, env: { ...B.env },
  docs: ['b2_inventory', 'b2_tarasov', 'b2_rota'], loot: { battery: 2, medkit: 1, pipe: 2 }, scares: 3,
  whispers: ['Тарасов, открой…', 'Это я, Ковалёв. Открой.', 'Сколько сегодня суток?.. Щёлк.']
});

export const C2 = makeWing({
  id: 'C2', name: 'Жилой блок — восточное крыло', title: 'ВОСТОЧНОЕ КРЫЛО · КАРАНТИН', prefix: 'В-', phrase: 'Карантин с девятых суток. На стук не отвечать.',
  seed: 2207, W: 40, H: 30, hall: 'kitchen', entry: { side: 'w', at: 10 },
  rooms: [['dorm', 4], ['kitchen', 1], ['medical', 1.5], ['office', 1], ['storage', 1]],
  style: { ...C.style }, env: { ...C.env }, lightColor: 0xffe2c0, corridorLight: 'shade',
  docs: ['c2_kids', 'c2_quarantine', 'c2_diary'], loot: { battery: 2, medkit: 2, pipe: 1 }, scares: 4,
  graffiti: ['НЕ ОТКРЫВАЙ НА СТУК', 'ПАПА НЕ ОБОРАЧИВАЙСЯ', 'КАРАНТИН', 'ВОДА ТОЛЬКО ИЗ БУТЫЛОК', 'ОНИ В ВЕНТИЛЯЦИИ'],
  whispers: ['Мама? Мамочка, открой…', 'Лисицына, это комендант. Выходите.', 'Папа, я тут!']
});

export const D2 = makeWing({
  id: 'D2', name: 'Лабораторный корпус «Б»', title: 'ЛАБОРАТОРНЫЙ КОРПУС «Б»', prefix: 'Л-', phrase: '«Каждый эксперимент — урок. Мы учим её говорить». — Т.А. Миронова',
  seed: 3301, W: 38, H: 30, hall: 'lab', entry: { side: 'w', at: 8 },
  rooms: [['lab', 4], ['office', 1.5], ['medical', 1], ['archive', 1], ['storage', 1]],
  style: { ...D.style }, env: { ...D.env }, lightColor: 0xe8f0ff, corridorLight: 'panel',
  docs: ['d2_sample', 'd2_mironova'], loot: { battery: 2, medkit: 1, pipe: 1 }, scares: 4,
  graffiti: ['55 ГЦ', 'НЕ ПОДАВАЙТЕ ТОН', 'ОНА УЧИТСЯ', 'СЧИТАЙ ВСЛУХ'],
  whispers: ['Пятьдесят пять… пятьдесят пять…', 'Таня, выключи генератор.', 'Повтори за мной.']
});

export const E2 = makeWing({
  id: 'E2', name: 'Депо и мастерские', title: 'ДЕПО «ГЛУБИННАЯ» · МАСТЕРСКИЕ', prefix: 'М-', phrase: 'Мотовоз вернулся пустым. На стекле изнутри — следы длинных ладоней.',
  seed: 4409, W: 40, H: 30, hall: 'maint', entry: { side: 'e', at: 10 },
  rooms: [['maint', 3], ['storage', 3], ['office', 1]],
  style: { wall: 'concreteDark', floor: 'concreteFloor', ceil: 4.2, ceilMat: 'concreteDark', pipes: true, cables: true, ribs: true, streaks: true, puddles: true, acoustic: 'tunnel', debris: true, beams: 'x', extinguishers: true },
  env: { fog: 0x060706, fogDensity: 0.05, ambience: 'tunnels', music: 'tension', ambient: 0.035, tint: [1.0, 0.98, 0.95],
    events: [{ sound: 'pipeKnock', w: 2 }, { sound: 'creak', w: 2, caption: 'Скрежет металла в депо' }, { sound: 'knock3', w: 1, caption: 'Три удара в ворота' }] },
  corridorLight: 'cage', lockers: 5,
  docs: ['e2_depot', 'e2_mechanic'], loot: { battery: 2, medkit: 1, axe: true, pipe: 2 }, scares: 4,
  graffiti: ['ВОРОТА НЕ ОТКРЫВАТЬ', 'ТОПОР — НА ЩИТЕ', 'БЕЙ В ГОЛОВУ', 'ТРИ УДАРА — НЕ МЫ']
});

export const F2 = makeWing({
  id: 'F2', name: 'Насосная станция №2', title: 'НАСОСНАЯ СТАНЦИЯ №2', prefix: 'Н-', phrase: 'Техническую воду НЕ ПИТЬ. Кто пил — слышит голоса в шуме воды.',
  seed: 5503, W: 36, H: 28, hall: 'maint', entry: { side: 's', at: 14 },
  rooms: [['maint', 4], ['storage', 1], ['office', 1]], water: true,
  style: { ...F.style }, env: { ...F.env, fogDensity: 0.03 }, lightColor: 0xcfe6ee, corridorLight: 'cage',
  docs: ['f2_pump', 'f2_galiev'], loot: { battery: 2, medkit: 1, pipe: 1 }, scares: 3,
  graffiti: ['НЕ ПИТЬ', 'ВОДА ГОВОРИТ', 'Р-4 МУТНЫЙ'],
  whispers: ['Галиев… сынок…', 'Попей. Попей водички.', 'Здесь тепло. Иди сюда.']
});

export const I2 = makeWing({
  id: 'I2', name: 'Нижние ярусы ядра', title: 'ЯДРО · НИЖНИЕ ЯРУСЫ', prefix: 'Я-', phrase: 'Стены здесь тёплые. И дышат.',
  seed: 6607, W: 40, H: 32, hall: 'flesh', entry: { side: 'w', at: 12 },
  rooms: [['flesh', 3], ['lab', 1], ['dorm', 1]],
  style: { ...I.style }, env: { ...I.env }, lightColor: 0xffb0a0, corridorLight: 'cage', lockers: 3,
  docs: ['i2_wall', 'i2_sokolov'], loot: { battery: 2, medkit: 2, pipe: 1 }, scares: 5,
  graffiti: ['Я ВОРОНЦОВ', 'ЧЕТЫРНАДЦАТЬ', 'НАЗОВИ ЧИСЛО', 'НЕ ОТВЕЧАЙ'],
  whispers: ['Алексей. Алексей. Алексей.', 'Ты уже был здесь.', 'Сколько суток, Алёша? …щёлк.']
});

export const WINGS = { B2, C2, D2, E2, F2, I2 };
