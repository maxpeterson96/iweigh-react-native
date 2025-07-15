import { IWeighDevice } from "./Device";

export type CalibrationType = "heavy" | "empty" | null;
export type ConnectionState = "disconnected" | "connecting" | "connected" | "failed";

export interface AxleGroupCalibration {
  groupNumber: number;
  name: string;
  heavyWeight: number;
  emptyWeight: number;
  isCalibrating: boolean;
  isConfigured: boolean;
}

export interface LinkedVehicle {
  serialNumber: string;
  slot: number;
  isConnected: boolean;
  device?: IWeighDevice;
}

// Moved from SystemInfoScreen.tsx
export interface SensorInfo {
  groupNumber: number;
  name: string;
  sensors: string[];
  sensorBitfield: number;
}