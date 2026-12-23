// TTC 수련앱(/ttc/) 아사나 데이터 빌드 — 옐리노트 index.html 의 664종 POSES · SPRITE_TILE 을 읽기 전용으로 복사한다.
// 실행: node scripts/build-ttc-poses.mjs   (저장소 루트에서)
// 결과: ttc/poses-data.js  (window.TTC_POSES · window.TTC_TILE · window.TTC_SPRITE)
//   · index.html 은 건드리지 않는다. 아사나가 늘거나 바뀌면 이 스크립트를 다시 돌리면 된다.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function sliceBlock(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  if (start === -1) throw new Error('not found: ' + startMarker);
  const end = html.indexOf(endMarker, start);
  if (end === -1) throw new Error('end not found: ' + endMarker);
  return html.slice(start + startMarker.length, end + endMarker.length);
}

const posesSrc = sliceBlock('const POSES = ', '];');
const POSES = vm.runInNewContext(posesSrc);
const tileSrc = sliceBlock('const SPRITE_TILE = ', '};').replace(/;\s*$/, '');
const TILE = vm.runInNewContext('(' + tileSrc + ')');

const SPRITE_SRC = {
  seated: '/assets/sheet-seated.jpg',
  standing: '/assets/sheet-standing.jpg',
  core: '/assets/sheet-core.jpg',
  fold: '/assets/sheet-fold.jpg',
  backbend: '/assets/sheet-backbend.jpg',
  hips: '/assets/sheet-hips.jpg'
};
const COLS = 5;
const SPRITE = {};
for (const key of Object.keys(SPRITE_SRC)) {
  const count = POSES.filter((p) => p.cat === key).length;
  SPRITE[key] = { src: SPRITE_SRC[key], cols: COLS, rows: Math.max(1, Math.ceil(count / COLS)) };
}

const cleanPoses = POSES.map((p) => ({
  id: p.id, name: p.name, sanskrit: p.sanskrit || '', cat: p.cat, dur: p.dur || '', cue: p.cue || '', props: p.props || []
}));

const banner = '/* 자동 생성 — scripts/build-ttc-poses.mjs · 원본: 옐리노트 index.html 의 POSES/SPRITE_TILE (읽기 전용 복사) */\n';
const out = banner +
  'window.TTC_POSES = ' + JSON.stringify(cleanPoses) + ';\n' +
  'window.TTC_TILE = ' + JSON.stringify(TILE) + ';\n' +
  'window.TTC_SPRITE = ' + JSON.stringify(SPRITE) + ';\n';

fs.mkdirSync(path.join(ROOT, 'ttc'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'ttc', 'poses-data.js'), out, 'utf8');
console.log('ttc/poses-data.js — poses', cleanPoses.length, '· tiles', Object.keys(TILE).length, '·', Buffer.byteLength(out), 'bytes');
