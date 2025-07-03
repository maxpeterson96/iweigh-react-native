import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5", // off_white
  },
  scrollContent: {
    flexGrow: 1,
  },
  warningCard: {
    backgroundColor: "#FEF3C7",
    borderLeftWidth: 4,
    borderLeftColor: "#F59E0B",
    margin: 20,
    marginBottom: 10,
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#F59E0B",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  warningIcon: {
    marginRight: 12,
  },
  warningIconText: {
    fontSize: 24,
  },
  warningContent: {
    flex: 1,
  },
  warningTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#92400E",
    marginBottom: 4,
  },
  warningMessage: {
    fontSize: 14,
    color: "#92400E",
    lineHeight: 20,
  },
  warningArrow: {
    marginLeft: 12,
  },
  warningArrowText: {
    fontSize: 18,
    color: "#92400E",
    fontWeight: "600",
  },
  deviceCard: {
    backgroundColor: "#FFFFFF", // white
    borderRadius: 12,
    padding: 20,
    margin: 20,
    marginTop: 20,
    shadowColor: "#1D4185", // primary
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  deviceCardOffline: {
    backgroundColor: "#F8F9FA",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    opacity: 0.7,
  },
  deviceHeader: {
    marginBottom: 20,
  },
  deviceTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  deviceNameContainer: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 8,
  },
  deviceName: {
    fontSize: 20,
    fontWeight: "600",
    color: "#1D4185", // primary
  },
  deviceNameOffline: {
    color: "#6A7283",
  },
  signalBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 1,
    height: 12,
    width: 16,
  },
  signalBar: {
    width: 3,
    backgroundColor: "#E5E5E5",
    borderRadius: 1,
  },
  deviceTitleActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  onlineIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#41851d",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 4,
  },
  onlineText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  offlineIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#6A7283",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 4,
  },
  offlineText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  configuredBadge: {
    backgroundColor: "#41851d", // scan_green
  },
  unconfiguredBadge: {
    backgroundColor: "#d9a322", // scale_badge
  },
  statusBadgeOffline: {
    backgroundColor: "#6A7283",
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF", // white
  },
  deviceMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  deviceSerial: {
    fontSize: 14,
    color: "#6A7283", // primary_disabled
    fontWeight: "400",
  },
  deviceSerialOffline: {
    color: "#9CA3AF",
  },
  deviceType: {
    fontSize: 12,
    color: "#1D4185", // primary
    fontWeight: "500",
    backgroundColor: "#F5F5F5", // off_white
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  deviceTypeOffline: {
    color: "#6A7283",
    backgroundColor: "#E5E5E5",
  },
  weightSection: {
    marginBottom: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#F5F5F5", // off_white
  },
  weightHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  weightSectionTitle: {
    fontSize: 16,
    color: "#1D4185", // primary
    fontWeight: "600",
  },
  weightUpdateTime: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  updateTimeText: {
    fontSize: 12,
    color: "#6A7283", // primary_disabled
    fontWeight: "500",
  },
  liveDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#41851d", // scan_green
  },
  // Enhanced primary weight display styles
  primaryWeightContainer: {
    flexDirection: "row",
    gap: 12,
  },
  primaryWeightCard: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 16,
    borderWidth: 2,
    borderColor: "#E2E8F0",
    position: "relative",
  },
  primaryWeightHeader: {
    marginBottom: 8,
  },
  primaryWeightLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1D4185",
    letterSpacing: 0.5,
  },
  primaryWeightSubLabel: {
    fontSize: 10,
    color: "#6A7283",
    fontWeight: "500",
    marginTop: 2,
  },
  primaryWeightValueContainer: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
  },
  primaryWeightValue: {
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  primaryWeightUnit: {
    fontSize: 14,
    fontWeight: "600",
    color: "#6A7283",
    marginLeft: 4,
  },
  deviceMetaColumn: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 4,
  },
  axleSection: {
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#F5F5F5", // off_white
  },
  axleSectionTitle: {
    fontSize: 16,
    color: "#1D4185", // primary
    fontWeight: "600",
    marginBottom: 16,
  },
  axleGroupsContainer: {
    gap: 12,
  },
  axleGroupCard: {
    backgroundColor: "#F5F5F5", // off_white
    borderRadius: 12,
    padding: 16,
    position: "relative",
  },
  axleGroupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  axleGroupInfo: {
    flex: 1,
  },
  axleGroupTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 4,
  },
  axleGroupActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  weightIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1D4185",
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 3,
    gap: 3,
  },
  weightText: {
    fontSize: 8,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  menuButton: {
    padding: 4,
  },
  menuButtonContainer: {
    backgroundColor: "#F5F5F5",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#E5E5E5",
  },
  menuDots: {
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    justifyContent: "flex-start",
    alignItems: "flex-end",
    paddingTop: 120,
    paddingRight: 20,
  },
  dropdownMenu: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 4,
    minWidth: 180,
  },
  dropdownItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F5F5F5",
  },
  dropdownItemText: {
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "500",
  },
  axleWeightInfo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  axleWeightValue: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
})
