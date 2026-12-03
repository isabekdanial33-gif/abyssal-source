# Публикация ABYSSAL в Steam — пошагово

Что уже готово в проекте:
- Настольная сборка на Electron (`release/ABYSSAL-win32-x64/ABYSSAL.exe`), иконка, полноэкранный режим, кнопка «Выход».
- Интеграция **Steamworks** (`steamworks.js`, MIT): достижения и оверлей Steam. Если Steam не запущен — игра работает без него.
- Сохранения и настройки пишутся **файлами** в `%APPDATA%\abyssal-below-the-silence\saves\` — удобно для Steam Cloud.
- 15 достижений: `achievements.csv` (API-имена совпадают с кодом).
- Капсулы и скриншоты нужных размеров: `store/` (снято автоматически режимом `ABYSSAL.exe --capture`).
- Тексты страницы, теги, системные требования: `store_page.md`.
- Конфиги загрузки SteamPipe: `scripts/app_build.vdf`, `scripts/depot_build_win.vdf`, `scripts/upload.bat`.

Что можете сделать только вы (нужны ваш аккаунт и оплата):
1. Зарегистрироваться в Steamworks (partner.steamgames.com) и оплатить Steam Direct ($100) — получите **App ID** и **Depot ID**.
2. Вписать их вместо `APP_ID_HERE` / `DEPOT_ID_HERE` в `scripts/*.vdf`.
3. Для теста с запущенным Steam положить `steam_appid.txt` с App ID рядом с `ABYSSAL.exe` (в депо не загружается — исключён в конфиге).
4. В Steamworks → Achievements создать достижения из `achievements.csv` (иконки 256×256 можно сделать из скриншотов).
5. Steam Cloud → Auto-Cloud: Root `WinAppDataRoaming`, Subdirectory `abyssal-below-the-silence/saves`, Pattern `*.json`.
6. Installation → General: Launch option `ABYSSAL.exe`, ОС Windows 64-bit.
7. Загрузить сборку: SteamCMD из Steamworks SDK → `scripts/upload.bat`.
8. Заполнить страницу магазина из `store_page.md`, загрузить изображения из `store/`, отправить на проверку.

Пересборка exe после изменений:
```
npm run build
node tools/package.cjs 1.0.3
```
