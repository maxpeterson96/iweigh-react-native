import React from 'react'
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native'

interface RetryButtonProps {
  onPress: () => void
  text?: string
}

const RetryButton: React.FC<RetryButtonProps> = ({ 
  onPress, 
  text = "Retry Connection" 
}) => {
  return (
    <View style={styles.retrySection}>
      <TouchableOpacity style={styles.retryButton} onPress={onPress}>
        <Text style={styles.retryButtonText}>{text}</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  retrySection: {
    padding: 20,
    alignItems: "center",
  },
  retryButton: {
    backgroundColor: "#1D4185",
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
})

export default RetryButton
