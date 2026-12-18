import { useState, useMemo } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BackIcon,
  CloseIcon,
  EditIcon,
  FilterIcon,
  GripVerticalIcon,
  HeartIcon,
  LayersIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  ShuffleIcon,
  SonothecaLogo,
  TrashIcon,
} from "./Icons";
import CollectionModal from "./CollectionModal";
import ArtistEditModal from "./ArtistEditModal";
import SmartSelect from "./SmartSelect";
import { COLLECTION_TYPES } from "../themePresets";
import { formatMultiValues, formatReleaseDateDisplay } from "../utils/id3";

const COLLECTION_SORT_OPTIONS = [
  { value: "name_asc", label: "Sắp xếp: Tên A → Z" },
  { value: "name_desc", label: "Sắp xếp: Tên Z → A" },
  { value: "release_desc", label: "Phát hành mới nhất" },
  { value: "release_asc", label: "Phát hành cũ nhất" },
  { value: "tracks_desc", label: "Nhiều bài hát nhất" },
  { value: "artist_asc", label: "Theo nghệ sĩ (A–Z)" },
  { value: "created_desc", label: "Mới tạo gần đây" },
];

const ARTIST_SORT_OPTIONS = [
  { value: "songs_desc", label: "Sắp xếp: Nhiều bài nhất" },
  { value: "name_asc", label: "Sắp xếp: Tên A → Z" },
  { value: "name_desc", label: "Sắp xếp: Tên Z → A" },
  { value: "albums_desc", label: "Nhiều album nhất" },
  { value: "duration_desc", label: "Tổng thời lượng nghe" },
];

function guessCollectionType(releaseTypeRaw) {
  const rt = String(releaseTypeRaw || "").trim().toLowerCase();
  if (!rt) return "album";
  if (rt.includes("repackage") || rt.includes("reissue") || rt.includes("tái bản")) return "repackage";
  if (rt.includes("single album") || rt.includes("physical")) return "single_album";
  if (rt.includes("digital single") || rt === "single") return "single";
  if (rt.includes("ep") || rt.includes("mini")) return "ep";
  if (rt.includes("compilation") || rt.includes("best") || rt.includes("tuyển tập")) return "compilation";
  if (rt.includes("live") || rt.includes("concert")) return "live";
  if (rt.includes("video") || rt.includes("dvd") || rt.includes("blu-ray")) return "video_album";
  if (rt.includes("ost") || rt.includes("soundtrack") || rt.includes("nhạc phim")) return "ost";
  if (rt.includes("collab") || rt.includes("project") || rt.includes("promotional") || rt.includes("hợp tác")) return "collab";
  if (rt.includes("mixtape")) return "mixtape";
  return "album";
}

