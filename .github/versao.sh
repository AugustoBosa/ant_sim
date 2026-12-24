#!/bin/sh
# Põe ?v=<versão> em todo CSS, JS e WASM do site. O Pages guarda cada arquivo 10 min no cache;
# sem isto, logo após um deploy o navegador mistura arquivos novos com antigos e a página quebra.
# Uso: versao.sh <pasta do site> <versão>
set -e
sed -i -E "s/(href|src)=\"([A-Za-z0-9_-]+\.(css|js))\"/\1=\"\2?v=$2\"/g" "$1"/*.html
sed -i -E "s/(from |import |import\()'(\.\/[^'?]+\.js)'/\1'\2?v=$2'/g" "$1"/*.js "$1"/i18n/*.js
sed -i "s/'ant_sim_bg\.wasm'/'ant_sim_bg.wasm?v=$2'/" "$1/pkg/ant_sim.js"
# Falha o deploy se sobrar alguma referência sem versão.
if grep -nE "(href|src)=\"[A-Za-z0-9_-]+\.(css|js)\"" "$1"/*.html ||
   grep -nE "(from |import |import\()['\"]\./[^'\"?]+\.js['\"]" "$1"/*.js "$1"/i18n/*.js; then exit 1; fi
grep -q "ant_sim_bg.wasm?v=$2" "$1/pkg/ant_sim.js"
