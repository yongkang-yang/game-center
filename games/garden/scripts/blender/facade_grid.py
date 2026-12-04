"""Upscale a facade scan with a metric grid: red = 0 m, black = every 0.5 m, grey = every 0.1 m."""
import numpy as np, json, sys, zlib, struct
d, side, k = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 3
crop = [float(v) for v in sys.argv[4].split(',')] if len(sys.argv) > 4 else None  # u0,u1,y0,y1
info = json.load(open(f'{d}/info.json'))[side]
rgb = np.load(f'{d}/{side}-rgb.npy')[::-1]  # row 0 = top
H, W = rgb.shape[:2]
us = info['u0'] + (np.arange(W) + .5) / 100; ys = info['y0'] + (H - np.arange(H) - .5) / 100
if crop:
    ci = (us >= crop[0]) & (us <= crop[1]); cj = (ys >= crop[2]) & (ys <= crop[3])
    rgb = rgb[cj][:, ci]; us = us[ci]; ys = ys[cj]
img = np.repeat(np.repeat(rgb, k, 0), k, 1); U = np.repeat(us, k); Y = np.repeat(ys, k)
def lines(vals, axis):
    for idx in range(1, len(vals)):
        a, b = vals[idx - 1], vals[idx]
        for step, col, w in ((.1, (.55, .55, .55), .5), (.5, (0, 0, 0), 1), (100, (1, 0, 0), 1)):
            m = step if step < 100 else 1e9
            fa = np.floor(a / step) if step < 100 else (0 if a < 0 else 1); fb = np.floor(b / step) if step < 100 else (0 if b < 0 else 1)
            if fa != fb:
                if axis == 0: img[:, idx] = img[:, idx] * (1 - w) + np.array(col) * w
                else: img[idx, :] = img[idx, :] * (1 - w) + np.array(col) * w
lines(U, 0); lines(Y, 1)
h, w = img.shape[:2]; raw = (np.clip(img, 0, 1) * 255).astype(np.uint8)
data = b''.join(b'\0' + raw[j].tobytes() for j in range(h))
def chunk(t, b): return struct.pack('>I', len(b)) + t + b + struct.pack('>I', zlib.crc32(t + b) & 0xffffffff)
out = sys.argv[5] if len(sys.argv) > 5 else f'{d}/{side}-grid.png'
open(out, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(data, 6)) + chunk(b'IEND', b''))
print(out, w, h, 'u', us[0], us[-1], 'y', ys[0], ys[-1])
