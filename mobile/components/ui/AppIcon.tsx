/**
 * TrọCare Mobile — Unified Phosphor + Lucide SVG Icon System (PO P0 Upgrade)
 * - Primary navigation, finance, header & action icons powered by `phosphor-react-native`
 *   with handcrafted `regular`, `bold`, `fill`, and `duotone` optical paths.
 * - Full backward-compatible Lucide fallback for all legacy icon names across 57 screens.
 */

import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  ArrowDownLeft as PhArrowDownLeft,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowUpRight as PhArrowUpRight,
  ArrowsLeftRight as PhArrowsLeftRight,
  Bed as PhBed,
  Bell as PhBell,
  Buildings as PhBuildings,
  CalendarBlank as PhCalendarBlank,
  CaretDown as PhCaretDown,
  CaretLeft as PhCaretLeft,
  CaretRight as PhCaretRight,
  CaretUp as PhCaretUp,
  ChartBar as PhChartBar,
  ChatCircleDots as PhChatCircleDots,
  Check as PhCheck,
  CheckCircle as PhCheckCircle,
  Clock as PhClock,
  CloudSlash as PhCloudSlash,
  Copy as PhCopy,
  CreditCard as PhCreditCard,
  CurrencyCircleDollar as PhCurrencyCircleDollar,
  DotsThree as PhDotsThree,
  DownloadSimple as PhDownloadSimple,
  Eye as PhEye,
  EyeSlash as PhEyeSlash,
  FilePlus as PhFilePlus,
  FileText as PhFileText,
  FileXls as PhFileXls,
  Funnel as PhFunnel,
  GearSix as PhGearSix,
  House as PhHouse,
  Lightning as PhLightning,
  MagnifyingGlass as PhMagnifyingGlass,
  MapPin as PhMapPin,
  Money as PhMoney,
  Moon as PhMoon,
  NotePencil as PhNotePencil,
  Phone as PhPhone,
  Plus as PhPlus,
  QrCode as PhQrCode,
  Receipt as PhReceipt,
  ShareNetwork as PhShareNetwork,
  ShieldCheck as PhShieldCheck,
  SignOut as PhSignOut,
  SlidersHorizontal as PhSlidersHorizontal,
  SquaresFour as PhSquaresFour,
  Stack as PhStack,
  Sun as PhSun,
  Trash as PhTrash,
  User as PhUser,
  Users as PhUsers,
  Wallet as PhWallet,
  WarningCircle as PhWarningCircle,
  Wrench as PhWrench,
  X as PhX,
  type Icon as PhosphorIcon,
  type IconWeight,
} from 'phosphor-react-native';
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bike,
  Bookmark,
  Box,
  Calculator,
  Camera,
  CheckCheck,
  CheckSquare,
  Circle,
  CircleArrowDown,
  CircleArrowUp,
  CircleDot,
  CircleHelp,
  CirclePlus,
  CircleX,
  Droplets,
  FolderOpen,
  Gauge,
  Hourglass,
  Info,
  KeyRound,
  Link2,
  List,
  Lock,
  Mail,
  Map,
  MessagesSquare,
  Navigation,
  Paperclip,
  Pause,
  PieChart,
  Play,
  Printer,
  RefreshCw,
  ScanLine,
  Send,
  Server,
  Share,
  Shield,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Square,
  Star,
  Tag,
  ToggleLeft,
  ToggleRight,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  UserPlus,
  Wifi,
  type LucideIcon,
} from 'lucide-react-native';

/**
 * Handcrafted Phosphor icons supporting true `regular`, `bold`, `fill`, and `duotone` weights.
 * Replaces thin muddy Lucide icons on every core tab, header, action tile & financial row.
 */
