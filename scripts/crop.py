"""Find the 4 ArUco corner markers in a photo of a sheet and straighten the drawing frame.

    python3 scripts/crop.py photo.png drawing.png [--debug debug.png]

Exit code 0 and writes drawing.png (the inside of the HUMAN.md frame, perspective-corrected,
8 px/mm). Exit code 2 with a human-readable message on stderr if fewer than 3 markers are found.
Markers: DICT_4X4_50 ids 0-3 = top-left, top-right, bottom-right, bottom-left (sheet/geometry.json).
"""
import json
import pathlib
import sys

import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
GEO = json.loads((ROOT / 'sheet' / 'geometry.json').read_text())
PX_PER_MM = 8
INSET_MM = 1.2  # trim a hair inside the frame line so no border shows


def detect(gray):
    det = cv2.aruco.ArucoDetector(cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50), cv2.aruco.DetectorParameters())
    corners, ids, _ = det.detectMarkers(gray)
    found = {}
    if ids is not None:
        for c, i in zip(corners, ids.flatten()):
            if 0 <= i <= 3:
                found[int(i)] = c.reshape(4, 2)
    return found


def main(src, dst, debug=None):
    img = cv2.imread(src)
    if img is None:
        sys.exit('Could not read that image.')
    # phones produce huge images; detect on a smaller copy, warp from the full one
    scale = min(1.0, 2400 / max(img.shape[:2]))
    small = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else img
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    found = detect(gray)
    if len(found) < 3:
        # second try: boost contrast for dim, glary photos
        found = detect(cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(gray))
    if len(found) < 3:
        print(f'Found {len(found)} of 4 corner marks. Retake the photo with all four black corner squares in view.', file=sys.stderr)
        sys.exit(2)

    d = GEO['drawing']
    src_pts, dst_pts = [], []
    for i, c in found.items():
        m = GEO['markers'][i]
        # marker corners in sheet mm (TL, TR, BR, BL), shifted so the drawing area starts at 0,0
        x0, y0 = m['x'] - d['x'], m['y'] - d['y']
        ref = [(x0, y0), (x0 + m['w'], y0), (x0 + m['w'], y0 + m['h']), (x0, y0 + m['h'])]
        src_pts += list(c / scale)
        dst_pts += [((x - INSET_MM) * PX_PER_MM, (y - INSET_MM) * PX_PER_MM) for x, y in ref]
    H, _ = cv2.findHomography(np.float32(src_pts), np.float32(dst_pts), cv2.RANSAC, 4.0)
    w, h = int((d['w'] - 2 * INSET_MM) * PX_PER_MM), int((d['h'] - 2 * INSET_MM) * PX_PER_MM)
    out = cv2.warpPerspective(img, H, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))
    cv2.imwrite(dst, out)
    if debug:
        vis = small.copy()
        for i, c in found.items():
            cv2.polylines(vis, [c.astype(int)], True, (0, 0, 255), 3)
            cv2.putText(vis, str(i), tuple(c[0].astype(int)), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 255), 3)
        cv2.imwrite(debug, vis)
    print(f'ok {len(found)} markers -> {w}x{h}')


if __name__ == '__main__':
    a = sys.argv[1:]
    dbg = a[a.index('--debug') + 1] if '--debug' in a else None
    main(a[0], a[1], dbg)
