import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, ChevronDownIcon } from "./Icons";

/**
 * Custom portal-rendered dropdown select that NEVER gets clipped by modals, cards, or the bottom dock.
 * Automatically flips upward when near the bottom of the viewport.
 */
export default function SmartSelect({
  value = "",
  onChange,
  options = [],
  placeholder = "Chọn...",
  disabled = false,
  className = "",
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const normalizedOptions = options.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt
  );

  const selectedObj = normalizedOptions.find((o) => String(o.value) === String(value));

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dockSafeBottom = window.innerHeight - 16;
    const spaceBelow = dockSafeBottom - rect.bottom - 8;
    const spaceAbove = rect.top - 16;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(260, openUpward ? spaceAbove - 8 : spaceBelow - 4));
    const width = Math.max(rect.width, 132);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));

    setMenuStyle(
      openUpward
        ? {
            position: "fixed",
            top: "auto",
            right: "auto",
            left,
            bottom: window.innerHeight - rect.top + 6,
            width,
            maxHeight,
            zIndex: 900,
          }
        : {
            position: "fixed",
            bottom: "auto",
            right: "auto",
            left,
            top: rect.bottom + 6,
            width,
            maxHeight,
            zIndex: 900,
          }
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    const onOutside = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, updatePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        className={`smart-select-trigger ${open ? "smart-select-trigger--open" : ""} ${className}`}
        onClick={() => !disabled && setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className={`smart-select-trigger__text ${!selectedObj?.value ? "smart-select-trigger__placeholder" : ""}`}>
          {selectedObj ? selectedObj.label : placeholder}
        </span>
        <span className={`smart-select-trigger__arrow ${open ? "smart-select-trigger__arrow--open" : ""}`}>
          <ChevronDownIcon size={14} />
        </span>
      </button>

      {open &&
        menuStyle &&
        createPortal(
          <div ref={menuRef} className="combo-menu combo-menu--portal" style={menuStyle} role="listbox">
            {normalizedOptions.length === 0 ? (
              <div className="combo-empty">Không có lựa chọn</div>
            ) : (
              normalizedOptions.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`combo-option ${isSelected ? "combo-option--active" : ""}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(opt.value);
                      setOpen(false);
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {opt.label}
                    </span>
                    {isSelected && <CheckIcon size={13} />}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
}
