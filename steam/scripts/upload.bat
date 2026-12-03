@echo off
rem Загрузка сборки в Steam. Нужен SteamCMD (steamworks sdk\tools\ContentBuilder\builder\steamcmd.exe).
rem Перед запуском: замените APP_ID_HERE / DEPOT_ID_HERE в app_build.vdf и depot_build_win.vdf.
set STEAMCMD=C:\steamworks_sdk\tools\ContentBuilder\builder\steamcmd.exe
set /p LOGIN=Steam логин партнёра: 
"%STEAMCMD%" +login %LOGIN% +run_app_build "%~dp0app_build.vdf" +quit
pause
