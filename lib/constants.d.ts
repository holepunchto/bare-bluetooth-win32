/** WinRT's BluetoothAddressType, the bluetoothAddressType of 'received' */
export const addressType: {
  readonly PUBLIC: number
  readonly RANDOM: number
  readonly UNSPECIFIED: number
}

/** WinRT's BluetoothConnectionStatus, the connectionStatus of BluetoothLEDevice */
export const connectionStatus: {
  readonly DISCONNECTED: number
  readonly CONNECTED: number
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

/** WinRT's BluetoothLEAdvertisementDataTypes, the dataType of each data section */
export const advertisementDataType: {
  readonly FLAGS: number
  readonly INCOMPLETE_SERVICE_16BIT_UUIDS: number
  readonly COMPLETE_SERVICE_16BIT_UUIDS: number
  readonly INCOMPLETE_SERVICE_32BIT_UUIDS: number
  readonly COMPLETE_SERVICE_32BIT_UUIDS: number
  readonly INCOMPLETE_SERVICE_128BIT_UUIDS: number
  readonly COMPLETE_SERVICE_128BIT_UUIDS: number
  readonly SHORTENED_LOCAL_NAME: number
  readonly COMPLETE_LOCAL_NAME: number
  readonly TX_POWER_LEVEL: number
  readonly PERIPHERAL_CONNECTION_INTERVAL_RANGE: number
  readonly SERVICE_SOLICITATION_16BIT_UUIDS: number
  readonly SERVICE_SOLICITATION_32BIT_UUIDS: number
  readonly SERVICE_SOLICITATION_128BIT_UUIDS: number
  readonly SERVICE_DATA_16BIT_UUIDS: number
  readonly SERVICE_DATA_32BIT_UUIDS: number
  readonly SERVICE_DATA_128BIT_UUIDS: number
  readonly PUBLIC_TARGET_ADDRESS: number
  readonly RANDOM_TARGET_ADDRESS: number
  readonly APPEARANCE: number
  readonly ADVERTISING_INTERVAL: number
  readonly MANUFACTURER_SPECIFIC_DATA: number
}
