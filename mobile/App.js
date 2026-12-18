import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  SectionList,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Ionicons } from "@expo/vector-icons";

import SonothecaLogo from "./src/components/SonothecaLogo";
import VinylTurntable from "./src/components/VinylTurntable";
import ConfirmModal from "./src/components/ConfirmModal";
import TrashModal from "./src/components/TrashModal";
import OptionPickerModal from "./src/components/OptionPickerModal";
import SongEditModal from "./src/components/SongEditModal";
import CollectionModal from "./src/components/CollectionModal";
import ArtistEditModal from "./src/components/ArtistEditModal";
import StatsTabView from "./src/components/StatsTabView";
import {
  EMPTY_PLAY_STATS,
  clearHistoryOnly,
  mergePlayStats,
  normalizePlayStats,
  recordListenTick,
  recordPlayStart,
  removeHistoryItem,
} from "./src/listeningStats";
import {
  COLLECTION_TYPES,
  GENRE_SUGGESTIONS,
  RELEASE_TYPES,
  SURFACE_PRESETS,
  THEME_PRESETS,
  VINYL_STYLES,
} from "./src/theme";
import {
  deletePersistedFile,
  formatReleaseDateDisplay,
  formatTime,
  getActiveLyricIndex,
  makeId,
  parseFileMeta,
  parseLyrics,
  persistPickedUri,
  splitMultiValues,
} from "./src/utils";
import { readAudioMetadataFromUri, writeId3TagsToMp3Uri } from "./src/audioTags";

const STORAGE_SONGS = "sonotheca_mobile_songs_v1";
const STORAGE_COLS = "sonotheca_mobile_collections_v1";
const STORAGE_ARTISTS = "sonotheca_mobile_artists_v1";
const STORAGE_FX = "sonotheca_mobile_fx_v1";
const STORAGE_LIKES = "sonotheca_mobile_likes_v1";
const STORAGE_STATS = "sonotheca_mobile_stats_v1";
const STORAGE_TRASH = "sonotheca_mobile_trash_v1";
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function buildFileSig(name, size) {
  return `${String(name || "").trim().toLowerCase()}::${Number(size) || 0}`;
}

function buildMetaSig(title, artist) {
  const cleanTitle = String(title || "").trim().toLowerCase().replace(/\s+/g, " ");
  const cleanArtist = String(artist || "")
    .trim()
    .toLowerCase()
    .replace(/nghệ sĩ chưa rõ/g, "")
    .replace(/\s+/g, " ");
  if (!cleanTitle) return "";
  return `${cleanTitle}::${cleanArtist}`;
}

const DEFAULT_FX = {
  themeId: "rose",
  surfaceId: "obsidian",
  vinylStyle: "classic",
  showTonearm: true,
};

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [0, 15, 30, 45, 60];

const COLLECTION_SORT_OPTIONS = [
  { value: "name_asc", label: "Tên A → Z" },
  { value: "name_desc", label: "Tên Z → A" },
  { value: "release_desc", label: "Phát hành mới nhất" },
  { value: "release_asc", label: "Phát hành cũ nhất" },
  { value: "tracks_desc", label: "Nhiều bài hát nhất" },
  { value: "artist_asc", label: "Theo nghệ sĩ (A–Z)" },
  { value: "created_desc", label: "Mới tạo gần đây" },
];

