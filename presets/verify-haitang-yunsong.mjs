// 用本项目自带的日照引擎，在 Node 里跑通 presets/haitang-yunsong-33.json 的场景，
// 输出 33# 南立面逐层日照时数（真太阳时 8:00–16:00，GB 50180 大寒日有效时段）。
//
// 用法：node presets/verify-haitang-yunsong.mjs [预设文件名]
//   node presets/verify-haitang-yunsong.mjs                      # 默认 haitang-yunsong-33.json
//   node presets/verify-haitang-yunsong.mjs haitang-yunsong-33-slab.json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as THREE from '../vendor/three.module.js';
import { analyzeSunlight } from '../sunlight.js';
import { floorHeights } from '../geometry.js';

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || 'haitang-yunsong-33.json';
const scene = JSON.parse(readFileSync(join(here, file), 'utf8'));
console.log(`预设文件：${file}`);

// 轮廓 → 世界坐标盒体（本预设全是矩形轮廓）
function bbox(fp) {
  const xs = fp.map((p) => p[0]), zs = fp.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

const meshes = [];
for (const b of scene.buildings) {
  const { x0, x1, z0, z1 } = bbox(b.footprint);
  const H = floorHeights(b).reduce((a, c) => a + c, 0);
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(x1 - x0, H, z1 - z0),
    new THREE.MeshStandardMaterial()
  );
  m.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2);
  m.updateMatrixWorld(true);
  meshes.push(m);
}

const target = scene.buildings.find((b) => b.id === 'b33');
const { faces, report } = analyzeSunlight({
  buildings: [target],
  occluderMeshes: meshes,
  THREE,
  latDeg: scene.lat,
  dayOfYear: scene.dayOfYear,
  threshold: 2,
  startH: 8,
  endH: 16,
  stepMin: 1,   // 1 分钟步长
  step: 1,      // 立面网格 1m
});

const face = faces[0];
const H33 = floorHeights(target).reduce((a, c) => a + c, 0);

console.log(`场景：邢台 lat=${scene.lat} lon=${scene.lon}  大寒日 dayOfYear=${scene.dayOfYear}`);
console.log(`33# 总高 ${H33}m，立面网格 ${face.nu}×${face.nv}（宽 ${face.L}m）`);
console.log('');
console.log('楼层 | 南立面最大 | 东端(x>54m) | 窗台标高 | 达标(≥2h)');
console.log('-----+-----------+-------------+----------+----------');

const fmt = (h) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};
let bases = 0;
const heights = floorHeights(target);
for (let f = 0; f < heights.length; f++) {
  const nodes = face.nodes.filter((n) => n.floor === f);
  if (!nodes.length) continue;
  const maxH = Math.max(...nodes.map((n) => n.hours));
  const east = nodes.filter((n) => n.pos[0] > 54);
  const eastH = east.length ? Math.max(...east.map((n) => n.hours)) : NaN;
  console.log(
    `${String(f + 1).padStart(4)}F | ${fmt(maxH).padStart(9)} | ${fmt(eastH).padStart(11)} | ${String((bases + 1.35).toFixed(2) + 'm').padStart(8)} | ${maxH >= 2 ? ' ✓' : ' ✗'}`
  );
  bases += heights[f];
}

const allPass = report[0].floors.every((f) => f.pass);
console.log('');
console.log(`全楼达标：${allPass ? '是' : '否'}（判据：每层南立面存在 ≥2h 的点，即窗外有采光面）`);
