@echo off
setlocal
set "PORT=%1"
if "%PORT%"=="" set "PORT=9494"
start "" "http://127.0.0.1:%PORT%/"
