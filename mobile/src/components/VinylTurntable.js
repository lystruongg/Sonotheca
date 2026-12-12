import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import SonothecaLogo from "./SonothecaLogo";

/**
 * Pure, unobstructed Hi-Fi Vinyl Turntable (never obscured by lyrics overlays).
 */
export default function VinylTurntable({
  picture,
  isPlaying,
  accent,
  vinylStyle = "classic",
  showTonearm = true,
  size = 250,
}) {
  const spinAnim = useRef(new Animated.Value(0)).current;
  const armAnim = useRef(new Animated.Value(isPlaying ? 1 : 0)).current;
  const spinLoopRef = useRef(null);

  useEffect(() => {
    if (isPlaying) {
      spinLoopRef.current = Animated.loop(
        Animated.timing(spinAnim, {
          toValue: 1,
          duration: 8500,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      spinLoopRef.current.start();
    } else {
      spinLoopRef.current?.stop();
    }
    return () => spinLoopRef.current?.stop();
  }, [isPlaying, spinAnim]);

  useEffect(() => {
    Animated.spring(armAnim, {
      toValue: isPlaying ? 1 : 0,
      useNativeDriver: true,
      friction: 7,
      tension: 50,
    }).start();
  }, [isPlaying, armAnim]);

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const armRotate = armAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["-26deg", "4deg"],
  });

  const discBg =
    vinylStyle === "gold"
      ? "#4d3a18"
      : vinylStyle === "translucent"
      ? accent.deep
      : vinylStyle === "holo"
      ? "#24183a"
      : "#111118";

  const grooveStroke =
    vinylStyle === "gold"
      ? "#d8b464"
      : vinylStyle === "translucent"
      ? accent.bright
      : vinylStyle === "holo"
      ? "#7dd3fc"
      : "#2a2a38";

  const labelSize = Math.round(size * 0.43);

  return (
    <View style={[styles.deck, { width: size + 40, height: size + 40 }]}>
      {/* Ambient Accent Halo */}
      <View
        style={[
          styles.halo,
          {
            width: size * 0.86,
            height: size * 0.86,
            borderRadius: size,
            backgroundColor: accent.accent,
            opacity: isPlaying ? 0.3 : 0.14,
          },
        ]}
      />

      {/* Spinning Vinyl Record */}
      <Animated.View
        style={[
          styles.disc,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: discBg,
            transform: [{ rotate: spin }],
          },
        ]}
      >
        <Svg width={size} height={size} viewBox="0 0 240 240" style={StyleSheet.absoluteFill}>
          <Circle cx="120" cy="120" r="114" stroke={grooveStroke} strokeOpacity={0.5} strokeWidth="1.2" fill="none" />
          <Circle cx="120" cy="120" r="104" stroke={grooveStroke} strokeOpacity={0.38} strokeWidth="1" fill="none" />
          <Circle cx="120" cy="120" r="94" stroke={grooveStroke} strokeOpacity={0.34} strokeWidth="1" fill="none" />
          <Circle cx="120" cy="120" r="84" stroke={grooveStroke} strokeOpacity={0.38} strokeWidth="1" fill="none" />
          <Circle cx="120" cy="120" r="74" stroke={grooveStroke} strokeOpacity={0.34} strokeWidth="1" fill="none" />
          <Circle cx="120" cy="120" r="64" stroke="rgba(255,255,255,0.2)" strokeWidth="1.4" fill="none" />
        </Svg>

        {/* Center Label */}
        <View
          style={[
            styles.label,
            {
              width: labelSize,
              height: labelSize,
              borderRadius: labelSize / 2,
              backgroundColor: accent.accent,
            },
          ]}
        >
          {picture ? (
            <Image source={{ uri: picture }} style={styles.labelImg} resizeMode="cover" />
          ) : (
            <SonothecaLogo size={Math.round(labelSize * 0.56)} />
          )}
        </View>

        {/* Center Metallic Spindle */}
        <View style={styles.spindle} />
      </Animated.View>

      {/* Animated Mechanical Tonearm */}
      {showTonearm && (
        <View style={styles.tonearmWrap} pointerEvents="none">
          <View style={styles.tonearmBase}>
            <View style={styles.tonearmBaseCore} />
          </View>
          <Animated.View
            style={[
              styles.tonearmPivot,
              { transform: [{ rotate: armRotate }] },
            ]}
          >
            <Svg width={88} height={152} viewBox="0 0 110 185" fill="none">
              <Defs>
                <LinearGradient id="armGrad" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0%" stopColor="#f2f2fa" />
                  <Stop offset="50%" stopColor="#9494ad" />
                  <Stop offset="100%" stopColor="#3e3e52" />
                </LinearGradient>
              </Defs>
              <Rect x="91" y="2" width="14" height="20" rx="4" fill="#2c2c3c" />
              <Path
                d="M98 12 C95 60, 90 102, 54 146"
                stroke="url(#armGrad)"
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <Rect x="38" y="138" width="15" height="25" rx="4" fill="#1c1c28" transform="rotate(34 45 150)" />
              <Circle cx="44" cy="161" r="4" fill={isPlaying ? accent.bright : "#777"} />
            </Svg>
          </Animated.View>
        </View>
      )}

      {/* Status LED */}
      <View style={styles.ledRow} pointerEvents="none">
        <View
          style={[
            styles.ledDot,
            { backgroundColor: isPlaying ? accent.bright : "rgba(255,255,255,0.22)" },
          ]}
        />
        <Text style={styles.ledText}>{isPlaying ? "33⅓ RPM • HI-FI" : "STANDBY"}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: {
    borderRadius: 30,
    backgroundColor: "#14141e",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    overflow: "hidden",
  },
  halo: {
    position: "absolute",
  },
  disc: {
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  label: {
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  labelImg: {
    width: "100%",
    height: "100%",
  },
  spindle: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#d6d6e2",
    borderWidth: 3,
    borderColor: "#14141d",
  },
  tonearmWrap: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 94,
    height: 164,
  },
  tonearmBase: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#252535",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  tonearmBaseCore: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#a6a6bd",
  },
  tonearmPivot: {
    position: "absolute",
    top: 14,
    right: 12,
    transformOrigin: "88% 8%",
  },
  ledRow: {
    position: "absolute",
    bottom: 10,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  ledDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  ledText: {
    fontSize: 9.5,
    fontWeight: "700",
    letterSpacing: 1.1,
    color: "rgba(255,255,255,0.45)",
  },
});
