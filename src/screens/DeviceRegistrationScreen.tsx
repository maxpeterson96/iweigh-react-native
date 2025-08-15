"use client"
import { useState, useEffect, useCallback } from "react"
import { View, Text, ScrollView, TouchableOpacity, Animated } from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/DeviceRegistrationStyle"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useLazyCheckDeviceRegistrationQuery, useRegisterDeviceMutation, useUnregisterDeviceMutation } from "../store/apiSlice"
import { registerDeviceUtil } from "../utils/deviceRegistrationUtils"
import { showToast, cleanupToast, type ToastState, type ToastActions } from "../utils/toastUtils"
import Toast from "../components/Toast"
import CustomAlert from "../components/CustomAlert"
import LoadingScreen from "../components/LoadingScreen"
import { useRef } from "react"

type DeviceRegistrationScreenRouteProp = RouteProp<RootStackParamList, "DeviceRegistration">
type DeviceRegistrationNavigationProp = StackNavigationProp<RootStackParamList, "DeviceRegistration">

const DeviceRegistrationScreen = () => {
  // Navigation and route hooks
  const route = useRoute<DeviceRegistrationScreenRouteProp>()
  const navigation = useNavigation<DeviceRegistrationNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params

  // Use shared device connection (not as owner - DeviceDetailsScreen owns it)
  const {
    device,
  } = useDeviceConnection(initialDevice, {
    isOwner: false,
    autoConnect: false,
    autoDisconnect: false,
  })

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice

  // Permissions hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Registration state and API hooks
  const [registrationStatus, setRegistrationStatus] = useState<{
    isRegistered: boolean | null
    isChecking: boolean
    hasChecked: boolean
    registrationData: {
      client_name?: string
      registration_date?: string
    } | null
  }>({
    isRegistered: null,
    isChecking: false,
    hasChecked: false,
    registrationData: null
  })

  const [checkDeviceRegistration] = useLazyCheckDeviceRegistrationQuery()
  const [registerDevice, { isLoading: isRegistering }] = useRegisterDeviceMutation()
  const [unregisterDevice, { isLoading: isUnregistering }] = useUnregisterDeviceMutation()

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [toastVisible, setToastVisible] = useState(false)
  const toastOpacity = useRef(new Animated.Value(0)).current
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Custom alert state
  const [alertVisible, setAlertVisible] = useState(false)
  const [alertTitle, setAlertTitle] = useState("")
  const [alertMessage, setAlertMessage] = useState("")
  const [alertButtons, setAlertButtons] = useState<Array<{text: string, onPress?: () => void, style?: "default" | "cancel" | "destructive"}>>([])

  // Toast state and actions for the shared utility
  const toastState: ToastState = {
    toastMessage,
    toastVisible,
    toastOpacity,
    toastTimeoutRef,
  }

  const toastActions: ToastActions = {
    setToastMessage,
    setToastVisible,
  }

  // Toast helper function using shared utility
  const displayToast = (message: string) => {
    showToast(message, toastState, toastActions)
  }

  // Custom alert helper function
  const showCustomAlert = (title: string, message: string, buttons: Array<{text: string, onPress?: () => void, style?: "default" | "cancel" | "destructive"}> = [{text: "OK"}]) => {
    setAlertTitle(title)
    setAlertMessage(message)
    setAlertButtons(buttons)
    setAlertVisible(true)
  }

  // Check device registration status
  const checkDeviceRegistrationStatus = useCallback(async () => {
    if (!activeDevice?.serialNumber || registrationStatus.hasChecked) {
      return
    }

    console.log("REGISTRATION_SCREEN", "Starting registration check", {
      serialNumber: activeDevice.serialNumber,
      deviceName: activeDevice.name
    })

    setRegistrationStatus(prev => ({ ...prev, isChecking: true }))

    try {
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Registration check timeout')), 10000)
      })
      
      const checkPromise = checkDeviceRegistration(activeDevice.serialNumber)
      const response = await Promise.race([checkPromise, timeoutPromise]) as any
      
      console.log("REGISTRATION_SCREEN", "API response received", {
        serialNumber: activeDevice.serialNumber,
        hasData: 'data' in response,
        hasError: 'error' in response,
        response: response
      })
      
      if ('error' in response) {
        throw new Error(`API Error: ${JSON.stringify(response.error)}`)
      }
      
      if ('data' in response) {
        // If data is null, device is not registered
        if (response.data === null) {
          console.log("REGISTRATION_SCREEN", "Device not registered (data is null)", {
            serialNumber: activeDevice.serialNumber
          })
          
          setRegistrationStatus({
            isRegistered: false,
            isChecking: false,
            hasChecked: true,
            registrationData: null
          })
          return
        }
        
        // If we have data, check the registration_status field
        if (response.data && typeof response.data === 'object') {
          const isRegistered = response.data.registration_status === true
          console.log("REGISTRATION_SCREEN", "Registration status determined", {
            serialNumber: activeDevice.serialNumber,
            isRegistered: isRegistered,
            responseData: response.data
          })
          
          setRegistrationStatus({
            isRegistered,
            isChecking: false,
            hasChecked: true,
            registrationData: isRegistered ? {
              client_name: response.data.client_name,
              registration_date: response.data.registration_date
            } : null
          })
          return
        }
      }
      
      // Fallback - if we get here, something unexpected happened
      console.warn("REGISTRATION_SCREEN", "Unexpected response structure", {
        serialNumber: activeDevice.serialNumber,
        response: response
      })
      setRegistrationStatus({
        isRegistered: null,
        isChecking: false,
        hasChecked: true,
        registrationData: null
      })
    } catch (error) {
      console.error("REGISTRATION_SCREEN", "Error checking device registration", {
        serialNumber: activeDevice.serialNumber,
        error: error,
        errorMessage: error instanceof Error ? error.message : String(error)
      })
      
      setRegistrationStatus({
        isRegistered: null,
        isChecking: false,
        hasChecked: true,
        registrationData: null
      })
      
      // Don't show alert for timeout errors to avoid spam
      if (error instanceof Error && error.message.includes('timeout')) {
        console.warn("REGISTRATION_SCREEN", "Registration check timed out")
        return
      }
      
      // Show error and allow retry for other errors
      showCustomAlert(
        "Registration Check Failed",
        `Unable to check device registration status for ${activeDevice.serialNumber}.\n\nWould you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { 
            text: "Retry", 
            onPress: () => {
              setRegistrationStatus(prev => ({ ...prev, hasChecked: false }))
              checkDeviceRegistrationStatus()
            }
          }
        ]
      )
    }
  }, [activeDevice?.serialNumber, registrationStatus.hasChecked, checkDeviceRegistration])

  // Handle device registration
  const handleDeviceRegistration = useCallback(async () => {
    // Check permissions before allowing registration
    if (permissionsLoading) return
    if (!permissions.deviceRegistration) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("deviceRegistration"))
      return
    }

    const success = await registerDeviceUtil(activeDevice, {
      registerDevice,
      displayToast,
      showCustomAlert,
      onSuccess: () => {
        setRegistrationStatus(prev => ({ 
          ...prev, 
          isRegistered: true,
          hasChecked: false // Force re-check to get registration details
        }))
        // Re-check to get the updated registration data
        setTimeout(() => {
          checkDeviceRegistrationStatus()
        }, 1000)
      }
    })
  }, [activeDevice, registerDevice, displayToast, showCustomAlert, checkDeviceRegistrationStatus, permissions.deviceRegistration, permissionsLoading])

  // Handle device unregistration
  const handleDeviceUnregistration = useCallback(async () => {
    // Check permissions before allowing unregistration
    if (permissionsLoading) return
    if (!permissions.deviceUnregister) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("deviceUnregister"))
      return
    }

    if (!activeDevice?.serialNumber) {
      console.warn("REGISTRATION_SCREEN", "Cannot unregister device - no serial number")
      return
    }

    const deviceName = (() => {
      const macAddressPattern = /([0-9A-Fa-f]{2}[:-]){2,5}([0-9A-Fa-f]{2})/;
      const friendlyName = activeDevice.friendlyName;
      
      if (friendlyName && macAddressPattern.test(friendlyName)) {
        return activeDevice.serialNumber;
      }
      
      return friendlyName || activeDevice.serialNumber || "Unknown Device";
    })()

    showCustomAlert(
      "Confirm Unregistration",
      `Are you sure you want to unregister device ${deviceName}? This action cannot be undone and will remove all access restrictions for this device.`,
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Unregister", 
          style: "destructive",
          onPress: async () => {
            try {
              console.log("REGISTRATION_SCREEN", "Starting device unregistration", {
                serialNumber: activeDevice.serialNumber,
                deviceName: activeDevice.name
              })

              await unregisterDevice(activeDevice.serialNumber).unwrap()
              
              console.log("REGISTRATION_SCREEN", "Device unregistered successfully", {
                serialNumber: activeDevice.serialNumber,
                deviceName: activeDevice.name
              })

              setRegistrationStatus({
                isRegistered: false,
                isChecking: false,
                hasChecked: true,
                registrationData: null
              })

              displayToast("Device unregistered successfully")
            } catch (error) {
              console.error("REGISTRATION_SCREEN", "Error unregistering device", {
                serialNumber: activeDevice.serialNumber,
                error: error,
                errorMessage: error instanceof Error ? error.message : String(error)
              })

              showCustomAlert(
                "Unregistration Failed",
                `Failed to unregister device ${deviceName}. Please try again.`,
                [
                  { text: "OK" }
                ]
              )
            }
          }
        }
      ]
    )
  }, [activeDevice, unregisterDevice, displayToast, showCustomAlert, permissions.deviceUnregister, permissionsLoading])

  // Check registration status on mount and when device changes
  useEffect(() => {
    if (activeDevice?.serialNumber && !registrationStatus.hasChecked) {
      checkDeviceRegistrationStatus()
    }
  }, [activeDevice?.serialNumber, registrationStatus.hasChecked, checkDeviceRegistrationStatus])

  // Cleanup toast timeout on unmount
  useEffect(() => {
    return () => {
      cleanupToast(toastTimeoutRef)
    }
  }, [])

  // Format registration date
  const formatRegistrationDate = (dateString: string) => {
    try {
      const date = new Date(dateString)
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    } catch (error) {
      return dateString
    }
  }

  // Get display name for device
  const getDeviceDisplayName = () => {
    const macAddressPattern = /([0-9A-Fa-f]{2}[:-]){2,5}([0-9A-Fa-f]{2})/;
    const friendlyName = activeDevice.friendlyName;
    
    if (friendlyName && macAddressPattern.test(friendlyName)) {
      return activeDevice.serialNumber || "Unknown Device";
    }
    
    return friendlyName || activeDevice.serialNumber || "Unknown Device";
  }

  // Show loading screen while checking registration status
  if (registrationStatus.isChecking) {
    return <LoadingScreen loadingText="Checking registration status..." />
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(20, insets.bottom + 20),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Registration Card */}
        <View style={styles.registrationCard}>
          {/* Registration Status Section */}
          <View style={styles.statusSection}>
            {registrationStatus.isRegistered === true ? (
              <>
                {/* Registered State */}
                <View style={styles.registeredStatus}>
                  <View style={styles.checkmarkContainer}>
                    <Text style={styles.checkmark}>✓</Text>
                  </View>
                  <Text style={styles.registeredText}>REGISTERED</Text>
                </View>

                {registrationStatus.registrationData && (
                  <>
                    <View style={styles.registrationDetails}>
                      <Text style={styles.detailLabel}>Registered to: </Text>
                      <Text style={styles.detailValue}>
                        {registrationStatus.registrationData.client_name || "Corporate Account"}
                      </Text>
                    </View>

                    <View style={styles.registrationDetails}>
                      <Text style={styles.detailLabel}>Registration Date: </Text>
                      <Text style={styles.detailValue}>
                        {registrationStatus.registrationData.registration_date 
                          ? formatRegistrationDate(registrationStatus.registrationData.registration_date)
                          : "Unknown"}
                      </Text>
                    </View>
                  </>
                )}

                {/* Unregister Button */}
                <TouchableOpacity
                  style={[styles.actionButton, styles.unregisterButton, { marginTop: 20 }]}
                  onPress={handleDeviceUnregistration}
                  disabled={isUnregistering}
                >
                  <Text style={styles.unregisterButtonText}>
                    {isUnregistering ? "REMOVING REGISTRATION..." : "REMOVE REGISTRATION"}
                  </Text>
                </TouchableOpacity>
              </>
            ) : registrationStatus.isRegistered === false ? (
              <>
                {/* Unregistered State */}
                <View style={styles.unregisteredStatus}>
                  <Text style={styles.unregisteredText}>UNREGISTERED</Text>
                </View>

                {/* Claim Device Button */}
                <TouchableOpacity
                  style={[styles.actionButton, styles.claimButton, { marginTop: 20 }]}
                  onPress={handleDeviceRegistration}
                  disabled={isRegistering}
                >
                  <Text style={styles.claimButtonText}>
                    {isRegistering ? "CLAIMING DEVICE..." : "CLAIM DEVICE"}
                  </Text>
                </TouchableOpacity>

                {/* Registration Description */}
                <Text style={styles.registrationDescription}>
                  Register this device to your corporate account. This will restrict access to this device's settings to those registered with your corporation.
                </Text>
              </>
            ) : (
              <>
                {/* Unknown State */}
                <View style={styles.unknownStatus}>
                  <Text style={styles.unknownText}>UNKNOWN STATUS</Text>
                </View>

                <Text style={styles.registrationDescription}>
                  Unable to determine device registration status. Please check your connection and try again.
                </Text>

                <TouchableOpacity
                  style={[styles.actionButton, styles.retryButton]}
                  onPress={() => {
                    setRegistrationStatus(prev => ({ ...prev, hasChecked: false }))
                    checkDeviceRegistrationStatus()
                  }}
                >
                  <Text style={styles.retryButtonText}>Check Status</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </ScrollView>
      
      {/* Custom Toast for iOS */}
      <Toast 
        message={toastMessage}
        visible={toastVisible}
        opacity={toastOpacity}
      />
      
      {/* Custom Alert */}
      <CustomAlert
        visible={alertVisible}
        title={alertTitle}
        message={alertMessage}
        buttons={alertButtons}
        onRequestClose={() => setAlertVisible(false)}
      />
    </View>
  )
}

export default DeviceRegistrationScreen
