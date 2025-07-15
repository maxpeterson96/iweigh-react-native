// Consolidate all component-related interfaces here
export interface AxleGroupListItemProps {
  group: any;
  selected: boolean;
  onPress: () => void;
  disabled: boolean;
  getCalibrationStatus: (group: any) => string;
  getCalibrationStatusColor: (group: any) => string;
  styles: any;
}

export interface AxleWeightItemProps {
  name: string;
  value: string;
  valueColor?: string;
  styles: any;
}

export interface BottomSheetModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  contentStyle?: any;
}

export interface DropdownMenuProps {
  visible: boolean;
  onRequestClose: () => void;
  overlayStyle?: any;
  menuStyle?: any;
  children: React.ReactNode;
}

export interface InfoRowProps {
  label: string;
  value: string | number | React.ReactNode;
  rowStyle?: any;
  labelStyle?: any;
  valueStyle?: any;
}

export interface LoadingBlockProps {
  loadingText: string;
  subtext?: string;
  containerStyle?: any;
  textStyle?: any;
  subtextStyle?: any;
  indicatorColor?: string;
}

export interface LoadingScreenProps {
  loadingText: string;
  subtext?: string;
  containerStyle?: any;
  textStyle?: any;
  subtextStyle?: any;
  indicatorColor?: string;
}

export interface ModalOptionProps {
  label: string;
  description?: string;
  selected?: boolean;
  onPress: () => void;
  optionStyle?: any;
  optionTextStyle?: any;
  optionDescriptionStyle?: any;
}

export interface SensorCardProps {
  groupNumber: number;
  name: string;
  sensors: string[];
  styles: any;
}

export interface SettingInputProps {
  label: string;
  description?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  editable?: boolean;
  styles: any;
}

export interface SettingSelectProps {
  label: string;
  description?: string;
  value: string;
  onPress: () => void;
  displayValue: string;
  styles: any;
}

export interface SettingSwitchProps {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  trackColor?: { false: string; true: string };
  thumbColor?: string;
  styles: any;
}

export interface SignalBarsProps {
  bars: boolean[];
  color: string;
}