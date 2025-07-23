export interface SensorSetupData {
  deviceType: "truck" | "trailer" | "tractor";
  vin: string;
  assetId: string;
  axleGroups: AxleGroupConfig[];
  fskEnabled?: boolean;
}

export interface AxleGroupConfig {
  groupNumber: number;
  name: string;
  sensors: SensorType[];
  sensorBitfield: number;
}

export type SensorType =
  | "all"
  | "air-port-1"
  | "air-port-2"
  | "air-port-3"
  | "mechanical-port-1"
  | "mechanical-port-2"
  | "mechanical-port-3"
  | "mechanical-port-4";

export interface SensorOption {
  id: SensorType;
  label: string;
  bitfield: number;
}

export interface ApiPort {
  bitfield: number;
  port_type: string;
}

export interface ApiPortsResponse {
  date_time: string;
  device_id: string;
  firmware_id: string;
  id: string;
  ports: ApiPort[];
}

export const SENSOR_OPTIONS: SensorOption[] = [
  { id: "all", label: "All", bitfield: 0x7f }, // All sensors (0x01 + 0x02 + 0x04 + 0x08 + 0x10 + 0x20 + 0x40)
  { id: "air-port-1", label: "Air Sensor #1", bitfield: 0x01 },
  { id: "air-port-2", label: "Air Sensor #2", bitfield: 0x02 },
  { id: "air-port-3", label: "Air Sensor #3", bitfield: 0x04 },
  { id: "mechanical-port-1", label: "Mechanical Sensor #1", bitfield: 0x08 },
  { id: "mechanical-port-2", label: "Mechanical Sensor #2", bitfield: 0x10 },
  { id: "mechanical-port-3", label: "Mechanical Sensor #3", bitfield: 0x20 },
  { id: "mechanical-port-4", label: "Mechanical Sensor #4", bitfield: 0x40 },
];

export const AXLE_GROUP_NAMES = ["Steer", "Lift", "Pusher", "Drive", "Tag"];
