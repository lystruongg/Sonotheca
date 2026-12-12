import { useState, useEffect, useRef } from "react";
import {
  ClockIcon,
  CloseIcon,
  DownloadIcon,
  ImageIcon,
  LinkFileIcon,
  SaveIcon,
  SonothecaLogo,
} from "./Icons";
import SmartComboInput from "./SmartComboInput";
import SmartSelect from "./SmartSelect";
import MultiTagInput from "./MultiTagInput";
import { RELEASE_TYPE_SUGGESTIONS } from "../themePresets";
import {
  composeReleaseDate,
  formatReleaseDateDisplay,
  isMp3File,
  parseReleaseDate,
  splitMultiValues,
} from "../utils/id3";
import { autoCropCoverImage } from "../utils/imageCrop";
import { formatLrcTimestamp } from "../utils/lyrics";

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_SUGGESTIONS = Array.from({ length: 45 }, (_, i) => String(CURRENT_YEAR - i));
const MONTH_OPTIONS = [
  { value: "", label: "Tháng (tùy chọn)" },
  ...Array.from({ length: 12 }, (_, i) => {
    const mm = String(i + 1).padStart(2, "0");
    return { value: mm, label: `Tháng ${mm}` };
  }),
];
const DAY_OPTIONS = [
  { value: "", label: "Ngày (tùy chọn)" },
  ...Array.from({ length: 31 }, (_, i) => {
    const dd = String(i + 1).padStart(2, "0");
    return { value: dd, label: `Ngày ${dd}` };
  }),
];

/**
 * Reusable Glassmorphic Modal to edit ANY song's metadata, 1:1 cropped cover art,
 * and synced (.LRC) lyrics from Playlist, Album/Collection, Favorites, or Now Playing.
 */
