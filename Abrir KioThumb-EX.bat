@echo off
chcp 65001 >nul
cd /d "%~dp0"
title KioThumb-EX

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo Nao encontrei o Python neste computador.
  echo Instale em https://www.python.org/downloads/ e marque "Add Python to PATH".
  echo.
  pause
  exit /b 1
)

%PY% -c "import PIL, numpy, cv2" >nul 2>nul
if errorlevel 1 (
  echo Instalando as bibliotecas necessarias ^(so na primeira vez^)...
  %PY% -m pip install -r requirements.txt
  if errorlevel 1 (
    echo.
    echo Nao consegui instalar. Copie a mensagem acima e me envie.
    pause
    exit /b 1
  )
)

%PY% KioThumb-EX.py %*
if errorlevel 1 (
  echo.
  echo O programa fechou com erro. Copie a mensagem acima e me envie.
  pause
)
