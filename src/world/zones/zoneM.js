// Фон главного меню: тёмный технический тоннель, вдалеке — источник света.
export default {
  id: 'M',
  name: 'Главное меню',
  origin: [0, 500, 0],
  style: { wall: 'concrete', floor: 'concreteFloor', ceil: 3.2, pipes: true, cables: true, baseboard: 'metalDark', ribs: true, puddles: true, acoustic: 'tunnel', streaks: true },
  env: { fog: 0x040506, fogDensity: 0.05, ambience: 'menu', music: 'explore', envIntensity: 0.15 },
  map: [
    '#####',
    ...Array.from({ length: 40 }, () => '#...#'),
    '#####'
  ],
  build(b) {
    b.anchor('menu_cam', b.cellCenter(2, 1, 1.6));
    for (let r = 3; r < 40; r += 6) b.light({ c: 2, r, type: 'cage', color: 0xcfe0ff, intensity: r > 30 ? 9 : 2.5, range: 8, state: r === 39 ? 'flicker' : r % 12 === 3 ? 'dying' : 'on' });
    b.light({ c: 1, r: 20, side: 'w', type: 'emergency', color: 0xff2a18, intensity: 2, range: 5, state: 'pulse', y: 2.2 });
    b.sign(1, 8, 'w', ['B-07', 'ТЕХНИЧЕСКИЙ ТОННЕЛЬ'], 'section', { w: 0.8, h: 0.4 });
    b.sign(3, 22, 'e', ['ВНИМАНИЕ', 'НЕ ВКЛЮЧАТЬ ОСНОВНОЙ СВЕТ'], 'warning', { w: 1.0, h: 0.5 });
    b.prop('crate', 1, 14, { fx: 0.3 });
    b.prop('barrel', 3, 27, { fx: 0.7 });
    b.prop('debris', 2, 33, { args: [5, 1, 8] });
  }
};
