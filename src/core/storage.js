// Хранилище: в настольной версии — файлы в папке пользователя (совместимо со Steam Cloud),
// в браузере — localStorage. Ошибки доступа не роняют игру.
const nat = typeof window !== 'undefined' ? window.native?.store : null;
export const storage = {
  get(key) {
    try {
      return nat ? nat.get(key) : localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, val) {
    try {
      if (nat) return nat.set(key, val);
      localStorage.setItem(key, val);
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      if (nat) nat.del(key);
      else localStorage.removeItem(key);
    } catch {
      /* недоступно */
    }
  }
};
export const isDesktop = typeof window !== 'undefined' && !!window.native;
