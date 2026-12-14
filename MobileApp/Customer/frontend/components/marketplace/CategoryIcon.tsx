// Category picture-icon for dairy products (Ionicons).
// The web products table has no photo field, so each product shows the icon
// of its category: milk, yogurt, butter, ghee, paneer, and the rest.
// Falls back to keywords in the product name, then a basket icon.
import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';

function iconFor(category: string | null | undefined, name: string | null | undefined): string {
  const hay = `${category ?? ''} ${name ?? ''}`.toLowerCase();
  if (hay.includes('doodh') || hay.includes('milk')) return 'nutrition';
  if (hay.includes('dahi') || hay.includes('yogurt') || hay.includes('curd') || hay.includes('lassi')) return 'cafe';
  if (hay.includes('makhan') || hay.includes('butter')) return 'cube';
  if (hay.includes('ghee')) return 'flame';
  if (hay.includes('paneer') || hay.includes('cheese')) return 'grid';
  if (hay.includes('cream') || hay.includes('malai')) return 'ice-cream';
  if (hay.includes('meat')) return 'fast-food';
  if (hay.includes('egg')) return 'egg';
  if (hay.includes('sab') || hay.includes('all')) return 'storefront';
  return 'basket';
}

export function CategoryIcon({ category, name, size = 28, color }: {
  category?: string | null;
  name?: string | null;
  size?: number;
  color?: string;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  return <Ionicons name={iconFor(category, name) as any} size={size} color={color ?? c.primary} />;
}
