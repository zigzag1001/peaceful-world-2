"""Inspect / fix a ComfyUI TRELLIS.2 GLB for web (three.js) use.

- prints structure (meshes, primitives, vertex/face counts, materials, textures)
- sets every material's pbrMetallicRoughness.metallicFactor = 0 (TRELLIS bakes 1.0,
  which renders dead/dark under any lighting) and roughnessFactor ~0.8
- optional --out to write the fixed GLB
- optional --rename MATERIAL_NAME to give the mesh material a nicer name
"""
import json, struct, sys, argparse


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        body = data[off + 8: off + 8 + clen]
        chunks.append((ctype, body))
        off += 8 + clen
    js = json.loads(chunks[0][1].decode("utf-8"))
    return data, js, chunks


def write_glb(path, js, chunks):
    json_bytes = json.dumps(js, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4:
        json_bytes += b" "
    out = [(0x4E4F534A, json_bytes)]
    for ctype, body in chunks[1:]:
        if ctype == 0x004E4942:
            pad = (-len(body)) % 4
            out.append((ctype, body + b"\x00" * pad))
    blob = b""
    for ctype, body in out:
        blob += struct.pack("<II", len(body), ctype) + body
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + len(blob)) + blob)


def stats(js):
    print("asset:", js.get("asset"))
    print("scenes:", len(js.get("scenes", [])), "nodes:", len(js.get("nodes", [])))
    for i, m in enumerate(js.get("meshes", [])):
        print(f"mesh[{i}] name={m.get('name')!r} primitives={len(m['primitives'])}")
        tot_tris = 0
        for p in m["primitives"]:
            pos = js["accessors"][p["attributes"]["POSITION"]]
            v = pos["count"]
            if "indices" in p:
                tris = js["accessors"][p["indices"]]["count"] // 3
            else:
                tris = v // 3
            tot_tris += tris
            print(f"   verts={v:,} tris={tris:,} attrs={list(p['attributes'])} mat={p.get('material')}")
        print(f"   TOTAL tris={tot_tris:,}")
    for i, mt in enumerate(js.get("materials", [])):
        print(f"material[{i}] name={mt.get('name')!r} keys={list(mt)}")
        print("   pbr:", json.dumps(mt.get("pbrMetallicRoughness", {}))[:300])
    for i, tx in enumerate(js.get("textures", [])):
        src = tx.get("source")
        img = js["images"][src] if src is not None else {}
        print(f"texture[{i}] source={src} mime={img.get('mimeType')} name={img.get('name')}")
    for i, im in enumerate(js.get("images", [])):
        bv = js["bufferViews"][im["bufferView"]]
        print(f"image[{i}] {im.get('mimeType')} {bv['byteLength']/1e6:.2f} MB")
    print("extensionsUsed:", js.get("extensionsUsed"))


def reencode_images(path_js_chunks, normal_roles=("normal",), jpeg_quality=88, max_tex=1024):
    """Re-encode image bufferViews: baseColor/ORM -> JPEG, normal maps stay PNG.
    Images larger than max_tex are downscaled first.
    Returns new (js, chunks) with a rebuilt single BIN chunk."""
    js, chunks = path_js_chunks
    from PIL import Image
    import io

    bin_ = chunks[1][1]
    # role per image index
    role = {}
    for mt in js.get("materials", []):
        pbr = mt.get("pbrMetallicRoughness", {})
        for slot, tex in (("baseColor", pbr.get("baseColorTexture")),
                          ("metallicRoughness", pbr.get("metallicRoughnessTexture")),
                          ("occlusion", mt.get("occlusionTexture")),
                          ("emissive", mt.get("emissiveTexture")),
                          ("normal", mt.get("normalTexture"))):
            if tex:
                src = js["textures"][tex["index"]].get("source")
                if src is not None:
                    role[src] = slot

    img_views = {im["bufferView"]: i for i, im in enumerate(js["images"])}
    # rebuild bin, view by view, in original order
    new_bin = bytearray()
    for vi, bv in enumerate(js["bufferViews"]):
        start = bv.get("byteOffset", 0)
        blob = bin_[start:start + bv["byteLength"]]
        if vi in img_views:
            idx = img_views[vi]
            r = role.get(idx, "other")
            im = Image.open(io.BytesIO(blob))
            if max_tex and max(im.size) > max_tex:
                im = im.resize((max_tex, max_tex), getattr(Image, 'LANCZOS', 1))
            buf = io.BytesIO()
            if r == "normal" or r == "other":
                im.convert("RGB").save(buf, format="PNG", optimize=True)
                mime = "image/png"
            else:
                im.convert("RGB").save(buf, format="JPEG", quality=jpeg_quality, optimize=True)
                mime = "image/jpeg"
            blob = buf.getvalue()
            js["images"][idx]["mimeType"] = mime
            old = bv["byteLength"]
            print(f"image[{idx}] role={r}: {old/1e6:.2f} MB -> {len(blob)/1e6:.2f} MB ({mime})")
        while len(new_bin) % 4:
            new_bin.append(0)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(blob)
        new_bin += blob
    js["buffers"] = [{"byteLength": len(new_bin)}]
    return js, [(0x4E4F534A, b"")] + [(0x004E4942, bytes(new_bin))]


