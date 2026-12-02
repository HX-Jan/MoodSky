"""Build the original pixel artwork and wind-chime sample with Pillow and the Python stdlib."""
from pathlib import Path
import math
import random
import struct
import wave
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / 'miniprogram/garden/assets'
OUT.mkdir(parents=True, exist_ok=True)
PALETTES = [
    ('sun', '#a1cad2', '#fff0c9', '#527c80', '#ffd991'),
    ('cloud', '#afbfcf', '#efe6da', '#677c8d', '#fff1bf'),
    ('rain', '#819ead', '#c9dbd4', '#466872', '#c5f0e6'),
    ('dusk', '#b499b0', '#ffd4ab', '#88697d', '#ffbf85'),
    ('night', '#283c61', '#7b91a6', '#42536a', '#ffdfa3'),
]
def rgb(h):
    return tuple(bytes.fromhex(h[1:]))

def sky(top, bottom):
    im = Image.new('RGB', (320, 174))
    d = ImageDraw.Draw(im)
    for y in range(im.height):
        color = tuple(round(a + (b-a)*y/173) for a,b in zip(rgb(top), rgb(bottom)))
        d.line((0,y,319,y), fill=color)
    return im, d

def star(d, x, y, r, color):
    d.polygon([(x,y-r),(x+1,y-1),(x+r,y),(x+1,y+1),(x,y+r),(x-1,y+1),(x-r,y),(x-1,y-1)],fill=color)

