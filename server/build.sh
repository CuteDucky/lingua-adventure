#!/bin/sh
# Сборка программы ведущего. Результат — в server/dist/. Нужен Go: https://go.dev
set -e
cd "$(dirname "$0")"
rm -rf site dist && mkdir -p site dist
cp -r ../index.html ../quiz.html ../version.json ../styles.css ../src ../vendor ../content site/
build(){ GOOS=$1 GOARCH=$2 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "dist/$3" . ; }
build windows amd64 LinguaMansion.exe
if [ "$1" = "all" ]; then build darwin arm64 LinguaMansion-mac-arm; build darwin amd64 LinguaMansion-mac-intel; fi
[ "$(uname)" = "Linux" ] && build linux amd64 LinguaMansion-linux
ls -la dist
