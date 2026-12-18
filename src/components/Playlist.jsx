import { useState, useMemo, useEffect, useRef } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CloseIcon,
  EditIcon,
  FilterIcon,
  FolderPlusIcon,
  GripVerticalIcon,
  HeartIcon,
  LyricsIcon,
  MoreIcon,
  PlayIcon,
  PlusIcon,
  QueueIcon,
  SearchIcon,
  SelectListIcon,
  SonothecaLogo,
  TrashIcon,
  UploadIcon,
} from "./Icons";
import CollectionModal from "./CollectionModal";
import SmartSelect from "./SmartSelect";
import TrackActionSheet from "./TrackActionSheet";
import { COLLECTION_TYPES, RELEASE_TYPE_SUGGESTIONS } from "../themePresets";
import { formatMultiValues, formatReleaseDateDisplay } from "../utils/id3";

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "--:--";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

function getCollectionTypeLabel(typeId) {
  return COLLECTION_TYPES.find((c) => c.id === typeId)?.label || "Playlist";
}

const SORT_OPTIONS = [
  { value: "title", label: "Sắp xếp: A–Z" },
  { value: "custom", label: "Thứ tự tùy chỉnh" },
  { value: "artist", label: "Theo Ca sĩ" },
  { value: "album", label: "Theo Album" },
  { value: "recent", label: "Mới thêm gần đây" },
  { value: "date", label: "Ngày phát hành" },
  { value: "duration", label: "Thời lượng" },
];

