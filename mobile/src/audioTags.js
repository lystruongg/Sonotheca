import { Directory, File, Paths } from "expo-file-system";
import { makeId, parseReleaseDate, splitMultiValues } from "./utils";

/* ==========================================================================
   Pure-JS Hermes-Safe Binary Text Decoders (Zero TextDecoder encoding crashes!)
   ========================================================================== */

function decodeLatin1(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) break;
    out += String.fromCharCode(bytes[i]);
  }
  return out.trim();
}

function decodeUtf8(bytes) {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const c = bytes[i++];
    if (c === 0) break;
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c >= 0xc0 && c < 0xe0 && i < bytes.length) {
      const c2 = bytes[i++];
      out += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
    } else if (c >= 0xe0 && c < 0xf0 && i + 1 < bytes.length) {
      const c2 = bytes[i++];
      const c3 = bytes[i++];
      out += String.fromCharCode(((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f));
    } else if (c >= 0xf0 && i + 2 < bytes.length) {
      const c2 = bytes[i++];
      const c3 = bytes[i++];
      const c4 = bytes[i++];
      const cp =
        (((c & 0x07) << 18) | ((c2 & 0x3f) << 12) | ((c3 & 0x3f) << 6) | (c4 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out.trim();
}

function decodeUtf16(bytes, littleEndian) {
  let out = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = littleEndian
      ? bytes[i] | (bytes[i + 1] << 8)
      : (bytes[i] << 8) | bytes[i + 1];
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function decodeId3Text(data) {
  if (!data || data.length === 0) return "";
  const encoding = data[0];
  const payload = data.subarray(1);
  if (encoding === 0) return decodeLatin1(payload);
  if (encoding === 1) {
    if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
      return decodeUtf16(payload.subarray(2), false);
    }
    if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
      return decodeUtf16(payload.subarray(2), true);
    }
    return decodeUtf16(payload, true);
  }
  if (encoding === 2) return decodeUtf16(payload, false);
  return decodeUtf8(payload);
}

function decodeId3MultiText(data) {
  if (!data || data.length === 0) return [];
  const encoding = data[0];
  const payload = data.subarray(1);
  // Split null-separated segments (ID3v2.4 multi-value frames)
  const parts = [];
  if (encoding === 1 || encoding === 2) {
    let littleEndian = encoding === 1;
    let start = 0;
    if (encoding === 1 && payload.length >= 2) {
      if (payload[0] === 0xfe && payload[1] === 0xff) {
        littleEndian = false;
        start = 2;
      } else if (payload[0] === 0xff && payload[1] === 0xfe) {
        littleEndian = true;
        start = 2;
      }
    }
    let cur = "";
    for (let i = start; i + 1 < payload.length; i += 2) {
      const code = littleEndian
        ? payload[i] | (payload[i + 1] << 8)
        : (payload[i] << 8) | payload[i + 1];
      if (code === 0) {
        if (cur.trim()) parts.push(cur.trim());
        cur = "";
        // Handle BOM if next string starts with one
        if (i + 3 < payload.length) {
          if (payload[i + 2] === 0xff && payload[i + 3] === 0xfe) {
            littleEndian = true;
            i += 2;
          } else if (payload[i + 2] === 0xfe && payload[i + 3] === 0xff) {
            littleEndian = false;
            i += 2;
          }
        }
      } else {
        cur += String.fromCharCode(code);
      }
    }
    if (cur.trim()) parts.push(cur.trim());
  } else {
    let segStart = 0;
    for (let i = 0; i <= payload.length; i++) {
      if (i === payload.length || payload[i] === 0) {
        if (i > segStart) {
          const slice = payload.subarray(segStart, i);
          const decoded = encoding === 3 ? decodeUtf8(slice) : decodeLatin1(slice);
          if (decoded) parts.push(decoded);
        }
        segStart = i + 1;
      }
    }
  }
  return splitMultiValues(parts.join("; "));
}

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

function readUint24BE(bytes, offset) {
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

function writeUint32BE(val) {
  return new Uint8Array([
    (val >>> 24) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 8) & 0xff,
    val & 0xff,
  ]);
}

function removeUnsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++; // skip inserted 0x00 byte
    }
  }
  return new Uint8Array(out);
}

