export class BleConstants {
  // Main service UUID
  static readonly IWEIGH_SERVICE_UUID = "42d3982a-bdd9-4677-88cd-799746735b80"

  // Integrator service UUID and characteristics
  static readonly INTEGRATOR_SERVICE_UUID = "5f0d720a-0484-48f9-bc2e-6377781cad25"
  static readonly INTEGRATOR_VEHICLE_NUMBER_UUID = "04ea4db1-8df6-445d-8f21-39cfc13a97cf"
  static readonly INTEGRATOR_VEHICLE_COUNT_UUID = "d4da5b34-ed48-4124-a506-23c0f93f943d"
  static readonly INTEGRATOR_AXLE_GROUP_NUMBER_UUID = "a2770e2e-2aef-4a3a-88e8-5ad43c71e156"
  static readonly INTEGRATOR_AXLE_GROUP_NAME_UUID = "6f8e4cfa-69c8-4876-81c0-1986505556e3"
  static readonly INTEGRATOR_AXLE_GROUP_COUNT_UUID = "d768b7ec-bba0-4607-bdb8-701882847b11"
  static readonly INTEGRATOR_CURRENT_WEIGHT_UUID = "84c11c48-0c98-4f66-945f-ad69695d95e2"
  static readonly INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID = "4818338d-018a-4ccd-bba7-59a401a0849a"
  static readonly INTEGRATOR_VIN_UUID = "6ae8a757-6541-44f5-a087-74c6380eeb69"

  // Device info characteristics
  static readonly SERIAL_NUMBER_UUID = "cd5b1179-ad60-458b-835a-2101a356143f"
  static readonly FIRMWARE_VERSION_UUID = "cd5b1179-ad60-458b-835a-2101a3561440"
  static readonly FRIENDLY_NAME_UUID = "d98e72da-70d7-45d0-9af1-f29e8d8799c0"
  static readonly VIN_UUID = "f85ea538-d2ee-4a7d-985b-29f20a09a3b9"
  static readonly SCALE_TYPE_UUID = "f85ea538-d2ee-4a7d-985b-29f20a09c2e9"
  static readonly SCALE_STATUS_UUID = "cd5b1179-ad60-458b-835a-2101a356173f"
  static readonly SEQUENCE_NUMBER_UUID = "f8d7da4a-db6b-4e93-9095-38454fd86cd8"

  // Weight data
  static readonly GROSS_VEHICLE_WEIGHT_UUID = "dc9ded18-5f7a-45cb-83a8-2cd2831560da"
  static readonly GROSS_COMBINED_WEIGHT_UUID = "f4064607-9310-4a1f-a06d-96daae76a0a2"
  static readonly WEIGHT_BROADCAST_UUID = "f85ea538-d2ee-4a7d-985b-29f20a09a1b9"

  // Settings
  static readonly WEIGHT_UNITS_UUID = "68ccc7ce-a438-433b-84d1-a02be1ef7d7d"
  static readonly J1939_BAUDRATE_UUID = "11f4b3ca-c424-40de-a414-9f601e3e4575"

  // Calibration
  static readonly CLEAR_CALIBRATION_UUID = "cd5b1179-ad60-458b-835a-2101a356153f"
  static readonly FACTORY_RESET_UUID = "cd5b1179-ad60-458b-835a-2101a356163f"

  // FSK-specific
  static readonly FSK_ENABLED_UUID = "0188b070-a084-4f96-b0d5-8acfb8823b2a"
  static readonly FSK_CURRENTLY_CONNECTED_UUID = "cf0342fe-86f6-4af2-949d-ad0d005cd93e"
  static readonly DATASTREAM_ENABLED_UUID = "89de1767-84d5-4eac-a34d-6ef24b71d746"
  static readonly DATASTREAM_MODE_UUID = "3308d3ef-53ba-48eb-b6b3-65bf39e52642"
  static readonly ZERO_NET_PAYLOAD_GV_WEIGHT_UUID = "f70e2510-1c1a-4ce8-96f9-25cec662d975"

  // Axle group weights
  private static readonly AXLE_GROUP_WEIGHT_UUIDS = [
    "884e5aea-6a39-4bcf-9933-ee125a506aed", // 1
    "884e5aea-6a39-4bcf-9933-ee125a506aef", // 2
    "884e5aea-6a39-4bcf-9933-ee125a506af0", // 3
    "884e5aea-6a39-4bcf-9933-ee125a506af1", // 4
    "884e5aea-6a39-4bcf-9933-ee125a506af2", // 5
    "884e5aea-6a39-4bcf-9933-ee125a506af3", // 6
    "884e5aea-6a39-4bcf-9933-ee125a506af4", // 7
  ]