const PHOSPHOR_MAP: Record<string, PhosphorIcon> = {
  // Primary 5-Tab Navigation & Core Entities
  house: PhHouse,
  home: PhHouse,
  'home-outline': PhHouse,
  building: PhBuildings,
  business: PhBuildings,
  'business-outline': PhBuildings,
  'receipt-text': PhReceipt,
  receipt: PhReceipt,
  'receipt-outline': PhReceipt,
  wallet: PhWallet,
  'wallet-outline': PhWallet,
  'layout-grid': PhSquaresFour,
  grid: PhSquaresFour,
  'grid-outline': PhSquaresFour,
  person: PhUser,
  'person-outline': PhUser,
  people: PhUsers,
  'people-outline': PhUsers,

  // Finance, Billing & Cashflow (fixes muddy HandCoins & backwards arrows)
  money: PhMoney,
  cash: PhMoney,
  'cash-outline': PhMoney,
  banknote: PhMoney,
  'hand-coins': PhMoney,
  'currency-dollar': PhCurrencyCircleDollar,
  'card-outline': PhCreditCard,
  'credit-card': PhCreditCard,
  'file-plus': PhFilePlus,
  'file-pen': PhNotePencil,
  'create-outline': PhNotePencil,
  'file-spreadsheet': PhFileXls,
  'file-xls': PhFileXls,
  'document-text': PhFileText,
  'document-text-outline': PhFileText,
  'arrow-down-left': PhArrowDownLeft,
  'arrow-up-right': PhArrowUpRight,
  'arrows-left-right': PhArrowsLeftRight,
  'swap-horizontal': PhArrowsLeftRight,
  'swap-horizontal-outline': PhArrowsLeftRight,
  'shield-checkmark-outline': PhShieldCheck,
  'shield-check': PhShieldCheck,

  // Utilities, QR, Reports & Comms
  flash: PhLightning,
  'flash-outline': PhLightning,
  'qr-code': PhQrCode,
  'qr-code-outline': PhQrCode,
  'bar-chart': PhChartBar,
  'bar-chart-outline': PhChartBar,
  'stats-chart-outline': PhChartBar,
  'message-circle': PhChatCircleDots,
  'chatbubble-ellipses-outline': PhChatCircleDots,
  call: PhPhone,
  'call-outline': PhPhone,

  // Headers, Controls & System
  'notifications-outline': PhBell,
  bell: PhBell,
  'dots-three': PhDotsThree,
  'search-outline': PhMagnifyingGlass,
  'funnel-outline': PhFunnel,
  sliders: PhSlidersHorizontal,
  'options-outline': PhSlidersHorizontal,
  settings: PhGearSix,
  'settings-outline': PhGearSix,
  'log-out-outline': PhSignOut,
  'download-outline': PhDownloadSimple,
  download: PhDownloadSimple,
  'share-social-outline': PhShareNetwork,
  'copy-outline': PhCopy,
  'trash-outline': PhTrash,
  calendar: PhCalendarBlank,
  'calendar-outline': PhCalendarBlank,
  'location-outline': PhMapPin,
  'bed-outline': PhBed,
  'layers-outline': PhStack,
  'construct-outline': PhWrench,
  'time-outline': PhClock,
  'cloud-offline-outline': PhCloudSlash,

  // Chevrons, Chevrons, Eyes, Status & Theme
  add: PhPlus,
  close: PhX,
  'close-outline': PhX,
  checkmark: PhCheck,
  'checkmark-outline': PhCheck,
  'checkmark-sharp': PhCheck,
  'checkmark-circle': PhCheckCircle,
  'checkmark-circle-outline': PhCheckCircle,
  'alert-circle': PhWarningCircle,
  'alert-circle-outline': PhWarningCircle,
  'chevron-back': PhCaretLeft,
  'chevron-forward': PhCaretRight,
  'chevron-down': PhCaretDown,
  'chevron-up': PhCaretUp,
  'arrow-forward-outline': PhArrowRight,
  'arrow-back-outline': PhArrowLeft,
  'eye-outline': PhEye,
  'eye-off-outline': PhEyeSlash,
  sunny: PhSun,
  'sunny-outline': PhSun,
  moon: PhMoon,
  'moon-outline': PhMoon,
};

