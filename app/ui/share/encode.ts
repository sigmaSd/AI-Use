// The share code drawn on a canvas: one small QR, the address where the phone asks once (src/pairing.ts).

import qrcode from "qrcode-generator";

/** Draw `text` as a QR code onto `canvas`. Returns the module count (side length). */
export function drawQr(canvas: HTMLCanvasElement, text: string): number {
  // "0" = auto-pick the smallest QR version that fits; "L" trades away some
  // error-correction headroom for more bytes per frame — fine here since a
  // pairing URL is short and fixed-format, not something that needs to
  // survive heavy print wear.
  const qr = qrcode(0, "L");
  qr.addData(text);
  qr.make();

  const modules = qr.getModuleCount();
  // Comfortably above the CSS display size (#share-canvas's max-width) in
  // native pixels, so modules stay crisp instead of relying on the browser
  // to upscale a smaller bitmap.
  const scale = Math.max(6, Math.floor(360 / modules));
  const size = modules * scale;
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#000";
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect(col * scale, row * scale, scale, scale);
      }
    }
  }
  return modules;
}
