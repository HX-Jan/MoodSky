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
    elif name=='denim':
        poly([(19,45),(23,45),(24,50),(39,50),(40,45),(44,45),(44,58),(46,63),
              (43,66),(34,66),(32,63),(30,66),(20,66),(17,63),(19,55)],'#769ca8')
        rect((25,52,37,59),'#94b8bf')
        for x in (22,40): d.point((x,49),fill=gold)
        line([(20,63),(27,63)],cream,1)
        line([(36,63),(43,63)],cream,1)
    elif name=='slicker':
        poly([(21,44),(31,47),(42,44),(50,48),(52,54),(45,56),(47,64),(17,64),
              (19,55),(13,54),(14,48)],'#e8b84f')
        poly([(22,44),(31,47),(27,51),(20,47)],cream)
        poly([(42,44),(32,47),(36,51),(43,47)],cream)
        line([(32,49),(32,63)],'#ba884a',1)
        for y in (53,58): d.rectangle((33,y,34,y+1),fill=ink)
        line([(20,56),(26,57)],cream,2)
    elif name=='sailor':
        poly([(20,44),(31,47),(42,44),(51,48),(49,54),(44,55),(44,63),(19,63),
              (19,54),(13,53),(14,48)],'#fff1d8')
        for y in (55,59): line([(20,y),(43,y)],'#7199ab',2)
        poly([(20,44),(31,47),(42,44),(39,49),(32,54),(23,49)],'#527b94')
        line([(24,47),(32,51),(39,47)],cream,1)
        poly([(32,51),(35,52),(34,58),(30,55)],coral)
    elif name=='berry':
        line([(21,44),(26,53)],leaf,3)
        line([(42,44),(37,53)],leaf,3)
        poly([(23,49),(40,49),(41,55),(48,62),(45,65),(39,64),(35,66),(29,64),
              (24,66),(17,63),(19,57)],'#cf797d')
        for x,y in [(22,57),(26,61),(38,62),(42,58),(33,59)]:
            d.point((x,y), fill=cream)
        poly([(28,52),(36,52),(35,56),(32,58),(29,56)],'#f2bab0')
        line([(29,52),(35,52)],leaf,2)
    elif name=='beret':
        poly([(9,17),(11,12),(21,7),(35,5),(48,6),(54,10),(53,16),(44,19),
              (20,22),(12,21)],'#bb816b')
        poly([(14,19),(48,14),(47,18),(18,23)],'#966653')
        line([(31,7),(31,3),(34,1)],ink,2)
        line([(17,13),(25,9),(36,8)],'#e3ac8a',1)
    elif name=='bouquet':
        poly([(45,51),(62,47),(57,64),(53,66)],'#dfb990')
        for x,y in [(48,47),(54,43),(59,47)]:
            line([(x,y),(54,60)],teal,1)
            for dx,dy in [(-2,0),(0,-2),(2,0),(0,2)]:
                d.ellipse((x+dx-1,y+dy-1,x+dx+1,y+dy+1),fill=cream)
            d.point((x,y),fill='#c18f40')
        line([(51,59),(57,58)],coral,2)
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

for name in (*WEARABLES,'chime','pinwheel','vane','sprout','flower','pot','telescope','prism','lantern','moon','tree','curtain','ears','tuft','breeze','starlight','watering-can','camera','hanger','clay'):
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
    for pose in ('laugh','listen','wink','doze','puff'):
        sprite(sky, pose).save(OUT/f'{pose}-{sky}.png',optimize=True)

for face in ('sit', 'laugh', 'wink', 'doze', 'puff'):
    sprite('cloud', face).crop((2, 7, 62, 46)).save(OUT/f'face-{face}.png', optimize=True)

# Scene coordinates are shared with the doll at (18, 39); its right paw is at (68, 87).
parasol = Image.new('RGBA', (112, 112))
pen = ImageDraw.Draw(parasol)
shaft = [(58, 12), (67, 24), (78, 40), (77, 60), (71, 79), (68, 88)]
pen.line(shaft, fill='#705f53', width=3, joint='curve')
pen.line(shaft, fill='#be9476', width=1, joint='curve')
rim = [(5,37),(8,29),(15,21),(26,14),(39,10),(53,8),(66,10),(80,16),
       (91,24),(99,32),(103,38),(99,40),(93,38),(87,36),(80,37),(75,41),
       (69,39),(62,37),(55,38),(49,42),(43,38),(36,37),(30,38),(25,41),
       (19,38),(14,37),(8,40),(5,40)]
pen.polygon(rim, fill='#e7a097', outline='#865c58')
pen.polygon([(7,36),(12,27),(22,18),(39,12),(50,10),(38,19),(30,29),(25,39),
             (18,35),(13,35)], fill='#f4bca7')
pen.polygon([(50,12),(39,22),(32,34),(30,37),(37,35),(44,36),(49,39),
             (51,27),(55,11)], fill='#edaa9b')
pen.polygon([(57,11),(64,19),(70,29),(75,39),(82,35),(89,34),(85,26),
             (75,18),(65,13)], fill='#f5b5a3')
pen.line([(7,39),(14,36),(20,37),(25,40),(31,37),(37,36),(43,37),(49,41),
          (55,37),(62,36),(69,38),(75,40),(81,36),(87,35),(93,36),(100,39)],
         fill='#ffe3c3', width=2)
for x,y in [(17,28),(26,20),(35,28),(44,17),(46,31),(58,21),(63,31),(72,22),(82,29),(92,32)]:
    pen.line((x,y,x-1,y+2), fill='#fff0c8', width=2)
pen.polygon([(38,13),(44,9),(50,8),(47,5),(54,7),(59,5),(58,8),
             (68,11),(62,13),(57,11),(52,16),(50,12),(44,14)], fill='#88a57b', outline='#5b7861')
pen.line([(53,9),(55,4),(60,3)], fill='#648367', width=2)
parasol.save(OUT/'berry-parasol.png',optimize=True)
# Use the same canopy in the activity picker.
parasol.crop((2,0,108,88)).resize((64,54), Image.Resampling.NEAREST).save(OUT/'umbrella.png',optimize=True)
