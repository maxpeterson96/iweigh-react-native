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
  // FSK-related fields
  fskLinkedVehicles?: Array<{
    serialNumber: string;
    rank: string;
    weights: Array<{ name: string; weight: number; rank: number }>;
    isGhost: boolean;
  }>;
  packetPriority?: number;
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

export interface SensorDiagnostics {
  sensorNumber: number;
  currentAdc: number;
  heavyCalWeight: number;
  emptyCalWeight: number;
  heavyAdc: number;
  emptyAdc: number;
  ratio: number;
  offset: number;
}

export interface AxleGroupDiagnostics {
  groupNumber: number;
  name: string;
  weight: number;
  ratio: number;
  offset: number;
  enabledSensors: number[];
  sensors: SensorDiagnostics[];
}

export interface DeviceDiagnostics {
  serialNumber: string;
  firmwareVersion: string;
  signalStrength: number; // RSSI in dBm
  vin: string;
  axleGroups: AxleGroupDiagnostics[];
}
