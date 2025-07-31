# Logic Comparison: /dev branch vs /optimization branch

## Key Similarities (Core Logic)

### 1. **Vehicle Processing Flow**
- Both read vehicle count first
- Both iterate through vehicles using 1-based indexing (1 to vehicleCount)
- Both use `btoa(String.fromCharCode(vehicleIndex))` for vehicle selection
- Both write to `INTEGRATOR_VEHICLE_NUMBER_UUID` before reading vehicle data

**Dev branch:**
```typescript
if (vehicleCount > 0) {
  const linkedAssets: LinkedAsset[] = []
  
  for (let vIdx = 1; vIdx <= vehicleCount; vIdx++) {
    // Select vehicle index
    const selectValue = btoa(String.fromCharCode(vIdx))
    await device.writeCharacteristicWithResponseForService(
      BleConstants.INTEGRATOR_SERVICE_UUID,
      BleConstants.INTEGRATOR_VEHICLE_NUMBER_UUID,
      selectValue,
    )
```

**Optimization branch:**
```typescript
for (let vehicleIndex = 1; vehicleIndex <= vehicleCount; vehicleIndex++) {
  console.log(`CharacteristicManager: Reading data for vehicle ${vehicleIndex + 1}/${vehicleCount}`)
  try {
    const vehicleSelectBase64 = btoa(String.fromCharCode(vehicleIndex))
    
    await device.writeCharacteristicWithResponseForService(
      BleConstants.INTEGRATOR_SERVICE_UUID,
      BleConstants.INTEGRATOR_VEHICLE_NUMBER_UUID,
      vehicleSelectBase64
    )
```

### 2. **Data Reading Sequence**
- **VIN**: Read from `INTEGRATOR_VIN_UUID`, decode with `decodeBase64ToString().trim()`
- **GVW**: Read from `INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID`, decode with `decode3ByteWeight()`
- **Axle Count**: Read from `INTEGRATOR_AXLE_GROUP_COUNT_UUID`, decode with `decodeBase64ToUint8()`

**Dev branch:**
```typescript
// Read VIN for selected vehicle
const vinChar = await device.readCharacteristicForService(
  BleConstants.INTEGRATOR_SERVICE_UUID,
  BleConstants.INTEGRATOR_VIN_UUID,
)
const vin = vinChar?.value ? this.decodeBase64ToString(vinChar.value).trim() : undefined

// Read GVW for selected vehicle
const gvwChar = await device.readCharacteristicForService(
  BleConstants.INTEGRATOR_SERVICE_UUID,
  BleConstants.INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID,
)
const gvw = gvwChar?.value ? this.decode3ByteWeight(gvwChar.value) : 0
```

**Optimization branch:**
```typescript
// Read VIN
const vinChar = await device.readCharacteristicForService(
  BleConstants.INTEGRATOR_SERVICE_UUID,
  BleConstants.INTEGRATOR_VIN_UUID,
)
if (vinChar.value) {
  vin = this.decodeBase64ToString(vinChar.value).trim()
  console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} VIN decoded: "${vin}"`)
}

// Read GVW
const gvwChar = await device.readCharacteristicForService(
  BleConstants.INTEGRATOR_SERVICE_UUID,
  BleConstants.INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID,
)
if (gvwChar.value) {
  gvw = this.decode3ByteWeight(gvwChar.value)
  console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} GVW decoded: ${gvw}`)
}
```

### 3. **Axle Group Processing**
- Both iterate through axle groups using 0-based indexing (0 to axleCount-1)
- Both use `btoa(String.fromCharCode(ag))` for axle group selection
- Both write to `INTEGRATOR_AXLE_GROUP_NUMBER_UUID` before reading axle data
- **Name processing**: Identical logic for cleaning and formatting axle names
- **Weight reading**: Same characteristic UUID and decoding method
- **Default values**: Same fallbacks (0 for weights, "Axle X" for names)

**Dev branch:**
```typescript
for (let ag = 0; ag < axleCount; ag++) {
  try {
    const agSelectValue = btoa(String.fromCharCode(ag))
    await device.writeCharacteristicWithResponseForService(
      BleConstants.INTEGRATOR_SERVICE_UUID,
      BleConstants.INTEGRATOR_AXLE_GROUP_NUMBER_UUID,
      agSelectValue,
    )

    let name = `Axle ${ag + 1}`
    if (nameChar?.value) {
      const rawName = this.decodeBase64ToString(nameChar.value).trim()
      const cleanName = rawName.replace(/\d+$/, "").trim()
      if (cleanName && cleanName !== "") {
        name = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
      }
    }
    const weight = weightChar?.value ? this.decode3ByteWeight(weightChar.value) : 0

    axleGroups.push({ name, weight, weightQuality: 0 })
```

**Optimization branch:**
```typescript
for (let ag = 0; ag < axleGroupCount; ag++) {
  try {
    const axleSelectBase64 = btoa(String.fromCharCode(ag))
    
    await device.writeCharacteristicWithResponseForService(
      BleConstants.INTEGRATOR_SERVICE_UUID,
      BleConstants.INTEGRATOR_AXLE_GROUP_NUMBER_UUID,
      axleSelectBase64
    )

    let name = `Axle ${ag + 1}`
    if (nameChar?.value) {
      const rawName = this.decodeBase64ToString(nameChar.value).trim()
      const cleanName = rawName.replace(/\d+$/, "").trim()
      if (cleanName && cleanName !== "") {
        name = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
      }
    }
    
    axleGroups.push({
      name,
      weight,
      weightQuality: 0,
    })
```

