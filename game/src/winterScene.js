// Assembles the winter world: snow terrain, frozen pond, frosted forest,
// snow-capped farm buildings, lanterns, reindeer and snow banks.
import * as THREE from 'three';
import { createTerrain, createGroundShadow } from './terrain.js';
import { LANDMARKS, EXTRA_STRUCTURES, terrainHeight, pathSamples, pathDistance } from './world.js';
import { makeRng } from './util.js';
import {
  makeFence, makeWindmill, makeSilo, makeBench, makeHayBale,
} from './props.js';
import { loadHouses, loadExtraStructures, makeGlow } from './houses.js';
import { createPathMesh } from './pathMesh.js';
import {
  makeSpruce, makeBirch, scatterWinterTrees,
  snowPileGeometry, mergeParts, snowPropMaterial, makeLanternPost,
  makeReindeer, makeIcePond, makeWinterBushGeometry,
  makeWoodpile, makeBarrel, makeCrate,
} from './winterProps.js';

const BLUE_SHADOW = [46, 60, 108];

export async function buildWinterWorld(scene, onProgress) {
  const rng = makeRng(20261214);
  const colliders = [];
  const lamps = [];
  const smoke = [];
  const report = (f) => onProgress && onProgress(f);

  report(0.05);
  const terrain = createTerrain(258);
  scene.add(terrain);

  const path = createPathMesh();
  scene.add(path);

  // snow banks are collected and merged into one draw call
  const snowGeos = [];
  const addSnowPile = (x, z, scale) => {
    const g = snowPileGeometry(rng, scale);
    g.translate(x, terrainHeight(x, z) - scale * 0.06, z);
    snowGeos.push(g);
  };
  // a drift is usually a main mound with a couple of soft satellite puffs
  const addPuffCluster = (x, z, scale) => {
    addSnowPile(x, z, scale);
    const extra = 1 + (rng() < 0.55 ? 1 : 0) + (rng() < 0.2 ? 1 : 0);
    for (let k = 0; k < extra; k++) {
      const a = rng() * Math.PI * 2;
      const d = scale * (0.5 + rng() * 0.45);
      addSnowPile(x + Math.cos(a) * d, z + Math.sin(a) * d, scale * (0.35 + rng() * 0.35));
    }
  };

  // ---------------------------------------------------------------- hero spruce
  report(0.13);
  const tx = LANDMARKS.tree.x, tz = LANDMARKS.tree.z;
  const hero = makeSpruce(rng, { scale: 1.9 });
  hero.position.set(tx, terrainHeight(tx, tz) - 0.3, tz);
  hero.rotation.y = 0.8;
  scene.add(hero);
  const tShadow = createGroundShadow(8.5, 0.32, BLUE_SHADOW);
  tShadow.position.set(tx, terrainHeight(tx, tz) + 0.05, tz);
  scene.add(tShadow);
  colliders.push({ x: tx, z: tz, r: 1.7 });

  // bench under the old spruce, looking out over the snowfield
  const bench = makeBench();
  const bx = tx - 3.5, bz = tz + 1.5;
  bench.position.set(bx, terrainHeight(bx, bz), bz);
  bench.rotation.y = -0.7;
  scene.add(bench);
  colliders.push({ x: bx, z: bz, r: 1.1 });

  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const d = 1.5 + rng() * 2.4;
    addSnowPile(tx + Math.cos(a) * d, tz + Math.sin(a) * d, 0.45 + rng() * 0.7);
  }

  // ---------------------------------------------------------------- fences
  report(0.2);
  const samples = pathSamples();
  const fenceRun = (side, offset, gap, zMax, zMin) => {
    const pts = [];
    for (let i = 0; i < samples.length; i += 2) {
      const x = samples[i][0], z = samples[i][1];
      if (z > zMax || z < zMin) continue;
      const prev = samples[Math.max(0, i - 1)];
      const next = samples[Math.min(samples.length - 1, i + 1)];
      let dx = next[0] - prev[0], dz = next[1] - prev[1];
      const tl = Math.hypot(dx, dz) || 1;
      dx /= tl; dz /= tl;
      pts.push([x - dz * side * offset, z + dx * side * offset]);
    }
    return makeFence(pts, rng, { gap });
  };
  scene.add(fenceRun(1, 2.55, 2.8, 58, -20));
  scene.add(fenceRun(-1, 3.05, 3.2, 52, -16));

  // ---------------------------------------------------------------- windmill
  report(0.27);
  const wl = LANDMARKS.windmill;
  const wm = makeWindmill();
  wm.position.set(wl.x, terrainHeight(wl.x, wl.z) - 0.1, wl.z);
  wm.rotation.y = -0.95;
  scene.add(wm);
  const wmShadow = createGroundShadow(4.2, 0.34, BLUE_SHADOW);
  wmShadow.position.set(wl.x, terrainHeight(wl.x, wl.z) + 0.05, wl.z);
  scene.add(wmShadow);
  colliders.push({ x: wl.x, z: wl.z, r: 2.2 });

  // ---------------------------------------------------------------- silo
  report(0.31);
  const sl = LANDMARKS.silo;
  const silo = makeSilo(rng);
  silo.position.set(sl.x, terrainHeight(sl.x, sl.z) - 0.1, sl.z);
  silo.rotation.y = 0.4;
  scene.add(silo);
  const siloShadow = createGroundShadow(4.6, 0.34, BLUE_SHADOW);
  siloShadow.position.set(sl.x, terrainHeight(sl.x, sl.z) + 0.05, sl.z);
  scene.add(siloShadow);
  colliders.push({ x: sl.x, z: sl.z, r: 3.6 });

  // hay bales sleeping under the snow near the cottage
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
    addSnowPile(x + (rng() - 0.5) * 1.1, z + (rng() - 0.5) * 1.1, 0.5 + rng() * 0.5);
  }

  // ---------------------------------------------------------------- forest
  report(0.37);
  const hollow = LANDMARKS.hollow;
  const ridge = LANDMARKS.ridge;
  const deerDefs = [
    { x: 15, z: 14, rot: -1.9, scale: 1.05 },
    { x: 28, z: 60, rot: -0.9, scale: 0.95 },
    { x: -36, z: 36, rot: 1.9, scale: 0.95 },
  ];
  const avoid = [
    { x: 6, z: 44, r: 20 },
    { x: tx, z: tz, r: 12 },
    { x: cottage.x, z: cottage.z, r: 18 },
    { x: LANDMARKS.hall.x, z: LANDMARKS.hall.z, r: 18 },
    { x: LANDMARKS.lodge.x, z: LANDMARKS.lodge.z, r: 16 },
    { x: wl.x, z: wl.z, r: 14 },
    { x: sl.x, z: sl.z, r: 13 },
    { x: hollow.x, z: hollow.z, r: 20 },
    { x: ridge.x, z: ridge.z, r: 16 },
    ...deerDefs.map((d) => ({ x: d.x, z: d.z, r: 10 })),
    ...EXTRA_STRUCTURES.map((s) => ({ x: s.x, z: s.z, r: s.r + 4 })),
  ];
  const scattered = scatterWinterTrees(rng, 310, {
    avoid, maxRadius: 186, minScale: 0.82, scaleRange: 1.15,
    pathDistance, pathClear: 3.4, minGap: 5.4,
  });
  scene.add(scattered.group);
  colliders.push(...scattered.colliders);

  // distant forest ring on the outer hills - one merged silhouette layer
  const ringGeos = [];
  for (let i = 0; i < 420; i++) {
    const a = (i / 420) * Math.PI * 2 + (rng() - 0.5) * 0.05;
    const rad = 122 + Math.pow(rng(), 0.52) * 94;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (Math.hypot(x, z) > 222) continue;
    let blocked = false;
    for (const c of avoid) {
      if (Math.hypot(x - c.x, z - c.z) < c.r * 1.15) { blocked = true; break; }
    }
    if (blocked) continue;
    const isSpruce = rng() < 0.72;
    const tree = isSpruce
      ? makeSpruce(rng, { scale: 1.15 + rng() * 1.35, detail: 0 })
      : makeBirch(rng, { scale: 1.15 + rng() * 1.0, detail: 0 });
    tree.position.set(x, terrainHeight(x, z) - 0.35, z);
    tree.rotation.y = rng() * Math.PI * 2;
    tree.updateMatrix();
    const g = tree.geometry.clone();
    g.applyMatrix4(tree.matrix);
    ringGeos.push(g);
  }
  const ringMesh = new THREE.Mesh(mergeParts(ringGeos), snowPropMaterial);
  ringMesh.name = 'forest-ring';
  scene.add(ringMesh);

  // ---------------------------------------------------------------- frozen pond
  report(0.48);
  const pond = makeIcePond(hollow.x, hollow.z, 12.2, 9.2);
  scene.add(pond.mesh);
  for (let i = 0; i < pond.rim.length; i += 4) {
    const [rx, rz] = pond.rim[i];
    const dx = rx - hollow.x, dz = rz - hollow.z;
    const dl = Math.hypot(dx, dz) || 1;
    addSnowPile(
      rx + (dx / dl) * (0.45 + rng() * 0.4),
      rz + (dz / dl) * (0.45 + rng() * 0.4),
      0.42 + rng() * 0.5,
    );
  }
  // a couple of small snow-capped rocks near the ice edge
  for (let i = 0; i < 2; i++) {
    const a = rng() * Math.PI * 2;
    addSnowPile(hollow.x + Math.cos(a) * 8.4, hollow.z + Math.sin(a) * 6.2, 0.35 + rng() * 0.3);
  }

  // ---------------------------------------------------------------- reindeer
  const deer = [];
  for (const def of deerDefs) {
    const d = makeReindeer(rng, { scale: def.scale });
    d.position.set(def.x, terrainHeight(def.x, def.z) - 0.04, def.z);
    d.rotation.y = def.rot;
    scene.add(d);
    deer.push(d);
    colliders.push({ x: def.x, z: def.z, r: 1.5 });
    addSnowPile(def.x + 1.2, def.z + 0.6, 0.45 + rng() * 0.3);
  }

  // ---------------------------------------------------------------- lanterns
  report(0.54);
  const placeLantern = (x, z, yaw) => {
    const post = makeLanternPost(rng);
    post.position.set(x, terrainHeight(x, z) - 0.05, z);
    post.rotation.y = yaw;
    scene.add(post);
    post.updateMatrixWorld(true);
    const glow = makeGlow(2.7, '#ffc27d');
    glow.position.copy(post.userData.lampLocal.clone().applyMatrix4(post.matrixWorld));
    glow.material.opacity = 0.3;
    scene.add(glow);
    lamps.push(glow);
    colliders.push({ x, z, r: 0.45 });
    addSnowPile(x + (rng() - 0.5) * 0.4, z + (rng() - 0.5) * 0.4, 0.42 + rng() * 0.3);
  };
  const fractions = [0.03, 0.16, 0.28, 0.40, 0.52, 0.64, 0.76, 0.88];
  fractions.forEach((frac, idx) => {
    const i = Math.min(samples.length - 2, Math.max(1, Math.floor(frac * (samples.length - 1))));
    const [x0, z0] = samples[i];
    const prev = samples[i - 1], next = samples[i + 1];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const nx = -dz, nz = dx;
    const side = idx % 2 === 0 ? 1 : -1;
    const x = x0 + nx * side * 2.25, z = z0 + nz * side * 2.25;

    // do not bury a lantern inside a building
    let blocked = false;
    for (const c of colliders) {
      if (c.r > 2 && Math.hypot(x - c.x, z - c.z) < c.r + 1.2) { blocked = true; break; }
    }
    if (blocked) return;

    placeLantern(x, z, Math.atan2(-side * nx, -side * nz));
  });
  // one lantern on the shore of the frozen pond, arm turned toward the ice
  {
    const lx = hollow.x - 3.2, lz = hollow.z + 10.6;
    placeLantern(lx, lz, Math.atan2(hollow.x - lx, hollow.z - lz));
  }

  // ---------------------------------------------------------------- houses
  report(0.6);
  const houses = await loadHouses(scene, LANDMARKS, (f) => report(0.6 + f * 0.16));
  colliders.push(...houses.colliders);
  lamps.push(...houses.lamps);
  smoke.push(...(houses.smoke || []));

  // ---------------------------------------------------------------- extra structures
  report(0.76);
  const extras = await loadExtraStructures(scene, EXTRA_STRUCTURES, (f) => report(0.76 + f * 0.1));
  colliders.push(...extras.colliders);
  lamps.push(...extras.lamps);
  smoke.push(...(extras.smoke || []));

  // snow banked against the building feet
  for (const [key, baseD, n] of [
    ['cottage', 6.2, 10], ['hall', 6.8, 11], ['lodge', 5.8, 9],
    ['windmill', 2.5, 5], ['silo', 4.0, 6],
  ]) {
    const l = LANDMARKS[key];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.5;
      const d = baseD + rng() * (key === 'windmill' ? 1.2 : key === 'silo' ? 2.0 : 2.8);
      addSnowPile(l.x + Math.cos(a) * d, l.z + Math.sin(a) * d, 0.75 + rng() * 1.15);
    }
  }
  // low banks around the cabin, shed, gazebo and well
  for (const s of EXTRA_STRUCTURES) {
    const n = s.kind === 'gazebo' ? 8 : s.kind === 'well' ? 5 : s.kind === 'cabin' ? 9 : 7;
    const baseD = s.kind === 'gazebo' ? 3.4 : s.kind === 'well' ? 1.35 : s.kind === 'cabin' ? 4.6 : 3.3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.5;
      const d = baseD + rng() * (s.kind === 'gazebo' || s.kind === 'well' ? 0.9 : 1.7);
      addSnowPile(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 0.45 + rng() * 0.65);
    }
  }

  // ---------------------------------------------------------------- snow banks
  report(0.9);
  // low banks along the trail, tight to the path and under the fence line
  for (let i = 5; i < samples.length; i += 3) {
    const [x0, z0] = samples[i];
    const prev = samples[Math.max(0, i - 1)], next = samples[Math.min(samples.length - 1, i + 1)];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const nx = -dz, nz = dx;
    const side = rng() < 0.5 ? -1 : 1;
    const off = 1.55 + rng() * 0.5;
    const x = x0 + nx * side * off, z = z0 + nz * side * off;
    let blocked = false;
    for (const c of colliders) {
      if (c.r > 2 && Math.hypot(x - c.x, z - c.z) < c.r + 0.4) { blocked = true; break; }
    }
    if (!blocked) {
      const s = 0.28 + rng() * 0.42;
      if (rng() < 0.35) addPuffCluster(x, z, s);
      else addSnowPile(x, z, s);
    }
  }
  // scattered drifts out in the snowfield
  for (let i = 0; i < 92; i++) {
    const a = rng() * Math.PI * 2;
    const r = 12 + Math.sqrt(rng()) * 92;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathDistance(x, z) < 3.2) continue;
    let blocked = false;
    for (const c of colliders) {
      if (Math.hypot(x - c.x, z - c.z) < c.r + 1.8) { blocked = true; break; }
    }
    if (!blocked) addPuffCluster(x, z, 0.3 + rng() * 0.8);
  }

  // ---------------------------------------------------------------- yard dressing
  report(0.95);
  const addYardItem = (mesh, base, lx, lz, yawOffset, colliderR) => {
    const x = base.x + lx * Math.cos(base.rot) + lz * Math.sin(base.rot);
    const z = base.z - lx * Math.sin(base.rot) + lz * Math.cos(base.rot);
    mesh.position.set(x, terrainHeight(x, z) - 0.02, z);
    mesh.rotation.y = base.rot + yawOffset;
    scene.add(mesh);
    if (colliderR) colliders.push({ x, z, r: colliderR });
  };
  const findHouse = (key) => {
    const e = houses.entries.find((en) => en.def.key === key);
    return e ? { x: e.lm.x, z: e.lm.z, rot: e.def.rot } : null;
  };
  const findExtra = (key) => {
    const e = extras.entries.find((en) => en.def.key === key);
    return e ? { x: e.def.x, z: e.def.z, rot: e.def.rot ?? 0 } : null;
  };
  const dressBuilding = (base, kind) => {
    if (!base) return;
    if (kind === 'cottage') {
      addYardItem(makeWoodpile(rng), base, -6.1, -1.0, 0, 0.9);
      addYardItem(makeBarrel(rng), base, 6.0, 0.5, 0.3, 0.45);
      addYardItem(makeBarrel(rng), base, 6.5, 1.45, -0.4, 0.45);
      addYardItem(makeCrate(rng), base, 6.0, 2.35, 0.2, 0.5);
    } else if (kind === 'lodge') {
      addYardItem(makeWoodpile(rng), base, -5.5, -0.8, 0, 0.9);
      addYardItem(makeCrate(rng), base, 5.3, 1.2, -0.2, 0.5);
    } else if (kind === 'cabin') {
      addYardItem(makeWoodpile(rng), base, -4.3, -0.2, 0, 0.85);
      addYardItem(makeBarrel(rng), base, 3.9, 0.4, 0.2, 0.45);
      addYardItem(makeBarrel(rng), base, 4.3, 1.3, -0.35, 0.45);
      addYardItem(makeCrate(rng), base, -4.2, 1.9, 0.25, 0.5);
    } else if (kind === 'shed') {
      addYardItem(makeCrate(rng), base, 3.1, 0.9, 0.2, 0.5);
      addYardItem(makeBarrel(rng), base, 3.0, -0.4, -0.2, 0.45);
    }
  };
  dressBuilding(findHouse('cottage'), 'cottage');
  dressBuilding(findHouse('lodge'), 'lodge');
  dressBuilding(findExtra('pondcabin'), 'cabin');
  dressBuilding(findExtra('woodshed'), 'shed');

  // ---------------------------------------------------------------- thickets
  // frosted berry shrubs and small snow-laden fir saplings around the clearings
  const thicketGeos = [];
  const bushVariants = [];
  for (let i = 0; i < 5; i++) bushVariants.push(makeWinterBushGeometry(rng));
  const addBush = (x, z, scale) => {
    const g = bushVariants[(rng() * bushVariants.length) | 0].clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, terrainHeight(x, z) - 0.03, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2),
      new THREE.Vector3(scale, scale * (0.9 + rng() * 0.2), scale),
    );
    g.applyMatrix4(m);
    thicketGeos.push(g);
  };
  const pondBlocked = (x, z) => Math.hypot((x - hollow.x) / 15.5, (z - hollow.z) / 12.2) < 1.05;
  const spotFree = (x, z, margin = 0) => {
    if (pathDistance(x, z) < 2.8) return false;
    if (pondBlocked(x, z)) return false;
    for (const c of colliders) {
      if (Math.hypot(x - c.x, z - c.z) < c.r + 0.6 + margin) return false;
    }
    return true;
  };
  const bushHomes = [
    { x: LANDMARKS.tree.x, z: LANDMARKS.tree.z, r: 5.8 },
    { x: LANDMARKS.cottage.x, z: LANDMARKS.cottage.z, r: 11.5 },
    { x: LANDMARKS.hall.x, z: LANDMARKS.hall.z, r: 13.5 },
    { x: LANDMARKS.lodge.x, z: LANDMARKS.lodge.z, r: 10.5 },
    ...EXTRA_STRUCTURES.map((s) => ({ x: s.x, z: s.z, r: s.r + 1.2 })),
  ];
  for (const home of bushHomes) {
    for (let i = 0; i < 5; i++) {
      const a = rng() * Math.PI * 2;
      const d = home.r + rng() * 3.6;
      const x = home.x + Math.cos(a) * d, z = home.z + Math.sin(a) * d;
      if (!spotFree(x, z, 0)) continue;
      addBush(x, z, 0.75 + rng() * 0.55);
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + Math.sqrt(rng()) * 105;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const n = 1 + ((rng() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const x = cx + (rng() - 0.5) * 4.5, z = cz + (rng() - 0.5) * 4.5;
      if (!spotFree(x, z, 0)) continue;
      addBush(x, z, 0.7 + rng() * 0.6);
    }
  }
  const saplingSpots = [];
  for (const home of bushHomes) {
    const n = home.r > 6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const d = home.r + 2.4 + rng() * 4.0;
      const x = home.x + Math.cos(a) * d, z = home.z + Math.sin(a) * d;
      if (spotFree(x, z, 0.6)) saplingSpots.push([x, z]);
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = rng() * Math.PI * 2;
    const r = 22 + Math.sqrt(rng()) * 105;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (spotFree(x, z, 0.8)) saplingSpots.push([x, z]);
  }
  for (const [x, z] of saplingSpots) {
    const sc = 0.36 + rng() * 0.24;
    const t = makeSpruce(rng, { scale: sc, detail: 0 });
    t.position.set(x, terrainHeight(x, z) - 0.1, z);
    t.rotation.y = rng() * Math.PI * 2;
    t.updateMatrix();
    const g = t.geometry.clone();
    g.applyMatrix4(t.matrix);
    thicketGeos.push(g);
    colliders.push({ x, z, r: 0.65 * sc + 0.25 });
  }
  if (thicketGeos.length) {
    const thicketMesh = new THREE.Mesh(mergeParts(thicketGeos), snowPropMaterial);
    thicketMesh.name = 'winter-thickets';
    scene.add(thicketMesh);
  }

  const snowMesh = new THREE.Mesh(mergeParts(snowGeos), snowPropMaterial);
  snowMesh.name = 'snow-banks';
  scene.add(snowMesh);

  report(1);
  return {
    terrain, colliders, lamps, smoke, windmill: wm, houses,
    treePos: new THREE.Vector3(tx, 0, tz),
    pond, deer,
  };
}
