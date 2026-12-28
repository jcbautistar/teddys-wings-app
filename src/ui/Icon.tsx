import {
  Ban,
  Banknote,
  Bell,
  Bike,
  ChefHat,
  ChevronLeft,
  CircleCheck,
  Clock,
  Coins,
  CreditCard,
  Crown,
  Drumstick,
  Flame,
  Gift,
  History,
  House,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  PackageX,
  Phone,
  QrCode,
  ReceiptText,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  TicketPercent,
  TriangleAlert,
  Undo2,
  User,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { colors } from '@/ui/theme';

/** Un solo juego de iconos vectoriales para toda la app (sin emojis del sistema). */
const ICONS = {
  home: House,
  menu: UtensilsCrossed,
  orders: ReceiptText,
  star: Star,
  account: User,
  pin: MapPin,
  gift: Gift,
  bike: Bike,
  card: CreditCard,
  cash: Banknote,
  clock: Clock,
  check: CircleCheck,
  phone: Phone,
  message: MessageCircle,
  map: MapIcon,
  alert: TriangleAlert,
  bag: ShoppingBag,
  chef: ChefHat,
  bell: Bell,
  chicken: Drumstick,
  back: ChevronLeft,
  cancel: Ban,
  cart: ShoppingCart,
  coins: Coins,
  coupon: TicketPercent,
  flame: Flame,
  history: History,
  owner: Crown,
  qr: QrCode,
  refund: Undo2,
  soldout: PackageX,
  store: Store,
  team: Users,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color = colors.brown, strokeWidth = 2, filled = false }: { name: IconName; size?: number; color?: string; strokeWidth?: number; filled?: boolean }) {
  const Cmp = ICONS[name];
  return <Cmp size={size} color={color} strokeWidth={strokeWidth} fill={filled ? color : 'none'} />;
}

/** Icono + texto en una línea: reemplaza al emoji que iba antes de la frase. */
export function IconLabel({
  icon,
  children,
  color = colors.brown,
  size = 18,
  style,
  textStyle,
  iconColor,
}: {
  icon: IconName;
  children: React.ReactNode;
  color?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  iconColor?: string;
}) {
  const flat = StyleSheet.flatten(textStyle) as TextStyle | undefined;
  const textColor = (flat?.color as string | undefined) ?? color;
  return (
    <View style={[styles.row, style]}>
      <View style={styles.iconBox}>
        <Icon name={icon} size={size} color={iconColor ?? textColor} filled={icon === 'star'} />
      </View>
      <Text style={[{ color: textColor, flexShrink: 1 }, textStyle]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  iconBox: { marginRight: 8 },
});
