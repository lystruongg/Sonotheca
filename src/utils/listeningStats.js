const MAX_HISTORY_ITEMS = 600;

export const EMPTY_PLAY_STATS = {
  bySongId: {},
  totalListenSec: 0,
  history: [],
  daily: {},
  hourly: Array.from({ length: 24 }, () => 0),
};

export function toDateKey(timestamp = Date.now()) {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function normalizePlayStats(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      bySongId: {},
      totalListenSec: 0,
      history: [],
      daily: {},
      hourly: Array.from({ length: 24 }, () => 0),
    };
  }
  const hourly = Array.from({ length: 24 }, (_, idx) =>
    Math.max(0, Number(raw.hourly?.[idx]) || 0)
  );
  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((h) => h && typeof h === "object" && h.playedAt)
        .slice(0, MAX_HISTORY_ITEMS)
    : [];
  const daily = raw.daily && typeof raw.daily === "object" ? { ...raw.daily } : {};
  const bySongId = raw.bySongId && typeof raw.bySongId === "object" ? { ...raw.bySongId } : {};

  return {
    bySongId,
    totalListenSec: Math.max(0, Number(raw.totalListenSec) || 0),
    history,
    daily,
    hourly,
  };
}

function makeEventId(now) {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function recordPlayStart(prevRaw, song, now = Date.now()) {
  if (!song?.id) return normalizePlayStats(prevRaw);
  const prev = normalizePlayStats(prevRaw);
  const dateKey = toDateKey(now);
  const hour = new Date(now).getHours();

  const curSong = prev.bySongId[song.id] || { plays: 0, listenSec: 0, lastPlayedAt: 0 };
  const title = song.metadata?.title || song.name?.replace(/\.[^/.]+$/, "") || "Không rõ";
  const artist =
    (Array.isArray(song.metadata?.artists) && song.metadata.artists.length > 0
      ? song.metadata.artists.join(", ")
      : song.metadata?.artist) || "Nghệ sĩ chưa rõ";
  const album =
    (Array.isArray(song.metadata?.albums) && song.metadata.albums.length > 0
      ? song.metadata.albums[0]
      : song.metadata?.album) || "";

  const newEntry = {
    id: makeEventId(now),
    songId: song.id,
    title,
    artist,
    album,
    playedAt: now,
    durationSec: 0,
  };

  const curDay = prev.daily[dateKey] || { sec: 0, plays: 0 };
  const nextHourly = [...prev.hourly];
  nextHourly[hour] = (nextHourly[hour] || 0) + 1;

  return {
    ...prev,
    bySongId: {
      ...prev.bySongId,
      [song.id]: {
        plays: (curSong.plays || 0) + 1,
        listenSec: curSong.listenSec || 0,
        lastPlayedAt: now,
      },
    },
    history: [newEntry, ...prev.history].slice(0, MAX_HISTORY_ITEMS),
    daily: {
      ...prev.daily,
      [dateKey]: {
        sec: curDay.sec || 0,
        plays: (curDay.plays || 0) + 1,
      },
    },
    hourly: nextHourly,
  };
}

export function recordListenTick(prevRaw, song, deltaSec = 5, now = Date.now()) {
  if (!song?.id || deltaSec <= 0) return normalizePlayStats(prevRaw);
  const prev = normalizePlayStats(prevRaw);
  const dateKey = toDateKey(now);

  const curSong = prev.bySongId[song.id] || { plays: 1, listenSec: 0, lastPlayedAt: now };
  const curDay = prev.daily[dateKey] || { sec: 0, plays: 0 };

  let nextHistory = prev.history;
  if (
    nextHistory.length > 0 &&
    nextHistory[0].songId === song.id &&
    now - nextHistory[0].playedAt < 15 * 60 * 1000
  ) {
    nextHistory = [
      { ...nextHistory[0], durationSec: (nextHistory[0].durationSec || 0) + deltaSec },
      ...nextHistory.slice(1),
    ];
  }

  return {
    ...prev,
    totalListenSec: (prev.totalListenSec || 0) + deltaSec,
    bySongId: {
      ...prev.bySongId,
      [song.id]: {
        ...curSong,
        listenSec: (curSong.listenSec || 0) + deltaSec,
      },
    },
    history: nextHistory,
    daily: {
      ...prev.daily,
      [dateKey]: {
        sec: (curDay.sec || 0) + deltaSec,
        plays: curDay.plays || 0,
      },
    },
  };
}

export function removeHistoryItem(prevRaw, historyId) {
  const prev = normalizePlayStats(prevRaw);
  return {
    ...prev,
    history: prev.history.filter((h) => h.id !== historyId),
  };
}

export function clearHistoryOnly(prevRaw) {
  const prev = normalizePlayStats(prevRaw);
  return {
    ...prev,
    history: [],
  };
}

export function mergePlayStats(currentRaw, incomingRaw) {
  const cur = normalizePlayStats(currentRaw);
  const inc = normalizePlayStats(incomingRaw);

  const bySongId = { ...cur.bySongId };
  for (const [id, val] of Object.entries(inc.bySongId)) {
    const existing = bySongId[id];
    if (!existing) {
      bySongId[id] = val;
    } else {
      bySongId[id] = {
        plays: Math.max(existing.plays || 0, val.plays || 0),
        listenSec: Math.max(existing.listenSec || 0, val.listenSec || 0),
        lastPlayedAt: Math.max(existing.lastPlayedAt || 0, val.lastPlayedAt || 0),
      };
    }
  }

  const daily = { ...cur.daily };
  for (const [k, val] of Object.entries(inc.daily)) {
    const existing = daily[k];
    daily[k] = existing
      ? {
          sec: Math.max(existing.sec || 0, val.sec || 0),
          plays: Math.max(existing.plays || 0, val.plays || 0),
        }
      : val;
  }

  const hourly = cur.hourly.map((v, idx) => Math.max(v || 0, inc.hourly[idx] || 0));

  const seenHistory = new Map();
  for (const item of [...cur.history, ...inc.history]) {
    const key = item.id || `${item.songId}-${item.playedAt}`;
    if (!seenHistory.has(key)) seenHistory.set(key, item);
  }
  const history = [...seenHistory.values()]
    .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
    .slice(0, MAX_HISTORY_ITEMS);

  return {
    bySongId,
    totalListenSec: Math.max(cur.totalListenSec || 0, inc.totalListenSec || 0),
    history,
    daily,
    hourly,
  };
}

export function formatListenDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (sec === 0) return "0 phút";
  if (sec < 60) return `${sec} giây`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} phút`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} giờ ${remMins} phút` : `${hrs} giờ`;
}

