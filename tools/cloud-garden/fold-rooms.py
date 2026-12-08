"""Export the editable room SVGs to pixel-aligned mini program layers."""
import copy
import io
import json
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "docs/features/cloud-garden/clay/artwork"
DEST = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "miniprogram/garden/assets/studio"
LAYERS = ["book-cover", "floor-left", "floor-right", "wall-left", "wall-right",
          "furniture-left", "furniture-right", "plant"]
ET.register_namespace("", "http://www.w3.org/2000/svg")
NODE_RENDER = """
const fs=require('node:fs'),{Resvg}=require('@resvg/resvg-js');
const jobs=JSON.parse(fs.readFileSync(0,'utf8'));
for(const job of jobs){
 const png=new Resvg(job.svg,{fitTo:{mode:'width',value:job.width},font:{loadSystemFonts:false}}).render().asPng();
 const size=Buffer.alloc(4);size.writeUInt32BE(png.length);process.stdout.write(size);process.stdout.write(png);
}
"""

def export_room(name):
    master = ET.parse(ART / (name + ".svg")).getroot()
    groups = {g.get("id") for g in master if g.tag.endswith("}g")}
    missing = set(LAYERS) - groups
    if missing:
        raise ValueError(f"{name} is missing named layers {sorted(missing)}")
    files, jobs = [], []
    for layer in [None] + LAYERS:
        svg = copy.deepcopy(master)
        if layer:
            for elem in list(svg):
                if elem.tag.endswith("}g") and elem.get("id") != layer:
                    svg.remove(elem)
        width = 550 if layer is None else 364
        filename = f"room-{name}" if layer is None else f"{name}-{layer}"
        files.append(DEST / (filename + ".png"))
        jobs.append({"svg": ET.tostring(svg, encoding="unicode"), "width": width})
    batch = subprocess.run(["node", "-e", NODE_RENDER], cwd=ROOT, check=True,
                           input=json.dumps(jobs).encode(), stdout=subprocess.PIPE)
    data = io.BytesIO(batch.stdout)
    for file in files:
        size = int.from_bytes(data.read(4), "big")
        png = Image.open(io.BytesIO(data.read(size))).convert("RGBA")
        png.quantize(colors=180, method=Image.Quantize.FASTOCTREE).save(file, optimize=True)

for room in ("closet", "music", "photo"):
    export_room(room)
