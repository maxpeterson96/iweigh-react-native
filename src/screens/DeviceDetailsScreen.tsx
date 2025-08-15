"use client"
import { useState, useEffect, useRef, useCallback } from "react"
import { View, Text, ScrollView, TouchableOpacity, Dimensions, Platform, Animated } from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import * as Progress from 'react-native-progress'
import { BleManager } from "../services/BleManager"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useConnection } from "../context/ConnectionContext"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import ReconnectionIndicator from "../components/ReconnectionIndicator"
import LinkedAssetItem from "../components/LinkedAssetItem"
import CustomAlert from "../components/CustomAlert"
import type { AxleGroup } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/DeviceDetailsStyle"
import DropdownMenu from "../components/DropdownMenu"
import { View as RNView } from "react-native"
import AxleWeightItem from "../components/AxleWeightItem"
import AxleGroupsService from "../services/AxleGroupsService"
import { useWeightFormatter } from "../hooks/useWeightFormatter"
import { showToast, cleanupToast, type ToastState, type ToastActions } from "../utils/toastUtils"
import Toast from "../components/Toast"
import { useLazyCheckDeviceRegistrationQuery, useRegisterDeviceMutation } from "../store/apiSlice"
import { registerDeviceUtil, showDeviceRegistrationAlert } from "../utils/deviceRegistrationUtils"

type DeviceDetailsScreenRouteProp = RouteProp<RootStackParamList, "DeviceDetails">
type DeviceDetailsNavigationProp = StackNavigationProp<RootStackParamList, "DeviceDetails">

