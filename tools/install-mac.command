#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mods="${1:-$HOME/Library/Application Support/Steam/steamapps/common/Startup Company/electron/StartupCompany.app/Contents/Resources/app/mods}"
if [ ! -d "$mods" ] || [ ! -f "$mods/../dest/game.min.js" ]; then
  echo "Pass the game's mods folder as the first argument."
  exit 1
fi
mkdir "$mods/FastOffice"
cp FastOffice/{start.js,locale.js,graphics.js,support.js,trace.js,office.js,simulation.js,layout.js,core.js,mod.json,thumbnail.png} "$mods/FastOffice/"
echo "Installed. Enable Fast Office under Mods, restart the game, then load a save."
