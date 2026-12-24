#!/usr/bin/env python3
"""Restore the split role assets from the user-authorized Mint V4 archive.

Keeps existing shared template, exact accessory transforms/bone names and
materials. Role diffuse uses same 512px budget as the Muse integration.
No private account avatar, data, credentials or downloaded logo is included.
"""
import argparse
import copy
import gzip
import io
import json
import struct
import zipfile
from pathlib import Path
from PIL import Image

ROLES = {"gemini": "gemini", "hana": "hana", "ziggy": "ziggy",
         "doraa": "duolaa", "dabao": "dabao", "heng": "hengheng"}

def unpack(data):
    magic, version, total = struct.unpack_from("<4sII", data)
    assert magic == b"glTF" and version == 2 and total == len(data)
    jl, jt = struct.unpack_from("<II", data, 12)
    assert jt == 0x4E4F534A
    doc = json.loads(data[20:20+jl])
    bl, bt = struct.unpack_from("<II", data, 20+jl)
    assert bt == 0x004E4942
    return doc, data[28+jl:28+jl+bl]

def pack(doc, data):
    doc["buffers"] = [{"byteLength": len(data)}]
    js = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    data = bytes(data) + b"\0" * ((-len(data)) % 4)
    return (struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(data))
            + struct.pack("<II", len(js), 0x4E4F534A) + js
            + struct.pack("<II", len(data), 0x004E4942) + data)

def view(doc, data, index):
    v = doc["bufferViews"][index]
    assert v.get("buffer", 0) == 0
    offset = v.get("byteOffset", 0)
    end = offset + v["byteLength"]
    assert end <= len(data)
    return data[offset:end]

def image(doc, data, index):
    return Image.open(io.BytesIO(view(doc, data, doc["images"][index]["bufferView"]))).convert("RGB")

def save_diffuse(im, output, resolution=512):
    im.thumbnail((resolution, resolution), Image.Resampling.LANCZOS)
    im.save(output, "JPEG", quality=88, optimize=True, subsampling=0)

def accessory_model(doc, data):
    result = {"asset": {"version": "2.0", "generator": "Y2 role splitter",
                        "extras": {"source": doc["asset"]["extras"]["source"],
                                   "source_license": "CC0-1.0",
                                   "style": doc["asset"]["extras"]["style"]}},
              "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [],
              "materials": [], "accessors": [], "bufferViews": []}
    output = bytearray()
    maps = {"materials": {}, "accessors": {}, "bufferViews": {}}
    def remap(key, idx):
        m = maps[key]
        if idx in m:
            return m[idx]
        v = copy.deepcopy(doc[key][idx])
        if key == "bufferViews":
            output.extend(b"\0" * ((-len(output)) % 4))
            raw = view(doc, data, idx)
            v["byteOffset"] = len(output)
            v["buffer"] = 0
            output.extend(raw)
        elif key == "accessors":
            assert "sparse" not in v
            v["bufferView"] = remap("bufferViews", v["bufferView"])
        elif key == "materials":
            # V4 role props use solid materials only.
            assert not any("Texture" in k for k in v)
            assert not any("Texture" in k for k in v.get("pbrMetallicRoughness", {}))
        m[idx] = len(result[key])
        result[key].append(v)
        return m[idx]
    for index, n in enumerate(doc["nodes"]):
        bone = n.get("extras", {}).get("attached_to")
        if not bone or "mesh" not in n or n.get("name") == "CoffeeMug":
            continue
        assert bone in ("Head", "Chest")
        parents = [p["name"] for p in doc["nodes"] if index in p.get("children", [])]
        assert parents == [bone], (n["name"], parents, bone)
        m = copy.deepcopy(doc["meshes"][n["mesh"]])
        for p in m["primitives"]:
            assert "targets" not in p and "extensions" not in p
            p["attributes"] = {k: remap("accessors", v) for k, v in p["attributes"].items()}
            p["indices"] = remap("accessors", p["indices"])
            p["material"] = remap("materials", p["material"])
        node = copy.deepcopy(n)
        assert not node.get("children") and "skin" not in node
        node["mesh"] = len(result["meshes"])
        result["meshes"].append(m)
        result["scenes"][0]["nodes"].append(len(result["nodes"]))
        result["nodes"].append(node)
    assert result["nodes"], "no bone-bound accessories in V4 role"
    return pack(result, output)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("archive", type=Path)
    p.add_argument("--assets", type=Path, default=Path("client/src/assets"))
    p.add_argument("--hd-only", action="store_true", help="Extract optional 1024px original-source diffuse images only")
    args = p.parse_args()
    assets = args.assets
    template, buf = unpack(gzip.decompress((assets/"mint-template.glb.gz").read_bytes()))
    assert template["asset"]["extras"]["source_license"] == "CC0-1.0"
    boss = image(template, buf, 0).convert("HSV")
    # Same emerald/white boss concept as the prior integration. Select
    # blue/cyan chroma only; keep skin, white trim and neutral pixels.
    boss = Image.frombytes("HSV", boss.size, bytes([c for h,s,v in boss.getdata()
               for c in ((96, max(s, 112), min(255, int(v*.62+18))) if
                         110<=h<=166 and s>=34 and v>=64 else (h,s,v))])).convert("RGB")
    save_diffuse(boss, assets/("role-boss-hd.jpg" if args.hd_only else "role-boss.jpg"), 1024 if args.hd_only else 512)
    seen = set()
    with zipfile.ZipFile(args.archive) as archive:
        for name in archive.namelist():
            if not name.startswith("models/") or not name.endswith(".glb"):
                continue
            doc, data = unpack(archive.read(name))
            ext = doc["asset"]["extras"]
            if ext.get("style") not in ROLES:
                continue
            role = ROLES[ext["style"]]
            assert ext["source_license"] == "CC0-1.0"
            assert role not in seen
            seen.add(role)
            tex = doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
            img = doc["textures"][tex]["source"]
            save_diffuse(image(doc, data, img), assets/f"role-{role}{'-hd' if args.hd_only else ''}.jpg", 1024 if args.hd_only else 512)
            if not args.hd_only:
                (assets/f"role-{role}-acc.glb.gz").write_bytes(
                    gzip.compress(accessory_model(doc, data), compresslevel=9, mtime=0))
        assert seen == set(ROLES.values()), seen
    for path in sorted(assets.glob("role-*")):
        print(path.name, path.stat().st_size)

if __name__ == "__main__":
    main()
