"""Hand-shaped curves and softly shaded surfaces for the two interactive props."""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

S = 2
def rgb(h):
    return np.array(tuple(bytes.fromhex(h)), dtype=float)

class Studio:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.im = Image.new('RGBA', (w*S, h*S))
        self.y, self.x = np.mgrid[:h*S, :w*S] / S

    @staticmethod
    def path(start, *steps):
        pts = [start]
        for step in steps:
            if len(step) == 2:
                pts.append(step)
                continue
            a, b = pts[-1]
            x1,y1,x2,y2,x3,y3=step
            for i in range(1,19):
                t=i/18; u=1-t
                pts.append((u**3*a+3*u*u*t*x1+3*u*t*t*x2+t**3*x3,
                            u**3*b+3*u*u*t*y1+3*u*t*t*y2+t**3*y3))
        return pts

    def surface(self, pts, light, dark, shine=None):
        mask=Image.new('L',self.im.size)
        xy=[(round(x*S),round(y*S)) for x,y in pts]
        ImageDraw.Draw(mask).polygon(xy,fill=255)
        box=mask.getbbox()
        if not box:
            return
        left,top,right,bottom=box
        u=(self.x[top:bottom,left:right]-left/S)/max(1,(right-left)/S)
        v=(self.y[top:bottom,left:right]-top/S)/max(1,(bottom-top)/S)
        t=np.clip(.06+.22*u+.54*v+.17*u*u+.08*np.cos((u+.18)*math.pi*2),0,1)
        t=t[:,:,None]
        color=rgb(light)*(1-t)+rgb(dark)*t
        if shine:
            l,k=shine
            g=np.exp(-((u-l)/.22)**2-((v-k)/.24)**2)[:,:,None]
            color+=g*16
        layer=Image.fromarray(np.uint8(np.clip(color,0,255)),'RGB')
        self.im.paste(layer,(left,top),mask.crop(box))

    def line(self,pts,color,width=1):
        pen=ImageDraw.Draw(self.im)
        c=tuple(bytes.fromhex(color))
        n=max(1,round(width*S)); coords=[(round(x*S),round(y*S)) for x,y in pts]
        pen.line(coords, fill=c,width=n,joint='curve')
        for x,y in [coords[0],coords[-1]]:
            pen.ellipse((x-n/2,y-n/2,x+n/2,y+n/2),fill=c)

    def oval(self,x,y,rx,ry,light,dark):
        pts=[(x+rx*math.cos(i*math.pi/48),y+ry*math.sin(i*math.pi/48)) for i in range(96)]
        self.surface(pts,light,dark,(.32,.25))

    def save(self,path,w,h):
        self.im.resize((w,h),Image.Resampling.LANCZOS).save(path,optimize=True)

