import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { openDB } from "idb";
import Tabs from "./components/Tabs";
import Playlist from "./components/Playlist";
import CollectionsView from "./components/CollectionsView";
import FavoritesView from "./components/FavoritesView";
import SongInfo from "./components/SongInfo";
import SongEditModal from "./components/SongEditModal";
import Settings from "./components/Settings";
import FooterPlayer from "./components/FooterPlayer";
import MobileBottomNav from "./components/MobileBottomNav";
import ConfirmModal from "./components/ConfirmModal";
import { CheckIcon, CloseIcon, SparklesIcon, UploadIcon } from "./components/Icons";
import {
  COLLECTION_TYPES,
  GENRE_SUGGESTIONS,
  SURFACE_PRESETS,
  THEME_PRESETS,
  hexToThemeTokens,
} from "./themePresets";
import {
  isMp3File,
  parseReleaseDate,
  readId3Tags,
  splitMultiValues,
  writeBlobToFileHandle,
  writeId3TagsToMp3,
} from "./utils/id3";

const DEFAULT_FX = {
  themeId: "rose",
  customColor: "#F04D7C",
  surfaceId: "obsidian",
  bgEffect: "aurora",
  dockStyle: "floating",
  dockCoverStyle: "sleeve",
  vinylStyle: "classic",
  visualizerStyle: "bars",
  showTonearm: true,
  glowIntensity: 0.85,
};

function parseFileMeta(fileName) {
  const cleanName = (fileName || "").replace(/\.[^/.]+$/, "").trim();
  const dashIndex = cleanName.indexOf(" - ");
  if (dashIndex > 0 && dashIndex < cleanName.length - 3) {
    const artistPart = cleanName.slice(0, dashIndex).trim();
    const artists = splitMultiValues(artistPart, { splitComma: true });
    return {
      artists: artists.length ? artists : [artistPart],
      artist: artists.length ? artists.join(", ") : artistPart,
      title: cleanName.slice(dashIndex + 3).trim(),
    };
  }
  return {
    title: cleanName || "Không rõ",
    artists: [],
    artist: "Nghệ sĩ chưa rõ",
  };
}

