import { useState, useRef, useMemo } from "react";
import { CheckIcon, CloseIcon, ImageIcon, SaveIcon, SonothecaLogo } from "./Icons";
import SmartComboInput from "./SmartComboInput";
import SmartSelect from "./SmartSelect";
import MultiTagInput from "./MultiTagInput";
import { COLLECTION_TYPES } from "../themePresets";
import {
  composeReleaseDate,
  formatReleaseDateDisplay,
  parseReleaseDate,
  splitMultiValues,
} from "../utils/id3";
import { autoCropCoverImage } from "../utils/imageCrop";

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 45 }, (_, i) => String(CURRENT_YEAR - i));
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

export default function CollectionModal({
  initialCollection = null,
  playlist = [],
  artistSuggestions = [],
  onClose,
  onSave,
}) {
  const parsedDate = parseReleaseDate(initialCollection?.releaseDate || "");
  const [name, setName] = useState(initialCollection?.name || "");
  const [type, setType] = useState(initialCollection?.type || "album");
  const [artists, setArtists] = useState(() =>
    splitMultiValues(initialCollection?.artist || "", { splitComma: true })
  );
  const [description, setDescription] = useState(initialCollection?.description || "");
  const [day, setDay] = useState(parsedDate.day);
  const [month, setMonth] = useState(parsedDate.month);
  const [year, setYear] = useState(parsedDate.year);
  const [cover, setCover] = useState(initialCollection?.cover || null);
  const [songIds, setSongIds] = useState(() => new Set(initialCollection?.songIds || []));
  const [syncToSongs, setSyncToSongs] = useState(
    !initialCollection && (initialCollection?.type || "album") !== "playlist"
  );
  // Independent cover art by default: do NOT overwrite song covers unless user opts in!
  const [applyCoverToMissingSongs, setApplyCoverToMissingSongs] = useState(false);
  const [songSearch, setSongSearch] = useState("");

  const coverInputRef = useRef(null);

  const filteredSongs = useMemo(() => {
    const q = songSearch.trim().toLowerCase();
    if (!q) return playlist;
    return playlist.filter((s) => {
      const t = (s.metadata?.title || s.name).toLowerCase();
      const a = (s.metadata?.artist || "").toLowerCase();
      return t.includes(q) || a.includes(q);
    });
  }, [playlist, songSearch]);

  const toggleSong = (id) => {
    setSongIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCoverPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const cropped = await autoCropCoverImage(file, { size: 640, quality: 0.9 });
      setCover(cropped);
    } catch {
      const reader = new FileReader();
      reader.onload = () => setCover(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const previewDate = formatReleaseDateDisplay(composeReleaseDate({ year, month, day }));

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;

    const releaseDate = composeReleaseDate({ year, month, day });
    onSave(
      {
        id: initialCollection?.id || crypto.randomUUID(),
        name: trimmedName,
        type,
        artist: artists.join(", "),
        description: description.trim(),
        releaseDate,
        cover,
        songIds: [...songIds],
        createdAt: initialCollection?.createdAt || Date.now(),
      },
      {
        syncToSongs: type !== "playlist" && syncToSongs,
        applyCoverToMissingSongs: Boolean(cover && applyCoverToMissingSongs),
      }
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <form
        className="modal-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <input
          ref={coverInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleCoverPick}
          style={{ display: "none" }}
        />

        <div className="modal-header">
          <h2 className="modal-title">
            {initialCollection ? "Chỉnh sửa bộ sưu tập" : "Tạo Playlist / Album / EP / Single"}
          </h2>
          <button type="button" className="dock-icon-btn" onClick={onClose} aria-label="Đóng">
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Collection Type Selector */}
        <div className="tag-field">
          <label>Phân loại phát hành</label>
          <div className="modal-type-grid">
            {COLLECTION_TYPES.map((ct) => (
              <button
                key={ct.id}
                type="button"
                className={`option-tile ${type === ct.id ? "option-tile--active" : ""}`}
                style={{ padding: "9px 11px" }}
                onClick={() => {
                  setType(ct.id);
                  if (!initialCollection) setSyncToSongs(ct.id !== "playlist");
                }}
              >
                <span className="option-tile__title" style={{ fontSize: "13px" }}>
                  {ct.label}
                </span>
                <span className="option-tile__desc" style={{ fontSize: "11px" }}>
                  {ct.desc}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Independent Cover Art + Name */}
        <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="collection-hero__cover"
            style={{ width: 92, height: 92, borderRadius: 16, cursor: "pointer" }}
            onClick={() => coverInputRef.current?.click()}
            title="Chọn ảnh bìa riêng cho bộ sưu tập (tự động cắt vuông 1:1)"
          >
            {cover ? <img src={cover} alt="Cover" /> : <SonothecaLogo size={42} />}
          </button>

          <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: "10px" }}>
            <div className="tag-field">
              <label htmlFor="col-name">
                Tên {COLLECTION_TYPES.find((c) => c.id === type)?.label}
              </label>
              <input
                id="col-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Sky Tour, Đêm Lo-fi, EP Mùa Thu..."
              />
            </div>

            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "6px 12px", fontSize: "12px" }}
                onClick={() => coverInputRef.current?.click()}
              >
                <ImageIcon size={14} />
                <span>{cover ? "Đổi ảnh bìa riêng" : "Chọn ảnh bìa riêng"}</span>
              </button>
              {cover && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "6px 10px", fontSize: "12px" }}
                  onClick={() => setCover(null)}
                >
                  Xóa ảnh
                </button>
              )}
              <span style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                Ảnh bìa độc lập với từng bài hát
              </span>
            </div>
          </div>
        </div>

        {/* Full-Width Artist Multi-Tag Field */}
        <div className="tag-field">
          <label htmlFor="col-artist">Ca sĩ / Chủ sở hữu (chọn nhanh hoặc nhập nhiều tên)</label>
          <MultiTagInput
            id="col-artist"
            values={artists}
            onChange={setArtists}
            options={artistSuggestions}
            placeholder="Chọn từ danh sách hoặc nhập rồi nhấn Enter..."
          />
        </div>

        {/* Full-Width Spacious Flexible Release Date (Day / Month / Year — all portal dropdowns!) */}
        <div className="tag-field">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <label>Ngày phát hành (chỉ ghi Năm, Tháng/Năm hoặc đầy đủ)</label>
            {previewDate && (
              <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--accent-text)" }}>
                Hiển thị: {previewDate}
              </span>
            )}
          </div>

          <div className="date-flex-row date-flex-row--spacious">
            <SmartSelect
              value={day}
              onChange={setDay}
              options={DAY_OPTIONS}
              placeholder="Ngày (tùy chọn)"
              disabled={!month}
              ariaLabel="Ngày phát hành"
            />

            <SmartSelect
              value={month}
              onChange={(nextM) => {
                setMonth(nextM);
                if (!nextM) setDay("");
              }}
              options={MONTH_OPTIONS}
              placeholder="Tháng (tùy chọn)"
              ariaLabel="Tháng phát hành"
            />

            <SmartComboInput
              id="col-year"
              value={year}
              onChange={(val) => setYear(val.replace(/\D/g, "").slice(0, 4))}
              options={YEAR_OPTIONS}
              placeholder="Năm (VD: 2026)"
            />
          </div>
        </div>

        {/* Optional Description */}
        <div className="tag-field">
          <label htmlFor="col-desc">Mô tả ngắn (tùy chọn)</label>
          <input
            id="col-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ghi chú về album, tâm trạng hoặc câu chuyện phát hành..."
          />
        </div>

        {/* Optional Sync Toggles */}
        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          {type !== "playlist" && (
            <div className="setting-row" style={{ padding: "8px 0" }}>
              <div>
                <div className="setting-row__title" style={{ fontSize: "13px" }}>
                  Gắn tên {COLLECTION_TYPES.find((c) => c.id === type)?.label} vào thẻ bài hát đã chọn
                </div>
                <div className="setting-row__sub">
                  Thêm tên bộ sưu tập vào mục Album của các bài bên dưới (vẫn giữ nguyên các album cũ của bài)
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={syncToSongs}
                className={`toggle-switch ${syncToSongs ? "toggle-switch--on" : ""}`}
                onClick={() => setSyncToSongs((v) => !v)}
              >
                <span className="toggle-switch__thumb" />
              </button>
            </div>
          )}

          {cover && (
            <div className="setting-row" style={{ padding: "8px 0" }}>
              <div>
                <div className="setting-row__title" style={{ fontSize: "13px" }}>
                  Dùng ảnh bìa này cho bài hát chưa có ảnh
                </div>
                <div className="setting-row__sub">
                  Tắt để giữ ảnh bìa bộ sưu tập hoàn toàn tách biệt với ảnh bìa của từng bài hát
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={applyCoverToMissingSongs}
                className={`toggle-switch ${applyCoverToMissingSongs ? "toggle-switch--on" : ""}`}
                onClick={() => setApplyCoverToMissingSongs((v) => !v)}
              >
                <span className="toggle-switch__thumb" />
              </button>
            </div>
          )}
        </div>

        {/* Track Picker */}
        <div className="tag-field">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <label>Chọn bài hát đưa vào ({songIds.size} bài)</label>
            {playlist.length > 5 && (
              <input
                type="text"
                value={songSearch}
                onChange={(e) => setSongSearch(e.target.value)}
                placeholder="Lọc bài hát..."
                style={{ width: "180px", padding: "6px 10px", fontSize: "12.5px" }}
              />
            )}
          </div>

          <div className="modal-song-picker">
            {filteredSongs.length === 0 ? (
              <div className="combo-empty">Chưa có bài hát nào trong thư viện</div>
            ) : (
              filteredSongs.map((song) => {
                const checked = songIds.has(song.id);
                const title = song.metadata?.title || song.name.replace(/\.[^/.]+$/, "");
                const art = song.metadata?.artist || "Nghệ sĩ chưa rõ";
                return (
                  <div
                    key={song.id}
                    className={`modal-song-item ${checked ? "modal-song-item--checked" : ""}`}
                    onClick={() => toggleSong(song.id)}
                    role="checkbox"
                    aria-checked={checked}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && toggleSong(song.id)}
                  >
                    <div className={`track-checkbox ${checked ? "track-checkbox--checked" : ""}`}>
                      {checked && <CheckIcon size={12} />}
                    </div>
                    <div className="track-row__art" style={{ width: 34, height: 34, borderRadius: 8 }}>
                      {song.metadata?.picture ? (
                        <img src={song.metadata.picture} alt="" />
                      ) : (
                        <SonothecaLogo size={17} />
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: "13px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {title}
                      </div>
                      <div style={{ fontSize: "11.5px", color: "var(--text-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {art}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Hủy
          </button>
          <button type="submit" className="header-upload-btn" disabled={!name.trim()}>
            <SaveIcon size={15} />
            <span>{initialCollection ? "Cập nhật" : "Tạo bộ sưu tập"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