def cloud(d,x,y,w,color):
    d.ellipse((x,y,x+w,y+w//5),fill=color)
    for a,r in [(.14,.10),(.34,.16),(.53,.13),(.70,.09)]:
        cx=x+w*a
        d.ellipse((cx,y-w*r,cx+w*r*2,y+w*r*.7),fill=color)

def island(d):
    edge=[(49,105),(73,95),(126,88),(190,88),(245,95),(269,103),(250,115),(222,122),(151,129),(87,121)]
    d.polygon([(49,105),(68,127),(96,132),(111,146),(126,144),(147,157),(165,151),(177,154),(205,136),(239,130),(269,103)],fill='#647c78')
    for facet,col in [
        ([(55,107),(97,118),(111,145),(91,131)],'#859781'),
        ([(99,117),(151,124),(147,156),(126,142)],'#849384'),
        ([(151,124),(184,119),(165,151),(147,156)],'#596d6d'),
        ([(185,118),(240,111),(205,136),(177,153)],'#73847c')]:
        d.polygon(facet,fill=col)
    d.polygon(edge,fill='#759677')
    d.polygon([(52,104),(74,96),(126,89),(190,89),(243,96),(265,103),(244,111),(210,117),(152,123),(92,118)],fill='#b5c898')
    d.line([(57,105),(95,117),(151,122),(213,116),(258,105)], fill='#d4d9a9',width=2)
    d.polygon([(106,103),(128,99),(166,99),(181,96),(194,96),(171,103),(139,104),(123,109),(138,119),(129,120)],fill='#e1cfaa')
    rnd=random.Random(41)
    for _ in range(86):
        x,y=rnd.randrange(70,241),rnd.randrange(95,117)
        if ((x-155)/95)**2+((y-105)/16)**2 < .88 and not 103<x<177:
            d.line((x,y,x+2,y-1),fill=rnd.choice(['#769b75','#a5b689','#ece1b3']))
    for x,y in [(81,105),(91,102),(210,111),(222,104),(200,113)]:
        d.line((x,y,x,y-4),fill='#557c72'); d.rectangle((x-1,y-6,x+1,y-4),fill='#fff0c9')
    # A glazed conservatory with a copper ridge and individual window panes.
    d.polygon([(176,95),(176,76),(190,63),(204,75),(204,96)],fill='#8dbab6',outline='#4c706f')
    d.polygon([(190,63),(215,65),(228,77),(204,75)],fill='#c5d7c4',outline='#638481')
    d.polygon([(204,75),(228,77),(228,92),(204,96)],fill='#9cbbb1',outline='#547572')
    for x in [180,187,195,201]: d.line((x,77,x,94),fill='#648783')
    for x in [210,217,223]: d.line((x,77,x,93),fill='#678582')
    d.line((177,83,203,83),fill='#597b76'); d.line((204,84,228,84),fill='#607c74')
    d.line((190,63,215,65),fill='#d9ae7e',width=2)
    d.rectangle((187,84,193,95), fill='#4e746e'); d.rectangle((189,86,192,94),fill='#7e9b85')
    for x,y in [(84,91),(96,96),(235,95)]:
        d.rectangle((x-1,y-6,x+1,y+3),fill='#806b56')
        d.ellipse((x-6,y-19,x+5,y-4),fill='#628873')
        d.ellipse((x-5,y-18,x+1,y-8),fill='#91ab81')

def sprite(id):
    im=Image.new('RGBA',(64,54)); d=ImageDraw.Draw(im)
    d.ellipse((14,45,29,50),fill='#b1cecb'); d.ellipse((36,45,49,50),fill='#b1cecb')
    for dy,c in [(2,'#849eaa'),(0,'#d7e3e3'),(-2,'#fff8e9')]:
        for x,y,r in [(14,33,11),(24,25,13),(36,21,14),(47,28,12),(52,35,9)]:
            d.ellipse((x-r,y-r+dy,x+r,y+r+dy),fill=c)
        d.rounded_rectangle((9,28+dy,57,44+dy),radius=8,fill=c)
    d.rectangle((23,29,25,32),fill='#35575f'); d.rectangle((39,29,41,32),fill='#35575f')
    d.line([(29,34),(32,36),(35,34)],fill='#577479')
    d.line((17,34,21,34),fill='#e4b9a8',width=2); d.line((43,34,47,34),fill='#e4b9a8',width=2)
    if id=='sun': d.ellipse((37,1,47,11),fill='#e8aa53')
    elif id=='rain': d.polygon([(40,0),(35,9),(40,12),(44,8)],fill='#7dbabd')
    elif id=='night': star(d,42,6,6,'#ecc479')
    elif id=='cloud': cloud(d,34,7,17,'#a9c2d0')
    else: d.polygon([(36,11),(42,0),(48,3),(45,10)],fill='#ecaf95')
    return im

for id,top,bottom,ridge,sun in PALETTES:
    im,d=sky(top,bottom)
    d.ellipse((245,17,267,39),fill=sun)
    for x,y,w in [(19,43,53),(172,25,34),(267,59,48),(113,52,26)]:
        cloud(d,x,y,w, '#e1e8df' if id!='night' else '#8c9dad')
    rnd=random.Random(11)
    for _ in range(21):
        x,y=rnd.randrange(0,320),rnd.randrange(6,81)
        if id=='rain': d.line((x,y,x-2,y+4),fill='#c8e1da')
        elif id=='night': star(d,x,y,2,'#ddcfaa')
    for off,col in [(0,ridge),(14,'#a4bab1' if id!='night' else '#566d80')]:
        d.polygon([(0,110+off),(0,72+off),(25,71+off),(53,58+off),(85,76+off),(122,67+off),(163,79+off),(200,70+off),(232,77+off),(277,55+off),(320,68+off),(320,111+off)],fill=col)
    for x,y,w in [(-25,117,118),(230,135,122),(20,153,79),(205,159,57)]:
        cloud(d,x,y,w,'#eaebe0' if id!='night' else '#8ba0ac')
    island(d)
    im.save(OUT/f'scene-{id}.png',optimize=True)
    pet=sprite(id); pet.save(OUT/f'pet-{id}.png',optimize=True)
    if id=='sun':
        thumb=im.copy();thumb.paste(pet,(105,54),pet)
        thumb.crop((48,40,270,153)).resize((222,113)).save(OUT.parents[1]/'assets/garden-preview.png')

# Six illustrated square weather stamps. Each quadrant is a playable piece.
titles=['sun','bridge','rain','star','rainbow','bell']
for n,key in enumerate(titles):
    _,a,b,r,c=PALETTES[[0,1,2,4,3,0][n]]
    im,d=sky(a,b); im=im.crop((0,0,144,144)); d=ImageDraw.Draw(im)
    cloud(d,-9,38,65,'#ebeee1');cloud(d,88,59,71,'#e5eadf')
    if key=='rainbow':
        for j,color in enumerate(['#ce8e85','#dfb07e','#e5d19a','#98b4a0','#8ba2b4']):
            d.arc((12+j*4,25+j*4,138-j*4,149-j*4),180,360,fill=color,width=4)
    elif key=='bell':
        d.line((72,4,72,52),fill='#776853',width=3)
        d.polygon([(72,40),(52,53),(46,80),(98,80),(92,53)],fill='#b79059')
        d.rectangle((46,77,98,82),fill='#ead4a1');d.line((72,80,72,118),fill='#7b795c',width=2)
        d.polygon([(68,91),(81,88),(77,113),(66,117)],fill='#6d9d95')
    elif key=='bridge':
        d.arc((8,52,140,159),180,360,fill='#af866b',width=9)
        for x in range(14,141,13):d.line((x,76,x,97),fill='#917e69',width=3)
        d.line((6,76,140,76),fill='#dbbe95',width=4)
    elif key=='rain':
        cloud(d,25,51,93,'#e2e9de')
        for x,y in [(34,76),(52,83),(70,71),(86,85),(106,74)]:d.polygon([(x,y),(x-5,y+12),(x-1,y+15),(x+4,y+11)],fill='#54899b')
    elif key=='star':
        for x,y,radius in [(28,76,5),(64,46,12),(88,77,8),(122,54,5)]:
            star(d,x,y,radius,'#ffd88a')
        d.line([(28,76),(64,46),(88,77),(122,54)],fill='#decc9d')
    else:
        d.ellipse((47,27,99,79),fill='#ffe1a3')
        for i in range(12):
            v=math.pi*i/6
            d.line((73+31*math.cos(v),53+31*math.sin(v),73+37*math.cos(v),53+37*math.sin(v)),fill='#ebbc75',width=2)
    d.polygon([(0,121),(31,108),(58,116),(93,101),(143,117),(143,144),(0,144)],fill=r)
    for j in range(4):
        x,y=(j%2)*72,(j//2)*72
        im.crop((x,y,x+72,y+72)).save(OUT/f'{key}-{j}.png',optimize=True)

rate=16000
with wave.open(str(OUT/'chime.wav'),'wb') as audio:
    audio.setparams((1,2,rate,0,'NONE','not compressed'))
    audio.writeframes(b''.join(struct.pack('<h',round(4600*(math.sin(t*2*math.pi*660)+.36*math.sin(t*2*math.pi*990))*min(1,t*65)*math.exp(-8*t))) for t in (i/rate for i in range(rate))))
