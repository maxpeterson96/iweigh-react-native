# Air-Weigh BLE App

[![License](https://img.shields.io/badge/License-Private-red.svg)]()
[![React Native](https://img.shields.io/badge/React%20Native-0.80.0-blue.svg)]()
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)]()

A React Native mobile application for connecting to and managing Air-Weigh BLE devices with real-time weight monitoring and calibration capabilities.

### Key Technologies

- **React Native** - Cross-platform mobile development
- **TypeScript** - Type safety and enhanced development experience
- **React Native BLE PLX** - Bluetooth Low Energy communication
- **React Navigation** - Screen navigation and routing
- **Redux Toolkit** - State management with RTK Query for API calls
- **React Native Permissions** - Permission handling
- **React Native Vision Camera** - QR code and barcode scanning

## Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    UI Layer (Screens)                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │ HomeScreen  │  │DeviceDetails│  │CalibrationScreen│  │ │
│  └─────────────┘  └─────────────┘  └─────────────────────┘ │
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

### Data Flow

```
User Action → Screen Component → BLE Manager → Connection Manager → Device
     ↑                                                                ↓
Response ← Redux Store ← Business Logic ← Characteristic Manager ← BLE Response
```

## BLE Operations

### Connection Management

#### Persistent Connection Model

The app implements a sophisticated persistent connection model to ensure reliable device communication:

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
- **Connection quality metrics** tracking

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

**Decision**: Implement 5-retry system with progressive delays and engaging messages.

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

**Error Handling Layers**:
1. **UI Layer** - User alerts and retry prompts
2. **Business Logic** - Operation-specific error handling
3. **BLE Layer** - Connection and characteristic error recovery
4. **Platform Layer** - BLE PLX error mapping

### 5. Permission Management

**Decision**: Centralized permission handling with granular control.

**Rationale**:
- **Security compliance** with platform requirements
- **User transparency** about required permissions
- **Feature degradation** when permissions denied
- **Consistent permission UX** across the app

**Implementation**:
```typescript
const { permissions, loading } = usePermissions()

if (!permissions.deviceConnect) {
  Alert.alert("Permission Required", getPermissionErrorMessage("deviceConnect"))
  return
}
```

## Project Structure

```
src/
├── components/           # Reusable UI components
│   ├── AppModal.tsx         # Modal wrapper component
│   ├── DeviceCard.tsx       # Device list item display
│   ├── LoadingScreen.tsx    # Loading states
│   ├── QRCodeScanner.tsx    # QR code scanning component
│   ├── SensorCard.tsx       # Sensor status display
│   └── ...
├── constants/            # App constants and configurations
│   └── BleConstants.ts      # BLE service/characteristic UUIDs
├── hooks/               # Custom React hooks
│   └── usePermissions.ts    # Permission management hook
├── screens/             # Screen components
│   ├── DeviceDetailsScreen.tsx    # 🔗 Primary connection manager
│   ├── SensorSetupScreen.tsx      # ⚙️ Device configuration
│   ├── CalibrationScreen.tsx      # ⚖️ Weight calibration
│   ├── SettingsScreen.tsx         # 🛠️ App settings
│   ├── QRScannerScreen.tsx        # 📷 QR code scanning
│   └── ...
├── services/            # Business logic services
│   ├── BleManager.ts              # High-level BLE API
│   ├── AuthenticationService.ts   # User authentication
│   ├── FavoriteManager.ts         # Device favorites
│   └── ble/                       # BLE layer components
│       ├── BleConnectionManager.ts
│       └── CharacteristicManager.ts
├── store/               # Redux store and API
│   ├── store.ts            # Redux store configuration
│   └── apiSlice.ts         # RTK Query API definitions
├── types/               # TypeScript type definitions
│   ├── Device.ts           # Device-related types
│   ├── ComponentInterfaces.ts
│   └── ...
├── utils/               # Utility functions
│   ├── permissions.ts      # Permission utilities
│   ├── validation.ts       # Data validation
│   └── ...
└── assets/              # Static assets
    └── logo.jpeg           # App logo
```

### Key Directories Explained

- **`components/`** - Reusable UI components used across multiple screens
- **`screens/`** - Full-screen components that correspond to app routes
- **`services/`** - Business logic and external service integrations
- **`store/`** - Redux store configuration and API slice definitions
- **`types/`** - TypeScript interfaces and type definitions
- **`hooks/`** - Custom React hooks for shared logic

## Connection Management

### Connection Lifecycle

```mermaid
graph TD
    A[User navigates to DeviceDetailsScreen] --> B[establishPersistentConnection]
    B --> C{Already connected?}
    C -->|No| D[Connect with progress messages]
    C -->|Yes| E[Start connection monitoring]
    D --> E
    E --> F[User navigates to other screens]
    F --> G[Connection persists]
    G --> H{Other screens need data?}
    H -->|Yes| I[ensureConnection - silent reconnection]
    H -->|No| J[Continue monitoring]
    I --> J
    J --> K[User navigates away from DeviceDetailsScreen]
    K --> L[Cleanup and disconnect]
```

### Connection States

| State | Description | User Experience |
|-------|-------------|-----------------|
| **🔴 disconnected** | No active connection | "Connect" button visible |
| **🟡 connecting** | Establishing connection | Progress indicator with retry messages |
| **🟢 connected** | Successfully connected | Real-time data display |
| **❌ failed** | Connection failed | Error message with retry option |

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
| Error Type | Description | Resolution |
|------------|-------------|------------|
| **Device not found** | Device is not discoverable | Check device power and proximity |
| **Permission denied** | Missing BLE permissions | Guide user to enable permissions |
| **Timeout** | Connection attempt timed out | Retry with exponential backoff |
| **BLE disabled** | Bluetooth is turned off | Prompt user to enable Bluetooth |

#### Operation Errors
| Error Type | Description | Resolution |
|------------|-------------|------------|
| **Characteristic not found** | Invalid service/characteristic UUID | Log error, continue with other operations |
| **Read/write failed** | BLE operation unsuccessful | Retry with progress indication |
| **Device disconnected** | Lost connection during operation | Attempt silent reconnection |
| **Invalid data** | Received malformed data | Validate and provide user feedback |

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

### Error Recovery Patterns

- **Exponential Backoff**: Increasing delays between retry attempts
- **Circuit Breaker**: Temporary suspension of operations after repeated failures
- **Fallback Mechanisms**: Alternative data sources when primary fails
- **User Notification**: Clear communication about issues and resolutions