function decodeUslt(data) {
  if (!data || data.length < 5) return "";
  const encoding = data[0];
  let idx = 4; // skip encoding (1) + lang (3)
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
  return decodeId3Text(textPayload);
}

function extractApicBytes(data, isV22 = false) {
  if (!data || data.length < 6) return null;
  const encoding = data[0];
  let idx = 1;
  let ext = "jpg";

  if (isV22) {
    const fmt = decodeLatin1(data.subarray(1, 4)).toLowerCase();
    if (fmt.includes("png")) ext = "png";
    idx = 4;
  } else {
    while (idx < data.length && data[idx] !== 0) idx++;
    const mime = decodeLatin1(data.subarray(1, idx)).toLowerCase();
    if (mime.includes("png")) ext = "png";
    else if (mime.includes("webp")) ext = "webp";
    idx++; // null after mime
  }

  idx++; // picture type byte

  // Skip description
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
  if (imgBytes.length < 16) return null;

  // Sniff magic bytes to be 100% certain of extension
  if (imgBytes[0] === 0x89 && imgBytes[1] === 0x50 && imgBytes[2] === 0x4e && imgBytes[3] === 0x47) {
    ext = "png";
  } else if (imgBytes[0] === 0xff && imgBytes[1] === 0xd8) {
    ext = "jpg";
  }

  return { bytes: imgBytes, ext };
}

/* ==========================================================================
   ID3v2 (v2.2 / v2.3 / v2.4) & ID3v1 Parser from Uint8Array
   ========================================================================== */

