import React, { useEffect, useState } from "react"
import { ActivityIndicator, StatusBar, Text, View } from "react-native"
import { NavigationContainer } from "@react-navigation/native"
import { createStackNavigator } from "@react-navigation/stack"
import { SafeAreaProvider } from "react-native-safe-area-context"
import AuthenticationService from "./src/services/AuthenticationService"
import ScanScreen from "./src/screens/ScanScreen"
import DeviceDetailsScreen from "./src/screens/DeviceDetailsScreen"
import SensorSetupScreen from "./src/screens/SensorSetupScreen"
import CalibrationScreen from "./src/screens/CalibrationScreen"
import SettingsScreen from "./src/screens/SettingsScreen"
import SystemInfoScreen from "./src/screens/SystemInfoScreen"
import type { IWeighDevice } from "./src/types/Device"
import LinkedVehiclesScreen from "./src/screens/LinkedVehiclesScreen"
import SignInScreen from "./src/screens/SignInScreen"
import SignUpScreen from "./src/screens/SignUpScreen"

export type RootStackParamList = {
  SignIn: undefined
  SignUp: undefined
  Scan: undefined
  DeviceDetails: { device: IWeighDevice }
  SensorSetup: { device?: IWeighDevice }
  Calibration: { device: IWeighDevice }
  Settings: { device: IWeighDevice }
  SystemInfo: { device: IWeighDevice }
  LinkedVehicles: { device: IWeighDevice }
}

const Stack = createStackNavigator<RootStackParamList>()

const App = () => {
  const [authState, setAuthState] = useState<
    "loading" | "authenticated" | "unauthenticated"
  >("loading")

  useEffect(() => {
    ;(async () => {
      const state = await AuthenticationService.tryAutoLogin()
      setAuthState(
        state === "authenticated" ? "authenticated" : "unauthenticated"
      )
    })()
  }, [])

  if (authState === "loading") {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" />
      </View>
    )
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
        <Stack.Navigator
          initialRouteName={
            authState === "authenticated" ? "Scan" : "SignIn"
          }
          screenOptions={{
            headerStyle: {
              backgroundColor: "#FFFFFF",
              elevation: 0,
              shadowOpacity: 0,
              borderBottomWidth: 1,
              borderBottomColor: "#E2E8F0",
            },
            headerTintColor: "#1E293B",
            headerTitleStyle: {
              fontWeight: "700",
              fontSize: 18,
              color: "#1E293B",
            },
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
            name="Scan"
            component={ScanScreen}
            options={{
              title: "Devices",
              headerTitleStyle: {
                fontWeight: "700",
                fontSize: 20,
                color: "#1E293B",
              },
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
                color: "#1E293B",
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
                color: "#1E293B",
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
                color: "#1E293B",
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
                color: "#1E293B",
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
                color: "#1E293B",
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
                color: "#1E293B",
              },
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  )
}

export default App
