import React from 'react';
import {
  Award,
  Cake,
  Camera,
  ChefHat,
  Coffee,
  Compass,
  Crown,
  Film,
  Flame,
  Footprints,
  Gamepad2,
  Gem,
  Heart,
  Map,
  Mountain,
  Music,
  PenLine,
  Repeat,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Tent,
  Trophy,
  User,
  Utensils,
  Wine,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  // Clean vector keys
  utensils: Utensils,
  footprints: Footprints,
  mountain: Mountain,
  tent: Tent,
  compass: Compass,
  sparkles: Sparkles,
  'shopping-bag': ShoppingBag,
  coffee: Coffee,
  wine: Wine,
  film: Film,
  sun: Sun,
  gamepad: Gamepad2,
  heart: Heart,
  music: Music,
  camera: Camera,
  crown: Crown,
  award: Award,
  trophy: Trophy,
  flame: Flame,
  gem: Gem,
  map: Map,
  cake: Cake,
  'chef-hat': ChefHat,
  'pen-line': PenLine,
  repeat: Repeat,
  star: Star,
  user: User,

  // Backward-compatible mapping for any emoji stored in existing SQL rows
  '🍽️': Utensils,
  '🥾': Footprints,
  '🏔️': Mountain,
  '🏕️': Tent,
  '✈️': Compass,
  '🎉': Sparkles,
  '🛍️': ShoppingBag,
  '☕': Coffee,
  '🍸': Wine,
  '🎬': Film,
  '🏖️': Sun,
  '🎮': Gamepad2,
  '💖': Heart,
  '✨': Sparkles,
  '💍': Gem,
  '🎂': Cake,
  '👨‍🍳': ChefHat,
  '🥂': Wine,
  '💎': Gem,
  '🧭': Compass,
  '🗺️': Map,
  '📸': Camera,
  '✍️': PenLine,
  '👑': Crown,
  '💯': Award,
  '🔥': Flame,
  '🔄': Repeat,
  '🌈': Sparkles,
  '🧍': User,
};

export const CATEGORY_ICON_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'utensils', label: 'Gastronomía' },
  { key: 'footprints', label: 'Trekking' },
  { key: 'mountain', label: 'Montaña' },
  { key: 'tent', label: 'Naturaleza' },
  { key: 'compass', label: 'Viajes' },
  { key: 'sparkles', label: 'Eventos' },
  { key: 'shopping-bag', label: 'Compras' },
  { key: 'coffee', label: 'Café' },
  { key: 'wine', label: 'Vinos / Bar' },
  { key: 'film', label: 'Cine' },
  { key: 'music', label: 'Conciertos' },
  { key: 'sun', label: 'Playa' },
  { key: 'heart', label: 'Pareja' },
  { key: 'camera', label: 'Fotos' },
  { key: 'gamepad', label: 'Juegos' },
];

interface AppIconProps {
  name?: string | null;
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 16,
  strokeWidth = 1.75,
  className = '',
  style,
}) => {
  const key = (name || '').trim();
  const IconComp = ICON_MAP[key] || ICON_MAP[key.toLowerCase()] || Sparkles;
  return <IconComp size={size} strokeWidth={strokeWidth} className={className} style={style} />;
};
