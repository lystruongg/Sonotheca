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
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Ionicons } from "@expo/vector-icons";

import SonothecaLogo from "./src/components/SonothecaLogo";
import VinylTurntable from "./src/components/VinylTurntable";
import ConfirmModal from "./src/components/ConfirmModal";
import OptionPickerModal from "./src/components/OptionPickerModal";
import SongEditModal from "./src/components/SongEditModal";
import CollectionModal from "./src/components/CollectionModal";
import ArtistEditModal from "./src/components/ArtistEditModal";
import {
  COLLECTION_TYPES,
  GENRE_SUGGESTIONS,
  RELEASE_TYPES,
  SURFACE_PRESETS,
  THEME_PRESETS,
  VINYL_STYLES,
} from "./src/theme";
import {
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

const DEFAULT_FX = {
  themeId: "rose",
  surfaceId: "obsidian",
  vinylStyle: "classic",
  showTonearm: true,
};

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [0, 15, 30, 45, 60];

function SonothecaMobileApp() {
  const [activeTab, setActiveTab] = useState("library"); // "library" | "collections" | "favorites" | "settings"
  const [playlist, setPlaylist] = useState([]);
  const [collections, setCollections] = useState([]);
  const [artistProfiles, setArtistProfiles] = useState({});
  const [likedIds, setLikedIds] = useState([]);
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
  const [editingArtist, setEditingArtist] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [actionSong, setActionSong] = useState(null);
  const [editingSong, setEditingSong] = useState(null);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState(null);
  const [colTypeFilter, setColTypeFilter] = useState("all");
  const [activeCollectionId, setActiveCollectionId] = useState(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueSheetOpen, setQueueSheetOpen] = useState(false);
  const [confirmState, setConfirmState] = useState({ visible: false });
  const [toast, setToast] = useState(null);

  const seekTrackRef = useRef(null);
  const seekBarWidthRef = useRef(1);
  const seekBarLeftRef = useRef(0);
  const npScrollRef = useRef(null);
  const lyricsSectionYRef = useRef(0);
  const lyricsInnerScrollRef = useRef(null);
  const lyricLineYRef = useRef({});
  const loadedIdRef = useRef(null);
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
        const [rawSongs, rawCols, rawArtists, rawFx, rawLikes] = await Promise.all([
          AsyncStorage.getItem(STORAGE_SONGS),
          AsyncStorage.getItem(STORAGE_COLS),
          AsyncStorage.getItem(STORAGE_ARTISTS),
          AsyncStorage.getItem(STORAGE_FX),
          AsyncStorage.getItem(STORAGE_LIKES),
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
    outputRange: [5, 17],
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
      player.play();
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

  const handleNextSong = useCallback(
    (isAutoEnd = false) => {
      if (playlist.length === 0) return;
      if (isAutoEnd && repeatMode === "one") {
        player.seekTo(0).then(() => player.play()).catch(() => {});
        return;
      }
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
        player.pause();
        return;
      }
      if (shuffle && playlist.length > 1) {
        let rand = currentSongIndex;
        while (rand === currentSongIndex) {
          rand = Math.floor(Math.random() * playlist.length);
        }
        setCurrentSongIndex(rand);
        return;
      }
      setCurrentSongIndex((prev) => ((prev ?? -1) + 1) % playlist.length);
    },
    [playlist, upNextIds, repeatMode, shuffle, currentSongIndex, player]
  );

  const handlePrevSong = useCallback(() => {
    if (playlist.length === 0) return;
    if (currentTime > 3) {
      player.seekTo(0).catch(() => {});
      return;
    }
    if (shuffle && playlist.length > 1) {
      let rand = currentSongIndex;
      while (rand === currentSongIndex) {
        rand = Math.floor(Math.random() * playlist.length);
      }
      setCurrentSongIndex(rand);
      return;
    }
    setCurrentSongIndex((prev) => ((prev ?? 0) - 1 + playlist.length) % playlist.length);
  }, [playlist.length, currentTime, shuffle, currentSongIndex, player]);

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
    if (isPlaying) player.pause();
    else player.play();
  };

  // Import local audio files from device & read embedded ID3/M4A tags (album, cover art, lyrics, artists...)
  const handlePickAudioFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;

      showToast(`Đang đọc thông tin ${Math.min(res.assets.length, 15)} bài hát...`);
      const batch = res.assets.slice(0, 15);
      const now = Date.now();
      const created = [];

      for (let i = 0; i < batch.length; i++) {
        const asset = batch[i];
        const ext = (asset.name || "").split(".").pop() || "mp3";
        const persistedUri = await persistPickedUri(asset.uri, "sonotheca_audio", ext);
        const parsed = parseFileMeta(asset.name);
        const tags = await readAudioMetadataFromUri(persistedUri, asset.name);

        const artists = tags.artists?.length ? tags.artists : parsed.artists;
        const albums = tags.albums?.length ? tags.albums : [];
        const genres = tags.genres?.length ? tags.genres : [];

        created.push({
          id: makeId(),
          name: asset.name || `Track ${i + 1}.mp3`,
          uri: persistedUri,
          size: asset.size || 0,
          addedAt: now + i,
          tagsScanned: true,
          metadata: {
            title: tags.title || parsed.title,
            artists,
            artist: artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ",
            albums,
            album: albums.join(", "),
            genres,
            genre: genres.join(", "),
            releaseType: tags.releaseType || "",
            releaseDate: tags.releaseDate || "",
            year: tags.year || "",
            picture: tags.picture || null,
            lyrics: tags.lyrics || "",
            duration: 0,
          },
        });
      }

      setPlaylist((prev) => {
        const next = [...prev, ...created];
        if (currentSongIndex === null && next.length > 0) setCurrentSongIndex(0);
        return next;
      });
      const coverCount = created.filter((c) => c.metadata.picture).length;
      const lyricsCount = created.filter((c) => c.metadata.lyrics).length;
      showToast(
        `Đã thêm ${created.length} bài${coverCount ? ` • ${coverCount} ảnh bìa` : ""}${
          lyricsCount ? ` • ${lyricsCount} lời bài hát` : ""
        }`
      );
    } catch {
      showToast("Không thể mở trình chọn tệp âm thanh");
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
    const names = unique
      .map((id) => playlist.find((s) => s.id === id))
      .filter(Boolean)
      .map((s) => s.metadata?.title || s.name);

    openConfirm({
      title: unique.length === 1 ? "Xóa bài hát này?" : `Xóa ${unique.length} bài hát đã chọn?`,
      message: "Các bài hát sẽ được gỡ khỏi thư viện Sonotheca và mọi bộ sưu tập.",
      items: names,
      confirmLabel: unique.length === 1 ? "Xóa bài hát" : `Xóa ${unique.length} bài`,
      danger: true,
      onConfirm: () => {
        const idSet = new Set(unique);
        const curId = currentSong?.id;
        setPlaylist((prev) => {
          const next = prev.filter((s) => !idSet.has(s.id));
          if (next.length === 0) {
            setCurrentSongIndex(null);
          } else if (curId) {
            const idx = next.findIndex((s) => s.id === curId);
            setCurrentSongIndex(idx !== -1 ? idx : 0);
          }
          return next;
        });
        setCollections((prev) =>
          prev.map((c) => ({ ...c, songIds: (c.songIds || []).filter((id) => !idSet.has(id)) }))
        );
        setLikedIds((prev) => prev.filter((id) => !idSet.has(id)));
        setUpNextIds((prev) => prev.filter((id) => !idSet.has(id)));
        setSelectedIds([]);
        setSelectionMode(false);
        closeConfirm();
        showToast(unique.length === 1 ? "Đã xóa 1 bài hát" : `Đã xóa ${unique.length} bài hát`);
      },
    });
  };

  const requestClearAll = () => {
    if (!playlist.length) return;
    openConfirm({
      title: `Xóa toàn bộ ${playlist.length} bài hát?`,
      message: "Toàn bộ thư viện nhạc trong Sonotheca sẽ được dọn sạch.",
      confirmLabel: "Xóa tất cả",
      danger: true,
      onConfirm: () => {
        try {
          player.pause();
        } catch {
          // ignore
        }
        setPlaylist([]);
        setCurrentSongIndex(null);
        setLikedIds([]);
        setUpNextIds([]);
        setSelectedIds([]);
        setSelectionMode(false);
        closeConfirm();
        showToast("Đã xóa toàn bộ thư viện");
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

  // Collections Gallery (user-created + virtual albums)
  const allCollections = useMemo(() => {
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
            type: "album",
            artist: s.metadata?.artist || "",
            releaseDate: s.metadata?.releaseDate || "",
            cover: s.metadata?.picture || null,
            songIds: [],
          });
        }
        const item = virtualMap.get(key);
        item.songIds.push(s.id);
        if (!item.cover && s.metadata?.picture) item.cover = s.metadata.picture;
      });
    });
    const combined = [...collections, ...virtualMap.values()];
    if (colTypeFilter === "all") return combined;
    return combined.filter((c) => c.type === colTypeFilter);
  }, [collections, playlist, colTypeFilter]);

  const activeCollection = useMemo(
    () => allCollections.find((c) => c.id === activeCollectionId) || null,
    [allCollections, activeCollectionId]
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

  const filteredArtists = useMemo(() => {
    const q = artistSearch.trim().toLowerCase();
    if (!q) return artistStats;
    return artistStats.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [artistStats, artistSearch]);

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
            <SectionList
              sections={librarySections}
              keyExtractor={(item) => item.id}
              stickySectionHeadersEnabled={false}
              contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 164 }}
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
                        setCurrentSongIndex(item.originalIndex);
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
                        setCurrentSongIndex(activeArtist.songs[0].originalIndex);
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
                    onPress={() => setCurrentSongIndex(song.originalIndex)}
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
                      if (idx !== -1) setCurrentSongIndex(idx);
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
                      onPress={() => setCurrentSongIndex(song.originalIndex)}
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
                <Text style={{ fontSize: 22, fontWeight: "800", color: surface.text }}>
                  {collectionsSubMode === "artists" ? "Thống kê Ca sĩ" : "Bộ sưu tập"}
                </Text>
                {collectionsSubMode === "collections" && (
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
                )}
              </View>

              {/* Mode Switcher: Album & Playlist | Ca sĩ */}
              <View style={[styles.subModeSwitch, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                <Pressable
                  style={[
                    styles.subModeBtn,
                    collectionsSubMode === "collections" && { backgroundColor: accent.accent },
                  ]}
                  onPress={() => setCollectionsSubMode("collections")}
                >
                  <Text
                    style={{
                      color: collectionsSubMode === "collections" ? "#fff" : surface.textSec,
                      fontWeight: "700",
                      fontSize: 13,
                    }}
                  >
                    Album & Playlist ({allCollections.length})
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.subModeBtn,
                    collectionsSubMode === "artists" && { backgroundColor: accent.accent },
                  ]}
                  onPress={() => setCollectionsSubMode("artists")}
                >
                  <Text
                    style={{
                      color: collectionsSubMode === "artists" ? "#fff" : surface.textSec,
                      fontWeight: "700",
                      fontSize: 13,
                    }}
                  >
                    Ca sĩ ({artistStats.length})
                  </Text>
                </Pressable>
              </View>

              {collectionsSubMode === "artists" ? (
                <>
                  {/* Artist Statistics Summary Row */}
                  {artistStats.length > 0 && (
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={[styles.statMiniCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                        <Text style={{ color: surface.textMuted, fontSize: 10.5, fontWeight: "700" }}>CA SĨ</Text>
                        <Text style={{ color: surface.text, fontSize: 18, fontWeight: "800" }}>
                          {artistStats.filter((a) => a.name !== "Nghệ sĩ chưa rõ").length}
                        </Text>
                      </View>
                      <View style={[styles.statMiniCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                        <Text style={{ color: surface.textMuted, fontSize: 10.5, fontWeight: "700" }}>BÀI HÁT</Text>
                        <Text style={{ color: surface.text, fontSize: 18, fontWeight: "800" }}>
                          {playlist.length}
                        </Text>
                      </View>
                      <View style={[styles.statMiniCard, { backgroundColor: surface.elevated, borderColor: surface.border, flex: 1.5 }]}>
                        <Text style={{ color: surface.textMuted, fontSize: 10.5, fontWeight: "700" }}>NHIỀU NHẤT</Text>
                        <Text numberOfLines={1} style={{ color: accent.accent, fontSize: 13.5, fontWeight: "800", marginTop: 3 }}>
                          {topArtist ? `${topArtist.name} (${topArtist.songCount})` : "—"}
                        </Text>
                      </View>
                    </View>
                  )}

                  {artistStats.length > 0 && (
                    <View style={[styles.searchBox, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
                      <Ionicons name="search" size={16} color={surface.textMuted} />
                      <TextInput
                        style={[styles.searchInput, { color: surface.text }]}
                        value={artistSearch}
                        onChangeText={setArtistSearch}
                        placeholder="Tìm tên ca sĩ hoặc thể loại..."
                        placeholderTextColor={surface.textMuted}
                      />
                      {!!artistSearch && (
                        <Pressable onPress={() => setArtistSearch("")}>
                          <Ionicons name="close-circle" size={17} color={surface.textMuted} />
                        </Pressable>
                      )}
                    </View>
                  )}

                  {filteredArtists.length === 0 ? (
                    <View style={styles.emptyWrap}>
                      <Ionicons name="people-outline" size={44} color={accent.accent} />
                      <Text style={[styles.emptyTitle, { color: surface.text }]}>Chưa có dữ liệu ca sĩ</Text>
                      <Text style={[styles.emptyDesc, { color: surface.textSec }]}>
                        Thêm nhạc vào thư viện để tự động thống kê bài hát theo từng nghệ sĩ.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {filteredArtists.map((art) => (
                        <Pressable
                          key={art.key}
                          style={[
                            styles.artistRowCard,
                            { backgroundColor: surface.elevated, borderColor: surface.border },
                          ]}
                          onPress={() => setSelectedArtistKey(art.key)}
                        >
                          <View style={[styles.artistRowAvatar, { backgroundColor: accent.accent }]}>
                            {art.displayAvatar ? (
                              <Image source={{ uri: art.displayAvatar }} style={styles.coverImg} />
                            ) : (
                              <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800" }}>
                                {(art.name || "?")[0].toUpperCase()}
                              </Text>
                            )}
                          </View>

                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "800", fontSize: 15 }}>
                              {art.name}
                            </Text>
                            <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 12, marginTop: 2 }}>
                              {art.songCount} bài hát
                              {art.albumCount > 0 ? ` • ${art.albumCount} album` : ""}
                              {art.totalDuration > 0
                                ? ` • ${Math.max(1, Math.round(art.totalDuration / 60))} phút`
                                : ""}
                            </Text>
                          </View>

                          <Pressable
                            style={[styles.rowIconBtn, { backgroundColor: surface.surface }]}
                            onPress={(e) => {
                              e.stopPropagation();
                              setEditingArtist(art);
                            }}
                          >
                            <Ionicons name="create-outline" size={17} color={surface.text} />
                          </Pressable>

                          {art.songs.length > 0 && (
                            <Pressable
                              style={[styles.rowIconBtn, { backgroundColor: accent.soft }]}
                              onPress={(e) => {
                                e.stopPropagation();
                                setCurrentSongIndex(art.songs[0].originalIndex);
                              }}
                            >
                              <Ionicons name="play" size={16} color={accent.accent} />
                            </Pressable>
                          )}
                        </Pressable>
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {[{ id: "all", label: "Tất cả" }, ...COLLECTION_TYPES].map((ct) => {
                  const active = colTypeFilter === ct.id;
                  return (
                    <Pressable
                      key={ct.id}
                      style={[
                        styles.chipBtn,
                        {
                          backgroundColor: active ? accent.soft : surface.elevated,
                          borderColor: active ? accent.accent : surface.border,
                        },
                      ]}
                      onPress={() => setColTypeFilter(ct.id)}
                    >
                      <Text style={{ color: active ? accent.accent : surface.textSec, fontWeight: "700", fontSize: 12.5 }}>
                        {ct.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {allCollections.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Ionicons name="albums-outline" size={44} color={accent.accent} />
                  <Text style={[styles.emptyTitle, { color: surface.text }]}>Chưa có Playlist / Album</Text>
                  <Text style={[styles.emptyDesc, { color: surface.textSec }]}>
                    Tạo Album, EP, Single hoặc Playlist với ảnh bìa độc lập so với từng bài hát.
                  </Text>
                </View>
              ) : (
                <View style={styles.colGrid}>
                  {allCollections.map((col) => (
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
                      <Text style={{ color: accent.accent, fontSize: 10, fontWeight: "800", marginTop: 6 }}>
                        {(COLLECTION_TYPES.find((c) => c.id === col.type)?.label || "Album").toUpperCase()}
                      </Text>
                      <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "700", fontSize: 14 }}>
                        {col.name}
                      </Text>
                      <Text numberOfLines={1} style={{ color: surface.textMuted, fontSize: 11.5 }}>
                        {(col.songIds || []).length} bài hát
                      </Text>
                    </Pressable>
                  ))}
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

            {likedSongs.length > 0 && (
              <>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable
                    style={[styles.primaryCta, { backgroundColor: accent.accent, marginTop: 0, flex: 1, justifyContent: "center", paddingVertical: 10 }]}
                    onPress={() => {
                      const first = likedSongs[0];
                      if (!first) return;
                      setShuffle(false);
                      setCurrentSongIndex(first.originalIndex);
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
                      setCurrentSongIndex(shuffled[0].originalIndex);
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
                    onPress={() => setCurrentSongIndex(item.originalIndex)}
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

      {/* TAB 4: SETTINGS */}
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
        </ScrollView>
      )}

      {/* Floating Hi-Fi Luxury Mini-Player Bar (Opaque Vinyl-Sleeve + Peeking Spinning Disc) */}
      {currentSong && !nowPlayingOpen && (
        <View style={styles.miniPlayerWrap}>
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
            {/* Signature Vinyl-Sleeve Cover Stage (100% Opaque Cover + Emerging Spinning Vinyl!) */}
            <View style={[styles.miniSleeveStage, { marginRight: isPlaying ? 18 : 6 }]}>
              <Animated.View
                style={[
                  styles.miniVinylDisc,
                  {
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

      {/* Thumb-Zone Native Bottom Navigation (Hidden when on dedicated Now Playing screen) */}
      {!(nowPlayingOpen && currentSong) && (
        <View style={[styles.bottomNav, { backgroundColor: surface.elevated, borderTopColor: surface.border }]}>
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
                  {parsedLyrics.lines.length > 0 && (
                    <View style={[styles.miniFilterBtn, { backgroundColor: accent.soft, paddingVertical: 3 }]}>
                      <Text style={{ color: accent.accent, fontSize: 10.5, fontWeight: "800" }}>
                        {parsedLyrics.hasTimestamps ? "Đồng bộ .LRC" : "Văn bản"}
                      </Text>
                    </View>
                  )}
                </View>
                <Pressable
                  style={[styles.miniFilterBtn, { backgroundColor: surface.surface }]}
                  onPress={() => setEditingSong(currentSong)}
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
                        style={[
                          styles.npLyricRow,
                          active && {
                            backgroundColor: accent.soft,
                            borderLeftColor: accent.accent,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: active ? "800" : "500",
                            lineHeight: 22,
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
                          if (targetIdx !== -1) setCurrentSongIndex(targetIdx);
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
                        setCurrentSongIndex(s.originalIndex);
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
                      setCurrentSongIndex(actionSong.originalIndex);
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

      {/* Song Metadata & Lyrics Editor Modal */}
      <SongEditModal
        visible={Boolean(editingSong)}
        song={editingSong}
        suggestions={suggestions}
        currentTime={currentTime}
        onSave={handleSaveSongMeta}
        onClose={() => setEditingSong(null)}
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

      {/* 100% Internal Confirm Modal */}
      <ConfirmModal
        visible={Boolean(confirmState.visible)}
        title={confirmState.title}
        message={confirmState.message}
        items={confirmState.items}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        onConfirm={confirmState.onConfirm}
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
    width: 46,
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
});
