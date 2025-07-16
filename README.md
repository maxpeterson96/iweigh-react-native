## Overview

The Air-Weigh app is designed to connect to BLE-enabled scale devices for truck and trailer weight monitoring. The application provides a robust connection management system, real-time data monitoring, device configuration, and calibration capabilities.

### Key Technologies

- **React Native** - Cross-platform mobile development
- **TypeScript** - Type safety and enhanced development experience
- **React Native BLE PLX** - Bluetooth Low Energy communication
- **React Navigation** - Screen navigation and routing
- **Redux Toolkit** - State management with RTK Query for API calls
- **React Hook Form** - Form handling and validation

## Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    UI Layer (Screens)                      │
├─────────────────────────────────────────────────────────────┤
│                  Business Logic Layer                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │  BleManager │  │  Store/API  │  │  Utility Services   │ │
│  └─────────────┘  └─────────────┘  └─────────────────────┘ │
├─────────────────────────────────────────────────────────────┤
│                    BLE Layer                               │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────┐ │
│  │ ConnectionMgr   │  │ CharacteristicMgr│  │ BLE PLX     │ │
│  └─────────────────┘  └─────────────────┘  └─────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

### Core BLE Components

1. **BleManager** - High-level API for BLE operations
2. **BleConnectionManager** - Low-level connection handling with retry logic
3. **CharacteristicManager** - Read/write operations for BLE characteristics
4. **DeviceDetailsScreen** - Primary connection manager and health monitor

## BLE Operations

### Connection Management

#### Persistent Connection Model

```typescript
// DeviceDetailsScreen establishes and maintains connection
const establishPersistentConnection = async () => {
  setConnectionState("connecting")
  
  // Check if already connected
  const isConnected = await BleManager.isDeviceConnected(device.id)
  if (!isConnected) {
    // Connect with progress callbacks
    await BleManager.connect(device.id, onProgressCallback)
  }
  
  // Monitor connection health
  startConnectionMonitoring()
}
```

#### Connection Health Monitoring

- **5-second interval checks** for connection status
- **Silent reconnection** if connection is lost
- **Automatic cleanup** on component unmount

### Characteristic Operations

#### Reading Device Data

```typescript
// Example: Reading device details
const details = await BleManager.readDeviceDetails(deviceId)

// Low-level characteristic read
const value = await BleManager.readCharacteristic(
  deviceId,
  serviceUuid,
  characteristicUuid
)
```

#### Writing Configuration Data

```typescript
// Example: Writing calibration data
await BleManager.writeCharacteristic(
  deviceId,
  serviceUuid,
  characteristicUuid,
  calibrationBytes,
  onProgressCallback
)
```

### Real-time Data Monitoring

```typescript
// Register for weight updates
BleManager.registerDeviceUpdateCallback(deviceId, (deviceData) => {
  setDevice(deviceData)
  setLastWeightUpdate(new Date())
})
```

## Design Decisions

### 1. Persistent Connection Architecture

**Decision**: DeviceDetailsScreen manages persistent connection; other screens use existing connection.

**Rationale**:
- **Reduces connection overhead** - No repeated connect/disconnect cycles
- **Improves user experience** - Faster screen transitions
- **Simplifies error handling** - Single point of connection management
- **Better resource utilization** - Fewer BLE operations

**Implementation**:
```typescript
// Other screens use ensureConnection for silent reconnection
const ensureConnection = async (): Promise<boolean> => {
  const isConnected = await BleManager.isDeviceConnected(device.id)
  if (!isConnected) {
    await BleManager.connect(device.id) // Silent reconnection
  }
  return true
}
```

### 2. Retry Mechanism with User-Friendly Messages

**Decision**: Implement 5-retry system with progressive delays and humorous messages.

**Rationale**:
- **Handles intermittent connection issues** gracefully
- **Reduces user frustration** with friendly messaging
- **Provides clear feedback** on operation progress
- **Balances persistence with timeout protection**

**Implementation**:
```typescript
const retryMessages = [
  `${operationName}...`,
  "Almost there...",
  "This is taking longer than expected...",
  "You sure you don't want to grab a coffee?",
  "Last try, I promise!",
]
```

### 3. Mount State Protection

**Decision**: Track component mount state to prevent memory leaks and post-unmount operations.

**Rationale**:
- **Prevents crashes** from setState on unmounted components
- **Avoids memory leaks** from ongoing async operations
- **Ensures clean resource management**
- **Improves app stability**

**Implementation**:
```typescript
const isMountedRef = useRef(true)

useEffect(() => {
  return () => {
    isMountedRef.current = false
    // Cleanup operations
  }
}, [])

// Check before async operations
if (!isMountedRef.current) return
```

### 4. Layered Error Handling

**Decision**: Multiple layers of error handling from UI to BLE level.

**Rationale**:
- **User-friendly error messages** at UI level
- **Automatic recovery** at operation level
- **Technical logging** at BLE level
- **Graceful degradation** when possible

