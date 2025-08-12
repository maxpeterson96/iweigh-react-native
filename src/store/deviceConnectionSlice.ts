import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit'
import { BleManager } from '../services/BleManager'
import type { DeviceDetails, IWeighDevice } from '../types/Device'

// Connection states
export type ConnectionState = "disconnected" | "connecting" | "connected" | "failed" | "reconnecting"

// Auto-reconnection configuration
const AUTO_RECONNECT_CONFIG = {
  maxAttempts: 5,
  baseDelay: 2000, // 2 seconds
  maxDelay: 30000, // 30 seconds
  backoffMultiplier: 1.5,
}

// Device connection state interface
export interface DeviceConnectionState {
  deviceId: string | null
  device: IWeighDevice | null
  deviceDetails: DeviceDetails | null
  connectionState: ConnectionState
  connectionMessage: string
  error: string | null
  isInitialLoading: boolean
  lastUpdated: number
  isOwner: boolean // Indicates if current screen owns the connection
  // Auto-reconnection state
  reconnectAttempts: number
  maxReconnectAttempts: number
  isAutoReconnecting: boolean
  reconnectTimeoutId: NodeJS.Timeout | null
}

// Initial state
const initialState: DeviceConnectionState = {
  deviceId: null,
  device: null,
  deviceDetails: null,
  connectionState: "disconnected",
  connectionMessage: "",
  error: null,
  isInitialLoading: false,
  lastUpdated: 0,
  isOwner: false,
  // Auto-reconnection state
  reconnectAttempts: 0,
  maxReconnectAttempts: AUTO_RECONNECT_CONFIG.maxAttempts,
  isAutoReconnecting: false,
  reconnectTimeoutId: null,
}

// Async thunk for connecting to device and reading data
export const connectAndReadDevice = createAsyncThunk(
  'deviceConnection/connectAndReadDevice',
  async (
    { device, isOwner = false }: { device: IWeighDevice; isOwner?: boolean },
    { dispatch, rejectWithValue, getState }
  ) => {
    try {
      const { deviceConnection } = getState() as { deviceConnection: DeviceConnectionState }
      
      // If already connected to this device, just return current data
      if (deviceConnection.deviceId === device.id && deviceConnection.connectionState === "connected") {
        return {
          device: deviceConnection.device!,
          deviceDetails: deviceConnection.deviceDetails!,
          isOwner,
        }
      }

      // Update connection progress
      dispatch(setConnectionMessage("Connecting to Device..."))

      // Check if already connected
      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected) {
        await BleManager.connect(device.id, (message: string, attempt: number) => {
          dispatch(setConnectionMessage(message))
        })
      }

      dispatch(setConnectionMessage("Connected successfully"))
      dispatch(setConnectionMessage("Reading device information"))

      // Read device data from GATT characteristics
      const gattData = await BleManager.readDeviceDetailsScreenData(device.id)

      // Validate essential data
      if (!gattData || (gattData.gvw === undefined && !gattData.serialNumber && !gattData.friendlyName)) {
        throw new Error("Failed to read essential device data from GATT characteristics")
      }

      // Create updated device with GATT data
      const updatedDevice: IWeighDevice = {
        id: device.id,
        rssi: device.rssi,
        isOnline: device.isOnline,
        lastSeen: device.lastSeen,
        name: gattData.friendlyName || gattData.serialNumber || "Unknown Device",
        serialNumber: gattData.serialNumber || "Unknown",
        friendlyName: gattData.friendlyName,
        vin: gattData.vin,
        scaleType: gattData.scaleType || "iWeigh",
        gvw: gattData.gvw,
        gcw: gattData.gcw,
        weightBroadcastEnabled: gattData.weightBroadcast,
        axleGroups: gattData.axleGroups,
        isConfigured: (gattData.scaleStatus && (gattData.scaleStatus & 0x04) !== 0) || false,
        supportsFsk: gattData.serialNumber?.startsWith("004") && (gattData.scaleType || "iWeigh") === "iWeigh",
      }

      const deviceDetails: DeviceDetails = {
        firmwareVersion: gattData.firmwareVersion || "",
        vin: gattData.vin || "",
        gvw: gattData.gvw,
        gcw: gattData.gcw || 0,
        scaleStatus: gattData.scaleStatus || 0,
        sequenceNumber: gattData.sequenceNumber || 0,
        uptime: 0,
        weightBroadcast: gattData.weightBroadcast || false,
        axleGroups: gattData.axleGroups,
        linkedDevices: [],
        linkedAssets: gattData.linkedAssets || [],
      }

      return {
        device: updatedDevice,
        deviceDetails,
        isOwner,
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      return rejectWithValue(errorMessage)
    }
  }
)

