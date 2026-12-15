// Assembles the static world: terrain, landmark props, trees, houses.
import * as THREE from 'three';
import { createTerrain, createGroundShadow } from './terrain.js';
import { LANDMARKS, EXTRA_STRUCTURES, terrainHeight, pathSamples } from './world.js';
import { makeRng } from './util.js';
import {
  makeTree, makeFence, makeWindmill, makeSilo, makeBench, makeHayBale,
  scatterTrees, propMaterial,
} from './props.js';
import { loadHouses, loadExtraStructures, makeGlow } from './houses.js';
import { createPathMesh } from './pathMesh.js';
import { IS_WINTER } from './level.js';
import { buildWinterWorld } from './winterScene.js';

export async function buildWorld(scene, onProgress) {
  if (IS_WINTER) return buildWinterWorld(scene, onProgress);
  const rng = makeRng(20260712);
  const colliders = [];
  const lamps = [];
  const report = (f) => onProgress && onProgress(f);

  report(0.05);
  const terrain = createTerrain(258);
  scene.add(terrain);

  // the footpath wears its own ruts and gravel
  const path = createPathMesh();
  scene.add(path);

  // ---------------------------------------------------------------- hero tree
  report(0.14);
  const hero = makeTree(rng, { scale: 2.45, autumn: false });
  const tx = LANDMARKS.tree.x, tz = LANDMARKS.tree.z;
  hero.position.set(tx, terrainHeight(tx, tz) - 0.2, tz);
  hero.rotation.y = 0.9;
  scene.add(hero);
  const tShadow = createGroundShadow(7.5, 0.34);
  tShadow.position.set(tx, terrainHeight(tx, tz) + 0.05, tz);
  scene.add(tShadow);
  colliders.push({ x: tx, z: tz, r: 1.5 });

  // bench under the tree, looking out over the field
  const bench = makeBench();
  const bx = tx - 2.6, bz = tz + 1.2;
  bench.position.set(bx, terrainHeight(bx, bz), bz);
  bench.rotation.y = -0.7;
  scene.add(bench);
  colliders.push({ x: bx, z: bz, r: 1.1 });

  // ---------------------------------------------------------------- fence
  report(0.2);
  // fences follow the path at a fixed offset, so they can never cut across a bend
  const samples = pathSamples();
  const fenceRun = (side, offset, gap, zMax, zMin) => {
    const pts = [];
    for (let i = 0; i < samples.length; i += 2) {
      const x = samples[i][0], z = samples[i][1];
      if (z > zMax || z < zMin) continue;
      const prev = samples[Math.max(0, i - 1)];
      const next = samples[Math.min(samples.length - 1, i + 1)];
      let tx = next[0] - prev[0], tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      pts.push([x - tz * side * offset, z + tx * side * offset]);
    }
    return makeFence(pts, rng, { gap });
  };

  scene.add(fenceRun(1, 2.55, 2.8, 58, -20));
  scene.add(fenceRun(-1, 3.05, 3.2, 52, -16));

  // ---------------------------------------------------------------- windmill
  report(0.27);
  const wm = makeWindmill();
  const wl = LANDMARKS.windmill;
  wm.position.set(wl.x, terrainHeight(wl.x, wl.z) - 0.1, wl.z);
  wm.rotation.y = -0.95;
  scene.add(wm);
  groundShadowAt(scene, wl.x, wl.z, 4.2);
  colliders.push({ x: wl.x, z: wl.z, r: 2.2 });

  // ---------------------------------------------------------------- silo
  report(0.32);
  const silo = makeSilo(rng);
  const sl = LANDMARKS.silo;
  silo.position.set(sl.x, terrainHeight(sl.x, sl.z) - 0.1, sl.z);
  silo.rotation.y = 0.4;
  scene.add(silo);
  groundShadowAt(scene, sl.x, sl.z, 4.6);
  colliders.push({ x: sl.x, z: sl.z, r: 3.6 });

  // hay bales near the cottage
  const cottage = LANDMARKS.cottage;
  for (let i = 0; i < 5; i++) {
    const bale = makeHayBale(rng);
    const a = rng() * Math.PI * 2;
    const d = 7 + rng() * 6;
    const x = cottage.x + Math.cos(a) * d;
    const z = cottage.z + Math.sin(a) * d;
    bale.position.set(x, terrainHeight(x, z), z);
    bale.rotation.y = rng() * Math.PI;
    scene.add(bale);
  }

  // ---------------------------------------------------------------- trees
  report(0.4);
  const avoid = [
    { x: 4, z: 44, r: 24 },
    { x: LANDMARKS.tree.x, z: LANDMARKS.tree.z, r: 12 },
    { x: LANDMARKS.cottage.x, z: LANDMARKS.cottage.z, r: 18 },
    { x: LANDMARKS.hall.x, z: LANDMARKS.hall.z, r: 18 },
    { x: LANDMARKS.lodge.x, z: LANDMARKS.lodge.z, r: 16 },
    { x: LANDMARKS.windmill.x, z: LANDMARKS.windmill.z, r: 14 },
    { x: LANDMARKS.silo.x, z: LANDMARKS.silo.z, r: 13 },
    ...EXTRA_STRUCTURES.map((s) => ({ x: s.x, z: s.z, r: s.r + 4 })),
  ];
  const scattered = scatterTrees(rng, 54, { avoid, maxRadius: 185, minScale: 0.8, scaleRange: 1.15 });
  scene.add(scattered.group);
  colliders.push(...scattered.colliders);

  // a hedgerow line tracing a distant ridge — reads as depth
  for (let i = 0; i < 16; i++) {
    const a = 0.4 + i * 0.055;
    const rad = 150 + Math.sin(i * 1.7) * 8;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const t = makeTree(rng, { scale: 1.5 + rng() * 0.9, autumn: false });
    t.position.set(x, terrainHeight(x, z) - 0.2, z);
    scene.add(t);
  }

  // ---------------------------------------------------------------- houses
  report(0.5);
  const houses = await loadHouses(scene, LANDMARKS, (f) => report(0.5 + f * 0.3));
  colliders.push(...houses.colliders);
  lamps.push(...houses.lamps);

  // extra summer structures: the log cabin and the ridge gazebo
  report(0.8);
  const extras = await loadExtraStructures(scene, EXTRA_STRUCTURES, (f) => report(0.8 + f * 0.17));
  colliders.push(...extras.colliders);
  lamps.push(...extras.lamps);

  report(1);
  return {
    terrain, colliders, lamps, windmill: wm, houses, extras,
    treePos: new THREE.Vector3(tx, 0, tz),
  };
}

function groundShadowAt(scene, x, z, r) {
  const s = createGroundShadow(r, 0.4);
  s.position.set(x, terrainHeight(x, z) + 0.05, z);
  scene.add(s);
}
