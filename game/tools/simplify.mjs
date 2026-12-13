// Simplify a GLB with gltf-transform (no sharp dependency path).
// usage: node tools/simplify.mjs in.glb out.glb [ratio] [error]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, weld, prune, dedup, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [inPath, outPath, ratioArg, errArg] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inPath);

await doc.transform(
  dedup(),
  weld({ tolerance: 0.0001 }),
  simplify({
    simplifier: MeshoptSimplifier,
    ratio: parseFloat(ratioArg ?? '0.25'),
    error: parseFloat(errArg ?? '0.002'),
    lockBorder: false,
  }),
  prune(),
);

const root = doc.getRoot();
let tris = 0;
for (const mesh of root.listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    tris += (prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION').getCount()) / 3;
  }
}
await io.write(outPath, doc);
console.log(`${outPath}: ${Math.round(tris).toLocaleString()} tris`);
