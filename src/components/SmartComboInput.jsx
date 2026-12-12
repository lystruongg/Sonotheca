import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, ChevronDownIcon } from "./Icons";

export default function SmartComboInput({
  id,
  value,
  onChange,
  options = [],
  placeholder = "",
}) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);

  const updatePosition = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 18;
    const spaceAbove = rect.top - 18;
    const openUpward = spaceBelow < 185 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(240, openUpward ? spaceAbove - 6 : spaceBelow - 6));
    const width = Math.max(rect.width, 160);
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
    const handleClickOutside = (e) => {
      if (wrapRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, updatePosition]);

  const filteredOptions = useMemo(() => {
    const q = (value || "").trim().toLowerCase();
    const unique = [...new Set(options.filter(Boolean))];
    if (!q) return unique;
    const matched = unique.filter((opt) => opt.toLowerCase().includes(q));
    if (matched.length === 1 && matched[0].toLowerCase() === q) return unique;
    return matched.length > 0 ? matched : unique;
  }, [options, value]);

  return (
    <div className="combo-wrap" ref={wrapRef}>
      <div className="combo-input-row">
        <input
          id={id}
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          autoComplete="off"
        />
        <button
          type="button"
          className={`combo-chevron ${open ? "combo-chevron--open" : ""}`}
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((o) => !o);
          }}
          tabIndex={-1}
          aria-label="Mở danh sách chọn nhanh"
        >
          <ChevronDownIcon size={14} />
        </button>
      </div>

      {open &&
        menuStyle &&
        createPortal(
          <div ref={menuRef} className="combo-menu combo-menu--portal" style={menuStyle} role="listbox">
            {filteredOptions.length === 0 ? (
              <div className="combo-empty">Chưa có gợi ý sẵn — hãy nhập trực tiếp</div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = (value || "").trim().toLowerCase() === opt.toLowerCase();
                return (
                  <button
                    key={opt}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`combo-option ${isSelected ? "combo-option--active" : ""}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(opt);
                      setOpen(false);
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {opt}
                    </span>
                    {isSelected && <CheckIcon size={13} />}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
