// Loads the three TRELLIS.2 house GLBs and dresses them for the field.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGroundShadow } from './terrain.js';
import { terrainHeight } from './world.js';

const DEFS = [
  { file: 'house1.glb', key: 'cottage', scale: 12.5, rot: 0.55, lamp: true },
  { file: 'house2.glb', key: 'hall', scale: 11.5, rot: -0.75, lamp: null },
  { file: 'house3.glb', key: 'lodge', scale: 12.0, rot: 1.35, lamp: null },
];

export function makeGlow(size, color = '#ffbd76') {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.25, color.replace(')', ', 0.55)').replace('rgb', 'rgba'));
  g.addColorStop(1, 'rgba(255,180,110,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, opacity: 1,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

export async function loadHouses(scene, landmarks, onProgress) {
  const loader = new GLTFLoader();
  const entries = [];
  const lamps = [];
  const colliders = [];

  let done = 0;
  for (const def of DEFS) {
    const gltf = await new Promise((resolve, reject) => {
      loader.load(`./assets/houses/${def.file}`, resolve, undefined, reject);
    });
    const lm = landmarks[def.key];
    const house = gltf.scene;
    house.scale.setScalar(def.scale);
    house.rotation.y = def.rot;
    house.position.set(lm.x, terrainHeight(lm.x, lm.z) - 0.12, lm.z);

    house.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      const m = o.material;
      if (m) {
        m.roughness = 1.0;
        m.metalness = 0.0;
        m.fog = true;
        // sit the photogrammetry in the painted palette
        m.color = new THREE.Color('#ffe6cd').lerp(new THREE.Color('#ffffff'), 0.4);
      }
    });
    scene.add(house);

    const shadow = createGroundShadow(def.scale * 0.75, 0.42);
    shadow.position.set(lm.x, terrainHeight(lm.x, lm.z) + 0.06, lm.z);
    scene.add(shadow);

    colliders.push({ x: lm.x, z: lm.z, r: def.scale * 0.42 });

    if (def.lamp) {
      const lamp = makeGlow(2.2, '#ffc07a');
      lamp.position.set(
        lm.x + Math.sin(def.rot) * def.scale * 0.25,
        terrainHeight(lm.x, lm.z) + 1.7,
        lm.z + Math.cos(def.rot) * def.scale * 0.25,
      );
      lamp.material.opacity = 0;
      scene.add(lamp);
      lamps.push(lamp);
    }

    entries.push({ house, def, lm });
    done++;
    if (onProgress) onProgress(done / DEFS.length);
  }

  return { entries, lamps, colliders };
}
