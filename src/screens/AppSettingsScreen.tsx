import React, { useState } from "react"
import { View, Text, ScrollView, TouchableOpacity, Alert } from "react-native"
import { useSelector, useDispatch } from "react-redux"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { selectWeightUnit, setWeightUnit, saveSettingsToStorage, WeightUnit } from "../store/settingsSlice"
import { styles } from "./styles/SettingStyle"
import type { AppDispatch } from "../store/store"

const AppSettingsScreen = () => {
  const insets = useSafeAreaInsets()
  const dispatch = useDispatch<AppDispatch>()

  const weightUnit = useSelector(selectWeightUnit)
  const [showWeightUnitModal, setShowWeightUnitModal] = useState(false)

  const handleWeightUnitChange = async (newUnit: WeightUnit) => {
    try {
      dispatch(setWeightUnit(newUnit))
      dispatch(saveSettingsToStorage({ weightUnit: newUnit }))
      setShowWeightUnitModal(false)

      Alert.alert(
        "Weight Unit Updated",
        `Weight displays will now show in ${newUnit === "kgs" ? "kilograms" : "pounds"}.`,
        [{ text: "OK" }]
      )
    } catch (error) {
      console.error("Failed to save weight unit:", error)
      Alert.alert("Error", "Failed to save weight unit preference. Please try again.")
    }
  }

  const getWeightUnitDisplayName = (unit: WeightUnit) => {
    return unit === "kgs" ? "Kilograms (kg)" : "Pounds (lbs)"
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingBottom: Math.max(20, insets.bottom + 20),
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.settingsCard}>
          <Text style={styles.settingsTitle}>App Preferences</Text>
          <Text style={styles.settingsSubtitle}>
            Configure how the app displays information and behaves.
          </Text>
        </View>

        {/* Weight Unit Setting */}
        <View style={styles.settingsCard}>
          <Text style={styles.sectionTitle}>Weight Display</Text>

          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => setShowWeightUnitModal(true)}
          >
            <View style={styles.settingContent}>
              <Text style={styles.settingLabel}>Weight Unit</Text>
              <Text style={styles.settingDescription}>
                Choose how weight values are displayed throughout the app
              </Text>
            </View>
            <View style={styles.settingValue}>
              <Text style={styles.settingValueText}>
                {getWeightUnitDisplayName(weightUnit)}
              </Text>
              <Text style={styles.settingArrow}>›</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* App Information */}
        <View style={styles.settingsCard}>
          <Text style={styles.sectionTitle}>App Information</Text>
          <View style={styles.appInfoContainer}>
            <Text style={styles.appInfoLabel}>AirWeigh Mobile</Text>
            <Text style={styles.appInfoValue}>Version 1.0.0</Text>
            <Text style={styles.appInfoDescription}>
              Professional weighing solutions for trucking and logistics
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Enhanced Weight Unit Selection Modal */}
      {showWeightUnitModal && (
        <View style={styles.enhancedModalOverlay}>
          <TouchableOpacity
            style={styles.enhancedModalOverlayTouch}
            onPress={() => setShowWeightUnitModal(false)}
            activeOpacity={1}
          />
          <View style={styles.enhancedModalContainer}>
            <View style={styles.enhancedModalHeader}>
              <Text style={styles.enhancedModalTitle}>Weight Unit</Text>
            </View>

            <View style={styles.enhancedModalContent}>
              <TouchableOpacity
                style={[
                  styles.enhancedModalOption,
                  weightUnit === "kgs" && styles.enhancedModalOptionSelected
                ]}
                onPress={() => handleWeightUnitChange("kgs")}
                activeOpacity={0.7}
              >
                <View style={styles.enhancedModalOptionContent}>
                  <Text style={[
                    styles.enhancedModalOptionTitle,
                    weightUnit === "kgs" && styles.enhancedModalOptionTitleSelected
                  ]}>
                    Kilograms (kg)
                  </Text>
                  <View style={[
                    styles.enhancedModalRadio,
                    weightUnit === "kgs" && styles.enhancedModalRadioSelected
                  ]}>
                    {weightUnit === "kgs" && (
                      <View style={styles.enhancedModalRadioDot} />
                    )}
                  </View>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.enhancedModalOption,
                  weightUnit === "lbs" && styles.enhancedModalOptionSelected
                ]}
                onPress={() => handleWeightUnitChange("lbs")}
                activeOpacity={0.7}
              >
                <View style={styles.enhancedModalOptionContent}>
                  <Text style={[
                    styles.enhancedModalOptionTitle,
                    weightUnit === "lbs" && styles.enhancedModalOptionTitleSelected
                  ]}>
                    Pounds (lbs)
                  </Text>
                  <View style={[
                    styles.enhancedModalRadio,
                    weightUnit === "lbs" && styles.enhancedModalRadioSelected
                  ]}>
                    {weightUnit === "lbs" && (
                      <View style={styles.enhancedModalRadioDot} />
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            </View>

            <View style={styles.enhancedModalFooter}>
              <TouchableOpacity
                style={styles.enhancedModalCancelButton}
                onPress={() => setShowWeightUnitModal(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.enhancedModalCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}

export default AppSettingsScreen