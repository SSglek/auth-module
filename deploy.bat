@echo off
chcp 65001 > nul
echo ====================================================
echo   Автоматичне розгортання Auth-модуля (ІПЗ-41)
echo ====================================================

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js не знайдено! Встановіть Node.js v20 LTS та повторіть спробу.
    pause
    exit /b 1
)

if not exist ".env" (
    echo [INFO] Створення конфігураційного файлу .env з шаблону .env.example...
    copy ".env.example" ".env" > nul
)

echo [INFO] Встановлення залежностей з фіксацією версій...
call npm install
if %errorlevel% neq 0 (
    echo [ERROR] Помилка під час встановлення залежностей!
    pause
    exit /b 1
)

echo [INFO] Запуск сервера Auth-модуля...
call npm start
pause