function readAudioDuration(file) {
  return new Promise((resolve) => {
    const tempUrl = URL.createObjectURL(file);
    const audio = new Audio();
    const cleanup = (val) => {
      URL.revokeObjectURL(tempUrl);
      resolve(val);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => cleanup(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => cleanup(0);
    audio.src = tempUrl;
  });
}

async function getMusicDb() {
  return openDB("MusicDB", 2, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("songs")) {
        db.createObjectStore("songs", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("collections")) {
        db.createObjectStore("collections", { keyPath: "id" });
      }
    },
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState("playlist");
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [editingSong, setEditingSong] = useState(null);
  const [playlist, setPlaylist] = useState([]);
  const [collections, setCollections] = useState([]);
  const [currentSongIndex, setCurrentSongIndex] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState("all");
  const [playbackRate, setPlaybackRate] = useState(1);
  const [upNextIds, setUpNextIds] = useState([]);
  const [librarySearchQuery, setLibrarySearchQuery] = useState("");
  const [sleepRemainingSec, setSleepRemainingSec] = useState(null);
  const [globalDragging, setGlobalDragging] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator?.standalone === true
    );
  });
  const [confirmState, setConfirmState] = useState({
    open: false,
    title: "",
    message: "",
    items: [],
    confirmLabel: "Xác nhận",
    cancelLabel: "Hủy",
    danger: true,
    onConfirm: null,
  });

  const [likedIds, setLikedIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("sonotheca_liked_songs") || "[]");
    } catch {
      return [];
    }
  });
  const [artistProfiles, setArtistProfiles] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("sonotheca_artist_profiles") || "{}");
    } catch {
      return {};
    }
  });
  const [fxSettings, setFxSettings] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("sonotheca_fx") || "{}");
      return { ...DEFAULT_FX, ...raw };
    } catch {
      return DEFAULT_FX;
    }
  });
  const [toasts, setToasts] = useState([]);
  const [liveDuration, setLiveDuration] = useState(0);
  const [liveTime, setLiveTime] = useState(0);

  const fileInputRef = useRef(null);
  const urlMapRef = useRef(new Map());
  const analyserRef = useRef(null);
  const seekRef = useRef(null);
  const dragCounterRef = useRef(0);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((msg, type = "info") => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-2), { id, text: msg, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const openConfirm = useCallback((config) => {
    setConfirmState({
      open: true,
      title: config.title || "Xác nhận",
      message: config.message || "",
      items: config.items || [],
      confirmLabel: config.confirmLabel || "Xác nhận",
      cancelLabel: config.cancelLabel || "Hủy",
      danger: config.danger ?? true,
      onConfirm: config.onConfirm || null,
    });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState((prev) => ({ ...prev, open: false, onConfirm: null }));
  }, []);

  const updateFx = useCallback((patch) => {
    setFxSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Capture PWA install prompt (Android / Chrome / Edge)
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onInstalled = () => {
      setInstallPromptEvent(null);
      setIsStandalonePwa(true);
      showToast("Đã cài đặt Sonotheca thành ứng dụng trên thiết bị!", "success");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [showToast]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPromptEvent) return;
    installPromptEvent.prompt();
    const { outcome } = await installPromptEvent.userChoice;
    if (outcome === "accepted") {
      setInstallPromptEvent(null);
    }
  }, [installPromptEvent]);

  // Sleep timer ticker
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      setSleepRemainingSec(null);
      setIsPlaying(false);
      showToast("Đã hết giờ hẹn — tạm dừng phát nhạc");
      return;
    }
    const timer = setTimeout(() => {
      setSleepRemainingSec((s) => (s === null ? null : Math.max(0, s - 1)));
    }, 1000);
    return () => clearTimeout(timer);
  }, [sleepRemainingSec, showToast]);

  const handleSetSleepTimer = useCallback(
    (minutes) => {
      if (!minutes) {
        setSleepRemainingSec(null);
        showToast("Đã tắt hẹn giờ ngừng phát");
      } else {
        setSleepRemainingSec(minutes * 60);
        showToast(`Đã hẹn dừng nhạc sau ${minutes} phút`);
      }
    },
    [showToast]
  );

  // Persist & apply visual FX tokens + dark/light mode
  useEffect(() => {
    localStorage.setItem("sonotheca_fx", JSON.stringify(fxSettings));
    const root = document.documentElement;

    const theme =
      fxSettings.themeId === "custom"
        ? hexToThemeTokens(fxSettings.customColor)
        : THEME_PRESETS.find((t) => t.id === fxSettings.themeId) || THEME_PRESETS[0];

    const surface =
      SURFACE_PRESETS.find((s) => s.id === fxSettings.surfaceId) || SURFACE_PRESETS[0];

    root.dataset.mode = surface.mode || "dark";
    root.style.setProperty("--accent", theme.accent);
    root.style.setProperty("--accent-bright", theme.bright);
    root.style.setProperty("--accent-deep", theme.deep);
    root.style.setProperty("--accent-rgb", theme.rgb);
    root.style.setProperty("--accent-glow", `rgba(${theme.rgb}, 0.38)`);
    root.style.setProperty("--accent-soft", `rgba(${theme.rgb}, 0.14)`);

    root.style.setProperty("--bg-base", surface.base);
    root.style.setProperty("--bg-elevated", surface.elevated);
    root.style.setProperty("--bg-surface", surface.surface);
    root.style.setProperty("--orb-secondary-rgb", surface.orbSecondary);
    root.style.setProperty("--glow-intensity", String(fxSettings.glowIntensity));
  }, [fxSettings]);

  useEffect(() => {
    localStorage.setItem("sonotheca_liked_songs", JSON.stringify(likedIds));
  }, [likedIds]);

  const mapDbSongs = useCallback((allSongs) => {
    const activeIds = new Set(allSongs.map((s) => s.id));
    for (const [id, oldUrl] of urlMapRef.current.entries()) {
      if (!activeIds.has(id)) {
        URL.revokeObjectURL(oldUrl);
        urlMapRef.current.delete(id);
      }
    }

    return allSongs.map((song) => {
      let url = urlMapRef.current.get(song.id);
      if (!url) {
        url = URL.createObjectURL(song.file);
        urlMapRef.current.set(song.id, url);
      }
      const parsed = parseFileMeta(song.name);
      const normalizedDate = parseReleaseDate(
        song.metadata?.releaseDate || song.metadata?.year || ""
      );

      const rawArtists =
        song.metadata?.artists?.length > 0
          ? splitMultiValues(song.metadata.artists)
          : song.metadata?.artist &&
            song.metadata.artist !== "Unknown" &&
            song.metadata.artist !== "Nghệ sĩ chưa rõ"
          ? splitMultiValues(song.metadata.artist, { splitComma: true })
          : parsed.artists;

      const rawAlbums =
        song.metadata?.albums?.length > 0
          ? splitMultiValues(song.metadata.albums)
          : splitMultiValues(song.metadata?.album || "");

      const rawGenres =
        song.metadata?.genres?.length > 0
          ? splitMultiValues(song.metadata.genres)
          : splitMultiValues(song.metadata?.genre || "", { splitComma: true });

      return {
        id: song.id,
        name: song.name,
        addedAt: song.addedAt || 0,
        sortOrder: typeof song.sortOrder === "number" ? song.sortOrder : null,
        file: song.file,
        fileHandle: song.fileHandle || null,
        size: song.file?.size || 0,
        type: song.file?.type || "",
        url,
        metadata: {
          title:
            song.metadata?.title && song.metadata.title !== song.name
              ? song.metadata.title
              : parsed.title,
          artists: rawArtists,
          artist: rawArtists.length > 0 ? rawArtists.join(", ") : "Nghệ sĩ chưa rõ",
          albums: rawAlbums,
          album: rawAlbums.join(", "),
          releaseType: song.metadata?.releaseType || "",
          releaseDate: normalizedDate.iso,
          year: normalizedDate.year,
          genres: rawGenres,
          genre: rawGenres.join(", "),
          lyrics: song.metadata?.lyrics || "",
          picture: song.metadata?.picture || null,
          duration: song.metadata?.duration || 0,
        },
      };
    }).sort((a, b) => {
      const ao = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
      const bo = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return (a.addedAt || 0) - (b.addedAt || 0);
    });
  }, []);

  // Initialize DB & restore playlist + collections
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const db = await getMusicDb();
        const [allSongs, allCollections] = await Promise.all([
          db.getAll("songs"),
          db.getAll("collections"),
        ]);
        if (!mounted) return;
        if (allSongs.length > 0) {
          const restored = mapDbSongs(allSongs);
          setPlaylist(restored);
          setCurrentSongIndex(0);
        }
        if (allCollections.length > 0) {
          setCollections(
            allCollections.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          );
        }
      } catch (err) {
        console.error("Failed to load MusicDB:", err);
      }
    })();

    const mapRef = urlMapRef.current;
    return () => {
      mounted = false;
      for (const url of mapRef.values()) URL.revokeObjectURL(url);
      mapRef.clear();
    };
  }, [mapDbSongs]);

  // Dynamic quick-pick suggestions aggregated across ALL multi-artists, multi-albums & multi-genres
  const suggestions = useMemo(() => {
    const artistSet = new Set();
    const albumSet = new Set();
    const genreSet = new Set(GENRE_SUGGESTIONS);

    for (const s of playlist) {
      for (const a of s.metadata?.artists || []) {
        if (a && a !== "Nghệ sĩ chưa rõ") artistSet.add(a);
      }
      for (const alb of s.metadata?.albums || []) {
        if (alb) albumSet.add(alb);
      }
      for (const g of s.metadata?.genres || []) {
        if (g) genreSet.add(g);
      }
    }
    for (const c of collections) {
      for (const a of splitMultiValues(c.artist, { splitComma: true })) {
        artistSet.add(a);
      }
      if (c.type !== "playlist" && c.name?.trim()) albumSet.add(c.name.trim());
    }

    return {
      artists: [...artistSet].sort((a, b) => a.localeCompare(b, "vi")),
      albums: [...albumSet].sort((a, b) => a.localeCompare(b, "vi")),
      genres: [...genreSet],
    };
  }, [playlist, collections]);

  const handleAddEntries = useCallback(
    async (entries) => {
      let valid = (entries || []).filter(
        ({ file }) =>
          file &&
          (file.type.startsWith("audio/") ||
            /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(file.name))
      );

      if (valid.length === 0) {
        showToast("Vui lòng chọn tệp âm thanh hợp lệ (MP3, WAV, FLAC, M4A...)");
        return;
      }

      if (valid.length > 15) {
        showToast("Chỉ tải tối đa 15 bài mỗi lần. Đang thêm 15 bài đầu tiên.");
        valid = valid.slice(0, 15);
      }

      const db = await getMusicDb();
      const baseTime = Date.now();

      for (let i = 0; i < valid.length; i++) {
        const { file, fileHandle } = valid[i];
        const parsed = parseFileMeta(file.name);
        const [duration, id3] = await Promise.all([
          readAudioDuration(file),
          isMp3File(file) ? readId3Tags(file) : Promise.resolve({}),
        ]);
        const normalizedDate = parseReleaseDate(id3.releaseDate || id3.year || "");
        const artists = id3.artists?.length ? id3.artists : parsed.artists;
        const albums = id3.albums?.length ? id3.albums : [];
        const genres = id3.genres?.length ? id3.genres : [];

        await db.put("songs", {
          id: crypto.randomUUID(),
          name: file.name,
          addedAt: baseTime + i,
          file,
          fileHandle: fileHandle || null,
          metadata: {
            title: id3.title || parsed.title,
            artists,
            artist: artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ",
            albums,
            album: albums.join(", "),
            releaseType: id3.releaseType || "",
            releaseDate: normalizedDate.iso,
            year: normalizedDate.year,
            genres,
            genre: genres.join(", "),
            lyrics: id3.lyrics || "",
            picture: id3.picture || null,
            duration,
          },
        });
      }

      const allSongs = await db.getAll("songs");
      const updated = mapDbSongs(allSongs);
      setPlaylist(updated);

      setCurrentSongIndex((prev) => (prev === null && updated.length > 0 ? 0 : prev));
      showToast(`Đã thêm ${valid.length} bài hát vào thư viện`);
    },
    [mapDbSongs, showToast]
  );

  const handleTriggerUpload = useCallback(async () => {
    if (typeof window.showOpenFilePicker === "function") {
      try {
        const handles = await window.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: "Tệp âm thanh (MP3, WAV, FLAC, M4A, OGG)",
              accept: {
                "audio/*": [".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac", ".webm"],
              },
            },
          ],
        });
        const entries = await Promise.all(
          handles.map(async (handle) => ({
            file: await handle.getFile(),
            fileHandle: handle,
          }))
        );
        await handleAddEntries(entries);
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    fileInputRef.current?.click();
  }, [handleAddEntries]);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await handleAddEntries(files.map((file) => ({ file, fileHandle: null })));
  };

  const handleDropDataTransfer = useCallback(
    async (dataTransfer) => {
      const items = Array.from(dataTransfer?.items || []);
      if (items.length > 0 && typeof items[0].getAsFileSystemHandle === "function") {
        try {
          const entries = [];
          for (const item of items) {
            if (item.kind !== "file") continue;
            const handle = await item.getAsFileSystemHandle();
            if (handle && handle.kind === "file") {
              entries.push({ file: await handle.getFile(), fileHandle: handle });
            }
          }
          if (entries.length > 0) {
            await handleAddEntries(entries);
            return;
          }
        } catch {
          // Fallback to FileList
        }
      }
      const files = Array.from(dataTransfer?.files || []);
      await handleAddEntries(files.map((file) => ({ file, fileHandle: null })));
    },
    [handleAddEntries]
  );

  // Invisible full-window drag & drop (no cluttered dropzone banner on screen!)
  useEffect(() => {
    const onDragEnter = (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setGlobalDragging(true);
    };
    const onDragOver = (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
    };
    const onDragLeave = (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) setGlobalDragging(false);
    };
    const onDrop = (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      dragCounterRef.current = 0;
      setGlobalDragging(false);
      handleDropDataTransfer(e.dataTransfer);
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [handleDropDataTransfer]);

  // Edit song metadata (supporting multiple artists, multiple albums, multiple genres)
  const handleSaveSongMetadata = useCallback(
    async (songId, newMeta, { linkIfMissing = false, silent = false } = {}) => {
      const db = await getMusicDb();
      const record = await db.get("songs", songId);
      if (!record) return { ok: false, savedToOriginal: false };

      let fileHandle = record.fileHandle || null;
      let updatedFile = record.file;
      const mp3 = isMp3File(record.file || record.name);

      const artists =
        newMeta.artists !== undefined
          ? splitMultiValues(newMeta.artists)
          : newMeta.artist !== undefined
          ? splitMultiValues(newMeta.artist, { splitComma: true })
          : record.metadata?.artists || splitMultiValues(record.metadata?.artist || "");

      const albums =
        newMeta.albums !== undefined
          ? splitMultiValues(newMeta.albums)
          : newMeta.album !== undefined
          ? splitMultiValues(newMeta.album)
          : record.metadata?.albums || splitMultiValues(record.metadata?.album || "");

      const genres =
        newMeta.genres !== undefined
          ? splitMultiValues(newMeta.genres)
          : newMeta.genre !== undefined
          ? splitMultiValues(newMeta.genre, { splitComma: true })
          : record.metadata?.genres || splitMultiValues(record.metadata?.genre || "");

      const parsedDate = parseReleaseDate(
        newMeta.releaseDate !== undefined
          ? newMeta.releaseDate
          : record.metadata?.releaseDate || record.metadata?.year || ""
      );

      const mergedMeta = {
        ...record.metadata,
        ...newMeta,
        artists,
        artist: artists.length > 0 ? artists.join(", ") : "Nghệ sĩ chưa rõ",
        albums,
        album: albums.join(", "),
        genres,
        genre: genres.join(", "),
        releaseDate: parsedDate.iso,
        year: parsedDate.year,
      };

      if (mp3 && record.file) {
        updatedFile = await writeId3TagsToMp3(record.file, mergedMeta);
      }

      if (!fileHandle && linkIfMissing && typeof window.showSaveFilePicker === "function") {
        try {
          fileHandle = await window.showSaveFilePicker({
            suggestedName: record.name,
            types: [{ description: "Tệp MP3", accept: { "audio/mpeg": [".mp3"] } }],
          });
        } catch (err) {
          if (err?.name === "AbortError") {
            return { ok: false, savedToOriginal: false, cancelled: true };
          }
        }
      }

      let savedToOriginal = false;
      let writeReason = "";

      if (mp3 && fileHandle) {
        const res = await writeBlobToFileHandle(fileHandle, updatedFile);
        savedToOriginal = res.ok;
        writeReason = res.reason || "";
      }

      await db.put("songs", {
        ...record,
        file: updatedFile,
        fileHandle,
        metadata: mergedMeta,
      });

      setPlaylist((prev) =>
        prev.map((song) =>
          song.id === songId
            ? {
                ...song,
                file: updatedFile,
                fileHandle,
                size: updatedFile?.size || song.size,
                metadata: { ...song.metadata, ...mergedMeta },
              }
            : song
        )
      );

      if (!silent) {
        if (savedToOriginal) {
          showToast("Đã lưu thông tin & ghi trực tiếp vào tệp .mp3 gốc!");
        } else if (!mp3) {
          showToast("Đã lưu thông tin vào thư viện.");
        } else if (writeReason === "permission-denied") {
          showToast("Đã lưu trong ứng dụng. Hãy cấp quyền ghi tệp để cập nhật tệp .mp3 gốc.");
        } else {
          showToast("Đã cập nhật thẻ ID3 trong thư viện.");
        }
      }

      return { ok: true, savedToOriginal, updatedFile };
    },
    [showToast]
  );

  const handleDownloadTaggedMp3 = useCallback(
    async (songId) => {
      const song = playlist.find((s) => s.id === songId);
      if (!song) return;
      const blob = isMp3File(song.file || song.name)
        ? await writeId3TagsToMp3(song.file, song.metadata)
        : song.file;
      const a = document.createElement("a");
      const dlUrl = URL.createObjectURL(blob);
      a.href = dlUrl;
      a.download = song.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
      showToast(`Đã xuất tệp "${song.name}" kèm thông tin mới`);
    },
    [playlist, showToast]
  );

  // Collections CRUD — keeps collection cover art independent by default!
  const handleSaveCollection = useCallback(
    async (collection, { syncToSongs = false, applyCoverToMissingSongs = false } = {}) => {
      const db = await getMusicDb();
      await db.put("collections", collection);
      const allCols = await db.getAll("collections");
      setCollections(allCols.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));

      if ((syncToSongs || applyCoverToMissingSongs) && collection.songIds?.length > 0) {
        const typeLabel =
          COLLECTION_TYPES.find((c) => c.id === collection.type)?.label || "Album";
        for (const sid of collection.songIds) {
          const existingSong = playlist.find((s) => s.id === sid);
          const patch = {};
          if (syncToSongs && collection.type !== "playlist") {
            patch.albums = [
              ...new Set([...(existingSong?.metadata?.albums || []), collection.name]),
            ];
            patch.releaseType = typeLabel;
            if (collection.releaseDate) patch.releaseDate = collection.releaseDate;
            if (collection.artist) {
              const colArtists = splitMultiValues(collection.artist, { splitComma: true });
              patch.artists = [
                ...new Set([...(existingSong?.metadata?.artists || []), ...colArtists]),
              ];
            }
          }
          if (applyCoverToMissingSongs && collection.cover && !existingSong?.metadata?.picture) {
            patch.picture = collection.cover;
          }
          if (Object.keys(patch).length > 0) {
            await handleSaveSongMetadata(sid, patch, { silent: true });
          }
        }
      }

      const label = COLLECTION_TYPES.find((c) => c.id === collection.type)?.label || "Bộ sưu tập";
      showToast(`Đã lưu ${label} "${collection.name}"`, "success");
    },
    [playlist, handleSaveSongMetadata, showToast]
  );

  const handleRequestDeleteCollection = useCallback(
    (collectionOrId, onDeleted) => {
      const target =
        typeof collectionOrId === "string"
          ? collections.find((c) => c.id === collectionOrId)
          : collectionOrId;
      if (!target) return;
      const typeLabel =
        COLLECTION_TYPES.find((c) => c.id === target.type)?.label || "Album";

      openConfirm({
        title: `Xóa ${typeLabel} "${target.name}"?`,
        message:
          target.type !== "playlist"
            ? `${typeLabel} này sẽ bị xóa khỏi Bộ sưu tập và gỡ khỏi thẻ Album của các bài hát liên quan. Các bài hát gốc trong Thư viện vẫn được giữ nguyên.`
            : "Playlist sẽ bị gỡ khỏi Sonotheca. Các bài hát gốc trong Thư viện vẫn được giữ nguyên.",
        confirmLabel: `Xóa ${typeLabel}`,
        danger: true,
        onConfirm: async () => {
          const db = await getMusicDb();
          if (!target.isVirtual && target.id) {
            await db.delete("collections", target.id);
            setCollections((prev) => prev.filter((c) => c.id !== target.id));
          }

          // For Albums/EPs/Singles/Mixtapes, also remove this album name from matching songs so it doesn't resurrect as a virtual album
          if (target.type !== "playlist" && target.name) {
            const targetKey = target.name.trim().toLowerCase();
            const affected = playlist.filter((s) =>
              (s.metadata?.albums || []).some((a) => a.trim().toLowerCase() === targetKey)
            );
            for (const s of affected) {
              const nextAlbums = (s.metadata?.albums || []).filter(
                (a) => a.trim().toLowerCase() !== targetKey
              );
              await handleSaveSongMetadata(s.id, { albums: nextAlbums }, { silent: true });
            }
          }

          closeConfirm();
          onDeleted?.();
          showToast(`Đã xóa ${typeLabel} "${target.name}"`);
        },
      });
    },
    [collections, playlist, handleSaveSongMetadata, openConfirm, closeConfirm, showToast]
  );

  // Persist likedIds & artistProfiles
  useEffect(() => {
    try {
      localStorage.setItem("sonotheca_artist_profiles", JSON.stringify(artistProfiles));
    } catch {
      // ignore storage quota
    }
  }, [artistProfiles]);

  // Save artist profile + batch update & write ID3v2.3 directly to every affected song file!
  const handleSaveArtistInfo = useCallback(
    async (oldArtistName, { newName, avatar, bio, syncGenres = [], applyAvatarToMissingCovers = false }) => {
      const cleanedNew = String(newName || "").trim();
      if (!cleanedNew) return;
      const oldKey = String(oldArtistName || "").trim().toLowerCase();
      const newKey = cleanedNew.toLowerCase();
      const isUnknownBucket = oldArtistName === "Nghệ sĩ chưa rõ";

      // 1. Update persisted artist profile
      setArtistProfiles((prev) => {
        const next = { ...prev };
        if (oldKey && oldKey !== newKey) delete next[oldKey];
        next[newKey] = {
          name: cleanedNew,
          avatar: avatar || null,
          bio: bio || "",
          genres: syncGenres || [],
        };
        return next;
      });

      // 2. Find ALL matching songs (preserving co-artists on multi-artist tracks!)
      const affectedSongs = playlist.filter((song) => {
        const list = (song.metadata?.artists || []).filter(
          (a) => a && a !== "Nghệ sĩ chưa rõ"
        );
        if (isUnknownBucket) return list.length === 0;
        return list.some((a) => a.trim().toLowerCase() === oldKey);
      });

      let savedToDiskCount = 0;
      for (const song of affectedSongs) {
        const curArtists = (song.metadata?.artists || []).filter(
          (a) => a && a !== "Nghệ sĩ chưa rõ"
        );
        const nextArtists = isUnknownBucket
          ? [cleanedNew]
          : [
              ...new Set(
                curArtists.map((a) =>
                  a.trim().toLowerCase() === oldKey ? cleanedNew : a
                )
              ),
            ];

        const patch = { artists: nextArtists };
        if (syncGenres && syncGenres.length > 0) {
          patch.genres = [
            ...new Set([...(song.metadata?.genres || []), ...syncGenres]),
          ];
        }
        if (applyAvatarToMissingCovers && avatar && !song.metadata?.picture) {
          patch.picture = avatar;
        }

        const res = await handleSaveSongMetadata(song.id, patch, { silent: true });
        if (res?.savedToOriginal) savedToDiskCount += 1;
      }

      // 3. Also update matching collection artist fields if renamed
      if (!isUnknownBucket && oldKey !== newKey) {
        const db = await getMusicDb();
        const updatedCols = [];
        for (const col of collections) {
          const colArtists = splitMultiValues(col.artist, { splitComma: true });
          if (colArtists.some((a) => a.trim().toLowerCase() === oldKey)) {
            const nextColArtists = [
              ...new Set(
                colArtists.map((a) =>
                  a.trim().toLowerCase() === oldKey ? cleanedNew : a
                )
              ),
            ];
            const nextCol = { ...col, artist: nextColArtists.join(", ") };
            await db.put("collections", nextCol);
            updatedCols.push(nextCol);
          } else {
            updatedCols.push(col);
          }
        }
        setCollections(updatedCols);
      }

      if (savedToDiskCount > 0) {
        showToast(
          `Đã lưu ca sĩ "${cleanedNew}" cho ${affectedSongs.length} bài hát (ghi trực tiếp ${savedToDiskCount} tệp .mp3 gốc)!`,
          "success"
        );
      } else {
        showToast(
          `Đã cập nhật ca sĩ "${cleanedNew}" & thẻ ID3 cho ${affectedSongs.length} bài hát!`,
          "success"
        );
      }
    },
    [playlist, collections, handleSaveSongMetadata, showToast]
  );

  // Reorder tracks inside an Album / Playlist (persists custom order; promotes virtual albums automatically)
  const handleReorderCollectionSongs = useCallback(
    async (collectionObj, newSongIds) => {
      if (!collectionObj || !Array.isArray(newSongIds)) return null;
      const db = await getMusicDb();
      let updated;
      if (collectionObj.isVirtual) {
        updated = {
          id: crypto.randomUUID(),
          name: collectionObj.name,
          type: collectionObj.type || "album",
          artist: collectionObj.artist || "",
          releaseDate: collectionObj.releaseDate || "",
          description: "",
          cover: collectionObj.cover || null,
          songIds: newSongIds,
          createdAt: Date.now(),
        };
      } else {
        updated = { ...collectionObj, songIds: newSongIds };
      }
      await db.put("collections", updated);
      const allCols = await db.getAll("collections");
      setCollections(allCols.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
      return updated.id;
    },
    []
  );

  // Reorder songs in the main Library (persists sortOrder in IndexedDB without interrupting playback!)
  const handleReorderPlaylist = useCallback(
    async (sourceId, targetId) => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      const fromIdx = playlist.findIndex((s) => s.id === sourceId);
      const toIdx = playlist.findIndex((s) => s.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return;

      const playingId = currentSongIndex !== null ? playlist[currentSongIndex]?.id : null;
      const nextList = [...playlist];
      const [moved] = nextList.splice(fromIdx, 1);
      nextList.splice(toIdx, 0, moved);

      const withOrder = nextList.map((s, idx) => ({ ...s, sortOrder: idx }));
      setPlaylist(withOrder);

      if (playingId) {
        const nextPlayingIdx = withOrder.findIndex((s) => s.id === playingId);
        if (nextPlayingIdx !== -1) setCurrentSongIndex(nextPlayingIdx);
      }

      try {
        const db = await getMusicDb();
        await Promise.all(
          withOrder.map(async (s, idx) => {
            const rec = await db.get("songs", s.id);
            if (rec) await db.put("songs", { ...rec, sortOrder: idx });
          })
        );
      } catch (err) {
        console.warn("Failed to persist custom song order:", err);
      }
    },
    [playlist, currentSongIndex]
  );

  const handleAddSongsToCollection = useCallback(
    async (collectionId, songIdsToAdd) => {
      const target = collections.find((c) => c.id === collectionId);
      if (!target || !songIdsToAdd?.length) return;
      const mergedIds = [...new Set([...(target.songIds || []), ...songIdsToAdd])];
      const updated = { ...target, songIds: mergedIds };
      const db = await getMusicDb();
      await db.put("collections", updated);
      setCollections((prev) => prev.map((c) => (c.id === collectionId ? updated : c)));
      showToast(`Đã thêm ${songIdsToAdd.length} bài vào "${target.name}"`);
    },
    [collections, showToast]
  );

  const handleRemoveSongsFromCollection = useCallback(
    async (collectionId, songIdsToRemove) => {
      const target = collections.find((c) => c.id === collectionId);
      if (!target || !songIdsToRemove?.length) return;
      const removeSet = new Set(songIdsToRemove);
      const updated = {
        ...target,
        songIds: (target.songIds || []).filter((id) => !removeSet.has(id)),
      };
      const db = await getMusicDb();
      await db.put("collections", updated);
      setCollections((prev) => prev.map((c) => (c.id === collectionId ? updated : c)));
      showToast(`Đã gỡ ${songIdsToRemove.length} bài khỏi "${target.name}"`);
    },
    [collections, showToast]
  );

  // Execute deleting 1 or multiple songs
  const executeDeleteSongs = useCallback(
    async (songIds) => {
      const idSet = new Set(songIds || []);
      if (idSet.size === 0) return;

      const currentId = currentSongIndex !== null ? playlist[currentSongIndex]?.id : null;
      const db = await getMusicDb();
      for (const id of idSet) {
        await db.delete("songs", id);
      }

      const allCols = await db.getAll("collections");
      const cleanedCols = [];
      for (const col of allCols) {
        const nextIds = (col.songIds || []).filter((id) => !idSet.has(id));
        const nextCol =
          nextIds.length !== (col.songIds || []).length ? { ...col, songIds: nextIds } : col;
        if (nextCol !== col) await db.put("collections", nextCol);
        cleanedCols.push(nextCol);
      }
      setCollections(cleanedCols.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));

      const allSongs = await db.getAll("songs");
      const updated = mapDbSongs(allSongs);
      setPlaylist(updated);
      setLikedIds((prev) => prev.filter((id) => !idSet.has(id)));
      setUpNextIds((prev) => prev.filter((id) => !idSet.has(id)));

      if (updated.length === 0) {
        setCurrentSongIndex(null);
        setIsPlaying(false);
      } else if (currentId) {
        const nextIdx = updated.findIndex((s) => s.id === currentId);
        if (nextIdx !== -1) {
          setCurrentSongIndex(nextIdx);
        } else {
          setCurrentSongIndex(Math.min(currentSongIndex ?? 0, updated.length - 1));
        }
      }

      showToast(
        idSet.size === 1
          ? "Đã xóa 1 bài hát khỏi thư viện"
          : `Đã xóa ${idSet.size} bài hát đã chọn`
      );
    },
    [currentSongIndex, playlist, mapDbSongs, showToast]
  );

  // Internal modal-backed delete request for 1 or multiple songs
  const handleRequestDeleteSongs = useCallback(
    (songIds, onDone) => {
      const ids = [...new Set(songIds || [])];
      if (ids.length === 0) return;
      const targets = ids
        .map((id) => playlist.find((s) => s.id === id))
        .filter(Boolean);
      const previewNames = targets.map(
        (s) => s.metadata?.title || s.name.replace(/\.[^/.]+$/, "")
      );

      openConfirm({
        title:
          ids.length === 1
            ? "Xóa bài hát khỏi thư viện?"
            : `Xóa ${ids.length} bài hát đã chọn?`,
        message:
          ids.length === 1
            ? "Bài hát sẽ bị gỡ khỏi Sonotheca và các bộ sưu tập (tệp gốc trên ổ đĩa máy tính không bị xóa)."
            : "Các bài hát đã chọn sẽ bị gỡ khỏi Sonotheca và mọi bộ sưu tập (tệp gốc trên máy tính không bị xóa).",
        items: previewNames,
        confirmLabel: ids.length === 1 ? "Xóa bài hát" : `Xóa ${ids.length} bài`,
        danger: true,
        onConfirm: async () => {
          await executeDeleteSongs(ids);
          closeConfirm();
          onDone?.();
        },
      });
    },
    [playlist, openConfirm, executeDeleteSongs, closeConfirm]
  );

  // Internal modal-backed delete ALL
  const handleRequestClearPlaylist = useCallback(
    (onDone) => {
      if (playlist.length === 0) return;
      openConfirm({
        title: `Xóa toàn bộ ${playlist.length} bài hát?`,
        message:
          "Toàn bộ danh sách nhạc lưu trong trình duyệt sẽ được dọn sạch. Thao tác này không thể hoàn tác.",
        confirmLabel: `Xóa tất cả (${playlist.length})`,
        danger: true,
        onConfirm: async () => {
          const db = await getMusicDb();
          await db.clear("songs");
          for (const url of urlMapRef.current.values()) URL.revokeObjectURL(url);
          urlMapRef.current.clear();
          setPlaylist([]);
          setCurrentSongIndex(null);
          setIsPlaying(false);
          setLikedIds([]);
          setUpNextIds([]);
          closeConfirm();
          onDone?.();
          showToast("Đã xóa toàn bộ thư viện nhạc");
        },
      });
    },
    [playlist.length, openConfirm, closeConfirm, showToast]
  );

  // Up-Next Queue Management
  const handleQueuePlayNext = useCallback(
    (songId) => {
      const target = playlist.find((s) => s.id === songId);
      if (!target) return;
      setUpNextIds((prev) => [songId, ...prev.filter((id) => id !== songId)]);
      const name = target.metadata?.title || target.name.replace(/\.[^/.]+$/, "");
      showToast(`Sẽ phát tiếp theo: "${name}"`);
    },
    [playlist, showToast]
  );

  const upNextSongs = useMemo(
    () => upNextIds.map((id) => playlist.find((s) => s.id === id)).filter(Boolean),
    [upNextIds, playlist]
  );

  const handlePlayQueuedSong = useCallback(
    (queueIdx) => {
      const targetId = upNextIds[queueIdx];
      if (!targetId) return;
      const idx = playlist.findIndex((s) => s.id === targetId);
      setUpNextIds((prev) => prev.filter((_, i) => i !== queueIdx));
      if (idx !== -1) setCurrentSongIndex(idx);
    },
    [upNextIds, playlist]
  );

  const handlePlaySong = (index) => {
    setCurrentSongIndex(index);
  };

  const nextSong = useCallback(
    (isAutoEnd = false) => {
      if (playlist.length === 0) return;
      // Play queued tracks first!
      if (upNextIds.length > 0) {
        const [nextId, ...rest] = upNextIds;
        const idx = playlist.findIndex((s) => s.id === nextId);
        setUpNextIds(rest);
        if (idx !== -1) {
          setCurrentSongIndex(idx);
          return;
        }
      }

      if (isAutoEnd && repeatMode === "off" && !shuffle && currentSongIndex === playlist.length - 1) {
        setIsPlaying(false);
        return;
      }
      if (shuffle && playlist.length > 1) {
        let randIndex = currentSongIndex;
        while (randIndex === currentSongIndex) {
          randIndex = Math.floor(Math.random() * playlist.length);
        }
        setCurrentSongIndex(randIndex);
        return;
      }
      setCurrentSongIndex((prev) => ((prev ?? -1) + 1) % playlist.length);
    },
    [playlist, upNextIds, repeatMode, shuffle, currentSongIndex]
  );

  const prevSong = useCallback(() => {
    if (playlist.length === 0) return;
    if (shuffle && playlist.length > 1) {
      let randIndex = currentSongIndex;
      while (randIndex === currentSongIndex) {
        randIndex = Math.floor(Math.random() * playlist.length);
      }
      setCurrentSongIndex(randIndex);
      return;
    }
    setCurrentSongIndex((prev) => ((prev ?? 0) - 1 + playlist.length) % playlist.length);
  }, [playlist.length, shuffle, currentSongIndex]);

  const toggleLike = useCallback((songId) => {
    if (!songId) return;
    setLikedIds((prev) =>
      prev.includes(songId) ? prev.filter((id) => id !== songId) : [...prev, songId]
    );
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
  }, []);

  const handleTimeSync = useCallback((time, dur) => {
    setLiveTime(time);
    setLiveDuration(dur);
  }, []);

  const handleJumpFilterLibrary = useCallback((keyword) => {
    setLibrarySearchQuery(keyword);
    setActiveTab("playlist");
  }, []);

  const currentSong = currentSongIndex !== null ? playlist[currentSongIndex] : null;
  const isCurrentLiked = currentSong ? likedIds.includes(currentSong.id) : false;
  const nextAutoSong =
    playlist.length > 1 && currentSongIndex !== null
      ? playlist[(currentSongIndex + 1) % playlist.length]
      : null;
  const nextUpTitle =
    upNextSongs[0]?.metadata?.title ||
    upNextSongs[0]?.name?.replace(/\.[^/.]+$/, "") ||
    nextAutoSong?.metadata?.title ||
    nextAutoSong?.name?.replace(/\.[^/.]+$/, "") ||
    "";

  return (
    <div className="app-shell">
      <div
        className={`ambient-backdrop ambient-backdrop--${fxSettings.bgEffect} ${
          isPlaying ? "ambient-backdrop--playing" : ""
        }`}
        aria-hidden="true"
      >
        <div className="ambient-orb ambient-orb--top" />
        <div className="ambient-orb ambient-orb--bottom" />
        <div className="ambient-orb ambient-orb--mid" />
        {fxSettings.bgEffect === "grid" && <div className="ambient-grid" />}
      </div>

      {/* Invisible Global Drag Overlay (only visible while actively dragging audio files) */}
      {globalDragging && (
        <div className="global-drag-overlay">
          <div className="global-drag-card">
            <div className="dropzone__icon" style={{ width: 62, height: 62, borderRadius: 20 }}>
              <UploadIcon size={28} />
            </div>
            <h2 style={{ fontSize: "20px", fontWeight: 800 }}>Thả tệp âm thanh vào Sonotheca</h2>
            <p style={{ fontSize: "13.5px", opacity: 0.78 }}>
              Hỗ trợ MP3, WAV, FLAC, M4A, OGG
            </p>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        onChange={handleFileChange}
        style={{ display: "none" }}
      />

      <Tabs
        activeTab={nowPlayingOpen ? "" : activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setNowPlayingOpen(false);
        }}
        songCount={playlist.length}
        collectionCount={collections.length}
        likedCount={likedIds.length}
        onTriggerUpload={handleTriggerUpload}
      />

      {/* 100% Internal Toast Notification Stack */}
      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-card toast-card--${t.type}`}>
              <span className="toast-card__icon">
                {t.type === "success" ? <CheckIcon size={14} /> : <SparklesIcon size={14} />}
              </span>
              <span className="toast-card__text">{t.text}</span>
              <button
                type="button"
                className="toast-card__close"
                onClick={() => dismissToast(t.id)}
                aria-label="Đóng thông báo"
              >
                <CloseIcon size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <main className="app-main">
        {nowPlayingOpen ? (
          /* Dedicated Full-Screen Now Playing Page (NOT a modal, NOT a tab!) */
          <SongInfo
            onBack={() => setNowPlayingOpen(false)}
            songInfo={currentSong}
            isPlaying={isPlaying}
            currentTime={liveTime}
            duration={liveDuration}
            isLiked={isCurrentLiked}
            onToggleLike={() => currentSong && toggleLike(currentSong.id)}
            onFilterByTag={(kw) => {
              setNowPlayingOpen(false);
              handleJumpFilterLibrary(kw);
            }}
            onEditSong={(song) => setEditingSong(song)}
            onSeekTo={(sec) => seekRef.current?.(sec)}
            analyserRef={analyserRef}
            vinylStyle={fxSettings.vinylStyle}
            visualizerStyle={fxSettings.visualizerStyle}
            showTonearm={fxSettings.showTonearm}
          />
        ) : (
          <>
            {activeTab === "playlist" && (
              <Playlist
                playlist={playlist}
                collections={collections}
                suggestions={suggestions}
                searchQuery={librarySearchQuery}
                setSearchQuery={setLibrarySearchQuery}
                handlePlaySong={handlePlaySong}
                onQueuePlayNext={handleQueuePlayNext}
                onEditSong={(song) => setEditingSong(song)}
                onReorderPlaylist={handleReorderPlaylist}
                onRequestDeleteSongs={handleRequestDeleteSongs}
                onRequestClearPlaylist={handleRequestClearPlaylist}
                onSaveCollection={handleSaveCollection}
                onAddSongsToCollection={handleAddSongsToCollection}
                onTriggerUpload={handleTriggerUpload}
                currentSongIndex={currentSongIndex}
                isPlaying={isPlaying}
                likedIds={likedIds}
                toggleLike={toggleLike}
              />
            )}

            {activeTab === "collections" && (
              <CollectionsView
                playlist={playlist}
                collections={collections}
                artistProfiles={artistProfiles}
                suggestions={suggestions}
                currentSongIndex={currentSongIndex}
                isPlaying={isPlaying}
                likedIds={likedIds}
                toggleLike={toggleLike}
                onPlaySong={handlePlaySong}
                onPlayShuffleSong={(idx) => {
                  setShuffle(true);
                  setCurrentSongIndex(idx);
                }}
                onEditSong={(song) => setEditingSong(song)}
                onSaveArtistInfo={handleSaveArtistInfo}
                onSaveCollection={handleSaveCollection}
                onDeleteCollection={handleRequestDeleteCollection}
                onRemoveSongsFromCollection={handleRemoveSongsFromCollection}
                onReorderCollectionSongs={handleReorderCollectionSongs}
              />
            )}

            {activeTab === "favorites" && (
              <FavoritesView
                playlist={playlist}
                likedIds={likedIds}
                currentSongIndex={currentSongIndex}
                isPlaying={isPlaying}
                onPlaySong={handlePlaySong}
                onPlayShuffleSong={(idx) => {
                  setShuffle(true);
                  setCurrentSongIndex(idx);
                }}
                toggleLike={toggleLike}
                onEditSong={(song) => setEditingSong(song)}
                onGoToLibrary={() => setActiveTab("playlist")}
              />
            )}

            {activeTab === "settings" && (
              <Settings
                fxSettings={fxSettings}
                updateFx={updateFx}
                resetFx={() => setFxSettings(DEFAULT_FX)}
                playbackRate={playbackRate}
                setPlaybackRate={setPlaybackRate}
                sleepRemainingSec={sleepRemainingSec}
                onSetSleepTimer={handleSetSleepTimer}
                canInstallPwa={Boolean(installPromptEvent)}
                isStandalonePwa={isStandalonePwa}
                onInstallPwa={handleInstallPwa}
                songCount={playlist.length}
                totalBytes={playlist.reduce((sum, s) => sum + (s.size || 0), 0)}
                onClearPlaylist={() => handleRequestClearPlaylist()}
              />
            )}
          </>
        )}
      </main>

      {/* Reusable Song Metadata & Lyrics Editor Modal (works from Playlist, Album, Favorites & Now Playing!) */}
      <SongEditModal
        song={editingSong}
        suggestions={suggestions}
        currentTime={liveTime}
        onSaveMetadata={handleSaveSongMetadata}
        onDownloadTagged={handleDownloadTaggedMp3}
        onClose={() => setEditingSong(null)}
      />

      <FooterPlayer
        currentSong={currentSong}
        nextSong={nextSong}
        prevSong={prevSong}
        isPlaying={isPlaying}
        setIsPlaying={setIsPlaying}
        shuffle={shuffle}
        setShuffle={setShuffle}
        repeatMode={repeatMode}
        cycleRepeatMode={cycleRepeatMode}
        playbackRate={playbackRate}
        isLiked={isCurrentLiked}
        onToggleLike={() => currentSong && toggleLike(currentSong.id)}
        onOpenNowPlaying={() => currentSong && setNowPlayingOpen((o) => !o)}
        isNowPlayingOpen={nowPlayingOpen}
        onEditCurrentSong={(song) => setEditingSong(song)}
        nextUpTitle={nextUpTitle}
        onTimeSync={handleTimeSync}
        seekRef={seekRef}
        analyserRef={analyserRef}
        dockStyle={fxSettings.dockStyle}
        dockCoverStyle={fxSettings.dockCoverStyle}
        vinylStyle={fxSettings.vinylStyle}
        showTonearm={fxSettings.showTonearm}
        upNextSongs={upNextSongs}
        onPlayQueuedSong={handlePlayQueuedSong}
        onRemoveFromQueue={(idx) =>
          setUpNextIds((prev) => prev.filter((_, i) => i !== idx))
        }
        onClearQueue={() => {
          setUpNextIds([]);
          showToast("Đã xóa danh sách phát tiếp theo");
        }}
        sleepRemainingSec={sleepRemainingSec}
        onCancelSleepTimer={() => handleSetSleepTimer(0)}
      />

      {/* Native Thumb-Zone Mobile Bottom Navigation (4 Tabs: Library, Collections, Favorites, Settings) */}
      <MobileBottomNav
        activeTab={nowPlayingOpen ? "" : activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setNowPlayingOpen(false);
        }}
        songCount={playlist.length}
        collectionCount={collections.length}
        likedCount={likedIds.length}
      />

      {/* 100% Internal Glassmorphic Confirm Modal */}
      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        items={confirmState.items}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel={confirmState.cancelLabel}
        danger={confirmState.danger}
        onConfirm={() => confirmState.onConfirm?.()}
        onCancel={closeConfirm}
      />
    </div>
  );
}
