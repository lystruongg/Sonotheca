import { useEffect } from "react";
import { AlertIcon, CloseIcon } from "./Icons";

export default function ConfirmModal({
  open,
  title = "Xác nhận thao tác",
  message = "",
  items = [],
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = true,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onCancel?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const previewItems = items.slice(0, 4);
  const remaining = items.length - previewItems.length;

  return (
    <div
      className="modal-backdrop"
      onClick={onCancel}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div
        className="modal-dialog modal-dialog--confirm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="confirm-head">
          <div className={`confirm-icon ${danger ? "confirm-icon--danger" : ""}`}>
            <AlertIcon size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="confirm-modal-title" className="modal-title" style={{ fontSize: "17px" }}>
              {title}
            </h2>
            {message && <p className="confirm-message">{message}</p>}
          </div>
          <button
            type="button"
            className="dock-icon-btn"
            onClick={onCancel}
            aria-label="Đóng"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {previewItems.length > 0 && (
          <div className="confirm-preview-list">
            {previewItems.map((label, idx) => (
              <div key={idx} className="confirm-preview-item">
                • {label}
              </div>
            ))}
            {remaining > 0 && (
              <div className="confirm-preview-more">và {remaining} mục khác...</div>
            )}
          </div>
        )}

        <div className="modal-footer" style={{ paddingTop: "10px" }}>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? "btn-solid-danger" : "header-upload-btn"}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
