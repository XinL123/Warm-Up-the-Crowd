"""Turns a finished picture of the crowd into a colour layer that sits under the line drawing.

  python3 tools/build_styles.py name=/path/to/picture.png [...]   -> styles/name.webp

1. The picture is nudged into place: its lines are matched to crowd.png block by
   block and the small drift (a few px) is warped away.
2. Its own lines are lifted out and filled with the colour beside them, person by
   person, so crowd.png stays the only line art and nothing is ever doubled.
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..')
base = Image.open(os.path.join(ROOT, 'crowd.png')).convert('L'); W, H = base.size
ids = np.array(Image.open(os.path.join(ROOT, 'crowd-map.png')))[..., 0].astype(np.int32)

# sunglasses: black lenses in thin pale frames, taken from the picture as they are
KEEP = [(403, 470, 490, 504), (523, 802, 611, 838), (227, 955, 331, 994), (323, 23, 381, 48), (737, 15, 807, 42)]

def lines(im, k=11):
    """How much darker than its surroundings each pixel is: thin dark strokes, not dark areas."""
    c = im.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))
    return np.clip(np.array(c).astype(np.float32) - np.array(im), 0, 255) / 255
def box(a, r):
    c = np.pad(a, r + 1, mode='constant').cumsum(0).cumsum(1); n = 2 * r + 1
    return c[n:, n:][:H, :W] - c[:-n, n:][:H, :W] - c[n:, :-n][:H, :W] + c[:-n, :-n][:H, :W]
def smooth(a, r): return box(a, r) / (2 * r + 1) ** 2

def drift(pic, reach=5):
    A, B = lines(base), lines(pic); S = np.s_[::16, ::16]; r = 34
    AA, BB = box(A * A, r), box(B * B, r)
    best = np.full(A[S].shape, -1, np.float32); dx = np.zeros_like(best); dy = np.zeros_like(best)
    for y in range(-reach, reach + 1):
        for x in range(-reach, reach + 1):
            sh = np.roll(B, (-y, -x), (0, 1))
            s = (box(A * sh, r) / np.sqrt(np.maximum(AA * np.roll(BB, (-y, -x), (0, 1)), 0) + 1e-3))[S] - 0.002 * (x * x + y * y)
            m = s > best; best[m] = s[m]; dx[m] = x; dy[m] = y
    w = np.clip(best, 0.02, 1) ** 2
    def field(d):                                         # confident blocks lead, the rest follow
        up = lambda a: np.array(Image.fromarray(a.astype(np.float32)).resize((W, H), Image.BICUBIC))
        return smooth(up(d * w), 24) / smooth(up(w), 24)
    return field(dx), field(dy), float(np.median(best))

def warp(a, fx, fy):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); x = np.clip(x + fx, 0, W - 1.001); y = np.clip(y + fy, 0, H - 1.001)
    i, j = y.astype(int), x.astype(int); u, v = (x - j)[..., None], (y - i)[..., None]
    return (a[i, j] * (1 - u) + a[i, j + 1] * u) * (1 - v) + (a[i + 1, j] * (1 - u) + a[i + 1, j + 1] * u) * v

for arg in sys.argv[1:]:
    name, path = arg.split('=', 1)
    pic = Image.open(path).convert('RGB').resize((W, H), Image.LANCZOS)
    fx, fy, fit = drift(pic.convert('L')); a = warp(np.array(pic).astype(np.float32), fx, fy)
    out = Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)); grey = out.convert('L')
    ink = np.array(base) < 200
    near = np.array(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    around = np.array(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(11))) > 0
    own = Image.fromarray((((lines(grey) > 0.16) & (np.array(grey) < 135)) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))
    far = np.array(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(19))) > 0      # strokes that drifted further
    stray = Image.fromarray((((lines(grey) > 0.30) & (np.array(grey) < 62)) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    hole = near | (around & (np.array(own) > 0)) | (far & (np.array(stray) > 0))
    if name == 'fluff':
        # this picture has no outlines around the bodies: lift only the lines it does have, and
        # note which of the drawing's lines stay (red) and where there is fur (blue) in styles/fluff-map.png
        mark = around & (lines(grey) > 0.12) & (np.array(grey) < 150)
        grown = Image.fromarray((mark * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)); hole = np.array(grown) > 0
        stay = np.array(Image.fromarray((mark * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(0.8)))
        rgb = np.array(out.filter(ImageFilter.GaussianBlur(3))).astype(np.float32); sat = (rgb.max(2) - rgb.min(2)) / (rgb.max(2) + 1)
        fur = np.array(Image.fromarray(((sat > 0.085) & (ids > 0) & ~mark) * np.uint8(255)).filter(ImageFilter.MedianFilter(5)))
        # scraps of outline between two furry bodies go too; next to a hat or a phone they stay
        im8 = lambda m: Image.fromarray((m * 255).astype(np.uint8)); im_ids = Image.fromarray(ids.astype(np.uint8))
        seam = np.array(im_ids.filter(ImageFilter.MaxFilter(13))) != np.array(im_ids.filter(ImageFilter.MinFilter(13)))
        solid = im8((fur < 128) & ~mark).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(25))
        stay = np.where(seam & (np.array(solid) == 0), 0, stay)
        # fur or thing? decided for each closed shape of the line drawing as a whole, so the edges are clean
        src = open(os.path.join(HERE, 'build_map.py')).read(); ns = {'np': np}; exec(src[src.index('def label('):src.index('def grow(')], ns)
        comp, n = ns['label'](np.array(base.filter(ImageFilter.MinFilter(3))) > 165); key = comp.astype(np.int64) * 256 + ids; key[comp == 0] = 0
        _, inv = np.unique(key, return_inverse=True); inv = inv.reshape(H, W); cnt = np.bincount(inv.ravel())
        score = np.bincount(inv.ravel(), weights=sat.ravel()) / cnt; tag = np.where(key > 0, np.where(score[inv] > 0.105, 2, 1), 0)
        for step in range(9):                                # out to the middle of the lines, person by person
            for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
                m = (tag == 0) & (np.roll(ids, sh, ax) == ids) & (ids > 0); tag[m] = np.roll(tag, sh, ax)[m]
        fur = np.where(tag == 2, 255, 0)
        Image.fromarray(np.dstack([stay, np.zeros_like(stay), fur]).astype(np.uint8)).save(os.path.join(ROOT, 'styles', 'fluff-map.png'), optimize=True)
    for x0, y0, x1, y1 in KEEP: hole[y0:y1, x0:x1] = False
    a[hole] = 0; left = hole.copy(); total = left.sum()
    for step in range(60):                                # grow colour inward, never across to another person
        if not left.any(): break
        acc = np.zeros_like(a); cnt = np.zeros((H, W), np.float32)
        for s, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            ok = ~np.roll(left, s, ax) & ((np.roll(ids, s, ax) == ids) | (step > 14))
            acc += np.roll(a, s, ax) * ok[..., None]; cnt += ok
        m = left & (cnt > 0); a[m] = acc[m] / cnt[m][:, None]; left = left & ~m
    top = a[2:14].reshape(-1, 3)
    os.makedirs(os.path.join(ROOT, 'styles'), exist_ok=True); dst = os.path.join(ROOT, 'styles', name + '.webp')
    Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)).save(dst, quality=88, method=5)
    print(name, 'match %.2f' % fit, 'moved up to %.1f px' % np.hypot(fx, fy).max(), 'paper', np.median(top, 0).astype(int).tolist(), '%d KB' % (os.path.getsize(dst) / 1024))
