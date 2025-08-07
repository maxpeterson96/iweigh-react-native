import { StyleSheet, Dimensions } from "react-native"

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  loadingText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1F2937",
    textAlign: "center",
  },
  loadingSubtext: {
    fontSize: 14,
    color: "#6B7280",
    textAlign: "center",
    marginTop: 8,
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: isSmallScreen ? 12 : 16,
  },
  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: isSmallScreen ? 16 : 20,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  cardTitle: {
    fontSize: isSmallScreen ? 18 : 20,
    fontWeight: "700",
    color: "#1F2937",
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  infoLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: "#374151",
    flex: 1,
    marginRight: 12,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: "400",
    color: "#1F2937",
    flex: 2,
    textAlign: "right",
  },
  sensorCard: {
    backgroundColor: "#F9FAFB",
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  sensorTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1F2937",
    marginBottom: 12,
  },
  sensorDataGrid: {
    gap: 8,
  },
  sensorDataRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  sensorDataItem: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 6,
    padding: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  sensorDataLabel: {
    fontSize: 12,
    fontWeight: "500",
    color: "#6B7280",
    marginBottom: 2,
  },
  sensorDataValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1F2937",
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyStateText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#6B7280",
    marginBottom: 8,
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: "#9CA3AF",
    textAlign: "center",
    lineHeight: 20,
  },
  // Status card styles (reused from SystemInfoStyle)
  statusCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: isSmallScreen ? 16 : 20,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  statusIcon: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 12,
  },
  statusIconConnected: {
    backgroundColor: "#10B981",
  },
  statusIconConnecting: {
    backgroundColor: "#F59E0B",
  },
  statusIconDisconnected: {
    backgroundColor: "#EF4444",
  },
  statusIconFailed: {
    backgroundColor: "#EF4444",
  },
  statusTitle: {
    fontSize: isSmallScreen ? 16 : 18,
    fontWeight: "600",
    color: "#1F2937",
  },
  statusSubtitle: {
    fontSize: 14,
    color: "#6B7280",
    marginTop: 2,
  },
  statusProgress: {
    fontSize: 13,
    color: "#6B7280",
    fontStyle: "italic",
  },
})
