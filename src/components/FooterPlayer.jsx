import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  ClockIcon,
  CloseIcon,
  EqIcon,
  ExpandIcon,
  HeartIcon,
  LyricsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  ShuffleIcon,
  SonothecaLogo,
  VolumeIcon,
} from "./Icons";
import { EQ_BANDS, EQ_PRESETS } from "../themePresets";
import { formatMultiValues } from "../utils/id3";
import { getActiveLyricIndex, parseLyrics } from "../utils/lyrics";
import MobilePlayerSheet from "./MobilePlayerSheet";

function formatTime(time) {
  if (!Number.isFinite(time) || time < 0) return "0:00";
  const minutes = Math.floor(time / 60);
  const seconds = Math.floor(time % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export default function FooterPlayer({
  currentSong,
  nextSong,
  prevSong,
  isPlaying,
  setIsPlaying,
  autoPlayEnabledRef,
  playRequestTick = 0,
  shuffle,
  setShuffle,
  repeatMode,
  cycleRepeatMode,
  playbackRate = 1,
  isLiked,
  onToggleLike,
  onOpenNowPlaying,
  isNowPlayingOpen,
  onFocusSearch,
  crossfadeSec = 0,
  onTimeSync,
  seekRef,
  analyserRef,
  dockStyle = "floating",
  dockCoverStyle = "sleeve",
  vinylStyle = "classic",
  showTonearm = true,
  nextUpTitle = "",
  onEditCurrentSong,
  upNextSongs = [],
  onPlayQueuedSong,
  onRemoveFromQueue,
  onClearQueue,
  sleepRemainingSec = null,
  onCancelSleepTimer,
}) {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showRemaining, setShowRemaining] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [showDockLyrics, setShowDockLyrics] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const miniTouchStartRef = useRef(null);
  const [eqGains, setEqGains] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("sonotheca_eq") || "null");
      if (Array.isArray(saved) && saved.length === EQ_BANDS.length) return saved;
    } catch {
      // ignore
    }
    return [0, 0, 0, 0, 0];
  });
  const [volume, setVolume] = useState(() => {
    const saved = Number(localStorage.getItem("sonotheca_volume"));
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  });
  const [isMuted, setIsMuted] = useState(false);

  const audioRef = useRef(null);
  const canvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const eqFiltersRef = useRef([]);
  const lastVolumeRef = useRef(volume > 0 ? volume : 0.85);
  const playbackRateRef = useRef(playbackRate);
  const onTimeSyncRef = useRef(onTimeSync);
  const eqGainsRef = useRef(eqGains);
  const loadedSongIdRef = useRef(null);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    onTimeSyncRef.current = onTimeSync;
  }, [onTimeSync]);

  // Expose seek function so synced lyrics can seek playback smoothly
  useEffect(() => {
    if (!seekRef) return;
    seekRef.current = (targetSec) => {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(targetSec)) return;
      const clamped = Math.max(0, Math.min(audio.duration || duration || 0, targetSec));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
      onTimeSyncRef.current?.(clamped, audio.duration || duration);
    };
  }, [seekRef, duration]);

  // Persist & apply 5-Band EQ gains live to Web Audio BiquadFilterNodes
  useEffect(() => {
    eqGainsRef.current = eqGains;
    localStorage.setItem("sonotheca_eq", JSON.stringify(eqGains));
    eqFiltersRef.current.forEach((filter, idx) => {
      if (filter && typeof eqGains[idx] === "number") {
        filter.gain.setTargetAtTime(eqGains[idx], audioCtxRef.current?.currentTime || 0, 0.03);
      }
    });
  }, [eqGains]);

  // Pause audio automatically if Sleep Timer hits 0
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isPlaying && !audio.paused) {
      audio.pause();
    }
  }, [isPlaying]);

  // Connect Web Audio API graph: Source -> 5-Band EQ Filters -> Analyser -> Destination
  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !analyserRef) return;
    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(audio);

        const filters = EQ_BANDS.map((band, idx) => {
          const f = ctx.createBiquadFilter();
          f.type = idx === 0 ? "lowshelf" : idx === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
          f.frequency.value = band.freq;
          f.Q.value = 1.1;
          f.gain.value = eqGainsRef.current[idx] || 0;
          return f;
        });

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.84;

        // Wire chain cleanly
        let node = source;
        for (const f of filters) {
          node.connect(f);
          node = f;
        }
        node.connect(analyser);
        analyser.connect(ctx.destination);

        audioCtxRef.current = ctx;
        sourceNodeRef.current = source;
        eqFiltersRef.current = filters;
        analyserRef.current = analyser;
      }
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // Ignore if browser restricts Web Audio graph
    }
  }, [analyserRef]);

  // 60fps Live Audio-Reactive Silk Waveform & Spectrum Glow on the Bottom Dock
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!isPlaying) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId;
    let phase = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const drawWaveLayer = (w, h, points, rgb, fillAlpha, strokeAlpha, yOffset) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      const step = w / (points.length - 1);
      for (let i = 0; i < points.length; i++) {
        const x = i * step;
        const y = h - yOffset - points[i];
        if (i === 0) ctx.lineTo(x, y);
        else {
          const prevX = (i - 1) * step;
          const prevY = h - yOffset - points[i - 1];
          ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
        }
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, h * 0.25, 0, h);
      grad.addColorStop(0, `rgba(${rgb}, ${fillAlpha})`);
      grad.addColorStop(1, `rgba(${rgb}, 0.0)`);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const x = i * step;
        const y = h - yOffset - points[i];
        if (i === 0) ctx.moveTo(x, y);
        else {
          const prevX = (i - 1) * step;
          const prevY = h - yOffset - points[i - 1];
          ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
        }
      }
      ctx.strokeStyle = `rgba(${rgb}, ${strokeAlpha})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };

    const render = () => {
      resize();
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      phase += 0.042;
      const rootStyle = getComputedStyle(document.documentElement);
      const rgb = rootStyle.getPropertyValue("--accent-rgb").trim() || "240, 77, 124";
      const glowMult = Math.max(0.25, parseFloat(rootStyle.getPropertyValue("--glow-intensity")) || 0.85);

      const sampleCount = 34;
      const primary = [];
      const secondary = [];

      const analyser = analyserRef?.current;
      let freqData = null;
      let hasSignal = false;
      if (analyser) {
        freqData = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freqData);
        for (let k = 0; k < 20; k++) {
          if (freqData[k] > 10) {
            hasSignal = true;
            break;
          }
        }
      }

      for (let i = 0; i < sampleCount; i++) {
        const t = i / (sampleCount - 1);
        const env = Math.sin(t * Math.PI);
        let energy;
        if (hasSignal && freqData) {
          const idx = Math.min(freqData.length - 1, Math.floor(t * freqData.length * 0.6));
          energy = (freqData[idx] / 255) * 0.85 + 0.15;
        } else {
          energy =
            0.34 +
            0.3 * Math.sin(phase * 1.5 + i * 0.42) +
            0.22 * Math.cos(phase * 0.9 - i * 0.28);
        }

        const amp1 = Math.max(2, energy * env * h * 0.46 * Math.min(1.25, glowMult));
        const amp2 = Math.max(
          2,
          (0.24 + 0.22 * Math.sin(phase * 1.15 - i * 0.36 + 1.4)) *
            env *
            h *
            0.38 *
            Math.min(1.25, glowMult)
        );
        primary.push(amp1);
        secondary.push(amp2);
      }

      drawWaveLayer(w, h, secondary, rgb, 0.12 * glowMult, 0.22 * glowMult, 2);
      drawWaveLayer(w, h, primary, rgb, 0.22 * glowMult, 0.52 * glowMult, 0);

      const barCount = 48;
      const barW = w / barCount;
      for (let b = 0; b < barCount; b++) {
        const t = b / (barCount - 1);
        const env = Math.sin(t * Math.PI);
        let val = 0.25 + 0.25 * Math.abs(Math.sin(phase * 2 + b * 0.35));
        if (hasSignal && freqData) {
          const idx = Math.min(freqData.length - 1, Math.floor(t * freqData.length * 0.65));
          val = freqData[idx] / 255;
        }
        const bh = Math.max(2, val * env * h * 0.24);
        ctx.fillStyle = `rgba(${rgb}, ${0.26 * env * Math.min(1.2, glowMult)})`;
        ctx.fillRect(b * barW + barW * 0.25, h - bh, Math.max(1.5, barW * 0.42), bh);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, analyserRef]);

  const currentSongId = currentSong?.id || null;
  const currentSongUrl = currentSong?.url || null;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!currentSongId || !currentSongUrl) {
      loadedSongIdRef.current = null;
      audio.pause();
      audio.removeAttribute("src");
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
      onTimeSyncRef.current?.(0, 0);
      return;
    }

    if (loadedSongIdRef.current === currentSongId) return;
    loadedSongIdRef.current = currentSongId;

    audio.src = currentSongUrl;
    audio.playbackRate = playbackRateRef.current;
    audio.load();

    const handleLoadedMetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      setDuration(dur);
      setCurrentTime(0);
      onTimeSyncRef.current?.(0, dur);
      if (autoPlayEnabledRef?.current) {
        ensureAudioGraph();
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(false);
      }
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    return () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
    };
  }, [currentSongId, currentSongUrl, setIsPlaying, ensureAudioGraph, autoPlayEnabledRef]);

  // If the user explicitly clicked the already-loaded (paused) track, start playing immediately
  useEffect(() => {
    if (!playRequestTick) return;
    const audio = audioRef.current;
    if (!audio || !currentSongId) return;
    if (loadedSongIdRef.current === currentSongId && audio.paused && audio.readyState >= 1) {
      ensureAudioGraph();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [playRequestTick, currentSongId, ensureAudioGraph, setIsPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
    localStorage.setItem("sonotheca_volume", String(volume));
  }, [volume, isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => {
      const t = audio.currentTime || 0;
      const d = Number.isFinite(audio.duration) ? audio.duration : duration;
      setCurrentTime(t);
      onTimeSyncRef.current?.(t, d);

      // Smooth Crossfade volume envelope (fade-in at start & fade-out near end)
      if (crossfadeSec > 0 && d > crossfadeSec * 2 + 2) {
        const baseVol = isMuted ? 0 : volume;
        let factor = 1;
        if (t < crossfadeSec) {
          factor = Math.max(0.08, t / crossfadeSec);
        } else if (d - t < crossfadeSec) {
          factor = Math.max(0.08, (d - t) / crossfadeSec);
        }
        audio.volume = Math.max(0, Math.min(1, baseVol * factor));
      }

      if ("mediaSession" in navigator && typeof navigator.mediaSession.setPositionState === "function" && d > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: d,
            playbackRate: audio.playbackRate || 1,
            position: Math.min(d, Math.max(0, t)),
          });
        } catch {
          // ignore unsupported position state
        }
      }
    };

    const handlePlay = () => {
      ensureAudioGraph();
      setIsPlaying(true);
    };
    const handlePause = () => setIsPlaying(false);

    audio.addEventListener("timeupdate", updateTime);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);

    return () => {
      audio.removeEventListener("timeupdate", updateTime);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
    };
  }, [duration, setIsPlaying, ensureAudioGraph, crossfadeSec, volume, isMuted]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    if (audio.paused) {
      if (autoPlayEnabledRef) autoPlayEnabledRef.current = true;
      ensureAudioGraph();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentSong, setIsPlaying, ensureAudioGraph, autoPlayEnabledRef]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (prev && volume === 0) {
        setVolume(lastVolumeRef.current || 0.7);
      }
      return !prev;
    });
  }, [volume]);

  const handleSeek = (e) => {
    const time = Number(e.target.value);
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    audio.currentTime = time;
    setCurrentTime(time);
    onTimeSyncRef.current?.(time, duration);
  };

  const seekDirectly = useCallback(
    (sec) => {
      const audio = audioRef.current;
      if (!audio || !currentSong) return;
      const clamped = Math.max(0, Math.min(audio.duration || duration || 0, sec));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
      onTimeSyncRef.current?.(clamped, audio.duration || duration);
    },
    [currentSong, duration]
  );

  const handleVolumeChange = (e) => {
    const val = Number(e.target.value);
    setVolume(val);
    if (val > 0) {
      lastVolumeRef.current = val;
      if (isMuted) setIsMuted(false);
    }
  };

  const handlePrevClick = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    prevSong();
  }, [prevSong]);

  const handleEnded = () => {
    const audio = audioRef.current;
    if (repeatMode === "one" && audio) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    nextSong(true);
  };

  const songTitle = currentSong
    ? currentSong.metadata?.title || currentSong.name.replace(/\.[^/.]+$/, "")
    : "Chưa chọn bài hát";
  const songArtist = currentSong
    ? formatMultiValues(
        currentSong.metadata?.artists?.length
          ? currentSong.metadata.artists
          : currentSong.metadata?.artist,
        "Nghệ sĩ chưa rõ"
      )
    : "Thêm nhạc vào Sonotheca để bắt đầu";
  const songAlbum = currentSong
    ? formatMultiValues(currentSong.metadata?.albums || currentSong.metadata?.album)
    : "";
  const songPicture = currentSong?.metadata?.picture || null;

  // Dynamic Browser Tab Title + Native OS / Hardware Media Session API!
  useEffect(() => {
    if (currentSong && isPlaying) {
      document.title = `▶ ${songTitle} — ${songArtist} | Sonotheca`;
    } else if (currentSong) {
      document.title = `${songTitle} — Sonotheca`;
    } else {
      document.title = "Sonotheca — Music Player";
    }

    if ("mediaSession" in navigator && currentSong) {
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: songTitle,
          artist: songArtist,
          album: songAlbum || "Sonotheca",
          artwork: songPicture
            ? [{ src: songPicture, sizes: "512x512", type: "image/jpeg" }]
            : [],
        });
        navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
        navigator.mediaSession.setActionHandler("play", () => togglePlay());
        navigator.mediaSession.setActionHandler("pause", () => togglePlay());
        navigator.mediaSession.setActionHandler("previoustrack", () => handlePrevClick());
        navigator.mediaSession.setActionHandler("nexttrack", () => nextSong(false));
        navigator.mediaSession.setActionHandler("seekto", (details) => {
          if (typeof details.seekTime === "number") seekDirectly(details.seekTime);
        });
        navigator.mediaSession.setActionHandler("seekbackward", (details) => {
          const step = details.seekOffset || 10;
          seekDirectly(Math.max(0, (audioRef.current?.currentTime || 0) - step));
        });
        navigator.mediaSession.setActionHandler("seekforward", (details) => {
          const step = details.seekOffset || 10;
          seekDirectly(Math.min(duration || 0, (audioRef.current?.currentTime || 0) + step));
        });
      } catch {
        // Ignore on unsupported environments
      }
    }
  }, [currentSong, isPlaying, songTitle, songArtist, songAlbum, songPicture, duration, togglePlay, handlePrevClick, nextSong, seekDirectly]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) {
        return;
      }
      if (document.querySelector(".modal-backdrop")) {
        return;
      }

      if (e.code === "Space" && currentSong) {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight" && currentSong && audioRef.current) {
        e.preventDefault();
        const nextTime = Math.min(duration, (audioRef.current.currentTime || 0) + 5);
        audioRef.current.currentTime = nextTime;
        setCurrentTime(nextTime);
      } else if (e.code === "ArrowLeft" && currentSong && audioRef.current) {
        e.preventDefault();
        const nextTime = Math.max(0, (audioRef.current.currentTime || 0) - 5);
        audioRef.current.currentTime = nextTime;
        setCurrentTime(nextTime);
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        setIsMuted(false);
        setVolume((v) => Math.min(1, Math.round((v + 0.05) * 100) / 100));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        setVolume((v) => Math.max(0, Math.round((v - 0.05) * 100) / 100));
      } else if (e.key?.toLowerCase() === "m") {
        toggleMute();
      } else if (e.key?.toLowerCase() === "l" && currentSong) {
        e.preventDefault();
        onOpenNowPlaying?.();
      } else if (e.key === "/") {
        e.preventDefault();
        onFocusSearch?.();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentSong, duration, togglePlay, toggleMute, onOpenNowPlaying, onFocusSearch]);

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);
  const isEqActive = eqGains.some((g) => Math.abs(g) > 0.1);

  const parsedLyrics = useMemo(
    () => parseLyrics(currentSong?.metadata?.lyrics || ""),
    [currentSong?.metadata?.lyrics]
  );
  const activeLyricIdx = useMemo(
    () => getActiveLyricIndex(parsedLyrics, currentTime, duration),
    [parsedLyrics, currentTime, duration]
  );
  const activeLyricLine =
    activeLyricIdx >= 0 ? parsedLyrics.lines[activeLyricIdx]?.text : "";

  const handleMiniTouchStart = (e) => {
    const touch = e.touches[0];
    miniTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleMiniTouchEnd = (e) => {
    const start = miniTouchStartRef.current;
    miniTouchStartRef.current = null;
    if (!start || !currentSong) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) nextSong(false);
      else handlePrevClick();
    } else if (dy < -45 && Math.abs(dy) > Math.abs(dx)) {
      setMobileSheetOpen(true);
    }
  };

  const repeatTitle =
    repeatMode === "off"
      ? "Lặp lại: Tắt"
      : repeatMode === "all"
      ? "Lặp lại: Toàn bộ danh sách"
      : "Lặp lại: 1 bài";

  return (
    <>
      {/* 5-Band Real Web Audio Equalizer Popover */}
      {eqOpen && (
        <div className="eq-popover" role="region" aria-label="Bộ chỉnh âm 5 băng tần Equalizer">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "14px" }}>
              <EqIcon size={16} />
              <span>Equalizer 5 băng tần</span>
            </div>
            <button
              type="button"
              className="dock-icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => setEqOpen(false)}
              aria-label="Đóng Equalizer"
            >
              <CloseIcon size={14} />
            </button>
          </div>

          <div className="eq-presets-row">
            {EQ_PRESETS.map((preset) => {
              const matched = preset.gains.every((g, i) => Math.abs(g - eqGains[i]) < 0.2);
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`speed-pill ${matched ? "speed-pill--active" : ""}`}
                  style={{ padding: "5px 10px", fontSize: "11.5px" }}
                  onClick={() => setEqGains([...preset.gains])}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          <div className="eq-sliders-grid">
            {EQ_BANDS.map((band, idx) => {
              const val = eqGains[idx] || 0;
              const pct = ((val + 12) / 24) * 100;
              return (
                <div key={band.freq} className="eq-band">
                  <span className="eq-band__db">
                    {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                  </span>
                  <div className="eq-band__track">
                    <input
                      type="range"
                      className="eq-vertical-slider"
                      min="-12"
                      max="12"
                      step="0.5"
                      value={val}
                      onChange={(e) => {
                        const next = [...eqGains];
                        next[idx] = Number(e.target.value);
                        setEqGains(next);
                      }}
                      style={{ "--progress": `${pct}%` }}
                      aria-label={`${band.name} (${band.label})`}
                    />
                  </div>
                  <span className="eq-band__freq">{band.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Up-Next Queue Popover */}
      {queueOpen && (
        <div className="queue-popover" role="region" aria-label="Danh sách phát tiếp theo">
          <div className="queue-popover__head">
            <span>Phát tiếp theo ({upNextSongs.length})</span>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              {upNextSongs.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "4px 10px", fontSize: "11.5px" }}
                  onClick={onClearQueue}
                >
                  Xóa hàng chờ
                </button>
              )}
              <button
                type="button"
                className="dock-icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setQueueOpen(false)}
                aria-label="Đóng hàng chờ"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          </div>

          <div className="queue-popover__list">
            {upNextSongs.length === 0 ? (
              <div className="combo-empty" style={{ padding: "22px 12px" }}>
                Chưa có bài nào trong hàng chờ. Nhấn chuột phải vào bất kỳ bài hát nào → "Phát tiếp theo".
              </div>
            ) : (
              upNextSongs.map((song, idx) => (
                <div key={`${song.id}-${idx}`} className="queue-item">
                  <button
                    type="button"
                    style={{ flex: 1, minWidth: 0, textAlign: "left" }}
                    onClick={() => {
                      onPlayQueuedSong?.(idx);
                      setQueueOpen(false);
                    }}
                  >
                    <div
                      style={{
                        fontSize: "13px",
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {song.metadata?.title || song.name.replace(/\.[^/.]+$/, "")}
                    </div>
                    <div
                      style={{
                        fontSize: "11.5px",
                        color: "var(--text-muted)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {formatMultiValues(song.metadata?.artists || song.metadata?.artist, "Nghệ sĩ chưa rõ")}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="dock-icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => onRemoveFromQueue?.(idx)}
                    aria-label="Bỏ khỏi hàng chờ"
                  >
                    <CloseIcon size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Compact Swipeable Native Mobile Mini-Player (shown only on <= 768px) */}
      <div className="mobile-mini-player-wrap">
        <div
          className={`mobile-mini-player ${isPlaying ? "mobile-mini-player--playing" : ""}`}
          onTouchStart={handleMiniTouchStart}
          onTouchEnd={handleMiniTouchEnd}
          role="region"
          aria-label="Trình phát thu gọn di động"
        >
          <div className="mobile-mini-player__glow" aria-hidden="true" />

          <button
            type="button"
            className="mobile-mini-player__main"
            onClick={() => currentSong && setMobileSheetOpen(true)}
          >
            {/* Signature Opaque Album Sleeve + Emerging Spinning Mini Vinyl */}
            <div className="mobile-mini-sleeve">
              <span className="mobile-mini-sleeve__vinyl" aria-hidden="true">
                <span className="mobile-mini-sleeve__spin">
                  <span className="mobile-mini-sleeve__label">
                    {songPicture && <img src={songPicture} alt="" />}
                  </span>
                  <span className="mobile-mini-sleeve__hole" />
                </span>
              </span>
              <span className="mobile-mini-sleeve__cover">
                {songPicture ? <img src={songPicture} alt={songTitle} /> : <SonothecaLogo size={22} />}
              </span>
            </div>

            <div className="mobile-mini-meta">
              <div className="mobile-mini-title">{songTitle}</div>
              <div className={`mobile-mini-sub ${showDockLyrics && activeLyricLine ? "mobile-mini-sub--lyric" : ""}`}>
                {currentSong && isPlaying && (
                  <span className="eq-bars" style={{ height: "10px" }} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                )}
                <span className="mobile-mini-sub__text">
                  {showDockLyrics && activeLyricLine ? activeLyricLine : songArtist}
                </span>
              </div>
            </div>
          </button>

          <div className="mobile-mini-actions">
            {currentSong && (
              <button
                type="button"
                className={`dock-like-btn ${isLiked ? "dock-like-btn--active" : ""}`}
                onClick={onToggleLike}
                aria-label="Yêu thích"
              >
                <HeartIcon filled={isLiked} size={17} />
              </button>
            )}

            <button
              type="button"
              className="mobile-mini-play-btn"
              onClick={togglePlay}
              disabled={!currentSong}
              aria-label={isPlaying ? "Tạm dừng" : "Phát nhạc"}
            >
              {isPlaying ? <PauseIcon size={17} /> : <PlayIcon size={17} />}
            </button>

            <button
              type="button"
              className="dock-icon-btn"
              onClick={() => nextSong(false)}
              disabled={!currentSong}
              aria-label="Bài tiếp theo"
            >
              <NextIcon size={17} />
            </button>
          </div>

          <div className="mobile-mini-progress-track" aria-hidden="true">
            <div
              className="mobile-mini-progress"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Full-Screen Swipe-Down Mobile Now-Playing Sheet */}
      <MobilePlayerSheet
        open={mobileSheetOpen}
        onClose={() => setMobileSheetOpen(false)}
        currentSong={currentSong}
        nextUpTitle={nextUpTitle}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        onTogglePlay={togglePlay}
        onPrev={handlePrevClick}
        onNext={() => nextSong(false)}
        onSeek={seekDirectly}
        shuffle={shuffle}
        onToggleShuffle={() => setShuffle((s) => !s)}
        repeatMode={repeatMode}
        onCycleRepeat={cycleRepeatMode}
        isLiked={isLiked}
        onToggleLike={onToggleLike}
        onEditCurrentSong={(song) => {
          setMobileSheetOpen(false);
          onEditCurrentSong?.(song);
        }}
        vinylStyle={vinylStyle}
        showTonearm={showTonearm}
        eqGains={eqGains}
        onChangeEqGains={setEqGains}
        upNextSongs={upNextSongs}
        onPlayQueuedSong={onPlayQueuedSong}
        onRemoveFromQueue={onRemoveFromQueue}
        onClearQueue={onClearQueue}
      />

      <div
        className={`player-dock-wrapper player-dock-wrapper--desktop ${
          dockStyle === "console" ? "player-dock-wrapper--console" : ""
        }`}
      >
        {/* Live Floating Running Lyric Bar right above the Dock */}
        {showDockLyrics && currentSong && activeLyricLine && (
          <button
            type="button"
            className="dock-lyric-pill"
            onClick={onOpenNowPlaying}
            title="Nhấn để mở màn hình lời bài hát"
          >
            <LyricsIcon size={13} />
            <span className="dock-lyric-pill__text">{activeLyricLine}</span>
          </button>
        )}

        <audio ref={audioRef} onEnded={handleEnded} />

        <div
          className={`player-dock player-dock--${dockStyle} ${
            isPlaying ? "player-dock--playing" : ""
          }`}
          role="region"
          aria-label="Thanh điều khiển phát nhạc Sonotheca"
        >
          <canvas ref={canvasRef} className="dock-wave-canvas" aria-hidden="true" />
          <div className="dock-edge-beam" aria-hidden="true" />
          <div className="player-dock__aura" aria-hidden="true" />

          {/* LEFT ZONE: Iconic Vinyl-Sleeve / Mini Spinning Vinyl Cover Art + Track Info */}
          <div className="dock-track">
            {dockCoverStyle === "vinyl" ? (
              <button
                type="button"
                className="dock-mini-vinyl"
                onClick={onOpenNowPlaying}
                title={isNowPlayingOpen ? "Quay lại thư viện" : "Mở mâm đĩa than & lời bài hát"}
                aria-label="Mở màn hình Đang phát"
              >
                <div className="dock-mini-vinyl__disc">
                  <div className="dock-mini-vinyl__art">
                    {songPicture ? <img src={songPicture} alt={songTitle} /> : <SonothecaLogo size={20} />}
                  </div>
                  <span className="dock-mini-vinyl__spindle" />
                </div>
                <span className="dock-sleeve-vinyl__sheen" />
              </button>
            ) : (
              <button
                type="button"
                className="dock-sleeve-stage"
                onClick={onOpenNowPlaying}
                title={isNowPlayingOpen ? "Quay lại thư viện" : "Mở mâm đĩa than & lời bài hát"}
                aria-label="Mở màn hình Đang phát"
              >
                {/* Emerging spinning mini vinyl behind album sleeve */}
                <span className="dock-sleeve-vinyl" aria-hidden="true">
                  <span className="dock-sleeve-vinyl__spin">
                    <span className="dock-sleeve-vinyl__label">
                      {songPicture && <img src={songPicture} alt="" />}
                    </span>
                    <span className="dock-sleeve-vinyl__hole" />
                  </span>
                  <span className="dock-sleeve-vinyl__sheen" />
                </span>

                {/* Crisp front 1:1 album cover sleeve */}
                <span className="dock-sleeve-cover">
                  {songPicture ? <img src={songPicture} alt={songTitle} /> : <SonothecaLogo size={28} />}
                </span>
              </button>
            )}

            <div className="dock-meta">
              <button
                type="button"
                className="dock-meta__title"
                onClick={onOpenNowPlaying}
                title={songTitle}
              >
                {songTitle}
              </button>
              <div className="dock-meta__artist" title={songArtist}>
                {currentSong && isPlaying && (
                  <span className="eq-bars" style={{ height: "11px" }} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                )}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{songArtist}</span>
              </div>
            </div>

            {currentSong && (
              <button
                type="button"
                className={`dock-like-btn ${isLiked ? "dock-like-btn--active" : ""}`}
                onClick={onToggleLike}
                title={isLiked ? "Bỏ yêu thích" : "Thêm vào yêu thích"}
                aria-label={isLiked ? "Bỏ yêu thích" : "Thêm vào yêu thích"}
              >
                <HeartIcon filled={isLiked} size={17} />
              </button>
            )}
          </div>

          {/* CENTER ZONE: Transport Controls + Precision Seek Bar */}
          <div className="dock-center">
            <div className="dock-controls">
              <button
                type="button"
                className={`dock-icon-btn ${shuffle ? "dock-icon-btn--active" : ""}`}
                onClick={() => setShuffle((s) => !s)}
                disabled={!currentSong}
                title={shuffle ? "Phát ngẫu nhiên: Bật" : "Phát ngẫu nhiên: Tắt"}
                aria-label="Phát ngẫu nhiên"
              >
                <ShuffleIcon size={16} />
              </button>

              <button
                type="button"
                className="dock-icon-btn dock-skip-btn"
                onClick={handlePrevClick}
                disabled={!currentSong}
                title="Bài trước"
                aria-label="Bài trước"
              >
                <PrevIcon size={19} />
              </button>

              <div className="dock-play-wrap">
                <span className="dock-play-halo" aria-hidden="true" />
                <button
                  type="button"
                  className="dock-play-btn"
                  onClick={togglePlay}
                  disabled={!currentSong}
                  title={isPlaying ? "Tạm dừng (Space)" : "Phát nhạc (Space)"}
                  aria-label={isPlaying ? "Tạm dừng" : "Phát nhạc"}
                >
                  {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
                </button>
              </div>

              <button
                type="button"
                className="dock-icon-btn dock-skip-btn"
                onClick={() => nextSong(false)}
                disabled={!currentSong}
                title="Bài tiếp theo"
                aria-label="Bài tiếp theo"
              >
                <NextIcon size={19} />
              </button>

              <button
                type="button"
                className={`dock-icon-btn ${repeatMode !== "off" ? "dock-icon-btn--active" : ""}`}
                onClick={cycleRepeatMode}
                disabled={!currentSong}
                title={repeatTitle}
                aria-label={repeatTitle}
              >
                <RepeatIcon size={16} one={repeatMode === "one"} />
              </button>
            </div>

            <div className="dock-progress">
              <span className="dock-time">{formatTime(currentTime)}</span>

              <div className="range-slider-wrap">
                <input
                  type="range"
                  className="range-slider"
                  min="0"
                  max={duration || 0}
                  step="0.1"
                  value={currentTime}
                  disabled={!currentSong}
                  onChange={handleSeek}
                  style={{ "--progress": `${progressPercent}%` }}
                  aria-label="Thanh tiến trình bài hát"
                />
              </div>

              <button
                type="button"
                className="dock-time dock-time--right"
                onClick={() => setShowRemaining((v) => !v)}
                title="Nhấn để chuyển đổi thời gian còn lại / tổng thời lượng"
              >
                {showRemaining
                  ? `-${formatTime(Math.max(0, duration - currentTime))}`
                  : formatTime(duration)}
              </button>
            </div>
          </div>

          {/* RIGHT ZONE: Sleep Timer, Equalizer, Queue, Volume & Expand */}
          <div className="dock-utils">
            {sleepRemainingSec !== null && (
              <button
                type="button"
                className="dock-speed-badge"
                style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                onClick={onCancelSleepTimer}
                title="Hẹn giờ tắt nhạc đang chạy — nhấn để hủy"
              >
                <ClockIcon size={11} />
                <span>{formatTime(sleepRemainingSec)}</span>
              </button>
            )}

            {playbackRate !== 1 && (
              <span className="dock-speed-badge" title="Tốc độ phát hiện tại">
                {playbackRate}x
              </span>
            )}

            {parsedLyrics.lines.length > 0 && (
              <button
                type="button"
                className={`dock-icon-btn ${showDockLyrics ? "dock-icon-btn--active" : ""}`}
                onClick={() => setShowDockLyrics((v) => !v)}
                title={showDockLyrics ? "Ẩn chạy lời trên thanh phát" : "Hiện chạy lời trên thanh phát"}
                aria-label="Bật tắt chạy lời bài hát"
              >
                <LyricsIcon size={16} />
              </button>
            )}

            <button
              type="button"
              className={`dock-icon-btn ${eqOpen || isEqActive ? "dock-icon-btn--active" : ""}`}
              onClick={() => {
                setEqOpen((o) => !o);
                setQueueOpen(false);
              }}
              title="Bộ chỉnh âm Equalizer 5 băng tần"
              aria-label="Mở Equalizer"
            >
              <EqIcon size={17} />
            </button>

            <button
              type="button"
              className={`dock-icon-btn ${queueOpen ? "dock-icon-btn--active" : ""}`}
              onClick={() => {
                setQueueOpen((o) => !o);
                setEqOpen(false);
              }}
              title="Danh sách phát tiếp theo (Hàng chờ)"
              aria-label="Mở hàng chờ phát tiếp theo"
            >
              <QueueIcon size={17} />
              {upNextSongs.length > 0 && (
                <span className="queue-badge">{upNextSongs.length}</span>
              )}
            </button>

            <div className="dock-volume">
              <button
                type="button"
                className="dock-icon-btn"
                onClick={toggleMute}
                title={isMuted || volume === 0 ? "Bật âm thanh (M)" : "Tắt tiếng (M)"}
                aria-label={isMuted ? "Bật âm thanh" : "Tắt tiếng"}
              >
                <VolumeIcon level={volume} muted={isMuted} size={18} />
              </button>

              <div className="range-slider-wrap">
                <input
                  type="range"
                  className="range-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={effectiveVolume}
                  onChange={handleVolumeChange}
                  style={{ "--progress": `${volumePercent}%` }}
                  aria-label="Âm lượng"
                />
              </div>
            </div>

            <button
              type="button"
              className={`dock-icon-btn ${isNowPlayingOpen ? "dock-icon-btn--active" : ""}`}
              onClick={onOpenNowPlaying}
              disabled={!currentSong}
              title={isNowPlayingOpen ? "Đóng chế độ Đang phát" : "Mở rộng mâm đĩa than"}
              aria-label="Chuyển đổi màn hình Đang phát"
            >
              <ExpandIcon size={16} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
