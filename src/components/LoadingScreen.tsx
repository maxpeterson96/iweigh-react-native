import React from "react"
import { View, Text, ActivityIndicator } from "react-native"

interface LoadingScreenProps {
  loadingText: string
  subtext?: string
  containerStyle?: any
  textStyle?: any
  subtextStyle?: any
  indicatorColor?: string
}

const LoadingScreen: React.FC<LoadingScreenProps> = ({
  loadingText,
  subtext,
  containerStyle,
  textStyle,
  subtextStyle,
  indicatorColor = "#1D4185",
}) => (
  <View style={containerStyle}>
    <ActivityIndicator size="large" color={indicatorColor} />
    <Text style={textStyle}>{loadingText}</Text>
    {subtext ? <Text style={subtextStyle}>{subtext}</Text> : null}
  </View>
)

export default LoadingScreen
