@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Criando o KioThumb-EX.exe

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo Nao encontrei o Python. Instale em https://www.python.org/downloads/
  pause
  exit /b 1
)

echo [1/2] Instalando bibliotecas...
%PY% -m pip install -r requirements.txt pyinstaller
if errorlevel 1 ( echo Falhou ao instalar. & pause & exit /b 1 )

echo [2/2] Criando o programa ^(pode levar alguns minutos^)...
%PY% -m PyInstaller --noconfirm --clean --onefile --windowed ^
  --name KioThumb-EX ^
  --icon "kiothumb\icon.ico" ^
  --add-data "kiothumb\web;kiothumb\web" ^
  --add-data "kiothumb\fonts;kiothumb\fonts" ^
  KioThumb-EX.py
if errorlevel 1 ( echo Falhou ao criar o programa. & pause & exit /b 1 )

echo.
echo Pronto! O programa esta em:  dist\KioThumb-EX.exe
explorer dist
pause