const DeviceDetailsScreen = () => {
  // Navigation and route hooks
  const route = useRoute<DeviceDetailsScreenRouteProp>()
  const navigation = useNavigation<DeviceDetailsNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const { formatWeight } = useWeightFormatter()

  // Initialize device connection as owner with auto-connect and auto-disconnect
  const {
    device,
    deviceDetails,
    connectionState,
    error,
    isInitialLoading,
    isConnected,
    triggerAutoReconnect,
    handleUnexpectedDisconnection,
  } = useDeviceConnection(initialDevice, {
    isOwner: true,
    autoConnect: true,
    autoDisconnect: true,
  })

  // Local state for UI elements
  const [showDropdownMenu, setShowDropdownMenu] = useState(false)
  const menuButtonRef = useRef<RNView | null>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left?: number } | null>(null)

  // State for linked assets polling
  const [linkedAssets, setLinkedAssets] = useState<import("../types/Device").LinkedAsset[]>([])
  const [isPollingLinkedAssets, setIsPollingLinkedAssets] = useState(false)
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const isMountedRef = useRef(true)

  // State for high-frequency weight polling
  const [currentWeights, setCurrentWeights] = useState<{ gvw: number; gcw?: number; axleGroups: AxleGroup[] } | null>(null)
  const [isPollingWeights, setIsPollingWeights] = useState(false)
  const weightPollingIntervalRef = useRef<NodeJS.Timeout | null>(null)

  // Lazy loading state for progressive data loading - start with loading states true
  const [isLoadingWeightData, setIsLoadingWeightData] = useState(true)
  const [isLoadingLinkedAssets, setIsLoadingLinkedAssets] = useState(true)
  const [hasLoadedInitialData, setHasLoadedInitialData] = useState(false)

  // Focus state for managing polling based on screen focus
  const [isScreenFocused, setIsScreenFocused] = useState(true)

  // Toast state for menu feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [toastVisible, setToastVisible] = useState(false)
  const toastOpacity = useRef(new Animated.Value(0)).current
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Custom alert state
  const [alertVisible, setAlertVisible] = useState(false)
  const [alertTitle, setAlertTitle] = useState("")
  const [alertMessage, setAlertMessage] = useState("")
  const [alertButtons, setAlertButtons] = useState<Array<{text: string, onPress?: () => void, style?: "default" | "cancel" | "destructive"}>>([])

  const POLLING_INTERVAL = 1000 // 1 second for linked assets
  const WEIGHT_POLLING_INTERVAL = 1000 // 1 second for GVW/GCW
  const BLE_TIMEOUT = 60000

  // Permission state using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Connection context for coordinating reconnection across screens
  const { 
    setReconnecting, 
    clearReconnecting, 
  } = useConnection()

  const DROPDOWN_MENU_WIDTH = 200

  // Registration state and API hooks
  const [registrationStatus, setRegistrationStatus] = useState<{
    isRegistered: boolean | null
    isChecking: boolean
    hasChecked: boolean
  }>({
    isRegistered: null,
    isChecking: false,
    hasChecked: false
  })

  const [checkDeviceRegistration] = useLazyCheckDeviceRegistrationQuery()
  const [registerDevice, { isLoading: isRegistering }] = useRegisterDeviceMutation()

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

  // Registration check and alert functions
  const checkDeviceRegistrationStatus = useCallback(async () => {
    const deviceToCheck = device || initialDevice
    if (!deviceToCheck?.serialNumber || registrationStatus.hasChecked) {
      console.log("REGISTRATION_CHECK", "Skipping registration check", {
        hasSerialNumber: !!deviceToCheck?.serialNumber,
        serialNumber: deviceToCheck?.serialNumber,
        hasChecked: registrationStatus.hasChecked
      })
      return
    }

    console.log("REGISTRATION_CHECK", "Starting registration check", {
      serialNumber: deviceToCheck.serialNumber,
      deviceName: deviceToCheck.name
    })

    setRegistrationStatus(prev => ({ ...prev, isChecking: true }))

    try {
      // Add timeout to prevent hanging
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Registration check timeout')), 10000) // 10 second timeout
      })
      
      const checkPromise = checkDeviceRegistration(deviceToCheck.serialNumber)
      const response = await Promise.race([checkPromise, timeoutPromise]) as any
      
      console.log("REGISTRATION_CHECK", "API response received", {
        serialNumber: deviceToCheck.serialNumber,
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
          console.log("REGISTRATION_CHECK", "Device not registered (data is null)", {
            serialNumber: deviceToCheck.serialNumber
          })
          
          setRegistrationStatus({
            isRegistered: false,
            isChecking: false,
            hasChecked: true
          })

          // Show registration alert immediately since device is not registered
          console.log("REGISTRATION_CHECK", "Device not registered, showing alert")
          showRegistrationAlert()
          return
        }
        
        // If we have data, check the registration_status field
        if (response.data && typeof response.data === 'object') {
          const isRegistered = response.data.registration_status === true
          console.log("REGISTRATION_CHECK", "Registration status determined", {
            serialNumber: deviceToCheck.serialNumber,
            isRegistered: isRegistered,
            responseData: response.data
          })
          
          setRegistrationStatus({
            isRegistered,
            isChecking: false,
            hasChecked: true
          })

          // Show registration alert immediately if not registered
          if (!isRegistered) {
            console.log("REGISTRATION_CHECK", "Device not registered, showing alert")
            showRegistrationAlert()
          } else {
            console.log("REGISTRATION_CHECK", "Device is already registered")
          }
          return
        }
      }
      
      // Fallback - if we get here, something unexpected happened
      console.warn("REGISTRATION_CHECK", "Unexpected response structure", {
        serialNumber: deviceToCheck.serialNumber,
        response: response
      })
      setRegistrationStatus({
        isRegistered: null,
        isChecking: false,
        hasChecked: true
      })
    } catch (error) {
      console.error("REGISTRATION_CHECK", "Error checking device registration", {
        serialNumber: deviceToCheck.serialNumber,
        error: error,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined
      })
      
      setRegistrationStatus({
        isRegistered: null,
        isChecking: false,
        hasChecked: true
      })
      
      // Don't show alert for timeout errors to avoid spam
      if (error instanceof Error && error.message.includes('timeout')) {
        console.warn("REGISTRATION_CHECK", "Registration check timed out, skipping alert")
        return
      }
      
      // Show error and allow retry for other errors
      showCustomAlert(
        "Registration Check Failed",
        `Unable to check device registration status for ${deviceToCheck.serialNumber}.\n\nWould you like to retry?`,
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
  }, [device?.serialNumber, initialDevice?.serialNumber, registrationStatus.hasChecked, checkDeviceRegistration])

  const showRegistrationAlert = useCallback(() => {
    const deviceToCheck = device || initialDevice
    showDeviceRegistrationAlert(deviceToCheck, handleDeviceRegistration, showCustomAlert)
  }, [device, initialDevice, showCustomAlert])

  const handleDeviceRegistration = useCallback(async () => {
    const deviceToCheck = device || initialDevice
    
    const success = await registerDeviceUtil(deviceToCheck, {
      registerDevice,
      displayToast,
      showCustomAlert,
      onSuccess: () => {
        setRegistrationStatus(prev => ({ 
          ...prev, 
          isRegistered: true 
        }))
      }
    })
    
    // success is handled by the utility, no additional action needed
  }, [device, initialDevice, registerDevice, displayToast, showCustomAlert])

  // Handle connection errors by showing alert and navigating back
  useEffect(() => {
    if (error && connectionState === "failed") {
      const isConnectionError = error.includes("not connected") || error.includes("disconnected")
      
      showCustomAlert(
        isConnectionError ? "Connection Failed" : "Reading Failed",
        isConnectionError 
          ? `Failed to connect to ${initialDevice.name || "device"}. Please try again.`
          : `Failed to read device data from ${initialDevice.name || "device"}. ${error}`,
        [
          {
            text: "OK",
            onPress: () => navigation.goBack()
          }
        ]
      )
    }
  }, [error, connectionState, initialDevice.name, navigation])

  // Connection monitoring for reconnection state in context
  useEffect(() => {
    if (connectionState === "connecting" && device?.id) {
      setReconnecting(device.id, "Trying to reconnect...")
    } else if (connectionState === "reconnecting" && device?.id) {
      setReconnecting(device.id, "Reconnecting automatically...")
    } else if (connectionState === "connected") {
      clearReconnecting()
    } else if (connectionState === "failed") {
      clearReconnecting()
    }
  }, [connectionState, device?.id, setReconnecting, clearReconnecting])

  // Connection monitoring - trigger auto-reconnection when disconnection is detected
  useEffect(() => {
    let connectionCheckInterval: NodeJS.Timeout | null = null

    if (device?.id && connectionState === "connected") {
      // Start monitoring connection every 5 seconds
      connectionCheckInterval = setInterval(async () => {
        try {
          const isStillConnected = await BleManager.isDeviceConnected(device.id)
          
          if (!isStillConnected && connectionState === "connected") {
            console.log(`Device ${device.name} disconnected unexpectedly, stopping polling and triggering auto-reconnection`)
            
            // Stop all polling immediately to prevent further BLE errors
            if (pollingIntervalRef.current) {
              clearInterval(pollingIntervalRef.current)
              pollingIntervalRef.current = null
              setIsPollingLinkedAssets(false)
            }
            
            if (weightPollingIntervalRef.current) {
              clearInterval(weightPollingIntervalRef.current)
              weightPollingIntervalRef.current = null
              setIsPollingWeights(false)
            }
            
            // First mark the connection as unexpectedly disconnected
            handleUnexpectedDisconnection()
            
            // Wait a moment for state to update, then trigger auto-reconnection
            setTimeout(() => {
              triggerAutoReconnect()
            }, 100)
          }
        } catch (error) {
          console.error("Error checking connection status:", error)
        }
      }, 5000) // Check every 5 seconds
    }

    return () => {
      if (connectionCheckInterval) {
        clearInterval(connectionCheckInterval)
      }
    }
  }, [device?.id, device?.name, connectionState, triggerAutoReconnect, handleUnexpectedDisconnection])

  // Check device registration status as soon as we have device info (not waiting for connection)
  useEffect(() => {
    const deviceToCheck = device || initialDevice
    if (deviceToCheck?.serialNumber && !registrationStatus.isChecking && !registrationStatus.hasChecked) {
      checkDeviceRegistrationStatus()
    }
  }, [device?.serialNumber, initialDevice?.serialNumber, registrationStatus.isChecking, registrationStatus.hasChecked, checkDeviceRegistrationStatus])

  // Immediate registration check on component mount
  useEffect(() => {
    console.log("REGISTRATION_MOUNT", "Component mounted, checking for immediate registration", {
      hasInitialDevice: !!initialDevice,
      serialNumber: initialDevice?.serialNumber,
      hasChecked: registrationStatus.hasChecked
    })
    
    if (initialDevice?.serialNumber && !registrationStatus.hasChecked) {
      console.log("REGISTRATION_MOUNT", "Triggering immediate registration check")
      checkDeviceRegistrationStatus()
    }
  }, []) // Empty dependency array for mount-only execution

  // Handle screen focus/blur for polling management
  useFocusEffect(
    useCallback(() => {
      console.log("SCREEN_FOCUS", "DeviceDetailsScreen focused - enabling polling", {
        deviceId: device?.id || initialDevice?.id,
        deviceName: device?.name || initialDevice?.name,
      })
      setIsScreenFocused(true)
      
      return () => {
        console.log("SCREEN_FOCUS", "DeviceDetailsScreen blurred - disabling polling", {
          deviceId: device?.id || initialDevice?.id,
          deviceName: device?.name || initialDevice?.name,
        })
        setIsScreenFocused(false)
      }
    }, [device?.id, device?.name, initialDevice?.id, initialDevice?.name])
  )

  // Initialize linked assets from deviceDetails when it becomes available
  useEffect(() => {
    if (deviceDetails?.linkedAssets) {
      setLinkedAssets(deviceDetails.linkedAssets)
    }
  }, [deviceDetails?.linkedAssets])

  // Watch for menu becoming available and show toast
  const wasMenuDisabledRef = useRef(true) // Start as disabled
  useEffect(() => {
    const isMenuEnabled = !isInitialLoading && hasLoadedInitialData
    const wasMenuDisabled = wasMenuDisabledRef.current
    
    if (wasMenuDisabled && isMenuEnabled) {
      displayToast("Menu available")
    }
    
    wasMenuDisabledRef.current = !isMenuEnabled
  }, [isInitialLoading, hasLoadedInitialData])

  // Cleanup toast timeout on unmount
  useEffect(() => {
    return () => {
      cleanupToast(toastTimeoutRef)
    }
  }, [])

  // Reusable polling functions
  const startLinkedAssetsPolling = useCallback(async () => {
    if (!isConnected || !device?.id || !isScreenFocused) {
      console.log("LINKED_ASSETS_POLLING", "Cannot start linked assets polling", {
        isConnected,
        deviceId: device?.id,
        isScreenFocused,
      })
      return
    }

    console.log("LINKED_ASSETS_POLLING", "Starting linked assets polling", {
      deviceId: device.id,
      deviceName: device.name,
      pollingInterval: POLLING_INTERVAL,
    })

    setIsPollingLinkedAssets(true)

    pollingIntervalRef.current = setInterval(async () => {
      console.log("LINKED_ASSETS_POLLING", "Interval callback fired", {
        deviceId: device.id,
        isMounted: isMountedRef.current,
        isConnected: isConnected,
        isScreenFocused: isScreenFocused,
      })

      if (!isMountedRef.current || !isConnected || !isScreenFocused) {
        console.log("LINKED_ASSETS_POLLING", "Skipping polling - component unmounted, disconnected, or screen not focused", {
          deviceId: device.id,
          isMounted: isMountedRef.current,
          isConnected: isConnected,
          isScreenFocused: isScreenFocused,
        })
        return
      }

      const pollingStartTime = Date.now()
      console.log("LINKED_ASSETS_POLLING", "Starting polling update", {
        deviceId: device.id,
        timestamp: pollingStartTime,
      })

      try {
        // Read only linked assets data with timeout to prevent hanging
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('BLE read timeout')), BLE_TIMEOUT) // 5 second timeout
        })
        
        const readPromise = BleManager.readLinkedAssetsOnly(device.id)
        const updatedLinkedAssets = await Promise.race([readPromise, timeoutPromise]) as import("../types/Device").LinkedAsset[] | null

        if (!isMountedRef.current) return

        const pollingEndTime = Date.now()
        console.log("LINKED_ASSETS_POLLING", "Polling update completed", {
          deviceId: device.id,
          pollingTime: pollingEndTime - pollingStartTime,
          linkedAssetsCount: updatedLinkedAssets?.length || 0,
          timestamp: pollingEndTime,
        })

        setLinkedAssets(updatedLinkedAssets || [])
      } catch (error) {
        const pollingEndTime = Date.now()
        console.error("LINKED_ASSETS_POLLING", "Polling failed", {
          deviceId: device.id,
          pollingTime: pollingEndTime - pollingStartTime,
          error: error instanceof Error ? error.message : String(error),
          timestamp: pollingEndTime,
        })
        
        // Only stop polling on connection errors, not on timeouts
        const isConnectionError = error instanceof Error && 
          (error.message.includes('not connected') || 
           error.message.includes('disconnected') ||
           error.message.includes('device not found'))
        
        if (isConnectionError) {
          console.log("LINKED_ASSETS_POLLING", "Stopping polling due to connection error")
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current)
            pollingIntervalRef.current = null
            setIsPollingLinkedAssets(false)
          }
        } else {
          console.log("LINKED_ASSETS_POLLING", "Continuing polling despite timeout/error")
        }
      }
    }, POLLING_INTERVAL)
    
    console.log("LINKED_ASSETS_POLLING", "Interval created successfully", {
      deviceId: device.id,
      intervalId: pollingIntervalRef.current,
      pollingInterval: POLLING_INTERVAL,
    })
  }, [isConnected, device?.id, device?.name, isScreenFocused, POLLING_INTERVAL, BLE_TIMEOUT])

  const startWeightPolling = useCallback(async () => {
    console.log("WEIGHT_POLLING", "Attempting to start weight polling", {
      isConnected: isConnected,
      deviceId: device?.id,
      deviceName: device?.name,
      isScreenFocused: isScreenFocused,
    })

    if (!isConnected || !device?.id || !isScreenFocused) {
      console.log("WEIGHT_POLLING", "Cannot start weight polling - not connected, no device ID, or screen not focused")
      return
    }

    console.log("WEIGHT_POLLING", "Starting high-frequency weight polling", {
      deviceId: device.id,
      deviceName: device.name,
      pollingInterval: WEIGHT_POLLING_INTERVAL,
    })

    setIsPollingWeights(true)

    weightPollingIntervalRef.current = setInterval(async () => {
      if (!isMountedRef.current || !isConnected || !isScreenFocused) {
        return
      }

      console.log("WEIGHT_POLLING", "Starting weight update", {
        deviceId: device.id,
        timestamp: Date.now(),
      })

      try {
        // Read only GVW and GCW data with timeout to prevent hanging
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Weight read timeout')), BLE_TIMEOUT) // 5 second timeout for weight data
        })
        
        const readPromise = BleManager.readWeightDataOnly(device.id)
        const weightData = await Promise.race([readPromise, timeoutPromise])

        if (!isMountedRef.current) return

        console.log("WEIGHT_POLLING", "Weight update completed", {
          deviceId: device.id,
          gvw: (weightData as any)?.gvw,
          gcw: (weightData as any)?.gcw,
          axleGroupsCount: (weightData as any)?.axleGroups?.length || 0,
        })

        setCurrentWeights(weightData as { gvw: number; gcw?: number; axleGroups: AxleGroup[] } | null)
      } catch (error) {
        console.warn("WEIGHT_POLLING", "Weight polling failed", {
          deviceId: device.id,
          error: error instanceof Error ? error.message : String(error),
        })
        
        // Only stop polling on connection errors, not on timeouts
        const isConnectionError = error instanceof Error && 
          (error.message.includes('not connected') || 
           error.message.includes('disconnected') ||
           error.message.includes('device not found'))
        
        if (isConnectionError) {
          console.log("WEIGHT_POLLING", "Stopping weight polling due to connection error")
          if (weightPollingIntervalRef.current) {
            clearInterval(weightPollingIntervalRef.current)
            weightPollingIntervalRef.current = null
            setIsPollingWeights(false)
          }
        } else {
          console.log("WEIGHT_POLLING", "Continuing weight polling despite timeout/error")
        }
      }
    }, WEIGHT_POLLING_INTERVAL)
    
    console.log("WEIGHT_POLLING", "Weight polling interval created successfully", {
      deviceId: device.id,
      intervalId: weightPollingIntervalRef.current,
      pollingInterval: WEIGHT_POLLING_INTERVAL,
    })
  }, [isConnected, device?.id, device?.name, isScreenFocused, WEIGHT_POLLING_INTERVAL, BLE_TIMEOUT])

  // Polling logic for linked assets and weight data
  useEffect(() => {
    isMountedRef.current = true

    // Lazy loading function for additional device data
    const lazyLoadDeviceData = async () => {
      if (!isConnected || !device?.id) {
        // If not connected yet, keep loading states true
        return
      }
      
      // If we've already loaded initial data, don't reload
      if (hasLoadedInitialData) {
        return
      }

      console.log("LAZY_LOAD", "Starting lazy load of additional device data", {
        deviceId: device.id,
        deviceName: device.name,
      })

      try {
        // Loading states are already true from initialization
        
        // Load linked assets from integrator service
        try {
          console.log("LAZY_LOAD", "Loading linked assets from integrator service")
          const linkedAssetsData = await BleManager.readLinkedAssetsOnly(device.id)
          
          if (isMountedRef.current) {
            setLinkedAssets(linkedAssetsData || [])
            setIsLoadingLinkedAssets(false)
            console.log("LAZY_LOAD", "Linked assets loaded successfully", {
              count: linkedAssetsData?.length || 0
            })
          }
        } catch (error) {
          console.warn("LAZY_LOAD", "Failed to load linked assets", error)
          if (isMountedRef.current) {
            setIsLoadingLinkedAssets(false)
          }
        }

        // Load additional weight data (this will be used for polling later)
        try {
          console.log("LAZY_LOAD", "Loading additional weight data")
          const weightData = await BleManager.readWeightDataOnly(device.id)
          
          if (isMountedRef.current) {
            setCurrentWeights(weightData)
            setIsLoadingWeightData(false)
            console.log("LAZY_LOAD", "Weight data loaded successfully")
          }
        } catch (error) {
          console.warn("LAZY_LOAD", "Failed to load weight data", error)
          if (isMountedRef.current) {
            setIsLoadingWeightData(false)
          }
        }

        // Mark initial data as loaded and start polling
        if (isMountedRef.current) {
          setHasLoadedInitialData(true)
          
          // Now start polling for real-time updates with a slight delay between them
          console.log("LAZY_LOAD", "Starting polling for real-time updates", {
            deviceId: device.id,
            isMounted: isMountedRef.current,
            isConnected: isConnected,
          })
          
          await startWeightPolling()
          await startLinkedAssetsPolling()

          console.log("LAZY_LOAD", "Polling started successfully", {
            deviceId: device.id,
            isPollingLinkedAssets: true,
            isPollingWeights: true,
          })
        }

      } catch (error) {
        console.error("LAZY_LOAD", "Error during lazy loading", error)
        if (isMountedRef.current) {
          setIsLoadingWeightData(false)
          setIsLoadingLinkedAssets(false)
        }
      }
    }

    if (isConnected) {
      // Start lazy loading of additional data after connection is established
      console.log("USEEFFECT", "Device connected - starting lazy load", {
        deviceId: device?.id,
        deviceName: device?.name,
        hasLoadedInitialData: hasLoadedInitialData,
        isConnected: isConnected,
      })
      lazyLoadDeviceData()
    } else {
      console.log("USEEFFECT", "Device not connected - skipping lazy load", {
        deviceId: device?.id,
        deviceName: device?.name,
        isConnected: isConnected,
      })
    }

    return () => {
      isMountedRef.current = false
      setIsPollingLinkedAssets(false)
      setIsPollingWeights(false)

      console.log("POLLING_CLEANUP", "Cleanup - stopping polling", {
        deviceId: device?.id,
        deviceName: device?.name,
      })

      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current)
        pollingIntervalRef.current = null
      }

      if (weightPollingIntervalRef.current) {
        clearInterval(weightPollingIntervalRef.current)
        weightPollingIntervalRef.current = null
      }

      // Note: Don't clear reconnection state here as this cleanup can be triggered by focus changes
      // The reconnection state should only be cleared on actual unmount or successful connection
    }
  }, [isConnected, device?.id, device?.name, isScreenFocused, startWeightPolling, startLinkedAssetsPolling])

  // Separate effect for clearing reconnection state only on actual unmount
  useEffect(() => {
    return () => {
      // Clear reconnection state only when component actually unmounts
      clearReconnecting()
    }
  }, [clearReconnecting])

  // Handle focus state changes for existing polling intervals
  useEffect(() => {
    if (!isScreenFocused) {
      // Pause polling when screen loses focus
      console.log("FOCUS_POLLING", "Screen lost focus - pausing polling", {
        deviceId: device?.id,
        wasPollingLinkedAssets: isPollingLinkedAssets,
        wasPollingWeights: isPollingWeights,
      })
      
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current)
        pollingIntervalRef.current = null
        setIsPollingLinkedAssets(false)
      }
      
      if (weightPollingIntervalRef.current) {
        clearInterval(weightPollingIntervalRef.current)
        weightPollingIntervalRef.current = null
        setIsPollingWeights(false)
      }
    } else if (isScreenFocused && isConnected && device?.id && hasLoadedInitialData) {
      // Resume polling when screen gains focus
      console.log("FOCUS_POLLING", "Screen gained focus - restarting polling directly", {
        deviceId: device?.id,
        isConnected,
        hasLoadedInitialData,
      })
      
      // Restart weight polling if not already running
      if (!weightPollingIntervalRef.current) {
        console.log("FOCUS_POLLING", "Restarting weight polling")
        startWeightPolling()
      }
      
      // Restart linked assets polling if not already running
      if (!pollingIntervalRef.current) {
        console.log("FOCUS_POLLING", "Restarting linked assets polling")
        startLinkedAssetsPolling()
      }
    }
  }, [isScreenFocused, isConnected, device?.id, hasLoadedInitialData, isPollingLinkedAssets, isPollingWeights, startWeightPolling, startLinkedAssetsPolling])

  // Prefer connected data, fallback to initial device
  const displayDevice = device || initialDevice
  const displayName = displayDevice.name || "Unknown"
  
  // Ensure supportsFsk is preserved from initialDevice if not present in device
  const deviceWithFskSupport = {
    ...displayDevice,
    supportsFsk: displayDevice.supportsFsk ?? initialDevice.supportsFsk
  }
  
  // Use polled weight data if available, otherwise fall back to deviceDetails or initial device
  const displayGcw = currentWeights?.gcw ?? deviceDetails?.gcw ?? displayDevice.gcw
  const displayGvw = currentWeights?.gvw ?? deviceDetails?.gvw ?? displayDevice.gvw
  
  // Merge axle groups with latest weight data from polling
  const mergeAxleGroupWeights = (baseAxleGroups: AxleGroup[], weightAxleGroups?: AxleGroup[]) => {
    if (!weightAxleGroups || weightAxleGroups.length === 0) {
      return baseAxleGroups
    }
    
    // Create a map of weight data by axle position (index + 1)
    const weightMap = new Map<number, number>()
    weightAxleGroups.forEach((axle, index) => {
      weightMap.set(index + 1, axle.weight)
    })
    
    // Update base axle groups with latest weight data
    return baseAxleGroups.map((axle, index) => ({
      ...axle,
      weight: weightMap.get(index + 1) ?? axle.weight
    }))
  }
  
  const baseAxleGroups = deviceDetails?.axleGroups?.length ? deviceDetails.axleGroups : displayDevice.axleGroups
  const displayAxleGroups = mergeAxleGroupWeights(baseAxleGroups, currentWeights?.axleGroups)

  // Utility: color for weight value
  const getWeightStatusColor = (weight: number) => {
    if (weight === 0) return "#6A7283"
    if (weight > 0) return "#1D4185"
    return "#FF4444"
  }

  // Is the device currently online?
  const isOnline = displayDevice.isOnline !== false

  // Navigation handlers for dropdown menu actions
  const handleConfigureSensors = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.sensorSetupRead) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("sensorSetupRead"))
      return
    }
    navigation.navigate("SensorSetup", { device: displayDevice })
  }

  const handleSetupDevice = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.sensorSetupRead) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("sensorSetupRead"))
      return
    }
    navigation.navigate("SensorSetup", { device: displayDevice })
  }

  const handleCalibrate = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.calibrationRead) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("calibrationRead"))
      return
    }
    navigation.navigate("Calibration", { device: displayDevice })
  }

  const handleDeviceSettings = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.preferencesRead) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("preferencesRead"))
      return
    }
    navigation.navigate("Settings", { device: displayDevice })
  }

  const handleSystemInfo = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.configurationProfilesRead) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("configurationProfilesRead"))
      return
    }
    navigation.navigate("SystemInfo", { device: displayDevice })
  }

  const handleRegistrationScreen = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.deviceRegistration && !permissions.deviceUnregister) {
      showCustomAlert("Permission Denied", "You do not have permission to access device registration. Please contact your administrator.")
      return
    }
    navigation.navigate("DeviceRegistration", { device: displayDevice })
  }

  const handleLinkedVehicles = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.linkedAssetsRead) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("linkedAssetsRead"))
      return
    }
    navigation.navigate("LinkedVehicles", { device: displayDevice })
  }

  // Open the dropdown menu below the hamburger button
  const openDropdownMenu = () => {
    if (menuButtonRef.current) {
      menuButtonRef.current?.measureInWindow((x: number, y: number, width: number, height: number) => {
        const windowWidth = Dimensions.get("window").width
        let left = x
        if (x + DROPDOWN_MENU_WIDTH > windowWidth) {
          left = windowWidth - DROPDOWN_MENU_WIDTH - 8 // 8px margin from right
        }
        setDropdownPosition({ top: y + height, left: Math.max(0, left) })
        setShowDropdownMenu(true)
      })
    } else {
      setShowDropdownMenu(true)
    }
  }

  // Handle menu button press when disabled
  const handleMenuButtonPress = () => {
    if (isInitialLoading || !hasLoadedInitialData) {
      displayToast("Menu disabled, please wait while we connect to the device")
    } else {
      openDropdownMenu()
    }
  }

  // Show loading screen while establishing initial connection and loading data
  // REMOVED: Full screen loading - now shows device card with loading overlay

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
      {/* Reconnection indicator positioned above the device card */}
      <ReconnectionIndicator />

      {/* Main device card with header and axle weights */}
      <View style={[
        styles.deviceCard, 
        !isOnline && styles.deviceCardOffline
      ]}>
        {/* Device header with asset info and hamburger menu */}
        <View style={[styles.deviceHeader, !isOnline && styles.deviceHeaderOffline]}>
          <View style={styles.deviceHeaderContent}>
            <View style={styles.deviceHeaderLeft}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Asset ID:</Text>
                <Text style={styles.infoValue}>
                  {(() => {
                    // Pattern to match MAC address-like formats (partial or full)
                    const macAddressPattern = /([0-9A-Fa-f]{2}[:-]){2,5}([0-9A-Fa-f]{2})/;
                    const friendlyName = displayDevice.friendlyName;
                    
                    // If friendlyName exists and contains MAC address pattern, use serialNumber instead
                    if (friendlyName && macAddressPattern.test(friendlyName)) {
                      return displayDevice.serialNumber || "Loading...";
                    }
                    
                    return friendlyName || displayDevice.serialNumber || "Loading...";
                  })()}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Device:</Text>
                <Text style={styles.infoValue}>{deviceWithFskSupport.supportsFsk ? "iWeigh FSK" : "iWeigh"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Asset Type:</Text>
                <Text style={styles.infoValue}>
                  {!deviceDetails ? "Loading..." : (displayDevice.isConfigured && displayDevice.scaleType ? displayDevice.scaleType.toUpperCase() : "UNCONFIGURED")}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Registration:</Text>
                <Text style={styles.infoValue}>
                  {registrationStatus.isChecking ? "Loading..." : 
                   registrationStatus.isRegistered === true ? "REGISTERED" : 
                   registrationStatus.isRegistered === false ? "UNREGISTERED" : 
                   "Loading..."}
                </Text>
              </View>
              {deviceDetails ? (
                <>
                  {displayDevice.weightBroadcastEnabled === false ? (
                    <View style={[styles.infoRow, { alignItems: 'flex-start' }]}>
                      <View style={[styles.statusBadge, styles.unconfiguredBadge, { marginTop: 8 }]}>
                        <Text style={styles.statusBadgeText}>WEIGHT BROADCAST DISABLED</Text>
                      </View>
                    </View>
                  ) : (
                    <>
                      {displayGcw !== undefined && displayGcw !== null && (
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>GCW:</Text>
                          <Text style={styles.infoValueLarge}>
                            {isLoadingWeightData ? (
                              <Text style={styles.infoValueLarge}>Loading...</Text>
                            ) : !displayDevice.isConfigured ? (
                              <Text style={styles.infoValueLarge}>UNCONFIGURED</Text>
                            ) : (
                              <>
                                {formatWeight(displayGcw, { showUnit: true })}
                                {isPollingWeights && (
                                  <Text style={{ fontSize: 10, color: "#41851d", marginLeft: 4 }}>●</Text>
                                )}
                              </>
                            )}
                          </Text>
                        </View>
                      )}
                      {displayGvw !== undefined && (
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>GVW:</Text>
                          <Text style={styles.infoValueLarge}>
                            {isLoadingWeightData ? (
                              <Text style={styles.infoValueLarge}>Loading...</Text>
                            ) : !displayDevice.isConfigured ? (
                              <Text style={styles.infoValueLarge}>UNCONFIGURED</Text>
                            ) : (
                              <>
                                {formatWeight(displayGvw, { showUnit: true })}
                                {isPollingWeights && (
                                  <Text style={{ fontSize: 10, color: "#41851d", marginLeft: 4 }}>●</Text>
                                )}
                              </>
                            )}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>GCW:</Text>
                    <Text style={styles.infoValueLarge}>Loading...</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>GVW:</Text>
                    <Text style={styles.infoValueLarge}>Loading...</Text>
                  </View>
                </>
              )}
            </View>
            <View style={styles.deviceHeaderRight}>
              <TouchableOpacity
                ref={menuButtonRef}
                style={styles.menuButton}
                onPress={handleMenuButtonPress}
              >
                <View style={styles.menuButtonContainer}>
                  <Text style={styles.menuIcon}>☰</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {(isInitialLoading || (connectionState === "connected" && !hasLoadedInitialData)) && (
          <View style={{
            width: '100%',
            paddingHorizontal: 0,
            paddingVertical: 0,
            backgroundColor: 'transparent'
          }}>
            <Progress.Bar
              indeterminate={true}
              width={null}
              style={{ width: '100%' }}
              color="#1D4185"
              unfilledColor="#E5E7EB"
              height={3}
              borderWidth={0}
              borderRadius={0}
              animationConfig={{ duration: 1000 }}
            />
          </View>
        )}

        {/* Axle weights section - show during connecting, hide during data reading, show when data is available */}
        {connectionState !== "connected" && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>
            <View style={styles.axleWeightsList}>
              <AxleWeightItem
                name={connectionState === "connecting" ? "Connecting..." : "Not connected"}
                value="-"
                styles={styles}
              />
            </View>
          </>
        )}

        {connectionState === "connected" && hasLoadedInitialData && deviceDetails && deviceDetails.weightBroadcast !== false && displayAxleGroups && displayAxleGroups.length > 0 && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>

            <View style={styles.axleWeightsList}>
              {(() => {
                const configuredAxleGroups = displayAxleGroups.filter(
                  (axleGroup: any) =>
                    axleGroup.name &&
                    axleGroup.name.trim() &&
                    !axleGroup.name.match(/^Axle \d+$/i) &&
                    !axleGroup.name.match(/^axle #\d*$/i),
                )
                if (configuredAxleGroups.length === 0) {
                  return (
                    <AxleWeightItem
                      name="No configured axles"
                      value={formatWeight(0, { showUnit: true })}
                      styles={styles}
                    />
                  )
                }
                return configuredAxleGroups.map((axleGroup: any, index: number) => {
                  // Try to convert device value to display name using AxleGroupsService
                  let axleName = `Axle ${index + 1}` // fallback
                  
                  if (axleGroup.name?.trim()) {
                    // First try to get display name from AxleGroupsService
                    const displayName = AxleGroupsService.getDisplayForValue(axleGroup.name.trim())
                    if (displayName) {
                      axleName = displayName
                    } else {
                      // Fall back to capitalizing the existing name
                      axleName = axleGroup.name.charAt(0).toUpperCase() + axleGroup.name.slice(1)
                    }
                  }
                  
                  return (
                    <AxleWeightItem
                      key={`${displayDevice.id}-axle-${index}`}
                      name={axleName}
                      value={formatWeight(axleGroup.weight, { showUnit: true })}
                      valueColor={getWeightStatusColor(axleGroup.weight)}
                      styles={styles}
                    />
                  )
                })
              })()}
            </View>
          </>
        )}

        {connectionState === "connected" && hasLoadedInitialData && linkedAssets && linkedAssets.length > 0 && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Linked Assets</Text>
            </View>
            <View style={styles.axleWeightsList}>
              {linkedAssets.map((asset: any) => (
                <LinkedAssetItem key={`linked-${asset.vehicleIndex}`} asset={asset} formatWeight={formatWeight} />
              ))}
            </View>
          </>
        )}

        {/* Dropdown menu for device actions - disabled during loading */}
        <DropdownMenu
          visible={showDropdownMenu && hasLoadedInitialData}
          onRequestClose={() => setShowDropdownMenu(false)}
          overlayStyle={styles.modalOverlay}
          menuStyle={[
            styles.dropdownMenu,
            dropdownPosition && {
              position: "absolute",
              top: dropdownPosition.top,
              left: dropdownPosition.left,
            },
          ]}
        >
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleConfigureSensors : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Configure Sensors</Text>
          </TouchableOpacity>
          {displayDevice.scaleType === "truck" && (
            <TouchableOpacity 
              style={styles.dropdownItem} 
              onPress={hasLoadedInitialData ? handleLinkedVehicles : undefined}
              disabled={!hasLoadedInitialData}
            >
              <Text style={styles.dropdownItemText}>Linked Vehicles</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleCalibrate : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Calibrate Weights</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleDeviceSettings : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Device Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleSystemInfo : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>System Information</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleRegistrationScreen : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Device Registration</Text>
          </TouchableOpacity>
        </DropdownMenu>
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

export default DeviceDetailsScreen
