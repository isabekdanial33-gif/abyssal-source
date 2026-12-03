// Помощник для построения больших карт: прямоугольники вместо ручного ASCII.
export function canvas(cols, rows, fill = '#', lfill = '0') {
  const m = Array.from({ length: rows }, () => Array(cols).fill(fill));
  const l = Array.from({ length: rows }, () => Array(cols).fill(lfill));
  const api = {
    /** Заполнить прямоугольник [c0..c1]×[r0..r1] символом ch и уровнем lv. */
    rect(ch, c0, r0, c1, r1, lv) {
      for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++)
        for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) {
          if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
          m[r][c] = ch;
          if (lv != null) l[r][c] = lv;
        }
      return api;
    },
    cell(ch, c, r, lv) {
      return api.rect(ch, c, r, c, r, lv);
    },
    level(lv, c0, r0, c1, r1) {
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) l[r][c] = lv;
      return api;
    },
    get map() {
      return m.map((row) => row.join(''));
    },
    get levels() {
      return l.map((row) => row.join(''));
    }
  };
  return api;
}
