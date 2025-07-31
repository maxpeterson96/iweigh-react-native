import React, { useEffect, useRef } from "react"
import {
  Modal,
  View,
  Animated,
  Dimensions,
  TouchableWithoutFeedback,
  Image,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

interface SideModalProps {
  visible: boolean
  onRequestClose: () => void
  children: React.ReactNode
  width?: number
}

const { width: screenWidth } = Dimensions.get("window")

const SideModal: React.FC<SideModalProps> = ({
  visible,
  onRequestClose,
  children,
  width = screenWidth * 0.70
}) => {
  const slideAnim = useRef(new Animated.Value(-width)).current
  const overlayOpacity = useRef(new Animated.Value(0)).current
  const insets = useSafeAreaInsets()

  const animateOut = (callback?: () => void) => {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: -width,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(callback)
  }

  const handleOverlayPress = () => {
    animateOut(() => {
      onRequestClose()
    })
  }

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start()
    } else {
      slideAnim.setValue(-width)
      overlayOpacity.setValue(0)
    }
  }, [visible, width, slideAnim, overlayOpacity])

  const windowDimensions = Dimensions.get('window')
  const screenDimensions = Dimensions.get('screen')
  const actualScreenHeight = Math.max(windowDimensions.height, screenDimensions.height)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onRequestClose}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={handleOverlayPress}>
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            opacity: overlayOpacity,
            height: actualScreenHeight,
          }}
        />
      </TouchableWithoutFeedback>

      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: width,
          height: actualScreenHeight,
          backgroundColor: '#FFFFFF',
          shadowColor: '#000',
          shadowOffset: { width: 2, height: 0 },
          shadowOpacity: 0.25,
          shadowRadius: 8,
          elevation: 16,
          transform: [{ translateX: slideAnim }],
          overflow: 'hidden',
        }}
      >
        <View style={{
          backgroundColor: '#1D4185',
          paddingTop: insets.top + 20,
          paddingBottom: 20,
          paddingHorizontal: 20,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <Image
            source={require('../assets/nav_logo.png')}
            style={{
              width: 200,
              height: 50,
              resizeMode: 'contain',
              top: 20,
            }}
          />
        </View>

        <View style={{
          flex: 1,
          backgroundColor: '#FFFFFF',
        }}>
          {children}
        </View>
      </Animated.View>
    </Modal>
  )
}

export default SideModal