// Async thunk for automatic reconnection
export const startAutoReconnect = createAsyncThunk(
  'deviceConnection/startAutoReconnect',
  async (_, { dispatch, getState, rejectWithValue }) => {
    try {
      const { deviceConnection } = getState() as { deviceConnection: DeviceConnectionState }
      
      if (!deviceConnection.device || !deviceConnection.isOwner) {
        return // Only auto-reconnect if we own the connection
      }

      if (deviceConnection.isAutoReconnecting || deviceConnection.connectionState === "connected") {
        return // Already reconnecting or connected
      }

      const device = deviceConnection.device
      const maxAttempts = deviceConnection.maxReconnectAttempts
      let attempts = deviceConnection.reconnectAttempts

      console.log(`Starting auto-reconnection for device: ${device.name} (attempt ${attempts + 1}/${maxAttempts})`)

      // Mark as auto-reconnecting
      dispatch(setAutoReconnectingState(true))
      dispatch(setConnectionState("reconnecting"))

      while (attempts < maxAttempts) {
        attempts++
        dispatch(setReconnectAttempts(attempts))

        try {
          // Update connection progress with the same messages as BleManager
          const progressMessage = `Reconnecting to ${device.name}... (attempt ${attempts}/${maxAttempts})`
          console.log(`[Auto-Reconnect] ${progressMessage}`)
          dispatch(setConnectionMessage(progressMessage))

          // Check if device is already connected
          const isConnected = await BleManager.isDeviceConnected(device.id)
          if (!isConnected) {
            await BleManager.connect(device.id, (message: string, attempt: number) => {
              const fullMessage = `${message} (reconnect attempt ${attempts}/${maxAttempts})`
              console.log(`[Auto-Reconnect] BleManager progress: ${fullMessage}`)
              dispatch(setConnectionMessage(fullMessage))
            })
          }

          console.log(`[Auto-Reconnect] Reconnected successfully, reading device data...`)
          dispatch(setConnectionMessage("Reconnected successfully"))
          dispatch(setConnectionMessage("Reading device information"))

          // Read device data from GATT characteristics
          const gattData = await BleManager.readDeviceDetailsScreenData(device.id)

          // Validate essential data
          if (!gattData || (gattData.gvw === undefined && !gattData.serialNumber && !gattData.friendlyName)) {
            throw new Error("Failed to read essential device data from GATT characteristics")
          }

          // Create updated device with GATT data
          const updatedDevice: IWeighDevice = {
            id: device.id,
            rssi: device.rssi,
            isOnline: device.isOnline,
            lastSeen: device.lastSeen,
            name: gattData.friendlyName || gattData.serialNumber || "Unknown Device",
            serialNumber: gattData.serialNumber || "Unknown",
            friendlyName: gattData.friendlyName,
            vin: gattData.vin,
            scaleType: gattData.scaleType || "iWeigh",
            gvw: gattData.gvw,
            gcw: gattData.gcw,
            weightBroadcastEnabled: gattData.weightBroadcast,
            axleGroups: gattData.axleGroups,
            isConfigured: (gattData.scaleStatus && (gattData.scaleStatus & 0x04) !== 0) || false,
            supportsFsk: gattData.serialNumber?.startsWith("004") && (gattData.scaleType || "iWeigh") === "iWeigh",
          }

          const deviceDetails: DeviceDetails = {
            firmwareVersion: gattData.firmwareVersion || "",
            vin: gattData.vin || "",
            gvw: gattData.gvw,
            gcw: gattData.gcw || 0,
            scaleStatus: gattData.scaleStatus || 0,
            sequenceNumber: gattData.sequenceNumber || 0,
            uptime: 0,
            weightBroadcast: gattData.weightBroadcast || false,
            axleGroups: gattData.axleGroups,
            linkedDevices: [],
            linkedAssets: gattData.linkedAssets || [],
          }

          // Successful reconnection
          console.log(`[Auto-Reconnect] Successfully reconnected to ${device.name} after ${attempts} attempts`)
          dispatch(resetReconnectState())
          dispatch(setConnectionState("connected"))
          dispatch(setConnectionMessage("Reconnected successfully"))

          return {
            device: updatedDevice,
            deviceDetails,
            wasReconnected: true,
          }

        } catch (error) {
          console.error(`[Auto-Reconnect] Attempt ${attempts}/${maxAttempts} failed:`, error)
          
          if (attempts >= maxAttempts) {
            // All attempts failed
            console.error(`[Auto-Reconnect] All ${maxAttempts} attempts failed for device ${device.name}`)
            dispatch(setAutoReconnectingState(false))
            dispatch(setConnectionState("failed"))
            dispatch(setConnectionMessage("Auto-reconnection failed"))
            throw new Error(`Auto-reconnection failed after ${maxAttempts} attempts`)
          }

          // Calculate exponential backoff delay
          const delay = Math.min(
            AUTO_RECONNECT_CONFIG.baseDelay * Math.pow(AUTO_RECONNECT_CONFIG.backoffMultiplier, attempts - 1),
            AUTO_RECONNECT_CONFIG.maxDelay
          )

          const delayMessage = `Reconnection failed. Retrying in ${Math.round(delay / 1000)} seconds...`
          console.log(`[Auto-Reconnect] ${delayMessage}`)
          dispatch(setConnectionMessage(delayMessage))

          // Wait before next attempt
          await new Promise(resolve => setTimeout(resolve, delay))
        }
      }

      // Should not reach here, but just in case
      throw new Error("Auto-reconnection exhausted")

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Auto-reconnection failed"
      return rejectWithValue(errorMessage)
    }
  }
)

