/** WinRT's BluetoothAddressType, the bluetoothAddressType of 'received' */
export const addressType: {
  readonly PUBLIC: number
  readonly RANDOM: number
  readonly UNSPECIFIED: number
}

/** WinRT's BluetoothLEAdvertisementType, the advertisementType of 'received' */
export const advertisementType: {
  readonly CONNECTABLE_UNDIRECTED: number
  readonly CONNECTABLE_DIRECTED: number
  readonly SCANNABLE_UNDIRECTED: number
  readonly NON_CONNECTABLE_UNDIRECTED: number
  readonly SCAN_RESPONSE: number
  readonly EXTENDED: number
}

/** WinRT's BluetoothLEAdvertisementFlags, bits of advertisement.flags */
export const advertisementFlags: {
  readonly NONE: number
  readonly LIMITED_DISCOVERABLE_MODE: number
  readonly GENERAL_DISCOVERABLE_MODE: number
  readonly CLASSIC_NOT_SUPPORTED: number
  readonly DUAL_MODE_CONTROLLER_CAPABLE: number
  readonly DUAL_MODE_HOST_CAPABLE: number
}
