import React from "react"
import { View, Text, TouchableOpacity, StyleSheet } from "react-native"

interface SideMenuItemProps {
  title: string
  onPress: () => void
  icon?: string
  destructive?: boolean
  disabled?: boolean
}

interface SideMenuSeparatorProps {
  marginVertical?: number
}

interface SideMenuHeaderProps {
  title: string
}

interface SideMenuGroupProps {
  children: React.ReactNode
  title?: string
}

export const SideMenuItem: React.FC<SideMenuItemProps> = ({
  title,
  onPress,
  icon,
  destructive = false,
  disabled = false
}) => (
  <TouchableOpacity
    style={[styles.menuItem, disabled && styles.menuItemDisabled]}
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.7}
  >
    <View style={styles.menuItemContent}>
      {icon && (
        <View style={styles.iconContainer}>
          <Text style={[
            styles.menuIcon,
            destructive && styles.menuIconDestructive,
            disabled && styles.menuIconDisabled
          ]}>
            {icon}
          </Text>
        </View>
      )}
      <Text style={[
        styles.menuItemText,
        destructive && styles.menuItemTextDestructive,
        disabled && styles.menuItemTextDisabled
      ]}>
        {title}
      </Text>
      <Text style={[
        styles.menuArrow,
        destructive && styles.menuArrowDestructive,
        disabled && styles.menuArrowDisabled
      ]}>
        ›
      </Text>
    </View>
  </TouchableOpacity>
)

export const SideMenuSeparator: React.FC<SideMenuSeparatorProps> = ({
  marginVertical = 8
}) => (
  <View style={[styles.separator, { marginVertical }]} />
)

export const SideMenuHeader: React.FC<SideMenuHeaderProps> = ({ title }) => (
  <View style={styles.header}>
    <Text style={styles.headerText}>{title}</Text>
  </View>
)

export const SideMenuGroup: React.FC<SideMenuGroupProps> = ({ children, title }) => (
  <View style={styles.group}>
    {title && (
      <View style={styles.groupHeader}>
        <Text style={styles.groupTitle}>{title}</Text>
      </View>
    )}
    {children}
  </View>
)

const styles = StyleSheet.create({
  menuItem: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 0,
    backgroundColor: '#FFFFFF',
  },
  menuItemDisabled: {
    opacity: 0.5,
  },
  menuItemContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconContainer: {
    width: 32,
    alignItems: 'center',
    marginRight: 16,
  },
  menuIcon: {
    fontSize: 20,
    color: '#1D4185',
    textAlign: 'center',
  },
  menuIconDestructive: {
    color: '#FF4444',
  },
  menuIconDisabled: {
    color: '#6A7283',
  },
  menuItemText: {
    fontSize: 16,
    color: '#1D4185',
    fontWeight: '500',
    flex: 1,
  },
  menuItemTextDestructive: {
    color: '#FF4444',
  },
  menuItemTextDisabled: {
    color: '#6A7283',
  },
  menuArrow: {
    fontSize: 18,
    color: '#6A7283',
    fontWeight: '300',
  },
  menuArrowDestructive: {
    color: '#FF4444',
  },
  menuArrowDisabled: {
    color: '#E5E7EB',
  },
  separator: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginHorizontal: 20,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  headerText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1D4185',
  },
  group: {
    marginBottom: 8,
  },
  groupHeader: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  groupTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6A7283',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
})