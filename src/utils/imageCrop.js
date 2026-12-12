/**
 * Automatically center-crops and optimizes any uploaded image into a crisp 1:1 square
 * suitable for both circular vinyl record labels and square track/collection covers.
 * - Portrait photos use a gentle upper-third framing bias so faces/titles stay centered.
 * - Landscape photos center-crop symmetrically.
 * - Outputs a compact, high-clarity JPEG DataURL ideal for embedding in MP3 APIC frames.
 */
export function autoCropCoverImage(file, { size = 640, quality = 0.9 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("No file provided"));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const cropSize = Math.min(srcW, srcH);

        // Center horizontally; for tall portraits shift slightly upward (35%) to preserve subject focus
        const sx = Math.round((srcW - cropSize) / 2);
        const sy =
          srcH > srcW
            ? Math.round((srcH - cropSize) * 0.35)
            : Math.round((srcH - cropSize) / 2);

        const targetSize = Math.min(size, Math.max(320, cropSize));
        const canvas = document.createElement("canvas");
        canvas.width = targetSize;
        canvas.height = targetSize;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas 2D context unavailable");
        }

        // Fill subtle dark backdrop in case source PNG has transparent corners
        ctx.fillStyle = "#111119";
        ctx.fillRect(0, 0, targetSize, targetSize);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        // Fallback to raw DataURL if canvas conversion fails
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(err);
        reader.readAsDataURL(file);
      }
    };

    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };

    img.src = objectUrl;
  });
}
