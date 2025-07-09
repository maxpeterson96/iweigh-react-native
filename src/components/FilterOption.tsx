import React from "react"
import { View, Text, TouchableOpacity } from "react-native"

// Reusable filter option for ScanScreen
const FilterOption = ({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) => (
  <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }} onPress={onPress}>
    <Text style={[{ fontSize: 18, marginRight: 12 }, active && { color: "#1D4185", fontWeight: "bold" }]}> 
      {active ? "✓" : "○"}
    </Text>
    <Text style={{ color: "#1D4185", fontSize: 16 }}>{label}</Text>
  </TouchableOpacity>
)

export default FilterOption
