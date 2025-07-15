import React from "react"
import { View, Text, ActivityIndicator } from "react-native"
import { LoadingBlockProps } from "../types/ComponentInterfaces"

const LoadingBlock: React.FC<LoadingBlockProps> = ({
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

export default LoadingBlock
