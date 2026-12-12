import React from 'react';
import {
  Utensils,
  Home,
  ShoppingBag,
  Car,
  Film,
  Zap,
  HeartPulse,
  GraduationCap,
  Package,
  BadgeDollarSign,
  TrendingUp,
  ShieldCheck,
  Plane,
  Target,
  Gem,
  Baby,
  Compass,
  Building2,
  CreditCard,
  Landmark,
  Banknote,
  Coins,
  Receipt,
  Repeat,
  Smartphone,
  ShoppingBasket,
  Briefcase,
  Percent,
  Wallet,
  LucideIcon,
} from 'lucide-react';
import { Category } from '../types';

interface CategoryIconProps {
  category?: Category | string;
  iconName?: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showBackground?: boolean;
  color?: string;
}

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Groceries: ShoppingBasket,
  Rent: Home,
  'Housing & Rent': Home,
  'Food & Dining': Utensils,
  'EMI & Loans': Landmark,
  Insurance: ShieldCheck,
  'SIP & Investments': TrendingUp,
  Subscriptions: Repeat,
  'UPI Transfers': Smartphone,
  'Bills & Utilities': Zap,
  Transportation: Car,
  Shopping: ShoppingBag,
  'Health & Medical': HeartPulse,
  Education: GraduationCap,
  Entertainment: Film,
  Salary: BadgeDollarSign,
  'Salary & Income': BadgeDollarSign,
  Freelance: Briefcase,
  Interest: Percent,
  'Other Income': Wallet,
  Other: Package,
};

export const ICON_NAME_MAP: Record<string, LucideIcon> = {
  Utensils,
  Home,
  ShoppingBag,
  ShoppingBasket,
  Car,
  Film,
  Zap,
  HeartPulse,
  GraduationCap,
  MoreHorizontal: Package,
  Package,
  BadgeDollarSign,
  TrendingUp,
  ShieldCheck,
  Plane,
  Target,
  Gem,
  Baby,
  Compass,
  Building2,
  CreditCard,
  Landmark,
  Banknote,
  Coins,
  Receipt,
  Repeat,
  Smartphone,
  Briefcase,
  Percent,
  Wallet,
};

export const CUSTOM_CATEGORY_ICON_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'ShoppingBasket', label: 'Groceries' },
  { id: 'Utensils', label: 'Dining' },
  { id: 'Home', label: 'Home' },
  { id: 'Landmark', label: 'Loan / EMI' },
  { id: 'ShieldCheck', label: 'Insurance' },
  { id: 'TrendingUp', label: 'Investments' },
  { id: 'Repeat', label: 'Subscriptions' },
  { id: 'Smartphone', label: 'UPI / Mobile' },
  { id: 'Zap', label: 'Utilities' },
  { id: 'Car', label: 'Transport' },
  { id: 'ShoppingBag', label: 'Shopping' },
  { id: 'HeartPulse', label: 'Health' },
  { id: 'GraduationCap', label: 'Education' },
  { id: 'Plane', label: 'Travel' },
  { id: 'BadgeDollarSign', label: 'Income' },
  { id: 'Briefcase', label: 'Freelance' },
  { id: 'Coins', label: 'Savings' },
  { id: 'Package', label: 'General' },
];

export const CUSTOM_CATEGORY_COLOR_OPTIONS: string[] = [
  '#059669',
  '#0284C7',
  '#F97316',
  '#E11D48',
  '#7C3AED',
  '#0D9488',
  '#D97706',
  '#2563EB',
  '#EC4899',
  '#475569',
];

const SIZE_MAP = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
  xl: 'w-6 h-6',
};

const CONTAINER_SIZE_MAP = {
  xs: 'w-5 h-5',
  sm: 'w-7 h-7',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
  xl: 'w-13 h-13',
};

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  category = 'Other',
  iconName,
  className = '',
  size = 'md',
  showBackground = false,
  color,
}) => {
  let IconComponent = Package;

  if (iconName && ICON_NAME_MAP[iconName]) {
    IconComponent = ICON_NAME_MAP[iconName];
  } else if (CATEGORY_ICONS[category]) {
    IconComponent = CATEGORY_ICONS[category];
  } else if (ICON_NAME_MAP[category]) {
    IconComponent = ICON_NAME_MAP[category];
  }

  const iconClasses = `${SIZE_MAP[size]} shrink-0`;

  if (showBackground) {
    const containerClasses = `${CONTAINER_SIZE_MAP[size]} rounded-xl flex items-center justify-center shrink-0 transition-transform ${className}`;
    const bgStyle = color ? { backgroundColor: `${color}18`, color: color } : undefined;

    return (
      <div
        className={`${containerClasses} ${!color ? 'bg-slate-100 text-slate-700' : ''}`}
        style={bgStyle}
        aria-hidden="true"
      >
        <IconComponent className={iconClasses} />
      </div>
    );
  }

  return <IconComponent className={`${iconClasses} ${className}`} aria-hidden="true" />;
};

export const MilestoneIcon: React.FC<{
  iconKey?: string;
  category?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ iconKey, category, size = 'md', className = '' }) => {
  let Icon = Target;

  const key = iconKey || category || '';
  if (key.includes('Safety') || key.includes('Emergency') || key === 'ShieldCheck') {
    Icon = ShieldCheck;
  } else if (key.includes('Vacation') || key.includes('Travel') || key === 'Plane') {
    Icon = Plane;
  } else if (key.includes('Vehicle') || key.includes('Car') || key === 'Car') {
    Icon = Car;
  } else if (key.includes('Home') || key.includes('House') || key === 'Home') {
    Icon = Home;
  } else if (key.includes('Education') || key.includes('College') || key === 'GraduationCap') {
    Icon = GraduationCap;
  } else if (key.includes('Freedom') || key.includes('Retirement') || key === 'Compass') {
    Icon = Compass;
  } else if (key.includes('Wedding') || key === 'Gem') {
    Icon = Gem;
  } else if (key.includes('Baby') || key === 'Baby') {
    Icon = Baby;
  }

  const sizeClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return <Icon className={`${sizeClass} ${className}`} aria-hidden="true" />;
};
