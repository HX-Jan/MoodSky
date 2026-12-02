"""Pixel artwork for the playable wind chimes on the garden windowsill."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / 'miniprogram/garden/assets/studio'


def window():
    im = Image.new('RGB', (320, 196))
    d = ImageDraw.Draw(im)
    for y in range(196):
        t = y / 195
        d.line((0, y, 319, y), fill=tuple(round(a+(b-a)*t) for a,b in
                                         zip((142,190,196),(255,224,184))))
    sun = '#fff0bd'
    d.ellipse((239,29,260,50),fill=sun)
    for x,y,w in [(28,39,42),(127,61,34),(271,64,31),(203,24,20)]:
        for dx,dy,r in [(0,2,4),(5,0,6),(13,-1,7),(23,1,4)]:
            d.ellipse((x+dx,y+dy,x+dx+r*2,y+dy+r),fill='#e7e7cf')
        d.line((x,y+6,x+w,y+6),fill='#e7e7cf',width=2)
    for offset,color in [(0,'#b3c9b9'),(16,'#a2bdae'),(31,'#8eaea1')]:
        peaks=[(0,125),(21,108),(42,113),(64,100),(80,105),(110,87),
               (124,89),(148,105),(174,99),(197,108),(228,85),(246,83),
               (267,97),(282,91),(319,108)]
        d.polygon([(x,y+offset) for x,y in peaks]+[(319,195),(0,195)],fill=color)
    for x,h in [(32,15),(60,22),(81,11),(118,18),(174,21),(197,14),(225,24),(273,17)]:
        y=155-h
        d.rectangle((x,y,x+19,158),fill='#ddd1b6')
        d.polygon([(x-3,y),(x+8,y-7),(x+21,y-1),(x+21,y+1),(x-3,y+1)],fill='#a99287')
        for dx in (4,12): d.rectangle((x+dx,y+5,x+dx+2,y+10),fill='#a0b7ad')
    # Side jambs and sill. Little patches of grain stay clear of the playable glass.
    for box,col in [((0,0,319,6),'#8f715d'),((0,4,319,6),'#c29b79'),
                    ((0,6,6,181),'#ae8972'),((313,6,319,181),'#ae8972'),
                    ((0,173,319,178),'#947660'),((0,175,319,178),'#e7c89c'),
                    ((0,179,319,189),'#c4a07d'),((0,190,319,195),'#997a65')]:
        d.rectangle(box,fill=col)
    for x,y,w in [(20,184,22),(34,186,8),(100,181,30),(150,186,22),(212,183,17),(275,187,16)]:
        d.line((x,y,x+w,y),fill='#b39273')
    for mirror in (False,True):
        def pleat(points, col):
            d.polygon([(319-x if mirror else x,y) for x,y in points],fill=col)
        pleat([(0,3),(46,3),(40,18),(29,36),(17,47),(17,54),(24,75),(9,70),(1,73)],'#bc9787')
        pleat([(0,4),(40,4),(32,22),(15,45),(12,51),(18,72),(7,68),(1,69)],'#efc7a6')
        pleat([(30,4),(34,4),(21,32),(13,42)],'#dcaf95')
        pleat([(10,46),(18,43),(19,47),(11,50)],'#739386')
    # Daisy pot nestled at the left of the sill.
    d.polygon([(21,159),(41,159),(39,174),(24,174)],fill='#bf8e70',outline='#906e5f')
    d.rectangle((19,157,42,161),fill='#dcaa83',outline='#98765f')
    for x,y in [(24,147),(30,138),(38,145)]:
        d.line((31,156,x,y+1),fill='#688973',width=2)
        d.ellipse((x-4,y+2,x+1,y+4),fill='#82a889')
        for dx,dy in [(0,-2),(2,0),(0,2),(-2,0)]:
            d.ellipse((x+dx-1,y+dy-1,x+dx+1,y+dy+1),fill='#fff5d8')
        d.point((x,y),fill='#ca9b5b')
    im.save(OUT/'music-window.png',optimize=True)


def chime(index):
    im=Image.new('RGBA',(72,100))
    d=ImageDraw.Draw(im)
    ink='#585d58'
    y=(20,15,12)[index]
    r=(25,21,16)[index]
    floor=y+round(r*1.6)
    d.line((36,0,36,y+3),fill='#756957',width=2)
    d.ellipse((33,y-4,38,y+2),fill='#d1a96e',outline=ink)
    shell,shine,shade,slip=[('#8bbfb8','#d6e8d1','#638f94','#80a8a0'),
                            ('#eaa38c','#ffd7b3','#c38178','#dc9984'),
                            ('#f2cd7a','#fff0bc','#d3a05e','#c5a357')][index]
    d.ellipse((36-r,y,36+r,floor+5),fill=shell,outline=ink,width=2)
    d.arc((36-r+3,y+2,36+r-3,floor+1),18,117,fill=shade,width=3)
    d.arc((36-r+4,y+4,36+r-4,floor-3),206,259,fill=shine,width=3)
    d.ellipse((36-r+4,floor-3,36+r-4,floor+4),fill=shade,outline=ink)
    # Each glass bell has a different enamel motif and a matching paper slip.
    cy=(y+floor)//2+2
    if index==0:
        d.arc((19,cy-5,34,cy+4),0,175,fill=shine,width=2)
        d.arc((33,cy-5,49,cy+4),0,178,fill=shine,width=2)
    elif index==1:
        for dx,dy in [(0,-4),(-4,-1),(-2,3),(3,3),(4,-1)]:
            d.ellipse((34+dx,cy+dy-2,38+dx,cy+dy+2),fill='#ffe6c6')
        d.ellipse((34,cy-2,38,cy+2),fill='#bd835a')
    else:
        d.polygon([(36,cy-6),(38,cy-2),(43,cy),(38,cy+2),(36,cy+6),(34,cy+2),(30,cy),(34,cy-2)],fill=shine)
    d.line((36,floor+3,36,floor+15),fill=ink)
    d.ellipse((33,floor+5,38,floor+10),fill='#ddba7d',outline=ink)
    d.polygon([(32,floor+14),(41,floor+12),(39,floor+29),(31,floor+31)],fill=slip,outline=ink)
    d.line((35,floor+18,34,floor+25),fill=shine)
    im.save(OUT/f'music-bell-{index}.png',optimize=True)


window()
for pitch in range(3):
    chime(pitch)
