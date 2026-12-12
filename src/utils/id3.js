/**
 * Browser-native ID3v2 Parser & ID3v2.3 Writer for MP3 files.
 * - Reads & writes:
 *   TIT2 (Title), TPE1 (Artist), TALB (Album), TIT1 (Release Type: Single/EP/Album...),
 *   TCON (Genre), TYER + TDAT + TDRC (Flexible Release Date: YYYY, YYYY-MM, or YYYY-MM-DD),
 *   APIC (Cover Art JPEG/PNG)
 * - Uses UTF-16 LE + BOM for full Vietnamese Unicode compatibility across OS & players
 * - Preserves 100% of original MP3 audio frames bit-for-bit
 */

function readSynchsafe(bytes, offset) {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function writeSynchsafe(size) {
  return new Uint8Array([
    (size >> 21) & 0x7f,
    (size >> 14) & 0x7f,
    (size >> 7) & 0x7f,
    size & 0x7f,
  ]);
}

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function writeUint32BE(val) {
  return new Uint8Array([
    (val >>> 24) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 8) & 0xff,
    val & 0xff,
  ]);
}

function decodeTextFrame(data) {
  if (!data || data.length === 0) return "";
  const encoding = data[0];
  const payload = data.subarray(1);
  try {
    if (encoding === 0) {
      return new TextDecoder("iso-8859-1").decode(payload).replace(/\0+$/g, "").trim();
    }
    if (encoding === 1) {
      if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
        return new TextDecoder("utf-16be").decode(payload.subarray(2)).replace(/\0+$/g, "").trim();
      }
      if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
        return new TextDecoder("utf-16le").decode(payload.subarray(2)).replace(/\0+$/g, "").trim();
      }
      return new TextDecoder("utf-16le").decode(payload).replace(/\0+$/g, "").trim();
    }
    if (encoding === 2) {
      return new TextDecoder("utf-16be").decode(payload).replace(/\0+$/g, "").trim();
    }
    return new TextDecoder("utf-8").decode(payload).replace(/\0+$/g, "").trim();
  } catch {
    return "";
  }
}

function decodeUsltFrame(data) {
  if (!data || data.length < 5) return "";
  const encoding = data[0];
  // bytes 1..3 are ISO-639-2 language code (e.g. 'eng', 'vie')
  let idx = 4;
  if (encoding === 1 || encoding === 2) {
    while (idx + 1 < data.length && !(data[idx] === 0 && data[idx + 1] === 0)) {
      idx += 2;
    }
    idx += 2;
  } else {
    while (idx < data.length && data[idx] !== 0) idx++;
    idx += 1;
  }
  if (idx >= data.length) return "";
  const textPayload = new Uint8Array(1 + (data.length - idx));
  textPayload[0] = encoding;
  textPayload.set(data.subarray(idx), 1);
  return decodeTextFrame(textPayload);
}

function decodeApicFrame(data) {
  if (!data || data.length < 4) return null;
  const encoding = data[0];
  let idx = 1;
  while (idx < data.length && data[idx] !== 0) idx++;
  const mime =
    new TextDecoder("iso-8859-1").decode(data.subarray(1, idx)).trim() || "image/jpeg";
  idx++;
  idx++;

  if (encoding === 1 || encoding === 2) {
    while (idx + 1 < data.length && !(data[idx] === 0 && data[idx + 1] === 0)) {
      idx += 2;
    }
    idx += 2;
  } else {
    while (idx < data.length && data[idx] !== 0) idx++;
    idx += 1;
  }

  if (idx >= data.length) return null;
  const imgBytes = data.subarray(idx);
  if (imgBytes.length === 0) return null;

  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < imgBytes.length; i += chunkSize) {
    binary += String.fromCharCode(...imgBytes.subarray(i, i + chunkSize));
  }
  const safeMime = mime.includes("/") ? mime : "image/jpeg";
  return `data:${safeMime};base64,${btoa(binary)}`;
}

/**
 * Splits a multi-value metadata string or array into clean unique items.
 * Supports ';', null bytes (\0), and clean trimming (preserves commas inside names if ';' is used).
 */
export function splitMultiValues(input, { splitComma = false } = {}) {
  if (Array.isArray(input)) {
    return [...new Set(input.map((v) => String(v || "").trim()).filter(Boolean))];
  }
  const raw = String(input || "").trim();
  if (!raw) return [];
  const regex = splitComma ? /[;\0,]+/ : /[;\0]+/;
  return [...new Set(raw.split(regex).map((v) => v.trim()).filter(Boolean))];
}

