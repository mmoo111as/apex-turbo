@echo off
chcp 65001 >nul
title Apex Turbo - Local Server
cd /d "%~dp0"
echo Starting Apex Turbo on http://127.0.0.1:8767/ ...
start "" "http://127.0.0.1:8767/?v=fresh"
python serve.py
pause
