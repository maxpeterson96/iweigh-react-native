import { Platform, ToastAndroid, Animated } from "react-native"
import { MutableRefObject } from "react"

export interface ToastState {
  toastMessage: string | null
  toastVisible: boolean
  toastOpacity: Animated.Value
  toastTimeoutRef: MutableRefObject<NodeJS.Timeout | null>
}

export interface ToastActions {
  setToastMessage: (message: string | null) => void
  setToastVisible: (visible: boolean) => void
}

/**
 * Shows a toast message with platform-specific implementation
 * - Android: Uses native ToastAndroid
 * - iOS: Uses custom animated toast
 */
export const showToast = (
  message: string,
  state: ToastState,
  actions: ToastActions
) => {
  if (Platform.OS === 'android') {
    ToastAndroid.show(message, ToastAndroid.SHORT)
  } else {
    // For iOS, use custom toast
    actions.setToastMessage(message)
    actions.setToastVisible(true)
    
    // Clear any existing timeout
    if (state.toastTimeoutRef.current) {
      clearTimeout(state.toastTimeoutRef.current)
    }
    
    // Animate in
    Animated.timing(state.toastOpacity, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start()
    
    // Auto-hide after 2 seconds
    state.toastTimeoutRef.current = setTimeout(() => {
      Animated.timing(state.toastOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        actions.setToastVisible(false)
        actions.setToastMessage(null)
      })
    }, 2000)
  }
}

/**
 * Cleanup function for toast timeouts
 * Call this in useEffect cleanup or component unmount
 */
export const cleanupToast = (toastTimeoutRef: MutableRefObject<NodeJS.Timeout | null>) => {
  if (toastTimeoutRef.current) {
    clearTimeout(toastTimeoutRef.current)
  }
}