export function joinMultiValues(values, sep = "; ") {
  return splitMultiValues(values).join(sep);
}

export function formatMultiValues(values, fallback = "") {
  const arr = splitMultiValues(values);
  return arr.length > 0 ? arr.join(", ") : fallback;
}

/**
 * Parse flexible release date strings:
 * Accepts "YYYY", "YYYY-MM", "YYYY-MM-DD", "MM/YYYY", "DD/MM/YYYY"
 * Returns normalized { year, month, day, iso }
 */
export function parseReleaseDate(input) {
  const raw = String(input || "").trim();
  if (!raw) return { year: "", month: "", day: "", iso: "" };

  // ISO: YYYY, YYYY-MM, YYYY-MM-DD
  let m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(raw);
  if (m) {
    const year = m[1];
    const month = m[2] ? m[2].padStart(2, "0") : "";
    const day = m[3] ? m[3].padStart(2, "0") : "";
    const iso = day && month ? `${year}-${month}-${day}` : month ? `${year}-${month}` : year;
    return { year, month, day, iso };
  }

  // VN slash format: DD/MM/YYYY or MM/YYYY
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (m) {
    const day = m[1].padStart(2, "0");
    const month = m[2].padStart(2, "0");
    const year = m[3];
    return { year, month, day, iso: `${year}-${month}-${day}` };
  }

  m = /^(\d{1,2})\/(\d{4})$/.exec(raw);
  if (m) {
    const month = m[1].padStart(2, "0");
    const year = m[2];
    return { year, month, day: "", iso: `${year}-${month}` };
  }

  const yrMatch = /(\d{4})/.exec(raw);
  if (yrMatch) {
    return { year: yrMatch[1], month: "", day: "", iso: yrMatch[1] };
  }

  return { year: "", month: "", day: "", iso: "" };
}

export function formatReleaseDateDisplay(input) {
  const { year, month, day } = parseReleaseDate(input);
  if (!year) return "";
  if (day && month) return `${day}/${month}/${year}`;
  if (month) return `${month}/${year}`;
  return year;
}

export function composeReleaseDate({ year = "", month = "", day = "" }) {
  const y = String(year || "").replace(/\D/g, "").slice(0, 4);
  if (y.length !== 4) return "";
  const m = String(month || "").replace(/\D/g, "");
  const d = String(day || "").replace(/\D/g, "");
  if (m) {
    const mm = m.padStart(2, "0");
    if (d) return `${y}-${mm}-${d.padStart(2, "0")}`;
    return `${y}-${mm}`;
  }
  return y;
}

export async function readId3Tags(blob) {
  const result = {};
  try {
    const headerBuf = await blob.slice(0, 10).arrayBuffer();
    const header = new Uint8Array(headerBuf);
    if (
      header.length < 10 ||
      header[0] !== 0x49 ||
      header[1] !== 0x44 ||
      header[2] !== 0x33
    ) {
      return result;
    }

    const versionMajor = header[3];
    if (versionMajor !== 3 && versionMajor !== 4) return result;
    const flags = header[5];
    const tagSize = readSynchsafe(header, 6);
    const tagBuf = await blob.slice(10, 10 + tagSize).arrayBuffer();
    const bytes = new Uint8Array(tagBuf);

    let offset = 0;
    if ((flags & 0x40) !== 0 && bytes.length >= 4) {
      const extSize =
        versionMajor === 4 ? readSynchsafe(bytes, 0) : readUint32BE(bytes, 0) + 4;
      offset += extSize;
    }

    let tyer = "";
    let tdat = "";
    let tdrc = "";

    while (offset + 10 <= bytes.length) {
      const id = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      if (!/^[A-Z0-9]{4}$/.test(id)) break;

      const frameSize =
        versionMajor === 4
          ? readSynchsafe(bytes, offset + 4)
          : readUint32BE(bytes, offset + 4);

      if (frameSize <= 0 || offset + 10 + frameSize > bytes.length) break;

      const frameData = bytes.subarray(offset + 10, offset + 10 + frameSize);
      offset += 10 + frameSize;

      if (id === "TIT2") result.title = decodeTextFrame(frameData);
      else if (id === "TPE1") {
        const raw = decodeTextFrame(frameData);
        result.artists = splitMultiValues(raw);
        result.artist = result.artists.join(", ");
      } else if (id === "TALB") {
        const raw = decodeTextFrame(frameData);
        result.albums = splitMultiValues(raw);
        result.album = result.albums.join(", ");
      } else if (id === "TIT1") result.releaseType = decodeTextFrame(frameData);
      else if (id === "TYER") tyer = decodeTextFrame(frameData);
      else if (id === "TDAT") tdat = decodeTextFrame(frameData);
      else if (id === "TDRC") tdrc = decodeTextFrame(frameData);
      else if (id === "TCON") {
        const raw = decodeTextFrame(frameData);
        result.genres = splitMultiValues(raw);
        result.genre = result.genres.join(", ");
      } else if (id === "USLT" && !result.lyrics) {
        const lyr = decodeUsltFrame(frameData);
        if (lyr) result.lyrics = lyr;
      } else if (id === "APIC" && !result.picture) {
        const pic = decodeApicFrame(frameData);
        if (pic) result.picture = pic;
      }
    }

    // Reconstruct flexible releaseDate (prefer TDRC if detailed, else combine TYER + TDAT)
    if (tdrc) {
      const parsed = parseReleaseDate(tdrc);
      if (parsed.iso) {
        result.releaseDate = parsed.iso;
        result.year = parsed.year;
      }
    }
    if (!result.releaseDate && tyer) {
      const yr = tyer.slice(0, 4);
      if (/^\d{4}$/.test(yr)) {
        result.year = yr;
        if (/^\d{4}$/.test(tdat)) {
          const dd = tdat.slice(0, 2);
          const mm = tdat.slice(2, 4);
          result.releaseDate = dd === "00" ? `${yr}-${mm}` : `${yr}-${mm}-${dd}`;
        } else {
          result.releaseDate = yr;
        }
      }
    }
  } catch (err) {
    console.warn("ID3 read warning:", err);
  }
  return result;
}