def parasol(dest):
    art=Studio(256,256);p=art.path
    # The grip bends back into the right mitten at (139,195) in the registered square.
    handle=p((104,28),(124,67,158,124,175,163),(181,177,181,198,168,203),(157,207,143,203,139,195))
    art.line(handle,'975f51',5.5)
    art.line([(x-1,y-.4) for x,y in handle],'e4aa7e',2)
    apex=(106,18)
    edge=[(7,84),(37,82),(82,88),(134,88),(186,77),(222,65)]
    bounds=[
        p(apex,(70,20,24,42,7,84)),p(apex,(78,22,47,48,37,82)),
        p(apex,(95,24,84,56,82,88)),p(apex,(116,32,131,64,134,88)),
        p(apex,(140,25,172,45,186,77)),p(apex,(159,20,199,37,222,65))]
    colors=[('efaaa3','b96778'),('ffe3c8','e5afab'),('f3aaa3','c86f82'),
            ('ffe7cf','e6b6b5'),('efa19d','be6980')]
    for i,(light,dark) in enumerate(colors):
        a,b=edge[i],edge[i+1]
        dx=b[0]-a[0]
        scallop=p(a,(a[0]+dx*.28,a[1]-6,a[0]+dx*.66,b[1]-8,b[0],b[1]))
        art.surface(bounds[i]+scallop+list(reversed(bounds[i+1])),light,dark,(.35,.28))
        art.line(scallop,'a96874',2.7);art.line([(x,y-1.5) for x,y in scallop],'ffe8cb',1.8)
    for seam in bounds[1:-1]:
        art.line(seam,'cd8586',1.4)
        art.line([(x-1,y) for x,y in seam],'f6ccc0',.85)
    for x,y in [(47,64),(69,42),(101,55),(120,69),(158,45),(170,62),(26,68),(194,54)]:
        art.oval(x,y,1.7,2.2,'fff0d8','e8b898')
    for x,y in edge:
        art.oval(x,y+.35,1.8,2,'f7dbab','d5a26e')
    art.oval(106,16.8,4.7,4.5,'ffe6a0','c6986c')
    art.save(dest/'berry-parasol.png',248,248)
    icon=art.im.crop((0,7*S,227*S,212*S))
    icon.thumbnail((122,122),Image.Resampling.LANCZOS)
    holder=Image.new('RGBA',(132,132));holder.alpha_composite(icon,((132-icon.width)//2,(132-icon.height)//2));holder.save(dest/'umbrella.png',optimize=True)

def chime(dest,index):
    art=Studio(128,226);p=art.path
    y=[57,43,29][index]
    colors=[('d5eff3','78aabf','507d94'),('ffe0cf','d794a2','ab6e84'),('e1f1cd','95b59c','649386')][index]
    pale,tone,edge=colors
    art.line(p((63,0),(62,14,64,y-8,63,y)), '9d7769',2.3)
    art.oval(63,y-3,4.3,5.3,'ffe5a2','c08a5e')
    shell=p((63,y),(44,y,34,y+17,32,y+36),(30,y+48,26,y+55,20,y+61),
            (33,y+74,88,y+78,106,y+61),(102,y+53,96,y+49,94,y+36),(91,y+17,82,y+1,63,y))
    art.surface(shell,pale,tone,(.27,.24))
    art.oval(63,y+61,42,8.5,edge,tone)
    art.line(p((23,y+61),(39,y+68,84,y+72,103,y+60)),'f7dfba',2.3)
    art.line(p((48,y+9),(40,y+16,38,y+23,37,y+30)),'fff1df',1.7)
    if index==0:
        art.surface(p((66,y+23),(49,y+23,49,y+43,65,y+43),(72,y+43,76,y+38,77,y+35),(67,y+41,54,y+31,66,y+23)),'fff1b7','e0b679')
    elif index==1:
        for i in range(5):
            t=i*math.tau/5
            art.oval(64+5.8*math.cos(t),y+35+5.8*math.sin(t),4.5,4.5,'fff1ce','edc6ac')
        art.oval(64,y+35,3.0,3.0,'fce39c','ddae76')
    else:
        art.surface(p((54,y+42),(53,y+29,62,y+22,76,y+22),(74,y+35,65,y+42,54,y+42)), 'f6f0bb','bed19a')
        art.line([(55,y+40),(69,y+29)],'95ac83',1)
    art.line(p((63,y+60),(62,y+75,70,y+90,64,y+100)),edge,1.5)
    art.oval(63,y+72,4.5,5,'f8dca8','bd9167')
    tail=p((63,y+97),(72,y+102,75,y+108,74,y+119),(74,y+129,81,y+135,80,y+140),(72,y+140,65,y+138,60,y+135),(63,y+120,53,y+114,59,y+103),(63,y+97))
    art.surface(tail,pale,tone,(.24,.28))
    art.line(p((61,y+113),(65,y+117,67,y+122,67,y+127)),edge,1)
    art.save(dest/('music-bell-'+str(index)+'.png'),128,226)
    if index==1:
        icon=art.im.crop((12*S,(y-12)*S,114*S,(y+146)*S))
        icon.thumbnail((100,119),Image.Resampling.LANCZOS)
        tile=Image.new('RGBA',(130,130));tile.alpha_composite(icon,((130-icon.width)//2,5));tile.save(dest/'chime.png',optimize=True)

def window(dest):
    w,h=520,308; art=Studio(w,h);p=art.path
    art.surface([(0,0),(w,0),(w,h),(0,h)],'d7d8ef','f2c5af')
    art.oval(400,84,29,29,'fff1cb','f4d8b8')
    art.surface(p((0,204),(85,157,112,223,183,196),(273,149,303,201,382,180),(436,167,478,196,520,166),(520,281),(0,281)),'c4cbd6','adb6c6')
    art.surface(p((0,226),(68,182,134,221,199,221),(312,220,333,181,414,203),(456,213,490,196,520,195),(520,284),(0,284)),'afc7bc','94b2a8')
    for x in [9,505]:
        art.surface([(x,0),(x+8,0),(x+8,h),(x,h)],'fff1d9','d1ac96')
    art.surface([(0,0),(w,0),(w,12),(0,12)],'f6debf','c29d84')
    art.surface([(0,257),(w,257),(w,282),(0,282)],'f6dcc4','deb99f')
    art.surface([(0,282),(w,282),(w,h),(0,h)],'d6b39d','bd9990')
    for x,y in [(20,272),(200,267),(354,274)]:art.line(p((x,y),(x+14,y-1,x+24,y+1,x+42,y)), 'd9b69c',1)
    for x,y,r in [(75,230,13),(57,222,11),(49,237,9)]:
        art.line([(61,257),(x,y)],'739689',2)
        art.oval(x,y,r,r*.6,'aecab3','82aa9c')
    art.surface(p((46,243),(73,243),(71,262),(68,268,51,268,49,261),(46,243)),'f5d0b3','d39d8e')
    art.oval(59,243,14,3,'f5d9be','d5ab93')
    art.save(dest/'music-window.png',520,308)

def paint(root):
    dest=Path(root)/'studio'
    parasol(dest)
    for i in range(3):
        chime(dest,i)
    window(dest)