  // Axle group names
  private static readonly AXLE_GROUP_NAME_UUIDS = [
    "f85ea538-d2ee-4a7d-985b-29f20a09a2b9", // 1
    "f85ea538-d2ee-4a7d-985b-29f20a09a2ba", // 2
    "f85ea538-d2ee-4a7d-985b-29f20a09a2bb", // 3
    "f85ea538-d2ee-4a7d-985b-29f20a09a2bc", // 4
    "f85ea538-d2ee-4a7d-985b-29f20a09a2bd", // 5
    "f85ea538-d2ee-4a7d-985b-29f20a09a2be", // 6
    "f85ea538-d2ee-4a7d-985b-29f20a09a2bf", // 7
  ]

  // Axle group quality
  private static readonly AXLE_GROUP_QUALITY_UUIDS = [
    "884e5aea-6a39-4bcf-9933-ee125a506def", // 1
    "884e5aea-6a39-4bcf-9933-ee125a506df6", // 2
    "884e5aea-6a39-4bcf-9933-ee125a506df0", // 3
    "884e5aea-6a39-4bcf-9933-ee125a506df1", // 4
    "884e5aea-6a39-4bcf-9933-ee125a506df2", // 5
    "884e5aea-6a39-4bcf-9933-ee125a506df3", // 6
    "884e5aea-6a39-4bcf-9933-ee125a506df4", // 7
  ]

  // Axle group config (bitfield for sensors in group)
  private static readonly AXLE_GROUP_CONFIG_UUIDS = [
    "884e5aea-6a39-4bcf-9933-ee125a506ef4", // 1
    "884e5aea-6a39-4bcf-9933-ee125a506ef5", // 2
    "884e5aea-6a39-4bcf-9933-ee125a506ef6", // 3
    "884e5aea-6a39-4bcf-9933-ee125a506ef7", // 4
    "884e5aea-6a39-4bcf-9933-ee125a506ef8", // 5
    "884e5aea-6a39-4bcf-9933-ee125a506ef9", // 6
    "884e5aea-6a39-4bcf-9933-ee125a506efa", // 7
  ]

  // Axle group heavy calibration
  private static readonly AXLE_GROUP_HEAVY_CAL_UUIDS = [
    "884e5aea-6a39-4bcf-9933-ee125a506bed", // 1
    "884e5aea-6a39-4bcf-9933-ee125a506bef", // 2
    "884e5aea-6a39-4bcf-9933-ee125a506bf0", // 3
    "884e5aea-6a39-4bcf-9933-ee125a506bf1", // 4
    "884e5aea-6a39-4bcf-9933-ee125a506bf2", // 5
    "884e5aea-6a39-4bcf-9933-ee125a506bf3", // 6
    "884e5aea-6a39-4bcf-9933-ee125a506bf4", // 7
  ]

  // Axle group empty calibration
  private static readonly AXLE_GROUP_EMPTY_CAL_UUIDS = [
    "884e5aea-6a39-4bcf-9933-ee125a506ced", // 1
    "884e5aea-6a39-4bcf-9933-ee125a506cef", // 2
    "884e5aea-6a39-4bcf-9933-ee125a506cf0", // 3
    "884e5aea-6a39-4bcf-9933-ee125a506cf1", // 4
    "884e5aea-6a39-4bcf-9933-ee125a506cf2", // 5
    "884e5aea-6a39-4bcf-9933-ee125a506cf3", // 6
    "884e5aea-6a39-4bcf-9933-ee125a506cf4", // 7
  ]

  // FSK Rank for axle groups (groups 1-6)
  private static readonly FSK_RANK_UUIDS = [
    "2bb479b8-47b1-46d4-84c2-ee9605673550", // 1
    "1eb77580-6a8f-4ca9-a869-2cb5ec18dfe7", // 2
    "6a67c73a-d54e-4e3b-91f8-679706ba2da3", // 3
    "bf0c2358-c02b-4b8f-92b9-f385fbc0fc54", // 4
    "f5b8029f-12aa-404d-a593-02c8aecb4190", // 5
    "4fd772d4-7f66-458c-a610-894e2750492d", // 6
  ]

  // Linked devices (up to 5)
  private static readonly LINKED_DEVICE_UUIDS = [
    "f85ea538-d2ee-4a7d-985b-29f20a09a4b9", // 1
    "f85ea538-d2ee-4a7d-985b-29f20a09a4ba", // 2
    "f85ea538-d2ee-4a7d-985b-29f20a09a4bb", // 3
    "f85ea538-d2ee-4a7d-985b-29f20a09a4bc", // 4
    "f85ea538-d2ee-4a7d-985b-29f20a09a4bd", // 5
  ]

