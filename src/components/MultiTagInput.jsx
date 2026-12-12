import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, ChevronDownIcon, CloseIcon } from "./Icons";

/**
 * Multi-value chip input with portal-positioned quick-select dropdown (never clipped).
 */
export default function MultiTagInput({
  id,
  values = [],
  onChange,
  options = [],
  placeholder = "Chọn hoặc nhập rồi nhấn Enter...",
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  const updatePosition = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 18;
    const spaceAbove = rect.top - 18;
    const openUpward = spaceBelow < 185 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(240, openUpward ? spaceAbove - 6 : spaceBelow - 6));
    const width = Math.max(rect.width, 180);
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
  }, [open, updatePosition, values.length]);

  const addTag = (raw) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return;
    const exists = values.some((v) => v.toLowerCase() === trimmed.toLowerCase());
    if (!exists) {
      onChange([...values, trimmed]);
    }
    setDraft("");
  };

  const removeTag = (target) => {
    onChange(values.filter((v) => v !== target));
  };

  const toggleOption = (opt) => {
    const exists = values.some((v) => v.toLowerCase() === opt.toLowerCase());
    if (exists) {
      onChange(values.filter((v) => v.toLowerCase() !== opt.toLowerCase()));
    } else {
      onChange([...values, opt]);
    }
    setDraft("");
  };

  const filteredOptions = useMemo(() => {
    const q = draft.trim().toLowerCase();
    const unique = [...new Set(options.filter(Boolean))];
    if (!q) return unique;
    return unique.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, draft]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === ";" || e.key === ",") {
      if (draft.trim()) {
        e.preventDefault();
        addTag(draft);
      } else if (e.key === "Enter") {
        e.preventDefault();
      }
    } else if (e.key === "Backspace" && !draft && values.length > 0) {
      removeTag(values[values.length - 1]);
    }
  };

  const canAddDraft =
    draft.trim().length > 0 &&
    !filteredOptions.some((o) => o.toLowerCase() === draft.trim().toLowerCase());

  return (
    <div className="combo-wrap" ref={wrapRef}>
      <div
        className={`multi-tag-box ${open ? "multi-tag-box--focused" : ""}`}
        onClick={() => {
          inputRef.current?.focus();
          setOpen(true);
        }}
      >
        <div className="multi-tag-chips">
          {values.map((tag) => (
            <span key={tag} className="multi-tag-chip">
              <span>{tag}</span>
              <button
                type="button"
                className="multi-tag-chip__remove"
                onClick={(e) => {
                  e.stopPropagation();
                  removeTag(tag);
                }}
                aria-label={`Bỏ ${tag}`}
              >
                <CloseIcon size={11} />
              </button>
            </span>
          ))}

          <input
            ref={inputRef}
            id={id}
            type="text"
            className="multi-tag-input"
            value={draft}
            placeholder={values.length === 0 ? placeholder : "Thêm..."}
            onChange={(e) => {
              setDraft(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            autoComplete="off"
          />
        </div>

        <button
          type="button"
          className={`combo-chevron ${open ? "combo-chevron--open" : ""}`}
          style={{ position: "static", flexShrink: 0 }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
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
            {canAddDraft && (
              <button
                type="button"
                className="combo-option combo-option--active"
                onMouseDown={(e) => {
                  e.preventDefault();
                  addTag(draft);
                }}
              >
                <span>+ Thêm "{draft.trim()}"</span>
              </button>
            )}

            {filteredOptions.length === 0 && !canAddDraft ? (
              <div className="combo-empty">Nhập giá trị mới rồi nhấn Enter</div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = values.some((v) => v.toLowerCase() === opt.toLowerCase());
                return (
                  <button
                    key={opt}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`combo-option ${isSelected ? "combo-option--active" : ""}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      toggleOption(opt);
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
