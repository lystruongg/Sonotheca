import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { openDB } from "idb";
import Tabs from "./components/Tabs";
import Playlist from "./components/Playlist";
import CollectionsView from "./components/CollectionsView";
import FavoritesView from "./components/FavoritesView";
import StatsView from "./components/StatsView";
import SongInfo from "./components/SongInfo";
import SongEditModal from "./components/SongEditModal";
import Settings from "./components/Settings";
import FooterPlayer from "./components/FooterPlayer";
import MobileBottomNav from "./components/MobileBottomNav";
import ConfirmModal from "./components/ConfirmModal";
import TrashModal from "./components/TrashModal";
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
import { extractCoverPalette } from "./utils/colorPalette";
import {
  EMPTY_PLAY_STATS,
  clearHistoryOnly,
  mergePlayStats,
  normalizePlayStats,
  recordListenTick,
  recordPlayStart,
  removeHistoryItem,
} from "./utils/listeningStats";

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
  dynamicCoverColor: false,
  crossfadeSec: 0,
};

function isAudioFileCandidate(file) {
  return Boolean(
    file &&
      (file.type?.startsWith("audio/") ||
        /\.(mp3|wav|ogg|m4a|flac|aac|webm|opus)$/i.test(file.name || ""))
  );
}

function isLrcSidecarFile(file) {
  return Boolean(file && /\.lrc$/i.test(file.name || ""));
}

