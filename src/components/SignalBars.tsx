import React from "react"
import { View } from "react-native"
import { SignalBarsProps } from "../types/ComponentInterfaces"

const SignalBars: React.FC<SignalBarsProps> = ({ bars, color }) => (
  <View style={{ flexDirection: "row", alignItems: "flex-end", marginRight: 8 }}>
    {bars.map((active, idx) => (
      <View
        key={idx}
        style={{
          width: 4,
          height: (idx + 1) * 2 + 3,
          marginHorizontal: 1,
          backgroundColor: active ? color : "#E0E0E0",
          borderRadius: 1,
        }}
      />
    ))}
  </View>
)

export default SignalBars
