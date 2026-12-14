// Customer addresses: list, add, edit, delete, set default.
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TextInput, Switch, Modal } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { EmptyState } from '@shared/components/common/EmptyState';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage, type LangEntry } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { ErrorPopup, friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { getCustomerCoordinates } from '@customer/services/customerLocationService';
import {
  listAddresses, createAddress, updateAddress, deleteAddress, setDefaultAddress,
  type Address, type AddressForm,
} from '@customer/services/accountService';
import { clearSession } from '@shared/api/client';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const EMPTY: AddressForm = { label: '', recipient_name: '', phone: '', address_line: '', city: '', latitude: null, longitude: null, is_default: false };

const STR: Record<string, LangEntry> = {
  title: { en: 'Addresses', ur: 'پتے' },
  subtitle: { en: 'Delivery addresses', ur: 'ڈیلیوری کے پتے' },
  default: { en: 'Default', ur: 'پہلے سے منتخب' },
  empty: { en: 'No addresses yet. Add one below.', ur: 'ابھی کوئی پتہ نہیں ہے۔ نیچے سے شامل کریں۔' },
  addAddress: { en: 'Add address', ur: 'پتہ شامل کریں' },
  editAddress: { en: 'Edit address', ur: 'پتے میں ترمیم کریں' },
  newAddress: { en: 'New address', ur: 'نیا پتہ' },
  defaultAddress: { en: 'Default address', ur: 'پہلے سے منتخب پتہ' },
  setDefault: { en: 'Set default', ur: 'پہلے سے منتخب کریں' },
  deleteTitle: { en: 'Delete', ur: 'حذف کریں' },
  missing: { en: 'Missing', ur: 'نامکمل' },
  labelRequired: { en: 'Enter a label (e.g. Home).', ur: 'لیبل لکھیں (مثلاً گھر)۔' },
  nameRequired: { en: "Enter the recipient's name.", ur: 'وصول کنندہ کا نام لکھیں۔' },
  phoneInvalid: { en: 'Enter a valid phone number.', ur: 'درست فون نمبر لکھیں۔' },
  addressRequired: { en: 'Enter the address.', ur: 'پتہ لکھیں۔' },
  cityRequired: { en: 'Enter the city.', ur: 'شہر لکھیں۔' },
  labelPh: { en: 'Label', ur: 'لیبل' },
  namePh: { en: 'Recipient name', ur: 'وصول کنندہ کا نام' },
  phonePh: { en: 'Phone', ur: 'فون' },
  addressPh: { en: 'Address', ur: 'پتہ' },
  cityPh: { en: 'City', ur: 'شہر' },
  useMyLocation: { en: 'Use my current location', ur: 'میری موجودہ لوکیشن استعمال کریں' },
  locationSaved: { en: 'Location captured', ur: 'لوکیشن محفوظ ہو گئی' },
  locationHint: { en: 'Save your exact location with this address so the delivery fee can be calculated.', ur: 'اس پتے کے ساتھ اپنی درست لوکیشن محفوظ کریں تاکہ ڈیلیوری فیس حساب ہو سکے۔' },
  locationDenied: { en: 'Location permission was not given. You can still save the address without a location.', ur: 'لوکیشن کی اجازت نہیں ملی۔ آپ بغیر لوکیشن کے بھی پتہ محفوظ کر سکتے ہیں۔' },
  locationBlocked: { en: 'Location is blocked for this app — allow it in Settings to save a pin. You can still save the address without a location.', ur: 'اس ایپ کے لیے لوکیشن بند ہے — پن محفوظ کرنے کے لیے سیٹنگز میں اجازت دیں۔ آپ بغیر لوکیشن کے بھی پتہ محفوظ کر سکتے ہیں۔' },
  locationServicesOff: { en: 'Device location (GPS) is off. Turn it on to save a pin, or save the address without a location.', ur: 'ڈیوائس لوکیشن (GPS) بند ہے۔ پن کے لیے اسے آن کریں، یا بغیر لوکیشن کے پتہ محفوظ کریں۔' },
  locationOnFile: { en: 'Location saved with this address', ur: 'اس پتے کے ساتھ لوکیشن محفوظ ہے' },
};

const FIELD_KEYS = ['label', 'recipient_name', 'phone', 'address_line', 'city'] as const;
const FIELD_PH: Record<string, LangEntry> = {
  label: STR.labelPh, recipient_name: STR.namePh, phone: STR.phonePh,
  address_line: STR.addressPh, city: STR.cityPh,
};

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function AddressesScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [form, setForm] = useState<AddressForm>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      setAddresses((await listAddresses()) ?? []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { setError(friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openAdd = () => { setEditing(null); setForm(EMPTY); setModalVisible(true); };
  const openEdit = (a: Address) => {
    setEditing(a);
    setForm({ label: a.label, recipient_name: a.recipient_name, phone: a.phone, address_line: a.address_line, city: a.city, latitude: a.latitude ?? null, longitude: a.longitude ?? null, is_default: !!a.is_default });
    setModalVisible(true);
  };

  const set = (k: keyof AddressForm, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  // Rider v2: capture the device position and store lat/lng with the
  // address (checkout quotes the delivery fee from it). Denial is
  // honest — the address still saves without coordinates.
  const captureLocation = async () => {
    setCapturing(true);
    try {
      const res = await getCustomerCoordinates();
      if (!res.ok) {
        setError(t(
          res.reason === 'blocked' ? STR.locationBlocked
            : res.reason === 'services_off' ? STR.locationServicesOff
              : STR.locationDenied,
        ));
        return;
      }
      setForm((f) => ({ ...f, latitude: res.coords.latitude, longitude: res.coords.longitude }));
    } finally {
      setCapturing(false);
    }
  };

  const validate = (): LangEntry | null => {
    if (!form.label.trim()) return STR.labelRequired;
    if (!form.recipient_name.trim()) return STR.nameRequired;
    if (!/^[+()\-\s\d]{7,20}$/.test(form.phone)) return STR.phoneInvalid;
    if (!form.address_line.trim()) return STR.addressRequired;
    if (!form.city.trim()) return STR.cityRequired;
    return null;
  };

  const save = async () => {
    const err = validate();
    if (err) { setError(`${t(STR.missing)} — ${t(err)}`); return; }
    setSaving(true);
    try {
      if (editing) {
        // The update endpoint rejects is_default, so send the update
        // without that field and use the dedicated set-default endpoint
        // when the user turned the default on (it was previously off).
        const { is_default, ...updateBody } = form;
        await updateAddress(editing.id, updateBody);
        if (is_default && !editing.is_default) await setDefaultAddress(editing.id);
      } else await createAddress(form);
      setModalVisible(false);
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { setError(friendlyErrorMessage(e)); }
    } finally {
      setSaving(false);
    }
  };

  const remove = (a: Address) => {
    showPopup(t(STR.deleteTitle), `${t(STR.deleteTitle)} "${a.label}"?`, [
      { text: t(STR_COMMON.cancel), style: 'cancel' },
      {
        text: t(STR_COMMON.delete), style: 'destructive',
        onPress: async () => {
          try { await deleteAddress(a.id); await load(); }
          catch (e) { if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { setError(friendlyErrorMessage(e)); } }
        },
      },
    ]);
  };

  const makeDefault = async (a: Address) => {
    try { await setDefaultAddress(a.id); await load(); }
    catch (e) { if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { setError(friendlyErrorMessage(e)); } }
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.greenText} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {addresses.map((a) => (
            <Card key={a.id} style={[styles.card, { backgroundColor: c.card }, a.is_default && styles.defaultCard]}>
              <View style={styles.row}>
                <View style={styles.info}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>{a.label}</Text>
                    {a.is_default && (
                      <View style={styles.defaultPill}>
                        <Text style={styles.defaultPillText}>{t(STR.default)}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.detail}>{a.recipient_name} — {a.phone}</Text>
                  <Text style={styles.detail}>{a.address_line}, {a.city}</Text>
                  {a.latitude != null && a.longitude != null ? (
                    <Text style={styles.detail}>{t(STR.locationOnFile)}: {a.latitude.toFixed(5)}, {a.longitude.toFixed(5)}</Text>
                  ) : null}
                </View>
              </View>
              {/* THEME 2026-12-09: Edit / Set default / Delete are real
                  compact buttons (AppButton size="sm"), never plain text
                  links — Delete keeps the red danger variant. */}
              <View style={styles.actions}>
                <View style={styles.actionBtn}>
                  <AppButton label={t(STR_COMMON.edit)} size="sm" variant="outline" onPress={() => openEdit(a)} />
                </View>
                {!a.is_default && (
                  <View style={styles.actionBtn}>
                    <AppButton label={t(STR.setDefault)} size="sm" variant="outline" onPress={() => makeDefault(a)} />
                  </View>
                )}
                <View style={styles.actionBtn}>
                  <AppButton label={t(STR_COMMON.delete)} size="sm" variant="danger" onPress={() => remove(a)} />
                </View>
              </View>
            </Card>
          ))}
          {addresses.length === 0 && (
            <EmptyState title={t(STR.empty)} />
          )}
          <AppButton label={t(STR.addAddress)} onPress={openAdd} />
        </ScrollView>
      )}

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: c.band }]}>
            <View style={styles.accentBar} />
            <Text style={styles.sheetTitle}>{editing ? t(STR.editAddress) : t(STR.newAddress)}</Text>
            {FIELD_KEYS.map((k) => (
              <TextInput
                key={k}
                style={styles.input}
                placeholder={t(FIELD_PH[k])}
                placeholderTextColor={c.textMuted}
                value={String(form[k])}
                onChangeText={(v) => set(k, v)}
                keyboardType={k === 'phone' ? 'phone-pad' : 'default'}
              />
            ))}
            <Text style={[styles.detail, { marginBottom: 8 }]}>
              {form.latitude != null && form.longitude != null
                ? `${t(STR.locationSaved)}: ${form.latitude.toFixed(5)}, ${form.longitude.toFixed(5)}`
                : t(STR.locationHint)}
            </Text>
            <View style={{ marginBottom: 12 }}>
              <AppButton label={t(STR.useMyLocation)} variant="outline" size="sm" loading={capturing} onPress={() => void captureLocation()} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t(STR.defaultAddress)}</Text>
              <Switch
                value={!!form.is_default}
                onValueChange={(v) => set('is_default', v)}
                trackColor={{ true: c.primary, false: c.border }}
              />
            </View>
            <AppButton label={editing ? t(STR_COMMON.save) : t(STR_COMMON.add)} onPress={save} loading={saving} />
            <View style={styles.cancelWrap}>
              <AppButton label={t(STR_COMMON.cancel)} variant="outline" onPress={() => setModalVisible(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 32 },
    card: { marginBottom: 16, borderWidth: 1, borderColor: c.border },
    // Default address: blue left edge + yellow Default pill.
    defaultCard: { borderLeftWidth: 4, borderLeftColor: c.secondary },
    row: { flexDirection: 'row' },
    info: { flex: 1 },
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    defaultPill: { backgroundColor: c.fillYellow, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
    defaultPillText: { fontSize: 12, fontWeight: '700', color: INK },
    detail: { fontSize: 14, color: c.textMuted, marginTop: 4 },
    actions: { flexDirection: 'row', marginTop: 12, gap: 8 },
    actionBtn: { flex: 1 },
    empty: { textAlign: 'center', color: c.textMuted, marginVertical: 24, fontSize: 15 },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
    sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, borderWidth: 1, borderBottomWidth: 0, borderColor: c.border },
    accentBar: { backgroundColor: c.secondary, borderRadius: 4, height: 8, width: 64, marginBottom: 12 },
    sheetTitle: { fontSize: 20, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 16 },
    input: {
      backgroundColor: c.greenTint, borderRadius: 16, padding: 14, marginBottom: 10,
      fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.border,
    },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12 },
    switchLabel: { fontSize: 16, color: c.text, fontWeight: '600' },
    cancelWrap: { marginTop: 8 },
  });
}
