"""Draw aligned costume layers, handheld props and the three bell pitches."""
from pathlib import Path
from PIL import Image, ImageDraw
from cloudling import CANVAS, WEARABLES, sprite
import math
import struct
import wave

OUT = Path(__file__).resolve().parents[2] / 'miniprogram/garden/assets/studio'
OUT.mkdir(parents=True, exist_ok=True)
ink, cream, gold, coral, teal, leaf = '#594d46', '#fff3d3', '#f3c265', '#c77468', '#598a86', '#93ac78'

def draw(name):
    im = Image.new('RGBA', CANVAS if name in WEARABLES or name == 'ears' else (64, 54))
    d = ImageDraw.Draw(im)
    def poly(points, fill):
        d.polygon(points,fill=fill,outline=ink)
    def line(points, fill=ink, width=2):
        d.line(points,fill=fill,width=width)
    def oval(box, fill):
        d.ellipse(box,fill=fill,outline=ink)
    def rect(box, fill):
        d.rounded_rectangle(box,radius=3,fill=fill,outline=ink)
    if name=='leaf':
        poly([(5,21),(12,16),(20,7),(34,3),(49,8),(59,18),(51,21),(35,16),(16,21)],gold)
        line([(10,19),(34,10),(50,16)],'#ae853f',1)
        line([(33,7),(36,1),(41,2)],teal,2)
    elif name=='boat':
        poly([(5,12),(20,14),(34,2),(46,14),(58,10),(50,22),(16,22)],cream)
        line([(20,14),(34,17),(46,14)],coral)
    elif name=='scarf':
        poly([(18,43),(32,46),(46,43),(44,48),(30,51),(19,47)],coral)
        poly([(22,48),(29,49),(25,57),(19,55)],coral)
        for x in range(23,44,5):
            line([(x,46),(x-1,48)],'#f9c6a8',1)
        line([(20,53),(25,54)],'#f9c6a8',1)
    elif name=='bow':
        poly([(20,43),(30,46),(30,50),(20,52)],teal)
        poly([(44,43),(33,46),(33,50),(44,52)],teal)
        oval((29,45,34,50),gold)
    elif name=='bag':
        line([(19,44),(15,49),(11,56)],ink,2)
        rect((5,54,19,65),'#b88458')
        poly([(6,55),(18,55),(12,60)],gold)
        line([(11,60),(13,60)],cream,1)
    elif name=='lamp':
        d.arc((45,47,56,62),180,360,fill=ink,width=2)
        oval((44,54,59,68),gold)
        line([(50,56),(50,64)],cream)
    elif name in ('chime','bowbell'):
        line([(32,3),(32,12)]);poly([(32,9),(43,16),(46,28),(17,28),(23,16)],gold)
        line([(17,28),(46,28)],ink,3);line([(31,30),(31,41)]);poly([(27,37),(37,35),(34,49),(26,50)],teal)
    elif name in ('pinwheel','vane'):
        line([(32,22),(32,50)],ink,3)
        for pts,col in [([(32,23),(13,19),(19,7)],coral), ([(32,23),(36,5),(49,12)],gold), ([(32,23),(52,25),(45,39)],teal), ([(32,23),(28,41),(16,34)],cream)]:
            poly(pts,col)
        oval((29,20,35,26),gold)
        if name=='vane': poly([(13,9),(43,9),(43,6),(54,12),(43,17),(43,14),(13,14)],gold)
    elif name in ('sprout','flower','pot'):
        poly([(16,31),(48,31),(42,50),(22,50)],'#c18865');rect((14,28,50,34),'#d9a484')
        line([(32,28),(31,13)],teal,3);oval((16,12,31,21),leaf);oval((31,8,46,17),'#7da27f')
        if name=='flower':
            for x,y in [(25,8),(32,4),(37,9),(33,14),(26,14)]: oval((x-5,y-5,x+4,y+4),coral)
            oval((27,7,34,14),gold)
    elif name=='telescope':
        line([(31,29),(19,49)]);line([(31,29),(46,49)])
        poly([(12,26),(44,8),(49,16),(16,32)],teal);poly([(42,7),(48,4),(54,15),(48,18)],gold)
    elif name=='prism':
        poly([(33,6),(53,42),(10,42)],'#a5c8cb');poly([(33,6),(34,38),(10,42)],'#d7e4c7');line([(34,38),(53,42)],ink)
    elif name=='lantern':
        d.arc((23,1,40,23),180,360,fill=ink,width=2);rect((17,13,47,42),gold)
        for x in [22,32,42]: line([(x,15),(x,40)],'#bb8851',1)
        line([(17,14),(47,14)],ink,3);line([(18,42),(46,42)],ink,3);line([(32,43),(32,50)],coral,3)
    elif name=='moon':
        poly([(40,5),(34,14),(33,23),(39,30),(51,32),(57,29),(52,38),(43,44),(29,44),(18,37),(14,25),(18,15),(27,8)],'#ecd99a')
    elif name=='tree':
        rect((28,24,36,49),'#ad8366');oval((8,10,35,35),leaf);oval((23,2,46,32),'#82a680');oval((30,13,56,36),leaf)
    elif name=='curtain':
        rect((10,6,54,47),cream);rect((15,10,49,43),'#a8cbd1');line([(32,10),(32,43)])
        poly([(13,9),(29,9),(22,26),(22,42),(13,44)],coral);poly([(51,9),(34,9),(42,26),(42,42),(51,44)],coral)
    elif name=='umbrella':
        line([(32,15),(32,45),(36,48),(40,44)],ink,3)
        poly([(3,25),(8,17),(20,8),(32,5),(46,10),(57,18),(61,26),(50,24),(40,28),(30,24),(20,28),(12,24)],leaf)
        line([(8,24),(32,8),(40,25)],'#5c805a',1)
    elif name=='ears':
        oval((14,0,25,22),cream);oval((34,0,45,21),cream)
        d.ellipse((17,3,21,15),fill='#e7af9b');d.ellipse((37,3,41,14),fill='#e7af9b')
    elif name=='tuft':
        oval((19,18,44,37),cream)
    elif name=='breeze':
        paths = [[(3,23),(13,23),(22,18),(31,18),(39,22),(49,22),(55,18),(55,14),(51,12),(48,14)],
                 [(13,30),(23,26),(32,26),(41,31),(48,31)]]
        for path in paths:
            line(path,'#557d78',4)
            line(path,'#def4df',2)
        poly([(15,13),(18,6),(28,5),(24,12)],leaf)
        poly([(41,40),(45,33),(54,34),(50,40)],'#e3b16a')
    elif name=='starlight':
        poly([(30,7),(35,19),(48,21),(38,30),(41,43),(30,36),
              (18,43),(20,30),(11,21),(25,19)],gold)
        line([(24,22),(29,20),(31,15)],cream,2)
        for x,y in [(8,12),(51,9),(54,33)]:
            d.polygon([(x,y-4),(x+1,y-1),(x+4,y),(x+1,y+1),(x,y+4),
                       (x-1,y+1),(x-4,y),(x-1,y-1)],fill=cream,outline='#b18a4a')
    elif name=='watering-can':
        d.arc((36,13,55,36),240,95,fill=ink,width=4)
        poly([(13,29),(6,21),(3,24),(13,38),(21,40)],teal)
        rect((17,22,44,43),'#92b7a7')
        oval((17,19,44,25),'#c3d8b6')
        line([(22,29),(22,36)],cream,2)
        line([(4,31),(2,34)],'#73a7b1',2)
    elif name=='camera':
        rect((9,15,55,43),'#90b3a6');rect((17,10,28,17),gold);oval((23,18,42,38),cream);oval((27,22,38,34),teal)
    elif name=='hanger':
        d.arc((25,5,38,19),175,470,fill=ink,width=3)
        line([(31,17),(31,22),(6,36),(9,41),(56,41),(59,36),(31,22)],ink,3)
    elif name=='clay':
        oval((6,23,58,42),cream);oval((22,18,41,36),cream);line([(18,31),(19,31)]);line([(42,31),(43,31)])
    im.save(OUT/(name+'.png'),optimize=True)
    if name in WEARABLES:
        im.crop(im.getbbox()).save(OUT/('card-'+name+'.png'),optimize=True)

for name in ('leaf','boat','scarf','bow','bag','lamp','chime','pinwheel','vane','sprout','flower','pot','telescope','prism','lantern','moon','tree','curtain','umbrella','ears','tuft','breeze','starlight','watering-can','camera','hanger','clay'):
    draw(name)
for i,hz in enumerate((392,494,587)):
    with wave.open(str(OUT/f'note-{i}.wav'),'wb') as sound:
        sound.setparams((1,2,16000,0,'NONE','not compressed'))
        data=[]
        for tick in range(9600):
            t=tick/16000
            y=(math.sin(2*math.pi*hz*t)+0.22*math.sin(4*math.pi*hz*t))*math.exp(-7*t)*min(1,t*80)
            data.append(struct.pack('<h',round(5100*y)))
        sound.writeframes(b''.join(data))

# Keep the photographed expression legible in each of the three small prints.
for sky in ('sun','rain','cloud','dusk','night'):
    for pose in ('laugh','listen'):
        sprite(sky, pose).save(OUT/f'{pose}-{sky}.png',optimize=True)