  // J1939 data
  static readonly TRUCK_ENGINE_RPM_UUID = "f3ae9141-e7ea-4f61-aa6c-7b258efd23c8"
  static readonly TRUCK_ODOMETER_UUID = "4d35f953-e05e-4f71-b7f6-11feb933d469"
  static readonly TRUCK_PARKING_BRAKE_UUID = "34074181-daad-48d6-a882-db5515a10d67"
  static readonly TRUCK_VELOCITY_UUID = "e590bdc1-57a5-420f-a05c-362f66bd07bd"
  static readonly TRUCK_COOLANT_TEMP_UUID = "b18add53-15e8-4fcf-8178-3b4f53c5362d"

  // Fault codes
  static readonly FAULT_CODE_UUID = "b334b3db-1ec2-44e6-aa93-226b9fac97cb"
  static readonly FAULT_DATA_LOW_ADC_UUID = "c33427bc-428d-4c55-ac81-064d39e80c52"
  static readonly FAULT_DATA_HIGH_ADC_UUID = "c33427bc-428d-4c55-ac81-064d39e80c53"
  static readonly FAULT_DATA_SENSOR_ERROR_UUID = "c33427bc-428d-4c55-ac81-064d39e80c54"

  // Current ADC values for sensors
  private static readonly CURRENT_ADC_UUIDS = [
    "19429921-a1b6-4691-b04d-43f393c5ab2b", // 1
    "19429921-a1b6-4691-b04d-43f393c5ab2c", // 2
    "19429921-a1b6-4691-b04d-43f393c5ab2d", // 3
    "19429921-a1b6-4691-b04d-43f393c5ab2f", // 4
    "19429921-a1b6-4691-b04d-43f393c5ab30", // 5
    "19429921-a1b6-4691-b04d-43f393c5ab2e", // 6
    "19429921-a1b6-4691-b04d-43f393c5ab31", // 7
  ]

  // Heavy calibration ADC values
  private static readonly HEAVY_CAL_ADC_UUIDS = [
    "884e5aea-6a39-4bcf-9933-ee125a5069ed", // 1
    "884e5aea-6a39-4bcf-9933-ee125a5069ef", // 2
    "884e5aea-6a39-4bcf-9933-ee125a5069f0", // 3
    "884e5aea-6a39-4bcf-9933-ee125a5069f1", // 4
    "884e5aea-6a39-4bcf-9933-ee125a5069f2", // 5
    "884e5aea-6a39-4bcf-9933-ee125a5069f3", // 6
    "884e5aea-6a39-4bcf-9933-ee125a5069f4", // 7
  ]

  // Empty calibration ADC values
  private static readonly EMPTY_CAL_ADC_UUIDS = [
    "0dfe72e5-471c-4956-b211-59ec6b9e188a", // 1
    "0dfe72e5-471c-4956-b211-59ec6b9e188b", // 2
    "0dfe72e5-471c-4956-b211-59ec6b9e188c", // 3
    "0dfe72e5-471c-4956-b211-59ec6b9e188d", // 4
    "0dfe72e5-471c-4956-b211-59ec6b9e188e", // 5
    "0dfe72e5-471c-4956-b211-59ec6b9e188f", // 6
    "0dfe72e5-471c-4956-b211-59ec6b9e1890", // 7
  ]

  // Calibration ratios
  private static readonly CAL_RATIO_UUIDS = [
    "d98e72da-70d7-45d0-9af1-f29e8d8796c0", // 1
    "d98e72da-70d7-45d0-9af1-f29e8d8796c1", // 2
    "d98e72da-70d7-45d0-9af1-f29e8d8796c2", // 3
    "d98e72da-70d7-45d0-9af1-f29e8d8796c3", // 4
    "d98e72da-70d7-45d0-9af1-f29e8d8796c4", // 5
    "d98e72da-70d7-45d0-9af1-f29e8d8796c5", // 6
    "d98e72da-70d7-45d0-9af1-f29e8d8796c6", // 7
  ]

  // Calibration offsets
  private static readonly CAL_OFFSET_UUIDS = [
    "d98e72da-70d7-45d0-9af1-f29e8d8797c0", // 1
    "d98e72da-70d7-45d0-9af1-f29e8d8797c1", // 2
    "d98e72da-70d7-45d0-9af1-f29e8d8797c2", // 3
    "d98e72da-70d7-45d0-9af1-f29e8d8797c3", // 4
    "d98e72da-70d7-45d0-9af1-f29e8d8797c4", // 5
    "d98e72da-70d7-45d0-9af1-f29e8d8797c5", // 6
    "d98e72da-70d7-45d0-9af1-f29e8d8797c6", // 7
  ]