export default function SongEditModal({
  song,
  suggestions,
  currentTime = 0,
  onSaveMetadata,
  onDownloadTagged,
  onClose,
}) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    artists: [],
    albums: [],
    releaseType: "",
    day: "",
    month: "",
    year: "",
    genres: [],
    picture: null,
    lyrics: "",
  });

  const coverInputRef = useRef(null);

  useEffect(() => {
    if (!song) return;
    const parsedDate = parseReleaseDate(
      song.metadata?.releaseDate || song.metadata?.year || ""
    );
    const initialArtists = song.metadata?.artists?.length
      ? song.metadata.artists
      : song.metadata?.artist && song.metadata.artist !== "Nghệ sĩ chưa rõ"
      ? splitMultiValues(song.metadata.artist, { splitComma: true })
      : [];
    const initialAlbums = song.metadata?.albums?.length
      ? song.metadata.albums
      : splitMultiValues(song.metadata?.album || "");
    const initialGenres = song.metadata?.genres?.length
      ? song.metadata.genres
      : splitMultiValues(song.metadata?.genre || "", { splitComma: true });

    setForm({
      title: song.metadata?.title || song.name?.replace(/\.[^/.]+$/, "") || "",
      artists: initialArtists,
      albums: initialAlbums,
      releaseType: song.metadata?.releaseType || "",
      day: parsedDate.day,
      month: parsedDate.month,
      year: parsedDate.year,
      genres: initialGenres,
      picture: song.metadata?.picture || null,
      lyrics: song.metadata?.lyrics || "",
    });
  }, [song]);

  useEffect(() => {
    if (!song) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [song, onClose]);

  if (!song) return null;

  const mp3Supported = isMp3File(song.file || song.name);
  const isLinked = Boolean(song.fileHandle);
  const extMatch = song.name?.match(/\.([^.]+)$/);
  const formatLabel = extMatch ? extMatch[1].toUpperCase() : "AUDIO";
  const releaseDateDisplay = formatReleaseDateDisplay(
    composeReleaseDate({ year: form.year, month: form.month, day: form.day })
  );

  const handleCoverPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const cropped = await autoCropCoverImage(file, { size: 640, quality: 0.9 });
      setForm((prev) => ({ ...prev, picture: cropped }));
    } catch {
      const reader = new FileReader();
      reader.onload = () => setForm((prev) => ({ ...prev, picture: reader.result }));
      reader.readAsDataURL(file);
    }
  };

  const handleStampNextLine = () => {
    const rawLines = form.lyrics.split(/\r?\n/);
    const stamp = formatLrcTimestamp(currentTime);
    const lrcCheck = /^\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/;
    const idx = rawLines.findIndex((l) => l.trim() && !lrcCheck.test(l.trim()));
    if (idx === -1) return;
    rawLines[idx] = `${stamp} ${rawLines[idx].trim()}`;
    setForm((p) => ({ ...p, lyrics: rawLines.join("\n") }));
  };

  const handleSave = async (linkIfMissing = false) => {
    setSaving(true);
    try {
      const releaseDate = composeReleaseDate({
        year: form.year,
        month: form.month,
        day: form.day,
      });
      const res = await onSaveMetadata(
        song.id,
        {
          title: form.title.trim() || song.name.replace(/\.[^/.]+$/, ""),
          artists: form.artists,
          albums: form.albums,
          releaseType: form.releaseType.trim(),
          releaseDate,
          year: form.year.trim().slice(0, 4),
          genres: form.genres,
          picture: form.picture || null,
          lyrics: form.lyrics.trim(),
        },
        { linkIfMissing }
      );
      if (res?.ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-dialog"
        style={{ maxWidth: "620px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={coverInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleCoverPick}
          style={{ display: "none" }}
        />

        <div className="modal-header">
          <h2 className="modal-title">Chỉnh sửa thông tin bài hát</h2>
          <button type="button" className="dock-icon-btn" onClick={onClose} aria-label="Đóng">
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Cover + Direct File Status */}
        <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="collection-hero__cover"
            style={{ width: 88, height: 88, borderRadius: 16, cursor: "pointer" }}
            onClick={() => coverInputRef.current?.click()}
            title="Chọn ảnh bìa (tự động cắt vuông 1:1)"
          >
            {form.picture ? (
              <img src={form.picture} alt={form.title} />
            ) : (
              <SonothecaLogo size={40} />
            )}
          </button>

          <div style={{ flex: 1, minWidth: 200, display: "flex", flexDirection: "column", gap: "8px" }}>
            <span
              className={`tag-editor__status ${
                isLinked && mp3Supported
                  ? "tag-editor__status--linked"
                  : "tag-editor__status--unlinked"
              }`}
              style={{ alignSelf: "flex-start" }}
            >
              <LinkFileIcon size={13} />
              {isLinked && mp3Supported
                ? "Tự động lưu trực tiếp vào tệp .mp3 trên máy"
                : mp3Supported
                ? "Lưu thẻ ID3 trong thư viện hoặc ghi đè tệp .mp3"
                : `Định dạng ${formatLabel} — Lưu trong thư viện`}
            </span>

            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "6px 12px", fontSize: "12px" }}
                onClick={() => coverInputRef.current?.click()}
              >
                <ImageIcon size={14} />
                <span>{form.picture ? "Đổi ảnh bìa (cắt 1:1)" : "Thêm ảnh bìa"}</span>
              </button>
              {form.picture && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "6px 10px", fontSize: "12px" }}
                  onClick={() => setForm((p) => ({ ...p, picture: null }))}
                >
                  Xóa ảnh
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="tag-editor__grid">
          <div className="tag-field tag-field--full">
            <label htmlFor="modal-tag-title">Tên bài hát</label>
            <input
              id="modal-tag-title"
              type="text"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Nhập tên bài hát..."
            />
          </div>

          <div className="tag-field tag-field--full">
            <label htmlFor="modal-tag-artists">Ca sĩ / Nghệ sĩ (nhiều ca sĩ)</label>
            <MultiTagInput
              id="modal-tag-artists"
              values={form.artists}
              onChange={(next) => setForm((p) => ({ ...p, artists: next }))}
              options={suggestions?.artists || []}
              placeholder="Chọn từ danh sách hoặc nhập rồi nhấn Enter..."
            />
          </div>

          <div className="tag-field tag-field--full">
            <label htmlFor="modal-tag-albums">Album (1 bài có thể nằm trong nhiều album)</label>
            <MultiTagInput
              id="modal-tag-albums"
              values={form.albums}
              onChange={(next) => setForm((p) => ({ ...p, albums: next }))}
              options={suggestions?.albums || []}
              placeholder="Chọn hoặc thêm nhiều album..."
            />
          </div>

          <div className="tag-field">
            <label htmlFor="modal-tag-type">Loại phát hành</label>
            <SmartComboInput
              id="modal-tag-type"
              value={form.releaseType}
              onChange={(val) => setForm((p) => ({ ...p, releaseType: val }))}
              options={RELEASE_TYPE_SUGGESTIONS}
              placeholder="Single, EP, Album, OST..."
            />
          </div>

          <div className="tag-field">
            <label htmlFor="modal-tag-genres">Thể loại (nhiều thể loại)</label>
            <MultiTagInput
              id="modal-tag-genres"
              values={form.genres}
              onChange={(next) => setForm((p) => ({ ...p, genres: next }))}
              options={suggestions?.genres || []}
              placeholder="V-Pop, Indie, Lo-fi..."
            />
          </div>

          <div className="tag-field tag-field--full">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label>Ngày / Tháng / Năm phát hành</label>
              {releaseDateDisplay && (
                <span style={{ fontSize: "11.5px", color: "var(--accent-text)", fontWeight: 700 }}>
                  Hiển thị: {releaseDateDisplay}
                </span>
              )}
            </div>
            <div className="date-flex-row date-flex-row--spacious">
              <SmartSelect
                value={form.day}
                onChange={(val) => setForm((p) => ({ ...p, day: val }))}
                options={DAY_OPTIONS}
                placeholder="Ngày (tùy chọn)"
                disabled={!form.month}
                ariaLabel="Ngày phát hành"
              />
              <SmartSelect
                value={form.month}
                onChange={(nextM) =>
                  setForm((p) => ({ ...p, month: nextM, day: nextM ? p.day : "" }))
                }
                options={MONTH_OPTIONS}
                placeholder="Tháng (tùy chọn)"
                ariaLabel="Tháng phát hành"
              />
              <SmartComboInput
                id="modal-tag-year"
                value={form.year}
                onChange={(val) =>
                  setForm((p) => ({ ...p, year: val.replace(/\D/g, "").slice(0, 4) }))
                }
                options={YEAR_SUGGESTIONS}
                placeholder="Năm (VD: 2026)"
              />
            </div>
          </div>

          <div className="tag-field tag-field--full">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <label htmlFor="modal-tag-lyrics">Lời bài hát (lời thường hoặc .LRC)</label>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "4px 10px", fontSize: "11.5px" }}
                onClick={handleStampNextLine}
                title="Gắn mốc thời gian hiện tại vào dòng lời chưa có mốc tiếp theo"
              >
                <ClockIcon size={12} />
                <span>Gắn mốc {formatLrcTimestamp(currentTime)}</span>
              </button>
            </div>
            <textarea
              id="modal-tag-lyrics"
              className="lyrics-textarea"
              style={{ minHeight: "110px" }}
              value={form.lyrics}
              onChange={(e) => setForm((p) => ({ ...p, lyrics: e.target.value }))}
              placeholder={"Dán lời bài hát...\n[00:12.50] Dòng lời đồng bộ..."}
            />
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {mp3Supported && !isLinked && typeof window.showSaveFilePicker === "function" && (
              <button
                type="button"
                className="btn-secondary"
                disabled={saving}
                onClick={() => handleSave(true)}
              >
                <LinkFileIcon size={14} />
                <span>Ghi đè tệp .mp3 gốc</span>
              </button>
            )}
            {mp3Supported && (
              <button
                type="button"
                className="btn-secondary"
                disabled={saving}
                onClick={async () => {
                  await handleSave(false);
                  onDownloadTagged?.(song.id);
                }}
              >
                <DownloadIcon size={14} />
                <span>Xuất .mp3</span>
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Hủy
            </button>
            <button
              type="button"
              className="header-upload-btn"
              disabled={saving}
              onClick={() => handleSave(false)}
            >
              <SaveIcon size={15} />
              <span>{saving ? "Đang lưu..." : isLinked && mp3Supported ? "Lưu vào .mp3" : "Lưu thay đổi"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
