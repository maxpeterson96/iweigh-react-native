import { useEffect, useCallback, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigation } from '@react-navigation/native'
import { Alert } from 'react-native'
import type { RootState, AppDispatch } from '../store/store'
import type { IWeighDevice } from '../types/Device'
import {
  connectAndReadDevice,
  refreshDeviceData,
  disconnectDevice,
  setOwnership,
  clearConnection,
  clearError,
  startAutoReconnect,
  handleUnexpectedDisconnection,
  ConnectionState,
} from '../store/deviceConnectionSlice'

export interface UseDeviceConnectionOptions {
  isOwner?: boolean // Whether this component owns the connection
  autoConnect?: boolean // Whether to connect automatically on mount
  autoDisconnect?: boolean // Whether to disconnect on unmount (only for owners)
}

export interface UseDeviceConnectionReturn {
  // State
  device: IWeighDevice | null
  deviceDetails: any | null
  connectionState: ConnectionState
  connectionMessage: string
  error: string | null
  isInitialLoading: boolean
  isOwner: boolean
  lastUpdated: number
  
  // Actions
  connect: (device: IWeighDevice) => Promise<void>
  refresh: () => Promise<void>
  disconnect: () => Promise<void>
  clearConnectionError: () => void
  triggerAutoReconnect: () => Promise<void>
  handleUnexpectedDisconnection: () => void
  
  // Status helpers
  isConnected: boolean
  isConnecting: boolean
  isDisconnected: boolean
  isFailed: boolean
}

export const useDeviceConnection = (
  initialDevice?: IWeighDevice,
  options: UseDeviceConnectionOptions = {}
): UseDeviceConnectionReturn => {
  const dispatch = useDispatch<AppDispatch>()
  const navigation = useNavigation()
  const isMountedRef = useRef(true)
  
  const {
    isOwner = false,
    autoConnect = false,
    autoDisconnect = false,
  } = options

  // Select state from Redux store
  const deviceConnectionState = useSelector((state: RootState) => state.deviceConnection)
  const {
    device,
    deviceDetails,
    connectionState,
    connectionMessage,
    error,
    isInitialLoading,
    isOwner: storeIsOwner,
    lastUpdated,
  } = deviceConnectionState

  // Set ownership on mount
  useEffect(() => {
    if (isOwner) {
      dispatch(setOwnership(true))
    }
    
    return () => {
      isMountedRef.current = false
      
      // Only disconnect if this component owns the connection
      if (isOwner && autoDisconnect) {
        dispatch(disconnectDevice())
      } else if (isOwner) {
        // Clear ownership but keep connection for other components
        dispatch(setOwnership(false))
      }
    }
  }, [dispatch, isOwner, autoDisconnect])

  // Auto-connect on mount if specified
  useEffect(() => {
    if (autoConnect && initialDevice && connectionState === "disconnected") {
      connect(initialDevice)
    }
  }, [autoConnect, initialDevice])

  // Connection actions
  const connect = useCallback(async (deviceToConnect: IWeighDevice) => {
    if (!isMountedRef.current) return

    try {
      const result = await dispatch(connectAndReadDevice({ 
        device: deviceToConnect, 
        isOwner 
      })).unwrap()
      
      console.log(`Successfully connected to device: ${result.device.name}`)
    } catch (error) {
      if (!isMountedRef.current) return
      
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      const isConnectionError = errorMessage.includes("not connected") || errorMessage.includes("disconnected")
      
      Alert.alert(
        isConnectionError ? "Connection Failed" : "Reading Failed",
        isConnectionError 
          ? `Failed to connect to ${deviceToConnect.name || "device"}. Please try again.`
          : `Failed to read device data from ${deviceToConnect.name || "device"}. ${errorMessage}`,
        [
          {
            text: "OK",
            onPress: () => {
              if (isMountedRef.current && isOwner) {
                navigation.goBack()
              }
            }
          }
        ]
      )
    }
  }, [dispatch, isOwner, navigation])

  const refresh = useCallback(async () => {
    if (!isMountedRef.current) return

    try {
      await dispatch(refreshDeviceData()).unwrap()
      console.log('Device data refreshed successfully')
    } catch (error) {
      console.error("Refresh error:", error)
      if (isMountedRef.current) {
        Alert.alert("Refresh Error", "Failed to refresh device data")
      }
    }
  }, [dispatch])

  const disconnect = useCallback(async () => {
    if (!isMountedRef.current) return

    try {
      await dispatch(disconnectDevice()).unwrap()
      console.log('Device disconnected successfully')
    } catch (error) {
      console.error("Disconnect error:", error)
    }
  }, [dispatch])

  const clearConnectionError = useCallback(() => {
    dispatch(clearError())
  }, [dispatch])

  const triggerAutoReconnect = useCallback(async () => {
    if (!isMountedRef.current) return

    console.log('[Hook] triggerAutoReconnect called')
    try {
      const result = await dispatch(startAutoReconnect()).unwrap()
      console.log('Auto-reconnection completed successfully', result)
    } catch (error) {
      console.error("Auto-reconnection error:", error)
    }
  }, [dispatch])

  const handleUnexpectedDisconnectionAction = useCallback(() => {
    console.log('[Hook] handleUnexpectedDisconnection called')
    dispatch(handleUnexpectedDisconnection())
  }, [dispatch])

  // Status helpers
  const isConnected = connectionState === "connected"
  const isConnecting = connectionState === "connecting" || connectionState === "reconnecting"
  const isDisconnected = connectionState === "disconnected"
  const isFailed = connectionState === "failed"

  return {
    // State
    device,
    deviceDetails,
    connectionState,
    connectionMessage,
    error,
    isInitialLoading,
    isOwner: storeIsOwner,
    lastUpdated,
    
    // Actions
    connect,
    refresh,
    disconnect,
    clearConnectionError,
    triggerAutoReconnect,
    handleUnexpectedDisconnection: handleUnexpectedDisconnectionAction,
    
    // Status helpers
    isConnected,
    isConnecting,
    isDisconnected,
    isFailed,
  }
}