**Layers**:
1. **UI Layer** - User alerts and retry prompts
2. **Business Logic** - Operation-specific error handling
3. **BLE Layer** - Connection and characteristic error recovery
4. **Platform Layer** - BLE PLX error mapping

### 5. Permission Management

**Decision**: Centralized permission handling with granular control.

**Rationale**:
- **Security compliance** with platform requirements
- **User transparency** about required permissions
- **Graceful feature degradation** when permissions denied
- **Consistent permission UX** across the app

**Implementation**:
```typescript
const { permissions, loading } = usePermissions()

if (!permissions.deviceConnect) {
  Alert.alert("Permission Required", getPermissionErrorMessage("deviceConnect"))
  return
}
```

## Getting Started

### Prerequisites

- Node.js (v18 or higher)
- React Native development environment
- Android Studio (for Android development)
- Xcode (for iOS development)
- CocoaPods (for iOS dependencies)

## Project Structure

```
src/
├── components/          # Reusable UI components
│   ├── AppModal.tsx
│   ├── DeviceCard.tsx
│   ├── LoadingScreen.tsx
│   └── ...
├── constants/           # App constants and configurations
│   └── BleConstants.ts
├── hooks/              # Custom React hooks
│   └── usePermissions.ts
├── screens/            # Screen components
│   ├── DeviceDetailsScreen.tsx    # Primary connection manager
│   ├── SensorSetupScreen.tsx      # Device configuration
│   ├── CalibrationScreen.tsx      # Weight calibration
│   ├── SettingsScreen.tsx         # Device settings
│   └── ...
├── services/           # Business logic services
│   ├── BleManager.ts              # High-level BLE API
│   ├── AuthenticationService.ts
│   └── ble/                       # BLE layer components
│       ├── BleConnectionManager.ts
│       └── CharacteristicManager.ts
├── store/              # Redux store and API
│   ├── store.ts
│   └── apiSlice.ts
├── types/              # TypeScript type definitions
│   ├── Device.ts
│   ├── ComponentInterfaces.ts
│   └── ...
└── utils/              # Utility functions
```

## Connection Management

### Connection Lifecycle

```
User navigates to DeviceDetailsScreen
    ↓
establishPersistentConnection()
    ↓
Check if already connected
    ↓
Connect if needed (with progress messages)
    ↓
Start connection health monitoring
    ↓
User navigates to other screens (connection persists)
    ↓
Other screens use ensureConnection() for silent reconnection
    ↓
User navigates away from DeviceDetailsScreen
    ↓
Cleanup and disconnect
```

### Connection States

- **disconnected** - No active connection
- **connecting** - Establishing connection with retry logic
- **connected** - Successfully connected and monitoring
- **failed** - Connection failed after all retries

### Silent Reconnection

Other screens implement silent reconnection without disrupting user experience:

```typescript
// Check connection before operations
if (!(await ensureConnection())) {
  Alert.alert("Connection Error", "Unable to connect to device")
  return
}

// Proceed with operation
const data = await BleManager.readCharacteristic(...)
```

## Error Handling

### Error Handling Strategy

1. **Prevention** - Check connection status before operations
2. **Recovery** - Automatic retry with progressive delays
3. **User Feedback** - Clear, actionable error messages
4. **Graceful Degradation** - Continue with limited functionality when possible

### Error Types and Handling

#### Connection Errors
- **Device not found** - Prompt user to check device power/proximity
- **Permission denied** - Guide user to enable required permissions
- **Timeout** - Retry with exponential backoff
- **BLE disabled** - Prompt user to enable Bluetooth

#### Operation Errors
- **Characteristic not found** - Log error, continue with other operations
- **Read/write failed** - Retry with progress indication
- **Device disconnected** - Attempt silent reconnection
- **Invalid data** - Validate and provide user feedback

#### UI Error Handling
```typescript
try {
  await performBleOperation()
} catch (error) {
  Alert.alert(
    "Operation Failed",
    `${error.message}. Would you like to retry?`,
    [
      { text: "Cancel", style: "cancel" },
      { text: "Retry", onPress: () => performBleOperation() }
    ]
  )
}
```

## Testing

### Key Testing Scenarios

#### Connection Testing
- Fresh device connection
- Reconnection after signal loss
- Multiple rapid screen navigation
- Background/foreground transitions
- Device power cycle during operation

#### Operation Testing
- Read operations with connection loss
- Write operations with retry scenarios
- Calibration data persistence
- Configuration save/load cycles
- Real-time data streaming

#### Error Scenario Testing
- Device out of range
- Bluetooth disabled
- Permission changes
- App backgrounding during operations
- Memory pressure situations

**Issue**: Device not connecting
**Solutions**:
1. Ensure device is powered on and in range
2. Check Bluetooth is enabled on phone
3. Verify location permissions are granted
4. Clear app cache and restart
5. Reset device if necessary

**Issue**: Frequent disconnections
**Solutions**:
1. Check signal strength and proximity
3. Reduce interference from other BLE devices
4. Update device firmware if available
