"""Original pixel layers for the cloudling doll; all wearable art uses this canvas."""
from PIL import Image, ImageDraw, ImageFilter

CANVAS = (64, 72)
WEARABLES = ('leaf', 'boat', 'scarf', 'bow', 'bag', 'lamp', 'denim', 'slicker', 'sailor', 'berry', 'beret', 'bouquet')


def sprite(weather, pose='sit'):
    im = Image.new('RGBA', CANVAS)
    d = ImageDraw.Draw(im)
    seam, shadow, fur = '#847c75', '#d8dfd5', '#fff6e7'
    ink, blush = '#564843', '#eead9f'

    # Feet and short arms peek out from behind the belly.
    for box in [(19, 59, 29, 69), (35, 59, 45, 69)]:
        d.ellipse(box, fill='#eac5a9', outline=seam)
    for box in [(11, 44, 23, 55), (41, 42, 53, 53)]:
        d.ellipse(box, fill=fur, outline=seam)
    d.ellipse((17, 36, 47, 65), fill=shadow, outline=seam)
    d.ellipse((19, 37, 45, 63), fill=fur)
    d.ellipse((24, 49, 39, 61), fill='#fffdf3')

    # A single scalloped outline keeps the overlapping cloud tufts soft.
    mask = Image.new('L', CANVAS)
    brush = ImageDraw.Draw(mask)
    for box in [(3, 23, 21, 40), (9, 13, 26, 33), (22, 7, 40, 29),
                (38, 14, 54, 33), (46, 23, 60, 39), (11, 21, 53, 45)]:
        brush.ellipse(box, fill=255)
    im.paste(seam, mask=mask.filter(ImageFilter.MaxFilter(3)))
    im.paste(shadow, mask=mask)
    # Lift the light side two pixels while staying inside the scallops.
    lit = Image.new('L', CANVAS)
    lit.paste(mask, (0, -2))
    im.paste(fur, mask=Image.composite(lit, Image.new('L', CANVAS), mask))
    d.arc((24, 11, 36, 22), 180, 288, fill='#fffdf6', width=2)
    d.arc((25, 12, 33, 20), 8, 150, fill='#eadbc6')
    for x in (16, 43):
        d.ellipse((x, 34, x+5, 37), fill=blush)
        d.point((x+1, 35), fill='#ffe1cc')

    if pose == 'laugh':
        for x in (21, 37):
            d.line([(x, 32), (x+2, 30), (x+4, 32)], fill=ink, width=2)
        d.pieslice((28, 32, 36, 39), 0, 180, fill=ink)
        d.line((31, 37, 33, 37), fill=blush)
    elif pose == 'wink':
        d.line([(20, 30), (25, 32), (20, 34)], fill=ink, width=2)
        d.ellipse((38, 28, 42, 34), fill=ink)
        d.point((39, 29), fill=fur)
        d.arc((28, 32, 36, 38), 0, 165, fill=ink, width=2)
    elif pose == 'doze':
        for x in (20, 37):
            d.arc((x, 28, x+6, 33), 0, 160, fill=ink, width=2)
        d.ellipse((29, 35, 33, 39), fill='#9e7163')
    elif pose == 'puff':
        for x in (21, 38):
            d.ellipse((x, 28, x+3, 32), fill=ink)
        for x in (15, 40):
            d.ellipse((x, 33, x+8, 39), fill=blush)
        d.line([(29, 36), (31, 35), (33, 36), (35, 35)], fill=ink, width=2)
    else:
        for x in (22, 38):
            offset = 1 if pose == 'listen' else 0
            d.rounded_rectangle((x+offset, 29, x+3+offset, 33), radius=1, fill=ink)
            d.point((x+1+offset, 30), fill='#fffdf2')
        if pose == 'listen':
            d.line((38, 26, 41, 27), fill=seam)
            d.ellipse((30, 35, 33, 38), outline=ink)
        else:
            d.line([(28, 35), (30, 37), (32, 35), (34, 37), (36, 35)], fill=ink)

    # Tiny weather charms sit in the tuft, underneath hats.
    if weather == 'sun':
        d.ellipse((39, 7, 47, 15), fill='#f5bc61', outline='#bd9258')
        d.point((41, 9), fill='#fff3bf')
    elif weather == 'rain':
        d.polygon([(43, 5), (47, 12), (46, 15), (41, 16), (39, 12)], fill='#87bec2', outline='#668c95')
    elif weather == 'night':
        d.polygon([(43, 4), (45, 9), (50, 10), (46, 13), (47, 18), (43, 15),
                   (39, 17), (40, 12), (37, 9), (42, 9)], fill='#f3cb78', outline='#b39762')
    elif weather == 'cloud':
        for x, y in [(38, 10), (41, 8), (45, 10)]:
            d.ellipse((x, y, x+5, y+5), fill='#adc9d1')
    else:
        d.polygon([(38, 14), (41, 5), (47, 5), (46, 12), (42, 15)], fill='#eaab91', outline='#be8e79')
    return im
