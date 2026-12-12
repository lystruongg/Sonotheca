import {
  CloseIcon,
  EditIcon,
  FolderPlusIcon,
  HeartIcon,
  PlayIcon,
  QueueIcon,
  SelectListIcon,
  SonothecaLogo,
  TrashIcon,
} from "./Icons";
import { formatMultiValues } from "../utils/id3";

/**
 * Native mobile Bottom Action Sheet for track operations (replaces right-click on touchscreens).
 */
export default function TrackActionSheet({
  song,
  isLiked,
  collections = [],
  onClose,
  onPlayNow,
  onQueueNext,
  onOpenDetails,
  onToggleLike,
  onSelectTrack,
  onAddToCollection,
  onDeleteTrack,
}) {
  if (!song) return null;

  const title = song.metadata?.title || song.name.replace(/\.[^/.]+$/, "");
  const artist = formatMultiValues(
    song.metadata?.artists || song.metadata?.artist,
    "Nghệ sĩ chưa rõ"
  );

  return (
    <div
      className="action-sheet-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Tùy chọn cho ${title}`}
    >
      <div className="action-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="mobile-sheet-handle" style={{ marginBottom: "10px" }} />

        <div className="action-sheet__head">
          <div className="track-row__art" style={{ width: 48, height: 48, borderRadius: 12 }}>
            {song.metadata?.picture ? (
              <img src={song.metadata.picture} alt={title} />
            ) : (
              <SonothecaLogo size={24} />
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "15px", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {title}
            </div>
            <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {artist}
            </div>
          </div>
          <button type="button" className="dock-icon-btn" onClick={onClose} aria-label="Đóng">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="action-sheet__list">
          <button
            type="button"
            className="action-sheet__item"
            onClick={() => {
              onPlayNow?.();
              onClose();
            }}
          >
            <PlayIcon size={18} />
            <span>Phát ngay</span>
          </button>

          <button
            type="button"
            className="action-sheet__item"
            onClick={() => {
              onQueueNext?.();
              onClose();
            }}
          >
            <QueueIcon size={18} />
            <span>Phát tiếp theo</span>
          </button>

          <button
            type="button"
            className="action-sheet__item"
            onClick={() => {
              onToggleLike?.();
              onClose();
            }}
          >
            <HeartIcon filled={isLiked} size={18} />
            <span>{isLiked ? "Bỏ yêu thích" : "Thêm vào yêu thích"}</span>
          </button>

          <button
            type="button"
            className="action-sheet__item"
            onClick={() => {
              onOpenDetails?.();
              onClose();
            }}
          >
            <EditIcon size={18} />
            <span>Chi tiết & Sửa thông tin MP3</span>
          </button>

          <button
            type="button"
            className="action-sheet__item"
            onClick={() => {
              onSelectTrack?.();
              onClose();
            }}
          >
            <SelectListIcon size={18} />
            <span>Chọn nhiều bài</span>
          </button>

          {collections.length > 0 && (
            <div className="action-sheet__collections">
              <div className="context-menu__section-label" style={{ paddingLeft: 2 }}>
                Thêm nhanh vào bộ sưu tập
              </div>
              <div className="action-sheet__pills">
                {collections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    className="collection-pill"
                    onClick={() => {
                      onAddToCollection?.(col.id);
                      onClose();
                    }}
                  >
                    <FolderPlusIcon size={13} />
                    <span>{col.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="context-menu__divider" />

          <button
            type="button"
            className="action-sheet__item action-sheet__item--danger"
            onClick={() => {
              onClose();
              onDeleteTrack?.();
            }}
          >
            <TrashIcon size={18} />
            <span>Xóa bài hát này</span>
          </button>
        </div>
      </div>
    </div>
  );
}
