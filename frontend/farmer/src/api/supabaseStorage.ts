import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** supabase-js auth storage adapter. Native: SecureStore (survives app kill,
 *  which is what the PKCE code_verifier needs). Web: localStorage (supabase-js
 *  default behaviour — this adapter is only passed on native). */
export const supabaseSecureStoreAdapter = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export const isWeb = Platform.OS === 'web';
