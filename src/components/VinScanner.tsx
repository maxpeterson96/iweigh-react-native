import React, { useState, useEffect } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert, Dimensions } from 'react-native'
import { Camera, useCameraDevices, useCodeScanner } from 'react-native-vision-camera'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

interface VinScannerProps {
  isVisible: boolean
  onVinScanned: (vin: string) => void
  onClose: () => void
}

const VinScanner: React.FC<VinScannerProps> = ({ isVisible, onVinScanned, onClose }) => {
  const [hasPermission, setHasPermission] = useState(false)
  const devices = useCameraDevices()
  const device = devices.find(d => d.position === 'back')
  const insets = useSafeAreaInsets()

  const codeScanner = useCodeScanner({
    codeTypes: ['code-128', 'code-39', 'pdf-417', 'data-matrix'],
    onCodeScanned: (codes) => {
      if (codes.length > 0 && codes[0].value && codes[0].value.length === 17) {
        const potentialVin = codes[0].value.toUpperCase()
        if (validateVIN(potentialVin)) {
          onVinScanned(potentialVin)
          onClose()
        }
      }
    },
  })

  const validateVIN = (vin: string): boolean => {
    const cleanVin = vin.replace(/\s/g, "").toUpperCase()
    if (cleanVin.length !== 17) return false
    const invalidChars = /[IOQ]/
    if (invalidChars.test(cleanVin)) return false
    const validChars = /^[0-9A-HJ-NPR-Z]+$/
    if (!validChars.test(cleanVin)) return false
    
    // Check digit validation
    const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
    const transliteration: { [key: string]: number } = {
      'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6, 'G': 7, 'H': 8,
      'J': 1, 'K': 2, 'L': 3, 'M': 4, 'N': 5, 'P': 7, 'R': 9,
      'S': 2, 'T': 3, 'U': 4, 'V': 5, 'W': 6, 'X': 7, 'Y': 8, 'Z': 9
    }
    
    let sum = 0
    for (let i = 0; i < 17; i++) {
      const char = cleanVin[i]
      const value = isNaN(Number(char)) ? transliteration[char] : Number(char)
      sum += value * weights[i]
    }
    
    const remainder = sum % 11
    const expectedCheckDigit = remainder === 10 ? 'X' : remainder.toString()
    
    return cleanVin[8] === expectedCheckDigit
  }

  const requestCameraPermission = async () => {
    try {
      const permission = await Camera.requestCameraPermission()
      
      if (permission === 'granted') {
        setHasPermission(true)
      } else {
        Alert.alert(
          'Camera Permission Required',
          'Please allow camera access to scan VIN barcodes.',
          [{ text: 'OK', onPress: onClose }]
        )
      }
    } catch (error) {
      console.error('Error requesting camera permission:', error)
      Alert.alert(
        'Permission Error',
        'Unable to request camera permission.',
        [{ text: 'OK', onPress: onClose }]
      )
    }
  }

  useEffect(() => {
    if (isVisible) {
      const checkPermission = async () => {
        const permission = Camera.getCameraPermissionStatus()
        if (permission === 'granted') {
          setHasPermission(true)
        } else {
          requestCameraPermission()
        }
      }
      checkPermission()
    }
  }, [isVisible])

  if (!isVisible) {
    return null
  }

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <View style={styles.permissionContent}>
          <View style={styles.permissionCard}>
            <Text style={styles.permissionTitle}>Camera Access Required</Text>
            <Text style={styles.permissionMessage}>
              Please allow camera access to scan VIN barcodes from your vehicle.
            </Text>
            <TouchableOpacity style={styles.primaryButton} onPress={requestCameraPermission}>
              <Text style={styles.primaryButtonText}>Grant Permission</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={onClose}>
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {device != null && hasPermission && (
        <Camera
          style={styles.camera}
          device={device}
          isActive={isVisible}
          codeScanner={codeScanner}
        />
      )}
      <View style={styles.overlay}>
        <View style={[styles.header, { top: 50 + insets.top }]}>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeButtonText}>✕</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.scanArea}>
          <View style={styles.scanFrame}>
            <View style={styles.scanCorner} />
            <View style={[styles.scanCorner, styles.scanCornerTopRight]} />
            <View style={[styles.scanCorner, styles.scanCornerBottomLeft]} />
            <View style={[styles.scanCorner, styles.scanCornerBottomRight]} />
          </View>
        </View>
        <View style={[styles.footer, { paddingBottom: 24 + insets.bottom }]}>
          <View style={styles.instructionCard}>
            <Text style={styles.instructionTitle}>Scanning Tips</Text>
            <Text style={styles.instructionText}>
              • Ensure good lighting{'\n'}
              • Hold steady for best results{'\n'}
              • VIN should be 17 characters
            </Text>
          </View>
        </View>
      </View>
    </View>
  )
}

const { width, height } = Dimensions.get('window')

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'black',
    zIndex: 1000,
  },
  camera: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
  },
  header: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
  },
  headerContent: {
    flex: 1,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
  },
  headerSubtitle: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 14,
    fontWeight: '500',
  },
  closeButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
  },
  scanArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  scanFrame: {
    width: width * 0.8,
    height: 120,
    position: 'relative',
  },
  scanCorner: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderColor: '#1D4185', // Using app's primary color
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
  },
  scanCornerTopRight: {
    top: 0,
    right: 0,
    left: 'auto',
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderLeftWidth: 0,
  },
  scanCornerBottomLeft: {
    bottom: 0,
    top: 'auto',
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderTopWidth: 0,
  },
  scanCornerBottomRight: {
    bottom: 0,
    right: 0,
    top: 'auto',
    left: 'auto',
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderTopWidth: 0,
    borderLeftWidth: 0,
  },
  footer: {
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  instructionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    width: '100%',
    shadowColor: '#1D4185',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  instructionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1D4185',
    marginBottom: 8,
  },
  instructionText: {
    fontSize: 14,
    color: '#6A7283',
    lineHeight: 20,
  },
  // Permission modal styles
  permissionContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    paddingHorizontal: 20,
  },
  permissionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    width: '100%',
    maxWidth: 320,
    shadowColor: '#1D4185',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
    alignItems: 'center',
  },
  permissionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1D4185',
    marginBottom: 12,
    textAlign: 'center',
  },
  permissionMessage: {
    fontSize: 16,
    color: '#6A7283',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  primaryButton: {
    backgroundColor: '#1D4185',
    borderRadius: 8,
    paddingVertical: 16,
    paddingHorizontal: 24,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    borderRadius: 8,
    paddingVertical: 16,
    paddingHorizontal: 24,
    width: '100%',
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1D4185',
  },
})

export default VinScanner