/** Long-tail Lucide icons kept for full compatibility across all 57 screens */
const LUCIDE_FALLBACK_MAP = {
  'add-circle': CirclePlus,
  'add-circle-outline': CirclePlus,
  'alarm-outline': AlarmClock,
  'arrow-down': ArrowDown,
  'arrow-down-circle': CircleArrowDown,
  'arrow-down-outline': ArrowDown,
  'arrow-up': ArrowUp,
  'arrow-up-circle': CircleArrowUp,
  'arrow-up-outline': ArrowUp,
  'bicycle-outline': Bike,
  bike: Bike,
  'bookmark-outline': Bookmark,
  calculator: Calculator,
  'camera-outline': Camera,
  'cart-outline': ShoppingCart,
  'chatbubbles-outline': MessagesSquare,
  checkbox: CheckSquare,
  'checkmark-done-outline': CheckCheck,
  'close-circle': CircleX,
  'close-circle-outline': CircleX,
  'cube-outline': Box,
  'document-attach-outline': Paperclip,
  'folder-open-outline': FolderOpen,
  'help-circle-outline': CircleHelp,
  'hourglass-outline': Hourglass,
  'information-circle': Info,
  'information-circle-outline': Info,
  'key-outline': KeyRound,
  'link-outline': Link2,
  'list-outline': List,
  'lock-closed-outline': Lock,
  'mail-outline': Mail,
  'map-outline': Map,
  'navigate-outline': Navigation,
  'paper-plane-outline': Send,
  'pause-outline': Pause,
  'person-add-outline': UserPlus,
  'phone-portrait-outline': Smartphone,
  'pie-chart': PieChart,
  'play-outline': Play,
  'pricetag-outline': Tag,
  'print-outline': Printer,
  'radio-button-on': CircleDot,
  'refresh-outline': RefreshCw,
  'scan-outline': ScanLine,
  send: Send,
  'send-outline': Send,
  'server-outline': Server,
  'share-outline': Share,
  'shield-outline': Shield,
  'sparkles-outline': Sparkles,
  'speedometer-outline': Gauge,
  'square-outline': Square,
  'star-outline': Star,
  'swap-vertical-outline': ArrowUpDown,
  'sync-circle': RefreshCw,
  'sync-outline': RefreshCw,
  toggle: ToggleRight,
  'toggle-outline': ToggleLeft,
  'trending-down': TrendingDown,
  'trending-up': TrendingUp,
  'trending-up-outline': TrendingUp,
  warning: TriangleAlert,
  'warning-outline': TriangleAlert,
  water: Droplets,
  'water-outline': Droplets,
  'wifi-outline': Wifi,
} as const satisfies Record<string, LucideIcon>;

const ALL_ICON_NAMES = {
  ...PHOSPHOR_MAP,
  ...LUCIDE_FALLBACK_MAP,
};

export type AppIconName = keyof typeof PHOSPHOR_MAP | keyof typeof LUCIDE_FALLBACK_MAP;

export type AppIconProps = {
  name: AppIconName | (string & {});
  size?: number;
  color?: string;
  /** Phosphor native weight: 'regular' | 'bold' | 'fill' | 'duotone' */
  weight?: IconWeight;
  /** Legacy convenience prop: maps to Phosphor 'duotone' */
  duotone?: boolean;
  /** Legacy convenience prop: maps to Phosphor 'fill' */
  filled?: boolean;
  strokeWidth?: number;
  fillOpacity?: number;
  style?: StyleProp<ViewStyle>;
};

export function AppIcon({
  name,
  size = 20,
  color = '#171721',
  weight,
  duotone,
  filled,
  strokeWidth,
  style,
}: AppIconProps) {
  const key = String(name);
  const PhosphorComp = PHOSPHOR_MAP[key];

  if (PhosphorComp) {
    const resolvedWeight: IconWeight =
      weight ?? (filled ? 'fill' : duotone ? 'duotone' : 'regular');
    return (
      <PhosphorComp
        size={size}
        color={color}
        weight={resolvedWeight}
        style={style as any}
      />
    );
  }

  const LucideComp: LucideIcon =
    (LUCIDE_FALLBACK_MAP as Record<string, LucideIcon>)[key] ?? Circle;
  const resolvedStroke = strokeWidth ?? (size <= 16 ? 2.0 : 1.85);

  return (
    <LucideComp
      size={size}
      color={color}
      strokeWidth={resolvedStroke}
      style={style as any}
    />
  );
}

/** Drop-in alias preserving `.glyphMap` typing compatibility */
export const IoniconsCompat = Object.assign(AppIcon, {
  glyphMap: ALL_ICON_NAMES,
});

export default AppIcon;
