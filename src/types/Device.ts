// Consolidate all device-related interfaces here

/**
 * IWeighDevice - Unified device interface used across the app
 * 
 * Data Source Usage:
 * - ScanScreen: Populates this from advertisement data for device discovery and real-time display
 * - DeviceDetailsScreen: Populates this from GATT characteristics for accurate configuration data
 * - Other screens: Use GATT reads as needed, with this as the interface
 * 
 * Note: The same interface is used for both advertisement and GATT data sources,
 * but the data source varies by screen context.
 */
export interface IWeighDevice {
  id: string;
  name: string;
  serialNumber: string;
  scaleType: string;
  rssi: number;
  isConfigured: boolean;
  gvw: number;
  gcw?: number;
  friendlyName?: string;
  vin?: string;
  axleGroups?: AxleGroup[];
  lastSeen?: number;
  isOnline?: boolean;
  weightBroadcastEnabled?: boolean;
  weightUnits?: "kg" | "lb";
  isFskEnabled?: boolean;
  fskCurrentlyConnected?: number;
  trailerConnected?: boolean;
  linkedDevices?: string[];
  supportsFsk?: boolean;
  deviceType?: "iWeigh" | "QuickWeigh";
}

export interface AxleGroup {
  name: string;
  weight: number;
  weightQuality: number;
  fskRank?: number;
}

export interface LinkedAsset {
  vehicleIndex: number;
  vin?: string;
  serialNumber?: string;
  friendlyName?: string;
  gvw: number;
  axleGroups: AxleGroup[];
}

/**
 * DeviceDetails - Detailed device information interface
 * 
 * Data Source: ALWAYS populated from GATT characteristics only
 * Used by: DeviceDetailsScreen and other screens requiring detailed device configuration
 * 
 * This interface is specifically for GATT-sourced data and should never be populated
 * from advertisement data.
 */
export interface DeviceDetails {
  firmwareVersion: string;
  vin: string;
  gvw: number;
  gcw: number;
  scaleStatus: number;
  sequenceNumber: number;
  uptime: number;
  weightBroadcast: boolean;
  axleGroups: AxleGroup[];
  linkedDevices: string[];
  linkedAssets?: LinkedAsset[];
  isFskEnabled?: boolean;
  fskCurrentlyConnected?: number;
  datastreamEnabled?: boolean;
  datastreamMode?: number;
  zeroNetPayloadGvWeight?: number;
  weightUnits?: "kg" | "lb";
}

export interface DeviceSettings {
  assetId: string;
  weightBroadcast: boolean;
  j1939Baudrate: "auto" | "250kbps" | "500kbps";
  weightUnits?: "kg" | "lb";
  fskEnabled?: boolean;
  datastreamEnabled?: boolean;
  datastreamMode?: "RES10" | "RES20" | "OBM10" | "OBM20";
}

export interface FaultData {
  code: number;
  lowAdcData: number;
  highAdcData: number;
  sensorErrorData: number;
}

export interface J1939Data {
  engineRpm: number;
  odometer: number;
  parkingBrake: number;
  velocity: number;
  coolantTemp: number;
  dcData: number;
}

export interface DiagnosticData {
  serialNumber: string;
  firmwareVersion: string;
  signalStrength: number;
  vin: string;
  axleGroups: AxleGroupDiagnostic[];
}

export interface AxleGroupDiagnostic {
  groupNumber: number;
  name: string;
  weight: number;
  ratio: number;
  offset: number;
  configuredSensors: SensorDiagnostic[];
  fskRank?: number;
}

export interface SensorDiagnostic {
  sensorNumber: number;
  sensorType: string;
  currentAdc: number;
  heavyCal: number;
  emptyCal: number;
  heavyAdc: number;
  emptyAdc: number;
  ratio: number;
  offset: number;
}
