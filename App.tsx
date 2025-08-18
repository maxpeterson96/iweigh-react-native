import React, { useEffect, useState } from "react"
import { StatusBar, Text } from "react-native"
import { NavigationContainer } from "@react-navigation/native"
import { createStackNavigator } from "@react-navigation/stack"
import { SafeAreaProvider } from "react-native-safe-area-context"
import HomeScreen from "./src/screens/HomeScreen"
import DeviceDetailsScreen from "./src/screens/DeviceDetailsScreen"
import SensorSetupScreen from "./src/screens/SensorSetupScreen"
import CalibrationScreen from "./src/screens/CalibrationScreen"
import SettingsScreen from "./src/screens/SettingsScreen"
import SystemInfoScreen from "./src/screens/SystemInfoScreen"
import DiagnosticsScreen from "./src/screens/DiagnosticsScreen"
import DeviceRegistrationScreen from "./src/screens/DeviceRegistrationScreen"
import type { IWeighDevice } from "./src/types/Device"
import LinkedVehiclesScreen from "./src/screens/LinkedVehiclesScreen"
import SignInScreen from "./src/screens/SignInScreen"
import SignUpScreen from "./src/screens/SignUpScreen"
import AppSettingsScreen from "./src/screens/AppSettingsScreen"
import AuthenticationService from "./src/services/AuthenticationService"
import AxleGroupsService from "./src/services/AxleGroupsService"
import LoadingScreen from "./src/components/LoadingScreen"
import { ConnectionProvider } from "./src/context/ConnectionContext"

import { Provider } from "react-redux"
import { store } from "./src/store/store"
import { loadSettings } from "./src/store/settingsSlice"

export type RootStackParamList = {
  SignIn: undefined
  SignUp: undefined
  Home: undefined
  DeviceDetails: { device: IWeighDevice }
  SensorSetup: { device?: IWeighDevice }
  Calibration: { device: IWeighDevice }
  Settings: { device: IWeighDevice }
  SystemInfo: { device: IWeighDevice }
  Diagnostics: { device: IWeighDevice }
  LinkedVehicles: { device: IWeighDevice }
  DeviceRegistration: { device: IWeighDevice }
  AppSettings: undefined
}

const Stack = createStackNavigator<RootStackParamList>()

const App = () => {
  const [isAppReady, setIsAppReady] = useState(false)
  const [initialRoute, setInitialRoute] = useState<"SignIn" | "Home">("Home")

  // Initialize app and check authentication on app start
  useEffect(() => {
    const initializeApp = async () => {
      try {
        console.log('[App] Initializing app...')

        // First clean any invalid permissions from the cache
        await AuthenticationService.cleanPermissionsCache()

        // Then initialize the permissions cache
        await AuthenticationService.initializePermissionsCache()
        console.log('[App] Permissions cache initialized')

        // Initialize app settings
        console.log('[App] Loading app settings...')
        await store.dispatch(loadSettings())
        console.log('[App] App settings loaded')

        // Initialize axle groups cache
        console.log('[App] Initializing axle groups cache...')
        try {
          await AxleGroupsService.initialize()
          console.log('[App] Axle groups cache initialized')
        } catch (error) {
          console.warn('[App] Failed to initialize axle groups cache:', error)
          // Don't fail app startup if axle groups fail to load
        }

        // Check authentication status and attempt token refresh
        console.log('[App] Checking authentication status...')
        const authState = await AuthenticationService.tryAutoLogin()
        console.log('[App] Authentication state:', authState)

        if (authState === 'authenticated') {
          setInitialRoute("Home")
          console.log('[App] User is authenticated, navigating to Home')
        } else {
          setInitialRoute("SignIn")
          console.log('[App] User is not authenticated, navigating to SignIn')
        }
      } catch (error) {
        console.error('[App] Failed to initialize app:', error)
        // Default to SignIn on error
        setInitialRoute("SignIn")
      } finally {
        setIsAppReady(true)
        console.log('[App] App initialization complete')
      }
    }

    initializeApp()
  }, [])

  if (!isAppReady) {
    return (
      <Provider store={store}>
        <SafeAreaProvider>
          <LoadingScreen loadingText="Initializing app..." />
        </SafeAreaProvider>
      </Provider>
    )
  }

  return (
    <Provider store={store}>
    <SafeAreaProvider>
      <ConnectionProvider>
        <NavigationContainer>
          <StatusBar barStyle="light-content" backgroundColor="#1D4185" />
          <Stack.Navigator
            initialRouteName={initialRoute}
            screenOptions={{
              headerStyle: {
                backgroundColor: "#1D4185",
                elevation: 0,
                shadowOpacity: 0,
                borderBottomWidth: 1,
                borderBottomColor: "#E2E8F0",
              },
              headerTintColor: "#FFFFFF",
              headerTitleStyle: {
                fontWeight: "700",
                fontSize: 18,
                color: "#FFFFFF",
              },
              headerTitleAlign: "center",
            }}
          >
            <Stack.Screen
              name="SignIn"
              component={SignInScreen}
              options={{
                title: "Sign In",
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="SignUp"
              component={SignUpScreen}
              options={{
                title: "Sign Up",
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="Home"
              component={HomeScreen}
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="DeviceDetails"
              component={DeviceDetailsScreen}
              options={{
                title: "Device Details",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="SensorSetup"
              component={SensorSetupScreen}
              options={({ route }) => ({
                title: "Sensor Setup",
                headerShown: true,
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
                headerRight: () => {
                  const device = route.params?.device
                  return device ? (
                    <Text
                      style={{
                        fontSize: 12,
                        color: "#6B7280",
                        marginRight: 16,
                      }}
                    >
                      {device.name}
                    </Text>
                  ) : null
                },
              })}
            />
            <Stack.Screen
              name="Calibration"
              component={CalibrationScreen}
              options={{
                title: "Calibration",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{
                title: "Device Settings",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="SystemInfo"
              component={SystemInfoScreen}
              options={{
                title: "System Information",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="Diagnostics"
              component={DiagnosticsScreen}
              options={{
                title: "Diagnostics",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="LinkedVehicles"
              component={LinkedVehiclesScreen}
              options={{
                title: "Linked Vehicles",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="DeviceRegistration"
              component={DeviceRegistrationScreen}
              options={{
                title: "Device Registration",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
            <Stack.Screen
              name="AppSettings"
              component={AppSettingsScreen}
              options={{
                title: "App Settings",
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 18,
                  color: "#FFFFFF",
                },
              }}
            />
          </Stack.Navigator>
        </NavigationContainer>
      </ConnectionProvider>
    </SafeAreaProvider>
    </Provider>
  )
}

export default App