// Async thunk for refreshing device data
export const refreshDeviceData = createAsyncThunk(
  'deviceConnection/refreshDeviceData',
  async (_, { getState, rejectWithValue }) => {
    try {
      const { deviceConnection } = getState() as { deviceConnection: DeviceConnectionState }
      
      if (!deviceConnection.deviceId || deviceConnection.connectionState !== "connected") {
        throw new Error("No device connected")
      }

      // Read fresh device data from GATT characteristics
      const gattData = await BleManager.readDeviceDetailsScreenData(deviceConnection.deviceId)

      // Update device state with fresh GATT data
      const updatedDevice: IWeighDevice = {
        id: deviceConnection.device!.id,
        rssi: deviceConnection.device!.rssi,
        isOnline: deviceConnection.device!.isOnline,
        lastSeen: Date.now(),
        gvw: gattData.gvw,
        gcw: gattData.gcw,
        serialNumber: gattData.serialNumber || "Unknown",
        friendlyName: gattData.friendlyName,
        name: gattData.friendlyName || gattData.serialNumber || "Unknown Device",
        scaleType: gattData.scaleType || "iWeigh",
        vin: gattData.vin,
        weightBroadcastEnabled: gattData.weightBroadcast,
        axleGroups: gattData.axleGroups,
        isConfigured: (gattData.scaleStatus && (gattData.scaleStatus & 0x04) !== 0) || false,
        supportsFsk: gattData.serialNumber?.startsWith("004") && (gattData.scaleType || "iWeigh") === "iWeigh",
      }

      const updatedDetails: DeviceDetails = {
        firmwareVersion: gattData.firmwareVersion || deviceConnection.deviceDetails?.firmwareVersion || "",
        vin: gattData.vin || deviceConnection.deviceDetails?.vin || "",
        gvw: gattData.gvw,
        gcw: gattData.gcw || 0,
        scaleStatus: gattData.scaleStatus || 0,
        sequenceNumber: gattData.sequenceNumber || 0,
        uptime: deviceConnection.deviceDetails?.uptime || 0,
        weightBroadcast: gattData.weightBroadcast || false,
        axleGroups: gattData.axleGroups,
        linkedDevices: deviceConnection.deviceDetails?.linkedDevices || [],
        linkedAssets: gattData.linkedAssets || deviceConnection.deviceDetails?.linkedAssets || [],
      }

      return {
        device: updatedDevice,
        deviceDetails: updatedDetails,
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      return rejectWithValue(errorMessage)
    }
  }
)

// Async thunk for disconnecting device
export const disconnectDevice = createAsyncThunk(
  'deviceConnection/disconnectDevice',
  async (_, { getState, dispatch }) => {
    const { deviceConnection } = getState() as { deviceConnection: DeviceConnectionState }
    
    if (deviceConnection.deviceId) {
      try {
        BleManager.cancelDeviceOperations(deviceConnection.deviceId)
        await BleManager.disconnect(deviceConnection.deviceId)
      } catch (error) {
        console.warn(`Failed to disconnect from device:`, error)
      }
    }
  }
)

// Device connection slice
export const deviceConnectionSlice = createSlice({
  name: 'deviceConnection',
  initialState,
  reducers: {
    setConnectionMessage: (state, action: PayloadAction<string>) => {
      state.connectionMessage = action.payload
    },
    setConnectionState: (state, action: PayloadAction<ConnectionState>) => {
      state.connectionState = action.payload
    },
    setOwnership: (state, action: PayloadAction<boolean>) => {
      state.isOwner = action.payload
    },
    clearConnection: (state) => {
      state.deviceId = null
      state.device = null
      state.deviceDetails = null
      state.connectionState = "disconnected"
      state.connectionMessage = ""
      state.error = null
      state.isInitialLoading = false
      state.lastUpdated = 0
      state.isOwner = false
    },
    clearError: (state) => {
      state.error = null
    },
    // Auto-reconnection reducers
    setAutoReconnectingState: (state, action: PayloadAction<boolean>) => {
      state.isAutoReconnecting = action.payload
    },
    setReconnectAttempts: (state, action: PayloadAction<number>) => {
      state.reconnectAttempts = action.payload
    },
    setMaxReconnectAttempts: (state, action: PayloadAction<number>) => {
      state.maxReconnectAttempts = action.payload
    },
    resetReconnectState: (state) => {
      state.reconnectAttempts = 0
      state.isAutoReconnecting = false
      if (state.reconnectTimeoutId) {
        clearTimeout(state.reconnectTimeoutId)
        state.reconnectTimeoutId = null
      }
    },
    // Trigger auto-reconnection when device disconnects unexpectedly
    handleUnexpectedDisconnection: (state) => {
      if (state.isOwner && state.connectionState === "connected" && !state.isAutoReconnecting) {
        state.connectionState = "reconnecting"
        state.connectionMessage = "Device disconnected unexpectedly. Attempting to reconnect..."
        state.reconnectAttempts = 0
      }
    },
    // Stop auto-reconnection (for manual disconnections)
    stopAutoReconnect: (state) => {
      state.isAutoReconnecting = false
      state.reconnectAttempts = 0
      if (state.reconnectTimeoutId) {
        clearTimeout(state.reconnectTimeoutId)
        state.reconnectTimeoutId = null
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // Connect and read device
      .addCase(connectAndReadDevice.pending, (state) => {
        state.connectionState = "connecting"
        state.isInitialLoading = true
        state.error = null
      })
      .addCase(connectAndReadDevice.fulfilled, (state, action) => {
        state.deviceId = action.payload.device.id
        state.device = action.payload.device
        state.deviceDetails = action.payload.deviceDetails
        state.connectionState = "connected"
        state.connectionMessage = "Connected successfully"
        state.error = null
        state.isInitialLoading = false
        state.isOwner = action.payload.isOwner
        state.lastUpdated = Date.now()
      })
      .addCase(connectAndReadDevice.rejected, (state, action) => {
        state.connectionState = "failed"
        state.error = action.payload as string
        state.isInitialLoading = false
      })
      // Refresh device data
      .addCase(refreshDeviceData.pending, (state) => {
        // Don't change connection state during refresh
      })
      .addCase(refreshDeviceData.fulfilled, (state, action) => {
        state.device = action.payload.device
        state.deviceDetails = action.payload.deviceDetails
        state.lastUpdated = Date.now()
      })
      .addCase(refreshDeviceData.rejected, (state, action) => {
        state.error = action.payload as string
      })
      // Disconnect device
      .addCase(disconnectDevice.fulfilled, (state) => {
        state.deviceId = null
        state.device = null
        state.deviceDetails = null
        state.connectionState = "disconnected"
        state.connectionMessage = ""
        state.error = null
        state.isInitialLoading = false
        state.lastUpdated = 0
        state.isOwner = false
        // Reset reconnection state
        state.reconnectAttempts = 0
        state.isAutoReconnecting = false
        if (state.reconnectTimeoutId) {
          clearTimeout(state.reconnectTimeoutId)
          state.reconnectTimeoutId = null
        }
      })
      // Auto-reconnection handling
      .addCase(startAutoReconnect.pending, (state) => {
        state.connectionState = "reconnecting"
        state.isAutoReconnecting = true
        state.error = null
      })
      .addCase(startAutoReconnect.fulfilled, (state, action) => {
        if (action.payload) {
          state.device = action.payload.device
          state.deviceDetails = action.payload.deviceDetails
          state.connectionState = "connected"
          state.connectionMessage = "Reconnected successfully"
          state.lastUpdated = Date.now()
        }
        state.isAutoReconnecting = false
        state.reconnectAttempts = 0
        state.error = null
      })
      .addCase(startAutoReconnect.rejected, (state, action) => {
        state.connectionState = "failed"
        state.error = action.payload as string
        state.isAutoReconnecting = false
      })
  },
})

export const {
  setConnectionMessage,
  setConnectionState,
  setOwnership,
  clearConnection,
  clearError,
  setAutoReconnectingState,
  setReconnectAttempts,
  setMaxReconnectAttempts,
  resetReconnectState,
  handleUnexpectedDisconnection,
  stopAutoReconnect,
} = deviceConnectionSlice.actions

export default deviceConnectionSlice.reducer
