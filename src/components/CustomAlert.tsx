import React from "react"
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native"

interface CustomAlertButton {
  text: string
  onPress?: () => void
  style?: "default" | "cancel" | "destructive"
}

interface CustomAlertProps {
  visible: boolean
  title: string
  message?: string
  buttons?: CustomAlertButton[]
  onRequestClose?: () => void
}

const CustomAlert: React.FC<CustomAlertProps> = ({
  visible,
  title,
  message,
  buttons = [{ text: "OK" }],
  onRequestClose,
}) => {
  const handleButtonPress = (button: CustomAlertButton) => {
    if (button.onPress) {
      button.onPress()
    }
    if (onRequestClose) {
      onRequestClose()
    }
  }

  const getButtonStyle = (button: CustomAlertButton, index: number) => {
    const baseStyle: any[] = [styles.button]
    
    if (buttons.length === 1) {
      baseStyle.push(styles.singleButton)
    } else {
      if (index === 0) {
        baseStyle.push(styles.firstButton)
      } else if (index === buttons.length - 1) {
        baseStyle.push(styles.lastButton)
      } else {
        baseStyle.push(styles.middleButton)
      }
    }

    if (button.style === "cancel") {
      baseStyle.push(styles.cancelButton)
    } else if (button.style === "destructive") {
      baseStyle.push(styles.destructiveButton)
    } else {
      baseStyle.push(styles.primaryButton)
    }

    return baseStyle
  }

  const getButtonTextStyle = (button: CustomAlertButton) => {
    if (button.style === "cancel") {
      return [styles.buttonText, styles.cancelButtonText]
    } else if (button.style === "destructive") {
      return [styles.buttonText, styles.destructiveButtonText]
    } else {
      return [styles.buttonText, styles.primaryButtonText]
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onRequestClose}
    >
      <View style={styles.overlay}>
        <View style={styles.alertContainer}>
          <View style={styles.contentContainer}>
            <Text style={styles.title}>{title}</Text>
            {message && <Text style={styles.message}>{message}</Text>}
          </View>
          
          <View style={styles.buttonContainer}>
            {buttons.length === 1 ? (
              <TouchableOpacity
                style={getButtonStyle(buttons[0], 0)}
                onPress={() => handleButtonPress(buttons[0])}
                activeOpacity={0.7}
              >
                <Text style={getButtonTextStyle(buttons[0])}>{buttons[0].text}</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.multiButtonRow}>
                {buttons.map((button, index) => (
                  <TouchableOpacity
                    key={index}
                    style={getButtonStyle(button, index)}
                    onPress={() => handleButtonPress(button)}
                    activeOpacity={0.7}
                  >
                    <Text style={getButtonTextStyle(button)}>{button.text}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  alertContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    minWidth: 280,
    maxWidth: 400,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    color: "#2C3E50",
    textAlign: "center",
    marginBottom: 8,
  },
  message: {
    fontSize: 16,
    color: "#6A7283",
    textAlign: "center",
    lineHeight: 22,
  },
  buttonContainer: {
    borderTopWidth: 1,
    borderTopColor: "#E5E5E5",
  },
  multiButtonRow: {
    flexDirection: "row",
  },
  button: {
    paddingVertical: 16,
    justifyContent: "center",
    alignItems: "center",
    minHeight: 54,
  },
  singleButton: {
    width: "100%",
  },
  firstButton: {
    flex: 1,
    borderRightWidth: 1,
    borderRightColor: "#E5E5E5",
  },
  middleButton: {
    flex: 1,
    borderRightWidth: 1,
    borderRightColor: "#E5E5E5",
  },
  lastButton: {
    flex: 1,
  },
  primaryButton: {
    backgroundColor: "#1D4185",
  },
  cancelButton: {
    backgroundColor: "#FFFFFF",
  },
  destructiveButton: {
    backgroundColor: "#DC3545",
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  primaryButtonText: {
    color: "#FFFFFF",
  },
  cancelButtonText: {
    color: "#1D4185",
  },
  destructiveButtonText: {
    color: "#FFFFFF",
  },
})

export default CustomAlert