export function parseId3FromBytes(allBytes) {
  const result = {};
  if (!allBytes || allBytes.length < 10) return result;

  if (allBytes[0] === 0x49 && allBytes[1] === 0x44 && allBytes[2] === 0x33) {
    const versionMajor = allBytes[3];
    const headerFlags = allBytes[5];
    const tagSize = readSynchsafe(allBytes, 6);
    const globalUnsync = (headerFlags & 0x80) !== 0;

    let tagBytes = allBytes.subarray(10, Math.min(allBytes.length, 10 + tagSize));
    if (globalUnsync && versionMajor < 4) {
      tagBytes = removeUnsync(tagBytes);
    }

    let offset = 0;
    if ((headerFlags & 0x40) !== 0 && tagBytes.length >= 4) {
      const extSize =
        versionMajor === 4 ? readSynchsafe(tagBytes, 0) : readUint32BE(tagBytes, 0) + 4;
      offset += extSize;
    }

    let tyer = "";
    let tdat = "";
    let tdrc = "";

    const headerLen = versionMajor === 2 ? 6 : 10;

    while (offset + headerLen <= tagBytes.length) {
      let id;
      let frameSize;
      let frameFlags2 = 0;

      if (versionMajor === 2) {
        id = String.fromCharCode(tagBytes[offset], tagBytes[offset + 1], tagBytes[offset + 2]);
        if (!/^[A-Z0-9]{3}$/.test(id)) break;
        frameSize = readUint24BE(tagBytes, offset + 3);
      } else {
        id = String.fromCharCode(
          tagBytes[offset],
          tagBytes[offset + 1],
          tagBytes[offset + 2],
          tagBytes[offset + 3]
        );
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        frameSize =
          versionMajor === 4
            ? readSynchsafe(tagBytes, offset + 4)
            : readUint32BE(tagBytes, offset + 4);
        frameFlags2 = tagBytes[offset + 9];
      }

      if (frameSize <= 0 || offset + headerLen + frameSize > tagBytes.length) break;

      let frameData = tagBytes.subarray(offset + headerLen, offset + headerLen + frameSize);
      offset += headerLen + frameSize;

      // ID3v2.4 per-frame unsync / data length indicator
      if (versionMajor === 4) {
        if ((frameFlags2 & 0x01) !== 0 && frameData.length > 4) {
          frameData = frameData.subarray(4);
        }
        if ((frameFlags2 & 0x02) !== 0 || globalUnsync) {
          frameData = removeUnsync(frameData);
        }
      }

      if (id === "TIT2" || id === "TT2") {
        result.title = decodeId3Text(frameData);
      } else if (id === "TPE1" || id === "TP1") {
        const list = decodeId3MultiText(frameData);
        if (list.length) {
          result.artists = list;
          result.artist = list.join(", ");
        }
      } else if (id === "TALB" || id === "TAL") {
        const list = decodeId3MultiText(frameData);
        if (list.length) {
          result.albums = list;
          result.album = list.join(", ");
        }
      } else if (id === "TIT1" || id === "TT1") {
        result.releaseType = decodeId3Text(frameData);
      } else if (id === "TYER" || id === "TYE") {
        tyer = decodeId3Text(frameData);
      } else if (id === "TDAT") {
        tdat = decodeId3Text(frameData);
      } else if (id === "TDRC") {
        tdrc = decodeId3Text(frameData);
      } else if (id === "TCON" || id === "TCO") {
        const list = decodeId3MultiText(frameData);
        if (list.length) {
          result.genres = list;
          result.genre = list.join(", ");
        }
      } else if ((id === "USLT" || id === "ULT") && !result.lyrics) {
        const lyr = decodeUslt(frameData);
        if (lyr) result.lyrics = lyr;
      } else if ((id === "APIC" || id === "PIC") && !result.coverImage) {
        const pic = extractApicBytes(frameData, versionMajor === 2);
        if (pic) result.coverImage = pic;
      }
    }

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
    return result;
  }

  // Fallback: ID3v1 (last 128 bytes starting with "TAG")
  if (allBytes.length >= 128) {
    const base = allBytes.length - 128;
    if (allBytes[base] === 0x54 && allBytes[base + 1] === 0x41 && allBytes[base + 2] === 0x47) {
      const title = decodeLatin1(allBytes.subarray(base + 3, base + 33));
      const artist = decodeLatin1(allBytes.subarray(base + 33, base + 63));
      const album = decodeLatin1(allBytes.subarray(base + 63, base + 93));
      const year = decodeLatin1(allBytes.subarray(base + 93, base + 97));
      if (title) result.title = title;
      if (artist) {
        result.artists = splitMultiValues(artist, true);
        result.artist = result.artists.join(", ");
      }
      if (album) {
        result.albums = splitMultiValues(album);
        result.album = result.albums.join(", ");
      }
      if (/^\d{4}$/.test(year)) {
        result.year = year;
        result.releaseDate = year;
      }
    }
  }

  return result;
}

/* ==========================================================================
   M4A / MP4 iTunes Atom Parser (©nam, ©ART, ©alb, ©day, ©gen, ©lyr, covr)
   ========================================================================== */

