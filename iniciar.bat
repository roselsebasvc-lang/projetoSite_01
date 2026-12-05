@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if not errorlevel 1 (
    py -3 iniciar.py
    goto fim
)

where python >nul 2>nul
if errorlevel 1 (
    echo ERRO: Python 3 nao foi encontrado.
    echo Instale Python 3.10 ou superior em https://www.python.org/downloads/
    echo Durante a instalacao, marque "Add Python to PATH".
    pause
    exit /b 1
)

python iniciar.py

:fim
if errorlevel 1 (
    echo.
    echo O sistema foi encerrado com erro. Leia a mensagem acima.
    pause
)
exit /b %errorlevel%
