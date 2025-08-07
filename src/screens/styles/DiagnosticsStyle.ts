import { StyleSheet, Dimensions } from "react-native"

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F5F5F5",
    padding: 20,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "500",
    textAlign: "center",
  },
  loadingSubtext: {
    marginTop: 8,
    fontSize: 14,
    color: "#6A7283",
    textAlign: "center",
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
  },
  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: isSmallScreen ? "column" : "row",
    justifyContent: isSmallScreen ? "flex-start" : "space-between",
    alignItems: isSmallScreen ? "flex-start" : "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F5F5F5",
  },
  infoLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: "#6A7283",
    marginBottom: isSmallScreen ? 4 : 0,
    minWidth: isSmallScreen ? "auto" : 120,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "500",
    color: "#1D4185",
    flex: isSmallScreen ? 0 : 1,
    textAlign: isSmallScreen ? "left" : "right",
  },
  sensorCard: {
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  sensorTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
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
    borderColor: "#E2E8F0",
  },
  sensorDataLabel: {
    fontSize: 12,
    fontWeight: "500",
    color: "#6A7283",
    marginBottom: 2,
  },
  sensorDataValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185",
  },
  emptyState: {
    alignItems: "center",
    padding: 32,
  },
  emptyStateText: {
    fontSize: 16,
    fontWeight: "500",
    color: "#6A7283",
    marginBottom: 4,
    textAlign: "center",
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: "#6A7283",
    textAlign: "center",
    lineHeight: 20,
  },
  // Status card styles (matching SystemInfoStyle)
  statusCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
  },
  statusIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#6A7283",
  },
  statusIndicatorConnected: {
    backgroundColor: "#41851d",
  },
  statusIndicatorConnecting: {
    backgroundColor: "#d9a322",
  },
  statusIndicatorFailed: {
    backgroundColor: "#FF4444",
  },
  deviceName: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 4,
  },
  deviceSerial: {
    fontSize: 14,
    color: "#6A7283",
    marginBottom: 8,
  },
  progressText: {
    fontSize: 12,
    color: "#6A7283",
    fontStyle: "italic",
  },
})
