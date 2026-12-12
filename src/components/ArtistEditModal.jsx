import { useState, useRef, useEffect } from "react";
import { CloseIcon, EditIcon, SaveIcon, UploadIcon } from "./Icons";
import MultiTagInput from "./MultiTagInput";
import { autoCropCoverImage } from "../utils/imageCrop";

/**
 * Edit Artist Modal — Renames artist across ALL matching songs, updates avatar/bio/genres,
 * and saves ID3v2.3 tags directly back into every affected .mp3 song file!
 */
export default function ArtistEditModal({
  artist,
  genreSuggestions = [],
  onSave,
  onClose,
}) {
  const isUnknownBucket = artist?.name === "Nghệ sĩ chưa rõ";
  const [newName, setNewName] = useState(isUnknownBucket ? "" : artist?.name || "");
  const [avatar, setAvatar] = useState(artist?.avatar || null);
  const [bio, setBio] = useState(artist?.bio || "");
  const [syncGenres, setSyncGenres] = useState(artist?.genres || []);
  const [applyAvatarToMissing, setApplyAvatarToMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  if (!artist) return null;

  const handlePickAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    const cropped = await autoCropCoverImage(file, { size: 640, quality: 0.9 });
    if (cropped) setAvatar(cropped);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanedName = newName.trim();
    if (!cleanedName) return;
    setSaving(true);
    try {
      await onSave?.(artist.name, {
        newName: cleanedName,
        avatar,
        bio: bio.trim(),
        syncGenres,
        applyAvatarToMissingCovers: applyAvatarToMissing,
      });
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  const initial = (newName.trim() || artist.name || "?")[0].toUpperCase();

  return (
    <div
      className="modal-backdrop"
      onClick={() => !saving && onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-label="Chỉnh sửa thông tin ca sĩ"
    >
      <div
        className="modal-dialog"
        style={{ maxWidth: "540px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <EditIcon size={17} />
              <span>Chỉnh sửa thông tin ca sĩ</span>
            </h2>
            <p className="modal-subtitle">
              Áp dụng đồng bộ cho {artist.songCount} bài hát và ghi trực tiếp vào tệp .mp3
            </p>
          </div>
          <button
            type="button"
            className="dock-icon-btn"
            onClick={() => !saving && onClose?.()}
            aria-label="Đóng"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {/* Circular Artist Avatar */}
          <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
            <div
              className="artist-avatar artist-avatar--lg"
              style={{ cursor: "pointer" }}
              onClick={() => fileRef.current?.click()}
              title="Nhấn để chọn ảnh đại diện ca sĩ (tự động cắt vuông 1:1)"
            >
              {avatar ? <img src={avatar} alt={newName || artist.name} /> : <span>{initial}</span>}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", flex: 1, minWidth: "180px" }}>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => fileRef.current?.click()}
                >
                  <UploadIcon size={14} />
                  <span>{avatar ? "Đổi ảnh ca sĩ" : "Chọn ảnh ca sĩ"}</span>
                </button>
                {avatar && (
                  <button
                    type="button"
                    className="btn-ghost-danger"
                    onClick={() => setAvatar(null)}
                  >
                    Gỡ ảnh
                  </button>
                )}
              </div>
              <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                Tự động căn giữa & cắt tròn 1:1 sắc nét
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePickAvatar}
                style={{ display: "none" }}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="artist-edit-name">Tên ca sĩ / Nghệ sĩ *</label>
            <input
              id="artist-edit-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nhập tên ca sĩ chuẩn..."
              required
            />
          </div>

          <div className="form-field">
            <label>Thể loại gắn thêm cho các bài hát của ca sĩ (tùy chọn)</label>
            <MultiTagInput
              values={syncGenres}
              onChange={setSyncGenres}
              suggestions={genreSuggestions}
              placeholder="V-Pop, Ballad, Indie..."
              splitComma
            />
          </div>

          <div className="form-field">
            <label htmlFor="artist-edit-bio">Tiểu sử / Ghi chú về ca sĩ</label>
            <textarea
              id="artist-edit-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Thông tin ngắn gọn về nghệ sĩ..."
            />
          </div>

          {avatar && (
            <label className="checkbox-row" style={{ display: "flex", alignItems: "center", gap: "9px", fontSize: "13px", color: "var(--text-secondary)", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={applyAvatarToMissing}
                onChange={(e) => setApplyAvatarToMissing(e.target.checked)}
              />
              <span>Dùng ảnh này làm ảnh bìa cho các bài hát chưa có ảnh bìa của ca sĩ</span>
            </label>
          )}

          <div
            style={{
              padding: "10px 12px",
              borderRadius: "12px",
              background: "var(--accent-soft)",
              border: "1px solid rgba(var(--accent-rgb), 0.28)",
              fontSize: "12.5px",
              color: "var(--text-secondary)",
              lineHeight: 1.5,
            }}
          >
            Thay đổi sẽ cập nhật đồng loạt thẻ ID3v2.3 (<code>TPE1</code>, <code>TCON</code>) cho{" "}
            <strong style={{ color: "var(--text-primary)" }}>{artist.songCount} bài hát</strong> và ghi trực tiếp vào tệp <code>.mp3</code> gốc.
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="header-upload-btn"
              disabled={saving || !newName.trim()}
            >
              <SaveIcon size={15} />
              <span>{saving ? "Đang lưu vào tệp nhạc..." : "Lưu & Ghi vào tệp bài hát"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
