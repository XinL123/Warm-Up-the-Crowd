"""Builds the person map for the jelly crowd from the original drawing.

  python3 tools/build_map.py            -> writes crowd-map.png (+ debug views with --debug DIR)

Every enclosed white area of the line drawing becomes a region; small ones
(noses, lenses, buttons) are folded into the area around them, and MERGES
below joins the pieces that belong to one person (hat + head, and so on).
The map stores one person id per pixel in the red channel; 0 is unused.
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'crowd.png')
OUT = os.path.join(HERE, '..', 'crowd-map.png')
WHITE = 215          # brighter than this counts as paper
SEAL = 9             # thicken the ink by this many px first, to close gaps where lines fade out
SMALL = 4200         # regions under this many px fold into their biggest neighbour

BIG = 19000          # a prop seed landing on a region this large is almost certainly a mistake
sys.path.insert(0, HERE)
from merges import MERGES, SPLITS, BACKGROUND, FIXES

def label(mask):
    h, w = mask.shape
    parent = [0]
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    lab = np.zeros((h, w), np.int32)
    prev = []
    for y in range(h):
        row = mask[y]
        d = np.diff(np.concatenate(([0], row.view(np.int8), [0])))
        starts = np.flatnonzero(d == 1); ends = np.flatnonzero(d == -1)
        cur = []; j = 0
        for s, e in zip(starts.tolist(), ends.tolist()):
            l = 0
            while j < len(prev) and prev[j][1] <= s: j += 1
            k = j
            while k < len(prev) and prev[k][0] < e:
                r = find(prev[k][2])
                if l == 0: l = r
                elif r != l:
                    parent[max(r, l)] = min(r, l); l = min(r, l)
                k += 1
            if l == 0:
                l = len(parent); parent.append(l)
            cur.append((s, e, l)); lab[y, s:e] = l
        prev = cur
    roots = np.array([find(i) for i in range(len(parent))], np.int32)
    uniq, inv = np.unique(roots, return_inverse=True)
    return inv.astype(np.int32)[lab], len(uniq) - 1

def grow(lab):
    """Spread labels into the ink until every pixel has one."""
    lab = lab.copy()
    while (lab == 0).any():
        z = lab == 0
        for sh in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            n = np.roll(lab, sh, (0, 1))
            if sh == (0, 1): n[:, 0] = 0
            if sh == (0, -1): n[:, -1] = 0
            if sh == (1, 0): n[0, :] = 0
            if sh == (-1, 0): n[-1, :] = 0
            take = z & (n > 0) & (lab == 0)
            lab[take] = n[take]
    return lab

def grow_paper(lab, paper):
    """Spread labels through paper only, so they stop exactly at the drawn lines."""
    lab = lab.copy()
    while True:
        z = (lab == 0) & paper
        changed = False
        for ax, sh in ((1, 1), (1, -1), (0, 1), (0, -1)):
            n = np.roll(lab, sh, ax)
            if ax == 1: n[:, 0 if sh == 1 else -1] = 0
            else: n[0 if sh == 1 else -1, :] = 0
            take = z & (n > 0) & (lab == 0)
            if take.any(): lab[take] = n[take]; changed = True
        if not changed: return lab

def borders(lab, n):
    """Shared border length between regions, as {a: {b: px}}."""
    adj = {}
    for a, b in ((lab[:, :-1], lab[:, 1:]), (lab[:-1, :], lab[1:, :])):
        m = a != b
        pa, pb = a[m].astype(np.int64), b[m].astype(np.int64)
        lo, hi = np.minimum(pa, pb), np.maximum(pa, pb)
        keys, cnt = np.unique(lo * (n + 1) + hi, return_counts=True)
        for k, c in zip(keys.tolist(), cnt.tolist()):
            x, y = divmod(k, n + 1)
            adj.setdefault(x, {})[y] = adj.setdefault(x, {}).get(y, 0) + c
            adj.setdefault(y, {})[x] = adj.setdefault(y, {}).get(x, 0) + c
    return adj

def main():
    debug = sys.argv[sys.argv.index('--debug') + 1] if '--debug' in sys.argv else None
    src = Image.open(SRC).convert('L')
    img = np.array(src)
    h, w = img.shape
    raw, n = label(np.array(src.filter(ImageFilter.MinFilter(SEAL))) > WHITE)

    # pull apart people whose outlines leak into each other: seal harder until they separate
    for (ax, ay), (bx, by) in SPLITS:
        g = grow(raw)
        R = g[ay, ax]
        assert R == g[by, bx], ('split points are not in one region', (ax, ay), (bx, by), int(R), int(g[by, bx]))
        for k in range(SEAL + 2, 41, 2):
            lk, _ = label(np.array(src.filter(ImageFilter.MinFilter(k))) > WHITE)
            la, lb = lk[ay, ax], lk[by, bx]
            if la and lb and la != lb:
                whole = raw == R
                n += 1
                raw[whole] = 0
                raw[whole & (lk == la)] = R
                raw[whole & (lk == lb)] = n
                print('split', (ax, ay), (bx, by), 'at seal', k)
                break
        else:
            raise SystemExit('could not split %r %r' % ((ax, ay), (bx, by)))

    # fill out to the real lines, then give every enclosed scrap the sealing lost
    # (petals, headbands, lenses) its own label so it stays in one piece
    paper = img > 150
    lab = grow_paper(raw, paper)
    rest, m = label((lab == 0) & paper)
    lab = np.where(rest > 0, rest + n, lab); n += m
    lab = grow(lab)
    area = np.bincount(lab.ravel(), minlength=n + 1)

    # hand-made groups: one person each, never folded away
    keep = set()
    owner = {}
    for group in MERGES:
        ids = [int(lab[y, x]) for x, y in group]
        for (x, y), i in zip(group[1:], ids[1:]):
            if area[i] > BIG: raise SystemExit('prop seed %r sits on a big region (%d px)' % ((x, y), area[i]))
        for (x, y), i in zip(group, ids):
            if owner.get(i, ids[0]) != ids[0]: raise SystemExit('seed %r is claimed by two groups' % ((x, y),))
            owner[i] = ids[0]
        for i in ids[1:]:
            if i != ids[0]: lab[lab == i] = ids[0]
        keep.add(ids[0])
    bg = set(int(lab[y, x]) for x, y in BACKGROUND)
    keep |= bg
    area = np.bincount(lab.ravel(), minlength=n + 1)

    # fold small regions into the neighbour they share most border with
    remap = np.arange(n + 1)
    for _ in range(12):
        adj = borders(lab, n)
        changed = False
        for r in np.argsort(area).tolist():
            if r == 0 or area[r] == 0 or area[r] >= SMALL or r in keep: continue
            nb = adj.get(r)
            if not nb: continue
            t = max(nb, key=nb.get)
            if t not in keep and (area[t], t) < (area[r], r): continue      # let the smaller one go first
            remap[r] = t; changed = True
        if not changed: break
        for i in range(n + 1):
            j = i
            while remap[j] != j: j = remap[j]
            remap[i] = j
        lab = remap[lab]
        area = np.bincount(lab.ravel(), minlength=n + 1)
        remap = np.arange(n + 1)
    # hand-painted corrections, then let the lines settle between their neighbours again
    paper_id = min(bg)
    for i in bg: lab[lab == i] = paper_id
    before = lab.copy()
    for fix in FIXES:
        own, poly = fix[0], fix[1]
        to = paper_id if own is None else int(before[own[1], own[0]])
        m = Image.new('1', (w, h)); ImageDraw.Draw(m).polygon(poly, fill=1)
        m = np.array(m); full = m.copy()
        if len(fix) > 2: m &= before == (paper_id if fix[2] == 'paper' else before[fix[2][1], fix[2][0]])
        if not m.any(): raise SystemExit('fix paints nothing: %r' % (fix,))
        # snap to the drawing: drop the slivers between the rough shape and the outline
        xs, ys = [q[0] for q in poly], [q[1] for q in poly]
        box = np.s_[max(0, min(ys) - 6):max(ys) + 7, max(0, min(xs) - 6):max(xs) + 7]     # only work around the shape
        whole, m, full, around = m, m[box], full[box], before[box]
        inner = np.array(Image.fromarray((full * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))) > 0
        cl, cn = label(m & (img[box] > 200))
        touch = np.unique(cl[full & ~inner]); size = np.bincount(cl.ravel(), minlength=cn + 1)
        loose = [c for c in touch.tolist() if c]
        if size[loose].sum() < 0.6 * size[1:].sum(): m &= ~np.isin(cl, loose)
        else:
            # open shape: keep it, minus thin slivers that really belong to whoever is outside
            for c in loose:
                comp = Image.fromarray(((cl == c) * 255).astype(np.uint8))
                if np.array(comp.filter(ImageFilter.MinFilter(5))).any(): continue
                ring = around[(np.array(comp.filter(ImageFilter.MaxFilter(5))) > 0) & ~full]
                if len(ring) and (ring == to).mean() < 0.3: m &= cl != c
        whole = np.zeros_like(whole); whole[box] = m
        lab[whole] = to
    lab[img <= 200] = 0
    lab = grow(lab)
    lab[lab == paper_id] = 0

    ids = [i for i in np.unique(lab).tolist() if i]
    order = sorted(ids, key=lambda i: (np.argwhere(lab == i).mean(0)[0]))
    final = np.zeros_like(lab)
    for k, i in enumerate(order): final[lab == i] = k + 1
    print('people/regions:', len(order))
    assert len(order) < 255
    rgb = np.zeros((h, w, 3), np.uint8); rgb[..., 0] = final
    Image.fromarray(rgb).save(OUT, optimize=True)

    if debug:
        os.makedirs(debug, exist_ok=True)
        rng = np.random.RandomState(4)
        pal = (rng.rand(len(order) + 1, 3) * 150 + 90).astype(np.uint8)
        viz = pal[final].astype(np.float32) * (img[..., None] / 255.0)
        S = 2
        im = Image.fromarray(viz.astype(np.uint8)).resize((w * S, h * S), Image.NEAREST)
        d = ImageDraw.Draw(im)
        info = {}
        for k in range(1, len(order) + 1):
            ys, xs = np.nonzero((final == k) & (img > WHITE))
            if not len(xs): ys, xs = np.nonzero(final == k)
            # label at the region pixel nearest its centroid
            cy, cx = ys.mean(), xs.mean()
            j = np.argmin((ys - cy) ** 2 + (xs - cx) ** 2)
            x, y = int(xs[j]), int(ys[j])
            info[k] = (x, y, int(len(xs)))
            t = '%d,%d' % (x, y)
            d.rectangle([x * S - 2, y * S - 2, x * S + 6 * len(t) + 2, y * S + 10], fill=(0, 0, 0))
            d.text((x * S, y * S - 1), t, fill=(255, 255, 0))
        th = 760
        for i, y0 in enumerate(range(0, h * S, th - 60)):
            im.crop((0, y0, w * S, min(h * S, y0 + th))).save(os.path.join(debug, 'viz_%02d.png' % i))
        json.dump(info, open(os.path.join(debug, 'regions.json'), 'w'))

main()