export default function Playlist({
  playlist,
  collections = [],
  suggestions,
  searchQuery = "",
  setSearchQuery,
  handlePlaySong,
  onQueuePlayNext,
  onEditSong,
  onReorderPlaylist,
  onRequestDeleteSongs,
  onRequestClearPlaylist,
  trashCount = 0,
  onOpenTrash,
  onSaveCollection,
  onAddSongsToCollection,
  onTriggerUpload,
  currentSongIndex,
  isPlaying,
  likedIds = [],
  toggleLike,
}) {
  const [onlyLiked, setOnlyLiked] = useState(false);
  const [onlyWithLyrics, setOnlyWithLyrics] = useState(false);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filterArtist, setFilterArtist] = useState("");
  const [filterAlbum, setFilterAlbum] = useState("");
  const [filterGenre, setFilterGenre] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [sortBy, setSortBy] = useState("title");
  const [dragSongId, setDragSongId] = useState(null);
  const [dragOverSongId, setDragOverSongId] = useState(null);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const lastClickedIdxRef = useRef(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [addTargetCollectionId, setAddTargetCollectionId] = useState("");

  const [contextMenu, setContextMenu] = useState(null);
  const [mobileSheetSong, setMobileSheetSong] = useState(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowRef = useRef(null);
  const longPressTimerRef = useRef(null);

  useEffect(() => {
    const validIds = new Set(playlist.map((s) => s.id));
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => validIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
    if (playlist.length === 0) setSelectionMode(false);
  }, [playlist]);

  useEffect(() => {
    const onGlobalClick = (e) => {
      if (contextMenu) setContextMenu(null);
      if (overflowOpen && overflowRef.current && !overflowRef.current.contains(e.target)) {
        setOverflowOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setContextMenu(null);
        setOverflowOpen(false);
      }
    };
    window.addEventListener("mousedown", onGlobalClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onGlobalClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu, overflowOpen]);

  // Dynamic filter dropdown options derived from the user's real library
  const filterOptions = useMemo(() => {
    const artistSet = new Set();
    const albumSet = new Set();
    const genreSet = new Set();
    const typeSet = new Set();
    const yearSet = new Set();

    for (const s of playlist) {
      (s.metadata?.artists || []).forEach((a) => {
        if (a && a !== "Nghệ sĩ chưa rõ") artistSet.add(a);
      });
      (s.metadata?.albums || []).forEach((alb) => alb && albumSet.add(alb));
      (s.metadata?.genres || []).forEach((g) => g && genreSet.add(g));
      if (s.metadata?.releaseType) typeSet.add(s.metadata.releaseType);
      if (s.metadata?.year) yearSet.add(s.metadata.year);
    }

    return {
      artists: [
        { value: "", label: "Tất cả ca sĩ" },
        ...[...artistSet].sort((a, b) => a.localeCompare(b, "vi")).map((v) => ({ value: v, label: v })),
      ],
      albums: [
        { value: "", label: "Tất cả album" },
        ...[...albumSet].sort((a, b) => a.localeCompare(b, "vi")).map((v) => ({ value: v, label: v })),
      ],
      genres: [
        { value: "", label: "Tất cả thể loại" },
        ...[...genreSet].sort((a, b) => a.localeCompare(b, "vi")).map((v) => ({ value: v, label: v })),
      ],
      types: [
        { value: "", label: "Tất cả loại phát hành" },
        ...[...new Set([...typeSet, ...RELEASE_TYPE_SUGGESTIONS])].map((v) => ({
          value: v,
          label: v,
        })),
      ],
      years: [
        { value: "", label: "Tất cả năm" },
        ...[...yearSet].sort((a, b) => b.localeCompare(a)).map((v) => ({ value: v, label: `Năm ${v}` })),
      ],
    };
  }, [playlist]);

  const activeFilterCount = [
    filterArtist,
    filterAlbum,
    filterGenre,
    filterType,
    filterYear,
    onlyLiked ? "1" : "",
    onlyWithLyrics ? "1" : "",
  ].filter(Boolean).length;

  const resetAllFilters = () => {
    setFilterArtist("");
    setFilterAlbum("");
    setFilterGenre("");
    setFilterType("");
    setFilterYear("");
    setOnlyLiked(false);
    setOnlyWithLyrics(false);
    setSearchQuery("");
  };

  const { groupedPlaylist, sortedGroupKeys, filteredSongs } = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = playlist
      .map((song, index) => ({ ...song, originalIndex: index }))
      .filter((song) => {
        if (onlyLiked && !likedIds.includes(song.id)) return false;
        if (onlyWithLyrics && !song.metadata?.lyrics?.trim()) return false;
        if (filterArtist && !(song.metadata?.artists || []).includes(filterArtist)) return false;
        if (filterAlbum && !(song.metadata?.albums || []).includes(filterAlbum)) return false;
        if (filterGenre && !(song.metadata?.genres || []).includes(filterGenre)) return false;
        if (
          filterType &&
          (song.metadata?.releaseType || "").toLowerCase() !== filterType.toLowerCase()
        ) {
          return false;
        }
        if (filterYear && song.metadata?.year !== filterYear) return false;

        if (!query) return true;
        const title = (song.metadata?.title || song.name).toLowerCase();
        const artists = formatMultiValues(song.metadata?.artists || song.metadata?.artist).toLowerCase();
        const albums = formatMultiValues(song.metadata?.albums || song.metadata?.album).toLowerCase();
        const genres = formatMultiValues(song.metadata?.genres || song.metadata?.genre).toLowerCase();
        const releaseType = (song.metadata?.releaseType || "").toLowerCase();
        const relDate = formatReleaseDateDisplay(
          song.metadata?.releaseDate || song.metadata?.year || ""
        ).toLowerCase();
        return (
          title.includes(query) ||
          artists.includes(query) ||
          albums.includes(query) ||
          genres.includes(query) ||
          releaseType.includes(query) ||
          relDate.includes(query)
        );
      })
      .sort((a, b) => {
        if (sortBy === "custom") return a.originalIndex - b.originalIndex;
        if (sortBy === "artist") {
          const aa = formatMultiValues(a.metadata?.artists || a.metadata?.artist, "zzz");
          const bb = formatMultiValues(b.metadata?.artists || b.metadata?.artist, "zzz");
          return aa.localeCompare(bb, "vi", { sensitivity: "base" });
        }
        if (sortBy === "album") {
          const aa = formatMultiValues(a.metadata?.albums || a.metadata?.album, "zzz");
          const bb = formatMultiValues(b.metadata?.albums || b.metadata?.album, "zzz");
          return aa.localeCompare(bb, "vi", { sensitivity: "base" });
        }
        if (sortBy === "recent") return (b.addedAt || 0) - (a.addedAt || 0);
        if (sortBy === "date") {
          return (b.metadata?.releaseDate || "").localeCompare(a.metadata?.releaseDate || "");
        }
        if (sortBy === "duration") {
          return (b.metadata?.duration || 0) - (a.metadata?.duration || 0);
        }
        const nameA = a.metadata?.title || a.name;
        const nameB = b.metadata?.title || b.name;
        return nameA.localeCompare(nameB, "vi", { sensitivity: "base" });
      });

    if (sortBy !== "title") {
      return {
        groupedPlaylist: { ALL: filtered },
        sortedGroupKeys: filtered.length > 0 ? ["ALL"] : [],
        filteredSongs: filtered,
      };
    }

    const grouped = filtered.reduce((groups, song) => {
      const displayName = (song.metadata?.title || song.name || "#").trim();
      const firstChar = (displayName[0] || "#").toUpperCase();

      let groupKey;
      if (/[0-9]/.test(firstChar)) groupKey = "0-9";
      else if (/\p{L}/u.test(firstChar)) {
        groupKey = firstChar.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      } else groupKey = "#";

      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(song);
      return groups;
    }, {});

    const keys = Object.keys(grouped).sort((a, b) => {
      if (a === "0-9") return -1;
      if (b === "0-9") return 1;
      if (a === "#") return 1;
      if (b === "#") return -1;
      return a.localeCompare(b, "vi", { sensitivity: "base" });
    });

    return { groupedPlaylist: grouped, sortedGroupKeys: keys, filteredSongs: filtered };
  }, [
    playlist,
    searchQuery,
    onlyLiked,
    onlyWithLyrics,
    filterArtist,
    filterAlbum,
    filterGenre,
    filterType,
    filterYear,
    likedIds,
    sortBy,
  ]);

  const toggleSelectId = (songId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) next.delete(songId);
      else next.add(songId);
      return next;
    });
  };

  const toggleSelectionMode = () => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedIds(new Set());
        lastClickedIdxRef.current = null;
      }
      return !prev;
    });
  };

  const allFilteredSelected =
    filteredSongs.length > 0 && filteredSongs.every((s) => selectedIds.has(s.id));

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(filteredSongs.map((s) => s.id)));
  };

  const handleDeleteSelected = () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    onRequestDeleteSongs(ids, () => {
      setSelectedIds(new Set());
      setSelectionMode(false);
    });
  };

  const handleAddSelectedToCollection = async () => {
    const ids = [...selectedIds];
    if (!addTargetCollectionId || ids.length === 0) return;
    await onAddSongsToCollection(addTargetCollectionId, ids);
    setAddTargetCollectionId("");
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const handleRowClick = (e, song, flatIdx) => {
    if (e.shiftKey && lastClickedIdxRef.current !== null) {
      e.preventDefault();
      if (!selectionMode) setSelectionMode(true);
      const start = Math.min(lastClickedIdxRef.current, flatIdx);
      const end = Math.max(lastClickedIdxRef.current, flatIdx);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (let i = start; i <= end; i++) {
          if (filteredSongs[i]) next.add(filteredSongs[i].id);
        }
        return next;
      });
      return;
    }

    if (selectionMode || e.ctrlKey || e.metaKey) {
      if (!selectionMode) setSelectionMode(true);
      lastClickedIdxRef.current = flatIdx;
      toggleSelectId(song.id);
      return;
    }

    lastClickedIdxRef.current = flatIdx;
    handlePlaySong(song.originalIndex);
  };

  const handleRowContextMenu = (e, song) => {
    e.preventDefault();
    if (window.innerWidth <= 768) {
      setMobileSheetSong(song);
      return;
    }
    const menuW = 240;
    const menuH = 290;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
    setContextMenu({ x: Math.max(12, x), y: Math.max(12, y), song });
  };

  const handleRowTouchStart = (song) => {
    if (selectionMode) return;
    clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      setMobileSheetSong(song);
    }, 520);
  };

  const handleRowTouchCancel = () => {
    clearTimeout(longPressTimerRef.current);
  };

  const flatIndexMap = useMemo(() => {
    const map = new Map();
    filteredSongs.forEach((s, i) => map.set(s.id, i));
    return map;
  }, [filteredSongs]);

  const collectionSelectOptions = useMemo(
    () => [
      { value: "", label: "Thêm vào bộ sưu tập..." },
      ...collections.map((c) => ({
        value: c.id,
        label: `[${getCollectionTypeLabel(c.type)}] ${c.name}`,
      })),
    ],
    [collections]
  );

  return (
    <section className="playlist-page">
      {/* Toolbar */}
      <div className="playlist-toolbar">
        <div className="playlist-heading">
          <h1 className="playlist-heading__title">
            Thư viện Sonotheca
            <span className="playlist-heading__count">
              {filteredSongs.length === playlist.length
                ? `${playlist.length} bài`
                : `${filteredSongs.length} / ${playlist.length} bài`}
            </span>
          </h1>
          <p className="playlist-heading__sub">
            Chuột phải vào bài hát để thao tác nhanh • Nhấn Chọn hoặc Shift + Click để xử lý nhiều bài
          </p>
        </div>

        <div className="playlist-actions">
          {playlist.length > 0 && (
            <div className="search-box">
              <span className="search-box__icon">
                <SearchIcon size={15} />
              </span>
              <input
                type="text"
                className="search-box__input"
                placeholder="Tìm bài hát, ca sĩ, album, thể loại..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-box__clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa từ khóa"
                >
                  <CloseIcon size={12} />
                </button>
              )}
            </div>
          )}

          {playlist.length > 0 && (
            <div className="playlist-toolbar-chips">
              <div className="playlist-toolbar-scroll">
                <button
                  type="button"
                  className={`btn-secondary ${
                    filterPanelOpen || activeFilterCount > 0 ? "btn-secondary--active" : ""
                  }`}
                  onClick={() => setFilterPanelOpen((o) => !o)}
                >
                  <FilterIcon size={14} />
                  <span>
                    Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                  </span>
                </button>

                <div className="playlist-sort-wrap">
                  <SmartSelect
                    value={sortBy}
                    onChange={setSortBy}
                    options={SORT_OPTIONS}
                    className="smart-select-trigger--pill"
                    ariaLabel="Sắp xếp bài hát"
                  />
                </div>

                <button
                  type="button"
                  className={`btn-secondary ${selectionMode ? "btn-secondary--active" : ""}`}
                  onClick={toggleSelectionMode}
                >
                  <SelectListIcon size={15} />
                  <span>{selectionMode ? "Đang chọn" : "Chọn"}</span>
                </button>
              </div>

              <div style={{ position: "relative", flexShrink: 0 }} ref={overflowRef}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "9px 11px" }}
                  onClick={() => setOverflowOpen((o) => !o)}
                  title="Tùy chọn thư viện"
                  aria-label="Tùy chọn thư viện"
                >
                  <MoreIcon size={16} />
                </button>

                {overflowOpen && (
                  <div
                    className="context-menu"
                    style={{ position: "absolute", top: "calc(100% + 6px)", right: 0 }}
                  >
                    <button
                      type="button"
                      className="context-menu__item"
                      onClick={() => {
                        setOverflowOpen(false);
                        setSelectionMode(true);
                        setSelectedIds(new Set(filteredSongs.map((s) => s.id)));
                      }}
                    >
                      <SelectListIcon size={15} />
                      <span>Chọn tất cả ({filteredSongs.length})</span>
                    </button>

                    <button
                      type="button"
                      className="context-menu__item"
                      onClick={() => {
                        setOverflowOpen(false);
                        setModalOpen(true);
                      }}
                    >
                      <PlusIcon size={15} />
                      <span>Tạo Playlist / Album / EP</span>
                    </button>

                    {onOpenTrash && (
                      <button
                        type="button"
                        className="context-menu__item"
                        onClick={() => {
                          setOverflowOpen(false);
                          onOpenTrash();
                        }}
                      >
                        <TrashIcon size={15} />
                        <span>Thùng rác{trashCount > 0 ? ` (${trashCount})` : ""}</span>
                      </button>
                    )}

                    <div className="context-menu__divider" />

                    <button
                      type="button"
                      className="context-menu__item context-menu__item--danger"
                      onClick={() => {
                        setOverflowOpen(false);
                        onRequestClearPlaylist(() => {
                          setSelectionMode(false);
                          setSelectedIds(new Set());
                        });
                      }}
                    >
                      <TrashIcon size={15} />
                      <span>Xóa tất cả ({playlist.length} bài)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Facet Advanced Library Filter Bar (Portal Dropdowns — never clipped!) */}
      {playlist.length > 0 && filterPanelOpen && (
        <div className="filter-panel">
          <div className="filter-panel__grid">
            <SmartSelect
              value={filterArtist}
              onChange={setFilterArtist}
              options={filterOptions.artists}
              placeholder="Tất cả ca sĩ"
              ariaLabel="Lọc theo ca sĩ"
            />
            <SmartSelect
              value={filterAlbum}
              onChange={setFilterAlbum}
              options={filterOptions.albums}
              placeholder="Tất cả album"
              ariaLabel="Lọc theo album"
            />
            <SmartSelect
              value={filterGenre}
              onChange={setFilterGenre}
              options={filterOptions.genres}
              placeholder="Tất cả thể loại"
              ariaLabel="Lọc theo thể loại"
            />
            <SmartSelect
              value={filterType}
              onChange={setFilterType}
              options={filterOptions.types}
              placeholder="Loại phát hành"
              ariaLabel="Lọc theo loại phát hành"
            />
            <SmartSelect
              value={filterYear}
              onChange={setFilterYear}
              options={filterOptions.years}
              placeholder="Năm phát hành"
              ariaLabel="Lọc theo năm"
            />
          </div>

          <div className="filter-panel__toggles">
            <button
              type="button"
              className={`collection-pill ${onlyLiked ? "collection-pill--active" : ""}`}
              onClick={() => setOnlyLiked((v) => !v)}
            >
              <HeartIcon filled={onlyLiked} size={13} />
              <span>Chỉ bài yêu thích</span>
            </button>

            <button
              type="button"
              className={`collection-pill ${onlyWithLyrics ? "collection-pill--active" : ""}`}
              onClick={() => setOnlyWithLyrics((v) => !v)}
            >
              <LyricsIcon size={13} />
              <span>Có lời bài hát</span>
            </button>

            {(activeFilterCount > 0 || searchQuery) && (
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "6px 12px", fontSize: "12px", marginLeft: "auto" }}
                onClick={resetAllFilters}
              >
                <CloseIcon size={12} />
                <span>Xóa tất cả bộ lọc</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Filter Summary Chips (visible even when panel collapsed) */}
      {!filterPanelOpen && activeFilterCount > 0 && (
        <div className="meta-chips-row">
          {filterArtist && (
            <button type="button" className="multi-tag-chip" onClick={() => setFilterArtist("")}>
              <span>Ca sĩ: {filterArtist}</span>
              <CloseIcon size={11} />
            </button>
          )}
          {filterAlbum && (
            <button type="button" className="multi-tag-chip" onClick={() => setFilterAlbum("")}>
              <span>Album: {filterAlbum}</span>
              <CloseIcon size={11} />
            </button>
          )}
          {filterGenre && (
            <button type="button" className="multi-tag-chip" onClick={() => setFilterGenre("")}>
              <span>Thể loại: {filterGenre}</span>
              <CloseIcon size={11} />
            </button>
          )}
          {filterType && (
            <button type="button" className="multi-tag-chip" onClick={() => setFilterType("")}>
              <span>Loại: {filterType}</span>
              <CloseIcon size={11} />
            </button>
          )}
          {filterYear && (
            <button type="button" className="multi-tag-chip" onClick={() => setFilterYear("")}>
              <span>Năm: {filterYear}</span>
              <CloseIcon size={11} />
            </button>
          )}
          {onlyLiked && (
            <button type="button" className="multi-tag-chip" onClick={() => setOnlyLiked(false)}>
              <span>Yêu thích</span>
              <CloseIcon size={11} />
            </button>
          )}
          {onlyWithLyrics && (
            <button type="button" className="multi-tag-chip" onClick={() => setOnlyWithLyrics(false)}>
              <span>Có lời</span>
              <CloseIcon size={11} />
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "4px 10px", fontSize: "11.5px" }}
            onClick={resetAllFilters}
          >
            Đặt lại
          </button>
        </div>
      )}

      {/* Clean Minimal Empty State */}
      {playlist.length === 0 ? (
        <div className="empty-library-card">
          <div className="dropzone__icon" style={{ width: 68, height: 68, borderRadius: 22 }}>
            <SonothecaLogo size={36} />
          </div>
          <h2 style={{ fontSize: "20px", fontWeight: 800 }}>Thư viện Sonotheca của bạn đang trống</h2>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", maxWidth: "400px" }}>
            Thêm những bản nhạc yêu thích để thưởng thức với mâm đĩa than Hi-Fi và tổ chức thành Playlist, Album, EP hay Single.
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "6px" }}>
            <button
              type="button"
              className="header-upload-btn"
              onClick={onTriggerUpload}
            >
              <UploadIcon size={16} />
              <span>Thêm nhạc vào thư viện</span>
            </button>
            {trashCount > 0 && onOpenTrash && (
              <button type="button" className="btn-secondary" onClick={onOpenTrash}>
                <TrashIcon size={15} />
                <span>Mở Thùng rác ({trashCount})</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Uniform Multi-Column Aligned Track Table */
        <div className="playlist-card">
          {filteredSongs.length === 0 ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "var(--text-secondary)" }}>
              <p style={{ fontSize: "15px", fontWeight: 600, color: "var(--text-primary)" }}>
                Không tìm thấy bài hát phù hợp với bộ lọc hiện tại
              </p>
              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: "12px" }}
                onClick={resetAllFilters}
              >
                <span>Xóa bộ lọc để hiện tất cả bài hát</span>
              </button>
            </div>
          ) : (
            <>
              <div
                className={`track-table-head ${
                  selectionMode ? "track-table-head--selecting" : ""
                }`}
              >
                {selectionMode && <span />}
                <span>Bài hát / Nghệ sĩ</span>
                <span>Album</span>
                <span className="track-head-release">Phát hành</span>
                <span style={{ textAlign: "right" }}>Thời lượng</span>
              </div>

              {sortedGroupKeys.map((groupKey) => (
                <div key={groupKey} className="playlist-group">
                  {groupKey !== "ALL" && (
                    <div className="playlist-group__header">
                      <span>{groupKey}</span>
                      <span className="playlist-group__count">
                        {groupedPlaylist[groupKey].length} bài
                      </span>
                    </div>
                  )}

                  <div>
                    {groupedPlaylist[groupKey].map((song, idx) => {
                      const flatIdx = flatIndexMap.get(song.id) ?? idx;
                      const isActive = song.originalIndex === currentSongIndex;
                      const isLiked = likedIds.includes(song.id);
                      const isSelected = selectedIds.has(song.id);
                      const displayTitle =
                        song.metadata?.title || song.name.replace(/\.[^/.]+$/, "");
                      const artistsArr = song.metadata?.artists?.length
                        ? song.metadata.artists
                        : song.metadata?.artist && song.metadata.artist !== "Nghệ sĩ chưa rõ"
                        ? [song.metadata.artist]
                        : [];
                      const displayArtist =
                        artistsArr.length > 0 ? artistsArr.join(", ") : "Nghệ sĩ chưa rõ";

                      const albumsArr = song.metadata?.albums?.length
                        ? song.metadata.albums
                        : song.metadata?.album
                        ? [song.metadata.album]
                        : [];
                      const primaryAlbum = albumsArr[0] || "";
                      const extraAlbumsCount = Math.max(0, albumsArr.length - 1);

                      const displayType = song.metadata?.releaseType?.trim() || "";
                      const displayDate = formatReleaseDateDisplay(
                        song.metadata?.releaseDate || song.metadata?.year || ""
                      );

                      const canReorder =
                        sortBy === "custom" && !selectionMode && filteredSongs.length > 1;
                      const isDragOver = dragOverSongId === song.id && dragSongId !== song.id;

                      return (
                        <div
                          key={song.id || idx}
                          draggable={canReorder}
                          onDragStart={(e) => {
                            if (!canReorder) return;
                            setDragSongId(song.id);
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", song.id);
                          }}
                          onDragOver={(e) => {
                            if (!canReorder || !dragSongId) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (dragOverSongId !== song.id) setDragOverSongId(song.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverSongId === song.id) setDragOverSongId(null);
                          }}
                          onDrop={(e) => {
                            if (!canReorder) return;
                            e.preventDefault();
                            const src = dragSongId || e.dataTransfer.getData("text/plain");
                            setDragSongId(null);
                            setDragOverSongId(null);
                            if (src && src !== song.id) onReorderPlaylist?.(src, song.id);
                          }}
                          onDragEnd={() => {
                            setDragSongId(null);
                            setDragOverSongId(null);
                          }}
                          className={`track-row track-row--grid ${
                            selectionMode ? "track-row--selecting" : ""
                          } ${isActive ? "track-row--active" : ""} ${
                            isSelected ? "track-row--selected" : ""
                          } ${isDragOver ? "track-row--drag-over" : ""}`}
                          onClick={(e) => handleRowClick(e, song, flatIdx)}
                          onContextMenu={(e) => handleRowContextMenu(e, song)}
                          onTouchStart={() => handleRowTouchStart(song)}
                          onTouchEnd={handleRowTouchCancel}
                          onTouchMove={handleRowTouchCancel}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRowClick(e, song, flatIdx);
                          }}
                        >
                          {selectionMode && (
                            <div
                              className={`track-checkbox ${
                                isSelected ? "track-checkbox--checked" : ""
                              }`}
                              aria-checked={isSelected}
                              role="checkbox"
                            >
                              {isSelected && <CheckIcon size={13} />}
                            </div>
                          )}

                          {/* Col 1: Uniform Artwork + Title + Multi-Artist */}
                          <div className="track-cell-main">
                            {canReorder && (
                              <span
                                className="track-drag-handle"
                                title="Kéo để sắp xếp thứ tự bài hát"
                                aria-hidden="true"
                              >
                                <GripVerticalIcon size={14} />
                              </span>
                            )}
                            <div className="track-row__art">
                              {song.metadata?.picture ? (
                                <img src={song.metadata.picture} alt={displayTitle} />
                              ) : (
                                <SonothecaLogo size={22} />
                              )}

                              {!selectionMode && (
                                <div className="track-row__play-overlay">
                                  {isActive ? (
                                    <span
                                      className={`eq-bars ${!isPlaying ? "eq-bars--paused" : ""}`}
                                      aria-hidden="true"
                                    >
                                      <span />
                                      <span />
                                      <span />
                                    </span>
                                  ) : (
                                    <PlayIcon size={16} />
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="track-row__meta">
                              <div className="track-row__title" title={displayTitle}>
                                {displayTitle}
                              </div>
                              <div className="track-row__artist" title={displayArtist}>
                                <span className="track-row__artist-text">
                                  {displayArtist}
                                  {primaryAlbum ? (
                                    <span className="track-mobile-album"> • {primaryAlbum}</span>
                                  ) : null}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Col 2: Aligned Multi-Album Column */}
                          <div
                            className={`track-cell-album ${
                              !primaryAlbum ? "track-cell-album--empty" : ""
                            }`}
                            title={albumsArr.join(" • ") || "Chưa gắn Album"}
                          >
                            <span className="track-album-name">
                              {primaryAlbum || "—"}
                            </span>
                            {extraAlbumsCount > 0 && (
                              <span className="album-extra-badge">+{extraAlbumsCount}</span>
                            )}
                          </div>

                          {/* Col 3: Refined Release Type + Flexible Date */}
                          <div className="track-cell-release">
                            {displayType && (
                              <span className="track-release-tag">{displayType}</span>
                            )}
                            {displayDate ? (
                              <span className="track-release-date">{displayDate}</span>
                            ) : !displayType ? (
                              <span style={{ color: "var(--text-muted)", opacity: 0.55 }}>—</span>
                            ) : null}
                          </div>

                          {/* Col 4: Reorder + Edit + Heart + Tabular Duration */}
                          <div className="track-cell-end">
                            {!selectionMode && (
                              <>
                                {canReorder && (
                                  <div className="track-reorder-btns">
                                    <button
                                      type="button"
                                      className="track-row__action"
                                      disabled={flatIdx === 0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const prevSong = filteredSongs[flatIdx - 1];
                                        if (prevSong) onReorderPlaylist?.(song.id, prevSong.id);
                                      }}
                                      title="Di chuyển lên"
                                      aria-label="Di chuyển lên"
                                    >
                                      <ArrowUpIcon size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="track-row__action"
                                      disabled={flatIdx === filteredSongs.length - 1}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const nextSong = filteredSongs[flatIdx + 1];
                                        if (nextSong) onReorderPlaylist?.(song.id, nextSong.id);
                                      }}
                                      title="Di chuyển xuống"
                                      aria-label="Di chuyển xuống"
                                    >
                                      <ArrowDownIcon size={13} />
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  className="track-row__action track-row__action--edit"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditSong?.(song);
                                  }}
                                  title="Chỉnh sửa bài hát"
                                  aria-label="Chỉnh sửa bài hát"
                                >
                                  <EditIcon size={14} />
                                </button>

                                <button
                                  type="button"
                                  className={`track-row__action track-row__action--heart ${
                                    isLiked ? "track-row__action--liked" : ""
                                  }`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleLike(song.id);
                                  }}
                                  title={isLiked ? "Bỏ yêu thích" : "Yêu thích"}
                                  aria-label={isLiked ? "Bỏ yêu thích" : "Yêu thích"}
                                >
                                  <HeartIcon filled={isLiked} size={15} />
                                </button>
                              </>
                            )}

                            <span className="track-row__duration">
                              {formatDuration(song.metadata?.duration)}
                            </span>

                            {!selectionMode && (
                              <button
                                type="button"
                                className="mobile-row-more-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMobileSheetSong(song);
                                }}
                                aria-label="Tùy chọn bài hát"
                              >
                                <MoreIcon size={16} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* Floating Glassmorphic Selection Dock */}
      {selectionMode && playlist.length > 0 && (
        <div
          className="floating-selection-bar"
          role="region"
          aria-label="Thanh thao tác nhiều bài hát"
        >
          <div className="selection-bar__left">
            <span className="selection-bar__count">
              Đã chọn {selectedIds.size} / {filteredSongs.length} bài
            </span>
            <button type="button" className="btn-secondary" onClick={handleToggleSelectAll}>
              <span>{allFilteredSelected ? "Bỏ chọn" : "Chọn tất cả"}</span>
            </button>
          </div>

          <div className="selection-bar__right">
            {collections.length > 0 && selectedIds.size > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <div style={{ minWidth: "180px" }}>
                  <SmartSelect
                    value={addTargetCollectionId}
                    onChange={setAddTargetCollectionId}
                    options={collectionSelectOptions}
                    placeholder="Thêm vào bộ sưu tập..."
                    ariaLabel="Chọn bộ sưu tập đích"
                  />
                </div>
                {addTargetCollectionId && (
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--active"
                    onClick={handleAddSelectedToCollection}
                  >
                    <FolderPlusIcon size={15} />
                    <span>Thêm</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn-ghost-danger"
              disabled={selectedIds.size === 0}
              onClick={handleDeleteSelected}
            >
              <TrashIcon size={15} />
              <span>
                {selectedIds.size <= 1
                  ? "Xóa bài đã chọn"
                  : `Xóa ${selectedIds.size} bài`}
              </span>
            </button>

            <button
              type="button"
              className="btn-ghost-danger"
              onClick={() =>
                onRequestClearPlaylist(() => {
                  setSelectionMode(false);
                  setSelectedIds(new Set());
                })
              }
            >
              <span>Xóa tất cả</span>
            </button>

            <button type="button" className="btn-secondary" onClick={toggleSelectionMode}>
              <span>Xong</span>
            </button>
          </div>
        </div>
      )}

      {/* Right-Click Track Context Menu */}
      {contextMenu && (
        <div
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="context-menu__item"
            onClick={() => {
              handlePlaySong(contextMenu.song.originalIndex);
              setContextMenu(null);
            }}
          >
            <PlayIcon size={15} />
            <span>Phát ngay</span>
          </button>

          <button
            type="button"
            className="context-menu__item"
            onClick={() => {
              onQueuePlayNext?.(contextMenu.song.id);
              setContextMenu(null);
            }}
          >
            <QueueIcon size={15} />
            <span>Phát tiếp theo</span>
          </button>

          <button
            type="button"
            className="context-menu__item"
            onClick={() => {
              onEditSong?.(contextMenu.song);
              setContextMenu(null);
            }}
          >
            <EditIcon size={15} />
            <span>Sửa thông tin bài hát</span>
          </button>

          <button
            type="button"
            className="context-menu__item"
            onClick={() => {
              setSelectionMode(true);
              setSelectedIds((prev) => new Set([...prev, contextMenu.song.id]));
              setContextMenu(null);
            }}
          >
            <SelectListIcon size={15} />
            <span>Chọn bài hát này</span>
          </button>

          {collections.length > 0 && (
            <>
              <div className="context-menu__divider" />
              <div className="context-menu__section-label">Thêm vào bộ sưu tập</div>
              {collections.slice(0, 4).map((col) => (
                <button
                  key={col.id}
                  type="button"
                  className="context-menu__item"
                  onClick={() => {
                    onAddSongsToCollection(col.id, [contextMenu.song.id]);
                    setContextMenu(null);
                  }}
                >
                  <FolderPlusIcon size={14} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {col.name}
                  </span>
                </button>
              ))}
            </>
          )}

          <div className="context-menu__divider" />

          <button
            type="button"
            className="context-menu__item context-menu__item--danger"
            onClick={() => {
              const id = contextMenu.song.id;
              setContextMenu(null);
              onRequestDeleteSongs([id]);
            }}
          >
            <TrashIcon size={15} />
            <span>Xóa bài hát này</span>
          </button>
        </div>
      )}

      {/* Native Mobile Bottom Action Sheet (replaces right-click on touchscreens) */}
      <TrackActionSheet
        song={mobileSheetSong}
        isLiked={mobileSheetSong ? likedIds.includes(mobileSheetSong.id) : false}
        collections={collections}
        onClose={() => setMobileSheetSong(null)}
        onPlayNow={() => mobileSheetSong && handlePlaySong(mobileSheetSong.originalIndex)}
        onQueueNext={() => mobileSheetSong && onQueuePlayNext?.(mobileSheetSong.id)}
        onOpenDetails={() => mobileSheetSong && onEditSong?.(mobileSheetSong)}
        onToggleLike={() => mobileSheetSong && toggleLike(mobileSheetSong.id)}
        onSelectTrack={() => {
          if (!mobileSheetSong) return;
          setSelectionMode(true);
          setSelectedIds((prev) => new Set([...prev, mobileSheetSong.id]));
        }}
        onAddToCollection={(colId) =>
          mobileSheetSong && onAddSongsToCollection(colId, [mobileSheetSong.id])
        }
        onDeleteTrack={() => mobileSheetSong && onRequestDeleteSongs([mobileSheetSong.id])}
      />

      {modalOpen && (
        <CollectionModal
          playlist={playlist}
          artistSuggestions={suggestions?.artists || []}
          onClose={() => setModalOpen(false)}
          onSave={async (col, opts) => {
            await onSaveCollection(col, opts);
            setModalOpen(false);
          }}
        />
      )}
    </section>
  );
}
