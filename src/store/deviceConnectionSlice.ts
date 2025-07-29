import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit'
import { BleManager } from '../services/BleManager'
import type { DeviceDetails, IWeighDevice } from '../types/Device'

// Connection states
export type ConnectionState = "disconnected" | "connecting" | "connected" | "failed" | "reconnecting"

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
      dispatch(setConnectionMessage("Reading device information from GATT..."))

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
  async (_, { getState }) => {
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
      })
  },
})

export const {
  setConnectionMessage,
  setConnectionState,
  setOwnership,
  clearConnection,
  clearError,
} = deviceConnectionSlice.actions

export default deviceConnectionSlice.reducer