export function formatClockTime(timestamp) {
  const d = new Date(timestamp);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatDayGroupLabel(dateKey, now = Date.now()) {
  const todayKey = toDateKey(now);
  const yesterdayKey = toDateKey(now - 86400000);
  if (dateKey === todayKey) return "Hôm nay";
  if (dateKey === yesterdayKey) return "Hôm qua";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const weekdays = ["CN", "Th 2", "Th 3", "Th 4", "Th 5", "Th 6", "Th 7"];
  return `${weekdays[dt.getDay()]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

function computeStreaks(dailyMap, now = Date.now()) {
  const activeDates = Object.entries(dailyMap || {})
    .filter(([, v]) => (v?.plays || 0) > 0 || (v?.sec || 0) > 0)
    .map(([k]) => k)
    .sort();

  if (activeDates.length === 0) {
    return { current: 0, longest: 0, activeToday: false };
  }

  const activeSet = new Set(activeDates);
  const todayKey = toDateKey(now);
  const yesterdayKey = toDateKey(now - 86400000);
  const activeToday = activeSet.has(todayKey);

  // Current streak (counts backward from today or yesterday)
  let current = 0;
  let cursorTs = activeToday ? now : activeSet.has(yesterdayKey) ? now - 86400000 : null;
  while (cursorTs !== null && activeSet.has(toDateKey(cursorTs))) {
    current += 1;
    cursorTs -= 86400000;
  }

  // Longest streak across all recorded days
  let longest = 0;
  let run = 0;
  let prevDayNum = null;
  for (const key of activeDates) {
    const [y, m, d] = key.split("-").map(Number);
    const dayNum = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    if (prevDayNum !== null && dayNum === prevDayNum + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevDayNum = dayNum;
  }

  return { current, longest, activeToday };
}

function deriveMusicPersona(dayPeriods, topGenre, totalPlays, uniqueTracksCount) {
  const sortedPeriods = [...dayPeriods].sort((a, b) => b.count - a.count);
  const peak = sortedPeriods[0];
  const repeatRatio = uniqueTracksCount > 0 ? totalPlays / uniqueTracksCount : 1;

  let title = "Người yêu giai điệu";
  let subtitle = "Mỗi ngày một chút âm nhạc giúp tâm trạng cân bằng và dịu êm hơn.";

  if (peak && peak.count > 0) {
    if (peak.id === "night") {
      title = "Cú đêm phiêu nhạc";
      subtitle = "Đêm muộn là lúc bạn thả lỏng và lắng nghe sâu lắng nhất.";
    } else if (peak.id === "morning") {
      title = "Khởi đầu cùng giai điệu";
      subtitle = "Bạn thích nạp năng lượng buổi sáng bằng những thanh âm quen thuộc.";
    } else if (peak.id === "afternoon") {
      title = "Nhịp điệu giờ vàng";
      subtitle = "Âm nhạc đồng hành cùng bạn xuyên suốt những giờ làm việc và di chuyển.";
    } else if (peak.id === "evening") {
      title = "Hoàng hôn chill & hoài niệm";
      subtitle = "Buổi tối là không gian riêng để bạn thưởng thức trọn vẹn từng bản thu.";
    }
  }

  let styleTag = "Gu nghe cân bằng";
  if (repeatRatio >= 3.2 && totalPlays >= 6) {
    styleTag = "Trung thành với bài tủ";
  } else if (repeatRatio <= 1.4 && uniqueTracksCount >= 5) {
    styleTag = "Nhà thám hiểm âm nhạc";
  } else if (topGenre) {
    styleTag = `Tín đồ ${topGenre}`;
  }

  return {
    title,
    subtitle,
    styleTag,
    peakLabel: peak && peak.count > 0 ? peak.label : "Chưa rõ khung giờ",
  };
}

export function computeListeningInsights(
  playStatsRaw,
  playlist = [],
  artistProfiles = {},
  range = "all",
  historyQuery = ""
) {
  const stats = normalizePlayStats(playStatsRaw);
  const now = Date.now();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  let cutoffTs = 0;
  if (range === "today") cutoffTs = todayStart.getTime();
  else if (range === "7d") cutoffTs = todayStart.getTime() - 6 * 86400000;
  else if (range === "30d") cutoffTs = todayStart.getTime() - 29 * 86400000;

  const songMap = new Map();
  playlist.forEach((song, originalIndex) => {
    songMap.set(song.id, { song, originalIndex });
  });

  // Filtered history events for the chosen time range
  const rangeHistory = stats.history.filter((ev) => !cutoffTs || (ev.playedAt || 0) >= cutoffTs);

  // Build track stats either from rangeHistory (for today/7d/30d) or merged bySongId+history (for all)
  const trackAgg = new Map();

  if (range === "all") {
    for (const [songId, rec] of Object.entries(stats.bySongId)) {
      const plays = rec?.plays || 0;
      if (plays <= 0) continue;
      const live = songMap.get(songId);
      const histSample = stats.history.find((h) => h.songId === songId);
      const song = live?.song || null;
      const title =
        song?.metadata?.title ||
        song?.name?.replace(/\.[^/.]+$/, "") ||
        histSample?.title ||
        "Bài hát đã gỡ";
      const artistsArr = song?.metadata?.artists?.length
        ? song.metadata.artists
        : song?.metadata?.artist && song.metadata.artist !== "Nghệ sĩ chưa rõ"
        ? [song.metadata.artist]
        : histSample?.artist && histSample.artist !== "Nghệ sĩ chưa rõ"
        ? histSample.artist.split(/,\s*/).filter(Boolean)
        : [];
      const artist = artistsArr.length > 0 ? artistsArr.join(", ") : "Nghệ sĩ chưa rõ";
      const album =
        song?.metadata?.albums?.[0] || song?.metadata?.album || histSample?.album || "";
      const genres = song?.metadata?.genres?.length
        ? song.metadata.genres
        : song?.metadata?.genre
        ? [song.metadata.genre]
        : [];

      trackAgg.set(songId, {
        songId,
        song,
        originalIndex: live ? live.originalIndex : -1,
        title,
        artist,
        artistsArr,
        album,
        genres,
        picture: song?.metadata?.picture || null,
        plays,
        listenSec: rec?.listenSec || 0,
        lastPlayedAt: rec?.lastPlayedAt || histSample?.playedAt || 0,
      });
    }
  } else {
    for (const ev of rangeHistory) {
      const live = songMap.get(ev.songId);
      const song = live?.song || null;
      const existing = trackAgg.get(ev.songId);
      if (existing) {
        existing.plays += 1;
        existing.listenSec += ev.durationSec || 0;
        if ((ev.playedAt || 0) > existing.lastPlayedAt) existing.lastPlayedAt = ev.playedAt;
      } else {
        const title =
          song?.metadata?.title ||
          song?.name?.replace(/\.[^/.]+$/, "") ||
          ev.title ||
          "Bài hát đã gỡ";
        const artistsArr = song?.metadata?.artists?.length
          ? song.metadata.artists
          : song?.metadata?.artist && song.metadata.artist !== "Nghệ sĩ chưa rõ"
          ? [song.metadata.artist]
          : ev.artist && ev.artist !== "Nghệ sĩ chưa rõ"
          ? ev.artist.split(/,\s*/).filter(Boolean)
          : [];
        const artist = artistsArr.length > 0 ? artistsArr.join(", ") : "Nghệ sĩ chưa rõ";
        const album = song?.metadata?.albums?.[0] || song?.metadata?.album || ev.album || "";
        const genres = song?.metadata?.genres?.length
          ? song.metadata.genres
          : song?.metadata?.genre
          ? [song.metadata.genre]
          : [];

        trackAgg.set(ev.songId, {
          songId: ev.songId,
          song,
          originalIndex: live ? live.originalIndex : -1,
          title,
          artist,
          artistsArr,
          album,
          genres,
          picture: song?.metadata?.picture || null,
          plays: 1,
          listenSec: ev.durationSec || 0,
          lastPlayedAt: ev.playedAt || 0,
        });
      }
    }
  }

  const allTracks = [...trackAgg.values()];
  const topTracks = [...allTracks]
    .sort((a, b) => b.plays - a.plays || b.listenSec - a.listenSec)
    .slice(0, 10);

  // Totals for range
  let totalPlays = allTracks.reduce((sum, t) => sum + t.plays, 0);
  let totalListenSec = 0;
  if (range === "all") {
    totalListenSec = Math.max(
      stats.totalListenSec || 0,
      allTracks.reduce((sum, t) => sum + t.listenSec, 0)
    );
  } else {
    // Sum from daily map for precision
    const cutoffKey = toDateKey(cutoffTs);
    for (const [dKey, val] of Object.entries(stats.daily)) {
      if (dKey >= cutoffKey) {
        totalListenSec += val?.sec || 0;
      }
    }
    const histSec = rangeHistory.reduce((sum, ev) => sum + (ev.durationSec || 0), 0);
    if (histSec > totalListenSec) totalListenSec = histSec;
  }

  // Top Artists
  const artistMap = new Map();
  for (const tr of allTracks) {
    for (const rawName of tr.artistsArr) {
      const name = rawName.trim();
      if (!name || name === "Nghệ sĩ chưa rõ") continue;
      const key = name.toLowerCase();
      const profile = artistProfiles?.[key] || null;
      if (!artistMap.has(key)) {
        artistMap.set(key, {
          key,
          name: profile?.name || name,
          avatar: profile?.avatar || tr.picture || null,
          plays: 0,
          listenSec: 0,
          trackSet: new Set(),
        });
      }
      const entry = artistMap.get(key);
      entry.plays += tr.plays;
      entry.listenSec += tr.listenSec;
      entry.trackSet.add(tr.songId);
      if (!entry.avatar && tr.picture) entry.avatar = tr.picture;
    }
  }

  const topArtists = [...artistMap.values()]
    .map((a) => ({ ...a, songCount: a.trackSet.size }))
    .sort((a, b) => b.plays - a.plays || b.listenSec - a.listenSec)
    .slice(0, 8);

  // Top Genres
  const genreMap = new Map();
  let totalGenreWeight = 0;
  for (const tr of allTracks) {
    for (const g of tr.genres) {
      const clean = String(g || "").trim();
      if (!clean) continue;
      genreMap.set(clean, (genreMap.get(clean) || 0) + tr.plays);
      totalGenreWeight += tr.plays;
    }
  }
  const topGenres = [...genreMap.entries()]
    .map(([name, plays]) => ({
      name,
      plays,
      pct: totalGenreWeight > 0 ? Math.round((plays / totalGenreWeight) * 100) : 0,
    }))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 6);

  // Last 7 days bar chart
  const weekdays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const last7Days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const ts = now - offset * 86400000;
    const key = toDateKey(ts);
    const dt = new Date(ts);
    const rec = stats.daily[key] || { sec: 0, plays: 0 };
    last7Days.push({
      key,
      label: offset === 0 ? "Nay" : weekdays[dt.getDay()],
      shortDate: `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`,
      sec: rec.sec || 0,
      plays: rec.plays || 0,
      isToday: offset === 0,
    });
  }

  // Day-period rhythm (computed from rangeHistory if filtered, else stats.hourly)
  const hourBuckets = Array.from({ length: 24 }, () => 0);
  if (range === "all" && stats.hourly.some((v) => v > 0)) {
    stats.hourly.forEach((v, i) => {
      hourBuckets[i] = v || 0;
    });
  } else {
    rangeHistory.forEach((ev) => {
      const h = new Date(ev.playedAt).getHours();
      hourBuckets[h] = (hourBuckets[h] || 0) + 1;
    });
  }

  const periodDefs = [
    { id: "morning", label: "Sáng", sub: "05:00 – 11:59", hours: [5, 6, 7, 8, 9, 10, 11] },
    { id: "afternoon", label: "Trưa & Chiều", sub: "12:00 – 17:59", hours: [12, 13, 14, 15, 16, 17] },
    { id: "evening", label: "Tối", sub: "18:00 – 21:59", hours: [18, 19, 20, 21] },
    { id: "night", label: "Đêm khuya", sub: "22:00 – 04:59", hours: [22, 23, 0, 1, 2, 3, 4] },
  ];
  const totalHourHits = hourBuckets.reduce((s, v) => s + v, 0);
  const dayPeriods = periodDefs.map((p) => {
    const count = p.hours.reduce((s, h) => s + (hourBuckets[h] || 0), 0);
    return {
      id: p.id,
      label: p.label,
      sub: p.sub,
      count,
      pct: totalHourHits > 0 ? Math.round((count / totalHourHits) * 100) : 0,
    };
  });

  const streak = computeStreaks(stats.daily, now);
  const persona = deriveMusicPersona(dayPeriods, topGenres[0]?.name || "", totalPlays, allTracks.length);

  // Grouped searchable History Timeline
  const q = String(historyQuery || "").trim().toLowerCase();
  const groupMap = new Map();
  for (const ev of rangeHistory) {
    const live = songMap.get(ev.songId);
    const song = live?.song || null;
    const title =
      song?.metadata?.title ||
      song?.name?.replace(/\.[^/.]+$/, "") ||
      ev.title ||
      "Bài hát đã gỡ";
    const artist =
      (song?.metadata?.artists?.length ? song.metadata.artists.join(", ") : song?.metadata?.artist) ||
      ev.artist ||
      "Nghệ sĩ chưa rõ";
    const album = song?.metadata?.albums?.[0] || song?.metadata?.album || ev.album || "";

    if (
      q &&
      !title.toLowerCase().includes(q) &&
      !artist.toLowerCase().includes(q) &&
      !album.toLowerCase().includes(q)
    ) {
      continue;
    }

    const dKey = toDateKey(ev.playedAt);
    if (!groupMap.has(dKey)) {
      groupMap.set(dKey, {
        dateKey: dKey,
        label: formatDayGroupLabel(dKey, now),
        items: [],
      });
    }
    groupMap.get(dKey).items.push({
      ...ev,
      title,
      artist,
      album,
      picture: song?.metadata?.picture || null,
      originalIndex: live ? live.originalIndex : -1,
      available: Boolean(live),
      timeLabel: formatClockTime(ev.playedAt),
    });
  }

  const historyGroups = [...groupMap.values()];
  const hasAnyData = totalPlays > 0 || stats.history.length > 0 || stats.totalListenSec > 0;

  return {
    hasAnyData,
    totalPlays,
    totalListenSec,
    uniqueTracksCount: allTracks.length,
    uniqueArtistsCount: artistMap.size,
    streak,
    persona,
    last7Days,
    dayPeriods,
    hourBuckets,
    topTracks,
    topArtists,
    topGenres,
    historyGroups,
    totalHistoryCount: rangeHistory.length,
  };
}
