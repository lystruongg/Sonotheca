/**
 * Extract a vibrant, legible accent palette from any album cover DataURL/URL
 * for Sonotheca's Dynamic Cover Palette feature.
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixRgb(r, g, b, tr, tg, tb, ratio) {
  return [
    Math.round(r + (tr - r) * ratio),
    Math.round(g + (tg - g) * ratio),
    Math.round(b + (tb - b) * ratio),
  ];
}

export function extractCoverPalette(imageSrc) {
  return new Promise((resolve) => {
    if (!imageSrc) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let bestScore = -1;
        let bestR = 240;
        let bestG = 77;
        let bestB = 124;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const sat = max === 0 ? 0 : (max - min) / max;

          // Prefer vivid, mid-luminance colors that read cleanly on both dark & light modes
          if (lum < 0.16 || lum > 0.88) continue;
          const lumScore = 1 - Math.abs(lum - 0.54) * 1.6;
          const score = sat * 2.2 + lumScore;
          if (score > bestScore) {
            bestScore = score;
            bestR = r;
            bestG = g;
            bestB = b;
          }
        }

        if (bestScore < 0.35) {
          resolve(null);
          return;
        }

        const [br, bg, bb] = mixRgb(bestR, bestG, bestB, 255, 255, 255, 0.28);
        const [dr, dg, db] = mixRgb(bestR, bestG, bestB, 14, 10, 20, 0.32);
        const [tr, tg, tb] = mixRgb(bestR, bestG, bestB, 255, 255, 255, 0.42);
        const [ltr, ltg, ltb] = mixRgb(bestR, bestG, bestB, 12, 8, 18, 0.28);

        resolve({
          accent: rgbToHex(bestR, bestG, bestB),
          accentBright: rgbToHex(br, bg, bb),
          accentDeep: rgbToHex(dr, dg, db),
          accentRgb: `${bestR}, ${bestG}, ${bestB}`,
          accentTextDark: rgbToHex(tr, tg, tb),
          accentTextLight: rgbToHex(ltr, ltg, ltb),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageSrc;
  });
}
