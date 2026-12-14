// Manager / SuperAdmin portal preferences: light-dark theme + EN/UR.
// Web had neither before (mobile has full EN+UR); this covers the portal
// chrome — sidebar nav, toggles, chat — and sets dir=rtl for Urdu so
// every page lays out correctly. Page body copy stays English until it
// is translated page by page; nothing is machine-faked.
import { createContext, useContext, useEffect, useState } from 'react'

const PortalContext = createContext({ theme: 'light', lang: 'en', toggleTheme: () => {}, toggleLang: () => {}, t: (s) => s })

const UR = {
  Overview: 'جائزہ', Approvals: 'منظوریاں', Riders: 'رائیڈرز', Users: 'صارفین', Admins: 'ایڈمنز',
  'Bulk market': 'تھوک مارکیٹ', Billing: 'بلنگ', 'Market rates': 'مارکیٹ ریٹ', 'IoT devices': 'آئی او ٹی آلات',
  Analytics: 'تجزیات', 'Audit log': 'آڈٹ لاگ', 'Complaints & support': 'شکایات و مدد',
  'Milk collection': 'دودھ کی وصولی', Farmers: 'کسان', Inventory: 'اسٹاک', 'My shop': 'میری دکان',
  'Shop orders': 'دکان کے آرڈر', 'Customer chats': 'کسٹمر چیٹ', 'Bulk requests': 'تھوک درخواستیں',
  'Bulk orders': 'تھوک آرڈر', 'IoT readings': 'آئی او ٹی ریڈنگ', 'AI price engine': 'اے آئی قیمت',
  Support: 'مدد', Help: 'رہنمائی', Products: 'مصنوعات', Marketplace: 'مارکیٹ', Requirements: 'ضروریات',
  'My requirements': 'میری ضروریات', 'New requirement': 'نئی ضرورت', 'Coming soon': 'جلد آ رہا ہے',
  'My account': 'میرا اکاؤنٹ', 'Sign out': 'سائن آؤٹ', 'Dark mode': 'ڈارک موڈ', 'Light mode': 'لائٹ موڈ',
  'Customer': 'کسٹمر', 'Rider': 'رائیڈر', 'Manager': 'مینیجر', 'You · Manager': 'آپ · مینیجر',
  'Send': 'بھیجیں', 'Sending…': 'بھیجا جا رہا ہے…', 'Write as the shop manager…': 'دکان کے مینیجر کے طور پر لکھیں…',
  'Write a message': 'پیغام لکھیں', 'This chat is closed. No new messages can be sent.': 'یہ چیٹ بند ہے۔ نیا پیغام نہیں بھیجا جا سکتا۔',
  'Live order chats': 'لائیو آرڈر چیٹ',
  'You, the customer and the rider in one thread while the order is being delivered. It closes and its messages are cleared on delivery or cancellation.':
    'ڈیلیوری کے دوران آپ، کسٹمر اور رائیڈر ایک ہی تھریڈ میں۔ ڈیلیوری یا منسوخی پر چیٹ بند ہو کر پیغامات صاف ہو جاتے ہیں۔',
  'No live order chats': 'کوئی لائیو آرڈر چیٹ نہیں',
  'When an order is being prepared or delivered, its three-way chat appears here.': 'جب آرڈر تیار یا ڈیلیور ہو رہا ہو تو اس کی سہ فریقی چیٹ یہاں آئے گی۔',
  'Open order chat': 'آرڈر چیٹ کھولیں', 'Direct customer chats': 'براہِ راست کسٹمر چیٹ',
}

const stored = (k, fallback) => { try { return localStorage.getItem(k) || fallback } catch { return fallback } }

export function PortalProvider({ children }) {
  const [theme, setTheme] = useState(() => stored('apnadairy-portal-theme', 'light'))
  const [lang, setLang] = useState(() => stored('apnadairy-portal-lang', 'en'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = lang === 'ur' ? 'ur' : 'en'
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr'
    try { localStorage.setItem('apnadairy-portal-theme', theme); localStorage.setItem('apnadairy-portal-lang', lang) } catch { /* private mode */ }
  }, [theme, lang])
  const value = {
    theme, lang,
    toggleTheme: () => setTheme((v) => (v === 'dark' ? 'light' : 'dark')),
    toggleLang: () => setLang((v) => (v === 'ur' ? 'en' : 'ur')),
    t: (s) => (lang === 'ur' ? UR[s] ?? s : s),
  }
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>
}

export const usePortal = () => useContext(PortalContext)