function normalizeKeyPart(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function fileBasenameKey(name) {
  return normalizeKeyPart(String(name || "").replace(/\.[^/.]+$/, ""));
}

async function collectDirectoryEntries(dirHandle, out = [], depth = 0) {
  if (!dirHandle || depth > 5) return out;
  for await (const handle of dirHandle.values()) {
    if (handle.kind === "file") {
      try {
        const file = await handle.getFile();
        if (isAudioFileCandidate(file) || isLrcSidecarFile(file)) {
          out.push({ file, fileHandle: handle, parentDirHandle: dirHandle });
        }
      } catch {
        // skip unreadable file
      }
    } else if (handle.kind === "directory") {
      await collectDirectoryEntries(handle, out, depth + 1);
    }
  }
  return out;
}

function canDeleteOriginalOnWeb(song) {
  if (!song) return false;
  if (song.parentDirHandle && typeof song.parentDirHandle.removeEntry === "function") return true;
  if (song.fileHandle && typeof song.fileHandle.remove === "function") return true;
  return false;
}

async function deleteOriginalFileOnDisk(song) {
  if (!song) return { ok: false, reason: "missing" };
  try {
    // 1. Preferred: remove via parent directory handle (widest Chromium support)
    const dirHandle = song.parentDirHandle;
    if (dirHandle && typeof dirHandle.removeEntry === "function") {
      const targetName = song.fileHandle?.name || song.name;
      if (typeof dirHandle.queryPermission === "function") {
        let perm = await dirHandle.queryPermission({ mode: "readwrite" });
        if (perm !== "granted" && typeof dirHandle.requestPermission === "function") {
          perm = await dirHandle.requestPermission({ mode: "readwrite" });
        }
        if (perm !== "granted") return { ok: false, reason: "denied" };
      }
      await dirHandle.removeEntry(targetName);
      return { ok: true };
    }

    // 2. Direct FileSystemFileHandle.remove() (Chromium 110+ for single-file picks)
    const fileHandle = song.fileHandle;
    if (fileHandle && typeof fileHandle.remove === "function") {
      if (typeof fileHandle.queryPermission === "function") {
        let perm = await fileHandle.queryPermission({ mode: "readwrite" });
        if (perm !== "granted" && typeof fileHandle.requestPermission === "function") {
          perm = await fileHandle.requestPermission({ mode: "readwrite" });
        }
        if (perm !== "granted") return { ok: false, reason: "denied" };
      }
      await fileHandle.remove();
      return { ok: true };
    }

    return { ok: false, reason: "unlinked" };
  } catch (err) {
    if (err?.name === "NotFoundError") return { ok: true };
    return { ok: false, reason: err?.name || "error" };
  }
}

function formatTotalMb(songs) {
  const bytes = (songs || []).reduce((sum, s) => sum + (s?.size || s?.file?.size || 0), 0);
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? "<0.1 MB" : `${mb.toFixed(1)} MB`;
}

async function restoreOriginalFileToDisk(trashedItem) {
  const dirHandle = trashedItem?.parentDirHandle;
  if (!dirHandle || typeof dirHandle.getFileHandle !== "function" || !trashedItem?.file) {
    return { ok: false, fileHandle: trashedItem?.fileHandle || null };
  }
  try {
    if (typeof dirHandle.queryPermission === "function") {
      let perm = await dirHandle.queryPermission({ mode: "readwrite" });
      if (perm !== "granted" && typeof dirHandle.requestPermission === "function") {
        perm = await dirHandle.requestPermission({ mode: "readwrite" });
      }
      if (perm !== "granted") return { ok: false, fileHandle: trashedItem.fileHandle || null };
    }
    const newHandle = await dirHandle.getFileHandle(trashedItem.name, { create: true });
    const writable = await newHandle.createWritable();
    await writable.write(trashedItem.file);
    await writable.close();
    return { ok: true, fileHandle: newHandle };
  } catch {
    return { ok: false, fileHandle: trashedItem.fileHandle || null };
  }
}

const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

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
  return openDB("MusicDB", 3, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("songs")) {
        db.createObjectStore("songs", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("collections")) {
        db.createObjectStore("collections", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("trash")) {
        db.createObjectStore("trash", { keyPath: "id" });
      }
    },
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState("playlist");
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [editingSong, setEditingSong] = useState(null);
  const [editingSongTab, setEditingSongTab] = useState("info");
  const openSongEditor = useCallback((song, tab = "info") => {
    setEditingSongTab(tab);
    setEditingSong(song);
  }, []);
  const [playlist, setPlaylist] = useState([]);
  const [collections, setCollections] = useState([]);
  const [trashItems, setTrashItems] = useState([]);
  const [trashOpen, setTrashOpen] = useState(false);
  const [currentSongIndex, setCurrentSongIndex] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playRequestTick, setPlayRequestTick] = useState(0);
  const autoPlayEnabledRef = useRef(false);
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
    checkboxOption: null,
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
  const [playStats, setPlayStats] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("sonotheca_play_stats") || "{}");
      return normalizePlayStats(parsed);
    } catch {
      return normalizePlayStats(EMPTY_PLAY_STATS);
    }
  });
  const [importProgress, setImportProgress] = useState(null);
  const [dynamicPalette, setDynamicPalette] = useState(null);
  const folderInputRef = useRef(null);
  const backupInputRef = useRef(null);
  const lastCountedPlayRef = useRef({ id: null, at: 0 });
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
      checkboxOption: config.checkboxOption || null,
      onConfirm: config.onConfirm || null,
    });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState((prev) => ({
      ...prev,
      open: false,
      checkboxOption: null,
      onConfirm: null,
    }));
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

  // Persist & apply visual FX tokens + dark/light mode + optional Dynamic Cover Palette
  useEffect(() => {
    localStorage.setItem("sonotheca_fx", JSON.stringify(fxSettings));
    const root = document.documentElement;

    const baseTheme =
      fxSettings.themeId === "custom"
        ? hexToThemeTokens(fxSettings.customColor)
        : THEME_PRESETS.find((t) => t.id === fxSettings.themeId) || THEME_PRESETS[0];

    const surface =
      SURFACE_PRESETS.find((s) => s.id === fxSettings.surfaceId) || SURFACE_PRESETS[0];

    const activeAccent =
      fxSettings.dynamicCoverColor && dynamicPalette
        ? {
            accent: dynamicPalette.accent,
            bright: dynamicPalette.accentBright,
            deep: dynamicPalette.accentDeep,
            rgb: dynamicPalette.accentRgb,
          }
        : baseTheme;

    root.dataset.mode = surface.mode || "dark";
    root.style.setProperty("--accent", activeAccent.accent);
    root.style.setProperty("--accent-bright", activeAccent.bright);
    root.style.setProperty("--accent-deep", activeAccent.deep);
    root.style.setProperty("--accent-rgb", activeAccent.rgb);
    root.style.setProperty("--accent-glow", `rgba(${activeAccent.rgb}, 0.38)`);
    root.style.setProperty("--accent-soft", `rgba(${activeAccent.rgb}, 0.14)`);

    root.style.setProperty("--bg-base", surface.base);
    root.style.setProperty("--bg-elevated", surface.elevated);
    root.style.setProperty("--bg-surface", surface.surface);
    root.style.setProperty("--orb-secondary-rgb", surface.orbSecondary);
    root.style.setProperty("--glow-intensity", String(fxSettings.glowIntensity));
  }, [fxSettings, dynamicPalette]);

  useEffect(() => {
    try {
      localStorage.setItem("sonotheca_play_stats", JSON.stringify(playStats));
    } catch {
      // ignore storage errors
    }
  }, [playStats]);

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
        parentDirHandle: song.parentDirHandle || null,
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
        const [allSongs, allCollections, allTrash] = await Promise.all([
          db.getAll("songs"),
          db.getAll("collections"),
          db.getAll("trash"),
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
        if (allTrash.length > 0) {
          const cutoff = Date.now() - TRASH_RETENTION_MS;
          const keptTrash = [];
          for (const item of allTrash) {
            if (item.deletedAt && item.deletedAt < cutoff) {
              await db.delete("trash", item.id);
            } else {
              keptTrash.push({ ...item, size: item.file?.size || item.size || 0 });
            }
          }
          setTrashItems(keptTrash.sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)));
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
      const list = entries || [];
      const audioEntries = list.filter(({ file }) => isAudioFileCandidate(file));
      const lrcEntries = list.filter(({ file }) => isLrcSidecarFile(file));

      if (audioEntries.length === 0) {
        showToast("Vui lòng chọn tệp âm thanh hợp lệ (MP3, WAV, FLAC, M4A, OGG...)");
        return;
      }

      // Index any sidecar .lrc files by basename so matching tracks auto-receive synced lyrics!
      const sidecarLrcMap = new Map();
      for (const { file } of lrcEntries) {
        try {
          const text = (await file.text()).replace(/^\uFEFF/, "").trim();
          if (text) sidecarLrcMap.set(fileBasenameKey(file.name), text);
        } catch {
          // ignore unreadable .lrc
        }
      }

      const db = await getMusicDb();
      const existingRecords = await db.getAll("songs");

      // Multi-layer deduplication fingerprint sets (filename+size AND title+artist+duration)
      const fileFingerprints = new Set();
      const metaFingerprints = new Set();
      for (const rec of existingRecords) {
        const size = rec.file?.size || rec.size || 0;
        fileFingerprints.add(`${normalizeKeyPart(rec.name)}::${size}`);
        const t = normalizeKeyPart(rec.metadata?.title || fileBasenameKey(rec.name));
        const a = normalizeKeyPart(rec.metadata?.artist || "");
        const d = Math.round((rec.metadata?.duration || 0) / 2);
        if (t) metaFingerprints.add(`${t}::${a}::${d}`);
      }

      const baseTime = Date.now();
      let addedCount = 0;
      let skippedDupes = 0;
      let coverCount = 0;
      let lyricsCount = 0;

      setImportProgress({ current: 0, total: audioEntries.length, fileName: "" });

      try {
        for (let i = 0; i < audioEntries.length; i++) {
          const { file, fileHandle, parentDirHandle } = audioEntries[i];
          setImportProgress({
            current: i + 1,
            total: audioEntries.length,
            fileName: file.name,
          });

          const fileFp = `${normalizeKeyPart(file.name)}::${file.size || 0}`;
          if (fileFingerprints.has(fileFp)) {
            skippedDupes += 1;
            continue;
          }

          const parsed = parseFileMeta(file.name);
          const [duration, id3] = await Promise.all([
            readAudioDuration(file),
            isMp3File(file) ? readId3Tags(file) : Promise.resolve({}),
          ]);

          const finalTitle = id3.title || parsed.title;
          const artists = id3.artists?.length ? id3.artists : parsed.artists;
          const finalArtist = artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ";
          const metaFp = `${normalizeKeyPart(finalTitle)}::${normalizeKeyPart(finalArtist)}::${Math.round(
            (duration || 0) / 2
          )}`;

          if (metaFingerprints.has(metaFp)) {
            skippedDupes += 1;
            continue;
          }

          fileFingerprints.add(fileFp);
          metaFingerprints.add(metaFp);

          const normalizedDate = parseReleaseDate(id3.releaseDate || id3.year || "");
          const albums = id3.albums?.length ? id3.albums : [];
          const genres = id3.genres?.length ? id3.genres : [];
          const sidecarLyrics = sidecarLrcMap.get(fileBasenameKey(file.name)) || "";
          const finalLyrics = id3.lyrics || sidecarLyrics || "";

          if (id3.picture) coverCount += 1;
          if (finalLyrics) lyricsCount += 1;

          await db.put("songs", {
            id: crypto.randomUUID(),
            name: file.name,
            addedAt: baseTime + i,
            file,
            fileHandle: fileHandle || null,
            parentDirHandle: parentDirHandle || null,
            metadata: {
              title: finalTitle,
              artists,
              artist: finalArtist,
              albums,
              album: albums.join(", "),
              releaseType: id3.releaseType || "",
              releaseDate: normalizedDate.iso,
              year: normalizedDate.year,
              genres,
              genre: genres.join(", "),
              lyrics: finalLyrics,
              picture: id3.picture || null,
              duration,
            },
          });
          addedCount += 1;
        }
      } finally {
        setImportProgress(null);
      }

      const allSongs = await db.getAll("songs");
      const updated = mapDbSongs(allSongs);
      setPlaylist(updated);
      setCurrentSongIndex((prev) => (prev === null && updated.length > 0 ? 0 : prev));

      if (addedCount === 0 && skippedDupes > 0) {
        showToast(`Tất cả ${skippedDupes} tệp đã có sẵn trong thư viện — tự động bỏ qua trùng.`);
      } else {
        const parts = [`Đã thêm ${addedCount} bài`];
        if (skippedDupes > 0) parts.push(`bỏ qua ${skippedDupes} bài trùng`);
        if (coverCount > 0) parts.push(`${coverCount} ảnh bìa`);
        if (lyricsCount > 0) parts.push(`${lyricsCount} lời bài hát`);
        showToast(parts.join(" • "), "success");
      }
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
              description: "Tệp âm thanh & lời .LRC (MP3, WAV, FLAC, M4A, OGG, LRC)",
              accept: {
                "audio/*": [".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac", ".webm", ".opus"],
                "text/plain": [".lrc"],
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

  // Folder Import (recursively scans nested folders & pairs .lrc sidecar files!)
  const handleTriggerFolderUpload = useCallback(async () => {
    if (typeof window.showDirectoryPicker === "function") {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        const entries = await collectDirectoryEntries(dirHandle);
        if (entries.length === 0) {
          showToast("Không tìm thấy tệp âm thanh nào trong thư mục đã chọn.");
          return;
        }
        await handleAddEntries(entries);
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
        // Fallback to read-only directory picker or webkitdirectory input
        try {
          const dirHandle = await window.showDirectoryPicker();
          const entries = await collectDirectoryEntries(dirHandle);
          if (entries.length > 0) {
            await handleAddEntries(entries);
            return;
          }
        } catch (err2) {
          if (err2?.name === "AbortError") return;
        }
      }
    }
    folderInputRef.current?.click();
  }, [handleAddEntries, showToast]);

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
            if (handle?.kind === "file") {
              entries.push({ file: await handle.getFile(), fileHandle: handle });
            } else if (handle?.kind === "directory") {
              await collectDirectoryEntries(handle, entries);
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

  // Build reusable opt-in checkbox config for removing original file on disk (while keeping backup in Sonotheca Trash!)
  const buildDeleteOriginalOption = useCallback((targets, { permanentMode = false } = {}) => {
    const deletable = (targets || []).filter(
      (s) => !s?.originalRemovedFromDisk && canDeleteOriginalOnWeb(s)
    );
    const totalMb = formatTotalMb(deletable.length > 0 ? deletable : targets);
    if (deletable.length === 0) {
      if (permanentMode) return null;
      return {
        label: "Đồng thời gỡ luôn tệp gốc trên ổ đĩa (giữ bản dự phòng trong Thùng rác)",
        disabled: true,
        disabledReason:
          "Tệp này không có quyền xóa trực tiếp (trình duyệt chỉ cho phép gỡ tệp gốc khi thêm bằng Chọn tệp hoặc Nhập thư mục trên Chrome / Edge).",
      };
    }
    const partialNote =
      deletable.length < targets.length
        ? `Áp dụng cho ${deletable.length}/${targets.length} bài có liên kết quyền ghi tệp gốc${
            totalMb ? ` (${totalMb})` : ""
          }.`
        : totalMb
        ? `${permanentMode ? "Xóa vĩnh viễn" : "Gỡ"} ${deletable.length} tệp gốc trên ổ đĩa (${totalMb}).`
        : `${permanentMode ? "Xóa vĩnh viễn" : "Gỡ"} ${deletable.length} tệp gốc trên ổ đĩa.`;
    return {
      label: permanentMode
        ? deletable.length === 1
          ? `Xóa vĩnh viễn luôn tệp gốc trên ổ đĩa${totalMb ? ` (${totalMb})` : ""}`
          : `Xóa vĩnh viễn luôn ${deletable.length} tệp gốc trên ổ đĩa${totalMb ? ` (${totalMb})` : ""}`
        : deletable.length === 1
        ? `Đồng thời gỡ tệp gốc khỏi ổ đĩa (giữ bản dự phòng trong Thùng rác${totalMb ? ` • ${totalMb}` : ""})`
        : `Đồng thời gỡ ${deletable.length} tệp gốc khỏi ổ đĩa (giữ bản dự phòng trong Thùng rác${totalMb ? ` • ${totalMb}` : ""})`,
      description: partialNote,
      warning: permanentMode
        ? "Cảnh báo: Tệp âm thanh gốc trên ổ đĩa sẽ bị xóa vĩnh viễn và KHÔNG THỂ khôi phục!"
        : "Lưu ý: Trình duyệt không thể đẩy tệp vào Recycle Bin của Windows — tệp gốc ở thư mục sẽ bị gỡ bỏ, nhưng Sonotheca sẽ giữ trọn vẹn bản dự phòng trong Thùng rác (30 ngày) để bạn khôi phục lại vào thư mục cũ bất cứ lúc nào!",
      armedWarning: permanentMode
        ? "Xác nhận lần cuối: Nhấn nút đỏ bên dưới để xóa vĩnh viễn tệp gốc khỏi ổ đĩa ngay lập tức!"
        : "Xác nhận lần cuối: Gỡ tệp tại thư mục gốc & giữ bản dự phòng trong Thùng rác Sonotheca!",
      confirmLabelWhenChecked: permanentMode
        ? targets.length === 1
          ? "Xóa vĩnh viễn + tệp gốc"
          : `Xóa vĩnh viễn ${targets.length} bài + tệp`
        : targets.length === 1
        ? "Vào Thùng rác + gỡ tệp gốc"
        : `Vào Thùng rác (${targets.length}) + gỡ tệp`,
      finalConfirmLabel: permanentMode ? "Tôi hiểu, xóa vĩnh viễn ngay" : "Tôi hiểu, thực hiện ngay",
      disabled: false,
    };
  }, []);

  // Move 1 or multiple songs to Sonotheca Trash (preserving full audio blob, handles, collections & likes for 30-day restore!)
  const executeDeleteSongs = useCallback(
    async (songIds, { deleteOriginalFiles = false } = {}) => {
      const idSet = new Set(songIds || []);
      if (idSet.size === 0) return;

      const targets = playlist.filter((s) => idSet.has(s.id));
      const currentId = currentSongIndex !== null ? playlist[currentSongIndex]?.id : null;

      // Release playback & blob URLs before touching disk handles (prevents Windows file-lock errors)
      if (currentId && idSet.has(currentId)) {
        setIsPlaying(false);
      }
      for (const id of idSet) {
        const blobUrl = urlMapRef.current.get(id);
        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
          urlMapRef.current.delete(id);
        }
      }

      const db = await getMusicDb();
      const allCols = await db.getAll("collections");
      const likedSet = new Set(likedIds);
      const deletedAt = Date.now();

      let diskDeleted = 0;
      let diskFailed = 0;

      // 1. Always back up safely into IndexedDB "trash" store FIRST!
      for (const target of targets) {
        const dbSong = await db.get("songs", target.id);
        if (!dbSong) continue;

        let removedDisk = false;
        if (deleteOriginalFiles && canDeleteOriginalOnWeb(target)) {
          const res = await deleteOriginalFileOnDisk(target);
          if (res.ok) {
            diskDeleted += 1;
            removedDisk = true;
          } else {
            diskFailed += 1;
          }
        }

        const memberColIds = allCols
          .filter((c) => (c.songIds || []).includes(target.id))
          .map((c) => c.id);

        await db.put("trash", {
          ...dbSong,
          size: dbSong.file?.size || target.size || 0,
          deletedAt,
          wasLiked: likedSet.has(target.id),
          collectionIds: memberColIds,
          originalRemovedFromDisk: removedDisk,
        });
        await db.delete("songs", target.id);
      }

      const cleanedCols = [];
      for (const col of allCols) {
        const nextIds = (col.songIds || []).filter((id) => !idSet.has(id));
        const nextCol =
          nextIds.length !== (col.songIds || []).length ? { ...col, songIds: nextIds } : col;
        if (nextCol !== col) await db.put("collections", nextCol);
        cleanedCols.push(nextCol);
      }
      setCollections(cleanedCols.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));

      const [allSongs, allTrash] = await Promise.all([db.getAll("songs"), db.getAll("trash")]);
      const updated = mapDbSongs(allSongs);
      setPlaylist(updated);
      setTrashItems(
        allTrash
          .map((t) => ({ ...t, size: t.file?.size || t.size || 0 }))
          .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
      );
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

      if (deleteOriginalFiles) {
        const baseMsg =
          idSet.size === 1
            ? "Đã chuyển 1 bài vào Thùng rác"
            : `Đã chuyển ${idSet.size} bài vào Thùng rác`;
        if (diskDeleted > 0 && diskFailed === 0) {
          showToast(`${baseMsg} & gỡ ${diskDeleted} tệp khỏi thư mục gốc (có thể khôi phục)`, "success");
        } else if (diskDeleted > 0 && diskFailed > 0) {
          showToast(`${baseMsg} (đã gỡ ${diskDeleted} tệp gốc, ${diskFailed} tệp chưa cấp quyền)`);
        } else {
          showToast(`${baseMsg} (chưa có quyền gỡ tệp gốc trên ổ đĩa)`);
        }
      } else {
        showToast(
          idSet.size === 1
            ? "Đã chuyển 1 bài hát vào Thùng rác (có thể khôi phục)"
            : `Đã chuyển ${idSet.size} bài hát vào Thùng rác (có thể khôi phục)`
        );
      }
    },
    [currentSongIndex, playlist, likedIds, mapDbSongs, showToast]
  );

  // Restore 1 or all songs from Sonotheca Trash back into Library (+ restore original file to disk if needed!)
  const handleRestoreTrashItems = useCallback(
    async (trashIds) => {
      const idSet = new Set(trashIds || []);
      if (idSet.size === 0) return;
      const db = await getMusicDb();
      const restoredLikes = [];
      const colRestoreMap = new Map();
      let diskRestoredCount = 0;

      for (const id of idSet) {
        const item = await db.get("trash", id);
        if (!item) continue;

        let restoredFileHandle = item.fileHandle || null;
        if (item.originalRemovedFromDisk) {
          const res = await restoreOriginalFileToDisk(item);
          if (res.ok) {
            diskRestoredCount += 1;
            restoredFileHandle = res.fileHandle;
          }
        }

        const songRecord = {
          id: item.id,
          name: item.name,
          addedAt: item.addedAt || Date.now(),
          sortOrder: item.sortOrder,
          file: item.file,
          fileHandle: restoredFileHandle,
          parentDirHandle: item.parentDirHandle || null,
          metadata: item.metadata,
        };
        await db.put("songs", songRecord);
        await db.delete("trash", id);

        if (item.wasLiked) restoredLikes.push(item.id);
        for (const cId of item.collectionIds || []) {
          if (!colRestoreMap.has(cId)) colRestoreMap.set(cId, []);
          colRestoreMap.get(cId).push(item.id);
        }
      }

      if (colRestoreMap.size > 0) {
        const allCols = await db.getAll("collections");
        const nextCols = [];
        for (const col of allCols) {
          const addIds = colRestoreMap.get(col.id);
          if (addIds?.length) {
            const nextCol = {
              ...col,
              songIds: [...new Set([...(col.songIds || []), ...addIds])],
            };
            await db.put("collections", nextCol);
            nextCols.push(nextCol);
          } else {
            nextCols.push(col);
          }
        }
        setCollections(nextCols.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
      }

      if (restoredLikes.length > 0) {
        setLikedIds((prev) => [...new Set([...prev, ...restoredLikes])]);
      }

      const [allSongs, allTrash] = await Promise.all([db.getAll("songs"), db.getAll("trash")]);
      const updated = mapDbSongs(allSongs);
      setPlaylist(updated);
      setCurrentSongIndex((prev) => (prev === null && updated.length > 0 ? 0 : prev));
      setTrashItems(
        allTrash
          .map((t) => ({ ...t, size: t.file?.size || t.size || 0 }))
          .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
      );

      showToast(
        diskRestoredCount > 0
          ? `Đã khôi phục ${idSet.size} bài hát & ghi trả ${diskRestoredCount} tệp về thư mục gốc!`
          : `Đã khôi phục ${idSet.size} bài hát về thư viện!`,
        "success"
      );
    },
    [mapDbSongs, showToast]
  );

  // Permanently delete items from Sonotheca Trash (optional permanent original file deletion)
  const executePermanentDeleteTrash = useCallback(
    async (trashIds, { deleteOriginalFiles = false } = {}) => {
      const idSet = new Set(trashIds || []);
      if (idSet.size === 0) return;
      const db = await getMusicDb();
      let diskDeleted = 0;

      for (const id of idSet) {
        const item = await db.get("trash", id);
        if (item && deleteOriginalFiles && !item.originalRemovedFromDisk && canDeleteOriginalOnWeb(item)) {
          const res = await deleteOriginalFileOnDisk(item);
          if (res.ok) diskDeleted += 1;
        }
        await db.delete("trash", id);
      }

      const allTrash = await db.getAll("trash");
      setTrashItems(
        allTrash
          .map((t) => ({ ...t, size: t.file?.size || t.size || 0 }))
          .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
      );
      showToast(
        diskDeleted > 0
          ? `Đã xóa vĩnh viễn ${idSet.size} bài & ${diskDeleted} tệp gốc khỏi ổ đĩa`
          : `Đã xóa vĩnh viễn ${idSet.size} bài khỏi Thùng rác`
      );
    },
    [showToast]
  );

  const handleRequestPermanentDeleteTrash = useCallback(
    (trashIds) => {
      const ids = [...new Set(trashIds || [])];
      if (ids.length === 0) return;
      const targets = ids.map((id) => trashItems.find((t) => t.id === id)).filter(Boolean);
      const previewNames = targets.map(
        (s) => s.metadata?.title || s.name?.replace(/\.[^/.]+$/, "")
      );
      openConfirm({
        title:
          ids.length === 1
            ? "Xóa vĩnh viễn bài hát này?"
            : `Dọn sạch ${ids.length} bài trong Thùng rác?`,
        message:
          "Bài hát sẽ bị xóa hoàn toàn khỏi Thùng rác Sonotheca và KHÔNG THỂ khôi phục nữa.",
        items: previewNames,
        confirmLabel: ids.length === 1 ? "Xóa vĩnh viễn" : `Xóa vĩnh viễn (${ids.length})`,
        danger: true,
        checkboxOption: buildDeleteOriginalOption(targets, { permanentMode: true }),
        onConfirm: async (opts) => {
          await executePermanentDeleteTrash(ids, opts);
          closeConfirm();
        },
      });
    },
    [trashItems, openConfirm, buildDeleteOriginalOption, executePermanentDeleteTrash, closeConfirm]
  );

  // Internal modal-backed delete request for 1 or multiple songs (moves to Trash!)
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
            ? "Chuyển bài hát vào Thùng rác?"
            : `Chuyển ${ids.length} bài hát vào Thùng rác?`,
        message:
          "Bài hát sẽ được giữ an toàn trong Thùng rác Sonotheca (30 ngày) để bạn khôi phục bất cứ lúc nào.",
        items: previewNames,
        confirmLabel: ids.length === 1 ? "Chuyển vào Thùng rác" : `Vào Thùng rác (${ids.length})`,
        danger: true,
        checkboxOption: buildDeleteOriginalOption(targets),
        onConfirm: async (opts) => {
          await executeDeleteSongs(ids, opts);
          closeConfirm();
          onDone?.();
        },
      });
    },
    [playlist, openConfirm, buildDeleteOriginalOption, executeDeleteSongs, closeConfirm]
  );

  // Internal modal-backed delete ALL (moves all into Sonotheca Trash!)
  const handleRequestClearPlaylist = useCallback(
    (onDone) => {
      if (playlist.length === 0) return;
      const targets = [...playlist];
      const allIds = targets.map((s) => s.id);
      openConfirm({
        title: `Chuyển toàn bộ ${playlist.length} bài vào Thùng rác?`,
        message:
          "Toàn bộ bài hát trong thư viện sẽ được chuyển vào Thùng rác Sonotheca (có thể khôi phục trong 30 ngày).",
        confirmLabel: `Vào Thùng rác (${playlist.length})`,
        danger: true,
        checkboxOption: buildDeleteOriginalOption(targets),
        onConfirm: async (opts) => {
          await executeDeleteSongs(allIds, opts);
          closeConfirm();
          onDone?.();
        },
      });
    },
    [playlist, openConfirm, buildDeleteOriginalOption, executeDeleteSongs, closeConfirm]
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
      if (idx !== -1) {
        autoPlayEnabledRef.current = true;
        setCurrentSongIndex(idx);
        setPlayRequestTick((t) => t + 1);
      }
    },
    [upNextIds, playlist]
  );

  const handlePlaySong = useCallback((index) => {
    autoPlayEnabledRef.current = true;
    setCurrentSongIndex(index);
    setPlayRequestTick((t) => t + 1);
  }, []);

  const nextSong = useCallback(
    (isAutoEnd = false) => {
      if (playlist.length === 0) return;
      autoPlayEnabledRef.current = true;
      // Play queued tracks first!
      if (upNextIds.length > 0) {
        const [nextId, ...rest] = upNextIds;
        const idx = playlist.findIndex((s) => s.id === nextId);
        setUpNextIds(rest);
        if (idx !== -1) {
          setCurrentSongIndex(idx);
          setPlayRequestTick((t) => t + 1);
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
        setPlayRequestTick((t) => t + 1);
        return;
      }
      setCurrentSongIndex((prev) => ((prev ?? -1) + 1) % playlist.length);
      setPlayRequestTick((t) => t + 1);
    },
    [playlist, upNextIds, repeatMode, shuffle, currentSongIndex]
  );

  const prevSong = useCallback(() => {
    if (playlist.length === 0) return;
    autoPlayEnabledRef.current = true;
    if (shuffle && playlist.length > 1) {
      let randIndex = currentSongIndex;
      while (randIndex === currentSongIndex) {
        randIndex = Math.floor(Math.random() * playlist.length);
      }
      setCurrentSongIndex(randIndex);
      setPlayRequestTick((t) => t + 1);
      return;
    }
    setCurrentSongIndex((prev) => ((prev ?? 0) - 1 + playlist.length) % playlist.length);
    setPlayRequestTick((t) => t + 1);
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

  // Scan & remove duplicate tracks in existing library (keeps the copy with richest metadata)
  const handleScanRemoveDuplicates = useCallback(() => {
    if (playlist.length < 2) {
      showToast("Không phát hiện bài hát trùng lặp nào trong thư viện.");
      return;
    }
    const scoreSong = (s) =>
      (s.fileHandle ? 4 : 0) +
      (s.metadata?.picture ? 3 : 0) +
      (s.metadata?.lyrics ? 3 : 0) +
      (s.metadata?.albums?.length ? 2 : 0) +
      (s.metadata?.artists?.length ? 2 : 0);

    const groups = new Map();
    for (const s of playlist) {
      const fpFile = `f::${normalizeKeyPart(s.name)}::${s.size || 0}`;
      const titleKey = normalizeKeyPart(s.metadata?.title || fileBasenameKey(s.name));
      const artistKey = normalizeKeyPart(s.metadata?.artist || "");
      const durBucket = Math.round((s.metadata?.duration || 0) / 2);
      const fpMeta = titleKey ? `m::${titleKey}::${artistKey}::${durBucket}` : fpFile;

      const key = groups.has(fpFile) ? fpFile : groups.has(fpMeta) ? fpMeta : fpMeta;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }

    const dupIds = [];
    const dupNames = [];
    for (const items of groups.values()) {
      if (items.length <= 1) continue;
      const sorted = [...items].sort((a, b) => scoreSong(b) - scoreSong(a));
      for (let i = 1; i < sorted.length; i++) {
        dupIds.push(sorted[i].id);
        dupNames.push(sorted[i].metadata?.title || sorted[i].name);
      }
    }

    if (dupIds.length === 0) {
      showToast("Thư viện sạch sẽ — không tìm thấy bài hát trùng lặp nào!", "success");
      return;
    }

    const dupTargets = dupIds
      .map((id) => playlist.find((s) => s.id === id))
      .filter(Boolean);

    openConfirm({
      title: `Dọn sạch ${dupIds.length} bài hát trùng lặp?`,
      message:
        "Sonotheca sẽ giữ lại bản có đầy đủ ảnh bìa, lời bài hát & thẻ nhất, và gỡ các bản sao bị trùng khỏi thư viện.",
      items: dupNames,
      confirmLabel: `Xóa ${dupIds.length} bản trùng`,
      danger: true,
      checkboxOption: buildDeleteOriginalOption(dupTargets),
      onConfirm: async (opts) => {
        await executeDeleteSongs(dupIds, opts);
        closeConfirm();
      },
    });
  }, [playlist, openConfirm, buildDeleteOriginalOption, closeConfirm, executeDeleteSongs, showToast]);

  // Export .sonotheca.json backup (collections, custom order, favorites, artist profiles, play stats, FX)
  const handleExportBackup = useCallback(() => {
    const songLookup = new Map(playlist.map((s) => [s.id, s]));
    const payload = {
      app: "Sonotheca",
      version: 1,
      exportedAt: new Date().toISOString(),
      fxSettings,
      artistProfiles,
      playStats,
      likedSongs: likedIds
        .map((id) => {
          const s = songLookup.get(id);
          return s ? { id: s.id, name: s.name, title: s.metadata?.title || "", artist: s.metadata?.artist || "" } : null;
        })
        .filter(Boolean),
      collections: collections.map((col) => ({
        ...col,
        songRefs: (col.songIds || [])
          .map((id) => {
            const s = songLookup.get(id);
            return s ? { id: s.id, name: s.name, title: s.metadata?.title || "", artist: s.metadata?.artist || "" } : null;
          })
          .filter(Boolean),
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sonotheca-backup-${new Date().toISOString().slice(0, 10)}.sonotheca.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast("Đã xuất tệp sao lưu .sonotheca.json thành công!", "success");
  }, [playlist, fxSettings, artistProfiles, playStats, likedIds, collections, showToast]);

  // Import .sonotheca.json backup (smart cross-device matching by ID, filename or title+artist)
  const handleImportBackupFile = useCallback(
    async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data || data.app !== "Sonotheca") {
          showToast("Tệp sao lưu không hợp lệ (cần tệp .sonotheca.json).");
          return;
        }

        const resolveSongId = (ref) => {
          if (!ref) return null;
          if (typeof ref === "string") {
            return playlist.some((s) => s.id === ref) ? ref : null;
          }
          const byId = playlist.find((s) => s.id === ref.id);
          if (byId) return byId.id;
          const byName = ref.name
            ? playlist.find((s) => normalizeKeyPart(s.name) === normalizeKeyPart(ref.name))
            : null;
          if (byName) return byName.id;
          const byMeta = ref.title
            ? playlist.find(
                (s) =>
                  normalizeKeyPart(s.metadata?.title) === normalizeKeyPart(ref.title) &&
                  (!ref.artist || normalizeKeyPart(s.metadata?.artist) === normalizeKeyPart(ref.artist))
              )
            : null;
          return byMeta?.id || null;
        };

        if (data.fxSettings) {
          setFxSettings((prev) => ({ ...prev, ...data.fxSettings }));
        }
        if (data.artistProfiles && typeof data.artistProfiles === "object") {
          setArtistProfiles((prev) => ({ ...prev, ...data.artistProfiles }));
        }
        if (data.playStats && typeof data.playStats === "object") {
          setPlayStats((prev) => mergePlayStats(prev, data.playStats));
        }
        if (Array.isArray(data.likedSongs)) {
          const matchedLikes = data.likedSongs.map(resolveSongId).filter(Boolean);
          if (matchedLikes.length > 0) {
            setLikedIds((prev) => [...new Set([...prev, ...matchedLikes])]);
          }
        }
        if (Array.isArray(data.collections) && data.collections.length > 0) {
          const db = await getMusicDb();
          for (const col of data.collections) {
            const refs = Array.isArray(col.songRefs) ? col.songRefs : col.songIds || [];
            const resolvedIds = [...new Set(refs.map(resolveSongId).filter(Boolean))];
            const cleanCol = {
              id: col.id || crypto.randomUUID(),
              name: col.name || "Bộ sưu tập",
              type: col.type || "playlist",
              artist: col.artist || "",
              releaseDate: col.releaseDate || "",
              description: col.description || "",
              cover: col.cover || null,
              songIds: resolvedIds,
              createdAt: col.createdAt || Date.now(),
            };
            await db.put("collections", cleanCol);
          }
          const allCols = await db.getAll("collections");
          setCollections(allCols.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
        }

        showToast("Đã khôi phục dữ liệu từ bản sao lưu Sonotheca!", "success");
      } catch {
        showToast("Không thể đọc tệp sao lưu .sonotheca.json.");
      }
    },
    [playlist, showToast]
  );

  const currentSong = currentSongIndex !== null ? playlist[currentSongIndex] : null;
  const isCurrentLiked = currentSong ? likedIds.includes(currentSong.id) : false;

  // Dynamic Cover Color extraction whenever current track or setting changes
  useEffect(() => {
    let active = true;
    if (!fxSettings.dynamicCoverColor || !currentSong?.metadata?.picture) {
      setDynamicPalette(null);
      return;
    }
    extractCoverPalette(currentSong.metadata.picture).then((pal) => {
      if (active) setDynamicPalette(pal);
    });
    return () => {
      active = false;
    };
  }, [fxSettings.dynamicCoverColor, currentSong?.metadata?.picture]);

  // Listening Stats & History v2 tracker: log play events, daily/hourly rhythm & session duration
  useEffect(() => {
    if (!isPlaying || !currentSong?.id) return;
    const now = Date.now();
    if (
      lastCountedPlayRef.current.id !== currentSong.id ||
      now - lastCountedPlayRef.current.at > 45000
    ) {
      lastCountedPlayRef.current = { id: currentSong.id, at: now };
      setPlayStats((prev) => recordPlayStart(prev, currentSong, now));
    }
  }, [isPlaying, currentSong]);

  useEffect(() => {
    if (!isPlaying || !currentSong?.id) return;
    const timer = setInterval(() => {
      setPlayStats((prev) => recordListenTick(prev, currentSong, 5, Date.now()));
    }, 5000);
    return () => clearInterval(timer);
  }, [isPlaying, currentSong]);

  const handleRemoveHistoryItem = useCallback((historyId) => {
    setPlayStats((prev) => removeHistoryItem(prev, historyId));
  }, []);

  const handleRequestClearHistory = useCallback(() => {
    openConfirm({
      title: "Xóa toàn bộ lịch sử nghe?",
      message:
        "Các mốc thời gian phát gần đây sẽ được dọn sạch, nhưng tổng số lượt nghe và bảng xếp hạng bài hát vẫn được giữ lại.",
      confirmLabel: "Xóa lịch sử",
      danger: true,
      onConfirm: () => {
        setPlayStats((prev) => clearHistoryOnly(prev));
        closeConfirm();
        showToast("Đã xóa lịch sử nghe nhạc");
      },
    });
  }, [openConfirm, closeConfirm, showToast]);

  const handleRequestResetStats = useCallback(() => {
    openConfirm({
      title: "Đặt lại toàn bộ thống kê nghe?",
      message:
        "Toàn bộ lượt phát, thời gian nghe, chuỗi ngày và lịch sử nghe sẽ trở về 0. Bài hát và bộ sưu tập của bạn không bị ảnh hưởng.",
      confirmLabel: "Đặt lại thống kê",
      danger: true,
      onConfirm: () => {
        setPlayStats(normalizePlayStats(EMPTY_PLAY_STATS));
        closeConfirm();
        showToast("Đã đặt lại toàn bộ thống kê nghe");
      },
    });
  }, [openConfirm, closeConfirm, showToast]);

  const handlePlaySongSequence = useCallback((indices) => {
    const valid = (indices || []).filter((i) => i >= 0 && i < playlist.length);
    if (valid.length === 0) return;
    autoPlayEnabledRef.current = true;
    setShuffle(false);
    setCurrentSongIndex(valid[0]);
    setPlayRequestTick((t) => t + 1);
    setUpNextIds(valid.slice(1).map((i) => playlist[i].id));
  }, [playlist]);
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
            <h2 style={{ fontSize: "20px", fontWeight: 800 }}>Thả tệp hoặc thư mục nhạc vào Sonotheca</h2>
            <p style={{ fontSize: "13.5px", opacity: 0.78 }}>
              Hỗ trợ MP3, WAV, FLAC, M4A, OGG & tự ghép tệp lời .LRC • Tự động lọc bài trùng
            </p>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.lrc"
        multiple
        onChange={handleFileChange}
        style={{ display: "none" }}
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        directory=""
        multiple
        onChange={handleFileChange}
        style={{ display: "none" }}
      />
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,.sonotheca.json,application/json"
        onChange={handleImportBackupFile}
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
        onTriggerFolderUpload={handleTriggerFolderUpload}
      />

      {/* Live Bulk Import Progress Pill */}
      {importProgress && (
        <div className="import-progress-pill" role="status" aria-live="polite">
          <div className="import-progress-pill__top">
            <span>
              Đang nhập nhạc ({importProgress.current}/{importProgress.total})
            </span>
            <span style={{ opacity: 0.75, fontVariantNumeric: "tabular-nums" }}>
              {Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)}%
            </span>
          </div>
          <div className="import-progress-pill__name">{importProgress.fileName}</div>
          <div className="import-progress-pill__bar">
            <span
              style={{
                width: `${Math.min(
                  100,
                  Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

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
            onEditSong={(song, tab = "info") => openSongEditor(song, tab)}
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
                onEditSong={(song, tab = "info") => openSongEditor(song, tab)}
                onReorderPlaylist={handleReorderPlaylist}
                onRequestDeleteSongs={handleRequestDeleteSongs}
                onRequestClearPlaylist={handleRequestClearPlaylist}
                trashCount={trashItems.length}
                onOpenTrash={() => setTrashOpen(true)}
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
                  handlePlaySong(idx);
                }}
                onEditSong={(song, tab = "info") => openSongEditor(song, tab)}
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
                playStats={playStats}
                currentSongIndex={currentSongIndex}
                isPlaying={isPlaying}
                onPlaySong={handlePlaySong}
                onPlayShuffleSong={(idx) => {
                  setShuffle(true);
                  handlePlaySong(idx);
                }}
                toggleLike={toggleLike}
                onEditSong={(song, tab = "info") => openSongEditor(song, tab)}
                onGoToLibrary={() => setActiveTab("playlist")}
                onOpenStats={() => setActiveTab("stats")}
              />
            )}

            {activeTab === "stats" && (
              <StatsView
                playlist={playlist}
                playStats={playStats}
                artistProfiles={artistProfiles}
                currentSongIndex={currentSongIndex}
                isPlaying={isPlaying}
                onPlaySong={handlePlaySong}
                onPlaySequence={handlePlaySongSequence}
                onFilterByArtist={(artistName) => handleJumpFilterLibrary(artistName)}
                onRemoveHistoryItem={handleRemoveHistoryItem}
                onClearHistory={handleRequestClearHistory}
                onResetStats={handleRequestResetStats}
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
                trashCount={trashItems.length}
                trashBytes={trashItems.reduce((sum, t) => sum + (t.size || 0), 0)}
                onOpenTrash={() => setTrashOpen(true)}
                onClearPlaylist={() => handleRequestClearPlaylist()}
                onScanRemoveDuplicates={handleScanRemoveDuplicates}
                onExportBackup={handleExportBackup}
                onTriggerImportBackup={() => backupInputRef.current?.click()}
              />
            )}
          </>
        )}
      </main>

      {/* Reusable Song Metadata & Spacious Lyrics Studio Modal */}
      <SongEditModal
        song={editingSong}
        initialTab={editingSongTab}
        suggestions={suggestions}
        currentTime={liveTime}
        duration={liveDuration}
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
        autoPlayEnabledRef={autoPlayEnabledRef}
        playRequestTick={playRequestTick}
        shuffle={shuffle}
        setShuffle={setShuffle}
        repeatMode={repeatMode}
        cycleRepeatMode={cycleRepeatMode}
        playbackRate={playbackRate}
        isLiked={isCurrentLiked}
        onToggleLike={() => currentSong && toggleLike(currentSong.id)}
        onOpenNowPlaying={() => currentSong && setNowPlayingOpen((o) => !o)}
        isNowPlayingOpen={nowPlayingOpen}
        onFocusSearch={() => {
          setNowPlayingOpen(false);
          setActiveTab("playlist");
          requestAnimationFrame(() => {
            document.querySelector(".search-box__input")?.focus();
          });
        }}
        crossfadeSec={fxSettings.crossfadeSec || 0}
        onEditCurrentSong={(song) => openSongEditor(song, "info")}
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

      {/* Sonotheca Internal Recycle Bin / Trash Modal */}
      <TrashModal
        open={trashOpen}
        trashItems={trashItems}
        onRestoreItems={handleRestoreTrashItems}
        onRequestDeletePermanent={(ids) => handleRequestPermanentDeleteTrash(ids)}
        onRequestEmptyTrash={() =>
          handleRequestPermanentDeleteTrash(trashItems.map((t) => t.id))
        }
        onClose={() => setTrashOpen(false)}
      />

      {/* 100% Internal Glassmorphic Confirm Modal (with 2-Step Original File Deletion Safeguard) */}
      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        items={confirmState.items}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel={confirmState.cancelLabel}
        danger={confirmState.danger}
        checkboxOption={confirmState.checkboxOption}
        onConfirm={(opts) => confirmState.onConfirm?.(opts)}
        onCancel={closeConfirm}
      />
    </div>
  );
}