  // Methods for getting UUIDs by index
  static getCurrentAdcUuid(sensorNumber: number): string {
    const index = sensorNumber - 1
    if (index >= 0 && index < this.CURRENT_ADC_UUIDS.length) {
      return this.CURRENT_ADC_UUIDS[index]
    }
    throw new Error(`Invalid sensor number: ${sensorNumber}`)
  }

  static getHeavyCalAdcUuid(sensorNumber: number): string {
    const index = sensorNumber - 1
    if (index >= 0 && index < this.HEAVY_CAL_ADC_UUIDS.length) {
      return this.HEAVY_CAL_ADC_UUIDS[index]
    }
    throw new Error(`Invalid sensor number: ${sensorNumber}`)
  }

  static getEmptyCalAdcUuid(sensorNumber: number): string {
    const index = sensorNumber - 1
    if (index >= 0 && index < this.EMPTY_CAL_ADC_UUIDS.length) {
      return this.EMPTY_CAL_ADC_UUIDS[index]
    }
    throw new Error(`Invalid sensor number: ${sensorNumber}`)
  }

  static getCalRatioUuid(sensorNumber: number): string {
    const index = sensorNumber - 1
    if (index >= 0 && index < this.CAL_RATIO_UUIDS.length) {
      return this.CAL_RATIO_UUIDS[index]
    }
    throw new Error(`Invalid sensor number: ${sensorNumber}`)
  }

  static getCalOffsetUuid(sensorNumber: number): string {
    const index = sensorNumber - 1
    if (index >= 0 && index < this.CAL_OFFSET_UUIDS.length) {
      return this.CAL_OFFSET_UUIDS[index]
    }
    throw new Error(`Invalid sensor number: ${sensorNumber}`)
  }

  static getAxleGroupWeightUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.AXLE_GROUP_WEIGHT_UUIDS.length) {
      return this.AXLE_GROUP_WEIGHT_UUIDS[index]
    }
    throw new Error(`Invalid axle group number: ${groupNumber}`)
  }

  static getAxleGroupNameUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.AXLE_GROUP_NAME_UUIDS.length) {
      return this.AXLE_GROUP_NAME_UUIDS[index]
    }
    throw new Error(`Invalid axle group number: ${groupNumber}`)
  }

  static getAxleGroupQualityUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.AXLE_GROUP_QUALITY_UUIDS.length) {
      return this.AXLE_GROUP_QUALITY_UUIDS[index]
    }
    throw new Error(`Invalid axle group number: ${groupNumber}`)
  }

  static getAxleGroupConfigUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.AXLE_GROUP_CONFIG_UUIDS.length) {
      return this.AXLE_GROUP_CONFIG_UUIDS[index]
    }
    throw new Error(`Invalid axle group number: ${groupNumber}`)
  }

  static getAxleGroupHeavyCalUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.AXLE_GROUP_HEAVY_CAL_UUIDS.length) {
      return this.AXLE_GROUP_HEAVY_CAL_UUIDS[index]
    }
    throw new Error(`Invalid axle group number: ${groupNumber}`)
  }

  static getAxleGroupEmptyCalUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.AXLE_GROUP_EMPTY_CAL_UUIDS.length) {
      return this.AXLE_GROUP_EMPTY_CAL_UUIDS[index]
    }
    throw new Error(`Invalid axle group number: ${groupNumber}`)
  }

  static getLinkedDeviceUuid(deviceNumber: number): string {
    const index = deviceNumber - 1
    if (index >= 0 && index < this.LINKED_DEVICE_UUIDS.length) {
      return this.LINKED_DEVICE_UUIDS[index]
    }
    throw new Error(`Invalid linked device number: ${deviceNumber}`)
  }

  static getFskRankUuid(groupNumber: number): string {
    const index = groupNumber - 1
    if (index >= 0 && index < this.FSK_RANK_UUIDS.length && this.FSK_RANK_UUIDS[index]) {
      return this.FSK_RANK_UUIDS[index]
    }
    throw new Error(`Invalid FSK rank group number: ${groupNumber}`)
  }

  static isFskDevice(scaleStatus: number): boolean {
    return (scaleStatus & 0x20) !== 0
  }

  static getMaxLinkedDevices(isFsk: boolean): number {
    return 5
  }
}