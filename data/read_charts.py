"""Reads Artemis I's flown curves off the charts in NASA's public report (AAS 24-174, ntrs.nasa.gov/citations/20240000024).
Needs: pdfimages -png -f 11 -l 12 report.pdf im   then   python read_charts.py <folder with im-00N.png>"""
import json, sys, numpy as np
from PIL import Image
D = sys.argv[1] + '/'
def grid(a):                                   # light grey gridlines give the scale
    g = (abs(a - 223).max(2) < 14); return g
def curve(f, x0, y0, sx, sy, colour, x1=None, skip=None):
    a = np.asarray(Image.open(D + f).convert('RGB')).astype(int); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (g > 90) & (g < 175) & (r < 90) & (b < 90) if colour == 'green' else (b > 180) & (r < 120) & (g < 120)
    if skip: m[skip[1]:skip[3], skip[0]:skip[2]] = False
    out = []
    for x in range(int(x0) + 3, x1 or a.shape[1]):
        y = np.where(m[:, x])[0]
        if len(y): out.append((round((x - x0) * sx, 2), round((y0 - np.median(y)) * sy, 4), round((y0 - y.min()) * sy, 4), round((y0 - y.max()) * sy, 4)))
    return out
if __name__ == '__main__':
    pick = lambda c, n=2: [[a, b] for a, b, *_ in c][::n]
    # scales read once from the gridlines of each chart: seconds per pixel, units per pixel, pixel of zero
    S = 200 / 208.; out = {}
    out['alt_kft'] = pick(curve('im-001.png', 228.5, 1167.5, S, 400 / 1068, 'green', skip=(250, 900, 800, 1150)))
    out['alt_kft_forecast'] = pick(curve('im-001.png', 228.5, 1167.5, S, 400 / 1068, 'blue', skip=(250, 900, 800, 1150)))
    out['g'] = pick(curve('im-002.png', 228.5, 1167.5, S, 6 / 1068, 'green', x1=1280, skip=(270, 130, 870, 340)))
    out['g_forecast'] = pick(curve('im-002.png', 228.5, 1167.5, S, 6 / 1068, 'blue', x1=1280, skip=(270, 130, 870, 340)))
    out['roll'] = curve('im-004.png', 180, 598.9, 200 / 211, 50 / 133.7, 'green', x1=1184, skip=(890, 940, 1554, 1110))
    out['density'] = pick(curve('im-006.png', 228.5, 1965, 1 / 1.425, 1 / 1332.5, 'green', x1=1579, skip=(1000, 120, 1560, 430)))
    out['density_forecast'] = pick(curve('im-006.png', 228.5, 1965, 1 / 1.425, 1 / 1332.5, 'blue', x1=1579, skip=(1000, 120, 1560, 430)))
    out['ld'] = pick(curve('im-007.png', 228.5, 2342.3, 1 / 1.425, 1 / 5340, 'green', x1=1579, skip=(250, 120, 810, 430)))
    out['ld_forecast'] = pick(curve('im-007.png', 228.5, 2342.3, 1 / 1.425, 1 / 5340, 'blue', x1=1579, skip=(250, 120, 810, 430)))
    json.dump(out, open('artemis1_flown.json', 'w'), separators=(',', ':'))
    for k, v in out.items(): print(k, len(v), v[::max(1, len(v) // 9)])
    i = max(out['g'], key=lambda r: r[1]); print('peak g', i, 'paper 4.05;  top of skip kft', max(r[1] for r in out['alt_kft'] if 300 < r[0] < 550), 'paper 287.4; forecast', max(r[1] for r in out['alt_kft_forecast'] if 300 < r[0] < 550), 'paper 293.5')
