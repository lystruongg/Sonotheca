import { useEffect } from "react";
import { CloseIcon, HistoryIcon, SonothecaLogo, TrashIcon } from "./Icons";
import { formatMultiValues } from "../utils/id3";

function formatBytes(bytes) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? "<0.1 MB" : `${mb.toFixed(1)} MB`;
}

function formatDeletedAgo(timestamp) {
  if (!timestamp) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin < 1) return "Vừa xóa";
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} ngày trước`;
  return new Date(timestamp).toLocaleDateString("vi-VN");
}

export default function TrashModal({
  open,
  trashItems = [],
  onRestoreItems,
  onRequestDeletePermanent,
  onRequestEmptyTrash,
  onClose,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalBytes = trashItems.reduce((sum, item) => sum + (item.size || item.file?.size || 0), 0);

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="trash-modal-title"
    >
      <div
        className="modal-dialog modal-dialog--trash"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <div className="confirm-icon">
              <TrashIcon size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 id="trash-modal-title" className="modal-title" style={{ fontSize: "18px" }}>
                Thùng rác Sonotheca
              </h2>
              <p className="confirm-message" style={{ marginTop: "2px", fontSize: "12.5px" }}>
                {trashItems.length > 0
                  ? `${trashItems.length} bài hát${
                      totalBytes > 0 ? ` • ${formatBytes(totalBytes)}` : ""
                    } • Tự động giữ trong 30 ngày`
                  : "Các bài hát bạn xóa sẽ nằm an toàn tại đây trong 30 ngày để khôi phục"}
              </p>
            </div>
          </div>

          <button type="button" className="dock-icon-btn" onClick={onClose} aria-label="Đóng">
            <CloseIcon size={18} />
          </button>
        </div>

        {trashItems.length > 0 && (
          <div className="trash-actions-bar">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onRestoreItems?.(trashItems.map((i) => i.id))}
            >
              <HistoryIcon size={14} />
              <span>Khôi phục tất cả ({trashItems.length})</span>
            </button>

            <button
              type="button"
              className="btn-ghost-danger"
              onClick={() => onRequestEmptyTrash?.()}
            >
              <TrashIcon size={14} />
              <span>Dọn sạch thùng rác</span>
            </button>
          </div>
        )}

        <div className="trash-list">
          {trashItems.length === 0 ? (
            <div className="trash-empty">
              <div className="dropzone__icon" style={{ width: 54, height: 54, borderRadius: 16 }}>
                <TrashIcon size={24} />
              </div>
              <div style={{ fontWeight: 700, fontSize: "15px", color: "var(--text-primary)" }}>
                Thùng rác đang trống
              </div>
              <div style={{ fontSize: "13px", color: "var(--text-secondary)", maxWidth: "340px" }}>
                Khi bạn xóa bài hát, bài hát (cùng bản dự phòng âm thanh, ảnh bìa & lời) sẽ được giữ tại đây để bạn khôi phục bất cứ lúc nào.
              </div>
            </div>
          ) : (
            trashItems.map((item) => {
              const title = item.metadata?.title || item.name?.replace(/\.[^/.]+$/, "") || "Không rõ";
              const artist = formatMultiValues(
                item.metadata?.artists || item.metadata?.artist,
                "Nghệ sĩ chưa rõ"
              );
              const sizeStr = formatBytes(item.size || item.file?.size || 0);
              return (
                <div key={item.id} className="trash-row">
                  <div className="track-row__art" style={{ width: 42, height: 42 }}>
                    {item.metadata?.picture ? (
                      <img src={item.metadata.picture} alt={title} />
                    ) : (
                      <SonothecaLogo size={20} />
                    )}
                  </div>

                  <div className="trash-row__meta">
                    <div className="trash-row__title" title={title}>
                      {title}
                    </div>
                    <div className="trash-row__sub">
                      {artist}
                      {sizeStr ? ` • ${sizeStr}` : ""}
                      {item.deletedAt ? ` • ${formatDeletedAgo(item.deletedAt)}` : ""}
                      {item.originalRemovedFromDisk ? " • Đã gỡ tệp khỏi thư mục gốc" : ""}
                    </div>
                  </div>

                  <div className="trash-row__actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 11px", fontSize: "12px" }}
                      onClick={() => onRestoreItems?.([item.id])}
                    >
                      Khôi phục
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn--xs"
                      style={{ color: "var(--danger)" }}
                      title="Xóa vĩnh viễn"
                      aria-label="Xóa vĩnh viễn"
                      onClick={() => onRequestDeletePermanent?.([item.id])}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
