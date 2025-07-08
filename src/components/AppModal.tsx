import React from "react"
import { Modal, View, Text, TouchableOpacity, ActivityIndicator } from "react-native"

interface AppModalProps {
  visible: boolean
  onRequestClose: () => void
  children: React.ReactNode
  overlayStyle?: any
  contentStyle?: any
}

const AppModal: React.FC<AppModalProps> = ({ visible, onRequestClose, children, overlayStyle, contentStyle }) => (
  <Modal
    visible={visible}
    transparent
    animationType="fade"
    onRequestClose={onRequestClose}
  >
    <View style={overlayStyle}>
      <View style={contentStyle}>{children}</View>
    </View>
  </Modal>
)

export default AppModal