function encodeUtf16LEWithBom(str) {
  const buf = new Uint8Array(2 + str.length * 2);
  buf[0] = 0xff;
  buf[1] = 0xfe;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    buf[2 + i * 2] = code & 0xff;
    buf[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }
  return buf;
}

function buildTextFrame(frameId, text) {
  if (!text) return null;
  const encoded = encodeUtf16LEWithBom(String(text));
  const payload = new Uint8Array(1 + encoded.length);
  payload[0] = 0x01;
  payload.set(encoded, 1);

  const frame = new Uint8Array(10 + payload.length);
  for (let i = 0; i < 4; i++) frame[i] = frameId.charCodeAt(i);
  frame.set(writeUint32BE(payload.length), 4);
  frame[8] = 0;
  frame[9] = 0;
  frame.set(payload, 10);
  return frame;
}

function buildAsciiFrame(frameId, text) {
  if (!text) return null;
  const str = String(text);
  const payload = new Uint8Array(1 + str.length);
  payload[0] = 0x00; // ISO-8859-1
  for (let i = 0; i < str.length; i++) {
    payload[1 + i] = str.charCodeAt(i) & 0xff;
  }

  const frame = new Uint8Array(10 + payload.length);
  for (let i = 0; i < 4; i++) frame[i] = frameId.charCodeAt(i);
  frame.set(writeUint32BE(payload.length), 4);
  frame[8] = 0;
  frame[9] = 0;
  frame.set(payload, 10);
  return frame;
}

