"""Pack orthographic miniature renders into antialiased, size-bounded PNG assets."""
import json
import sys
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw
from clay_studio_art import paint

root = Path(sys.argv[1])
for job in json.loads(sys.stdin.buffer.readline()):
    width, height = job['w'], job['h']
    art = Image.frombytes('RGBA', (width, height), sys.stdin.buffer.read(width * height * 4))
    if job['background']:
        top, bottom = (bytes.fromhex(color) for color in job['background'])
        sky = Image.new('RGB', art.size)
        draw = ImageDraw.Draw(sky)
        for y in range(height):
            t = y / max(1, height - 1)
            color = tuple(round(a + (b - a) * t) for a, b in zip(top, bottom))
            draw.line((0, y, width, y), fill=color)
        sky.paste(art, mask=art.getchannel('A'))
        art = sky
    def save(image, name):
        size = tuple(round(d * 0.74) for d in image.size)
        image = image.resize(size, Image.Resampling.LANCZOS)
        image.save(root / (name + '.png'), optimize=True)
    if job['split']:
        for n in range(4):
            x, y = n % 2 * width // 2, n // 2 * height // 2
            save(art.crop((x, y, x + width // 2, y + height // 2)), job['name'] + '-' + str(n))
    else:
        save(art, job['name'])

if '--layers-only' in sys.argv:
    sys.exit(0)

paint(root)
subprocess.run([sys.executable, str(Path(__file__).with_name("fold-rooms.py")), str(root / "studio")], check=True)
