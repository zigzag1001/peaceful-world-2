"""Strip a GLB down to a painterly base-colour-only asset for a web game.

- keeps only the baseColorTexture (512px, JPEG)
- deletes normal / metallicRoughness / occlusion / emissive textures + samplers
- metallic=0, roughness=1, doubleSided off
- grounds the mesh (bbox min y -> 0, centred in x/z) and prints dimensions

usage: python tools/glb_paint.py in.glb out.glb [max_tex] [jpeg_quality]
"""
import io, json, struct, sys
from PIL import Image

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[2] / "tools"))
from glb_fix import read_glb, write_glb


def main():
    src, dst = sys.argv[1], sys.argv[2]
    max_tex = int(sys.argv[3]) if len(sys.argv) > 3 else 512
    q = int(sys.argv[4]) if len(sys.argv) > 4 else 80

    data, js, chunks = read_glb(src)
    bin_ = chunks[1][1]

    # ---- 1. textures: keep only base colour ----
    keep = set()
    for mt in js.get("materials", []):
        pbr = mt.setdefault("pbrMetallicRoughness", {})
        for k in ("metallicRoughnessTexture",):
            pbr.pop(k, None)
        for k in ("normalTexture", "occlusionTexture", "emissiveTexture", "roughnessTexture"):
            mt.pop(k, None)
        pbr["metallicFactor"] = 0.0
        pbr["roughnessFactor"] = 1.0
        bc = pbr.get("baseColorTexture")
        if bc:
            keep.add(js["textures"][bc["index"]].get("source"))
        mt.pop("doubleSided", None)

    # rebuild images: only kept sources survive
    img_views = {im["bufferView"]: i for i, im in enumerate(js["images"])}
    new_bin = bytearray()
    new_images = []
    for vi, bv in enumerate(js["bufferViews"]):
        start = bv.get("byteOffset", 0)
        blob = bin_[start:start + bv["byteLength"]]
        if vi in img_views:
            idx = img_views[vi]
            if idx not in keep:
                bv["byteOffset"] = len(new_bin)
                bv["byteLength"] = 0
                continue
            im = Image.open(io.BytesIO(blob)).convert("RGB")
            if max_tex and max(im.size) > max_tex:
                im = im.resize((max_tex, max_tex), getattr(Image, "LANCZOS", getattr(Image.Resampling, "LANCZOS", 1)) if hasattr(Image, "Resampling") else 1)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=q, optimize=True, subsampling=1)
            blob = buf.getvalue()
            new_images.append({"bufferView": vi, "mimeType": "image/jpeg"})
        while len(new_bin) % 4:
            new_bin.append(0)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(blob)
        new_bin += blob

    # remap textures -> new image indices
    remap = {}
    for i, im in enumerate(new_images):
        remap[im["bufferView"]] = i
    tex_map = {}
    new_tex = []
    for ti, tx in enumerate(js.get("textures", [])):
        vsrc = img_views[tx["source"]]
        if vsrc in remap:
            tex_map[ti] = len(new_tex)
            new_tex.append({"sampler": tx.get("sampler", 0), "source": remap[vsrc]})
    js["images"] = new_images
    js["textures"] = new_tex
    js["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    for mt in js.get("materials", []):
        bc = mt.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        if bc is not None:
            bc["index"] = tex_map.get(bc["index"], 0)
            bc["texCoord"] = 0

    # ---- 2. ground + centre ----
    prims = [p for m in js.get("meshes", []) for p in m["primitives"]]
    accs = []
    for p in prims:
        a = js["accessors"][p["attributes"]["POSITION"]]
        if a not in accs:
            accs.append(a)
    mins = [min(a["min"][i] for a in accs) for i in range(3)]
    maxs = [max(a["max"][i] for a in accs) for i in range(3)]
    off = [-(mins[0] + maxs[0]) / 2.0, -mins[1], -(mins[2] + maxs[2]) / 2.0]
    import array
    for a in accs:
        bv = js["bufferViews"][a["bufferView"]]
        st = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        n = a["count"]
        arr = array.array("f")
        arr.frombytes(bytes(new_bin[st:st + n * 12]))
        for i in range(n):
            for k in range(3):
                arr[3 * i + k] += off[k]
        new_bin[st:st + n * 12] = arr.tobytes()
        a["min"] = [a["min"][k] + off[k] for k in range(3)]
        a["max"] = [a["max"][k] + off[k] for k in range(3)]

    js["buffers"] = [{"byteLength": len(new_bin)}]
    write_glb(dst, js, [(0x4E4F534A, b""), (0x004E4942, bytes(new_bin))])
    dims = [round(maxs[i] - mins[i], 3) for i in range(3)]
    import os
    print(f"{dst}: {os.path.getsize(dst)/1e6:.2f} MB  dims(x,y,z)={dims}")


main()