function dataUrlToBytes(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
  if (!match) return null;
  const mime = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

function buildUsltFrame(lyricsText) {
  if (!lyricsText || !String(lyricsText).trim()) return null;
  const encodedText = encodeUtf16LEWithBom(String(lyricsText).trim());
  // [encoding=0x01][lang="vie"][desc="" UTF-16 null 0x00 0x00][UTF-16 BOM + lyrics]
  const payload = new Uint8Array(1 + 3 + 2 + encodedText.length);
  payload[0] = 0x01;
  payload[1] = 0x76; // 'v'
  payload[2] = 0x69; // 'i'
  payload[3] = 0x65; // 'e'
  payload[4] = 0x00;
  payload[5] = 0x00;
  payload.set(encodedText, 6);

  const frame = new Uint8Array(10 + payload.length);
  frame[0] = 0x55; // 'U'
  frame[1] = 0x53; // 'S'
  frame[2] = 0x4c; // 'L'
  frame[3] = 0x54; // 'T'
  frame.set(writeUint32BE(payload.length), 4);
  frame[8] = 0;
  frame[9] = 0;
  frame.set(payload, 10);
  return frame;
}

function buildApicFrame(dataUrl) {
  const parsed = dataUrlToBytes(dataUrl);
  if (!parsed) return null;

  const mimeBytes = new TextEncoder().encode(parsed.mime);
  const payload = new Uint8Array(1 + mimeBytes.length + 1 + 1 + 1 + parsed.bytes.length);
  let p = 0;
  payload[p++] = 0x00;
  payload.set(mimeBytes, p);
  p += mimeBytes.length;
  payload[p++] = 0x00;
  payload[p++] = 0x03; // Cover (front)
  payload[p++] = 0x00;
  payload.set(parsed.bytes, p);

  const frame = new Uint8Array(10 + payload.length);
  frame[0] = 0x41;
  frame[1] = 0x50;
  frame[2] = 0x49;
  frame[3] = 0x43;
  frame.set(writeUint32BE(payload.length), 4);
  frame[8] = 0;
  frame[9] = 0;
  frame.set(payload, 10);
  return frame;
}

export function isMp3File(fileOrName) {
  const name = typeof fileOrName === "string" ? fileOrName : fileOrName?.name || "";
  const type = typeof fileOrName === "string" ? "" : fileOrName?.type || "";
  return /\.mp3$/i.test(name) || type === "audio/mpeg" || type === "audio/mp3";
}

/**
 * Strips any existing ID3v2 header from an MP3 Blob/File and prepends freshly encoded ID3v2.3 tags.
 */
export async function writeId3TagsToMp3(originalFile, metadata) {
  const fullBuffer = await originalFile.arrayBuffer();
  const originalBytes = new Uint8Array(fullBuffer);

  let audioStart = 0;
  if (
    originalBytes.length >= 10 &&
    originalBytes[0] === 0x49 &&
    originalBytes[1] === 0x44 &&
    originalBytes[2] === 0x33
  ) {
    const existingSize = readSynchsafe(originalBytes, 6);
    const hasFooter = (originalBytes[5] & 0x10) !== 0;
    audioStart = Math.min(originalBytes.length, 10 + existingSize + (hasFooter ? 10 : 0));
  }

  const parsedDate = parseReleaseDate(metadata.releaseDate || metadata.year || "");
  const tdatValue = parsedDate.month
    ? `${parsedDate.day || "00"}${parsedDate.month}`
    : "";

  const artistStr = joinMultiValues(
    metadata.artists?.length ? metadata.artists : metadata.artist
  );
  const albumStr = joinMultiValues(
    metadata.albums?.length ? metadata.albums : metadata.album
  );
  const genreStr = joinMultiValues(
    metadata.genres?.length ? metadata.genres : metadata.genre
  );

  const frames = [
    buildTextFrame("TIT2", metadata.title?.trim()),
    buildTextFrame("TPE1", artistStr),
    buildTextFrame("TALB", albumStr),
    buildTextFrame("TIT1", metadata.releaseType?.trim()),
    buildTextFrame("TCON", genreStr),
    parsedDate.year ? buildAsciiFrame("TYER", parsedDate.year) : null,
    tdatValue ? buildAsciiFrame("TDAT", tdatValue) : null,
    parsedDate.iso ? buildAsciiFrame("TDRC", parsedDate.iso) : null,
    metadata.lyrics ? buildUsltFrame(metadata.lyrics) : null,
    metadata.picture ? buildApicFrame(metadata.picture) : null,
  ].filter(Boolean);

  const totalFramesSize = frames.reduce((sum, f) => sum + f.length, 0);
  const header = new Uint8Array(10);
  header[0] = 0x49;
  header[1] = 0x44;
  header[2] = 0x33;
  header[3] = 0x03; // ID3v2.3
  header[4] = 0x00;
  header[5] = 0x00;
  header.set(writeSynchsafe(totalFramesSize), 6);

  const audioPayload = originalBytes.subarray(audioStart);
  const combined = new Uint8Array(10 + totalFramesSize + audioPayload.length);
  combined.set(header, 0);
  let cursor = 10;
  for (const frame of frames) {
    combined.set(frame, cursor);
    cursor += frame.length;
  }
  combined.set(audioPayload, cursor);

  const fileName = originalFile.name || `${metadata.title || "track"}.mp3`;
  return new File([combined], fileName, {
    type: originalFile.type || "audio/mpeg",
    lastModified: Date.now(),
  });
}

export async function writeBlobToFileHandle(fileHandle, blob) {
  if (!fileHandle) return { ok: false, reason: "no-handle" };
  try {
    let perm = await fileHandle.queryPermission({ mode: "readwrite" });
    if (perm !== "granted") {
      perm = await fileHandle.requestPermission({ mode: "readwrite" });
    }
    if (perm !== "granted") return { ok: false, reason: "permission-denied" };

    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { ok: true };
  } catch (err) {
    console.error("Failed writing directly to fileHandle:", err);
    return { ok: false, reason: err?.name || "write-error" };
  }
}
