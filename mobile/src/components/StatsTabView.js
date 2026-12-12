import React, { useMemo, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import SonothecaLogo from "./SonothecaLogo";
import {
  computeListeningInsights,
  formatListenDuration,
} from "../listeningStats";

const RANGE_OPTIONS = [
  { id: "today", label: "Hôm nay" },
  { id: "7d", label: "7 ngày" },
  { id: "30d", label: "30 ngày" },
  { id: "all", label: "Tất cả" },
];

export default function StatsTabView({
  playlist = [],
  playStats,
  artistProfiles = {},
  currentSongIndex,
  onPlaySong,
  onPlaySequence,
  onJumpToArtist,
  onRemoveHistoryItem,
  onClearHistory,
  onResetStats,
  onGoToLibrary,
  surface,
  accent,
}) {
  const [subView, setSubView] = useState("overview"); // "overview" | "history"
  const [range, setRange] = useState("all");
  const [historyQuery, setHistoryQuery] = useState("");
  const [selectedDayKey, setSelectedDayKey] = useState(null);

  const insights = useMemo(
    () => computeListeningInsights(playStats, playlist, artistProfiles, range, historyQuery),
    [playStats, playlist, artistProfiles, range, historyQuery]
  );

  const maxDayMetric = useMemo(() => {
    const vals = insights.last7Days.map((d) => (d.sec > 0 ? d.sec : d.plays * 30));
    return Math.max(1, ...vals);
  }, [insights.last7Days]);

  const maxHourVal = useMemo(() => Math.max(1, ...insights.hourBuckets), [insights.hourBuckets]);
  const topTrackMaxPlays = insights.topTracks[0]?.plays || 1;
  const topTrackHero = insights.topTracks[0] || null;
  const playableTopIndices = useMemo(
    () => insights.topTracks.filter((t) => t.originalIndex >= 0).map((t) => t.originalIndex),
    [insights.topTracks]
  );

  const activeDay =
    insights.last7Days.find((d) => d.key === selectedDayKey) ||
    insights.last7Days[insights.last7Days.length - 1];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 14, paddingBottom: 170, gap: 14 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: surface.text }}>
          Thống kê & Lịch sử
        </Text>
        <Text style={{ fontSize: 12.5, color: surface.textSec }}>
          Chân dung gu nhạc, nhịp nghe 7 ngày và nhật ký phát lại của bạn
        </Text>
      </View>

      {/* Segmented Switcher */}
      <View style={[styles.segmented, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
        <Pressable
          style={[styles.segBtn, subView === "overview" && { backgroundColor: accent.accent }]}
          onPress={() => setSubView("overview")}
        >
          <Ionicons
            name="bar-chart-outline"
            size={15}
            color={subView === "overview" ? "#fff" : surface.textSec}
          />
          <Text
            style={{
              color: subView === "overview" ? "#fff" : surface.textSec,
              fontWeight: "800",
              fontSize: 13,
            }}
          >
            Tổng quan
          </Text>
        </Pressable>

        <Pressable
          style={[styles.segBtn, subView === "history" && { backgroundColor: accent.accent }]}
          onPress={() => setSubView("history")}
        >
          <Ionicons
            name="time-outline"
            size={15}
            color={subView === "history" ? "#fff" : surface.textSec}
          />
          <Text
            style={{
              color: subView === "history" ? "#fff" : surface.textSec,
              fontWeight: "800",
              fontSize: 13,
            }}
          >
            Lịch sử{insights.totalHistoryCount > 0 ? ` (${insights.totalHistoryCount})` : ""}
          </Text>
        </Pressable>
      </View>

      {/* Time-Range Pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {RANGE_OPTIONS.map((opt) => {
          const active = range === opt.id;
          return (
            <Pressable
              key={opt.id}
              style={[
                styles.rangePill,
                {
                  backgroundColor: active ? accent.soft : surface.elevated,
                  borderColor: active ? accent.accent : surface.border,
                },
              ]}
              onPress={() => setRange(opt.id)}
            >
              <Text
                style={{
                  color: active ? accent.accent : surface.textSec,
                  fontSize: 12.5,
                  fontWeight: "700",
                }}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!insights.hasAnyData ? (
        <View style={[styles.emptyCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
          <View style={[styles.emptyIcon, { backgroundColor: accent.soft }]}>
            <Ionicons name="bar-chart" size={32} color={accent.accent} />
          </View>
          <Text style={{ fontSize: 17, fontWeight: "800", color: surface.text }}>
            Chưa có dữ liệu nghe nhạc
          </Text>
          <Text style={{ fontSize: 13, color: surface.textSec, textAlign: "center", lineHeight: 19 }}>
            Hãy phát vài bài hát trong thư viện — Sonotheca sẽ tự động vẽ chân dung gu nhạc, chuỗi ngày nghe và lưu lịch sử chi tiết cho bạn.
          </Text>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: accent.accent }]}
            onPress={onGoToLibrary}
          >
            <Ionicons name="musical-notes" size={16} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13.5 }}>Mở thư viện</Text>
          </Pressable>
        </View>
      ) : subView === "overview" ? (
        <>
          {/* 1. Editorial Persona & Streak Hero Card */}
          <View style={[styles.heroCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Text style={{ color: accent.accent, fontSize: 10.5, fontWeight: "800", letterSpacing: 1.1 }}>
                CHÂN DUNG NGƯỜI NGHE
              </Text>
              <View style={[styles.styleBadge, { backgroundColor: accent.soft }]}>
                <Text style={{ color: accent.accent, fontSize: 11, fontWeight: "700" }}>
                  {insights.persona.styleTag}
                </Text>
              </View>
            </View>

            <Text style={{ fontSize: 23, fontWeight: "900", color: surface.text, letterSpacing: -0.4 }}>
              {insights.persona.title}
            </Text>
            <Text style={{ fontSize: 13, color: surface.textSec, lineHeight: 19 }}>
              {insights.persona.subtitle}
            </Text>

            {/* Clean inline editorial stats */}
            <View style={[styles.metricsRow, { borderTopColor: surface.border }]}>
              <View style={styles.metricCell}>
                <Text style={[styles.metricVal, { color: surface.text }]}>
                  {formatListenDuration(insights.totalListenSec)}
                </Text>
                <Text style={[styles.metricLbl, { color: surface.textMuted }]}>Đã nghe</Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={[styles.metricVal, { color: surface.text }]}>{insights.totalPlays}</Text>
                <Text style={[styles.metricLbl, { color: surface.textMuted }]}>Lượt phát</Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={[styles.metricVal, { color: surface.text }]}>
                  {insights.uniqueTracksCount}
                </Text>
                <Text style={[styles.metricLbl, { color: surface.textMuted }]}>Bài hát</Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={[styles.metricVal, { color: surface.text }]}>
                  {insights.uniqueArtistsCount}
                </Text>
                <Text style={[styles.metricLbl, { color: surface.textMuted }]}>Ca sĩ</Text>
              </View>
            </View>

            {/* Streak Pill */}
            <View style={[styles.streakRow, { backgroundColor: surface.surface, borderColor: surface.border }]}>
              <View style={[styles.streakIcon, { backgroundColor: accent.accent }]}>
                <Ionicons name="flame" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: surface.text, fontWeight: "800", fontSize: 14 }}>
                  {insights.streak.current} ngày nghe liên tiếp
                </Text>
                <Text style={{ color: surface.textSec, fontSize: 11.5, marginTop: 1 }}>
                  Kỷ lục: {insights.streak.longest} ngày
                  {insights.streak.activeToday ? " • Đã nghe hôm nay" : ""}
                </Text>
              </View>
            </View>

            {/* #1 Spotlight Track */}
            {topTrackHero && (
              <Pressable
                style={[styles.spotRow, { backgroundColor: surface.surface, borderColor: surface.border }]}
                disabled={topTrackHero.originalIndex < 0}
                onPress={() =>
                  topTrackHero.originalIndex >= 0 && onPlaySong(topTrackHero.originalIndex)
                }
              >
                <View style={[styles.artBox, { width: 50, height: 50, backgroundColor: accent.accent }]}>
                  {topTrackHero.picture ? (
                    <Image source={{ uri: topTrackHero.picture }} style={styles.coverImg} />
                  ) : (
                    <SonothecaLogo size={24} />
                  )}
                  <View style={styles.crownTag}>
                    <Text style={{ color: "#fff", fontSize: 9.5, fontWeight: "800" }}>#1</Text>
                  </View>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: accent.accent, fontSize: 10, fontWeight: "800", letterSpacing: 0.6 }}>
                    BÀI TỦ SỐ 1 • {topTrackHero.plays} LƯỢT
                  </Text>
                  <Text numberOfLines={1} style={{ color: surface.text, fontSize: 14, fontWeight: "800" }}>
                    {topTrackHero.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 12 }}>
                    {topTrackHero.artist}
                  </Text>
                </View>
                {topTrackHero.originalIndex >= 0 && (
                  <View style={[styles.playCircle, { backgroundColor: accent.accent }]}>
                    <Ionicons name="play" size={14} color="#fff" style={{ marginLeft: 1.5 }} />
                  </View>
                )}
              </Pressable>
            )}
          </View>

          {/* 2. 7-Day Activity Bar Chart */}
          <View style={[styles.card, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <View>
              <Text style={[styles.cardTitle, { color: surface.text }]}>
                Nhịp nghe 7 ngày gần nhất
              </Text>
              {activeDay && (
                <Text style={{ color: surface.textSec, fontSize: 12, marginTop: 2 }}>
                  {activeDay.label} ({activeDay.shortDate}): {formatListenDuration(activeDay.sec)} •{" "}
                  {activeDay.plays} lượt
                </Text>
              )}
            </View>

            <View style={styles.weekChart}>
              {insights.last7Days.map((day) => {
                const metric = day.sec > 0 ? day.sec : day.plays * 30;
                const pct = metric > 0 ? Math.max(12, Math.round((metric / maxDayMetric) * 100)) : 6;
                const isSelected = activeDay?.key === day.key;
                return (
                  <Pressable
                    key={day.key}
                    style={styles.weekCol}
                    onPress={() => setSelectedDayKey(day.key)}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: "700",
                        color: isSelected || day.isToday ? accent.accent : surface.textMuted,
                        height: 15,
                      }}
                    >
                      {day.sec >= 60 ? `${Math.round(day.sec / 60)}p` : day.plays > 0 ? `${day.plays}` : ""}
                    </Text>
                    <View style={[styles.weekTrack, { backgroundColor: surface.surface }]}>
                      <View
                        style={[
                          styles.weekBar,
                          {
                            height: `${pct}%`,
                            backgroundColor:
                              metric > 0
                                ? isSelected || day.isToday
                                  ? accent.accent
                                  : accent.bright || accent.accent
                                : surface.border,
                            opacity: metric > 0 ? (isSelected || day.isToday ? 1 : 0.72) : 0.55,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color: day.isToday || isSelected ? accent.accent : surface.textMuted,
                      }}
                    >
                      {day.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 3. Daily Rhythm (4 Periods + 24h Pulse) */}
          <View style={[styles.card, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
            <View>
              <Text style={[styles.cardTitle, { color: surface.text }]}>Khung giờ bạn hay nghe</Text>
              <Text style={{ color: surface.textSec, fontSize: 12, marginTop: 2 }}>
                Cao điểm: <Text style={{ color: surface.text, fontWeight: "700" }}>{insights.persona.peakLabel}</Text>
              </Text>
            </View>

            <View style={{ gap: 10 }}>
              {insights.dayPeriods.map((period) => (
                <View key={period.id} style={styles.periodRow}>
                  <View style={{ width: 92 }}>
                    <Text style={{ color: surface.text, fontSize: 12.5, fontWeight: "700" }}>
                      {period.label}
                    </Text>
                    <Text style={{ color: surface.textMuted, fontSize: 10.5 }}>{period.sub}</Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: surface.surface }]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.max(period.pct > 0 ? 6 : 0, period.pct)}%`,
                          backgroundColor: accent.accent,
                        },
                      ]}
                    />
                  </View>
                  <Text style={{ width: 34, textAlign: "right", color: surface.textSec, fontSize: 12, fontWeight: "800" }}>
                    {period.pct}%
                  </Text>
                </View>
              ))}
            </View>

            <View style={[styles.hourStrip, { borderTopColor: surface.border }]}>
              {insights.hourBuckets.map((val, hour) => {
                const hPct = val > 0 ? Math.max(18, Math.round((val / maxHourVal) * 100)) : 8;
                return (
                  <View
                    key={hour}
                    style={[
                      styles.hourBar,
                      {
                        height: `${hPct}%`,
                        backgroundColor: val > 0 ? accent.accent : surface.surface,
                      },
                    ]}
                  />
                );
              })}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -8 }}>
              {["00h", "06h", "12h", "18h", "23h"].map((lbl) => (
                <Text key={lbl} style={{ fontSize: 10, fontWeight: "600", color: surface.textMuted }}>
                  {lbl}
                </Text>
              ))}
            </View>
          </View>

          {/* 4. Top Tracks */}
          {insights.topTracks.length > 0 && (
            <View style={[styles.card, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: surface.text }]}>Top bài hát của bạn</Text>
                  <Text style={{ color: surface.textSec, fontSize: 12, marginTop: 1 }}>
                    Nghe nhiều nhất trong khoảng đã chọn
                  </Text>
                </View>
                {playableTopIndices.length > 0 && (
                  <Pressable
                    style={[styles.miniCta, { backgroundColor: accent.accent }]}
                    onPress={() => onPlaySequence?.(playableTopIndices)}
                  >
                    <Ionicons name="play" size={13} color="#fff" />
                    <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>Phát Top</Text>
                  </Pressable>
                )}
              </View>

              <View style={{ gap: 6 }}>
                {insights.topTracks.map((track, idx) => {
                  const isActive = track.originalIndex >= 0 && track.originalIndex === currentSongIndex;
                  const ratioPct = Math.max(8, Math.round((track.plays / topTrackMaxPlays) * 100));
                  return (
                    <Pressable
                      key={track.songId}
                      style={[
                        styles.rankRow,
                        {
                          backgroundColor: isActive ? accent.soft : surface.surface,
                          opacity: track.originalIndex < 0 ? 0.55 : 1,
                        },
                      ]}
                      disabled={track.originalIndex < 0}
                      onPress={() => track.originalIndex >= 0 && onPlaySong(track.originalIndex)}
                    >
                      <Text
                        style={{
                          width: 22,
                          textAlign: "center",
                          fontWeight: "800",
                          fontSize: idx < 3 ? 14 : 12.5,
                          color: idx < 3 ? accent.accent : surface.textMuted,
                        }}
                      >
                        {idx + 1}
                      </Text>

                      <View style={[styles.artBox, { width: 42, height: 42, backgroundColor: accent.accent }]}>
                        {track.picture ? (
                          <Image source={{ uri: track.picture }} style={styles.coverImg} />
                        ) : (
                          <SonothecaLogo size={20} />
                        )}
                      </View>

                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: isActive ? accent.accent : surface.text,
                            fontWeight: "700",
                            fontSize: 13.5,
                          }}
                        >
                          {track.title}
                        </Text>
                        <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 11.5 }}>
                          {track.artist}
                        </Text>
                        <View style={[styles.rankBarTrack, { backgroundColor: surface.elevated }]}>
                          <View
                            style={[
                              styles.barFill,
                              { width: `${ratioPct}%`, backgroundColor: accent.accent },
                            ]}
                          />
                        </View>
                      </View>

                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ color: surface.text, fontSize: 12.5, fontWeight: "800" }}>
                          {track.plays} lượt
                        </Text>
                        {track.listenSec > 0 && (
                          <Text style={{ color: surface.textMuted, fontSize: 10.5 }}>
                            {formatListenDuration(track.listenSec)}
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* 5. Top Artists Portrait Carousel */}
          {insights.topArtists.length > 0 && (
            <View style={[styles.card, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
              <Text style={[styles.cardTitle, { color: surface.text }]}>Nghệ sĩ nghe nhiều nhất</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                {insights.topArtists.map((artist, idx) => (
                  <Pressable
                    key={artist.key}
                    style={[styles.artistCard, { backgroundColor: surface.surface }]}
                    onPress={() => onJumpToArtist?.(artist.name)}
                  >
                    <View style={[styles.artistCircle, { backgroundColor: accent.accent }]}>
                      {artist.avatar ? (
                        <Image source={{ uri: artist.avatar }} style={styles.coverImg} />
                      ) : (
                        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>
                          {(artist.name || "?")[0].toUpperCase()}
                        </Text>
                      )}
                      <View
                        style={[
                          styles.artistRankDot,
                          { backgroundColor: accent.accent, borderColor: surface.surface },
                        ]}
                      >
                        <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}>
                          {idx + 1}
                        </Text>
                      </View>
                    </View>
                    <Text numberOfLines={1} style={{ color: surface.text, fontSize: 12.5, fontWeight: "700", width: "100%", textAlign: "center" }}>
                      {artist.name}
                    </Text>
                    <Text style={{ color: surface.textMuted, fontSize: 11 }}>
                      {artist.plays} lượt
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 6. Genre Breakdown */}
          {insights.topGenres.length > 0 && (
            <View style={[styles.card, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
              <Text style={[styles.cardTitle, { color: surface.text }]}>Sắc màu thể loại</Text>
              <View style={{ gap: 10 }}>
                {insights.topGenres.map((g) => (
                  <View key={g.name} style={{ gap: 5 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ color: surface.text, fontSize: 13, fontWeight: "700" }}>{g.name}</Text>
                      <Text style={{ color: surface.textSec, fontSize: 12, fontWeight: "600" }}>
                        {g.pct}% • {g.plays} lượt
                      </Text>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: surface.surface }]}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${Math.max(6, g.pct)}%`, backgroundColor: accent.accent },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          <Pressable
            style={[styles.dangerOutlineBtn, { borderColor: "rgba(255,92,114,0.32)" }]}
            onPress={onResetStats}
          >
            <Ionicons name="trash-outline" size={15} color="#ff5c72" />
            <Text style={{ color: "#ff5c72", fontWeight: "700", fontSize: 13 }}>
              Đặt lại toàn bộ thống kê nghe
            </Text>
          </Pressable>
        </>
      ) : (
        /* HISTORY TIMELINE VIEW */
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              style={[
                styles.searchBox,
                { flex: 1, backgroundColor: surface.elevated, borderColor: surface.border },
              ]}
            >
              <Ionicons name="search" size={16} color={surface.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: surface.text }]}
                value={historyQuery}
                onChangeText={setHistoryQuery}
                placeholder="Tìm trong lịch sử nghe..."
                placeholderTextColor={surface.textMuted}
              />
              {!!historyQuery && (
                <Pressable onPress={() => setHistoryQuery("")}>
                  <Ionicons name="close-circle" size={17} color={surface.textMuted} />
                </Pressable>
              )}
            </View>

            {insights.totalHistoryCount > 0 && (
              <Pressable
                style={[
                  styles.clearHistBtn,
                  { backgroundColor: "rgba(255,92,114,0.12)", borderColor: "rgba(255,92,114,0.32)" },
                ]}
                onPress={onClearHistory}
              >
                <Ionicons name="trash-outline" size={15} color="#ff5c72" />
              </Pressable>
            )}
          </View>

          {insights.historyGroups.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
              <Ionicons name="time-outline" size={32} color={surface.textMuted} />
              <Text style={{ color: surface.text, fontWeight: "700", fontSize: 15 }}>
                {historyQuery ? "Không tìm thấy bản ghi phù hợp" : "Chưa có lịch sử trong khoảng này"}
              </Text>
            </View>
          ) : (
            insights.historyGroups.map((group) => (
              <View key={group.dateKey} style={{ gap: 7 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 2 }}>
                  <Text style={{ color: accent.accent, fontSize: 12.5, fontWeight: "800" }}>
                    {group.label}
                  </Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: surface.border }} />
                  <Text style={{ color: surface.textMuted, fontSize: 11, fontWeight: "700" }}>
                    {group.items.length} lượt
                  </Text>
                </View>

                <View style={{ gap: 6 }}>
                  {group.items.map((item) => {
                    const isActive = item.available && item.originalIndex === currentSongIndex;
                    return (
                      <Pressable
                        key={item.id}
                        style={[
                          styles.histRow,
                          {
                            backgroundColor: isActive ? accent.soft : surface.elevated,
                            borderColor: isActive ? accent.accent : surface.border,
                            opacity: item.available ? 1 : 0.6,
                          },
                        ]}
                        disabled={!item.available}
                        onPress={() => item.available && onPlaySong(item.originalIndex)}
                      >
                        <Text style={{ color: surface.textMuted, fontSize: 11.5, fontWeight: "700", width: 38 }}>
                          {item.timeLabel}
                        </Text>

                        <View style={[styles.artBox, { width: 40, height: 40, backgroundColor: accent.accent }]}>
                          {item.picture ? (
                            <Image source={{ uri: item.picture }} style={styles.coverImg} />
                          ) : (
                            <SonothecaLogo size={18} />
                          )}
                        </View>

                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: isActive ? accent.accent : surface.text,
                              fontWeight: "700",
                              fontSize: 13.5,
                            }}
                          >
                            {item.title}
                          </Text>
                          <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 11.5 }}>
                            {item.artist}
                            {item.durationSec > 0 ? ` • Nghe ${formatListenDuration(item.durationSec)}` : ""}
                          </Text>
                        </View>

                        <Pressable
                          style={styles.removeBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            onRemoveHistoryItem?.(item.id);
                          }}
                        >
                          <Ionicons name="close" size={16} color={surface.textMuted} />
                        </Pressable>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
  },
  rangePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  emptyCard: {
    padding: 28,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    gap: 10,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    marginTop: 4,
  },
  heroCard: {
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    gap: 10,
  },
  styleBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  metricsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 6,
  },
  metricCell: {
    flex: 1,
    gap: 2,
  },
  metricVal: {
    fontSize: 15,
    fontWeight: "800",
  },
  metricLbl: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  streakRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  streakIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  spotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 9,
    paddingRight: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  artBox: {
    borderRadius: 11,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: {
    width: "100%",
    height: "100%",
  },
  crownTag: {
    position: "absolute",
    top: 3,
    left: 3,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.72)",
  },
  playCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    gap: 12,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "800",
  },
  weekChart: {
    flexDirection: "row",
    height: 152,
    alignItems: "flex-end",
    gap: 8,
    paddingTop: 6,
  },
  weekCol: {
    flex: 1,
    height: "100%",
    alignItems: "center",
    gap: 6,
  },
  weekTrack: {
    flex: 1,
    width: "100%",
    maxWidth: 28,
    borderRadius: 999,
    padding: 3,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  weekBar: {
    width: "100%",
    borderRadius: 999,
  },
  periodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  barTrack: {
    flex: 1,
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
  },
  hourStrip: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: 34,
    gap: 2.5,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  hourBar: {
    flex: 1,
    borderRadius: 2,
  },
  miniCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 9,
    borderRadius: 14,
  },
  rankBarTrack: {
    height: 4,
    borderRadius: 999,
    overflow: "hidden",
    marginTop: 3,
    maxWidth: 180,
  },
  artistCard: {
    width: 106,
    alignItems: "center",
    padding: 10,
    borderRadius: 16,
    gap: 5,
  },
  artistCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
  },
  artistRankDot: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 21,
    height: 21,
    borderRadius: 10.5,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerOutlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  clearHistBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  histRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    padding: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  removeBtn: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
