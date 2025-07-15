import React from "react"
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs"
import { View, Text, StyleSheet } from "react-native"
import ScanScreen from "./ScanScreen"

// Tab navigation param list
export type HomeTabParamList = {
  ScanTab: undefined
  PreconfigTab: undefined
  QRScannerTab: undefined
}

const Tab = createBottomTabNavigator<HomeTabParamList>()

// Placeholder component for Preconfig tab
const PreconfigScreen = () => {
  return (
    <View style={styles.placeholderContainer}>
      <Text style={styles.placeholderIcon}>CFG</Text>
      <Text style={styles.placeholderTitle}>Preconfig</Text>
      <Text style={styles.placeholderSubtitle}>
        Coming soon - Device preconfiguration settings
      </Text>
    </View>
  )
}

// Placeholder component for QR Scanner tab
const QRScannerScreen = () => {
  return (
    <View style={styles.placeholderContainer}>
      <Text style={styles.placeholderIcon}>QR</Text>
      <Text style={styles.placeholderTitle}>QR Scanner</Text>
      <Text style={styles.placeholderSubtitle}>
        Coming soon - QR code scanning functionality
      </Text>
    </View>
  )
}

const HomeScreen = () => {
  return (
    <Tab.Navigator
      initialRouteName="ScanTab"
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconText: string

          if (route.name === "ScanTab") {
            iconText = "BT"
          } else if (route.name === "PreconfigTab") {
            iconText = "CFG"
          } else if (route.name === "QRScannerTab") {
            iconText = "QR"
          } else {
            iconText = "?"
          }

          return (
            <Text style={{ 
              fontSize: size - 4, 
              fontWeight: "600",
              color: focused ? "#1D4185" : "#9CA3AF" 
            }}>
              {iconText}
            </Text>
          )
        },
        tabBarActiveTintColor: "#1D4185",
        tabBarInactiveTintColor: "#9CA3AF",
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E2E8F0",
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 5,
          paddingTop: 5,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
        },
        headerStyle: {
          backgroundColor: "#1D4185",
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: "#E2E8F0",
        },
        headerTintColor: "#FFFFFF",
        headerTitleStyle: {
          fontWeight: "600",
          fontSize: 18,
          color: "#FFFFFF",
        },
        headerTitleAlign: "center",
      })}
    >
      <Tab.Screen
        name="ScanTab"
        component={ScanScreen}
        options={{
          tabBarLabel: "Devices",
          headerTitle: "Devices",
        }}
      />
      <Tab.Screen
        name="PreconfigTab"
        component={PreconfigScreen}
        options={{
          tabBarLabel: "Pre-configurations",
          headerTitle: "Pre-configurations",
        }}
      />
      <Tab.Screen
        name="QRScannerTab"
        component={QRScannerScreen}
        options={{
          tabBarLabel: "QR Scanner",
          headerTitle: "QR Scanner",
        }}
      />
    </Tab.Navigator>
  )
}

const styles = StyleSheet.create({
  placeholderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 32,
  },
  placeholderIcon: {
    fontSize: 48,
    fontWeight: "700",
    color: "#9CA3AF",
    marginBottom: 16,
  },
  placeholderTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: "#1F2937",
    marginTop: 16,
    marginBottom: 8,
  },
  placeholderSubtitle: {
    fontSize: 16,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 24,
  },
})

export default HomeScreen
