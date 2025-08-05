import React from "react"
import { View, Text, StyleSheet } from "react-native"
import type { LinkedAsset } from "../types/Device"

interface Props {
  asset: LinkedAsset
}

const LinkedAssetItem: React.FC<Props> = ({ asset }) => {
  // Debug logging to see if weights are updating
  console.log("LinkedAssetItem rendering asset:", {
    vehicleIndex: asset.vehicleIndex,
    vin: asset.vin,
    gvw: asset.gvw,
    axleGroupCount: asset.axleGroups.length,
    axleGroups: asset.axleGroups.map(ag => ({ name: ag.name, weight: ag.weight }))
  });

  const getAssetName = () => {
    if (asset.friendlyName && asset.friendlyName.trim()) {
      return asset.friendlyName
    }

    if (asset.vin && asset.vin.match(/^[A-G]$/)) {
      return `Trailer ${asset.vin}`
    }

    const identifier = asset.serialNumber || asset.vin
    if (identifier && identifier.length >= 6) {
      return `Asset ${identifier.slice(-6)}`
    }

    return `Asset ${asset.vehicleIndex}`
  }

  const assetName = getAssetName()
  const title = `${assetName} - GVW: ${asset.gvw.toLocaleString()} kg`

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerText}>{title}</Text>
      </View>

      <View style={styles.axleWeightsList}>
        {asset.axleGroups.map((ag, idx) => (
          <View key={idx} style={styles.axleRow}>
            <Text style={styles.axleName}>{ag.name}</Text>
            <Text style={styles.axleWeight}>{ag.weight.toLocaleString()} kg</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 4,
    overflow: "hidden",
  },
  header: {
    backgroundColor: "#1D4185",
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  headerText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#ffffff",
    textAlign: "center",
  },
  axleWeightsList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  axleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  axleName: {
    fontSize: 14,
    color: "#333",
  },
  axleWeight: {
    fontSize: 14,
    fontWeight: "500",
    color: "#1D4185",
  },
})

export default LinkedAssetItem