function extractReleaseYear(dateStr) {
  const m = /(\d{4})/.exec(String(dateStr || ""));
  return m ? m[1] : "";
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "--:--";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

function getTypeLabel(typeId) {
  return COLLECTION_TYPES.find((c) => c.id === typeId)?.label || "Album";
}

export default function CollectionsView({
  playlist = [],
  collections = [],
  artistProfiles = {},
  suggestions,
  currentSongIndex,
  isPlaying,
  likedIds = [],
  toggleLike,
  onPlaySong,
  onPlayShuffleSong,
  onEditSong,
  onSaveArtistInfo,
  onSaveCollection,
  onDeleteCollection,
  onRemoveSongsFromCollection,
  onReorderCollectionSongs,
}) {
  const [sectionMode, setSectionMode] = useState("collections"); // "collections" | "artists"
  const [typeFilter, setTypeFilter] = useState("all");
  const [colQuery, setColQuery] = useState("");
  const [colSortBy, setColSortBy] = useState("name_asc");
  const [colArtistFilter, setColArtistFilter] = useState("");
  const [colYearFilter, setColYearFilter] = useState("");
  const [colFilterOpen, setColFilterOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedArtistKey, setSelectedArtistKey] = useState(null);
  const [artistQuery, setArtistQuery] = useState("");
  const [artistSortBy, setArtistSortBy] = useState("songs_desc");
  const [artistGenreFilter, setArtistGenreFilter] = useState("");
  const [artistOnlyWithAlbums, setArtistOnlyWithAlbums] = useState(false);
  const [artistFilterOpen, setArtistFilterOpen] = useState(false);
  const [editingArtist, setEditingArtist] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState(null);
  const [dragSongId, setDragSongId] = useState(null);
  const [dragOverSongId, setDragOverSongId] = useState(null);

  // Aggregate real-time Artist Statistics across ALL tracks (including multi-artist collabs)
  const artistStats = useMemo(() => {
    const map = new Map();
    playlist.forEach((song, originalIndex) => {
      const validArtists = (song.metadata?.artists || []).filter(
        (a) => a && a !== "Nghệ sĩ chưa rõ"
      );
      const names = validArtists.length > 0 ? validArtists : ["Nghệ sĩ chưa rõ"];
      const albums = song.metadata?.albums || [];
      const genres = song.metadata?.genres || [];
      const dur = song.metadata?.duration || 0;

      names.forEach((rawName) => {
        const clean = rawName.trim();
        const key = clean.toLowerCase();
        const profile = artistProfiles[key] || null;
        if (!map.has(key)) {
          map.set(key, {
            key,
            name: profile?.name || clean,
            avatar: profile?.avatar || null,
            fallbackCover: null,
            bio: profile?.bio || "",
            songs: [],
            albumSet: new Set(),
            genreSet: new Set(profile?.genres || []),
            totalDuration: 0,
          });
        }
        const entry = map.get(key);
        entry.songs.push({ ...song, originalIndex });
        entry.totalDuration += dur;
        albums.forEach((alb) => alb && entry.albumSet.add(alb));
        genres.forEach((g) => g && entry.genreSet.add(g));
        if (!entry.fallbackCover && song.metadata?.picture) {
          entry.fallbackCover = song.metadata.picture;
        }
      });
    });

    return [...map.values()]
      .map((entry) => ({
        ...entry,
        songCount: entry.songs.length,
        albumCount: entry.albumSet.size,
        albums: [...entry.albumSet],
        genres: [...entry.genreSet],
        displayAvatar: entry.avatar || entry.fallbackCover || null,
      }))
      .sort((a, b) => {
        if (a.name === "Nghệ sĩ chưa rõ") return 1;
        if (b.name === "Nghệ sĩ chưa rõ") return -1;
        if (b.songCount !== a.songCount) return b.songCount - a.songCount;
        return a.name.localeCompare(b.name, "vi");
      });
  }, [playlist, artistProfiles]);

  const artistGenreOptions = useMemo(() => {
    const set = new Set();
    artistStats.forEach((a) => (a.genres || []).forEach((g) => g && set.add(g)));
    return [
      { value: "", label: "Tất cả thể loại" },
      ...[...set].sort((a, b) => a.localeCompare(b, "vi")).map((g) => ({ value: g, label: g })),
    ];
  }, [artistStats]);

  const activeArtistFilterCount = [
    artistGenreFilter,
    artistOnlyWithAlbums ? "albums" : "",
  ].filter(Boolean).length;

  const filteredArtists = useMemo(() => {
    const q = artistQuery.trim().toLowerCase();
    return artistStats
      .filter((a) => {
        if (artistGenreFilter && !(a.genres || []).includes(artistGenreFilter)) return false;
        if (artistOnlyWithAlbums && a.albumCount === 0) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.genres.some((g) => g.toLowerCase().includes(q)) ||
          a.albums.some((alb) => alb.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.name === "Nghệ sĩ chưa rõ") return 1;
        if (b.name === "Nghệ sĩ chưa rõ") return -1;
        if (artistSortBy === "name_asc") return a.name.localeCompare(b.name, "vi");
        if (artistSortBy === "name_desc") return b.name.localeCompare(a.name, "vi");
        if (artistSortBy === "albums_desc") {
          if (b.albumCount !== a.albumCount) return b.albumCount - a.albumCount;
          return b.songCount - a.songCount;
        }
        if (artistSortBy === "duration_desc") {
          if (b.totalDuration !== a.totalDuration) return b.totalDuration - a.totalDuration;
          return b.songCount - a.songCount;
        }
        if (b.songCount !== a.songCount) return b.songCount - a.songCount;
        return a.name.localeCompare(b.name, "vi");
      });
  }, [artistStats, artistQuery, artistGenreFilter, artistOnlyWithAlbums, artistSortBy]);

  const activeArtist = useMemo(
    () => artistStats.find((a) => a.key === selectedArtistKey) || null,
    [artistStats, selectedArtistKey]
  );

  const topArtist = useMemo(
    () => artistStats.find((a) => a.name !== "Nghệ sĩ chưa rõ") || artistStats[0] || null,
    [artistStats]
  );

  // Combine user-created collections + auto-detected virtual Albums from song tags (if not already a collection)
  const allItems = useMemo(() => {
    const existingNames = new Set(collections.map((c) => c.name.trim().toLowerCase()));
    const virtualMap = new Map();

    for (const song of playlist) {
      const albums = song.metadata?.albums || [];
      for (const alb of albums) {
        const key = alb.trim().toLowerCase();
        if (!key || existingNames.has(key)) continue;
        if (!virtualMap.has(key)) {
          const guessedType = guessCollectionType(song.metadata?.releaseType);
          virtualMap.set(key, {
            id: `virtual::${key}`,
            isVirtual: true,
            name: alb.trim(),
            type: guessedType,
            artist: formatMultiValues(song.metadata?.artists || song.metadata?.artist),
            releaseDate: song.metadata?.releaseDate || song.metadata?.year || "",
            cover: song.metadata?.picture || null,
            description: "",
            songIds: [],
            createdAt: song.addedAt || 0,
          });
        }
        const entry = virtualMap.get(key);
        entry.songIds.push(song.id);
        if (!entry.cover && song.metadata?.picture) entry.cover = song.metadata.picture;
      }
    }

    return [...collections, ...virtualMap.values()];
  }, [collections, playlist]);

  // Dynamic filter dropdown options for Collections / Albums
  const collectionFilterOptions = useMemo(() => {
    const artistSet = new Set();
    const yearSet = new Set();
    const typeCounts = new Map();

    for (const item of allItems) {
      typeCounts.set(item.type, (typeCounts.get(item.type) || 0) + 1);
      if (item.artist && item.artist !== "Nghệ sĩ chưa rõ") {
        item.artist
          .split(/[,;]+/)
          .map((a) => a.trim())
          .filter(Boolean)
          .forEach((a) => artistSet.add(a));
      }
      const yr = extractReleaseYear(item.releaseDate);
      if (yr) yearSet.add(yr);
    }

    return {
      artists: [
        { value: "", label: "Tất cả nghệ sĩ" },
        ...[...artistSet].sort((a, b) => a.localeCompare(b, "vi")).map((a) => ({ value: a, label: a })),
      ],
      years: [
        { value: "", label: "Tất cả năm phát hành" },
        ...[...yearSet].sort((a, b) => b.localeCompare(a)).map((y) => ({ value: y, label: `Năm ${y}` })),
      ],
      types: [
        { value: "all", label: "Tất cả loại phát hành" },
        ...COLLECTION_TYPES.map((ct) => ({
          value: ct.id,
          label: `${ct.label}${typeCounts.get(ct.id) ? ` (${typeCounts.get(ct.id)})` : ""}`,
        })),
      ],
      typeCounts,
    };
  }, [allItems]);

  const activeColFilterCount = [
    colArtistFilter,
    colYearFilter,
    typeFilter !== "all" ? typeFilter : "",
  ].filter(Boolean).length;

  const filteredItems = useMemo(() => {
    const q = colQuery.trim().toLowerCase();
    return allItems
      .filter((item) => {
        if (typeFilter !== "all" && item.type !== typeFilter) return false;
        if (colArtistFilter) {
          const arts = String(item.artist || "")
            .split(/[,;]+/)
            .map((a) => a.trim().toLowerCase());
          if (!arts.includes(colArtistFilter.toLowerCase())) return false;
        }
        if (colYearFilter && extractReleaseYear(item.releaseDate) !== colYearFilter) {
          return false;
        }
        if (q) {
          const matchName = String(item.name || "").toLowerCase().includes(q);
          const matchArtist = String(item.artist || "").toLowerCase().includes(q);
          const matchType = getTypeLabel(item.type).toLowerCase().includes(q);
          const matchDate = String(item.releaseDate || "").toLowerCase().includes(q);
          if (!matchName && !matchArtist && !matchType && !matchDate) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (colSortBy === "name_desc") {
          return String(b.name || "").localeCompare(String(a.name || ""), "vi");
        }
        if (colSortBy === "release_desc") {
          const da = String(a.releaseDate || "");
          const db = String(b.releaseDate || "");
          if (da !== db) return db.localeCompare(da);
          return String(a.name || "").localeCompare(String(b.name || ""), "vi");
        }
        if (colSortBy === "release_asc") {
          const da = String(a.releaseDate || "9999");
          const db = String(b.releaseDate || "9999");
          if (da !== db) return da.localeCompare(db);
          return String(a.name || "").localeCompare(String(b.name || ""), "vi");
        }
        if (colSortBy === "tracks_desc") {
          const diff = (b.songIds?.length || 0) - (a.songIds?.length || 0);
          if (diff !== 0) return diff;
          return String(a.name || "").localeCompare(String(b.name || ""), "vi");
        }
        if (colSortBy === "artist_asc") {
          const aa = String(a.artist || "zzz");
          const ab = String(b.artist || "zzz");
          const cmp = aa.localeCompare(ab, "vi");
          if (cmp !== 0) return cmp;
          return String(a.name || "").localeCompare(String(b.name || ""), "vi");
        }
        if (colSortBy === "created_desc") {
          return (b.createdAt || 0) - (a.createdAt || 0);
        }
        return String(a.name || "").localeCompare(String(b.name || ""), "vi");
      });
  }, [allItems, typeFilter, colQuery, colArtistFilter, colYearFilter, colSortBy]);

  const activeCollection = useMemo(
    () => allItems.find((item) => item.id === selectedId) || null,
    [allItems, selectedId]
  );

  const activeTracks = useMemo(() => {
    if (!activeCollection) return [];
    const idOrder = activeCollection.songIds || [];
    const mapped = playlist.map((song, idx) => ({ ...song, originalIndex: idx }));
    const byId = new Map(mapped.map((s) => [s.id, s]));
    return idOrder.map((id) => byId.get(id)).filter(Boolean);
  }, [activeCollection, playlist]);

  const totalDurationSec = useMemo(
    () => activeTracks.reduce((sum, t) => sum + (t.metadata?.duration || 0), 0),
    [activeTracks]
  );

  const openCreateModal = () => {
    setEditingCollection(null);
    setModalOpen(true);
  };

  const openEditModal = (col) => {
    setEditingCollection(col.isVirtual ? { ...col, id: undefined } : col);
    setModalOpen(true);
  };

  const commitReorder = async (col, orderedIds) => {
    if (!onReorderCollectionSongs) return;
    const savedId = await onReorderCollectionSongs(col, orderedIds);
    if (savedId && col.isVirtual) {
      setSelectedId(savedId);
    }
  };

  const handleMoveTrack = async (col, tracks, index, delta) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= tracks.length) return;
    const ids = tracks.map((t) => t.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    await commitReorder(col, ids);
  };

  const handleDropTrack = async (col, tracks, sourceId, targetId) => {
    setDragSongId(null);
    setDragOverSongId(null);
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = tracks.map((t) => t.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    await commitReorder(col, ids);
  };

  // DETAIL VIEW FOR SELECTED ARTIST
  if (sectionMode === "artists" && activeArtist) {
    const mins = Math.max(1, Math.round(activeArtist.totalDuration / 60));
    return (
      <section className="playlist-page">
        <div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSelectedArtistKey(null)}
          >
            <BackIcon size={15} />
            <span>Quay lại danh sách Ca sĩ</span>
          </button>
        </div>

        <div className="collection-detail-hero">
          <div className="artist-avatar artist-avatar--hero">
            {activeArtist.displayAvatar ? (
              <img src={activeArtist.displayAvatar} alt={activeArtist.name} />
            ) : (
              <span>{(activeArtist.name || "?")[0].toUpperCase()}</span>
            )}
          </div>

          <div className="collection-detail-hero__info">
            <span className="release-pill">Ca sĩ / Nghệ sĩ</span>
            <h1 className="collection-detail-hero__title">{activeArtist.name}</h1>
            <p className="collection-detail-hero__artist">
              {activeArtist.songCount} bài hát
              {activeArtist.albumCount > 0 ? ` • ${activeArtist.albumCount} album` : ""}
              {activeArtist.totalDuration > 0 ? ` • ${mins} phút` : ""}
            </p>
            {activeArtist.bio && (
              <p className="collection-detail-hero__desc">{activeArtist.bio}</p>
            )}
            {activeArtist.genres.length > 0 && (
              <div className="meta-chips-row">
                {activeArtist.genres.slice(0, 6).map((g) => (
                  <span key={g} className="meta-chip">#{g}</span>
                ))}
              </div>
            )}

            <div className="collection-hero__actions" style={{ marginTop: "6px" }}>
              {activeArtist.songs.length > 0 && (
                <>
                  <button
                    type="button"
                    className="header-upload-btn"
                    onClick={() => onPlaySong(activeArtist.songs[0].originalIndex)}
                  >
                    <PlayIcon size={15} />
                    <span>Phát tất cả</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const rand =
                        activeArtist.songs[Math.floor(Math.random() * activeArtist.songs.length)];
                      onPlayShuffleSong?.(rand.originalIndex);
                    }}
                  >
                    <ShuffleIcon size={15} />
                    <span>Phát ngẫu nhiên</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditingArtist(activeArtist)}
              >
                <EditIcon size={15} />
                <span>Chỉnh sửa ca sĩ</span>
              </button>
            </div>
          </div>
        </div>

        <div className="playlist-card">
          <div className="collection-track-head">
            <span>#</span>
            <span>Bài hát / Album</span>
            <span className="track-head-release">Thể loại</span>
            <span style={{ textAlign: "right" }}>Thời lượng</span>
          </div>

          {activeArtist.songs.map((song, idx) => {
            const isActive = song.originalIndex === currentSongIndex;
            const isLiked = likedIds.includes(song.id);
            const title = song.metadata?.title || song.name.replace(/\.[^/.]+$/, "");
            const albumText = formatMultiValues(
              song.metadata?.albums || song.metadata?.album,
              "Đĩa đơn / Chưa gắn Album"
            );
            const genresText = formatMultiValues(
              song.metadata?.genres || song.metadata?.genre,
              "—"
            );
            return (
              <div
                key={song.id}
                className={`track-row collection-track-row ${
                  isActive ? "track-row--active" : ""
                }`}
                onClick={() => onPlaySong(song.originalIndex)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && onPlaySong(song.originalIndex)}
              >
                <span className="collection-track-num">
                  {isActive ? (
                    <span className={`eq-bars ${!isPlaying ? "eq-bars--paused" : ""}`} style={{ height: "13px" }}>
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    String(idx + 1).padStart(2, "0")
                  )}
                </span>

                <div className="track-cell-main">
                  <div className="track-row__art">
                    {song.metadata?.picture ? (
                      <img src={song.metadata.picture} alt={title} />
                    ) : (
                      <SonothecaLogo size={20} />
                    )}
                  </div>
                  <div className="track-row__meta">
                    <div className="track-row__title" title={title}>
                      {title}
                    </div>
                    <div className="track-row__artist" title={albumText}>
                      {albumText}
                    </div>
                  </div>
                </div>

                <div className="track-cell-release" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {genresText}
                </div>

                <div className="track-cell-end">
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
                    className={`track-row__action track-row__action--heart ${isLiked ? "track-row__action--liked" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(song.id);
                    }}
                    aria-label="Yêu thích"
                  >
                    <HeartIcon filled={isLiked} size={15} />
                  </button>
                  <span className="track-row__duration">
                    {formatDuration(song.metadata?.duration)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {editingArtist && (
          <ArtistEditModal
            artist={editingArtist}
            genreSuggestions={suggestions?.genres || []}
            onSave={async (oldName, data) => {
              await onSaveArtistInfo?.(oldName, data);
              if (data.newName) setSelectedArtistKey(data.newName.trim().toLowerCase());
            }}
            onClose={() => setEditingArtist(null)}
          />
        )}
      </section>
    );
  }

  // DETAIL VIEW FOR SELECTED ALBUM / PLAYLIST / EP / SINGLE
  if (activeCollection) {
    const relDate = formatReleaseDateDisplay(activeCollection.releaseDate);
    return (
      <section className="playlist-page">
        <div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSelectedId(null)}
          >
            <BackIcon size={15} />
            <span>Quay lại Bộ sưu tập</span>
          </button>
        </div>

        {/* Rich Album / Collection Detail Hero */}
        <div className="collection-detail-hero">
          <div className="collection-detail-hero__cover">
            {activeCollection.cover ? (
              <img src={activeCollection.cover} alt={activeCollection.name} />
            ) : (
              <SonothecaLogo size={68} />
            )}
          </div>

          <div className="collection-detail-hero__info">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span className="release-pill">{getTypeLabel(activeCollection.type)}</span>
              {relDate && (
                <span style={{ fontSize: "12.5px", color: "var(--text-muted)", fontWeight: 600 }}>
                  Phát hành {relDate}
                </span>
              )}
            </div>

            <h1 className="collection-detail-hero__title">{activeCollection.name}</h1>

            <p className="collection-detail-hero__artist">
              {activeCollection.artist || "Bộ sưu tập cá nhân"} • {activeTracks.length} bài hát
              {totalDurationSec > 0 ? ` • ${Math.max(1, Math.round(totalDurationSec / 60))} phút` : ""}
            </p>

            {activeCollection.description && (
              <p className="collection-detail-hero__desc">{activeCollection.description}</p>
            )}

            <div className="collection-hero__actions" style={{ marginTop: "6px" }}>
              {activeTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    className="header-upload-btn"
                    onClick={() => onPlaySong(activeTracks[0].originalIndex)}
                  >
                    <PlayIcon size={15} />
                    <span>Phát tất cả</span>
                  </button>

                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const rand = activeTracks[Math.floor(Math.random() * activeTracks.length)];
                      onPlayShuffleSong?.(rand.originalIndex);
                    }}
                  >
                    <ShuffleIcon size={15} />
                    <span>Phát ngẫu nhiên</span>
                  </button>
                </>
              )}

              <button
                type="button"
                className="btn-secondary"
                onClick={() => openEditModal(activeCollection)}
              >
                <EditIcon size={15} />
                <span>{activeCollection.isVirtual ? "Đặt bìa riêng & tùy chỉnh" : "Chỉnh sửa"}</span>
              </button>

              <button
                type="button"
                className="btn-ghost-danger"
                onClick={() => onDeleteCollection(activeCollection, () => setSelectedId(null))}
              >
                <TrashIcon size={15} />
                <span>Xóa {getTypeLabel(activeCollection.type)}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Numbered Album Tracklist (Supports Drag-and-Drop & Up/Down Custom Ordering!) */}
        <div className="playlist-card">
          {activeTracks.length === 0 ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "var(--text-secondary)" }}>
              <p style={{ fontSize: "15px", fontWeight: 600, color: "var(--text-primary)" }}>
                Chưa có bài hát nào trong {getTypeLabel(activeCollection.type)} này
              </p>
              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: "12px" }}
                onClick={() => openEditModal(activeCollection)}
              >
                <PlusIcon size={15} />
                <span>Thêm bài hát ngay</span>
              </button>
            </div>
          ) : (
            <>
              <div className="collection-track-head">
                <span>#</span>
                <span>Bài hát / Nghệ sĩ (kéo thả hoặc bấm ↑↓ để đổi thứ tự)</span>
                <span className="track-head-release">Thể loại</span>
                <span style={{ textAlign: "right" }}>Thời lượng</span>
              </div>

              {activeTracks.map((song, idx) => {
                const isActive = song.originalIndex === currentSongIndex;
                const isLiked = likedIds.includes(song.id);
                const isDragOver = dragOverSongId === song.id && dragSongId !== song.id;
                const title = song.metadata?.title || song.name.replace(/\.[^/.]+$/, "");
                const artistText = formatMultiValues(
                  song.metadata?.artists || song.metadata?.artist,
                  "Nghệ sĩ chưa rõ"
                );
                const genresText = formatMultiValues(
                  song.metadata?.genres || song.metadata?.genre,
                  "—"
                );
                return (
                  <div
                    key={song.id}
                    draggable={activeTracks.length > 1}
                    onDragStart={(e) => {
                      setDragSongId(song.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", song.id);
                    }}
                    onDragOver={(e) => {
                      if (!dragSongId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverSongId !== song.id) setDragOverSongId(song.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverSongId === song.id) setDragOverSongId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const src = dragSongId || e.dataTransfer.getData("text/plain");
                      handleDropTrack(activeCollection, activeTracks, src, song.id);
                    }}
                    onDragEnd={() => {
                      setDragSongId(null);
                      setDragOverSongId(null);
                    }}
                    className={`track-row collection-track-row ${
                      isActive ? "track-row--active" : ""
                    } ${isDragOver ? "track-row--drag-over" : ""}`}
                    onClick={() => onPlaySong(song.originalIndex)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && onPlaySong(song.originalIndex)}
                  >
                    <span className="collection-track-num" title="Kéo để đổi thứ tự">
                      {activeTracks.length > 1 && (
                        <span className="track-drag-handle" aria-hidden="true">
                          <GripVerticalIcon size={13} />
                        </span>
                      )}
                      {isActive ? (
                        <span className={`eq-bars ${!isPlaying ? "eq-bars--paused" : ""}`} style={{ height: "13px" }}>
                          <span />
                          <span />
                          <span />
                        </span>
                      ) : (
                        String(idx + 1).padStart(2, "0")
                      )}
                    </span>

                    <div className="track-cell-main">
                      {/* Track's OWN individual cover art (can differ from Album cover!) */}
                      <div className="track-row__art">
                        {song.metadata?.picture ? (
                          <img src={song.metadata.picture} alt={title} />
                        ) : (
                          <SonothecaLogo size={20} />
                        )}
                      </div>
                      <div className="track-row__meta">
                        <div className="track-row__title" title={title}>
                          {title}
                        </div>
                        <div className="track-row__artist" title={artistText}>
                          {artistText}
                        </div>
                      </div>
                    </div>

                    <div className="track-cell-release" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {genresText}
                    </div>

                    <div className="track-cell-end">
                      {activeTracks.length > 1 && (
                        <div className="track-reorder-btns">
                          <button
                            type="button"
                            className="track-row__action"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveTrack(activeCollection, activeTracks, idx, -1);
                            }}
                            title="Di chuyển lên"
                            aria-label="Di chuyển lên"
                          >
                            <ArrowUpIcon size={13} />
                          </button>
                          <button
                            type="button"
                            className="track-row__action"
                            disabled={idx === activeTracks.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveTrack(activeCollection, activeTracks, idx, 1);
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
                        title="Chỉnh sửa thông tin bài hát"
                        aria-label="Chỉnh sửa bài hát"
                      >
                        <EditIcon size={14} />
                      </button>

                      <button
                        type="button"
                        className={`track-row__action track-row__action--heart ${isLiked ? "track-row__action--liked" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLike(song.id);
                        }}
                        aria-label="Yêu thích"
                      >
                        <HeartIcon filled={isLiked} size={15} />
                      </button>

                      <span className="track-row__duration">
                        {formatDuration(song.metadata?.duration)}
                      </span>

                      {!activeCollection.isVirtual && (
                        <button
                          type="button"
                          className="track-row__action track-row__action--heart"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveSongsFromCollection(activeCollection.id, [song.id]);
                          }}
                          title="Gỡ khỏi bộ sưu tập"
                          aria-label="Gỡ khỏi bộ sưu tập"
                        >
                          <CloseIcon size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {modalOpen && (
          <CollectionModal
            initialCollection={editingCollection}
            playlist={playlist}
            artistSuggestions={suggestions?.artists || []}
            onClose={() => {
              setModalOpen(false);
              setEditingCollection(null);
            }}
            onSave={async (col, opts) => {
              await onSaveCollection(col, opts);
              setModalOpen(false);
              setEditingCollection(null);
              setSelectedId(col.id);
            }}
          />
        )}
      </section>
    );
  }

  // GALLERY OVERVIEW OF ALL PLAYLISTS / ALBUMS & EDITORIAL ARTISTS GALLERY
  const namedArtistCount = artistStats.filter((a) => a.name !== "Nghệ sĩ chưa rõ").length;

  return (
    <section className="playlist-page">
      {/* Unified Editorial Header (Fixed Rhythm — Zero Height Jump When Switching Views!) */}
      <div className="playlist-toolbar collections-editorial-head">
        <div className="playlist-heading">
          <h1 className="playlist-heading__title">Bộ sưu tập</h1>
          <p className="playlist-heading__sub">
            {allItems.length} album & playlist • {namedArtistCount} nghệ sĩ • {playlist.length} bản nhạc
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {sectionMode === "artists" ? (
            artistStats.length > 0 && (
              <div className="search-box" style={{ width: "240px" }}>
                <span className="search-box__icon">
                  <SearchIcon size={15} />
                </span>
                <input
                  type="text"
                  className="search-box__input"
                  placeholder="Tìm nghệ sĩ..."
                  value={artistQuery}
                  onChange={(e) => setArtistQuery(e.target.value)}
                />
                {artistQuery && (
                  <button
                    type="button"
                    className="search-box__clear"
                    onClick={() => setArtistQuery("")}
                    aria-label="Xóa từ khóa"
                  >
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            )
          ) : (
            allItems.length > 0 && (
              <div className="search-box" style={{ width: "230px" }}>
                <span className="search-box__icon">
                  <SearchIcon size={15} />
                </span>
                <input
                  type="text"
                  className="search-box__input"
                  placeholder="Tìm album, playlist, ca sĩ..."
                  value={colQuery}
                  onChange={(e) => setColQuery(e.target.value)}
                />
                {colQuery && (
                  <button
                    type="button"
                    className="search-box__clear"
                    onClick={() => setColQuery("")}
                    aria-label="Xóa từ khóa"
                  >
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            )
          )}

          <button type="button" className="header-upload-btn" onClick={openCreateModal}>
            <PlusIcon size={16} />
            <span>Tạo mới</span>
          </button>
        </div>
      </div>

      {/* Pinned 1-Tap Editorial Mode Switcher: Album & Playlist | Ca sĩ (ZERO horizontal swiping!) */}
      <div className="collections-mode-row">
        <div className="stats-segmented collections-mode-segmented" role="tablist" aria-label="Chế độ xem Bộ sưu tập">
          <button
            type="button"
            role="tab"
            aria-selected={sectionMode === "collections"}
            className={`stats-seg-btn ${sectionMode === "collections" ? "stats-seg-btn--active" : ""}`}
            onClick={() => setSectionMode("collections")}
          >
            <LayersIcon size={15} />
            <span>Album & Playlist</span>
            {allItems.length > 0 && (
              <span className="stats-seg-count">{allItems.length}</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={sectionMode === "artists"}
            className={`stats-seg-btn ${sectionMode === "artists" ? "stats-seg-btn--active" : ""}`}
            onClick={() => setSectionMode("artists")}
          >
            <span>Ca sĩ</span>
            {artistStats.length > 0 && (
              <span className="stats-seg-count">{artistStats.length}</span>
            )}
          </button>
        </div>
      </div>

      {/* Release Type Strip — only shown inside Album & Playlist mode */}
      {sectionMode === "collections" && (
        <nav className="collections-editorial-nav" aria-label="Phân loại phát hành">
          <button
            type="button"
            className={`editorial-nav-tab ${typeFilter === "all" ? "editorial-nav-tab--active" : ""}`}
            onClick={() => setTypeFilter("all")}
          >
            <span>Tất cả</span>
            {allItems.length > 0 && (
              <span className="editorial-nav-count">{allItems.length}</span>
            )}
          </button>

          {COLLECTION_TYPES.map((ct) => {
            const count = collectionFilterOptions.typeCounts.get(ct.id) || 0;
            return (
              <button
                key={ct.id}
                type="button"
                className={`editorial-nav-tab ${typeFilter === ct.id ? "editorial-nav-tab--active" : ""}`}
                onClick={() => setTypeFilter(ct.id)}
              >
                <span>{ct.label}</span>
                {count > 0 && <span className="editorial-nav-count">{count}</span>}
              </button>
            );
          })}
        </nav>
      )}

      {/* Artist Sort & Multi-Facet Filter Bar (inside Ca sĩ mode) */}
      {sectionMode === "artists" && artistStats.length > 0 && (
        <div className="collections-controls-wrap">
          <div className="collections-controls-bar">
            <div className="playlist-sort-wrap" style={{ minWidth: "184px" }}>
              <SmartSelect
                value={artistSortBy}
                onChange={setArtistSortBy}
                options={ARTIST_SORT_OPTIONS}
                className="smart-select-trigger--pill"
                ariaLabel="Sắp xếp nghệ sĩ"
              />
            </div>

            <button
              type="button"
              className={`btn-secondary ${
                artistFilterOpen || activeArtistFilterCount > 0 ? "btn-secondary--active" : ""
              }`}
              onClick={() => setArtistFilterOpen((o) => !o)}
            >
              <FilterIcon size={14} />
              <span>
                Bộ lọc{activeArtistFilterCount > 0 ? ` (${activeArtistFilterCount})` : ""}
              </span>
            </button>

            <button
              type="button"
              className={`btn-secondary ${artistOnlyWithAlbums ? "btn-secondary--active" : ""}`}
              onClick={() => setArtistOnlyWithAlbums((v) => !v)}
            >
              <span>Có album</span>
            </button>

            {(activeArtistFilterCount > 0 || artistQuery.trim()) && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setArtistGenreFilter("");
                  setArtistOnlyWithAlbums(false);
                  setArtistQuery("");
                }}
              >
                <CloseIcon size={13} />
                <span>Đặt lại</span>
              </button>
            )}

            <span className="collections-result-count">
              {filteredArtists.length === artistStats.length
                ? `${artistStats.length} nghệ sĩ`
                : `${filteredArtists.length} / ${artistStats.length} nghệ sĩ`}
            </span>
          </div>

          {artistFilterOpen && (
            <div className="filter-panel">
              <div className="filter-panel__grid">
                <SmartSelect
                  value={artistGenreFilter}
                  onChange={setArtistGenreFilter}
                  options={artistGenreOptions}
                  ariaLabel="Lọc nghệ sĩ theo thể loại"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Album / Collection Sort & Multi-Facet Filter Bar */}
      {sectionMode === "collections" && allItems.length > 0 && (
        <div className="collections-controls-wrap">
          <div className="collections-controls-bar">
            <div className="playlist-sort-wrap" style={{ minWidth: "184px" }}>
              <SmartSelect
                value={colSortBy}
                onChange={setColSortBy}
                options={COLLECTION_SORT_OPTIONS}
                className="smart-select-trigger--pill"
                ariaLabel="Sắp xếp bộ sưu tập"
              />
            </div>

            <button
              type="button"
              className={`btn-secondary ${
                colFilterOpen || activeColFilterCount > 0 ? "btn-secondary--active" : ""
              }`}
              onClick={() => setColFilterOpen((o) => !o)}
            >
              <FilterIcon size={14} />
              <span>
                Bộ lọc{activeColFilterCount > 0 ? ` (${activeColFilterCount})` : ""}
              </span>
            </button>

            {(activeColFilterCount > 0 || colQuery.trim()) && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setTypeFilter("all");
                  setColArtistFilter("");
                  setColYearFilter("");
                  setColQuery("");
                }}
              >
                <CloseIcon size={13} />
                <span>Đặt lại</span>
              </button>
            )}

            <span className="collections-result-count">
              {filteredItems.length === allItems.length
                ? `${allItems.length} mục`
                : `${filteredItems.length} / ${allItems.length} mục`}
            </span>
          </div>

          {colFilterOpen && (
            <div className="filter-panel">
              <div className="filter-panel__grid">
                <SmartSelect
                  value={typeFilter}
                  onChange={setTypeFilter}
                  options={collectionFilterOptions.types}
                  ariaLabel="Lọc theo loại phát hành"
                />
                <SmartSelect
                  value={colArtistFilter}
                  onChange={setColArtistFilter}
                  options={collectionFilterOptions.artists}
                  ariaLabel="Lọc theo nghệ sĩ"
                />
                <SmartSelect
                  value={colYearFilter}
                  onChange={setColYearFilter}
                  options={collectionFilterOptions.years}
                  ariaLabel="Lọc theo năm phát hành"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {sectionMode === "artists" ? (
        <>
          {/* Warm Editorial Featured Artist Spotlight (only when not filtering by search/filters) */}
          {!artistQuery.trim() && activeArtistFilterCount === 0 && topArtist && topArtist.name !== "Nghệ sĩ chưa rõ" && (
            <div
              className="artist-spotlight"
              onClick={() => setSelectedArtistKey(topArtist.key)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setSelectedArtistKey(topArtist.key)}
            >
              {topArtist.displayAvatar && (
                <div
                  className="artist-spotlight__backdrop"
                  style={{ backgroundImage: `url(${topArtist.displayAvatar})` }}
                  aria-hidden="true"
                />
              )}
              <div className="artist-spotlight__content">
                <div className="artist-portrait-circle artist-portrait-circle--spotlight">
                  {topArtist.displayAvatar ? (
                    <img src={topArtist.displayAvatar} alt={topArtist.name} />
                  ) : (
                    <span>{(topArtist.name || "?")[0].toUpperCase()}</span>
                  )}
                </div>

                <div className="artist-spotlight__meta">
                  <span className="artist-spotlight__kicker">Nghệ sĩ nổi bật trong thư viện</span>
                  <h2 className="artist-spotlight__name">{topArtist.name}</h2>
                  <p className="artist-spotlight__sub">
                    {topArtist.songCount} bản nhạc
                    {topArtist.albumCount > 0 ? ` • ${topArtist.albumCount} album` : ""}
                    {topArtist.totalDuration > 0
                      ? ` • ${Math.max(1, Math.round(topArtist.totalDuration / 60))} phút nghe`
                      : ""}
                  </p>
                  {topArtist.bio && (
                    <p className="artist-spotlight__bio">{topArtist.bio}</p>
                  )}
                </div>

                <div className="artist-spotlight__actions">
                  {topArtist.songs.length > 0 && (
                    <button
                      type="button"
                      className="header-upload-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlaySong(topArtist.songs[0].originalIndex);
                      }}
                    >
                      <PlayIcon size={15} />
                      <span>Phát ngay</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingArtist(topArtist);
                    }}
                  >
                    <EditIcon size={14} />
                    <span>Chỉnh sửa</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {filteredArtists.length === 0 ? (
            <div className="empty-library-card">
              <SonothecaLogo size={42} />
              <h2 style={{ fontSize: "19px", fontWeight: 800 }}>Chưa có nghệ sĩ nào</h2>
              <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", maxWidth: "400px" }}>
                Thêm nhạc vào thư viện để Sonotheca tự động sắp xếp chân dung và tuyển tập theo từng ca sĩ.
              </p>
            </div>
          ) : (
            <div className="artist-portrait-grid">
              {filteredArtists.map((art) => (
                <div
                  key={art.key}
                  className="artist-portrait-card"
                  onClick={() => setSelectedArtistKey(art.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && setSelectedArtistKey(art.key)}
                >
                  <div className="artist-portrait-stage">
                    <div className="artist-portrait-circle">
                      {art.displayAvatar ? (
                        <img src={art.displayAvatar} alt={art.name} />
                      ) : (
                        <span>{(art.name || "?")[0].toUpperCase()}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="artist-portrait-edit"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingArtist(art);
                      }}
                      title={`Chỉnh sửa ca sĩ ${art.name}`}
                      aria-label={`Chỉnh sửa ${art.name}`}
                    >
                      <EditIcon size={13} />
                    </button>

                    {art.songs.length > 0 && (
                      <button
                        type="button"
                        className="artist-portrait-play"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlaySong(art.songs[0].originalIndex);
                        }}
                        title={`Phát nhạc của ${art.name}`}
                        aria-label={`Phát nhạc của ${art.name}`}
                      >
                        <PlayIcon size={16} />
                      </button>
                    )}
                  </div>

                  <div className="artist-portrait-card__name" title={art.name}>
                    {art.name}
                  </div>
                  <div className="artist-portrait-card__sub">
                    {art.songCount} bài hát{art.albumCount > 0 ? ` • ${art.albumCount} album` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}

          {editingArtist && (
            <ArtistEditModal
              artist={editingArtist}
              genreSuggestions={suggestions?.genres || []}
              onSave={async (oldName, data) => {
                await onSaveArtistInfo?.(oldName, data);
              }}
              onClose={() => setEditingArtist(null)}
            />
          )}
        </>
      ) : (
        <>
      {/* Large Cover Gallery Grid */}
      {filteredItems.length === 0 ? (
        <div className="empty-library-card">
          <div className="dropzone__icon" style={{ width: 66, height: 66, borderRadius: 20 }}>
            <LayersIcon size={28} />
          </div>
          <h2 style={{ fontSize: "19px", fontWeight: 800 }}>Chưa có bộ sưu tập nào</h2>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", maxWidth: "420px" }}>
            Tạo Playlist, Album, EP hoặc Single với ảnh bìa riêng (có thể khác hoàn toàn ảnh bìa từng bài hát).
          </p>
          <button type="button" className="header-upload-btn" onClick={openCreateModal}>
            <PlusIcon size={16} />
            <span>Tạo bộ sưu tập đầu tiên</span>
          </button>
        </div>
      ) : (
        <div className="album-gallery-grid">
          {filteredItems.map((col) => {
            const validSongs = (col.songIds || []).filter((id) =>
              playlist.some((s) => s.id === id)
            );
            const relDate = formatReleaseDateDisplay(col.releaseDate);
            const firstSongIdx = validSongs.length
              ? playlist.findIndex((s) => s.id === validSongs[0])
              : -1;

            return (
              <div
                key={col.id}
                className="album-tile"
                onClick={() => setSelectedId(col.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && setSelectedId(col.id)}
              >
                <div className="album-tile__cover">
                  {col.cover ? (
                    <img src={col.cover} alt={col.name} />
                  ) : (
                    <SonothecaLogo size={54} />
                  )}
                  <span className="album-tile__badge">{getTypeLabel(col.type)}</span>

                  <button
                    type="button"
                    className="album-tile__delete"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCollection(col);
                    }}
                    title={`Xóa ${getTypeLabel(col.type)} "${col.name}"`}
                    aria-label={`Xóa ${col.name}`}
                  >
                    <TrashIcon size={14} />
                  </button>

                  {firstSongIdx >= 0 && (
                    <button
                      type="button"
                      className="album-tile__play"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlaySong(firstSongIdx);
                      }}
                      title={`Phát ${col.name}`}
                      aria-label={`Phát ${col.name}`}
                    >
                      <PlayIcon size={18} />
                    </button>
                  )}
                </div>

                <div className="album-tile__body">
                  <div className="album-tile__title" title={col.name}>
                    {col.name}
                  </div>
                  <div className="album-tile__sub" title={col.artist || ""}>
                    {col.artist || "Bộ sưu tập cá nhân"}
                  </div>
                  <div className="album-tile__meta">
                    <span>{validSongs.length} bài hát</span>
                    {relDate && <span>• {relDate}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

          {modalOpen && (
            <CollectionModal
              initialCollection={editingCollection}
              playlist={playlist}
              artistSuggestions={suggestions?.artists || []}
              onClose={() => {
                setModalOpen(false);
                setEditingCollection(null);
              }}
              onSave={async (col, opts) => {
                await onSaveCollection(col, opts);
                setModalOpen(false);
                setEditingCollection(null);
                setSelectedId(col.id);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
