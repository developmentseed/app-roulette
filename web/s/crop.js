// Client-side crop: find the 4 ArUco corner marks (DICT_4X4_50 ids 0-3) and straighten the
// drawing frame to 8 px/mm, the same output as scripts/crop.py. Needs js-aruco2 (cv.js, aruco.js,
// dictionaries/aruco_4x4_1000.js; its first 50 codes are DICT_4X4_50) loaded before this file.
// Only the drawing leaves the phone: the sheet's header, QR code and branding are cut off here.
(function (root) {
  const PX_PER_MM = 8;
  const INSET_MM = 1.2; // trim a hair inside the frame line so no border shows

  function detectAt(img, maxSide) {
    const s = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.round(img.width * s), h = Math.round(img.height * s);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const det = new AR.Detector({ dictionaryName: 'ARUCO_4X4_1000', maxHammingDistance: 0 });
    const found = {};
    for (const m of det.detect(ctx.getImageData(0, 0, w, h))) {
      if (m.id >= 0 && m.id <= 3 && !found[m.id]) found[m.id] = m.corners.map((p) => ({ x: p.x / s, y: p.y / s }));
    }
    return found;
  }

  // find markers, trying a few working sizes (small markers need more pixels, blurry ones fewer)
  function findMarkers(img) {
    let best = {};
    for (const side of [1600, 2400, 1000]) {
      const f = detectAt(img, side);
      for (const k in f) best[k] = best[k] || f[k];
      if (Object.keys(best).length === 4) break;
    }
    return best;
  }

  // least-squares homography (DLT, h33 = 1) mapping src points to dst points
  function homography(src, dst) {
    const n = src.length, A = [], b = [];
    // normalise for numerical stability
    const norm = (pts) => {
      const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
      const d = pts.reduce((a, p) => a + Math.hypot(p.x - cx, p.y - cy), 0) / pts.length || 1;
      const k = Math.SQRT2 / d;
      return { T: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], p: pts.map((p) => ({ x: k * (p.x - cx), y: k * (p.y - cy) })) };
    };
    const S = norm(src), D = norm(dst);
    for (let i = 0; i < n; i++) {
      const { x, y } = S.p[i], { x: u, y: v } = D.p[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    // normal equations AtA h = Atb, Gaussian elimination
    const M = Array.from({ length: 8 }, (_, r) => {
      const row = new Array(9).fill(0);
      for (let k = 0; k < A.length; k++) {
        for (let c = 0; c < 8; c++) row[c] += A[k][r] * A[k][c];
        row[8] += A[k][r] * b[k];
      }
      return row;
    });
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k < 9; k++) M[r][k] -= f * M[c][k];
      }
    }
    const h = M.map((r, i) => r[8] / r[i]).concat(1);
    // H = inv(TD) * Hn * TS
    const mul = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
    const kD = D.T[0], invTD = [1 / kD, 0, -D.T[2] / kD, 0, 1 / kD, -D.T[5] / kD, 0, 0, 1];
    return mul(invTD, mul(h, S.T));
  }

  // geo: sheet/geometry.json. Returns {canvas, found} or throws Error with a message for people.
  function cropDrawing(img, geo) {
    const found = findMarkers(img);
    const n = Object.keys(found).length;
    if (n < 3) {
      const e = new Error(`Found ${n} of 4 corner marks. Retake the photo with all four black corner squares in view, flat and in focus.`);
      e.found = n;
      throw e;
    }
    const d = geo.drawing;
    const W = Math.round((d.w - 2 * INSET_MM) * PX_PER_MM), Hh = Math.round((d.h - 2 * INSET_MM) * PX_PER_MM);
    // map output pixel -> photo pixel
    const src = [], dst = [];
    for (const k in found) {
      const m = geo.markers[k];
      const x0 = m.x - d.x - INSET_MM, y0 = m.y - d.y - INSET_MM;
      const ref = [[x0, y0], [x0 + m.w, y0], [x0 + m.w, y0 + m.h], [x0, y0 + m.h]];
      ref.forEach(([x, y], i) => { src.push({ x: x * PX_PER_MM, y: y * PX_PER_MM }); dst.push(found[k][i]); });
    }
    const H = homography(src, dst);
    // read the full-resolution photo (capped at 4096 px so phones don't run out of memory)
    const s = Math.min(1, 4096 / Math.max(img.width, img.height));
    const iw = Math.round(img.width * s), ih = Math.round(img.height * s);
    const ic = document.createElement('canvas');
    ic.width = iw; ic.height = ih;
    const ictx = ic.getContext('2d', { willReadFrequently: true });
    ictx.drawImage(img, 0, 0, iw, ih);
    const sp = ictx.getImageData(0, 0, iw, ih).data;
    const out = document.createElement('canvas');
    out.width = W; out.height = Hh;
    const octx = out.getContext('2d');
    const od = octx.createImageData(W, Hh), o = od.data;
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const w = H[6] * x + H[7] * y + H[8];
        const px = ((H[0] * x + H[1] * y + H[2]) / w) * s, py = ((H[3] * x + H[4] * y + H[5]) / w) * s;
        const j = (y * W + x) * 4;
        const x0 = Math.floor(px), y0 = Math.floor(py);
        if (x0 < 0 || y0 < 0 || x0 >= iw - 1 || y0 >= ih - 1) { o[j] = o[j + 1] = o[j + 2] = o[j + 3] = 255; continue; }
        const fx = px - x0, fy = py - y0, i00 = (y0 * iw + x0) * 4, i10 = i00 + 4, i01 = i00 + iw * 4, i11 = i01 + 4;
        for (let c = 0; c < 3; c++) {
          o[j + c] = (sp[i00 + c] * (1 - fx) + sp[i10 + c] * fx) * (1 - fy) + (sp[i01 + c] * (1 - fx) + sp[i11 + c] * fx) * fy;
        }
        o[j + 3] = 255;
      }
    }
    octx.putImageData(od, 0, 0);
    return { canvas: out, found: n };
  }

  root.AppRouletteCrop = { cropDrawing, findMarkers, homography };
})(this);
