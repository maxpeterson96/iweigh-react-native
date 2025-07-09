import type React from "react"
import { TouchableOpacity, Text, ActivityIndicator, View } from "react-native"
import { styles } from "../screens/styles/AuthStyle"

interface AuthButtonProps {
  title: string
  onPress: () => void
  loading?: boolean
  disabled?: boolean
  variant?: "primary" | "secondary"
  style?: any
}

const AuthButton: React.FC<AuthButtonProps> = ({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = "primary",
  style,
}) => {
  const isPrimary = variant === "primary"
  const buttonStyle = [
    isPrimary ? styles.primaryButton : styles.secondaryButton,
    (disabled || loading) && isPrimary && styles.primaryButtonDisabled,
    style,
  ]

  const textStyle = isPrimary ? styles.primaryButtonText : styles.secondaryButtonText

  return (
    <TouchableOpacity style={buttonStyle} onPress={onPress} disabled={disabled || loading} activeOpacity={0.8}>
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      ) : (
        <Text style={textStyle}>{title}</Text>
      )}
    </TouchableOpacity>
  )
}

export default AuthButton
