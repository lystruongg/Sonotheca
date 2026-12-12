import React from "react";
import Svg, { Circle, Path } from "react-native-svg";

export default function SonothecaLogo({ size = 28, color = "#ffffff" }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Path
        d="M12.5 32C12.5 21.2 21.2 12.5 32 12.5"
        stroke={color}
        strokeOpacity={0.42}
        strokeWidth={3}
        strokeLinecap="round"
      />
      <Path
        d="M51.5 32C51.5 42.8 42.8 51.5 32 51.5"
        stroke={color}
        strokeOpacity={0.32}
        strokeWidth={3}
        strokeLinecap="round"
      />
      <Path
        d="M35.4 12.2c3.8 3.9 10.6 5.1 10.6 12.1 0 4.9-3.4 8.2-7 9.4 1.1-3.2.2-6.9-3.6-8.6v16.5c0 5-4.3 8.9-9.7 8.9-4.7 0-8.5-3.2-8.5-7.4 0-4.5 4.1-7.8 9.2-7.8 1.8 0 3.4.4 4.7 1.1V14.4c0-2.1 2.5-3.6 4.3-2.2Z"
        fill={color}
      />
      <Circle cx={46.8} cy={15.8} r={3.1} fill={color} fillOpacity={0.92} />
    </Svg>
  );
}
