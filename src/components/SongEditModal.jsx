import { useState, useEffect, useRef, useMemo } from "react";
import {
  ClockIcon,
  CloseIcon,
  DownloadIcon,
  ImageIcon,
  LinkFileIcon,
  LyricsIcon,
  SaveIcon,
  SonothecaLogo,
  SparklesIcon,
  UploadIcon,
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
import {
  formatLrcTimestamp,
  getActiveLyricIndex,
  parseLyrics,
  shiftLrcTimestamps,
} from "../utils/lyrics";
import {
  fetchArtworkAsDataUrl,
  fetchOnlineLyrics,
  fetchOnlineTrackMeta,
} from "../utils/onlineLookup";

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
 * Spacious Glassmorphic Song & Lyrics Studio Modal (fixed height — ZERO tab-switch jump!).
 * - Tab 1: Metadata, 1:1 cropped cover art, multi-artist/album/genre, flexible release date.
 * - Tab 2: Full-size Lyrics Studio with .LRC/.TXT import, 1-click timestamp stamper,
 *   cursor timestamp insertion, and live synced karaoke preview!
 */
export default function SongEditModal({
  song,
  initialTab = "info",
  suggestions,
  currentTime = 0,
  duration = 0,
  onSaveMetadata,
  onDownloadTagged,
  onClose,
}) {
  const [activeSection, setActiveSection] = useState(initialTab);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [tapSyncMode, setTapSyncMode] = useState(false);
  const [fetchingLyrics, setFetchingLyrics] = useState(false);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [lookupMessage, setLookupMessage] = useState("");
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
  const lrcFileInputRef = useRef(null);
  const lyricsAreaRef = useRef(null);

  useEffect(() => {
    if (!song) return;
    setActiveSection(initialTab || "info");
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
    setLookupMessage("");
    setTapSyncMode(false);
  }, [song, initialTab]);

  useEffect(() => {
    if (!song) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [song, onClose]);

  // Beat-Sync Mode: press Space anywhere in Lyrics Studio to stamp the next unstamped line!
  useEffect(() => {
    if (!song || activeSection !== "lyrics" || !tapSyncMode) return;
    const onSpace = (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        setForm((p) => {
          const rawLines = p.lyrics.split(/\r?\n/);
          const stamp = formatLrcTimestamp(currentTime);
          const lrcCheck = /^\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/;
          const idx = rawLines.findIndex((l) => l.trim() && !lrcCheck.test(l.trim()));
          if (idx === -1) return p;
          rawLines[idx] = `${stamp} ${rawLines[idx].trim()}`;
          return { ...p, lyrics: rawLines.join("\n") };
        });
      }
    };
    window.addEventListener("keydown", onSpace);
    return () => window.removeEventListener("keydown", onSpace);
  }, [song, activeSection, tapSyncMode, currentTime]);

  const parsedPreview = useMemo(() => parseLyrics(form.lyrics), [form.lyrics]);
  const activePreviewIdx = useMemo(
    () => getActiveLyricIndex(parsedPreview, currentTime, duration || song?.metadata?.duration || 0),
    [parsedPreview, currentTime, duration, song?.metadata?.duration]
  );
  const nonEmptyLineCount = useMemo(
    () => form.lyrics.split(/\r?\n/).filter((l) => l.trim()).length,
    [form.lyrics]
  );
  const stampedLineCount = useMemo(
    () => parsedPreview.lines.filter((l) => l.time !== null).length,
    [parsedPreview]
  );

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

  const handleImportLyricsFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      if (text.trim()) {
        setForm((p) => ({ ...p, lyrics: text.replace(/^\uFEFF/, "").trim() }));
      }
    } catch {
      // ignore read failure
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

  const handleInsertStampAtCursor = () => {
    const el = lyricsAreaRef.current;
    const stamp = `${formatLrcTimestamp(currentTime)} `;
    if (!el) {
      setForm((p) => ({ ...p, lyrics: p.lyrics ? `${p.lyrics}\n${stamp}` : stamp }));
      return;
    }
    const start = el.selectionStart ?? form.lyrics.length;
    const end = el.selectionEnd ?? start;
    const next = form.lyrics.slice(0, start) + stamp + form.lyrics.slice(end);
    setForm((p) => ({ ...p, lyrics: next }));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + stamp.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleStripTimestamps = () => {
    const cleaned = form.lyrics
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/, ""))
      .join("\n");
    setForm((p) => ({ ...p, lyrics: cleaned }));
  };

  const handleShiftLyricsOffset = (deltaSec) => {
    setForm((p) => ({ ...p, lyrics: shiftLrcTimestamps(p.lyrics, deltaSec) }));
    setLookupMessage(`Đã dịch toàn bộ mốc lời ${deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`}`);
  };

  const handleAutoFetchLyrics = async () => {
    if (fetchingLyrics) return;
    setFetchingLyrics(true);
    setLookupMessage("Đang tìm lời bài hát trên LRCLIB...");
    try {
      const res = await fetchOnlineLyrics({
        title: form.title,
        artist: form.artists.join(", "),
        album: form.albums[0] || "",
        duration: duration || song.metadata?.duration || 0,
      });
      if (res.ok && res.bestLyrics) {
        setForm((p) => ({ ...p, lyrics: res.bestLyrics }));
        setLookupMessage(
          res.isSynced
            ? `Đã tìm thấy lời .LRC đồng bộ (${res.matchedTrack})`
            : `Đã tìm thấy lời văn bản (${res.matchedTrack})`
        );
      } else {
        setLookupMessage(res.error || "Không tìm thấy lời phù hợp.");
      }
    } finally {
      setFetchingLyrics(false);
    }
  };

  const handleAutoFetchMeta = async () => {
    if (fetchingMeta) return;
    setFetchingMeta(true);
    setLookupMessage("Đang tìm ảnh bìa & thông tin bài hát...");
    try {
      const res = await fetchOnlineTrackMeta({
        title: form.title,
        artist: form.artists.join(", "),
      });
      if (!res.ok) {
        setLookupMessage(res.error || "Không tìm thấy thông tin khớp.");
        return;
      }
      const coverDataUrl = res.artworkUrl ? await fetchArtworkAsDataUrl(res.artworkUrl) : null;
      const parsedDate = parseReleaseDate(res.releaseDate || "");
      setForm((p) => ({
        ...p,
        title: p.title || res.title,
        artists: p.artists.length > 0 ? p.artists : res.artist ? splitMultiValues(res.artist, { splitComma: true }) : [],
        albums: res.album ? [...new Set([...p.albums, res.album])] : p.albums,
        genres: res.genre ? [...new Set([...p.genres, res.genre])] : p.genres,
        year: p.year || parsedDate.year,
        month: p.month || parsedDate.month,
        day: p.day || parsedDate.day,
        picture: coverDataUrl || p.picture,
      }));
      setLookupMessage(
        `Đã tự điền thông tin từ "${res.title} — ${res.artist}"${coverDataUrl ? " (kèm ảnh bìa HD)" : ""}`
      );
    } finally {
      setFetchingMeta(false);
    }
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
        className="modal-dialog modal-dialog--song-studio"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={coverInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleCoverPick}
          style={{ display: "none" }}
        />
        <input
          ref={lrcFileInputRef}
          type="file"
          accept=".lrc,.txt,text/plain"
          onChange={handleImportLyricsFile}
          style={{ display: "none" }}
        />

        {/* Fixed Modal Header + Clean 2-Tab Studio Switcher */}
        <div className="modal-header song-studio-header">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 className="modal-title" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {form.title || "Chỉnh sửa bài hát"}
            </h2>
            <p className="modal-subtitle">
              {isLinked && mp3Supported
                ? "Tự động ghi trực tiếp thẻ ID3v2.3 vào tệp .mp3 gốc"
                : mp3Supported
                ? "Lưu thẻ ID3v2.3 trong thư viện hoặc ghi đè tệp .mp3"
                : `Định dạng ${formatLabel} — Lưu trong thư viện`}
            </p>
          </div>

          <div className="studio-tab-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeSection === "info"}
              className={`studio-tab-btn ${activeSection === "info" ? "studio-tab-btn--active" : ""}`}
              onClick={() => setActiveSection("info")}
            >
              Thông tin
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSection === "lyrics"}
              className={`studio-tab-btn ${activeSection === "lyrics" ? "studio-tab-btn--active" : ""}`}
              onClick={() => setActiveSection("lyrics")}
            >
              <LyricsIcon size={14} />
              <span>Lời bài hát</span>
              {nonEmptyLineCount > 0 && (
                <span className="studio-tab-badge">{nonEmptyLineCount}</span>
              )}
            </button>
          </div>

          <button type="button" className="dock-icon-btn" onClick={onClose} aria-label="Đóng">
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Fixed-Height Internal Body (switching tabs NEVER jumps modal height!) */}
        {activeSection === "info" ? (
          <div className="song-studio-body">
            {/* Cover Art + Quick Jump to Lyrics Studio */}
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
                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "7px 13px", fontSize: "12.5px" }}
                    onClick={() => coverInputRef.current?.click()}
                  >
                    <ImageIcon size={14} />
                    <span>{form.picture ? "Đổi ảnh bìa (1:1)" : "Thêm ảnh bìa"}</span>
                  </button>
                  {form.picture && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "7px 11px", fontSize: "12.5px" }}
                      onClick={() => setForm((p) => ({ ...p, picture: null }))}
                    >
                      Gỡ ảnh
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "7px 13px", fontSize: "12.5px" }}
                    disabled={fetchingMeta}
                    onClick={handleAutoFetchMeta}
                    title="Tự động tìm ảnh bìa HD, Album, Thể loại và Ngày phát hành trực tuyến"
                  >
                    <SparklesIcon size={14} />
                    <span>{fetchingMeta ? "Đang tìm..." : "Tự tìm ảnh bìa & thông tin"}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "7px 13px", fontSize: "12.5px", marginLeft: "auto" }}
                    onClick={() => setActiveSection("lyrics")}
                  >
                    <LyricsIcon size={14} />
                    <span>
                      {nonEmptyLineCount > 0
                        ? `Mở khung lời (${nonEmptyLineCount} dòng)`
                        : "Mở khung thêm lời"}
                    </span>
                  </button>
                </div>
                {lookupMessage ? (
                  <span style={{ fontSize: "12px", color: "var(--accent-text)", fontWeight: 600 }}>
                    {lookupMessage}
                  </span>
                ) : (
                  <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                    Ảnh bìa được tự động cắt vuông 1:1 sắc nét để hiển thị đẹp trên cả mâm đĩa than và danh sách.
                  </span>
                )}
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
                <label htmlFor="modal-tag-artists">Ca sĩ / Nghệ sĩ (hỗ trợ nhiều ca sĩ)</label>
                <MultiTagInput
                  id="modal-tag-artists"
                  values={form.artists}
                  onChange={(next) => setForm((p) => ({ ...p, artists: next }))}
                  options={suggestions?.artists || []}
                  placeholder="Chọn từ danh sách hoặc nhập rồi nhấn Enter..."
                />
              </div>

              <div className="tag-field tag-field--full">
                <label htmlFor="modal-tag-albums">Album (1 bài có thể thuộc nhiều album)</label>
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
            </div>
          </div>
        ) : (
          /* SPACIOUS DEDICATED LYRICS STUDIO TAB */
          <div className="lyrics-studio-body">
            {/* Smart Sync, Auto-Fetch & Offset Toolbar */}
            <div className="lyrics-studio-toolbar">
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="header-upload-btn"
                  style={{ padding: "7px 13px", fontSize: "12.5px" }}
                  disabled={fetchingLyrics}
                  onClick={handleAutoFetchLyrics}
                  title="Tự động tìm lời bài hát .LRC đồng bộ trực tuyến từ LRCLIB"
                >
                  <SparklesIcon size={13} />
                  <span>{fetchingLyrics ? "Đang tìm lời..." : "Tự tìm lời .LRC"}</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "6px 11px", fontSize: "12px" }}
                  onClick={handleStampNextLine}
                  title="Gắn mốc thời gian hiện tại vào dòng chưa có mốc tiếp theo"
                >
                  <ClockIcon size={13} />
                  <span>Gắn mốc {formatLrcTimestamp(currentTime)}</span>
                </button>

                <button
                  type="button"
                  className={`btn-secondary ${tapSyncMode ? "btn-secondary--active" : ""}`}
                  style={{ padding: "6px 11px", fontSize: "12px" }}
                  onClick={() => setTapSyncMode((v) => !v)}
                  title="Bật chế độ gõ phím Space theo nhịp nhạc để đồng bộ liên tục từng dòng"
                >
                  <span>{tapSyncMode ? "Đang gõ nhịp (Space)" : "Gõ nhịp Space"}</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "6px 10px", fontSize: "12px" }}
                  onClick={handleInsertStampAtCursor}
                  title="Chèn mốc thời gian ngay vị trí con trỏ"
                >
                  <span>+ Con trỏ</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "6px 10px", fontSize: "12px" }}
                  onClick={() => lrcFileInputRef.current?.click()}
                  title="Tải trực tiếp tệp .lrc hoặc .txt từ máy tính"
                >
                  <UploadIcon size={13} />
                  <span>Nhập .LRC</span>
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
                {stampedLineCount > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "5px 9px", fontSize: "11.5px", fontVariantNumeric: "tabular-nums" }}
                      onClick={() => handleShiftLyricsOffset(-0.5)}
                      title="Dịch toàn bộ lời sớm hơn 0.5 giây"
                    >
                      -0.5s
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "5px 9px", fontSize: "11.5px", fontVariantNumeric: "tabular-nums" }}
                      onClick={() => handleShiftLyricsOffset(0.5)}
                      title="Dịch toàn bộ lời trễ hơn 0.5 giây"
                    >
                      +0.5s
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "5px 9px", fontSize: "11.5px" }}
                      onClick={handleStripTimestamps}
                    >
                      Gỡ mốc
                    </button>
                  </>
                )}
                {form.lyrics.trim().length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "5px 9px", fontSize: "11.5px" }}
                    onClick={() => setForm((p) => ({ ...p, lyrics: "" }))}
                  >
                    Xóa trắng
                  </button>
                )}
                <button
                  type="button"
                  className={`btn-secondary ${showLivePreview ? "btn-secondary--active" : ""}`}
                  style={{ padding: "5px 10px", fontSize: "11.5px" }}
                  onClick={() => setShowLivePreview((v) => !v)}
                >
                  <span>{showLivePreview ? "Ẩn xem trước" : "Xem trước"}</span>
                </button>
              </div>
            </div>

            {lookupMessage && (
              <div style={{ fontSize: "12px", color: "var(--accent-text)", fontWeight: 600 }}>
                {lookupMessage}
              </div>
            )}

            {/* Huge Comfortable Editor + Optional Live Synced Karaoke Preview Split */}
            <div className={`lyrics-studio-workspace ${showLivePreview ? "lyrics-studio-workspace--split" : ""}`}>
              <div className="lyrics-studio-editor-col">
                <textarea
                  ref={lyricsAreaRef}
                  id="modal-tag-lyrics"
                  className="lyrics-studio-textarea"
                  value={form.lyrics}
                  onChange={(e) => setForm((p) => ({ ...p, lyrics: e.target.value }))}
                  placeholder={
                    "Dán toàn bộ lời bài hát vào đây...\n\nHỗ trợ cả lời thường lẫn lời đồng bộ .LRC:\n[00:12.50] Dòng lời đầu tiên...\n[00:17.20] Dòng lời tiếp theo...\n\nMẹo: Mở nhạc chạy rồi bấm nút 'Gắn mốc dòng kế' theo nhịp hát để tạo karaoke cực nhanh."
                  }
                  spellCheck={false}
                />
                <div className="lyrics-studio-statusbar">
                  <span>
                    {nonEmptyLineCount} dòng lời
                    {stampedLineCount > 0 ? ` • ${stampedLineCount}/${nonEmptyLineCount} dòng đã đồng bộ .LRC` : " • Văn bản thường"}
                  </span>
                  <span>Lưu tự động vào khung USLT của tệp .mp3</span>
                </div>
              </div>

              {showLivePreview && (
                <div className="lyrics-studio-preview-col">
                  <div className="lyrics-studio-preview-head">
                    <span>Xem trước lời chạy</span>
                    <span style={{ color: "var(--accent-text)", fontVariantNumeric: "tabular-nums" }}>
                      {formatLrcTimestamp(currentTime)}
                    </span>
                  </div>
                  <div className="lyrics-studio-preview-scroll hide-scrollbar">
                    {parsedPreview.lines.length === 0 ? (
                      <div className="lyrics-studio-preview-empty">
                        <LyricsIcon size={24} />
                        <span>Bắt đầu nhập hoặc dán lời bên trái để xem trước trực tiếp tại đây.</span>
                      </div>
                    ) : (
                      parsedPreview.lines.map((line, i) => {
                        const isCur = i === activePreviewIdx;
                        return (
                          <div
                            key={i}
                            className={`lyrics-preview-row ${isCur ? "lyrics-preview-row--active" : ""}`}
                          >
                            {line.time !== null && (
                              <span className="lyrics-preview-time">
                                {formatLrcTimestamp(line.time)}
                              </span>
                            )}
                            <span className="lyrics-preview-text">{line.text}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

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
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              Hủy
            </button>
            <button
              type="button"
              className="header-upload-btn"
              onClick={() => handleSave(false)}
              disabled={saving}
            >
              <SaveIcon size={15} />
              <span>{saving ? "Đang lưu..." : "Lưu thay đổi"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
