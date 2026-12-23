#!/usr/bin/env bash
# Cut the two fonts of the festival and solar-term verse down to the characters it uses.
# Needs fonttools and brotli (pip install fonttools brotli). Usage: verse-fonts.sh <Ma Shan Zheng .ttf> <LXGW WenKai Medium .ttf>
#   https://github.com/google/fonts/tree/main/ofl/mashanzheng   https://github.com/lxgw/LxgwWenKai/releases (v1.510)
set -euo pipefail
brush=$(realpath "$1"); kai=$(realpath "$2"); cd "$(dirname "$0")"
node --import tsx --input-type=module - <<'JS'
import { writeFileSync } from 'node:fs';
import { FESTIVALS, NEW_YEAR_EVE } from '../src/festivals.ts';
import { POEMS } from '../src/poems.ts';
import { SOLAR_TERMS } from '../src/solar-terms.ts';
const unique = (s) => [...new Set(s)].sort().join('');
const names = [...SOLAR_TERMS, ...FESTIVALS, NEW_YEAR_EVE].map((d) => d.name).join('');
writeFileSync('verse-glyphs.json', JSON.stringify({ brush: unique(names), kai: unique(names + '又逢《》' + Object.values(POEMS).flat(2).join('')) }, null, 1) + '\n');
JS
cut() { python3 -m fontTools.subset "$1" --text="$(node -p "require('./verse-glyphs.json').$2")" --layout-features='vert,vrt2' --flavor=woff2 --output-file="../public/fonts/verse-$2.woff2"; }
cut "$brush" brush; cut "$kai" kai