def ground_origin(js, chunks):
    """Translate the mesh so its bbox sits on y=0 and is centred on x/z.
    Writes float positions back into the BIN chunk and fixes accessor min/max."""
    import array
    bin_ = bytearray(chunks[1][1])
    prims = [p for m in js.get("meshes", []) for p in m["primitives"]]
    accs = []
    for p in prims:
        a = js["accessors"][p["attributes"]["POSITION"]]
        if a not in accs:
            accs.append(a)
    mins = [min(a["min"][i] for a in accs) for i in range(3)]
    maxs = [max(a["max"][i] for a in accs) for i in range(3)]
    off = [-(mins[0] + maxs[0]) / 2.0, -mins[1], -(mins[2] + maxs[2]) / 2.0]
    for a in accs:
        bv = js["bufferViews"][a["bufferView"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        n = a["count"]
        verts = array.array("f")
        verts.frombytes(bytes(bin_[start:start + n * 12]))
        for i in range(n):
            for k in range(3):
                verts[3 * i + k] += off[k]
        bin_[start:start + n * 12] = verts.tobytes()
        a["min"] = [a["min"][k] + off[k] for k in range(3)]
        a["max"] = [a["max"][k] + off[k] for k in range(3)]
    js["buffers"][0]["byteLength"] = len(bin_)
    print("ground origin: translated by", [round(v, 4) for v in off],
          "-> bbox y", round(js["accessors"][0]["min"][1], 4), "to",
          round(max(a["max"][1] for a in accs), 4))
    return js, [chunks[0], (0x004E4942, bytes(bin_))] + list(chunks[2:])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--out")
    ap.add_argument("--metallic", type=float, default=0.0)
    ap.add_argument("--roughness", type=float, default=0.8)
    ap.add_argument("--rename", default=None)
    ap.add_argument("--jpeg-quality", type=int, default=0,
                    help="re-encode textures: baseColor/ORM as JPEG at this quality, normal maps as PNG")
    ap.add_argument("--origin-ground", action="store_true",
                    help="translate so the model sits on y=0, centred in x/z (game-ready pivot)")
    ap.add_argument("--max-tex", type=int, default=1024,
                    help="downscale any texture larger than this before re-encoding (0 = never)")
    a = ap.parse_args()

    data, js, chunks = read_glb(a.src)
    stats(js)

    changed = 0
    for mt in js.get("materials", []):
        pbr = mt.setdefault("pbrMetallicRoughness", {})
        # remove metallicRoughnessTexture? keep it (its B channel carries roughness+AO);
        # metallicFactor scales it, so 0 kills metalness while keeping roughness variation.
        pbr["metallicFactor"] = a.metallic
        pbr["roughnessFactor"] = a.roughness
        if a.rename:
            mt["name"] = a.rename
        changed += 1
    print(f"patched {changed} material(s): metallicFactor={a.metallic} roughnessFactor={a.roughness}")

    if a.origin_ground:
        js, chunks = ground_origin(js, chunks)

    if a.jpeg_quality:
        js, chunks = reencode_images((js, chunks), jpeg_quality=a.jpeg_quality, max_tex=a.max_tex)

    if a.out:
        write_glb(a.out, js, chunks)
        import os
        print("wrote", a.out, f"{os.path.getsize(a.out)/1e6:.2f} MB")


if __name__ == "__main__":
    main()
