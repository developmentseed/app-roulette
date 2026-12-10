"""Turn a clean sheet render into a realistic, imperfect phone photo.

    python3 scripts/phone_photo.py in.png out.jpg [seed]

Perspective tilt, table background, uneven light, a hand shadow, slight blur,
phone-ish resolution and JPEG compression. Used to test that the agent copes with
what participants will actually upload.
"""
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageEnhance


def find_coeffs(src, dst):
    # solve the 8 perspective coefficients mapping dst -> src (PIL convention)
    import numpy as np
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(m, dtype=float)
    b = np.array(src, dtype=float).reshape(8)
    return np.linalg.solve(a, b).tolist()


def frame_only(sheet):
    # zoom in on the drawing frame + corner marks, as a participant told "photograph the frame" would
    import json, pathlib
    g = json.loads((pathlib.Path(__file__).resolve().parent.parent / 'sheet' / 'geometry.json').read_text())
    px = sheet.width / 210  # scan renders are A4-wide
    xs = [m['x'] for m in g['markers']] + [m['x'] + m['w'] for m in g['markers']]
    ys = [m['y'] for m in g['markers']] + [m['y'] + m['h'] for m in g['markers']]
    pad = 7
    return sheet.crop((int((min(xs) - pad) * px), int((min(ys) - pad) * px), int((max(xs) + pad) * px), int((max(ys) + pad) * px)))


def main(src, dst, seed=1, mode='sheet'):
    rnd = random.Random(seed)
    sheet = Image.open(src).convert('RGB')
    if mode == 'frame':
        sheet = frame_only(sheet)
    W, H = (1500, 2000) if mode != 'frame' else (2000, 1500)  # portrait sheet / landscape frame
    # table
    bg = Image.new('RGB', (W, H), (120, 92, 66))
    grain = Image.effect_noise((W, H), 28).convert('RGB')
    bg = Image.blend(bg, grain, 0.12)
    # where the sheet's corners land in the photo (tilted, not centred)
    j = lambda a: rnd.uniform(-a, a)
    quad = [(W * .1 + j(60), H * .085 + j(60)), (W * .9 + j(60), H * .06 + j(60)), (W * .947 + j(50), H * .94 + j(50)), (W * .06 + j(50), H * .915 + j(50))]
    sw, sh = sheet.size
    coeffs = find_coeffs([(0, 0), (sw, 0), (sw, sh), (0, sh)], quad)
    warped = sheet.transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=(0, 0, 0))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon(quad, fill=255)
    photo = Image.composite(warped, bg, mask)
    # uneven light: darker towards one corner, warm cast
    light = Image.linear_gradient('L').resize((W, H)).rotate(rnd.choice([30, 140, 220]), expand=False)
    light = light.point(lambda v: 150 + v * 105 // 255)
    photo = Image.composite(photo, Image.new('RGB', (W, H), (40, 35, 30)), light)
    photo = Image.blend(photo, Image.new('RGB', (W, H), (255, 220, 170)), 0.06)
    # soft shadow of the phone/hand over one edge
    sh_mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh_mask).ellipse((W * 0.55, H * 0.72, W * 1.4, H * 1.25), fill=110)  # hand/phone shadow
    sh_mask = sh_mask.filter(ImageFilter.GaussianBlur(90))
    photo = Image.composite(Image.new('RGB', (W, H), (20, 18, 16)), photo, sh_mask)
    photo = photo.filter(ImageFilter.GaussianBlur(0.8))
    photo = ImageEnhance.Contrast(photo).enhance(0.92)
    # JPEG round trip for compression artefacts; the agent's prompt expects sheet.png
    import io
    buf = io.BytesIO()
    photo.save(buf, 'JPEG', quality=72)
    Image.open(buf).save(dst)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1, sys.argv[4] if len(sys.argv) > 4 else 'sheet')