export function parseMp4FromBytes(allBytes) {
  const result = {};
  if (!allBytes || allBytes.length < 16) return result;
  // Check ftyp box near start
  const boxType = String.fromCharCode(allBytes[4], allBytes[5], allBytes[6], allBytes[7]);
  if (boxType !== "ftyp") return result;

  const readAtomString = (buf, offset) =>
    String.fromCharCode(buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]);

  const walkAtoms = (start, end, depth = 0) => {
    if (depth > 8) return;
    let pos = start;
    while (pos + 8 <= end) {
      let size = readUint32BE(allBytes, pos);
      const name = readAtomString(allBytes, pos + 4);
      if (size === 0) size = end - pos;
      if (size < 8 || pos + size > end) break;

      const bodyStart = pos + 8;
      const bodyEnd = pos + size;

      if (name === "moov" || name === "udta" || name === "ilst") {
        walkAtoms(bodyStart, bodyEnd, depth + 1);
      } else if (name === "meta") {
        // meta box has 4-byte version/flags header before child atoms
        walkAtoms(bodyStart + 4, bodyEnd, depth + 1);
      } else if (
        name === "\u00a9nam" ||
        name === "\u00a9ART" ||
        name === "\u00a9alb" ||
        name === "\u00a9day" ||
        name === "\u00a9gen" ||
        name === "\u00a9lyr" ||
        name === "covr"
      ) {
        // Look for child 'data' atom
        let dPos = bodyStart;
        while (dPos + 16 <= bodyEnd) {
          const dSize = readUint32BE(allBytes, dPos);
          const dName = readAtomString(allBytes, dPos + 4);
          if (dSize < 16 || dPos + dSize > bodyEnd) break;
          if (dName === "data") {
            const payload = allBytes.subarray(dPos + 16, dPos + dSize);
            if (name === "covr" && !result.coverImage) {
              const typeFlag = readUint32BE(allBytes, dPos + 8);
              const ext = typeFlag === 14 ? "png" : "jpg";
              result.coverImage = { bytes: payload, ext };
            } else {
              const text = decodeUtf8(payload);
              if (name === "\u00a9nam" && text) result.title = text;
              else if (name === "\u00a9ART" && text) {
                result.artists = splitMultiValues(text, true);
                result.artist = result.artists.join(", ");
              } else if (name === "\u00a9alb" && text) {
                result.albums = splitMultiValues(text);
                result.album = result.albums.join(", ");
              } else if (name === "\u00a9day" && text) {
                const parsed = parseReleaseDate(text);
                if (parsed.iso) {
                  result.releaseDate = parsed.iso;
                  result.year = parsed.year;
                }
              } else if (name === "\u00a9gen" && text) {
                result.genres = splitMultiValues(text, true);
                result.genre = result.genres.join(", ");
              } else if (name === "\u00a9lyr" && text) {
                result.lyrics = text;
              }
            }
          }
          dPos += dSize;
        }
      }
      pos += size;
    }
  };

  walkAtoms(0, allBytes.length, 0);
  return result;
}

/* ==========================================================================
   Read Metadata from Local File URI & Persist Extracted Cover Art to Disk
   ========================================================================== */

export async function readAudioMetadataFromUri(uri, fileName = "") {
  try {
    const file = new File(uri);
    const bytes = await file.bytes();
    if (!bytes || bytes.length < 16) return {};

    const isMp4 =
      /\.m4a$|\.mp4$|\.aac$/i.test(fileName) ||
      (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70);

    const parsed = isMp4 ? parseMp4FromBytes(bytes) : parseId3FromBytes(bytes);

    if (parsed.coverImage?.bytes?.length > 16) {
      try {
        const dir = new Directory(Paths.document, "sonotheca_covers");
        if (!dir.exists) {
          dir.create({ idempotent: true, intermediates: true });
        }
        const coverFile = new File(dir, `${makeId()}.${parsed.coverImage.ext || "jpg"}`);
        await coverFile.write(parsed.coverImage.bytes);
        parsed.picture = coverFile.uri;
      } catch {
        // Ignore cover save failure
      }
      delete parsed.coverImage;
    }

    return parsed;
  } catch (err) {
    console.warn("Mobile metadata read error:", err);
    return {};
  }
}

/* ==========================================================================
   ID3v2.3 Binary Writer for Mobile MP3 Files (persists tags back into .mp3!)
   ========================================================================== */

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
  frame.set(payload, 10);
  return frame;
}

function buildAsciiFrame(frameId, text) {
  if (!text) return null;
  const s = String(text);
  const payload = new Uint8Array(1 + s.length);
  payload[0] = 0x00;
  for (let i = 0; i < s.length; i++) payload[1 + i] = s.charCodeAt(i) & 0xff;

  const frame = new Uint8Array(10 + payload.length);
  for (let i = 0; i < 4; i++) frame[i] = frameId.charCodeAt(i);
  frame.set(writeUint32BE(payload.length), 4);
  frame.set(payload, 10);
  return frame;
}

