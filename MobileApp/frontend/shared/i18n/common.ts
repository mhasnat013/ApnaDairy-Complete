// Common words shared by every screen. Each entry is { en, ur } in natural
// Urdu script; render with t(STR_COMMON.x) from useLanguage().
import type { LangEntry } from '@shared/i18n/LanguageContext';

export const STR_COMMON: Record<string, LangEntry> = {
  cancel: { en: 'Cancel', ur: 'منسوخ کریں' },
  save: { en: 'Save', ur: 'محفوظ کریں' },
  back: { en: 'Back', ur: 'واپس' },
  loading: { en: 'Loading…', ur: 'لوڈ ہو رہا ہے…' },
  retry: { en: 'Retry', ur: 'دوبارہ کوشش کریں' },
  error: { en: 'Error', ur: 'خرابی' },
  search: { en: 'Search', ur: 'تلاش کریں' },
  close: { en: 'Close', ur: 'بند کریں' },
  yes: { en: 'Yes', ur: 'جی ہاں' },
  no: { en: 'No', ur: 'نہیں' },
  done: { en: 'Done', ur: 'مکمل' },
  edit: { en: 'Edit', ur: 'ترمیم کریں' },
  delete: { en: 'Delete', ur: 'حذف کریں' },
  add: { en: 'Add', ur: 'شامل کریں' },
  viewAll: { en: 'View all', ur: 'سب دیکھیں' },
  logout: { en: 'Logout', ur: 'لاگ آؤٹ' },
  settings: { en: 'Settings', ur: 'ترتیبات' },
  help: { en: 'Help', ur: 'مدد' },
  home: { en: 'Home', ur: 'ہوم' },
  orders: { en: 'Orders', ur: 'آرڈرز' },
  profile: { en: 'Profile', ur: 'پروفائل' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  language: { en: 'Language', ur: 'زبان' },
  security: { en: 'Security', ur: 'سیکیورٹی' },
  darkMode: { en: 'Dark Mode', ur: 'ڈارک موڈ' },
  lightMode: { en: 'Light Mode', ur: 'لائٹ موڈ' },
  english: { en: 'English', ur: 'انگریزی' },
  urdu: { en: 'Urdu', ur: 'اردو' },
};