const ARTIST_SORT_OPTIONS = [
  { value: "songs_desc", label: "Nhiều bài nhất" },
  { value: "name_asc", label: "Tên A → Z" },
  { value: "name_desc", label: "Tên Z → A" },
  { value: "albums_desc", label: "Nhiều album nhất" },
  { value: "duration_desc", label: "Tổng thời lượng" },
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

function SonothecaMobileApp() {
  const insets = useSafeAreaInsets();
  const navBottomPad = Math.max(10, Math.round((insets.bottom || 0) * 0.72));
  const [activeTab, setActiveTab] = useState("library"); // "library" | "collections" | "favorites" | "stats" | "settings"
  const [playlist, setPlaylist] = useState([]);
  const [collections, setCollections] = useState([]);
  const [trashItems, setTrashItems] = useState([]);
  const [trashOpen, setTrashOpen] = useState(false);
  const [artistProfiles, setArtistProfiles] = useState({});
  const [likedIds, setLikedIds] = useState([]);
  const [playStats, setPlayStats] = useState(() => normalizePlayStats(EMPTY_PLAY_STATS));
  const [importProgress, setImportProgress] = useState(null);
  const [fx, setFx] = useState(DEFAULT_FX);

  const [currentSongIndex, setCurrentSongIndex] = useState(null);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState("all"); // "off" | "all" | "one"
  const [playbackRate, setPlaybackRate] = useState(1);
  const [upNextIds, setUpNextIds] = useState([]);
  const [sleepRemainingSec, setSleepRemainingSec] = useState(null);
  const [scrubTime, setScrubTime] = useState(null);

  // Library & Favorites UI state
  const [searchQuery, setSearchQuery] = useState("");
  const [favoritesSearch, setFavoritesSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterArtist, setFilterArtist] = useState("");
  const [filterAlbum, setFilterAlbum] = useState("");
  const [filterGenre, setFilterGenre] = useState("");
  const [filterType, setFilterType] = useState("");
  const [onlyLiked, setOnlyLiked] = useState(false);
  const [onlyLyrics, setOnlyLyrics] = useState(false);
  const [sortBy, setSortBy] = useState("title");
  const [filterPicker, setFilterPicker] = useState(null);

  // Selection, Reordering, Artists, Standalone Now Playing & Modals
  const [selectionMode, setSelectionMode] = useState(false);
  const [libReorderMode, setLibReorderMode] = useState(false);
  const [colReorderMode, setColReorderMode] = useState(false);
  const [collectionsSubMode, setCollectionsSubMode] = useState("collections"); // "collections" | "artists"
  const [selectedArtistKey, setSelectedArtistKey] = useState(null);
  const [artistSearch, setArtistSearch] = useState("");
  const [artistSortBy, setArtistSortBy] = useState("songs_desc");
  const [artistGenreFilter, setArtistGenreFilter] = useState("");
  const [artistOnlyWithAlbums, setArtistOnlyWithAlbums] = useState(false);
  const [artistFilterOpen, setArtistFilterOpen] = useState(false);
  const [editingArtist, setEditingArtist] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [actionSong, setActionSong] = useState(null);
  const [editingSong, setEditingSong] = useState(null);
  const [editingSongTab, setEditingSongTab] = useState("info");
  const openSongEditor = useCallback((song, tab = "info") => {
    setEditingSongTab(tab);
    setEditingSong(song);
  }, []);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState(null);
  const [colTypeFilter, setColTypeFilter] = useState("all");
  const [colSearch, setColSearch] = useState("");
  const [colSortBy, setColSortBy] = useState("name_asc");
  const [colArtistFilter, setColArtistFilter] = useState("");
  const [colYearFilter, setColYearFilter] = useState("");
  const [colFilterOpen, setColFilterOpen] = useState(false);
  const [activeCollectionId, setActiveCollectionId] = useState(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueSheetOpen, setQueueSheetOpen] = useState(false);
  const [confirmState, setConfirmState] = useState({ visible: false });
  const [toast, setToast] = useState(null);

  const seekTrackRef = useRef(null);
  const sectionListRef = useRef(null);
  const lastCountedPlayRef = useRef({ id: null, at: 0 });
  const seekBarWidthRef = useRef(1);
  const seekBarLeftRef = useRef(0);
  const npScrollRef = useRef(null);
  const lyricsSectionYRef = useRef(0);
  const lyricsInnerScrollRef = useRef(null);
  const lyricLineYRef = useRef({});
  const loadedIdRef = useRef(null);
  const autoPlayEnabledRef = useRef(false);
  const toastTimerRef = useRef(null);
  const miniSpin = useRef(new Animated.Value(0)).current;
  const miniSlide = useRef(new Animated.Value(0)).current;
  const miniSpinLoop = useRef(null);

  const accent = useMemo(
    () => THEME_PRESETS.find((t) => t.id === fx.themeId) || THEME_PRESETS[0],
    [fx.themeId]
  );
  const surface = useMemo(
    () => SURFACE_PRESETS.find((s) => s.id === fx.surfaceId) || SURFACE_PRESETS[0],
    [fx.surfaceId]
  );

  const showToast = useCallback((text) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const openConfirm = useCallback((cfg) => {
    setConfirmState({ visible: true, ...cfg });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState({ visible: false });
  }, []);

  // Configure native background/silent-switch audio playback
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() => {});
  }, []);

  // Load persisted data from AsyncStorage
  useEffect(() => {
    (async () => {
      try {
        const [rawSongs, rawCols, rawArtists, rawFx, rawLikes, rawStats, rawTrash] = await Promise.all([
          AsyncStorage.getItem(STORAGE_SONGS),
          AsyncStorage.getItem(STORAGE_COLS),
          AsyncStorage.getItem(STORAGE_ARTISTS),
          AsyncStorage.getItem(STORAGE_FX),
          AsyncStorage.getItem(STORAGE_LIKES),
          AsyncStorage.getItem(STORAGE_STATS),
          AsyncStorage.getItem(STORAGE_TRASH),
        ]);
        if (rawSongs) {
          const parsedSongs = JSON.parse(rawSongs);
          if (Array.isArray(parsedSongs) && parsedSongs.length > 0) {
            setPlaylist(parsedSongs);
            setCurrentSongIndex(0);

            // Auto-scan previously imported songs that haven't had embedded tags extracted yet
            const needsScan = parsedSongs.some((s) => !s.tagsScanned);
            if (needsScan) {
              const enriched = await Promise.all(
                parsedSongs.map(async (song) => {
                  if (song.tagsScanned) return song;
                  const tags = await readAudioMetadataFromUri(song.uri, song.name);
                  const artists =
                    song.metadata?.artists?.length
                      ? song.metadata.artists
                      : tags.artists || [];
                  const albums =
                    song.metadata?.albums?.length
                      ? song.metadata.albums
                      : tags.albums || [];
                  const genres =
                    song.metadata?.genres?.length
                      ? song.metadata.genres
                      : tags.genres || [];
                  return {
                    ...song,
                    tagsScanned: true,
                    metadata: {
                      ...song.metadata,
                      title:
                        tags.title && song.metadata?.title === parseFileMeta(song.name).title
                          ? tags.title
                          : song.metadata?.title || tags.title || parseFileMeta(song.name).title,
                      artists,
                      artist: artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ",
                      albums,
                      album: albums.join(", "),
                      genres,
                      genre: genres.join(", "),
                      releaseType: song.metadata?.releaseType || tags.releaseType || "",
                      releaseDate: song.metadata?.releaseDate || tags.releaseDate || "",
                      year: song.metadata?.year || tags.year || "",
                      picture: song.metadata?.picture || tags.picture || null,
                      lyrics: song.metadata?.lyrics || tags.lyrics || "",
                    },
                  };
                })
              );
              setPlaylist(enriched);
            }
          }
        }
        if (rawCols) setCollections(JSON.parse(rawCols) || []);
        if (rawArtists) setArtistProfiles(JSON.parse(rawArtists) || {});
        if (rawFx) setFx((prev) => ({ ...prev, ...(JSON.parse(rawFx) || {}) }));
        if (rawLikes) setLikedIds(JSON.parse(rawLikes) || []);
        if (rawStats) {
          setPlayStats(normalizePlayStats(JSON.parse(rawStats)));
        }
        if (rawTrash) {
          const parsedTrash = JSON.parse(rawTrash);
          if (Array.isArray(parsedTrash)) {
            const cutoff = Date.now() - TRASH_RETENTION_MS;
            const kept = [];
            for (const item of parsedTrash) {
              if (item.deletedAt && item.deletedAt < cutoff) {
                if (item.uri) deletePersistedFile(item.uri);
              } else {
                kept.push(item);
              }
            }
            setTrashItems(kept.sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)));
          }
        }
      } catch {
        // ignore storage errors on first launch
      }
    })();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_SONGS, JSON.stringify(playlist)).catch(() => {});
  }, [playlist]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_COLS, JSON.stringify(collections)).catch(() => {});
  }, [collections]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_ARTISTS, JSON.stringify(artistProfiles)).catch(() => {});
  }, [artistProfiles]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_FX, JSON.stringify(fx)).catch(() => {});
  }, [fx]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_LIKES, JSON.stringify(likedIds)).catch(() => {});
  }, [likedIds]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_STATS, JSON.stringify(playStats)).catch(() => {});
  }, [playStats]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_TRASH, JSON.stringify(trashItems)).catch(() => {});
  }, [trashItems]);

  // Native Expo Audio Player
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const isPlaying = Boolean(status?.playing);
  const currentTime = Number.isFinite(status?.currentTime) ? status.currentTime : 0;
  const duration = Number.isFinite(status?.duration) ? status.duration : 0;

  const currentSong = currentSongIndex !== null ? playlist[currentSongIndex] : null;
  const isCurrentLiked = currentSong ? likedIds.includes(currentSong.id) : false;

  // Mini-player spinning disc & vinyl sleeve slide-out animation
  useEffect(() => {
    Animated.spring(miniSlide, {
      toValue: isPlaying ? 1 : 0,
      useNativeDriver: true,
      friction: 7,
      tension: 65,
    }).start();

    if (isPlaying) {
      miniSpinLoop.current = Animated.loop(
        Animated.timing(miniSpin, {
          toValue: 1,
          duration: 6200,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      miniSpinLoop.current.start();
    } else {
      miniSpinLoop.current?.stop();
    }
    return () => miniSpinLoop.current?.stop();
  }, [isPlaying, miniSpin, miniSlide]);

  const miniRotate = miniSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const miniDiscTranslateX = miniSlide.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 17],
  });

  const miniDiscOpacity = miniSlide.interpolate({
    inputRange: [0, 0.15, 1],
    outputRange: [0, 1, 1],
  });

  // Load audio source only when active song ID changes (editing metadata will NOT interrupt audio!)
  useEffect(() => {
    if (!currentSong) {
      loadedIdRef.current = null;
      try {
        player.pause();
      } catch {
        // ignore
      }
      return;
    }
    if (loadedIdRef.current === currentSong.id) return;
    loadedIdRef.current = currentSong.id;

    try {
      player.replace({ uri: currentSong.uri });
      player.setPlaybackRate(playbackRate);
      if (autoPlayEnabledRef.current) {
        player.play();
      }
    } catch {
      showToast("Không thể phát tệp âm thanh này");
    }
  }, [currentSong, player, playbackRate, showToast]);

  // Update playback rate dynamically
  useEffect(() => {
    try {
      player.setPlaybackRate(playbackRate);
    } catch {
      // ignore
    }
  }, [playbackRate, player]);

  // Update OS lock screen metadata
  useEffect(() => {
    if (!currentSong) return;
    try {
      player.setActiveForLockScreen(true, {
        title: currentSong.metadata?.title || currentSong.name,
        artist: currentSong.metadata?.artist || "Sonotheca",
        albumTitle: currentSong.metadata?.album || "Sonotheca",
        artworkUrl: currentSong.metadata?.picture || undefined,
      });
    } catch {
      // ignore if lock screen unsupported in Expo Go
    }
  }, [currentSong, player]);

  // Capture real duration into song metadata when loaded
  useEffect(() => {
    if (currentSong && duration > 0 && !currentSong.metadata?.duration) {
      setPlaylist((prev) =>
        prev.map((s) =>
          s.id === currentSong.id
            ? { ...s, metadata: { ...s.metadata, duration } }
            : s
        )
      );
    }
  }, [currentSong, duration]);

  // Listening Stats & History v2 tracker (play counts, daily/hourly rhythm & session history)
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

  const handleRemoveHistoryItem = (historyId) => {
    setPlayStats((prev) => removeHistoryItem(prev, historyId));
  };

  const requestClearHistory = () => {
    openConfirm({
      title: "Xóa toàn bộ lịch sử nghe?",
      message:
        "Các mốc thời gian phát gần đây sẽ được dọn sạch, nhưng bảng xếp hạng bài hát và tổng thời gian nghe vẫn được giữ lại.",
      confirmLabel: "Xóa lịch sử",
      danger: true,
      onConfirm: () => {
        setPlayStats((prev) => clearHistoryOnly(prev));
        closeConfirm();
        showToast("Đã xóa lịch sử nghe nhạc");
      },
    });
  };

  const requestResetStats = () => {
    openConfirm({
      title: "Đặt lại toàn bộ thống kê nghe?",
      message:
        "Toàn bộ lượt phát, thời gian nghe, chuỗi ngày và lịch sử sẽ trở về 0. Tệp nhạc và bộ sưu tập của bạn không bị ảnh hưởng.",
      confirmLabel: "Đặt lại thống kê",
      danger: true,
      onConfirm: () => {
        setPlayStats(normalizePlayStats(EMPTY_PLAY_STATS));
        closeConfirm();
        showToast("Đã đặt lại toàn bộ thống kê nghe");
      },
    });
  };

  const playSongAtIndex = useCallback(
    (index) => {
      if (index === null || index === undefined || index < 0 || index >= playlist.length) return;
      autoPlayEnabledRef.current = true;
      if (index === currentSongIndex) {
        try {
          player.play();
        } catch {
          // ignore
        }
        return;
      }
      setCurrentSongIndex(index);
    },
    [playlist.length, currentSongIndex, player]
  );

  const handlePlaySequence = (indices) => {
    const valid = (indices || []).filter((i) => i >= 0 && i < playlist.length);
    if (!valid.length) return;
    setShuffle(false);
    playSongAtIndex(valid[0]);
    setUpNextIds(valid.slice(1).map((i) => playlist[i].id));
    showToast(`Đang phát Top ${valid.length} bài hát của bạn`);
  };

  const handleNextSong = useCallback(
    (isAutoEnd = false) => {
      if (playlist.length === 0) return;
      autoPlayEnabledRef.current = true;
      if (isAutoEnd && repeatMode === "one") {
        player.seekTo(0).then(() => player.play()).catch(() => {});
        return;
      }
      if (upNextIds.length > 0) {
        const [nextId, ...rest] = upNextIds;
        const idx = playlist.findIndex((s) => s.id === nextId);
        setUpNextIds(rest);
        if (idx !== -1) {
          playSongAtIndex(idx);
          return;
        }
      }
      if (isAutoEnd && repeatMode === "off" && !shuffle && currentSongIndex === playlist.length - 1) {
        player.pause();
        return;
      }
      if (shuffle && playlist.length > 1) {
        let rand = currentSongIndex;
        while (rand === currentSongIndex) {
          rand = Math.floor(Math.random() * playlist.length);
        }
        playSongAtIndex(rand);
        return;
      }
      playSongAtIndex(((currentSongIndex ?? -1) + 1) % playlist.length);
    },
    [playlist, upNextIds, repeatMode, shuffle, currentSongIndex, player, playSongAtIndex]
  );

  const handlePrevSong = useCallback(() => {
    if (playlist.length === 0) return;
    autoPlayEnabledRef.current = true;
    if (currentTime > 3) {
      player.seekTo(0).catch(() => {});
      return;
    }
    if (shuffle && playlist.length > 1) {
      let rand = currentSongIndex;
      while (rand === currentSongIndex) {
        rand = Math.floor(Math.random() * playlist.length);
      }
      playSongAtIndex(rand);
      return;
    }
    playSongAtIndex(((currentSongIndex ?? 0) - 1 + playlist.length) % playlist.length);
  }, [playlist.length, currentTime, shuffle, currentSongIndex, player, playSongAtIndex]);

  // Auto-advance when song finishes
  const lastFinishedRef = useRef(false);
  useEffect(() => {
    if (status?.didJustFinish && !lastFinishedRef.current) {
      lastFinishedRef.current = true;
      handleNextSong(true);
    } else if (!status?.didJustFinish) {
      lastFinishedRef.current = false;
    }
  }, [status?.didJustFinish, handleNextSong]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      setSleepRemainingSec(null);
      try {
        player.pause();
      } catch {
        // ignore
      }
      showToast("Đã hết giờ hẹn — tạm dừng phát nhạc");
      return;
    }
    const t = setTimeout(() => setSleepRemainingSec((s) => (s === null ? null : Math.max(0, s - 1))), 1000);
    return () => clearTimeout(t);
  }, [sleepRemainingSec, player, showToast]);

  const togglePlay = () => {
    if (!currentSong) return;
    if (isPlaying) {
      player.pause();
    } else {
      autoPlayEnabledRef.current = true;
      player.play();
    }
  };

  // Smart Bulk Audio Importer (unlimited files, multi-layer auto-dedup, .lrc sidecar pairing & live progress!)
  const handlePickAudioFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["audio/*", "text/plain"],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;

      const lrcMap = new Map();
      const audioAssets = [];
      for (const asset of res.assets) {
        const name = asset.name || "";
        if (/\.lrc$/i.test(name)) {
          try {
            const lrcText = await new File(asset.uri).text();
            const base = name.replace(/\.[^/.]+$/, "").trim().toLowerCase();
            if (lrcText && base) lrcMap.set(base, lrcText.trim());
          } catch {
            // ignore unreadable lrc
          }
        } else {
          audioAssets.push(asset);
        }
      }

      if (audioAssets.length === 0) {
        showToast("Không có tệp âm thanh hợp lệ nào được chọn.");
        return;
      }

      const existingFileSigs = new Set(playlist.map((s) => buildFileSig(s.name, s.size)));
      const existingMetaSigs = new Set(
        playlist
          .map((s) => buildMetaSig(s.metadata?.title || s.name, s.metadata?.artist))
          .filter(Boolean)
      );

      const now = Date.now();
      const created = [];
      let skippedDuplicates = 0;

      for (let i = 0; i < audioAssets.length; i++) {
        const asset = audioAssets[i];
        const fileName = asset.name || `Track ${i + 1}.mp3`;
        setImportProgress({ current: i + 1, total: audioAssets.length, name: fileName });

        const fileSig = buildFileSig(fileName, asset.size || 0);
        if (existingFileSigs.has(fileSig)) {
          skippedDuplicates += 1;
          continue;
        }

        const ext = fileName.split(".").pop() || "mp3";
        const persistedUri = await persistPickedUri(asset.uri, "sonotheca_audio", ext);
        const parsed = parseFileMeta(fileName);
        const tags = await readAudioMetadataFromUri(persistedUri, fileName);

        const artists = tags.artists?.length ? tags.artists : parsed.artists;
        const albums = tags.albums?.length ? tags.albums : [];
        const genres = tags.genres?.length ? tags.genres : [];
        const finalTitle = tags.title || parsed.title;
        const finalArtist = artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ";

        const metaSig = buildMetaSig(finalTitle, finalArtist);
        if (metaSig && existingMetaSigs.has(metaSig)) {
          skippedDuplicates += 1;
          continue;
        }

        existingFileSigs.add(fileSig);
        if (metaSig) existingMetaSigs.add(metaSig);

        const baseName = fileName.replace(/\.[^/.]+$/, "").trim().toLowerCase();
        const pairedLrc = lrcMap.get(baseName) || "";

        created.push({
          id: makeId(),
          name: fileName,
          uri: persistedUri,
          size: asset.size || 0,
          addedAt: now + i,
          tagsScanned: true,
          metadata: {
            title: finalTitle,
            artists,
            artist: finalArtist,
            albums,
            album: albums.join(", "),
            genres,
            genre: genres.join(", "),
            releaseType: tags.releaseType || "",
            releaseDate: tags.releaseDate || "",
            year: tags.year || "",
            picture: tags.picture || null,
            lyrics: tags.lyrics || pairedLrc || "",
            duration: 0,
          },
        });
      }

      setImportProgress(null);

      if (created.length === 0) {
        showToast(
          skippedDuplicates > 0
            ? `Đã bỏ qua ${skippedDuplicates} bài trùng lặp — thư viện đã có đủ!`
            : "Không có bài hát mới nào được thêm."
        );
        return;
      }

      setPlaylist((prev) => {
        const next = [...prev, ...created];
        if (currentSongIndex === null && next.length > 0) setCurrentSongIndex(0);
        return next;
      });
      const coverCount = created.filter((c) => c.metadata.picture).length;
      const lyricsCount = created.filter((c) => c.metadata.lyrics).length;
      showToast(
        `Đã thêm ${created.length} bài${
          skippedDuplicates > 0 ? ` • lọc ${skippedDuplicates} trùng` : ""
        }${coverCount ? ` • ${coverCount} ảnh bìa` : ""}${
          lyricsCount ? ` • ${lyricsCount} lời` : ""
        }`
      );
    } catch {
      setImportProgress(null);
      showToast("Không thể mở trình chọn tệp âm thanh");
    }
  };

  const formatMobileMb = (songs) => {
    const bytes = (songs || []).reduce((sum, s) => sum + (s?.size || 0), 0);
    if (!bytes) return "";
    const mb = bytes / (1024 * 1024);
    return mb < 0.1 ? "<0.1 MB" : `${mb.toFixed(1)} MB`;
  };

  const deleteAudioFilesForSongs = (targets, remainingSongs = [], remainingTrash = []) => {
    const keptUris = new Set([
      ...remainingSongs.map((s) => s.uri).filter(Boolean),
      ...remainingTrash.map((s) => s.uri).filter(Boolean),
    ]);
    const keptCovers = new Set([
      ...remainingSongs.map((s) => s.metadata?.picture).filter(Boolean),
      ...remainingTrash.map((s) => s.metadata?.picture).filter(Boolean),
      ...collections.map((c) => c.cover).filter(Boolean),
    ]);
    let count = 0;
    for (const song of targets) {
      if (song.uri && !keptUris.has(song.uri)) {
        if (deletePersistedFile(song.uri)) count += 1;
      }
      if (song.metadata?.picture && !keptCovers.has(song.metadata.picture)) {
        deletePersistedFile(song.metadata.picture);
      }
    }
    return count;
  };

  // Move songs into Sonotheca Trash (default safe mode) OR permanently delete files (opt-in 2-step confirm!)
  const executeMobileDeleteSongs = (ids, { deleteOriginalFiles = false } = {}) => {
    const idSet = new Set(ids || []);
    if (idSet.size === 0) return;

    const targets = playlist.filter((s) => idSet.has(s.id));
    const curId = currentSong?.id;
    if (curId && idSet.has(curId)) {
      try {
        player.pause();
      } catch {
        // ignore
      }
    }

    const remainingSongs = playlist.filter((s) => !idSet.has(s.id));
    const totalMb = formatMobileMb(targets);

    if (deleteOriginalFiles) {
      const deletedFiles = deleteAudioFilesForSongs(targets, remainingSongs, trashItems);
      setPlaylist(remainingSongs);
      if (remainingSongs.length === 0) setCurrentSongIndex(null);
      else if (curId) {
        const idx = remainingSongs.findIndex((s) => s.id === curId);
        setCurrentSongIndex(idx !== -1 ? idx : 0);
      }
      setCollections((prev) =>
        prev.map((c) => ({ ...c, songIds: (c.songIds || []).filter((id) => !idSet.has(id)) }))
      );
      setLikedIds((prev) => prev.filter((id) => !idSet.has(id)));
      setUpNextIds((prev) => prev.filter((id) => !idSet.has(id)));
      setSelectedIds([]);
      setSelectionMode(false);
      showToast(
        deletedFiles > 0
          ? `Đã xóa vĩnh viễn ${targets.length} bài & ${deletedFiles} tệp gốc${totalMb ? ` (${totalMb})` : ""}`
          : `Đã xóa vĩnh viễn ${targets.length} bài hát`
      );
      return;
    }

    // Default: move into Sonotheca Trash (preserving audio file, likes & collections for 30-day recovery!)
    const likedSet = new Set(likedIds);
    const now = Date.now();
    const trashed = targets.map((s) => ({
      ...s,
      deletedAt: now,
      wasLiked: likedSet.has(s.id),
      collectionIds: collections.filter((c) => (c.songIds || []).includes(s.id)).map((c) => c.id),
    }));

    setTrashItems((prev) => [...trashed, ...prev.filter((t) => !idSet.has(t.id))]);
    setPlaylist(remainingSongs);
    if (remainingSongs.length === 0) setCurrentSongIndex(null);
    else if (curId) {
      const idx = remainingSongs.findIndex((s) => s.id === curId);
      setCurrentSongIndex(idx !== -1 ? idx : 0);
    }
    setCollections((prev) =>
      prev.map((c) => ({ ...c, songIds: (c.songIds || []).filter((id) => !idSet.has(id)) }))
    );
    setLikedIds((prev) => prev.filter((id) => !idSet.has(id)));
    setUpNextIds((prev) => prev.filter((id) => !idSet.has(id)));
    setSelectedIds([]);
    setSelectionMode(false);
    showToast(
      targets.length === 1
        ? "Đã chuyển 1 bài vào Thùng rác (có thể khôi phục)"
        : `Đã chuyển ${targets.length} bài vào Thùng rác (có thể khôi phục)`
    );
  };

  const handleRestoreTrashItems = (trashIds) => {
    const idSet = new Set(trashIds || []);
    if (idSet.size === 0) return;
    const restoring = trashItems.filter((t) => idSet.has(t.id));
    if (!restoring.length) return;

    const cleanSongs = restoring.map((item) => {
      const copy = { ...item };
      delete copy.deletedAt;
      delete copy.wasLiked;
      delete copy.collectionIds;
      return copy;
    });

    setPlaylist((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const next = [...prev, ...cleanSongs.filter((s) => !existingIds.has(s.id))];
      if (currentSongIndex === null && next.length > 0) setCurrentSongIndex(0);
      return next;
    });

    const restoredLikes = restoring.filter((t) => t.wasLiked).map((t) => t.id);
    if (restoredLikes.length) {
      setLikedIds((prev) => [...new Set([...prev, ...restoredLikes])]);
    }

    const colMap = new Map();
    restoring.forEach((t) => {
      (t.collectionIds || []).forEach((cId) => {
        if (!colMap.has(cId)) colMap.set(cId, []);
        colMap.get(cId).push(t.id);
      });
    });
    if (colMap.size > 0) {
      setCollections((prev) =>
        prev.map((c) => {
          const addIds = colMap.get(c.id);
          return addIds?.length
            ? { ...c, songIds: [...new Set([...(c.songIds || []), ...addIds])] }
            : c;
        })
      );
    }

    setTrashItems((prev) => prev.filter((t) => !idSet.has(t.id)));
    showToast(`Đã khôi phục ${restoring.length} bài hát về thư viện!`);
  };

  const requestPermanentDeleteTrash = (trashIds) => {
    const ids = [...new Set(trashIds || [])];
    if (!ids.length) return;
    const targets = ids.map((id) => trashItems.find((t) => t.id === id)).filter(Boolean);
    const names = targets.map((s) => s.metadata?.title || s.name);
    const totalMb = formatMobileMb(targets);

    openConfirm({
      title:
        ids.length === 1
          ? "Xóa vĩnh viễn bài hát này?"
          : `Dọn sạch ${ids.length} bài trong Thùng rác?`,
      message: `Tệp nhạc gốc lưu trên máy${
        totalMb ? ` (${totalMb})` : ""
      } sẽ bị xóa vĩnh viễn để giải phóng bộ nhớ và KHÔNG THỂ khôi phục nữa.`,
      items: names,
      confirmLabel: ids.length === 1 ? "Xóa vĩnh viễn" : `Xóa vĩnh viễn (${ids.length})`,
      danger: true,
      onConfirm: () => {
        const idSet = new Set(ids);
        const remainingTrash = trashItems.filter((t) => !idSet.has(t.id));
        const deletedFiles = deleteAudioFilesForSongs(targets, playlist, remainingTrash);
        setTrashItems(remainingTrash);
        closeConfirm();
        showToast(
          deletedFiles > 0
            ? `Đã xóa vĩnh viễn ${ids.length} bài & giải phóng ${totalMb || `${deletedFiles} tệp`}`
            : `Đã xóa vĩnh viễn ${ids.length} bài khỏi Thùng rác`
        );
      },
    });
  };

  // One-click Library Deduplication Scanner
  const handleScanRemoveDuplicates = () => {
    if (playlist.length < 2) {
      showToast("Thư viện không có bài hát trùng lặp.");
      return;
    }
    const seenFile = new Set();
    const seenMeta = new Set();
    const dupIds = [];
    const dupNames = [];

    for (const song of playlist) {
      const fSig = buildFileSig(song.name, song.size);
      const mSig = buildMetaSig(song.metadata?.title || song.name, song.metadata?.artist);
      if (seenFile.has(fSig) || (mSig && seenMeta.has(mSig))) {
        dupIds.push(song.id);
        dupNames.push(song.metadata?.title || song.name);
      } else {
        seenFile.add(fSig);
        if (mSig) seenMeta.add(mSig);
      }
    }

    if (dupIds.length === 0) {
      showToast("Thư viện hoàn toàn sạch — không có bài hát trùng lặp!");
      return;
    }

    const dupTargets = dupIds.map((id) => playlist.find((s) => s.id === id)).filter(Boolean);
    const totalMb = formatMobileMb(dupTargets);
    openConfirm({
      title: `Tìm thấy ${dupIds.length} bài hát trùng lặp`,
      message:
        "Các bản sao trùng lặp sẽ được chuyển vào Thùng rác Sonotheca (có thể khôi phục trong 30 ngày).",
      items: dupNames,
      confirmLabel: `Chuyển ${dupIds.length} bài vào Thùng rác`,
      danger: true,
      checkboxOption: {
        label: `Xóa ngay vĩnh viễn tệp gốc (bỏ qua Thùng rác${totalMb ? ` • ${totalMb}` : ""})`,
        description: "Xóa lập tức tệp trùng khỏi bộ nhớ máy để giải phóng dung lượng ngay.",
        warning: "Cảnh báo: Tệp nhạc trùng sẽ bị xóa vĩnh viễn, không vào Thùng rác!",
        confirmLabelWhenChecked: `Xóa vĩnh viễn ${dupIds.length} bài`,
        finalConfirmLabel: "Tôi hiểu, xóa vĩnh viễn",
      },
      onConfirm: (opts) => {
        executeMobileDeleteSongs(dupIds, opts);
        closeConfirm();
      },
    });
  };

  // Export & Import Backup (.sonotheca.json compatible with Web!)
  const handleExportBackup = async () => {
    try {
      const songRefOf = (id) => {
        const s = playlist.find((x) => x.id === id);
        if (!s) return null;
        return {
          id: s.id,
          name: s.name,
          size: s.size || 0,
          title: s.metadata?.title || "",
          artist: s.metadata?.artist || "",
        };
      };
      const payload = {
        format: "sonotheca-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        fx,
        artistProfiles,
        playStats,
        likedSongs: likedIds.map(songRefOf).filter(Boolean),
        collections: collections.map((c) => ({
          ...c,
          songRefs: (c.songIds || []).map(songRefOf).filter(Boolean),
        })),
      };
      const jsonText = JSON.stringify(payload, null, 2);
      await Share.share({
        title: "Sonotheca Backup (.sonotheca.json)",
        message: jsonText,
      });
      showToast("Đã mở chia sẻ bản sao lưu Sonotheca!");
    } catch {
      showToast("Không thể xuất bản sao lưu.");
    }
  };

  const handleImportBackup = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/plain", "*/*"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      const text = await new File(res.assets[0].uri).text();
      const data = JSON.parse(text);
      if (!data || data.format !== "sonotheca-backup") {
        showToast("Tệp không đúng định dạng sao lưu Sonotheca.");
        return;
      }

      const byId = new Map(playlist.map((s) => [s.id, s.id]));
      const byFileSig = new Map(playlist.map((s) => [buildFileSig(s.name, s.size), s.id]));
      const byMetaSig = new Map(
        playlist
          .map((s) => [buildMetaSig(s.metadata?.title || s.name, s.metadata?.artist), s.id])
          .filter(([k]) => Boolean(k))
      );

      const resolveSongId = (ref) => {
        if (!ref) return null;
        if (typeof ref === "string") return byId.get(ref) || null;
        if (ref.id && byId.has(ref.id)) return byId.get(ref.id);
        const fSig = buildFileSig(ref.name, ref.size);
        if (byFileSig.has(fSig)) return byFileSig.get(fSig);
        const mSig = buildMetaSig(ref.title || ref.name, ref.artist);
        if (mSig && byMetaSig.has(mSig)) return byMetaSig.get(mSig);
        return null;
      };

      if (data.fx && typeof data.fx === "object") {
        setFx((prev) => ({
          ...prev,
          themeId: data.fx.themeId || prev.themeId,
          surfaceId: data.fx.surfaceId || prev.surfaceId,
          vinylStyle: data.fx.vinylStyle || prev.vinylStyle,
          showTonearm:
            typeof data.fx.showTonearm === "boolean" ? data.fx.showTonearm : prev.showTonearm,
        }));
      }
      if (data.artistProfiles && typeof data.artistProfiles === "object") {
        setArtistProfiles((prev) => ({ ...prev, ...data.artistProfiles }));
      }
      if (data.playStats && typeof data.playStats === "object") {
        setPlayStats((prev) => mergePlayStats(prev, data.playStats));
      }
      if (Array.isArray(data.likedSongs)) {
        const matched = data.likedSongs.map(resolveSongId).filter(Boolean);
        if (matched.length > 0) setLikedIds((prev) => [...new Set([...prev, ...matched])]);
      }
      if (Array.isArray(data.collections) && data.collections.length > 0) {
        setCollections((prev) => {
          const map = new Map(prev.map((c) => [c.id, c]));
          for (const col of data.collections) {
            const refs = Array.isArray(col.songRefs) ? col.songRefs : col.songIds || [];
            const resolvedIds = [...new Set(refs.map(resolveSongId).filter(Boolean))];
            const clean = {
              id: col.id || makeId(),
              name: col.name || "Bộ sưu tập",
              type: col.type || "playlist",
              artist: col.artist || "",
              releaseDate: col.releaseDate || "",
              description: col.description || "",
              cover: col.cover || null,
              songIds: resolvedIds,
              createdAt: col.createdAt || Date.now(),
            };
            map.set(clean.id, clean);
          }
          return [...map.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        });
      }

      showToast("Đã khôi phục dữ liệu từ bản sao lưu Sonotheca!");
    } catch {
      showToast("Không thể đọc tệp sao lưu .sonotheca.json.");
    }
  };

  // Manual re-scan of all library files to extract embedded album, cover art, lyrics
  const handleRescanAllTags = async () => {
    if (!playlist.length) return;
    showToast(`Đang quét thẻ từ ${playlist.length} tệp nhạc...`);
    let foundCovers = 0;
    let foundLyrics = 0;
    const updated = await Promise.all(
      playlist.map(async (song) => {
        const tags = await readAudioMetadataFromUri(song.uri, song.name);
        if (tags.picture) foundCovers++;
        if (tags.lyrics) foundLyrics++;
        const artists = tags.artists?.length ? tags.artists : song.metadata?.artists || [];
        const albums = tags.albums?.length ? tags.albums : song.metadata?.albums || [];
        const genres = tags.genres?.length ? tags.genres : song.metadata?.genres || [];
        return {
          ...song,
          tagsScanned: true,
          metadata: {
            ...song.metadata,
            title: tags.title || song.metadata?.title || parseFileMeta(song.name).title,
            artists,
            artist: artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ",
            albums,
            album: albums.join(", "),
            genres,
            genre: genres.join(", "),
            releaseType: tags.releaseType || song.metadata?.releaseType || "",
            releaseDate: tags.releaseDate || song.metadata?.releaseDate || "",
            year: tags.year || song.metadata?.year || "",
            picture: tags.picture || song.metadata?.picture || null,
            lyrics: tags.lyrics || song.metadata?.lyrics || "",
          },
        };
      })
    );
    setPlaylist(updated);
    showToast(`Quét xong! Tìm thấy ${foundCovers} ảnh bìa & ${foundLyrics} lời bài hát.`);
  };

  // Dynamic quick-pick suggestions
  const suggestions = useMemo(() => {
    const artistSet = new Set();
    const albumSet = new Set();
    const genreSet = new Set(GENRE_SUGGESTIONS);
    playlist.forEach((s) => {
      (s.metadata?.artists || []).forEach((a) => a && a !== "Nghệ sĩ chưa rõ" && artistSet.add(a));
      (s.metadata?.albums || []).forEach((alb) => alb && albumSet.add(alb));
      (s.metadata?.genres || []).forEach((g) => g && genreSet.add(g));
    });
    collections.forEach((c) => {
      splitMultiValues(c.artist, true).forEach((a) => artistSet.add(a));
      if (c.type !== "playlist" && c.name) albumSet.add(c.name);
    });
    return {
      artists: [...artistSet].sort((a, b) => a.localeCompare(b, "vi")),
      albums: [...albumSet].sort((a, b) => a.localeCompare(b, "vi")),
      genres: [...genreSet],
    };
  }, [playlist, collections]);

  const handleSaveSongMeta = async (songId, patch) => {
    const target = playlist.find((s) => s.id === songId);
    const mergedMeta = target ? { ...target.metadata, ...patch } : patch;

    setPlaylist((prev) =>
      prev.map((s) => (s.id === songId ? { ...s, metadata: { ...s.metadata, ...patch } } : s))
    );

    if (target) {
      const wrote = await writeId3TagsToMp3Uri(target.uri, target.name, mergedMeta);
      showToast(wrote ? "Đã lưu thông tin vào thẻ ID3 của tệp .mp3" : "Đã cập nhật thông tin bài hát");
    } else {
      showToast("Đã cập nhật thông tin bài hát");
    }
  };

  // Batch update artist info across ALL matching songs + write ID3v2.3 directly to every .mp3 file on device!
  const handleSaveArtistInfo = async (
    oldArtistName,
    { newName, avatar, bio, syncGenres = [], applyAvatarToMissing = false }
  ) => {
    const cleanedNew = String(newName || "").trim();
    if (!cleanedNew) return;
    const oldKey = String(oldArtistName || "").trim().toLowerCase();
    const newKey = cleanedNew.toLowerCase();
    const isUnknown = oldArtistName === "Nghệ sĩ chưa rõ";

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

    const affected = playlist.filter((song) => {
      const list = (song.metadata?.artists || []).filter((a) => a && a !== "Nghệ sĩ chưa rõ");
      if (isUnknown) return list.length === 0;
      return list.some((a) => a.trim().toLowerCase() === oldKey);
    });

    const nextPlaylist = playlist.map((song) => {
      if (!affected.some((a) => a.id === song.id)) return song;
      const curArtists = (song.metadata?.artists || []).filter((a) => a && a !== "Nghệ sĩ chưa rõ");
      const nextArtists = isUnknown
        ? [cleanedNew]
        : [...new Set(curArtists.map((a) => (a.trim().toLowerCase() === oldKey ? cleanedNew : a)))];
      const nextGenres = syncGenres.length
        ? [...new Set([...(song.metadata?.genres || []), ...syncGenres])]
        : song.metadata?.genres || [];
      const nextPicture =
        applyAvatarToMissing && avatar && !song.metadata?.picture ? avatar : song.metadata?.picture || null;

      return {
        ...song,
        metadata: {
          ...song.metadata,
          artists: nextArtists,
          artist: nextArtists.join(", "),
          genres: nextGenres,
          genre: nextGenres.join(", "),
          picture: nextPicture,
        },
      };
    });

    setPlaylist(nextPlaylist);

    if (!isUnknown && oldKey !== newKey) {
      setCollections((prev) =>
        prev.map((c) => {
          const cArts = splitMultiValues(c.artist, true);
          if (!cArts.some((a) => a.trim().toLowerCase() === oldKey)) return c;
          const nextArts = [...new Set(cArts.map((a) => (a.trim().toLowerCase() === oldKey ? cleanedNew : a)))];
          return { ...c, artist: nextArts.join(", ") };
        })
      );
    }

    let mp3Written = 0;
    for (const updatedSong of nextPlaylist) {
      if (!affected.some((a) => a.id === updatedSong.id)) continue;
      const wrote = await writeId3TagsToMp3Uri(
        updatedSong.uri,
        updatedSong.name,
        updatedSong.metadata
      );
      if (wrote) mp3Written += 1;
    }

    if (selectedArtistKey === oldKey) {
      setSelectedArtistKey(newKey);
    }

    showToast(
      mp3Written > 0
        ? `Đã lưu ca sĩ "${cleanedNew}" & ghi ID3 vào ${mp3Written}/${affected.length} tệp .mp3!`
        : `Đã cập nhật ca sĩ "${cleanedNew}" cho ${affected.length} bài hát`
    );
  };

  const handleSaveCollection = (col, { syncToSongs = false, applyCoverToMissing = false } = {}) => {
    setCollections((prev) => {
      const exists = prev.some((c) => c.id === col.id);
      return exists ? prev.map((c) => (c.id === col.id ? col : c)) : [col, ...prev];
    });
    if ((syncToSongs || applyCoverToMissing) && col.songIds?.length) {
      const typeLabel = COLLECTION_TYPES.find((c) => c.id === col.type)?.label || "Album";
      const idSet = new Set(col.songIds);
      setPlaylist((prev) =>
        prev.map((s) => {
          if (!idSet.has(s.id)) return s;
          const nextMeta = { ...s.metadata };
          if (syncToSongs && col.type !== "playlist") {
            const mergedAlbums = [...new Set([...(nextMeta.albums || []), col.name])];
            nextMeta.albums = mergedAlbums;
            nextMeta.album = mergedAlbums.join(", ");
            nextMeta.releaseType = typeLabel;
            if (col.releaseDate) nextMeta.releaseDate = col.releaseDate;
            if (col.artist) {
              const mergedArtists = [...new Set([...(nextMeta.artists || []), ...splitMultiValues(col.artist, true)])];
              nextMeta.artists = mergedArtists;
              nextMeta.artist = mergedArtists.join(", ");
            }
          }
          if (applyCoverToMissing && col.cover && !nextMeta.picture) {
            nextMeta.picture = col.cover;
          }
          return { ...s, metadata: nextMeta };
        })
      );
    }
    showToast(`Đã lưu "${col.name}"`);
  };

  const requestDeleteSongs = (ids) => {
    const unique = [...new Set(ids)];
    if (!unique.length) return;
    const targets = unique.map((id) => playlist.find((s) => s.id === id)).filter(Boolean);
    const names = targets.map((s) => s.metadata?.title || s.name);
    const totalMb = formatMobileMb(targets);

    openConfirm({
      title:
        unique.length === 1
          ? "Chuyển bài hát vào Thùng rác?"
          : `Chuyển ${unique.length} bài hát vào Thùng rác?`,
      message:
        "Bài hát cùng tệp âm thanh sẽ được giữ an toàn trong Thùng rác Sonotheca (30 ngày) để bạn khôi phục bất cứ lúc nào.",
      items: names,
      confirmLabel: unique.length === 1 ? "Vào Thùng rác" : `Vào Thùng rác (${unique.length})`,
      danger: true,
      checkboxOption: {
        label:
          unique.length === 1
            ? `Xóa vĩnh viễn ngay tệp gốc (bỏ qua Thùng rác${totalMb ? ` • ${totalMb}` : ""})`
            : `Xóa vĩnh viễn ngay ${unique.length} tệp gốc (bỏ qua Thùng rác${totalMb ? ` • ${totalMb}` : ""})`,
        description: "Xóa ngay tệp âm thanh khỏi bộ nhớ máy để giải phóng dung lượng.",
        warning: "Cảnh báo: Tệp sẽ bị xóa vĩnh viễn, KHÔNG nằm trong Thùng rác và không thể khôi phục!",
        confirmLabelWhenChecked: unique.length === 1 ? "Xóa vĩnh viễn" : `Xóa vĩnh viễn (${unique.length})`,
        finalConfirmLabel: "Tôi hiểu, xóa vĩnh viễn",
      },
      onConfirm: (opts) => {
        executeMobileDeleteSongs(unique, opts);
        closeConfirm();
      },
    });
  };

  const requestClearAll = () => {
    if (!playlist.length) return;
    const targets = [...playlist];
    const allIds = targets.map((s) => s.id);
    const totalMb = formatMobileMb(targets);
    openConfirm({
      title: `Chuyển toàn bộ ${playlist.length} bài vào Thùng rác?`,
      message:
        "Toàn bộ bài hát sẽ được đưa vào Thùng rác Sonotheca (giữ 30 ngày để khôi phục).",
      confirmLabel: `Vào Thùng rác (${playlist.length})`,
      danger: true,
      checkboxOption: {
        label: `Xóa vĩnh viễn ngay toàn bộ ${targets.length} tệp gốc (bỏ qua Thùng rác${totalMb ? ` • ${totalMb}` : ""})`,
        description: "Dọn sạch toàn bộ tệp âm thanh khỏi bộ nhớ máy ngay lập tức.",
        warning: "Cảnh báo: Toàn bộ tệp âm thanh sẽ bị xóa vĩnh viễn và không thể khôi phục!",
        confirmLabelWhenChecked: "Xóa vĩnh viễn tất cả",
        finalConfirmLabel: "Tôi hiểu, xóa vĩnh viễn",
      },
      onConfirm: (opts) => {
        executeMobileDeleteSongs(allIds, opts);
        closeConfirm();
      },
    });
  };

  const requestDeleteCollection = (col) => {
    const typeLabel =
      COLLECTION_TYPES.find((c) => c.id === col.type)?.label || "Album";
    openConfirm({
      title: `Xóa ${typeLabel} "${col.name}"?`,
      message:
        col.type !== "playlist"
          ? `${typeLabel} sẽ bị xóa và gỡ khỏi thẻ Album của các bài hát liên quan (các bài hát gốc trong thư viện vẫn được giữ nguyên).`
          : "Playlist sẽ bị xóa, các bài hát gốc trong thư viện vẫn được giữ nguyên.",
      confirmLabel: `Xóa ${typeLabel}`,
      danger: true,
      onConfirm: () => {
        if (!col.isVirtual) {
          setCollections((prev) => prev.filter((c) => c.id !== col.id));
        }
        // Strip album tag from matching songs so deleted albums never reappear as virtual albums
        if (col.type !== "playlist" && col.name) {
          const targetKey = col.name.trim().toLowerCase();
          setPlaylist((prev) =>
            prev.map((s) => {
              const albums = s.metadata?.albums || [];
              if (!albums.some((a) => a.trim().toLowerCase() === targetKey)) return s;
              const nextAlbums = albums.filter((a) => a.trim().toLowerCase() !== targetKey);
              return {
                ...s,
                metadata: {
                  ...s.metadata,
                  albums: nextAlbums,
                  album: nextAlbums.join(", "),
                },
              };
            })
          );
        }
        if (activeCollectionId === col.id) {
          setActiveCollectionId(null);
          setColReorderMode(false);
        }
        closeConfirm();
        showToast(`Đã xóa ${typeLabel} "${col.name}"`);
      },
    });
  };

  // Reorder tracks in the main Library without interrupting playback
  const movePlaylistSong = (songId, delta) => {
    const fromIdx = playlist.findIndex((s) => s.id === songId);
    const toIdx = fromIdx + delta;
    if (fromIdx === -1 || toIdx < 0 || toIdx >= playlist.length) return;
    const playingId = currentSongIndex !== null ? playlist[currentSongIndex]?.id : null;
    const next = [...playlist];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setPlaylist(next);
    if (playingId) {
      const nextPlayingIdx = next.findIndex((s) => s.id === playingId);
      if (nextPlayingIdx !== -1) setCurrentSongIndex(nextPlayingIdx);
    }
  };

  // Reorder tracks inside any Album / Playlist (auto-promotes virtual albums to persist order!)
  const moveCollectionSong = (col, trackIds, index, delta) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= trackIds.length) return;
    const nextIds = [...trackIds];
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIdx, 0, moved);

    if (col.isVirtual) {
      const newCol = {
        id: makeId(),
        name: col.name,
        type: col.type || "album",
        artist: col.artist || "",
        releaseDate: col.releaseDate || "",
        description: "",
        cover: col.cover || null,
        songIds: nextIds,
        createdAt: Date.now(),
      };
      setCollections((prev) => [newCol, ...prev]);
      setActiveCollectionId(newCol.id);
    } else {
      setCollections((prev) =>
        prev.map((c) => (c.id === col.id ? { ...c, songIds: nextIds } : c))
      );
    }
  };

  const toggleLike = (songId) => {
    if (!songId) return;
    setLikedIds((prev) => (prev.includes(songId) ? prev.filter((id) => id !== songId) : [...prev, songId]));
  };

  const addSongsToCollection = (colId, ids) => {
    setCollections((prev) =>
      prev.map((c) =>
        c.id === colId ? { ...c, songIds: [...new Set([...(c.songIds || []), ...ids])] } : c
      )
    );
    const col = collections.find((c) => c.id === colId);
    showToast(`Đã thêm ${ids.length} bài vào "${col?.name || "bộ sưu tập"}"`);
  };

  // Filtered Library Songs
  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return playlist
      .map((song, idx) => ({ ...song, originalIndex: idx }))
      .filter((s) => {
        if (onlyLiked && !likedIds.includes(s.id)) return false;
        if (onlyLyrics && !s.metadata?.lyrics?.trim()) return false;
        if (filterArtist && !(s.metadata?.artists || []).includes(filterArtist)) return false;
        if (filterAlbum && !(s.metadata?.albums || []).includes(filterAlbum)) return false;
        if (filterGenre && !(s.metadata?.genres || []).includes(filterGenre)) return false;
        if (filterType && (s.metadata?.releaseType || "").toLowerCase() !== filterType.toLowerCase()) return false;
        if (!q) return true;
        return (
          (s.metadata?.title || s.name).toLowerCase().includes(q) ||
          (s.metadata?.artist || "").toLowerCase().includes(q) ||
          (s.metadata?.album || "").toLowerCase().includes(q) ||
          (s.metadata?.genre || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "custom") return a.originalIndex - b.originalIndex;
        if (sortBy === "artist") {
          return (a.metadata?.artist || "").localeCompare(b.metadata?.artist || "", "vi");
        }
        if (sortBy === "recent") return (b.addedAt || 0) - (a.addedAt || 0);
        return (a.metadata?.title || a.name).localeCompare(b.metadata?.title || b.name, "vi");
      });
  }, [playlist, searchQuery, onlyLiked, onlyLyrics, filterArtist, filterAlbum, filterGenre, filterType, likedIds, sortBy]);

  const activeFilterCount = [filterArtist, filterAlbum, filterGenre, filterType, onlyLiked ? "1" : "", onlyLyrics ? "1" : ""].filter(Boolean).length;

  // Alphabetical A-Z section headers for Mobile Library (default when sortBy === "title")
  const librarySections = useMemo(() => {
    if (filteredSongs.length === 0) return [];
    if (sortBy !== "title") {
      return [{ title: "", data: filteredSongs }];
    }
    const groups = new Map();
    filteredSongs.forEach((song) => {
      const displayName = (song.metadata?.title || song.name || "#").trim();
      const firstChar = (displayName[0] || "#").toUpperCase();
      let key;
      if (/[0-9]/.test(firstChar)) {
        key = "0-9";
      } else {
        const normalized = firstChar
          .replace(/Đ/g, "D")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        key = /^[A-Z]$/.test(normalized) ? normalized : "#";
      }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(song);
    });

    const sortedKeys = [...groups.keys()].sort((a, b) => {
      if (a === "0-9") return -1;
      if (b === "0-9") return 1;
      if (a === "#") return 1;
      if (b === "#") return -1;
      return a.localeCompare(b, "vi");
    });

    return sortedKeys.map((key) => ({ title: key, data: groups.get(key) }));
  }, [filteredSongs, sortBy]);

  // Collections Gallery (user-created + virtual albums with smart type detection)
  const rawAllCollections = useMemo(() => {
    const names = new Set(collections.map((c) => c.name.trim().toLowerCase()));
    const virtualMap = new Map();
    playlist.forEach((s) => {
      (s.metadata?.albums || []).forEach((alb) => {
        const key = alb.trim().toLowerCase();
        if (!key || names.has(key)) return;
        if (!virtualMap.has(key)) {
          virtualMap.set(key, {
            id: `virtual::${key}`,
            isVirtual: true,
            name: alb.trim(),
            type: guessCollectionType(s.metadata?.releaseType),
            artist: s.metadata?.artist || "",
            releaseDate: s.metadata?.releaseDate || s.metadata?.year || "",
            cover: s.metadata?.picture || null,
            songIds: [],
            createdAt: s.addedAt || 0,
          });
        }
        const item = virtualMap.get(key);
        item.songIds.push(s.id);
        if (!item.cover && s.metadata?.picture) item.cover = s.metadata.picture;
      });
    });
    return [...collections, ...virtualMap.values()];
  }, [collections, playlist]);

  const collectionFilterMeta = useMemo(() => {
    const artistSet = new Set();
    const yearSet = new Set();
    const typeCounts = new Map();
    rawAllCollections.forEach((c) => {
      typeCounts.set(c.type, (typeCounts.get(c.type) || 0) + 1);
      if (c.artist && c.artist !== "Nghệ sĩ chưa rõ") {
        c.artist
          .split(/[,;]+/)
          .map((a) => a.trim())
          .filter(Boolean)
          .forEach((a) => artistSet.add(a));
      }
      const yr = extractReleaseYear(c.releaseDate);
      if (yr) yearSet.add(yr);
    });
    return {
      artists: [...artistSet].sort((a, b) => a.localeCompare(b, "vi")),
      years: [...yearSet].sort((a, b) => b.localeCompare(a)),
      typeCounts,
    };
  }, [rawAllCollections]);

  const activeColFilterCount = [
    colArtistFilter,
    colYearFilter,
    colTypeFilter !== "all" ? colTypeFilter : "",
  ].filter(Boolean).length;

  const allCollections = useMemo(() => {
    const q = colSearch.trim().toLowerCase();
    return rawAllCollections
      .filter((c) => {
        if (colTypeFilter !== "all" && c.type !== colTypeFilter) return false;
        if (colArtistFilter) {
          const arts = String(c.artist || "")
            .split(/[,;]+/)
            .map((a) => a.trim().toLowerCase());
          if (!arts.includes(colArtistFilter.toLowerCase())) return false;
        }
        if (colYearFilter && extractReleaseYear(c.releaseDate) !== colYearFilter) return false;
        if (q) {
          const typeLbl = (COLLECTION_TYPES.find((t) => t.id === c.type)?.label || "").toLowerCase();
          if (
            !String(c.name || "").toLowerCase().includes(q) &&
            !String(c.artist || "").toLowerCase().includes(q) &&
            !typeLbl.includes(q) &&
            !String(c.releaseDate || "").toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (colSortBy === "name_desc") return String(b.name || "").localeCompare(String(a.name || ""), "vi");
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
          const cmp = String(a.artist || "zzz").localeCompare(String(b.artist || "zzz"), "vi");
          if (cmp !== 0) return cmp;
          return String(a.name || "").localeCompare(String(b.name || ""), "vi");
        }
        if (colSortBy === "created_desc") return (b.createdAt || 0) - (a.createdAt || 0);
        return String(a.name || "").localeCompare(String(b.name || ""), "vi");
      });
  }, [rawAllCollections, colTypeFilter, colSearch, colArtistFilter, colYearFilter, colSortBy]);

  const activeCollection = useMemo(
    () => rawAllCollections.find((c) => c.id === activeCollectionId) || null,
    [rawAllCollections, activeCollectionId]
  );

  // Real-time Artist Statistics across ALL songs (supports multi-artist songs)
  const artistStats = useMemo(() => {
    const map = new Map();
    playlist.forEach((song, originalIndex) => {
      const valid = (song.metadata?.artists || []).filter((a) => a && a !== "Nghệ sĩ chưa rõ");
      const names = valid.length > 0 ? valid : ["Nghệ sĩ chưa rõ"];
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
        if (!entry.fallbackCover && song.metadata?.picture) entry.fallbackCover = song.metadata.picture;
      });
    });

    return [...map.values()]
      .map((e) => ({
        ...e,
        songCount: e.songs.length,
        albumCount: e.albumSet.size,
        genres: [...e.genreSet],
        displayAvatar: e.avatar || e.fallbackCover || null,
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
    return [...set].sort((a, b) => a.localeCompare(b, "vi"));
  }, [artistStats]);

  const activeArtistFilterCount = [
    artistGenreFilter,
    artistOnlyWithAlbums ? "albums" : "",
  ].filter(Boolean).length;

  const filteredArtists = useMemo(() => {
    const q = artistSearch.trim().toLowerCase();
    return artistStats
      .filter((a) => {
        if (artistGenreFilter && !(a.genres || []).includes(artistGenreFilter)) return false;
        if (artistOnlyWithAlbums && a.albumCount === 0) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.genres.some((g) => g.toLowerCase().includes(q)) ||
          [...(a.albumSet || [])].some((alb) => alb.toLowerCase().includes(q))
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
  }, [artistStats, artistSearch, artistGenreFilter, artistOnlyWithAlbums, artistSortBy]);

  const activeArtist = useMemo(
    () => artistStats.find((a) => a.key === selectedArtistKey) || null,
    [artistStats, selectedArtistKey]
  );

  const topArtist = useMemo(
    () => artistStats.find((a) => a.name !== "Nghệ sĩ chưa rõ") || artistStats[0] || null,
    [artistStats]
  );

  const parsedLyrics = useMemo(
    () => parseLyrics(currentSong?.metadata?.lyrics || ""),
    [currentSong?.metadata?.lyrics]
  );
  const activeLyricIdx = useMemo(
    () => getActiveLyricIndex(parsedLyrics, currentTime, duration),
    [parsedLyrics, currentTime, duration]
  );
  const activeLyricText = activeLyricIdx >= 0 ? parsedLyrics.lines[activeLyricIdx]?.text : "";

  const upNextSongs = useMemo(
    () => upNextIds.map((id) => playlist.find((s) => s.id === id)).filter(Boolean),
    [upNextIds, playlist]
  );

  // Upcoming automatic tracks from the library (for the clever Queue peek & sheet)
  const autoNextSongs = useMemo(() => {
    if (playlist.length <= 1 || currentSongIndex === null) return [];
    const queuedSet = new Set(upNextIds);
    const curId = playlist[currentSongIndex]?.id;
    const out = [];
    for (let offset = 1; offset < playlist.length && out.length < 8; offset++) {
      const idx = (currentSongIndex + offset) % playlist.length;
      const candidate = playlist[idx];
      if (candidate && candidate.id !== curId && !queuedSet.has(candidate.id)) {
        out.push({ ...candidate, originalIndex: idx });
      }
    }
    return out;
  }, [playlist, currentSongIndex, upNextIds]);

  const nextUpDisplaySong = upNextSongs[0] || autoNextSongs[0] || null;

  // Favorites list
  const likedSongs = useMemo(() => {
    const likedSet = new Set(likedIds);
    return playlist
      .map((song, idx) => ({ ...song, originalIndex: idx }))
      .filter((s) => likedSet.has(s.id));
  }, [playlist, likedIds]);

  const filteredLikedSongs = useMemo(() => {
    const q = favoritesSearch.trim().toLowerCase();
    if (!q) return likedSongs;
    return likedSongs.filter(
      (s) =>
        (s.metadata?.title || s.name).toLowerCase().includes(q) ||
        (s.metadata?.artist || "").toLowerCase().includes(q) ||
        (s.metadata?.album || "").toLowerCase().includes(q)
    );
  }, [likedSongs, favoritesSearch]);

  // Warm Editorial Listening Recap ("Góc nghe của bạn")
  const listeningRecap = useMemo(() => {
    const byId = playStats?.bySongId || {};
    const entries = playlist
      .map((song, idx) => ({
        song,
        idx,
        plays: byId[song.id]?.plays || 0,
        lastPlayedAt: byId[song.id]?.lastPlayedAt || 0,
      }))
      .filter((e) => e.plays > 0);
    if (entries.length === 0) return null;

    const totalPlays = entries.reduce((sum, e) => sum + e.plays, 0);
    const totalMinutes = Math.max(1, Math.round((playStats?.totalListenSec || 0) / 60));
    const topTrack = [...entries].sort((a, b) => b.plays - a.plays)[0];

    const artistCounts = new Map();
    for (const e of entries) {
      const arts = (e.song.metadata?.artists || []).filter((a) => a && a !== "Nghệ sĩ chưa rõ");
      for (const a of arts) artistCounts.set(a, (artistCounts.get(a) || 0) + e.plays);
    }
    let mostPlayedArtist = null;
    for (const [name, count] of artistCounts.entries()) {
      if (!mostPlayedArtist || count > mostPlayedArtist.count) mostPlayedArtist = { name, count };
    }
    return { totalPlays, totalMinutes, topTrack, mostPlayedArtist };
  }, [playlist, playStats]);

  // Android hardware back button handling for standalone Now Playing, collection detail & artist detail
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (queueSheetOpen) {
        setQueueSheetOpen(false);
        return true;
      }
      if (nowPlayingOpen) {
        setNowPlayingOpen(false);
        return true;
      }
      if (activeTab === "collections" && selectedArtistKey) {
        setSelectedArtistKey(null);
        return true;
      }
      if (activeTab === "collections" && activeCollectionId) {
        setActiveCollectionId(null);
        setColReorderMode(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [queueSheetOpen, nowPlayingOpen, activeTab, activeCollectionId, selectedArtistKey]);

  // Smooth inner-only lyrics scroll (never bounces or shifts the outer Now Playing screen!)
  useEffect(() => {
    lyricLineYRef.current = {};
  }, [currentSong?.id]);

  useEffect(() => {
    if (!nowPlayingOpen || activeLyricIdx < 0 || !lyricsInnerScrollRef.current) return;
    const y = lyricLineYRef.current[activeLyricIdx];
    if (typeof y === "number") {
      lyricsInnerScrollRef.current.scrollTo({
        y: Math.max(0, y - 96),
        animated: true,
      });
    }
  }, [nowPlayingOpen, activeLyricIdx]);

  const effectiveTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPct = duration > 0 ? Math.min(100, (effectiveTime / duration) * 100) : 0;

  const computeScrubTimeFromPageX = (pageX) => {
    if (!duration || seekBarWidthRef.current <= 0) return 0;
    const relX = pageX - seekBarLeftRef.current;
    const ratio = Math.max(0, Math.min(1, relX / seekBarWidthRef.current));
    return ratio * duration;
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: surface.bg }]} edges={["top", "left", "right"]}>
      <StatusBar style={surface.mode === "light" ? "dark" : "light"} />

      {/* Top Mobile Header (hidden when viewing dedicated Now Playing screen) */}
      {!(nowPlayingOpen && currentSong) && (
        <View style={[styles.header, { borderBottomColor: surface.border }]}>
          <View style={styles.brandRow}>
            <View style={[styles.logoBox, { backgroundColor: accent.accent }]}>
              <SonothecaLogo size={24} />
            </View>
            <View>
              <Text style={[styles.brandName, { color: surface.text }]}>Sonotheca</Text>
              <Text style={[styles.brandTag, { color: surface.textMuted }]}>HI-FI MOBILE</Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {sleepRemainingSec !== null && (
              <Pressable
                style={[styles.sleepPill, { backgroundColor: accent.soft }]}
                onPress={() => {
                  setSleepRemainingSec(null);
                  showToast("Đã tắt hẹn giờ ngủ");
                }}
              >
                <Ionicons name="time-outline" size={13} color={accent.accent} />
                <Text style={{ color: accent.accent, fontSize: 11.5, fontWeight: "700" }}>
                  {formatTime(sleepRemainingSec)}
                </Text>
              </Pressable>
            )}

            <Pressable
              style={[styles.addMusicBtn, { backgroundColor: accent.accent }]}
              onPress={handlePickAudioFiles}
            >
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>Thêm nhạc</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Live Bulk Import Progress Bar */}
      {importProgress && (
        <View style={[styles.importProgressCard, { backgroundColor: surface.elevated, borderColor: accent.accent }]}>
          <Text numberOfLines={1} style={{ color: surface.text, fontSize: 12.5, fontWeight: "700" }}>
            Đang nhập {importProgress.current}/{importProgress.total}: {importProgress.name}
          </Text>
          <View style={[styles.importProgressTrack, { backgroundColor: surface.surface }]}>
            <View
              style={[
                styles.importProgressFill,
                {
                  backgroundColor: accent.accent,
                  width: `${Math.min(
                    100,
                    Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)
                  )}%`,
                },
              ]}
            />
          </View>
        </View>
      )}

      {/* Internal Toast Notification */}
      {toast && (
        <View style={[styles.toast, { backgroundColor: surface.elevated, borderColor: accent.accent }]}>
          <Ionicons name="sparkles" size={15} color={accent.accent} />
          <Text style={[styles.toastText, { color: surface.text }]}>{toast}</Text>
        </View>
      )}

      {/* TAB 1: LIBRARY */}
      {!(nowPlayingOpen && currentSong) && activeTab === "library" && (
        <View style={{ flex: 1 }}>
          <View style={styles.libControls}>
            <View style={[styles.searchBox, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
              <Ionicons name="search" size={16} color={surface.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: surface.text }]}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Tìm bài hát, ca sĩ, album, thể loại..."
                placeholderTextColor={surface.textMuted}
              />
              {!!searchQuery && (
                <Pressable onPress={() => setSearchQuery("")}>
                  <Ionicons name="close-circle" size={17} color={surface.textMuted} />
                </Pressable>
              )}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Pressable
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: filterOpen || activeFilterCount > 0 ? accent.soft : surface.elevated,
                    borderColor: filterOpen || activeFilterCount > 0 ? accent.accent : surface.border,
                  },
                ]}
                onPress={() => setFilterOpen((o) => !o)}
              >
                <Ionicons name="funnel-outline" size={14} color={filterOpen || activeFilterCount > 0 ? accent.accent : surface.textSec} />
                <Text style={{ color: filterOpen || activeFilterCount > 0 ? accent.accent : surface.textSec, fontWeight: "700", fontSize: 12.5 }}>
                  Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </Text>
              </Pressable>

              <Pressable
                style={[styles.chipBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                onPress={() => {
                  setLibReorderMode(false);
                  setSortBy((s) =>
                    s === "custom" ? "title" : s === "title" ? "artist" : s === "artist" ? "recent" : "custom"
                  );
                }}
              >
                <Ionicons name="swap-vertical" size={14} color={surface.textSec} />
                <Text style={{ color: surface.textSec, fontWeight: "700", fontSize: 12.5 }}>
                  {sortBy === "custom"
                    ? "Tùy chỉnh"
                    : sortBy === "title"
                    ? "A–Z"
                    : sortBy === "artist"
                    ? "Ca sĩ"
                    : "Mới thêm"}
                </Text>
              </Pressable>

              {playlist.length > 1 && (
                <Pressable
                  style={[
                    styles.chipBtn,
                    {
                      backgroundColor: libReorderMode ? accent.soft : surface.elevated,
                      borderColor: libReorderMode ? accent.accent : surface.border,
                    },
                  ]}
                  onPress={() => {
                    setSelectionMode(false);
                    setSelectedIds([]);
                    if (!libReorderMode) setSortBy("custom");
                    setLibReorderMode((v) => !v);
                  }}
                >
                  <Ionicons
                    name="reorder-three-outline"
                    size={16}
                    color={libReorderMode ? accent.accent : surface.textSec}
                  />
                  <Text
                    style={{
                      color: libReorderMode ? accent.accent : surface.textSec,
                      fontWeight: "700",
                      fontSize: 12.5,
                    }}
                  >
                    {libReorderMode ? "Xong" : "Sắp xếp"}
                  </Text>
                </Pressable>
              )}

              {playlist.length > 0 && (
                <Pressable
                  style={[
                    styles.chipBtn,
                    {
                      backgroundColor: selectionMode ? accent.soft : surface.elevated,
                      borderColor: selectionMode ? accent.accent : surface.border,
                    },
                  ]}
                  onPress={() => {
                    setLibReorderMode(false);
                    setSelectionMode((v) => !v);
                    setSelectedIds([]);
                  }}
                >
                  <Ionicons name="checkbox-outline" size={14} color={selectionMode ? accent.accent : surface.textSec} />
                  <Text style={{ color: selectionMode ? accent.accent : surface.textSec, fontWeight: "700", fontSize: 12.5 }}>
                    {selectionMode ? "Xong" : "Chọn"}
                  </Text>
                </Pressable>
              )}

              {trashItems.length > 0 && (
                <Pressable
                  style={[styles.chipBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                  onPress={() => setTrashOpen(true)}
                >
                  <Ionicons name="trash-bin-outline" size={14} color={accent.accent} />
                  <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                    Thùng rác ({trashItems.length})
                  </Text>
                </Pressable>
              )}

              {playlist.length > 0 && (
                <Pressable
                  style={[styles.chipBtn, { backgroundColor: "rgba(255,92,114,0.12)", borderColor: "rgba(255,92,114,0.3)" }]}
                  onPress={requestClearAll}
                >
                  <Ionicons name="trash-outline" size={14} color="#ff5c72" />
                  <Text style={{ color: "#ff5c72", fontWeight: "700", fontSize: 12.5 }}>Xóa tất cả</Text>
                </Pressable>
              )}
            </ScrollView>

            {/* Multi-Facet Filter Bar */}
            {filterOpen && (
              <View style={[styles.filterCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: filterArtist ? accent.soft : surface.surface }]}
                    onPress={() => setFilterPicker("artist")}
                  >
                    <Text style={{ color: filterArtist ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                      {filterArtist || "Ca sĩ"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: filterAlbum ? accent.soft : surface.surface }]}
                    onPress={() => setFilterPicker("album")}
                  >
                    <Text style={{ color: filterAlbum ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                      {filterAlbum || "Album"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: filterGenre ? accent.soft : surface.surface }]}
                    onPress={() => setFilterPicker("genre")}
                  >
                    <Text style={{ color: filterGenre ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                      {filterGenre || "Thể loại"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: filterType ? accent.soft : surface.surface }]}
                    onPress={() => setFilterPicker("type")}
                  >
                    <Text style={{ color: filterType ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                      {filterType || "Loại"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: onlyLiked ? accent.soft : surface.surface }]}
                    onPress={() => setOnlyLiked((v) => !v)}
                  >
                    <Text style={{ color: onlyLiked ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                      ♥ Yêu thích
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: onlyLyrics ? accent.soft : surface.surface }]}
                    onPress={() => setOnlyLyrics((v) => !v)}
                  >
                    <Text style={{ color: onlyLyrics ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                      Có lời
                    </Text>
                  </Pressable>
                  {activeFilterCount > 0 && (
                    <Pressable
                      style={[styles.miniFilterBtn, { backgroundColor: "rgba(255,92,114,0.14)" }]}
                      onPress={() => {
                        setFilterArtist("");
                        setFilterAlbum("");
                        setFilterGenre("");
                        setFilterType("");
                        setOnlyLiked(false);
                        setOnlyLyrics(false);
                      }}
                    >
                      <Text style={{ color: "#ff5c72", fontSize: 12, fontWeight: "700" }}>Đặt lại</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}

            {/* Selection Batch Action Bar */}
            {selectionMode && (
              <View style={[styles.selectBar, { backgroundColor: surface.elevated, borderColor: accent.accent }]}>
                <Text style={{ color: surface.text, fontWeight: "700", fontSize: 13 }}>
                  Đã chọn {selectedIds.length} bài
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable
                    style={[styles.miniFilterBtn, { backgroundColor: surface.surface }]}
                    onPress={() =>
                      setSelectedIds(
                        selectedIds.length === filteredSongs.length ? [] : filteredSongs.map((s) => s.id)
                      )
                    }
                  >
                    <Text style={{ color: surface.text, fontSize: 12, fontWeight: "700" }}>
                      {selectedIds.length === filteredSongs.length ? "Bỏ chọn" : "Chọn hết"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.miniFilterBtn,
                      { backgroundColor: selectedIds.length ? "#ef3b5b" : surface.surface },
                    ]}
                    disabled={selectedIds.length === 0}
                    onPress={() => requestDeleteSongs(selectedIds)}
                  >
                    <Text style={{ color: selectedIds.length ? "#fff" : surface.textMuted, fontSize: 12, fontWeight: "700" }}>
                      Xóa ({selectedIds.length})
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {playlist.length === 0 ? (
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIcon, { backgroundColor: accent.soft }]}>
                <SonothecaLogo size={42} color={accent.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: surface.text }]}>Thư viện Sonotheca trống</Text>
              <Text style={[styles.emptyDesc, { color: surface.textSec }]}>
                Nhấn "Thêm nhạc" để chọn các tệp MP3 / WAV / M4A từ điện thoại của bạn.
              </Text>
              <Pressable style={[styles.primaryCta, { backgroundColor: accent.accent }]} onPress={handlePickAudioFiles}>
                <Ionicons name="musical-notes" size={18} color="#fff" />
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>Chọn tệp âm thanh</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flex: 1, position: "relative" }}>
              <SectionList
                ref={sectionListRef}
                sections={librarySections}
                keyExtractor={(item) => item.id}
                stickySectionHeadersEnabled={false}
                onScrollToIndexFailed={() => {}}
                contentContainerStyle={{
                  paddingLeft: 14,
                  paddingRight: sortBy === "title" && librarySections.length > 3 ? 30 : 14,
                  paddingBottom: 164,
                }}
                ItemSeparatorComponent={() => <View style={{ height: 6 }} />}
              renderSectionHeader={({ section }) =>
                section.title ? (
                  <View style={styles.alphaHeader}>
                    <Text style={[styles.alphaLetter, { color: accent.accent }]}>
                      {section.title}
                    </Text>
                    <View style={[styles.alphaLine, { backgroundColor: surface.border }]} />
                    <Text style={[styles.alphaCount, { color: surface.textMuted }]}>
                      {section.data.length}
                    </Text>
                  </View>
                ) : null
              }
              renderItem={({ item }) => {
                const isActive = item.originalIndex === currentSongIndex;
                const isSelected = selectedIds.includes(item.id);
                const isLiked = likedIds.includes(item.id);
                const albumsArr = item.metadata?.albums || [];
                return (
                  <Pressable
                    style={[
                      styles.trackRow,
                      {
                        backgroundColor: isActive || isSelected ? accent.soft : surface.elevated,
                        borderColor: isActive ? accent.accent : surface.border,
                      },
                    ]}
                    onPress={() => {
                      if (selectionMode) {
                        setSelectedIds((prev) =>
                          prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                        );
                      } else {
                        playSongAtIndex(item.originalIndex);
                      }
                    }}
                    onLongPress={() => setActionSong(item)}
                  >
                    {selectionMode && (
                      <Ionicons
                        name={isSelected ? "checkbox" : "square-outline"}
                        size={22}
                        color={isSelected ? accent.accent : surface.textMuted}
                      />
                    )}

                    <View style={[styles.trackArt, { backgroundColor: accent.accent }]}>
                      {item.metadata?.picture ? (
                        <Image source={{ uri: item.metadata.picture }} style={styles.coverImg} />
                      ) : (
                        <SonothecaLogo size={22} />
                      )}
                    </View>

                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.trackTitle,
                          { color: isActive ? accent.accent : surface.text },
                        ]}
                      >
                        {item.metadata?.title || item.name}
                      </Text>
                      <Text numberOfLines={1} style={[styles.trackSub, { color: surface.textSec }]}>
                        {item.metadata?.artist || "Nghệ sĩ chưa rõ"}
                        {albumsArr.length > 0 ? `  •  ${albumsArr[0]}` : ""}
                        {albumsArr.length > 1 ? ` +${albumsArr.length - 1}` : ""}
                      </Text>
                    </View>

                    {!selectionMode && libReorderMode ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Pressable
                          disabled={item.originalIndex === 0}
                          onPress={(e) => {
                            e.stopPropagation();
                            movePlaylistSong(item.id, -1);
                          }}
                          style={[
                            styles.rowIconBtn,
                            {
                              backgroundColor: surface.surface,
                              opacity: item.originalIndex === 0 ? 0.3 : 1,
                            },
                          ]}
                        >
                          <Ionicons name="arrow-up" size={16} color={surface.text} />
                        </Pressable>
                        <Pressable
                          disabled={item.originalIndex === playlist.length - 1}
                          onPress={(e) => {
                            e.stopPropagation();
                            movePlaylistSong(item.id, 1);
                          }}
                          style={[
                            styles.rowIconBtn,
                            {
                              backgroundColor: surface.surface,
                              opacity: item.originalIndex === playlist.length - 1 ? 0.3 : 1,
                            },
                          ]}
                        >
                          <Ionicons name="arrow-down" size={16} color={surface.text} />
                        </Pressable>
                      </View>
                    ) : !selectionMode ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Pressable onPress={() => toggleLike(item.id)} style={styles.rowIconBtn}>
                          <Ionicons
                            name={isLiked ? "heart" : "heart-outline"}
                            size={18}
                            color={isLiked ? accent.accent : surface.textMuted}
                          />
                        </Pressable>
                        <Pressable onPress={() => setActionSong(item)} style={styles.rowIconBtn}>
                          <Ionicons name="ellipsis-horizontal" size={18} color={surface.textMuted} />
                        </Pressable>
                      </View>
                    ) : null}
                  </Pressable>
                );
              }}
            />
              {sortBy === "title" && librarySections.length > 3 && (
                <View style={styles.alphaIndexRail} pointerEvents="box-none">
                  <View
                    style={[
                      styles.alphaIndexPill,
                      { backgroundColor: surface.elevated, borderColor: surface.border },
                    ]}
                  >
                    {librarySections.map((sec, sIdx) => (
                      <Pressable
                        key={sec.title || String(sIdx)}
                        style={styles.alphaIndexItem}
                        onPress={() => {
                          try {
                            sectionListRef.current?.scrollToLocation({
                              sectionIndex: sIdx,
                              itemIndex: 0,
                              animated: true,
                              viewOffset: 6,
                            });
                          } catch {
                            // ignore out-of-bounds scroll
                          }
                        }}
                      >
                        <Text style={[styles.alphaIndexText, { color: accent.accent }]}>
                          {sec.title === "0-9" ? "#" : sec.title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* TAB 2: COLLECTIONS (Playlist / Album / EP / Single & Artist Statistics) */}
      {!(nowPlayingOpen && currentSong) && activeTab === "collections" && (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 164, gap: 14 }}>
          {collectionsSubMode === "artists" && activeArtist ? (
            <>
              <Pressable
                style={[styles.chipBtn, { alignSelf: "flex-start", backgroundColor: surface.elevated, borderColor: surface.border }]}
                onPress={() => setSelectedArtistKey(null)}
              >
                <Ionicons name="chevron-back" size={16} color={surface.text} />
                <Text style={{ color: surface.text, fontWeight: "700", fontSize: 13 }}>Quay lại Ca sĩ</Text>
              </Pressable>

              <View style={[styles.colDetailHero, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                <View style={[styles.artistHeroAvatar, { backgroundColor: accent.accent }]}>
                  {activeArtist.displayAvatar ? (
                    <Image source={{ uri: activeArtist.displayAvatar }} style={styles.coverImg} />
                  ) : (
                    <Text style={styles.artistInitialHero}>
                      {(activeArtist.name || "?")[0].toUpperCase()}
                    </Text>
                  )}
                </View>
                <Text style={[styles.colBadgeText, { color: accent.accent }]}>CA SĨ / NGHỆ SĨ</Text>
                <Text style={[styles.colDetailTitle, { color: surface.text }]}>{activeArtist.name}</Text>
                <Text style={{ color: surface.textSec, fontSize: 13.5 }}>
                  {activeArtist.songCount} bài hát
                  {activeArtist.albumCount > 0 ? ` • ${activeArtist.albumCount} album` : ""}
                  {activeArtist.totalDuration > 0
                    ? ` • ${Math.max(1, Math.round(activeArtist.totalDuration / 60))} phút`
                    : ""}
                </Text>
                {!!activeArtist.bio && (
                  <Text style={{ color: surface.textMuted, fontSize: 12.5, textAlign: "center" }}>
                    {activeArtist.bio}
                  </Text>
                )}

                <View style={{ flexDirection: "row", gap: 8, marginTop: 8, flexWrap: "wrap", justifyContent: "center" }}>
                  {activeArtist.songs.length > 0 && (
                    <Pressable
                      style={[styles.primaryCta, { backgroundColor: accent.accent, paddingVertical: 10, marginTop: 0 }]}
                      onPress={() => {
                        setShuffle(false);
                        playSongAtIndex(activeArtist.songs[0].originalIndex);
                        setUpNextIds(activeArtist.songs.slice(1).map((s) => s.id));
                      }}
                    >
                      <Ionicons name="play" size={16} color="#fff" />
                      <Text style={{ color: "#fff", fontWeight: "800" }}>Phát tất cả</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={[styles.chipBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={() => setEditingArtist(activeArtist)}
                  >
                    <Ionicons name="create-outline" size={15} color={surface.text} />
                    <Text style={{ color: surface.text, fontWeight: "700" }}>Chỉnh sửa ca sĩ</Text>
                  </Pressable>
                </View>
              </View>

              {activeArtist.songs.map((song, num) => {
                const isActive = song.originalIndex === currentSongIndex;
                const isLiked = likedIds.includes(song.id);
                return (
                  <Pressable
                    key={song.id}
                    style={[
                      styles.trackRow,
                      {
                        backgroundColor: isActive ? accent.soft : surface.elevated,
                        borderColor: isActive ? accent.accent : surface.border,
                      },
                    ]}
                    onPress={() => playSongAtIndex(song.originalIndex)}
                    onLongPress={() => setActionSong(song)}
                  >
                    <Text style={{ width: 22, color: isActive ? accent.accent : surface.textMuted, fontWeight: "700", fontSize: 12 }}>
                      {String(num + 1).padStart(2, "0")}
                    </Text>
                    <View style={[styles.trackArt, { backgroundColor: accent.accent }]}>
                      {song.metadata?.picture ? (
                        <Image source={{ uri: song.metadata.picture }} style={styles.coverImg} />
                      ) : (
                        <SonothecaLogo size={20} />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={[styles.trackTitle, { color: isActive ? accent.accent : surface.text }]}>
                        {song.metadata?.title || song.name}
                      </Text>
                      <Text numberOfLines={1} style={[styles.trackSub, { color: surface.textSec }]}>
                        {song.metadata?.album || "Đĩa đơn / Chưa gắn Album"}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setEditingSong(song);
                        }}
                        style={styles.rowIconBtn}
                      >
                        <Ionicons name="create-outline" size={17} color={surface.textSec} />
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          toggleLike(song.id);
                        }}
                        style={styles.rowIconBtn}
                      >
                        <Ionicons
                          name={isLiked ? "heart" : "heart-outline"}
                          size={17}
                          color={isLiked ? accent.accent : surface.textMuted}
                        />
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </>
          ) : activeCollection ? (
            <>
              <Pressable
                style={[styles.chipBtn, { alignSelf: "flex-start", backgroundColor: surface.elevated, borderColor: surface.border }]}
                onPress={() => {
                  setActiveCollectionId(null);
                  setColReorderMode(false);
                }}
              >
                <Ionicons name="chevron-back" size={16} color={surface.text} />
                <Text style={{ color: surface.text, fontWeight: "700", fontSize: 13 }}>Quay lại Bộ sưu tập</Text>
              </Pressable>

              <View style={[styles.colDetailHero, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                <View style={[styles.colDetailCover, { backgroundColor: accent.accent }]}>
                  {activeCollection.cover ? (
                    <Image source={{ uri: activeCollection.cover }} style={styles.coverImg} />
                  ) : (
                    <SonothecaLogo size={54} />
                  )}
                </View>
                <Text style={[styles.colBadgeText, { color: accent.accent }]}>
                  {(COLLECTION_TYPES.find((c) => c.id === activeCollection.type)?.label || "Album").toUpperCase()}
                  {activeCollection.releaseDate ? `  •  ${formatReleaseDateDisplay(activeCollection.releaseDate)}` : ""}
                </Text>
                <Text style={[styles.colDetailTitle, { color: surface.text }]}>{activeCollection.name}</Text>
                <Text style={{ color: surface.textSec, fontSize: 13.5 }}>
                  {activeCollection.artist || "Bộ sưu tập cá nhân"} • {(activeCollection.songIds || []).length} bài
                </Text>
                {!!activeCollection.description && (
                  <Text style={{ color: surface.textMuted, fontSize: 12.5, textAlign: "center" }}>
                    {activeCollection.description}
                  </Text>
                )}

                <View style={{ flexDirection: "row", gap: 8, marginTop: 8, flexWrap: "wrap", justifyContent: "center" }}>
                  <Pressable
                    style={[styles.primaryCta, { backgroundColor: accent.accent, paddingVertical: 10 }]}
                    onPress={() => {
                      const firstId = activeCollection.songIds?.[0];
                      const idx = playlist.findIndex((s) => s.id === firstId);
                      if (idx !== -1) playSongAtIndex(idx);
                    }}
                  >
                    <Ionicons name="play" size={16} color="#fff" />
                    <Text style={{ color: "#fff", fontWeight: "800" }}>Phát tất cả</Text>
                  </Pressable>
                  {(activeCollection.songIds || []).length > 1 && (
                    <Pressable
                      style={[
                        styles.chipBtn,
                        {
                          backgroundColor: colReorderMode ? accent.soft : surface.surface,
                          borderColor: colReorderMode ? accent.accent : surface.border,
                        },
                      ]}
                      onPress={() => setColReorderMode((v) => !v)}
                    >
                      <Ionicons
                        name="reorder-three-outline"
                        size={16}
                        color={colReorderMode ? accent.accent : surface.text}
                      />
                      <Text style={{ color: colReorderMode ? accent.accent : surface.text, fontWeight: "700" }}>
                        {colReorderMode ? "Xong" : "Sắp xếp"}
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={[styles.chipBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={() => {
                      setEditingCollection(activeCollection.isVirtual ? { ...activeCollection, id: undefined } : activeCollection);
                      setCollectionModalOpen(true);
                    }}
                  >
                    <Ionicons name="create-outline" size={15} color={surface.text} />
                    <Text style={{ color: surface.text, fontWeight: "700" }}>Chỉnh sửa</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.chipBtn, { backgroundColor: "rgba(255,92,114,0.14)", borderColor: "rgba(255,92,114,0.3)" }]}
                    onPress={() => requestDeleteCollection(activeCollection)}
                  >
                    <Ionicons name="trash-outline" size={15} color="#ff5c72" />
                    <Text style={{ color: "#ff5c72", fontWeight: "700" }}>Xóa</Text>
                  </Pressable>
                </View>
              </View>

              {(() => {
                const resolvedTracks = (activeCollection.songIds || [])
                  .map((id) => {
                    const idx = playlist.findIndex((s) => s.id === id);
                    return idx !== -1 ? { ...playlist[idx], originalIndex: idx } : null;
                  })
                  .filter(Boolean);
                const resolvedIds = resolvedTracks.map((t) => t.id);

                return resolvedTracks.map((song, num) => {
                  const isActive = song.originalIndex === currentSongIndex;
                  const isLiked = likedIds.includes(song.id);
                  return (
                    <Pressable
                      key={song.id}
                      style={[
                        styles.trackRow,
                        {
                          backgroundColor: isActive ? accent.soft : surface.elevated,
                          borderColor: isActive ? accent.accent : surface.border,
                        },
                      ]}
                      onPress={() => playSongAtIndex(song.originalIndex)}
                      onLongPress={() => setActionSong(song)}
                    >
                      <Text
                        style={{
                          width: 22,
                          color: isActive ? accent.accent : surface.textMuted,
                          fontWeight: "700",
                          fontSize: 12,
                        }}
                      >
                        {String(num + 1).padStart(2, "0")}
                      </Text>
                      <View style={[styles.trackArt, { backgroundColor: accent.accent }]}>
                        {song.metadata?.picture ? (
                          <Image source={{ uri: song.metadata.picture }} style={styles.coverImg} />
                        ) : (
                          <SonothecaLogo size={20} />
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          numberOfLines={1}
                          style={[styles.trackTitle, { color: isActive ? accent.accent : surface.text }]}
                        >
                          {song.metadata?.title || song.name}
                        </Text>
                        <Text numberOfLines={1} style={[styles.trackSub, { color: surface.textSec }]}>
                          {song.metadata?.artist || "Nghệ sĩ chưa rõ"}
                        </Text>
                      </View>
                      {colReorderMode ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Pressable
                            disabled={num === 0}
                            onPress={(e) => {
                              e.stopPropagation();
                              moveCollectionSong(activeCollection, resolvedIds, num, -1);
                            }}
                            style={[
                              styles.rowIconBtn,
                              { backgroundColor: surface.surface, opacity: num === 0 ? 0.3 : 1 },
                            ]}
                          >
                            <Ionicons name="arrow-up" size={16} color={surface.text} />
                          </Pressable>
                          <Pressable
                            disabled={num === resolvedTracks.length - 1}
                            onPress={(e) => {
                              e.stopPropagation();
                              moveCollectionSong(activeCollection, resolvedIds, num, 1);
                            }}
                            style={[
                              styles.rowIconBtn,
                              {
                                backgroundColor: surface.surface,
                                opacity: num === resolvedTracks.length - 1 ? 0.3 : 1,
                              },
                            ]}
                          >
                            <Ionicons name="arrow-down" size={16} color={surface.text} />
                          </Pressable>
                        </View>
                      ) : (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              setEditingSong(song);
                            }}
                            style={styles.rowIconBtn}
                          >
                            <Ionicons name="create-outline" size={17} color={surface.textSec} />
                          </Pressable>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              toggleLike(song.id);
                            }}
                            style={styles.rowIconBtn}
                          >
                            <Ionicons
                              name={isLiked ? "heart" : "heart-outline"}
                              size={17}
                              color={isLiked ? accent.accent : surface.textMuted}
                            />
                          </Pressable>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              setActionSong(song);
                            }}
                            style={styles.rowIconBtn}
                          >
                            <Ionicons name="ellipsis-horizontal" size={17} color={surface.textMuted} />
                          </Pressable>
                        </View>
                      )}
                    </Pressable>
                  );
                });
              })()}
            </>
          ) : (
            <>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View>
                  <Text style={{ fontSize: 22, fontWeight: "800", color: surface.text }}>Bộ sưu tập</Text>
                  <Text style={{ fontSize: 12, color: surface.textMuted, marginTop: 1 }}>
                    {allCollections.length} bộ sưu tập • {artistStats.filter((a) => a.name !== "Nghệ sĩ chưa rõ").length} nghệ sĩ
                  </Text>
                </View>
                <Pressable
                  style={[styles.addMusicBtn, { backgroundColor: accent.accent }]}
                  onPress={() => {
                    setEditingCollection(null);
                    setCollectionModalOpen(true);
                  }}
                >
                  <Ionicons name="add" size={17} color="#fff" />
                  <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>Tạo mới</Text>
                </Pressable>
              </View>

              {/* Pinned 1-Tap 2-Segment Mode Switcher: Album & Playlist | Ca sĩ (ZERO swiping!) */}
              <View
                style={[
                  styles.modeSegmented,
                  { backgroundColor: surface.elevated, borderColor: surface.border },
                ]}
              >
                <Pressable
                  style={[
                    styles.modeSegBtn,
                    collectionsSubMode === "collections" && { backgroundColor: accent.accent },
                  ]}
                  onPress={() => setCollectionsSubMode("collections")}
                >
                  <Ionicons
                    name="albums-outline"
                    size={15}
                    color={collectionsSubMode === "collections" ? "#fff" : surface.textSec}
                  />
                  <Text
                    style={{
                      color: collectionsSubMode === "collections" ? "#fff" : surface.textSec,
                      fontWeight: "800",
                      fontSize: 13,
                    }}
                  >
                    Album & Playlist{rawAllCollections.length > 0 ? ` (${rawAllCollections.length})` : ""}
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.modeSegBtn,
                    collectionsSubMode === "artists" && { backgroundColor: accent.accent },
                  ]}
                  onPress={() => setCollectionsSubMode("artists")}
                >
                  <Ionicons
                    name="people-outline"
                    size={15}
                    color={collectionsSubMode === "artists" ? "#fff" : surface.textSec}
                  />
                  <Text
                    style={{
                      color: collectionsSubMode === "artists" ? "#fff" : surface.textSec,
                      fontWeight: "800",
                      fontSize: 13,
                    }}
                  >
                    Ca sĩ{artistStats.length > 0 ? ` (${artistStats.length})` : ""}
                  </Text>
                </Pressable>
              </View>

              {/* Release Type Strip — only shown inside Album & Playlist mode */}
              {collectionsSubMode === "collections" && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, paddingBottom: 2 }}
                >
                  {[{ id: "all", label: "Tất cả" }, ...COLLECTION_TYPES].map((ct) => {
                    const active = colTypeFilter === ct.id;
                    const count = ct.id === "all"
                      ? rawAllCollections.length
                      : collectionFilterMeta.typeCounts.get(ct.id) || 0;
                    return (
                      <Pressable
                        key={ct.id}
                        style={[
                          styles.editorialChip,
                          {
                            backgroundColor: active ? accent.soft : "transparent",
                            borderColor: active ? accent.accent : surface.border,
                          },
                        ]}
                        onPress={() => setColTypeFilter(ct.id)}
                      >
                        <Text
                          style={{
                            color: active ? accent.accent : surface.textSec,
                            fontWeight: active ? "800" : "600",
                            fontSize: 12.5,
                          }}
                        >
                          {ct.label}{count > 0 && ct.id !== "all" ? ` (${count})` : ""}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}

              {collectionsSubMode === "artists" ? (
                <>
                  {artistStats.length > 0 && (
                    <View style={{ gap: 8 }}>
                      <View style={[styles.searchBox, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                        <Ionicons name="search" size={16} color={surface.textMuted} />
                        <TextInput
                          style={[styles.searchInput, { color: surface.text }]}
                          value={artistSearch}
                          onChangeText={setArtistSearch}
                          placeholder="Tìm nghệ sĩ, thể loại, album..."
                          placeholderTextColor={surface.textMuted}
                        />
                        {!!artistSearch && (
                          <Pressable onPress={() => setArtistSearch("")}>
                            <Ionicons name="close-circle" size={17} color={surface.textMuted} />
                          </Pressable>
                        )}
                      </View>

                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                        <Pressable
                          style={[styles.chipBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                          onPress={() => setFilterPicker("artist_sort")}
                        >
                          <Ionicons name="swap-vertical" size={14} color={accent.accent} />
                          <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                            {ARTIST_SORT_OPTIONS.find((o) => o.value === artistSortBy)?.label || "Sắp xếp"}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.chipBtn,
                            {
                              backgroundColor: artistFilterOpen || activeArtistFilterCount > 0 ? accent.soft : surface.elevated,
                              borderColor: artistFilterOpen || activeArtistFilterCount > 0 ? accent.accent : surface.border,
                            },
                          ]}
                          onPress={() => setArtistFilterOpen((o) => !o)}
                        >
                          <Ionicons
                            name="funnel-outline"
                            size={14}
                            color={artistFilterOpen || activeArtistFilterCount > 0 ? accent.accent : surface.textSec}
                          />
                          <Text
                            style={{
                              color: artistFilterOpen || activeArtistFilterCount > 0 ? accent.accent : surface.textSec,
                              fontWeight: "700",
                              fontSize: 12.5,
                            }}
                          >
                            Bộ lọc{activeArtistFilterCount > 0 ? ` (${activeArtistFilterCount})` : ""}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.chipBtn,
                            {
                              backgroundColor: artistOnlyWithAlbums ? accent.soft : surface.elevated,
                              borderColor: artistOnlyWithAlbums ? accent.accent : surface.border,
                            },
                          ]}
                          onPress={() => setArtistOnlyWithAlbums((v) => !v)}
                        >
                          <Text
                            style={{
                              color: artistOnlyWithAlbums ? accent.accent : surface.textSec,
                              fontWeight: "700",
                              fontSize: 12.5,
                            }}
                          >
                            Có album
                          </Text>
                        </Pressable>

                        {(activeArtistFilterCount > 0 || artistSearch.trim().length > 0) && (
                          <Pressable
                            style={[styles.chipBtn, { backgroundColor: "rgba(255,92,114,0.12)", borderColor: "rgba(255,92,114,0.3)" }]}
                            onPress={() => {
                              setArtistGenreFilter("");
                              setArtistOnlyWithAlbums(false);
                              setArtistSearch("");
                            }}
                          >
                            <Ionicons name="close" size={14} color="#ff5c72" />
                            <Text style={{ color: "#ff5c72", fontWeight: "700", fontSize: 12.5 }}>Đặt lại</Text>
                          </Pressable>
                        )}
                      </ScrollView>

                      {artistFilterOpen && (
                        <View style={[styles.filterCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                            <Pressable
                              style={[styles.miniFilterBtn, { backgroundColor: artistGenreFilter ? accent.soft : surface.surface }]}
                              onPress={() => setFilterPicker("artist_genre")}
                            >
                              <Text style={{ color: artistGenreFilter ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                                {artistGenreFilter || "Thể loại"}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={[styles.miniFilterBtn, { backgroundColor: artistOnlyWithAlbums ? accent.soft : surface.surface }]}
                              onPress={() => setArtistOnlyWithAlbums((v) => !v)}
                            >
                              <Text style={{ color: artistOnlyWithAlbums ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                                Chỉ ca sĩ có album
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      )}
                    </View>
                  )}

                  {/* Warm Featured Artist Spotlight */}
                  {!artistSearch.trim() && activeArtistFilterCount === 0 && topArtist && topArtist.name !== "Nghệ sĩ chưa rõ" && (
                    <Pressable
                      style={[
                        styles.artistSpotlightCard,
                        { backgroundColor: surface.elevated, borderColor: surface.border },
                      ]}
                      onPress={() => setSelectedArtistKey(topArtist.key)}
                    >
                      <View style={[styles.artistSpotlightAvatar, { backgroundColor: accent.accent }]}>
                        {topArtist.displayAvatar ? (
                          <Image source={{ uri: topArtist.displayAvatar }} style={styles.coverImg} />
                        ) : (
                          <Text style={{ color: "#fff", fontSize: 28, fontWeight: "800" }}>
                            {(topArtist.name || "?")[0].toUpperCase()}
                          </Text>
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: accent.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1 }}>
                          NGHỆ SĨ NỔI BẬT
                        </Text>
                        <Text numberOfLines={1} style={{ color: surface.text, fontSize: 18, fontWeight: "800", marginTop: 2 }}>
                          {topArtist.name}
                        </Text>
                        <Text style={{ color: surface.textSec, fontSize: 12.5, marginTop: 2 }}>
                          {topArtist.songCount} bản nhạc
                          {topArtist.albumCount > 0 ? ` • ${topArtist.albumCount} album` : ""}
                        </Text>
                        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                          {topArtist.songs.length > 0 && (
                            <Pressable
                              style={[styles.miniPillAction, { backgroundColor: accent.accent }]}
                              onPress={(e) => {
                                e.stopPropagation();
                                playSongAtIndex(topArtist.songs[0].originalIndex);
                              }}
                            >
                              <Ionicons name="play" size={13} color="#fff" />
                              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>Phát ngay</Text>
                            </Pressable>
                          )}
                          <Pressable
                            style={[styles.miniPillAction, { backgroundColor: surface.surface }]}
                            onPress={(e) => {
                              e.stopPropagation();
                              setEditingArtist(topArtist);
                            }}
                          >
                            <Ionicons name="create-outline" size={13} color={surface.text} />
                            <Text style={{ color: surface.text, fontSize: 12, fontWeight: "700" }}>Sửa</Text>
                          </Pressable>
                        </View>
                      </View>
                    </Pressable>
                  )}

                  {filteredArtists.length === 0 ? (
                    <View style={styles.emptyWrap}>
                      <Ionicons name="people-outline" size={44} color={accent.accent} />
                      <Text style={[styles.emptyTitle, { color: surface.text }]}>Chưa có nghệ sĩ nào</Text>
                      <Text style={[styles.emptyDesc, { color: surface.textSec }]}>
                        Thêm nhạc vào thư viện để Sonotheca tự động sắp xếp chân dung theo từng ca sĩ.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.artistPortraitGrid}>
                      {filteredArtists.map((art) => (
                        <Pressable
                          key={art.key}
                          style={styles.artistPortraitItem}
                          onPress={() => setSelectedArtistKey(art.key)}
                        >
                          <View style={styles.artistPortraitWrap}>
                            <View style={[styles.artistPortraitCircle, { backgroundColor: accent.accent }]}>
                              {art.displayAvatar ? (
                                <Image source={{ uri: art.displayAvatar }} style={styles.coverImg} />
                              ) : (
                                <Text style={{ color: "#fff", fontSize: 30, fontWeight: "800" }}>
                                  {(art.name || "?")[0].toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <Pressable
                              style={[styles.artistPortraitEditBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                              onPress={(e) => {
                                e.stopPropagation();
                                setEditingArtist(art);
                              }}
                            >
                              <Ionicons name="create-outline" size={13} color={surface.text} />
                            </Pressable>
                          </View>

                          <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "700", fontSize: 14, textAlign: "center" }}>
                            {art.name}
                          </Text>
                          <Text numberOfLines={1} style={{ color: surface.textMuted, fontSize: 11.5, textAlign: "center" }}>
                            {art.songCount} bài{art.albumCount > 0 ? ` • ${art.albumCount} album` : ""}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <>
                  {rawAllCollections.length > 0 && (
                    <View style={{ gap: 8 }}>
                      <View style={[styles.searchBox, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                        <Ionicons name="search" size={16} color={surface.textMuted} />
                        <TextInput
                          style={[styles.searchInput, { color: surface.text }]}
                          value={colSearch}
                          onChangeText={setColSearch}
                          placeholder="Tìm album, playlist, ca sĩ, năm..."
                          placeholderTextColor={surface.textMuted}
                        />
                        {!!colSearch && (
                          <Pressable onPress={() => setColSearch("")}>
                            <Ionicons name="close-circle" size={17} color={surface.textMuted} />
                          </Pressable>
                        )}
                      </View>

                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                        <Pressable
                          style={[styles.chipBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                          onPress={() => setFilterPicker("col_sort")}
                        >
                          <Ionicons name="swap-vertical" size={14} color={accent.accent} />
                          <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                            {COLLECTION_SORT_OPTIONS.find((o) => o.value === colSortBy)?.label || "Sắp xếp"}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.chipBtn,
                            {
                              backgroundColor: colFilterOpen || activeColFilterCount > 0 ? accent.soft : surface.elevated,
                              borderColor: colFilterOpen || activeColFilterCount > 0 ? accent.accent : surface.border,
                            },
                          ]}
                          onPress={() => setColFilterOpen((o) => !o)}
                        >
                          <Ionicons
                            name="funnel-outline"
                            size={14}
                            color={colFilterOpen || activeColFilterCount > 0 ? accent.accent : surface.textSec}
                          />
                          <Text
                            style={{
                              color: colFilterOpen || activeColFilterCount > 0 ? accent.accent : surface.textSec,
                              fontWeight: "700",
                              fontSize: 12.5,
                            }}
                          >
                            Bộ lọc{activeColFilterCount > 0 ? ` (${activeColFilterCount})` : ""}
                          </Text>
                        </Pressable>

                        {(activeColFilterCount > 0 || colSearch.trim().length > 0) && (
                          <Pressable
                            style={[styles.chipBtn, { backgroundColor: "rgba(255,92,114,0.12)", borderColor: "rgba(255,92,114,0.3)" }]}
                            onPress={() => {
                              setColTypeFilter("all");
                              setColArtistFilter("");
                              setColYearFilter("");
                              setColSearch("");
                            }}
                          >
                            <Ionicons name="close" size={14} color="#ff5c72" />
                            <Text style={{ color: "#ff5c72", fontWeight: "700", fontSize: 12.5 }}>Đặt lại</Text>
                          </Pressable>
                        )}
                      </ScrollView>

                      {colFilterOpen && (
                        <View style={[styles.filterCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                            <Pressable
                              style={[styles.miniFilterBtn, { backgroundColor: colTypeFilter !== "all" ? accent.soft : surface.surface }]}
                              onPress={() => setFilterPicker("col_type")}
                            >
                              <Text style={{ color: colTypeFilter !== "all" ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                                {colTypeFilter !== "all"
                                  ? COLLECTION_TYPES.find((t) => t.id === colTypeFilter)?.label || "Loại"
                                  : "Loại phát hành"}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={[styles.miniFilterBtn, { backgroundColor: colArtistFilter ? accent.soft : surface.surface }]}
                              onPress={() => setFilterPicker("col_artist")}
                            >
                              <Text style={{ color: colArtistFilter ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                                {colArtistFilter || "Ca sĩ"}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={[styles.miniFilterBtn, { backgroundColor: colYearFilter ? accent.soft : surface.surface }]}
                              onPress={() => setFilterPicker("col_year")}
                            >
                              <Text style={{ color: colYearFilter ? accent.accent : surface.textSec, fontSize: 12, fontWeight: "700" }}>
                                {colYearFilter ? `Năm ${colYearFilter}` : "Năm phát hành"}
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      )}
                    </View>
                  )}

                  {allCollections.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Ionicons name="albums-outline" size={44} color={accent.accent} />
                  <Text style={[styles.emptyTitle, { color: surface.text }]}>
                    {rawAllCollections.length === 0
                      ? "Chưa có Playlist / Album"
                      : "Không tìm thấy bộ sưu tập phù hợp"}
                  </Text>
                  <Text style={[styles.emptyDesc, { color: surface.textSec }]}>
                    {rawAllCollections.length === 0
                      ? "Tạo Studio Album, Repackage, EP, Single, Live Album, OST hoặc Playlist với ảnh bìa độc lập."
                      : "Hãy thử đổi bộ lọc loại phát hành, nghệ sĩ, năm hoặc từ khóa tìm kiếm."}
                  </Text>
                </View>
              ) : (
                <View style={styles.colGrid}>
                  {allCollections.map((col) => {
                    const yr = extractReleaseYear(col.releaseDate);
                    return (
                    <Pressable
                      key={col.id}
                      style={[styles.colCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                      onPress={() => setActiveCollectionId(col.id)}
                    >
                      <View style={[styles.colCardCover, { backgroundColor: accent.accent }]}>
                        {col.cover ? (
                          <Image source={{ uri: col.cover }} style={styles.coverImg} />
                        ) : (
                          <SonothecaLogo size={42} />
                        )}
                        <Pressable
                          style={styles.colCardDeleteBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            requestDeleteCollection(col);
                          }}
                        >
                          <Ionicons name="trash-outline" size={14} color="#fff" />
                        </Pressable>
                      </View>
                      <Text numberOfLines={1} style={{ color: accent.accent, fontSize: 10, fontWeight: "800", marginTop: 6 }}>
                        {(COLLECTION_TYPES.find((c) => c.id === col.type)?.label || "Album").toUpperCase()}
                      </Text>
                      <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "700", fontSize: 14 }}>
                        {col.name}
                      </Text>
                      <Text numberOfLines={1} style={{ color: surface.textMuted, fontSize: 11.5 }}>
                        {(col.songIds || []).length} bài{yr ? ` • ${yr}` : ""}
                      </Text>
                    </Pressable>
                    );
                  })}
                </View>
              )}
                </>
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* TAB 3: FAVORITES (Yêu thích) */}
      {!(nowPlayingOpen && currentSong) && activeTab === "favorites" && (
        <View style={{ flex: 1 }}>
          <View style={styles.libControls}>
            {/* Favorites Hero Banner */}
            <View
              style={[
                styles.favHeroCard,
                { backgroundColor: surface.elevated, borderColor: surface.border },
              ]}
            >
              <View style={[styles.favHeroIcon, { backgroundColor: accent.accent }]}>
                <Ionicons name="heart" size={28} color="#fff" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: accent.accent, fontSize: 10.5, fontWeight: "800", letterSpacing: 1 }}>
                  BỘ SƯU TẬP YÊU THÍCH
                </Text>
                <Text style={{ color: surface.text, fontSize: 20, fontWeight: "800", marginTop: 1 }}>
                  Bài hát yêu thích
                </Text>
                <Text style={{ color: surface.textSec, fontSize: 12.5, marginTop: 2 }}>
                  {likedSongs.length} bài hát đã thả tim
                </Text>
              </View>
            </View>

            {/* Warm Editorial Listening Recap ("Góc nghe của bạn") */}
            {listeningRecap && (
              <View
                style={[
                  styles.recapCard,
                  { backgroundColor: surface.elevated, borderColor: surface.border },
                ]}
              >
                <View style={{ gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ color: accent.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.1 }}>
                      GÓC NGHE CỦA BẠN
                    </Text>
                    <Pressable onPress={() => setActiveTab("stats")}>
                      <Text style={{ color: accent.accent, fontSize: 11.5, fontWeight: "700" }}>
                        Thống kê & lịch sử →
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={{ color: surface.text, fontSize: 16, fontWeight: "800" }}>
                    {listeningRecap.totalMinutes >= 60
                      ? `${Math.floor(listeningRecap.totalMinutes / 60)} giờ ${listeningRecap.totalMinutes % 60} phút đắm chìm`
                      : `${listeningRecap.totalMinutes} phút đắm chìm`}{" "}
                    <Text style={{ color: surface.textSec, fontSize: 12.5, fontWeight: "600" }}>
                      • {listeningRecap.totalPlays} lượt phát
                    </Text>
                  </Text>
                  {listeningRecap.mostPlayedArtist && (
                    <Text style={{ color: surface.textSec, fontSize: 12 }}>
                      Nghe nhiều nhất:{" "}
                      <Text style={{ color: surface.text, fontWeight: "700" }}>
                        {listeningRecap.mostPlayedArtist.name}
                      </Text>
                    </Text>
                  )}
                </View>

                {listeningRecap.topTrack && (
                  <Pressable
                    style={[
                      styles.recapTopRow,
                      { backgroundColor: surface.surface, borderColor: surface.border },
                    ]}
                    onPress={() => playSongAtIndex(listeningRecap.topTrack.idx)}
                  >
                    <View style={[styles.trackArt, { width: 42, height: 42, backgroundColor: accent.accent }]}>
                      {listeningRecap.topTrack.song.metadata?.picture ? (
                        <Image
                          source={{ uri: listeningRecap.topTrack.song.metadata.picture }}
                          style={styles.coverImg}
                        />
                      ) : (
                        <SonothecaLogo size={20} />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: accent.accent, fontSize: 10.5, fontWeight: "700" }}>
                        Bài nghe nhiều nhất • {listeningRecap.topTrack.plays} lượt
                      </Text>
                      <Text numberOfLines={1} style={{ color: surface.text, fontSize: 13.5, fontWeight: "700" }}>
                        {listeningRecap.topTrack.song.metadata?.title ||
                          listeningRecap.topTrack.song.name}
                      </Text>
                    </View>
                    <View style={[styles.recapPlayCircle, { backgroundColor: accent.accent }]}>
                      <Ionicons name="play" size={14} color="#fff" style={{ marginLeft: 1.5 }} />
                    </View>
                  </Pressable>
                )}
              </View>
            )}

            {likedSongs.length > 0 && (
              <>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable
                    style={[styles.primaryCta, { backgroundColor: accent.accent, marginTop: 0, flex: 1, justifyContent: "center", paddingVertical: 10 }]}
                    onPress={() => {
                      const first = likedSongs[0];
                      if (!first) return;
                      setShuffle(false);
                      playSongAtIndex(first.originalIndex);
                      setUpNextIds(likedSongs.slice(1).map((s) => s.id));
                      showToast(`Đang phát ${likedSongs.length} bài hát yêu thích`);
                    }}
                  >
                    <Ionicons name="play" size={16} color="#fff" />
                    <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13.5 }}>Phát tất cả</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.chipBtn,
                      {
                        backgroundColor: surface.elevated,
                        borderColor: surface.border,
                        paddingHorizontal: 16,
                      },
                    ]}
                    onPress={() => {
                      if (!likedSongs.length) return;
                      const shuffled = [...likedSongs].sort(() => Math.random() - 0.5);
                      setShuffle(true);
                      playSongAtIndex(shuffled[0].originalIndex);
                      setUpNextIds(shuffled.slice(1).map((s) => s.id));
                      showToast("Đang phát ngẫu nhiên danh sách Yêu thích");
                    }}
                  >
                    <Ionicons name="shuffle" size={16} color={accent.accent} />
                    <Text style={{ color: surface.text, fontWeight: "700", fontSize: 13 }}>Ngẫu nhiên</Text>
                  </Pressable>
                </View>

                <View style={[styles.searchBox, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                  <Ionicons name="search" size={16} color={surface.textMuted} />
                  <TextInput
                    style={[styles.searchInput, { color: surface.text }]}
                    value={favoritesSearch}
                    onChangeText={setFavoritesSearch}
                    placeholder="Tìm trong danh sách yêu thích..."
                    placeholderTextColor={surface.textMuted}
                  />
                  {!!favoritesSearch && (
                    <Pressable onPress={() => setFavoritesSearch("")}>
                      <Ionicons name="close-circle" size={17} color={surface.textMuted} />
                    </Pressable>
                  )}
                </View>
              </>
            )}
          </View>

          {likedSongs.length === 0 ? (
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIcon, { backgroundColor: accent.soft }]}>
                <Ionicons name="heart-outline" size={38} color={accent.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: surface.text }]}>Chưa có bài hát yêu thích</Text>
              <Text style={[styles.emptyDesc, { color: surface.textSec }]}>
                Chạm vào biểu tượng trái tim trên bất kỳ bài hát nào để lưu nhanh vào đây.
              </Text>
              <Pressable
                style={[styles.primaryCta, { backgroundColor: accent.accent }]}
                onPress={() => setActiveTab("library")}
              >
                <Ionicons name="musical-notes" size={17} color="#fff" />
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>Khám phá thư viện</Text>
              </Pressable>
            </View>
          ) : (
            <FlatList
              data={filteredLikedSongs}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 150, gap: 6 }}
              ListEmptyComponent={
                <Text style={{ color: surface.textMuted, textAlign: "center", paddingVertical: 28 }}>
                  Không tìm thấy bài hát phù hợp.
                </Text>
              }
              renderItem={({ item }) => {
                const isActive = item.originalIndex === currentSongIndex;
                const albumsArr = item.metadata?.albums || [];
                return (
                  <Pressable
                    style={[
                      styles.trackRow,
                      {
                        backgroundColor: isActive ? accent.soft : surface.elevated,
                        borderColor: isActive ? accent.accent : surface.border,
                      },
                    ]}
                    onPress={() => playSongAtIndex(item.originalIndex)}
                    onLongPress={() => setActionSong(item)}
                  >
                    <View style={[styles.trackArt, { backgroundColor: accent.accent }]}>
                      {item.metadata?.picture ? (
                        <Image source={{ uri: item.metadata.picture }} style={styles.coverImg} />
                      ) : (
                        <SonothecaLogo size={22} />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={[styles.trackTitle, { color: isActive ? accent.accent : surface.text }]}
                      >
                        {item.metadata?.title || item.name}
                      </Text>
                      <Text numberOfLines={1} style={[styles.trackSub, { color: surface.textSec }]}>
                        {item.metadata?.artist || "Nghệ sĩ chưa rõ"}
                        {albumsArr.length > 0 ? `  •  ${albumsArr[0]}` : ""}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setEditingSong(item);
                        }}
                        style={styles.rowIconBtn}
                      >
                        <Ionicons name="create-outline" size={17} color={surface.textSec} />
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          toggleLike(item.id);
                        }}
                        style={styles.rowIconBtn}
                      >
                        <Ionicons name="heart" size={18} color={accent.accent} />
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setActionSong(item);
                        }}
                        style={styles.rowIconBtn}
                      >
                        <Ionicons name="ellipsis-horizontal" size={18} color={surface.textMuted} />
                      </Pressable>
                    </View>
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      )}

      {/* TAB 4: LISTENING STATS & HISTORY */}
      {!(nowPlayingOpen && currentSong) && activeTab === "stats" && (
        <StatsTabView
          playlist={playlist}
          playStats={playStats}
          artistProfiles={artistProfiles}
          currentSongIndex={currentSongIndex}
          onPlaySong={(idx) => playSongAtIndex(idx)}
          onPlaySequence={handlePlaySequence}
          onJumpToArtist={(artistName) => {
            setFilterArtist(artistName);
            setActiveTab("library");
          }}
          onRemoveHistoryItem={handleRemoveHistoryItem}
          onClearHistory={requestClearHistory}
          onResetStats={requestResetStats}
          onGoToLibrary={() => setActiveTab("library")}
          surface={surface}
          accent={accent}
        />
      )}

      {/* TAB 5: SETTINGS */}
      {!(nowPlayingOpen && currentSong) && activeTab === "settings" && (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150, gap: 16 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: surface.text }}>Cài đặt & Hiệu ứng</Text>

          {/* Accent Colors */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>Bảng màu chủ đạo (Pastel Rose mặc định)</Text>
            <View style={styles.swatchWrap}>
              {THEME_PRESETS.map((t) => {
                const active = fx.themeId === t.id;
                return (
                  <Pressable
                    key={t.id}
                    style={[
                      styles.swatchPill,
                      {
                        backgroundColor: active ? t.soft : surface.surface,
                        borderColor: active ? t.accent : surface.border,
                      },
                    ]}
                    onPress={() => setFx((p) => ({ ...p, themeId: t.id }))}
                  >
                    <View style={[styles.swatchDot, { backgroundColor: t.accent }]} />
                    <Text style={{ color: surface.text, fontSize: 12.5, fontWeight: "700" }}>{t.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 9 Surface Themes */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>Màu sắc nền (Tối & Sáng)</Text>
            <View style={styles.swatchWrap}>
              {SURFACE_PRESETS.map((s) => {
                const active = fx.surfaceId === s.id;
                return (
                  <Pressable
                    key={s.id}
                    style={[
                      styles.swatchPill,
                      {
                        backgroundColor: active ? accent.soft : surface.surface,
                        borderColor: active ? accent.accent : surface.border,
                      },
                    ]}
                    onPress={() => setFx((p) => ({ ...p, surfaceId: s.id }))}
                  >
                    <View style={[styles.swatchDot, { backgroundColor: s.bg, borderWidth: 1, borderColor: surface.textMuted }]} />
                    <Text style={{ color: surface.text, fontSize: 12.5, fontWeight: "700" }}>{s.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Vinyl Style & Tonearm */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>Đĩa than Vinyl</Text>
            <View style={styles.swatchWrap}>
              {VINYL_STYLES.map((v) => {
                const active = fx.vinylStyle === v.id;
                return (
                  <Pressable
                    key={v.id}
                    style={[
                      styles.swatchPill,
                      {
                        backgroundColor: active ? accent.soft : surface.surface,
                        borderColor: active ? accent.accent : surface.border,
                      },
                    ]}
                    onPress={() => setFx((p) => ({ ...p, vinylStyle: v.id }))}
                  >
                    <Text style={{ color: active ? accent.accent : surface.text, fontSize: 12.5, fontWeight: "700" }}>
                      {v.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
              <Text style={{ color: surface.text, fontWeight: "600" }}>Hiển thị cần đọc đĩa than (Tonearm)</Text>
              <Switch
                value={fx.showTonearm}
                onValueChange={(val) => setFx((p) => ({ ...p, showTonearm: val }))}
                trackColor={{ false: surface.surface, true: accent.accent }}
              />
            </View>
          </View>

          {/* Speed & Sleep Timer */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>Tốc độ phát & Hẹn giờ tắt nhạc</Text>
            <View style={styles.swatchWrap}>
              {SPEED_OPTIONS.map((r) => (
                <Pressable
                  key={r}
                  style={[
                    styles.swatchPill,
                    {
                      backgroundColor: playbackRate === r ? accent.accent : surface.surface,
                      borderColor: playbackRate === r ? accent.accent : surface.border,
                    },
                  ]}
                  onPress={() => setPlaybackRate(r)}
                >
                  <Text style={{ color: playbackRate === r ? "#fff" : surface.text, fontWeight: "700", fontSize: 12.5 }}>
                    {r}x
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.swatchWrap}>
              {SLEEP_OPTIONS.map((min) => (
                <Pressable
                  key={min}
                  style={[
                    styles.swatchPill,
                    {
                      backgroundColor:
                        (min === 0 && sleepRemainingSec === null) ||
                        (min > 0 && sleepRemainingSec !== null && Math.ceil(sleepRemainingSec / 60) === min)
                          ? accent.accent
                          : surface.surface,
                      borderColor: surface.border,
                    },
                  ]}
                  onPress={() => {
                    if (min === 0) {
                      setSleepRemainingSec(null);
                      showToast("Đã tắt hẹn giờ ngủ");
                    } else {
                      setSleepRemainingSec(min * 60);
                      showToast(`Sẽ tự dừng nhạc sau ${min} phút`);
                    }
                  }}
                >
                  <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                    {min === 0 ? "Tắt hẹn giờ" : `${min} phút`}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Rescan Embedded Metadata from Audio Files */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>Đọc thẻ từ tệp nhạc (ID3 / M4A)</Text>
            <Text style={{ color: surface.textSec, fontSize: 12.5, lineHeight: 18 }}>
              Tự động trích xuất Album, Ca sĩ, Thể loại, Ảnh bìa và Lời bài hát nhúng sẵn trong tệp .mp3 / .m4a.
            </Text>
            <Pressable
              style={[styles.primaryCta, { backgroundColor: accent.accent, alignSelf: "flex-start", marginTop: 2 }]}
              onPress={handleRescanAllTags}
            >
              <Ionicons name="refresh" size={16} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
                Quét lại thẻ từ tệp ({playlist.length} bài)
              </Text>
            </Pressable>
          </View>

          {/* Sonotheca Recycle Bin / Trash Card */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>
              Thùng rác Sonotheca{trashItems.length > 0 ? ` (${trashItems.length} bài)` : ""}
            </Text>
            <Text style={{ color: surface.textSec, fontSize: 12.5, lineHeight: 18 }}>
              {trashItems.length > 0
                ? `Đang giữ ${trashItems.length} bài hát${
                    formatMobileMb(trashItems) ? ` (${formatMobileMb(trashItems)})` : ""
                  } trong 30 ngày — khôi phục về thư viện hoặc dọn sạch để giải phóng bộ nhớ.`
                : "Các bài hát bạn xóa sẽ được chuyển vào đây và giữ an toàn 30 ngày trước khi xóa vĩnh viễn."}
            </Text>
            <Pressable
              style={[styles.chipBtn, { alignSelf: "flex-start", backgroundColor: surface.surface, borderColor: surface.border }]}
              onPress={() => setTrashOpen(true)}
            >
              <Ionicons name="trash-bin-outline" size={15} color={accent.accent} />
              <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                Mở Thùng rác{trashItems.length > 0 ? ` (${trashItems.length})` : ""}
              </Text>
            </Pressable>
          </View>

          {/* Smart Deduplication & Cross-Device Backup (.sonotheca.json) */}
          <View style={[styles.setCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <Text style={[styles.setTitle, { color: surface.text }]}>Lọc trùng & Sao lưu (.sonotheca.json)</Text>
            <Text style={{ color: surface.textSec, fontSize: 12.5, lineHeight: 18 }}>
              Dọn sạch bài hát trùng lặp hoặc xuất/nhập toàn bộ bộ sưu tập, yêu thích, hồ sơ ca sĩ và thống kê nghe giữa Web và Mobile.
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <Pressable
                style={[styles.chipBtn, { backgroundColor: accent.soft, borderColor: accent.accent }]}
                onPress={handleScanRemoveDuplicates}
              >
                <Ionicons name="sparkles-outline" size={15} color={accent.accent} />
                <Text style={{ color: accent.accent, fontWeight: "700", fontSize: 12.5 }}>
                  Quét bài trùng
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chipBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                onPress={handleExportBackup}
              >
                <Ionicons name="share-outline" size={15} color={surface.text} />
                <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                  Xuất sao lưu
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chipBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                onPress={handleImportBackup}
              >
                <Ionicons name="download-outline" size={15} color={surface.text} />
                <Text style={{ color: surface.text, fontWeight: "700", fontSize: 12.5 }}>
                  Nhập bản lưu
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      )}

      {/* Floating Hi-Fi Luxury Mini-Player Bar (Opaque Vinyl-Sleeve + Peeking Spinning Disc) */}
      {currentSong && !nowPlayingOpen && (
        <View style={[styles.miniPlayerWrap, { bottom: 64 + navBottomPad }]}>
          <Pressable
            style={[
              styles.miniPlayer,
              {
                backgroundColor: surface.elevated,
                borderColor: isPlaying ? accent.accent : surface.border,
                shadowColor: isPlaying ? accent.accent : "#000",
              },
            ]}
            onPress={() => setNowPlayingOpen(true)}
          >
            {/* Signature Vinyl-Sleeve Cover Stage (Fixed 64px slot = ZERO horizontal text shift on Play/Pause!) */}
            <View style={styles.miniSleeveStage}>
              <Animated.View
                style={[
                  styles.miniVinylDisc,
                  {
                    opacity: miniDiscOpacity,
                    transform: [{ translateX: miniDiscTranslateX }, { rotate: miniRotate }],
                  },
                ]}
              >
                <View style={styles.miniVinylGroove} />
                <View style={[styles.miniVinylLabel, { backgroundColor: accent.accent }]}>
                  {currentSong.metadata?.picture ? (
                    <Image source={{ uri: currentSong.metadata.picture }} style={styles.coverImg} />
                  ) : null}
                </View>
                <View style={styles.miniVinylHole} />
              </Animated.View>

              <View
                style={[
                  styles.miniSleeveCover,
                  {
                    backgroundColor: accent.accent,
                    borderColor: "rgba(255,255,255,0.34)",
                  },
                ]}
              >
                {currentSong.metadata?.picture ? (
                  <Image source={{ uri: currentSong.metadata.picture }} style={styles.coverImg} />
                ) : (
                  <SonothecaLogo size={23} />
                )}
              </View>
            </View>

            {/* Track Title + Live EQ / Synced Lyric / Artist */}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={1} style={[styles.miniTitleText, { color: surface.text }]}>
                {currentSong.metadata?.title || currentSong.name}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {isPlaying && (
                  <Ionicons name="stats-chart" size={11} color={accent.accent} />
                )}
                <Text
                  numberOfLines={1}
                  style={{
                    color: activeLyricText ? accent.accent : surface.textSec,
                    fontSize: 11.5,
                    fontWeight: "600",
                    flex: 1,
                  }}
                >
                  {activeLyricText || currentSong.metadata?.artist || "Nghệ sĩ chưa rõ"}
                </Text>
              </View>
            </View>

            {/* Quick Controls: Heart + Glowing Play/Pause + Skip Next */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Pressable
                style={styles.miniIconBtn}
                onPress={(e) => {
                  e.stopPropagation();
                  toggleLike(currentSong.id);
                }}
              >
                <Ionicons
                  name={isCurrentLiked ? "heart" : "heart-outline"}
                  size={18}
                  color={isCurrentLiked ? accent.accent : surface.textSec}
                />
              </Pressable>

              <Pressable
                style={[
                  styles.miniPlayHalo,
                  { backgroundColor: accent.soft },
                ]}
                onPress={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
              >
                <View style={[styles.miniPlayBtn, { backgroundColor: accent.accent }]}>
                  <Ionicons
                    name={isPlaying ? "pause" : "play"}
                    size={17}
                    color="#fff"
                    style={!isPlaying ? { marginLeft: 2 } : undefined}
                  />
                </View>
              </Pressable>

              <Pressable
                style={styles.miniIconBtn}
                onPress={(e) => {
                  e.stopPropagation();
                  handleNextSong(false);
                }}
              >
                <Ionicons name="play-skip-forward" size={18} color={surface.text} />
              </Pressable>
            </View>

            {/* Sleek Inset Rounded Progress Track */}
            <View style={[styles.miniProgressTrack, { backgroundColor: surface.surface }]}>
              <View
                style={[
                  styles.miniProgressFill,
                  { width: `${progressPct}%`, backgroundColor: accent.accent },
                ]}
              />
            </View>
          </Pressable>
        </View>
      )}

      {/* Thumb-Zone Native Bottom Navigation (Proper iOS Home Indicator Safe-Area Padding!) */}
      {!(nowPlayingOpen && currentSong) && (
        <View
          style={[
            styles.bottomNav,
            {
              backgroundColor: surface.elevated,
              borderTopColor: surface.border,
              paddingBottom: navBottomPad,
            },
          ]}
        >
          {[
            { key: "library", label: "Thư viện", icon: "musical-notes-outline", activeIcon: "musical-notes" },
            { key: "collections", label: "Bộ sưu tập", icon: "albums-outline", activeIcon: "albums" },
            {
              key: "favorites",
              label: "Yêu thích",
              icon: "heart-outline",
              activeIcon: "heart",
              badge: likedIds.length > 0 ? likedIds.length : 0,
            },
            { key: "stats", label: "Thống kê", icon: "bar-chart-outline", activeIcon: "bar-chart" },
            { key: "settings", label: "Cài đặt", icon: "settings-outline", activeIcon: "settings" },
          ].map((tab) => {
            const active = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={styles.navItem}
                onPress={() => setActiveTab(tab.key)}
              >
                <View style={[styles.navPill, active && { backgroundColor: accent.soft }]}>
                  <Ionicons
                    name={active ? tab.activeIcon : tab.icon}
                    size={21}
                    color={active ? accent.accent : surface.textMuted}
                  />
                  {!!tab.badge && (
                    <View style={[styles.navBadge, { backgroundColor: accent.accent }]}>
                      <Text style={styles.navBadgeText}>
                        {tab.badge > 99 ? "99+" : tab.badge}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={{ fontSize: 10.5, fontWeight: "700", color: active ? accent.accent : surface.textMuted }}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* DEDICATED FULL-SCREEN NOW PLAYING PAGE (NOT a modal, NOT a tab, clean unobstructed Vinyl + Lyrics below!) */}
      {nowPlayingOpen && currentSong && (
        <View style={[styles.npScreen, { backgroundColor: surface.bg }]}>
          {/* Top Navigation Bar */}
          <View style={styles.npTopBar}>
            <Pressable
              style={[styles.npHeaderBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
              onPress={() => setNowPlayingOpen(false)}
            >
              <Ionicons name="arrow-back" size={20} color={surface.text} />
            </Pressable>

            <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 10 }}>
              <Text style={{ color: accent.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.4 }}>
                ĐANG PHÁT
              </Text>
              <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 12, fontWeight: "600", marginTop: 1 }}>
                {currentSong.metadata?.album || currentSong.metadata?.releaseType || "Sonotheca Hi-Fi"}
              </Text>
            </View>

            <Pressable
              style={[styles.npHeaderBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
              onPress={() => setEditingSong(currentSong)}
            >
              <Ionicons name="create-outline" size={19} color={surface.text} />
            </Pressable>
          </View>

          <ScrollView
            ref={npScrollRef}
            scrollEnabled={scrubTime === null}
            contentContainerStyle={styles.npBody}
            showsVerticalScrollIndicator={false}
          >
            {/* Pure Unobstructed Vinyl Turntable */}
            <VinylTurntable
              picture={currentSong.metadata?.picture}
              isPlaying={isPlaying}
              accent={accent}
              vinylStyle={fx.vinylStyle}
              showTonearm={fx.showTonearm}
              size={246}
            />

            {/* Subtle Live 1-Line Synced Lyric Ticker cleanly BELOW the Vinyl (never covering the disc!) */}
            {!!activeLyricText && (
              <Pressable
                style={[
                  styles.npLyricTicker,
                  { backgroundColor: surface.elevated, borderColor: accent.soft },
                ]}
                onPress={() =>
                  npScrollRef.current?.scrollTo({
                    y: Math.max(0, lyricsSectionYRef.current - 12),
                    animated: true,
                  })
                }
              >
                <Ionicons name="musical-notes" size={13} color={accent.accent} />
                <Text numberOfLines={1} style={{ color: accent.accent, fontSize: 12.5, fontWeight: "700", flex: 1 }}>
                  {activeLyricText}
                </Text>
                <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
              </Pressable>
            )}

            {/* Track Title, Artist & Favorite */}
            <View style={styles.npMetaRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={[styles.npTitle, { color: surface.text }]}>
                  {currentSong.metadata?.title || currentSong.name}
                </Text>
                <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 14.5, marginTop: 3 }}>
                  {currentSong.metadata?.artist || "Nghệ sĩ chưa rõ"}
                </Text>
              </View>
              <Pressable
                onPress={() => toggleLike(currentSong.id)}
                style={[
                  styles.npLikeBtn,
                  {
                    backgroundColor: isCurrentLiked ? accent.soft : surface.elevated,
                    borderColor: isCurrentLiked ? accent.accent : surface.border,
                  },
                ]}
              >
                <Ionicons
                  name={isCurrentLiked ? "heart" : "heart-outline"}
                  size={22}
                  color={isCurrentLiked ? accent.accent : surface.textSec}
                />
              </Pressable>
            </View>

            {/* Interactive Draggable / Scrubbable Seek Bar */}
            <View style={{ gap: 4 }}>
              <View
                ref={seekTrackRef}
                style={styles.seekHitArea}
                onLayout={(e) => {
                  seekBarWidthRef.current = Math.max(1, e.nativeEvent.layout.width);
                  seekTrackRef.current?.measureInWindow?.((x, _y, w) => {
                    seekBarLeftRef.current = x;
                    if (w > 0) seekBarWidthRef.current = w;
                  });
                }}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderTerminationRequest={() => false}
                onResponderGrant={(e) => {
                  const pageX = e.nativeEvent.pageX;
                  seekTrackRef.current?.measureInWindow?.((x, _y, w) => {
                    seekBarLeftRef.current = x;
                    if (w > 0) seekBarWidthRef.current = w;
                    setScrubTime(computeScrubTimeFromPageX(pageX));
                  });
                  setScrubTime(computeScrubTimeFromPageX(pageX));
                }}
                onResponderMove={(e) => {
                  setScrubTime(computeScrubTimeFromPageX(e.nativeEvent.pageX));
                }}
                onResponderRelease={(e) => {
                  const finalSec = computeScrubTimeFromPageX(e.nativeEvent.pageX);
                  setScrubTime(null);
                  if (duration > 0) {
                    player.seekTo(finalSec).catch(() => {});
                  }
                }}
                onResponderTerminate={() => setScrubTime(null)}
              >
                <View style={[styles.seekTrack, { backgroundColor: surface.surface }]}>
                  <View
                    style={[
                      styles.seekFill,
                      { width: `${progressPct}%`, backgroundColor: accent.accent },
                    ]}
                  />
                </View>
                {/* Interactive Draggable Thumb Knob */}
                <View
                  pointerEvents="none"
                  style={[
                    styles.seekThumbWrap,
                    {
                      left: `${progressPct}%`,
                      backgroundColor: scrubTime !== null ? accent.soft : "transparent",
                      transform: [
                        { translateX: -12 },
                        { scale: scrubTime !== null ? 1.2 : 1 },
                      ],
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.seekThumb,
                      { backgroundColor: accent.accent, borderColor: "#fff" },
                    ]}
                  />
                </View>
              </View>

              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text
                  style={{
                    color: scrubTime !== null ? accent.accent : surface.textSec,
                    fontSize: 12,
                    fontWeight: scrubTime !== null ? "800" : "600",
                  }}
                >
                  {formatTime(effectiveTime)}
                </Text>
                <Text style={{ color: surface.textSec, fontSize: 12, fontWeight: "600" }}>
                  -{formatTime(Math.max(0, duration - effectiveTime))}
                </Text>
              </View>
            </View>

            {/* 5-Button Transport Controls */}
            <View style={styles.transportRow}>
              <Pressable onPress={() => setShuffle((s) => !s)} style={styles.ctrlBtn}>
                <Ionicons name="shuffle" size={22} color={shuffle ? accent.accent : surface.textMuted} />
              </Pressable>
              <Pressable onPress={handlePrevSong} style={styles.ctrlBtn}>
                <Ionicons name="play-skip-back" size={28} color={surface.text} />
              </Pressable>
              <Pressable
                onPress={togglePlay}
                style={[styles.heroPlayBtn, { backgroundColor: accent.accent }]}
              >
                <Ionicons name={isPlaying ? "pause" : "play"} size={30} color="#fff" />
              </Pressable>
              <Pressable onPress={() => handleNextSong(false)} style={styles.ctrlBtn}>
                <Ionicons name="play-skip-forward" size={28} color={surface.text} />
              </Pressable>
              <Pressable
                onPress={() =>
                  setRepeatMode((m) => (m === "off" ? "all" : m === "all" ? "one" : "off"))
                }
                style={styles.ctrlBtn}
              >
                <Ionicons
                  name="repeat"
                  size={22}
                  color={repeatMode !== "off" ? accent.accent : surface.textMuted}
                />
                {repeatMode === "one" && (
                  <Text
                    style={{
                      position: "absolute",
                      fontSize: 9,
                      fontWeight: "800",
                      color: accent.accent,
                      bottom: 4,
                    }}
                  >
                    1
                  </Text>
                )}
              </Pressable>
            </View>

            {/* Clever Bottom Utility Strip: Scroll to Lyrics | Compact "Tiếp theo" Peek Pill | Queue Sheet Button */}
            <View
              style={[
                styles.npUtilityStrip,
                { backgroundColor: surface.elevated, borderColor: surface.border },
              ]}
            >
              <Pressable
                style={[
                  styles.npUtilIconBtn,
                  parsedLyrics.lines.length > 0 && { backgroundColor: accent.soft },
                ]}
                onPress={() =>
                  npScrollRef.current?.scrollTo({
                    y: Math.max(0, lyricsSectionYRef.current - 12),
                    animated: true,
                  })
                }
              >
                <Ionicons
                  name="musical-notes-outline"
                  size={19}
                  color={parsedLyrics.lines.length > 0 ? accent.accent : surface.textSec}
                />
              </Pressable>

              <Pressable
                style={styles.npUpNextPeek}
                onPress={() => setQueueSheetOpen(true)}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: accent.accent, fontSize: 10, fontWeight: "800", letterSpacing: 0.6 }}>
                    {upNextSongs.length > 0
                      ? `HÀNG CHỜ (${upNextSongs.length}) • TIẾP THEO`
                      : "TIẾP THEO"}
                  </Text>
                  <Text numberOfLines={1} style={{ color: surface.text, fontSize: 12.5, fontWeight: "700" }}>
                    {nextUpDisplaySong
                      ? nextUpDisplaySong.metadata?.title || nextUpDisplaySong.name
                      : "Mở danh sách hàng chờ"}
                  </Text>
                </View>
                <Ionicons name="chevron-up" size={16} color={surface.textMuted} />
              </Pressable>

              <Pressable
                style={[
                  styles.npUtilIconBtn,
                  upNextSongs.length > 0 && { backgroundColor: accent.soft },
                ]}
                onPress={() => setQueueSheetOpen(true)}
              >
                <Ionicons
                  name="list"
                  size={20}
                  color={upNextSongs.length > 0 ? accent.accent : surface.textSec}
                />
                {upNextSongs.length > 0 && (
                  <View style={[styles.queueDotBadge, { backgroundColor: accent.accent }]}>
                    <Text style={styles.navBadgeText}>{upNextSongs.length}</Text>
                  </View>
                )}
              </Pressable>
            </View>

            {/* Dedicated Running Lyrics Card cleanly BELOW Controls on the same screen (NEVER covering the vinyl!) */}
            <View
              onLayout={(e) => {
                lyricsSectionYRef.current = e.nativeEvent.layout.y;
              }}
              style={[
                styles.npLyricsCard,
                { backgroundColor: surface.elevated, borderColor: surface.border },
              ]}
            >
              <View style={styles.npLyricsHeader}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <Ionicons name="musical-notes" size={16} color={accent.accent} />
                  <Text style={{ color: surface.text, fontSize: 15, fontWeight: "800" }}>
                    Lời bài hát
                  </Text>
                </View>
                <Pressable
                  style={[styles.miniFilterBtn, { backgroundColor: surface.surface }]}
                  onPress={() => openSongEditor(currentSong, "lyrics")}
                >
                  <Text style={{ color: surface.text, fontSize: 12, fontWeight: "700" }}>
                    {parsedLyrics.lines.length > 0 ? "Sửa lời" : "+ Thêm lời"}
                  </Text>
                </Pressable>
              </View>

              {parsedLyrics.lines.length === 0 ? (
                <View style={{ alignItems: "center", paddingVertical: 22, gap: 8 }}>
                  <Text style={{ color: surface.textSec, fontSize: 13.5, textAlign: "center", lineHeight: 20 }}>
                    Chưa có lời bài hát. Nhấn "+ Thêm lời" để dán lời thường hoặc lời .LRC chạy đồng bộ.
                  </Text>
                </View>
              ) : (
                <ScrollView
                  ref={lyricsInnerScrollRef}
                  style={styles.npLyricsScrollBox}
                  contentContainerStyle={{ gap: 6, paddingBottom: 16 }}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                >
                  {parsedLyrics.lines.map((line, i) => {
                    const active = i === activeLyricIdx;
                    const past = activeLyricIdx >= 0 && i < activeLyricIdx;
                    return (
                      <Pressable
                        key={`${i}-${line.text.slice(0, 10)}`}
                        onLayout={(e) => {
                          lyricLineYRef.current[i] = e.nativeEvent.layout.y;
                        }}
                        disabled={line.time === null}
                        onPress={() => line.time !== null && player.seekTo(line.time).catch(() => {})}
                        style={styles.npLyricRow}
                      >
                        <Text
                          style={{
                            fontSize: 15.5,
                            fontWeight: active ? "800" : "500",
                            lineHeight: 23,
                            color: active
                              ? accent.accent
                              : past
                              ? surface.textMuted
                              : surface.textSec,
                          }}
                        >
                          {line.text}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          </ScrollView>
        </View>
      )}

      {/* Slide-Up Up-Next Queue Bottom Sheet Modal */}
      <Modal
        visible={queueSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setQueueSheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setQueueSheetOpen(false)}>
          <Pressable
            style={[
              styles.queueSheet,
              { backgroundColor: surface.elevated, borderColor: surface.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.handle, { backgroundColor: surface.border }]} />

            <View style={styles.queueSheetHeader}>
              <View>
                <Text style={{ color: surface.text, fontSize: 17, fontWeight: "800" }}>
                  Hàng chờ phát
                </Text>
                <Text style={{ color: surface.textSec, fontSize: 12, marginTop: 1 }}>
                  {upNextSongs.length > 0
                    ? `${upNextSongs.length} bài ưu tiên phát tiếp theo`
                    : "Tự động phát tiếp theo từ thư viện"}
                </Text>
              </View>
              {upNextSongs.length > 0 && (
                <Pressable
                  style={[styles.miniFilterBtn, { backgroundColor: "rgba(255,92,114,0.14)" }]}
                  onPress={() => {
                    setUpNextIds([]);
                    showToast("Đã dọn trống hàng chờ ưu tiên");
                  }}
                >
                  <Text style={{ color: "#ff5c72", fontSize: 12, fontWeight: "700" }}>Xóa hết</Text>
                </Pressable>
              )}
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
              {upNextSongs.length > 0 && (
                <>
                  <Text style={[styles.queueSectionTitle, { color: accent.accent }]}>
                    PHÁT TIẾP THEO ({upNextSongs.length})
                  </Text>
                  {upNextSongs.map((s, idx) => (
                    <View
                      key={`q-${s.id}-${idx}`}
                      style={[styles.queueItemCard, { backgroundColor: surface.surface, borderColor: surface.border }]}
                    >
                      <Pressable
                        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}
                        onPress={() => {
                          const targetIdx = playlist.findIndex((x) => x.id === s.id);
                          setUpNextIds((prev) => prev.filter((_, i) => i !== idx));
                          if (targetIdx !== -1) playSongAtIndex(targetIdx);
                          setQueueSheetOpen(false);
                        }}
                      >
                        <View style={[styles.queueArt, { backgroundColor: accent.accent }]}>
                          {s.metadata?.picture ? (
                            <Image source={{ uri: s.metadata.picture }} style={styles.coverImg} />
                          ) : (
                            <SonothecaLogo size={16} />
                          )}
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "700", fontSize: 13.5 }}>
                            {s.metadata?.title || s.name}
                          </Text>
                          <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 11.5 }}>
                            {s.metadata?.artist || "Nghệ sĩ chưa rõ"}
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable
                        style={styles.rowIconBtn}
                        onPress={() => setUpNextIds((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Ionicons name="close" size={18} color={surface.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                </>
              )}

              <Text style={[styles.queueSectionTitle, { color: surface.textMuted, marginTop: upNextSongs.length > 0 ? 8 : 0 }]}>
                TIẾP THEO TRONG DANH SÁCH
              </Text>
              {autoNextSongs.length === 0 ? (
                <Text style={{ color: surface.textMuted, textAlign: "center", paddingVertical: 18, fontSize: 13 }}>
                  Thêm nhiều bài hát hơn để xem danh sách phát tiếp theo.
                </Text>
              ) : (
                autoNextSongs.map((s) => (
                  <View
                    key={`auto-${s.id}`}
                    style={[styles.queueItemCard, { backgroundColor: surface.surface, borderColor: surface.border }]}
                  >
                    <Pressable
                      style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}
                      onPress={() => {
                        playSongAtIndex(s.originalIndex);
                        setQueueSheetOpen(false);
                      }}
                    >
                      <View style={[styles.queueArt, { backgroundColor: accent.accent }]}>
                        {s.metadata?.picture ? (
                          <Image source={{ uri: s.metadata.picture }} style={styles.coverImg} />
                        ) : (
                          <SonothecaLogo size={16} />
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "700", fontSize: 13.5 }}>
                          {s.metadata?.title || s.name}
                        </Text>
                        <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 11.5 }}>
                          {s.metadata?.artist || "Nghệ sĩ chưa rõ"}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      style={styles.rowIconBtn}
                      onPress={() => {
                        setUpNextIds((prev) => [s.id, ...prev.filter((id) => id !== s.id)]);
                        showToast(`Đã đưa "${s.metadata?.title || s.name}" lên đầu hàng chờ`);
                      }}
                    >
                      <Ionicons name="arrow-up-circle-outline" size={19} color={accent.accent} />
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Native Track Action Bottom Sheet */}
      <Modal
        visible={Boolean(actionSong)}
        transparent
        animationType="slide"
        onRequestClose={() => setActionSong(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setActionSong(null)}>
          <Pressable
            style={[styles.actionSheet, { backgroundColor: surface.elevated, borderColor: surface.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            {actionSong && (
              <>
                <View style={[styles.handle, { backgroundColor: surface.border }]} />
                <Text numberOfLines={1} style={{ color: surface.text, fontSize: 16, fontWeight: "800", marginBottom: 4 }}>
                  {actionSong.metadata?.title || actionSong.name}
                </Text>
                <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 12.5, marginBottom: 12 }}>
                  {actionSong.metadata?.artist || "Nghệ sĩ chưa rõ"}
                </Text>

                {[
                  {
                    icon: "play",
                    label: "Phát ngay",
                    onPress: () => {
                      playSongAtIndex(actionSong.originalIndex);
                      setActionSong(null);
                    },
                  },
                  {
                    icon: "list-outline",
                    label: "Phát tiếp theo",
                    onPress: () => {
                      setUpNextIds((prev) => [actionSong.id, ...prev.filter((id) => id !== actionSong.id)]);
                      showToast("Đã thêm vào hàng chờ phát tiếp theo");
                      setActionSong(null);
                    },
                  },
                  {
                    icon: "create-outline",
                    label: "Sửa thông tin & lời bài hát",
                    onPress: () => {
                      setEditingSong(actionSong);
                      setActionSong(null);
                    },
                  },
                  {
                    icon: "checkbox-outline",
                    label: "Chọn nhiều bài",
                    onPress: () => {
                      setSelectionMode(true);
                      setSelectedIds((prev) => [...new Set([...prev, actionSong.id])]);
                      setActionSong(null);
                    },
                  },
                ].map((act) => (
                  <Pressable key={act.label} style={styles.actionRow} onPress={act.onPress}>
                    <Ionicons name={act.icon} size={20} color={surface.text} />
                    <Text style={{ color: surface.text, fontWeight: "600", fontSize: 15 }}>{act.label}</Text>
                  </Pressable>
                ))}

                {collections.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
                    {collections.map((c) => (
                      <Pressable
                        key={c.id}
                        style={[styles.chipBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                        onPress={() => {
                          addSongsToCollection(c.id, [actionSong.id]);
                          setActionSong(null);
                        }}
                      >
                        <Ionicons name="folder-open-outline" size={14} color={accent.accent} />
                        <Text style={{ color: surface.text, fontSize: 12.5, fontWeight: "600" }}>{c.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}

                <Pressable
                  style={[styles.actionRow, { marginTop: 4 }]}
                  onPress={() => {
                    const id = actionSong.id;
                    setActionSong(null);
                    requestDeleteSongs([id]);
                  }}
                >
                  <Ionicons name="trash-outline" size={20} color="#ff5c72" />
                  <Text style={{ color: "#ff5c72", fontWeight: "700", fontSize: 15 }}>Xóa bài hát này</Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Filter Pickers */}
      <OptionPickerModal
        visible={filterPicker === "artist"}
        title="Lọc theo Ca sĩ"
        options={[{ value: "", label: "Tất cả ca sĩ" }, ...suggestions.artists.map((v) => ({ value: v, label: v }))]}
        selectedValue={filterArtist}
        onSelectSingle={setFilterArtist}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "album"}
        title="Lọc theo Album"
        options={[{ value: "", label: "Tất cả album" }, ...suggestions.albums.map((v) => ({ value: v, label: v }))]}
        selectedValue={filterAlbum}
        onSelectSingle={setFilterAlbum}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "genre"}
        title="Lọc theo Thể loại"
        options={[{ value: "", label: "Tất cả thể loại" }, ...suggestions.genres.map((v) => ({ value: v, label: v }))]}
        selectedValue={filterGenre}
        onSelectSingle={setFilterGenre}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "type"}
        title="Lọc theo Loại phát hành"
        options={[{ value: "", label: "Tất cả loại" }, ...RELEASE_TYPES.map((v) => ({ value: v, label: v }))]}
        selectedValue={filterType}
        onSelectSingle={setFilterType}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />

      {/* Album / Collection Sort & Filter Pickers */}
      <OptionPickerModal
        visible={filterPicker === "col_sort"}
        title="Sắp xếp Bộ sưu tập / Album"
        options={COLLECTION_SORT_OPTIONS}
        selectedValue={colSortBy}
        onSelectSingle={setColSortBy}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "col_type"}
        title="Lọc theo Loại phát hành"
        options={[
          { value: "all", label: "Tất cả loại phát hành" },
          ...COLLECTION_TYPES.map((ct) => {
            const count = collectionFilterMeta.typeCounts.get(ct.id) || 0;
            return { value: ct.id, label: `${ct.label}${count ? ` (${count})` : ""}` };
          }),
        ]}
        selectedValue={colTypeFilter}
        onSelectSingle={setColTypeFilter}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "col_artist"}
        title="Lọc Album theo Ca sĩ"
        options={[
          { value: "", label: "Tất cả ca sĩ" },
          ...collectionFilterMeta.artists.map((v) => ({ value: v, label: v })),
        ]}
        selectedValue={colArtistFilter}
        onSelectSingle={setColArtistFilter}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "col_year"}
        title="Lọc Album theo Năm phát hành"
        options={[
          { value: "", label: "Tất cả năm phát hành" },
          ...collectionFilterMeta.years.map((v) => ({ value: v, label: `Năm ${v}` })),
        ]}
        selectedValue={colYearFilter}
        onSelectSingle={setColYearFilter}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />

      {/* Artist Sort & Filter Pickers */}
      <OptionPickerModal
        visible={filterPicker === "artist_sort"}
        title="Sắp xếp Ca sĩ / Nghệ sĩ"
        options={ARTIST_SORT_OPTIONS}
        selectedValue={artistSortBy}
        onSelectSingle={setArtistSortBy}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={filterPicker === "artist_genre"}
        title="Lọc Ca sĩ theo Thể loại"
        options={[
          { value: "", label: "Tất cả thể loại" },
          ...artistGenreOptions.map((v) => ({ value: v, label: v })),
        ]}
        selectedValue={artistGenreFilter}
        onSelectSingle={setArtistGenreFilter}
        onClose={() => setFilterPicker(null)}
        surface={surface}
        accent={accent}
      />

      {/* Song Metadata & Spacious Lyrics Studio Modal */}
      <SongEditModal
        visible={Boolean(editingSong)}
        song={editingSong}
        initialTab={editingSongTab}
        suggestions={suggestions}
        currentTime={currentTime}
        onSave={handleSaveSongMeta}
        onClose={() => {
          setEditingSong(null);
          setEditingSongTab("info");
        }}
        surface={surface}
        accent={accent}
      />

      {/* Collection Create/Edit Modal */}
      <CollectionModal
        visible={collectionModalOpen}
        initialCollection={editingCollection}
        playlist={playlist}
        artistSuggestions={suggestions.artists}
        onSave={handleSaveCollection}
        onClose={() => {
          setCollectionModalOpen(false);
          setEditingCollection(null);
        }}
        surface={surface}
        accent={accent}
      />

      {/* Artist Metadata Editor Modal (updates all songs & writes ID3v2.3 to .mp3!) */}
      <ArtistEditModal
        visible={Boolean(editingArtist)}
        artist={editingArtist}
        onSave={handleSaveArtistInfo}
        onClose={() => setEditingArtist(null)}
        surface={surface}
        accent={accent}
      />

      {/* Sonotheca Internal Recycle Bin / Trash Modal */}
      <TrashModal
        visible={trashOpen}
        trashItems={trashItems}
        onRestoreItems={handleRestoreTrashItems}
        onRequestDeletePermanent={(ids) => requestPermanentDeleteTrash(ids)}
        onRequestEmptyTrash={() => requestPermanentDeleteTrash(trashItems.map((t) => t.id))}
        onClose={() => setTrashOpen(false)}
        surface={surface}
        accent={accent}
      />

      {/* 100% Internal Confirm Modal (with 2-Step Original File Deletion Safeguard) */}
      <ConfirmModal
        visible={Boolean(confirmState.visible)}
        title={confirmState.title}
        message={confirmState.message}
        items={confirmState.items}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        checkboxOption={confirmState.checkboxOption}
        onConfirm={(opts) => confirmState.onConfirm?.(opts)}
        onCancel={closeConfirm}
        surface={surface}
        accent={accent}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SonothecaMobileApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  brandName: { fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  brandTag: { fontSize: 9.5, fontWeight: "700", letterSpacing: 1.2 },
  addMusicBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  sleepPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
  },
  toast: {
    position: "absolute",
    top: 72,
    left: 16,
    right: 16,
    zIndex: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  toastText: { fontSize: 13, fontWeight: "700", flex: 1 },
  libControls: { padding: 14, gap: 10 },
  searchBox: {
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14.5 },
  chipBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterCard: {
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  miniFilterBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  selectBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  trackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  trackArt: {
    width: 46,
    height: 46,
    borderRadius: 11,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: { width: "100%", height: "100%" },
  trackTitle: { fontSize: 14.5, fontWeight: "700" },
  trackSub: { fontSize: 12, marginTop: 2 },
  rowIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 36,
    gap: 12,
  },
  emptyIcon: {
    width: 78,
    height: 78,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontSize: 19, fontWeight: "800", textAlign: "center" },
  emptyDesc: { fontSize: 13.5, textAlign: "center", lineHeight: 20 },
  primaryCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    marginTop: 6,
  },
  colGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  colCard: {
    width: "48%",
    borderRadius: 18,
    borderWidth: 1,
    padding: 10,
  },
  colCardCover: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 12,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  colDetailHero: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  colDetailCover: {
    width: 150,
    height: 150,
    borderRadius: 22,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  colBadgeText: { fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  colDetailTitle: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  favHeroCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
  },
  favHeroIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  npScreen: {
    flex: 1,
  },
  npLyricTicker: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  npLyricsCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    marginTop: 4,
  },
  npLyricsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  npLyricRow: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 11,
    borderLeftWidth: 3,
    borderLeftColor: "transparent",
  },
  npLyricsScrollBox: {
    maxHeight: 300,
  },
  subModeSwitch: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
  },
  subModeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  statMiniCard: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 2,
  },
  artistRowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 11,
    borderRadius: 18,
    borderWidth: 1,
  },
  artistRowAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.28)",
  },
  editorialChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  artistSpotlightCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 24,
    borderWidth: 1,
  },
  artistSpotlightAvatar: {
    width: 82,
    height: 82,
    borderRadius: 41,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.28)",
  },
  miniPillAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  artistPortraitGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 18,
  },
  artistPortraitItem: {
    width: "48%",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  artistPortraitWrap: {
    position: "relative",
    width: 102,
    height: 102,
  },
  artistPortraitCircle: {
    width: 102,
    height: 102,
    borderRadius: 51,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.22)",
  },
  artistPortraitEditBtn: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  artistHeroAvatar: {
    width: 116,
    height: 116,
    borderRadius: 58,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2.5,
    borderColor: "rgba(255,255,255,0.3)",
    marginBottom: 4,
  },
  artistInitialHero: {
    color: "#fff",
    fontSize: 42,
    fontWeight: "800",
  },
  seekHitArea: {
    height: 30,
    justifyContent: "center",
    position: "relative",
  },
  seekThumbWrap: {
    position: "absolute",
    top: 3,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  seekThumb: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
  },
  colCardDeleteBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(12, 13, 20, 0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  npTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  npHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  npBody: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 28,
    gap: 18,
  },
  npMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  npLikeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  npUtilityStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 6,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 2,
  },
  npUtilIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  npUpNextPeek: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  queueDotBadge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  queueSheet: {
    maxHeight: "76%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
  },
  queueSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  queueSectionTitle: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 2,
  },
  queueItemCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  queueArt: {
    width: 38,
    height: 38,
    borderRadius: 9,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  navBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  navBadgeText: {
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "800",
  },
  npTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  seekTrack: {
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
    justifyContent: "center",
  },
  seekFill: { height: "100%", borderRadius: 999 },
  transportRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
  },
  ctrlBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  heroPlayBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: "center",
    justifyContent: "center",
  },
  setCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  setTitle: { fontSize: 15.5, fontWeight: "800" },
  swatchWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  swatchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  swatchDot: { width: 14, height: 14, borderRadius: 7 },
  alphaHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 18,
    paddingBottom: 6,
    paddingHorizontal: 4,
  },
  alphaLetter: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.4,
    minWidth: 16,
  },
  alphaLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    opacity: 0.55,
  },
  alphaCount: {
    fontSize: 11,
    fontWeight: "600",
    opacity: 0.75,
  },
  miniPlayerWrap: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 74,
  },
  miniPlayer: {
    height: 70,
    borderRadius: 22,
    borderWidth: 1.2,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 11,
    paddingBottom: 6,
    overflow: "hidden",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 10,
  },
  miniSleeveStage: {
    width: 64,
    height: 46,
    position: "relative",
    justifyContent: "center",
  },
  miniVinylDisc: {
    position: "absolute",
    top: 3,
    left: 3,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#14141e",
    borderWidth: 1.2,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  miniVinylGroove: {
    position: "absolute",
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  miniVinylLabel: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
  },
  miniVinylHole: {
    position: "absolute",
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#0c0c12",
  },
  miniSleeveCover: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 3,
    shadowColor: "#000",
    shadowOffset: { width: 3, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 6,
  },
  miniTitleText: {
    fontWeight: "800",
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  miniIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  miniPlayHalo: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  miniPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  miniProgressTrack: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 5,
    height: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  miniProgressFill: {
    height: "100%",
    borderRadius: 999,
  },
  bottomNav: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingTop: 6,
    paddingBottom: 10,
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    gap: 3,
  },
  navPill: {
    width: 46,
    height: 28,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(5,6,12,0.65)",
    justifyContent: "flex-end",
  },
  actionSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: "center",
    marginBottom: 12,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 13,
  },
  importProgressCard: {
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    gap: 7,
  },
  importProgressTrack: {
    height: 5,
    borderRadius: 999,
    overflow: "hidden",
  },
  importProgressFill: {
    height: "100%",
    borderRadius: 999,
  },
  alphaIndexRail: {
    position: "absolute",
    right: 3,
    top: 8,
    bottom: 132,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 12,
  },
  alphaIndexPill: {
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    gap: 1,
  },
  alphaIndexItem: {
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  alphaIndexText: {
    fontSize: 9.5,
    fontWeight: "800",
  },
  recapCard: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    gap: 11,
  },
  recapTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 8,
    paddingRight: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  recapPlayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  modeSegmented: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
  },
  modeSegBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
});