### 4. **Error Handling**
- Both use try-catch blocks at vehicle and axle group levels
- Both continue processing other items when individual items fail
- Both use console.warn for error logging

**Dev branch:**
```typescript
try {
  // Vehicle processing code...
} catch (vehErr) {
  console.warn(`Failed reading linked vehicle ${vIdx}:`, vehErr)
}

// Inside axle group loop:
try {
  // Axle group processing code...
} catch (agErr) {
  console.warn(`Failed reading axle group ${ag} for vehicle ${vIdx}:`, agErr)
}
```

**Optimization branch:**
```typescript
try {
  // Vehicle processing code...
} catch (error) {
  console.warn(`Failed to read vehicle ${vehicleIndex + 1}:`, error)
}

// Inside axle group loop:
try {
  // Axle group processing code...
} catch (error) {
  console.warn(`Failed to read axle group ${ag + 1} for vehicle ${vehicleIndex + 1}:`, error)
}
```

### 5. **Data Structure**
- Both create identical `linkedAssets` array structure
- Both push vehicles with same object structure: `{vehicleIndex, vin, gvw, axleGroups}`
- Both set `weightQuality: 0` for axle groups

**Dev branch:**
```typescript
// Build linked asset
linkedAssets.push({
  vehicleIndex: vIdx,
  vin,
  gvw,
  axleGroups,
})

// At the end:
if (linkedAssets.length > 0) {
  details.linkedAssets = linkedAssets
}
```

**Optimization branch:**
```typescript
// Always add the vehicle to linked assets
linkedAssets.push({
  vehicleIndex: vehicleIndex + 1, // Convert to 1-based for UI display
  vin,
  gvw,
  axleGroups,
})

// At the end:
return linkedAssets
```

## Key Differences (Implementation Details)

### 1. **Method Structure**
- **Dev branch**: Inline code within larger method
- **Optimization branch**: Extracted to separate `readLinkedAssets()` method

**Dev branch:**
```typescript
// Inside larger method
if (vehicleCount > 0) {
  const linkedAssets: LinkedAsset[] = []
  // ... processing logic inline ...
  if (linkedAssets.length > 0) {
    details.linkedAssets = linkedAssets
  }
}
```

**Optimization branch:**
```typescript
private async readLinkedAssets(device: Device): Promise<import("../../types/Device").LinkedAsset[]> {
  const linkedAssets: import("../../types/Device").LinkedAsset[] = []
  // ... processing logic ...
  return linkedAssets
}
```

### 2. **Logging Level**
- **Dev branch**: Minimal logging (only error warnings)
- **Optimization branch**: Extensive debug logging at every step

**Dev branch:**
```typescript
// Only error logging
console.warn(`Failed reading linked vehicle ${vIdx}:`, vehErr)
console.warn(`Failed reading axle group ${ag} for vehicle ${vIdx}:`, agErr)
console.warn("Failed to read linked asset information:", linkErr)
```

**Optimization branch:**
```typescript
// Extensive debug logging
console.log("CharacteristicManager: Starting to read linked assets")
console.log(`CharacteristicManager: Found ${vehicleCount} vehicles in integrator service`)
console.log(`CharacteristicManager: Reading data for vehicle ${vehicleIndex + 1}/${vehicleCount}`)
console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} VIN decoded: "${vin}"`)
console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} GVW decoded: ${gvw}`)
// ... plus many more debug logs throughout
```

### 3. **Variable Naming**
- **Dev branch**: `vIdx`, `ag`, `axleCount`
- **Optimization branch**: `vehicleIndex`, `ag`, `axleGroupCount`

### 4. **Return Behavior**
- **Dev branch**: Returns void, modifies `details.linkedAssets` if assets found
- **Optimization branch**: Returns `LinkedAsset[]` array directly

### 5. **Early Exit**
- **Optimization branch**: Has early return if vehicle count is 0
- **Dev branch**: Uses conditional check `if (vehicleCount > 0)`

**Dev branch:**
```typescript
if (vehicleCount > 0) {
  const linkedAssets: LinkedAsset[] = []
  // ... all processing happens inside this if block
}
```

**Optimization branch:**
```typescript
if (vehicleCountChar.value) {
  vehicleCount = this.decodeBase64ToUint8(vehicleCountChar.value)
} else {
  console.log("CharacteristicManager: Vehicle count characteristic returned null value")
  return linkedAssets // Return empty array if no vehicle count
}
```

## Minor Implementation Variations

### Vehicle Index Display in Logs
- **Dev branch**: Uses `vIdx` (1-based) in logs: `"vehicle ${vIdx}"`
- **Optimization branch**: Uses `vehicleIndex + 1` in logs: `"vehicle ${vehicleIndex + 1}"` but stores `vehicleIndex + 1` in the object

**Dev branch:**
```typescript
for (let vIdx = 1; vIdx <= vehicleCount; vIdx++) {
  // Uses vIdx directly (already 1-based)
  console.warn(`Failed reading linked vehicle ${vIdx}:`, vehErr)
  
  linkedAssets.push({
    vehicleIndex: vIdx, // Stores vIdx directly
    vin,
    gvw,
    axleGroups,
  })
}
```

**Optimization branch:**
```typescript
for (let vehicleIndex = 1; vehicleIndex <= vehicleCount; vehicleIndex++) {
  // Uses vehicleIndex + 1 for display (but vehicleIndex is already 1-based)
  console.log(`CharacteristicManager: Reading data for vehicle ${vehicleIndex + 1}`)
  
  linkedAssets.push({
    vehicleIndex: vehicleIndex + 1, // Convert to 1-based for UI display
    vin,
    gvw,
    axleGroups,
  })
}
```

