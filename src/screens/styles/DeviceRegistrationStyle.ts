import { StyleSheet } from "react-native"

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5", // off_white
  },
  scrollContent: {
    flexGrow: 1,
    padding: 20,
  },
  registrationCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  cardHeader: {
    marginBottom: 24,
    alignItems: "center",
  },
  cardTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: "#1D4185",
    marginBottom: 8,
    textAlign: "center",
  },
  deviceName: {
    fontSize: 16,
    fontWeight: "500",
    color: "#6A7283",
    textAlign: "center",
  },
  statusSection: {
    alignItems: "center",
  },
  // Registered State
  registeredStatus: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  },
  checkmarkContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#16A34A", // More vibrant green
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  checkmark: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#FFFFFF",
  },
  registeredText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#16A34A", // More vibrant green
    letterSpacing: 1,
  },
  registrationDetails: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  detailLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#6A7283",
  },
  detailValue: {
    fontSize: 14,
    fontWeight: "500",
    color: "#1D4185",
    flex: 1,
  },
  // Unregistered State
  unregisteredStatus: {
    marginBottom: 24,
  },
  unregisteredText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#EF4444", // Red for unregistered
    letterSpacing: 1,
    textAlign: "center",
  },
  // Unknown State
  unknownStatus: {
    marginBottom: 24,
  },
  unknownText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#F59E0B", // Amber for unknown
    letterSpacing: 1,
    textAlign: "center",
  },
  // Description Text
  registrationDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: "#6A7283",
    textAlign: "center",
    marginBottom: 32,
    paddingHorizontal: 8,
  },
  // Action Buttons
  actionButton: {
    width: "100%",
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  claimButton: {
    backgroundColor: "#1D4185", // Primary blue
  },
  claimButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  unregisterButton: {
    backgroundColor: "#F5F5F5", // Light gray background
    borderWidth: 2,
    borderColor: "#EF4444", // Red border
  },
  unregisterButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#EF4444", // Red text
  },
  retryButton: {
    backgroundColor: "#F5F5F5", // Light gray background
    borderWidth: 2,
    borderColor: "#6A7283", // Gray border
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#6A7283", // Gray text
  },
})
