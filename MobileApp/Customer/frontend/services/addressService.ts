// Address service — customer delivery addresses (customer-isolated server-side).
import { b2cGet, b2cPost, b2cPut, b2cDelete } from '@shared/api/b2cClient';
import type { Address, AddressInput } from '@customer/types/customerModels';

// FIX: a null/non-array payload normalizes to [] (checkout screen reads
// the list with .find, which must never run on null).
export async function listAddresses(): Promise<Address[]> {
  const list = await b2cGet<Address[]>('/api/v1/customer/addresses/');
  return Array.isArray(list) ? list : [];
}

/** Create a new address. */
export async function createAddress(input: AddressInput): Promise<Address> {
  if (!input.label.trim() || !input.recipient_name.trim() || !input.address_line.trim() || !input.city.trim()) {
    throw new Error('Please fill in all required address fields.');
  }
  return b2cPost<Address>('/api/v1/customer/addresses/', input);
}

/** Partial update of an address. */
export async function updateAddress(
  addressId: string,
  input: Partial<AddressInput>,
): Promise<Address> {
  return b2cPut<Address>(`/api/v1/customer/addresses/${encodeURIComponent(addressId)}`, input);
}

/** Delete an address. */
export async function deleteAddress(addressId: string): Promise<void> {
  await b2cDelete<void>(`/api/v1/customer/addresses/${encodeURIComponent(addressId)}`);
}

/** Mark an address as the default. */
export async function setDefaultAddress(addressId: string): Promise<Address> {
  return b2cPost<Address>(
    `/api/v1/customer/addresses/${encodeURIComponent(addressId)}/set-default`,
    {},
  );
}
