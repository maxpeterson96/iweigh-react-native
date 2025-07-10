import React from "react"
import { StatusBar, Text } from "react-native"
import { NavigationContainer } from "@react-navigation/native"
import { createStackNavigator } from "@react-navigation/stack"
import { SafeAreaProvider } from "react-native-safe-area-context"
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

import { Provider } from "react-redux"
import { store } from "./src/store/store"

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
  return (
    <Provider store={store}>
    <SafeAreaProvider>
      <NavigationContainer>
        <StatusBar barStyle="light-content" backgroundColor="#1D4185" />
        <Stack.Navigator
          initialRouteName="Scan"
          screenOptions={{
            headerStyle: {
              backgroundColor: "#1D4185", // primary blue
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
            name="Scan"
            component={ScanScreen}
            options={{
              title: "Devices",
              headerTitleStyle: {
                fontWeight: "600",
                fontSize: 18,
                color: "#FFFFFF",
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
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
    </Provider>
  )
}

export default App