function buildUsltFrame(lyricsText) {
  if (!lyricsText || !String(lyricsText).trim()) return null;
  const encoded = encodeUtf16LEWithBom(String(lyricsText).trim());
  const payload = new Uint8Array(6 + encoded.length);
  payload[0] = 0x01;
  payload[1] = 0x76; // 'v'
  payload[2] = 0x69; // 'i'
  payload[3] = 0x65; // 'e'
  payload[4] = 0x00;
  payload[5] = 0x00;
  payload.set(encoded, 6);

  const frame = new Uint8Array(10 + payload.length);
  frame[0] = 0x55;
  frame[1] = 0x53;
  frame[2] = 0x4c;
  frame[3] = 0x54;
  frame.set(writeUint32BE(payload.length), 4);
  frame.set(payload, 10);
  return frame;
}

function buildApicFrameFromBytes(imgBytes, mime = "image/jpeg") {
  if (!imgBytes || imgBytes.length === 0) return null;
  const mimeBytes = new Uint8Array(mime.length);
  for (let i = 0; i < mime.length; i++) mimeBytes[i] = mime.charCodeAt(i) & 0xff;

  const payload = new Uint8Array(1 + mimeBytes.length + 3 + imgBytes.length);
  let p = 0;
  payload[p++] = 0x00;
  payload.set(mimeBytes, p);
  p += mimeBytes.length;
  payload[p++] = 0x00;
  payload[p++] = 0x03; // Front Cover
  payload[p++] = 0x00;
  payload.set(imgBytes, p);

  const frame = new Uint8Array(10 + payload.length);
  frame[0] = 0x41;
  frame[1] = 0x50;
  frame[2] = 0x49;
  frame[3] = 0x43;
  frame.set(writeUint32BE(payload.length), 4);
  frame.set(payload, 10);
  return frame;
}

export async function writeId3TagsToMp3Uri(mp3Uri, fileName, metadata) {
  if (!mp3Uri || !/\.mp3$/i.test(fileName || mp3Uri)) return false;
  try {
    const mp3File = new File(mp3Uri);
    const originalBytes = await mp3File.bytes();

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

    let apicFrame = null;
    if (metadata.picture && metadata.picture.startsWith("file://")) {
      try {
        const covFile = new File(metadata.picture);
        const covBytes = await covFile.bytes();
        const mime = /\.png$/i.test(metadata.picture) ? "image/png" : "image/jpeg";
        apicFrame = buildApicFrameFromBytes(covBytes, mime);
      } catch {
        // skip cover if unreadable
      }
    }

    const parsedDate = parseReleaseDate(metadata.releaseDate || metadata.year || "");
    const tdat = parsedDate.month ? `${parsedDate.day || "00"}${parsedDate.month}` : "";

    const artistStr = splitMultiValues(metadata.artists?.length ? metadata.artists : metadata.artist).join("; ");
    const albumStr = splitMultiValues(metadata.albums?.length ? metadata.albums : metadata.album).join("; ");
    const genreStr = splitMultiValues(metadata.genres?.length ? metadata.genres : metadata.genre).join("; ");

    const frames = [
      buildTextFrame("TIT2", metadata.title?.trim()),
      buildTextFrame("TPE1", artistStr),
      buildTextFrame("TALB", albumStr),
      buildTextFrame("TIT1", metadata.releaseType?.trim()),
      buildTextFrame("TCON", genreStr),
      parsedDate.year ? buildAsciiFrame("TYER", parsedDate.year) : null,
      tdat ? buildAsciiFrame("TDAT", tdat) : null,
      parsedDate.iso ? buildAsciiFrame("TDRC", parsedDate.iso) : null,
      metadata.lyrics ? buildUsltFrame(metadata.lyrics) : null,
      apicFrame,
    ].filter(Boolean);

    const totalFramesSize = frames.reduce((sum, f) => sum + f.length, 0);
    const header = new Uint8Array(10);
    header[0] = 0x49;
    header[1] = 0x44;
    header[2] = 0x33;
    header[3] = 0x03;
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

    await mp3File.write(combined);
    return true;
  } catch (err) {
    console.warn("Mobile ID3 write error:", err);
    return false;
  }
}
