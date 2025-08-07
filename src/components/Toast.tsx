import React from "react"
import { View, Text, Animated, Image, StyleSheet, Platform } from "react-native"

interface ToastProps {
  message: string | null
  visible: boolean
  opacity: Animated.Value
}

const Toast: React.FC<ToastProps> = ({ message, visible, opacity }) => {
  // Only show custom toast on iOS (Android uses native ToastAndroid)
  if (Platform.OS !== 'ios' || !visible || !message) {
    return null
  }

  return (
    <Animated.View style={[styles.toastContainer, { opacity }]}>
      <View style={styles.toast}>
        <Text style={styles.toastText}>{message}</Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    bottom: 100,
    left: 20,
    right: 20,
    zIndex: 1000,
    alignItems: 'center',
  },
  toast: {
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  toastText: {
    color: 'white',
    fontSize: 14,
    textAlign: 'center',
    flex: 1,
  },
})

export default Toast
