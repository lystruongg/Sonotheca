import { useEffect, useState } from "react";
import { AlertIcon, CheckIcon, CloseIcon } from "./Icons";

export default function ConfirmModal({
  open,
  title = "Xác nhận thao tác",
  message = "",
  items = [],
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = true,
  checkboxOption = null,
  onConfirm,
  onCancel,
}) {
  const [checked, setChecked] = useState(false);
  const [armedFinalConfirm, setArmedFinalConfirm] = useState(false);

  // Reset opt-in checkbox & 2-step arming whenever modal opens/closes or title changes
  useEffect(() => {
    if (open) {
      setChecked(false);
      setArmedFinalConfirm(false);
    }
  }, [open, title]);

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

  const handleConfirmClick = () => {
    // 2-step confirmation safeguard whenever permanent original-file deletion is ticked!
    if (checkboxOption && checked && !armedFinalConfirm) {
      setArmedFinalConfirm(true);
      return;
    }
    onConfirm?.({ deleteOriginalFiles: Boolean(checkboxOption && checked) });
  };

  const activeConfirmLabel =
    checkboxOption && checked
      ? armedFinalConfirm
        ? checkboxOption.finalConfirmLabel || "Tôi hiểu, xóa vĩnh viễn ngay"
        : checkboxOption.confirmLabelWhenChecked || "Xóa + tệp gốc"
      : confirmLabel;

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
          <div className={`confirm-icon ${danger || checked ? "confirm-icon--danger" : ""}`}>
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

        {checkboxOption && (
          <div
            className={`confirm-danger-opt ${
              checked ? "confirm-danger-opt--checked" : ""
            } ${checkboxOption.disabled ? "confirm-danger-opt--disabled" : ""}`}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              disabled={Boolean(checkboxOption.disabled)}
              className="confirm-danger-opt__toggle"
              onClick={() => {
                if (checkboxOption.disabled) return;
                setChecked((prev) => !prev);
                setArmedFinalConfirm(false);
              }}
            >
              <span
                className={`confirm-danger-check ${
                  checked ? "confirm-danger-check--on" : ""
                }`}
              >
                {checked && <CheckIcon size={12} />}
              </span>
              <span className="confirm-danger-opt__copy">
                <span className="confirm-danger-opt__label">{checkboxOption.label}</span>
                {checkboxOption.disabled && checkboxOption.disabledReason ? (
                  <span className="confirm-danger-opt__sub">{checkboxOption.disabledReason}</span>
                ) : checkboxOption.description ? (
                  <span className="confirm-danger-opt__sub">{checkboxOption.description}</span>
                ) : null}
              </span>
            </button>

            {checked && (
              <div className="confirm-danger-warning" role="alert">
                <AlertIcon size={15} />
                <span>
                  {armedFinalConfirm
                    ? checkboxOption.armedWarning ||
                      "Xác nhận lần cuối: Nhấn nút đỏ bên dưới để xóa vĩnh viễn tệp gốc ngay lập tức!"
                    : checkboxOption.warning ||
                      "Cảnh báo: Tệp gốc sẽ bị xóa vĩnh viễn khỏi thiết bị và KHÔNG THỂ khôi phục từ Thùng rác."}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="modal-footer" style={{ paddingTop: "10px" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              if (armedFinalConfirm) {
                setArmedFinalConfirm(false);
              } else {
                onCancel?.();
              }
            }}
          >
            {armedFinalConfirm ? "Quay lại" : cancelLabel}
          </button>
          <button
            type="button"
            className={
              danger || checked
                ? `btn-solid-danger ${armedFinalConfirm ? "btn-solid-danger--armed" : ""}`
                : "header-upload-btn"
            }
            onClick={handleConfirmClick}
            autoFocus={!checkboxOption}
          >
            {activeConfirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
