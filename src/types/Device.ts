export interface IWeighDevice {
  id: string
  name: string
  serialNumber: string
  scaleType: string
  rssi: number
  isConfigured: boolean
  gvw: number
  gcw?: number
  friendlyName?: string
  vin?: string // Add VIN property for extended advertisement data
  axleGroups?: AxleGroup[]
  lastSeen?: number // Add timestamp for offline detection
  isOnline?: boolean // Add online status
  weightBroadcastEnabled?: boolean // Add weight broadcast status
  weightUnits?: "kg" | "lb" // Add weight units
  isFskEnabled?: boolean // Add FSK enabled status
  fskCurrentlyConnected?: number // Add FSK connection count
  trailerConnected?: boolean // Add trailer connected status
  linkedDevices?: string[]
  supportsFsk?: boolean // Add property to indicate if device supports FSK
  deviceType?: "iWeigh" | "QuickWeigh" // Add device type to distinguish between the two
}

export interface AxleGroup {
  name: string
  weight: number
  weightQuality: number
  fskRank?: number // Add FSK rank for axle groups
}

export interface DeviceDetails {
  firmwareVersion: string
  vin: string
  gvw: number
  gcw: number
  scaleStatus: number
  sequenceNumber: number
  uptime: number
  weightBroadcast: boolean
  axleGroups: AxleGroup[]
  linkedDevices: string[]
  isFskEnabled?: boolean
  fskCurrentlyConnected?: number
  datastreamEnabled?: boolean
  datastreamMode?: number
  zeroNetPayloadGvWeight?: number
  weightUnits?: "kg" | "lb"
}

export interface DeviceSettings {
  assetId: string
  weightBroadcast: boolean
  j1939Baudrate: "auto" | "250kbps" | "500kbps"
  weightUnits?: "kg" | "lb"
  fskEnabled?: boolean
  datastreamEnabled?: boolean
  datastreamMode?: "RES10" | "RES20" | "OBM10" | "OBM20"
}

export interface FaultData {
  code: number
  lowAdcData: number
  highAdcData: number
  sensorErrorData: number
}

export interface J1939Data {
  engineRpm: number
  odometer: number
  parkingBrake: number
  velocity: number
  coolantTemp: number
  dcData: number // Added dcData property
}

export interface DiagnosticData {
  serialNumber: string
  firmwareVersion: string
  signalStrength: number
  vin: string
  axleGroups: AxleGroupDiagnostic[]
}

export interface AxleGroupDiagnostic {
  groupNumber: number
  name: string
  weight: number
  ratio: number
  offset: number
  configuredSensors: SensorDiagnostic[]
  fskRank?: number // Add FSK rank for diagnostic data
}

export interface SensorDiagnostic {
  sensorNumber: number
  sensorType: string
  currentAdc: number
  heavyCal: number
  emptyCal: number
  heavyAdc: number
  emptyAdc: number
  ratio: number
  offset: number
}
