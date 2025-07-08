import React from "react"
import { Modal, TouchableOpacity, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

interface BottomSheetModalProps {
  visible: boolean
  onClose: () => void
  children: React.ReactNode
  contentStyle?: any
}

const BottomSheetModal: React.FC<BottomSheetModalProps> = ({ visible, onClose, children, contentStyle }) => {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.3)" }}
        activeOpacity={1}
        onPress={onClose}
      />
      <View style={contentStyle}>{children}</View>
    </Modal>
  )
}

export default BottomSheetModal
