/**
 * WinRT's `BluetoothAddressType`, used by `BluetoothLEDevice.fromBluetoothAddressAsync()`,
 * `BluetoothLEDevice.bluetoothAddressType`, and `'received'` (`bluetoothAddressType`).
 */
export const addressType: {
  readonly PUBLIC: number
  readonly RANDOM: number
  readonly UNSPECIFIED: number
}

/** WinRT's `BluetoothConnectionStatus`, the `connectionStatus` of `BluetoothLEDevice`. */
export const connectionStatus: {
  readonly DISCONNECTED: number
  readonly CONNECTED: number
}

/**
 * WinRT's `GattCommunicationStatus`, the `status` of `GattDeviceServicesResult`,
 * `GattCharacteristicsResult`, `GattReadResult`, `GattWriteResult`, and
 * `GattClientNotificationResult`.
 */
export const gattCommunicationStatus: {
  readonly SUCCESS: number
  readonly UNREACHABLE: number
  readonly PROTOCOL_ERROR: number
  readonly ACCESS_DENIED: number
}

/**
 * WinRT's `BluetoothCacheMode`, the `cacheMode` of the GATT discovery calls and
 * `GattCharacteristic.readValueAsync()`.
 */
export const cacheMode: {
  readonly CACHED: number
  readonly UNCACHED: number
}

/**
 * WinRT's `GattCharacteristicProperties` (flags), the `characteristicProperties` bitmask of
 * `GattCharacteristic`, `GattLocalCharacteristic`, and `GattLocalCharacteristicParameters`.
 */
export const characteristicProperties: {
  readonly NONE: number
  readonly BROADCAST: number
  readonly READ: number
  readonly WRITE_WITHOUT_RESPONSE: number
  readonly WRITE: number
  readonly NOTIFY: number
  readonly INDICATE: number
  readonly AUTHENTICATED_SIGNED_WRITES: number
  readonly EXTENDED_PROPERTIES: number
  readonly RELIABLE_WRITES: number
  readonly WRITABLE_AUXILIARIES: number
}

/**
 * WinRT's `GattWriteOption`, the `writeOption` of `GattCharacteristic.writeValueWithResultAsync()`.
 */
export const writeOption: {
  readonly WRITE_WITH_RESPONSE: number
  readonly WRITE_WITHOUT_RESPONSE: number
}

/**
 * WinRT's `GattClientCharacteristicConfigurationDescriptorValue`, the `value` of
 * `GattCharacteristic.writeClientCharacteristicConfigurationDescriptorWithResultAsync()`.
 */
export const clientCharacteristicConfigurationDescriptorValue: {
  readonly NONE: number
  readonly NOTIFY: number
  readonly INDICATE: number
}

/**
 * WinRT's `GattProtectionLevel`, the `readProtectionLevel` and `writeProtectionLevel` of
 * `GattLocalCharacteristic` and `GattLocalCharacteristicParameters`.
 */
export const protectionLevel: {
  readonly PLAIN: number
  readonly AUTHENTICATION_REQUIRED: number
  readonly ENCRYPTION_REQUIRED: number
  readonly ENCRYPTION_AND_AUTHENTICATION_REQUIRED: number
}

/** WinRT's `GattRequestState`, the `state` of `GattReadRequest` and `GattWriteRequest`. */
export const requestState: {
  readonly PENDING: number
  readonly COMPLETED: number
  readonly CANCELED: number
}

/**
 * WinRT's `GattServiceProviderAdvertisementStatus`, the `advertisementStatus` of
 * `GattServiceProvider` and the `status` of `'advertisementStatusChanged'`.
 */
export const advertisementStatus: {
  readonly CREATED: number
  readonly STOPPED: number
  readonly STARTED: number
  readonly ABORTED: number
  readonly STARTED_WITHOUT_ALL_ADVERTISEMENT_DATA: number
}

/**
 * WinRT's `GattProtocolError` (the ATT error codes), the `protocolError` of a GATT result when
 * `status` is `gattCommunicationStatus.PROTOCOL_ERROR`, of a `GattClientNotificationResult` when
 * WinRT reports one, and of
 * `GattReadRequest.respondWithProtocolError()` and `GattWriteRequest.respondWithProtocolError()`.
 */
export const gattProtocolError: {
  readonly INVALID_HANDLE: number
  readonly READ_NOT_PERMITTED: number
  readonly WRITE_NOT_PERMITTED: number
  readonly INVALID_PDU: number
  readonly INSUFFICIENT_AUTHENTICATION: number
  readonly REQUEST_NOT_SUPPORTED: number
  readonly INVALID_OFFSET: number
  readonly INSUFFICIENT_AUTHORIZATION: number
  readonly PREPARE_QUEUE_FULL: number
  readonly ATTRIBUTE_NOT_FOUND: number
  readonly ATTRIBUTE_NOT_LONG: number
  readonly INSUFFICIENT_ENCRYPTION_KEY_SIZE: number
  readonly INVALID_ATTRIBUTE_VALUE_LENGTH: number
  readonly UNLIKELY_ERROR: number
  readonly INSUFFICIENT_ENCRYPTION: number
  readonly UNSUPPORTED_GROUP_TYPE: number
  readonly INSUFFICIENT_RESOURCES: number
}

/**
 * WinRT's `GattSessionStatus`, the `sessionStatus` of `GattSession` and the `status` of
 * `'sessionStatusChanged'`.
 */
export const sessionStatus: {
  readonly CLOSED: number
  readonly ACTIVE: number
}

/**
 * WinRT's `BluetoothError`, the `error` of `GattSession`'s `'sessionStatusChanged'`,
 * `BluetoothLEAdvertisementWatcher`'s `'stopped'`, `GattServiceProvider`'s
 * `'advertisementStatusChanged'`, `GattServiceProviderResult`, and `GattLocalCharacteristicResult`.
 */
export const bluetoothError: {
  readonly SUCCESS: number
  readonly RADIO_NOT_AVAILABLE: number
  readonly RESOURCE_IN_USE: number
  readonly DEVICE_NOT_CONNECTED: number
  readonly OTHER_ERROR: number
  readonly DISABLED_BY_POLICY: number
  readonly NOT_SUPPORTED: number
  readonly DISABLED_BY_USER: number
  readonly CONSENT_REQUIRED: number
  readonly TRANSPORT_NOT_SUPPORTED: number
}

/** WinRT's `RadioState`, the `state` of `Radio`. */
export const radioState: {
  readonly UNKNOWN: number
  readonly ON: number
  readonly OFF: number
  readonly DISABLED: number
}

/**
 * WinRT's `BluetoothLEAdvertisementWatcherStatus`, the `status` of
 * `BluetoothLEAdvertisementWatcher`.
 */
export const advertisementWatcherStatus: {
  readonly CREATED: number
  readonly STARTED: number
  readonly STOPPING: number
  readonly STOPPED: number
  readonly ABORTED: number
}

/** WinRT's `BluetoothLEScanningMode`, the `scanningMode` of `BluetoothLEAdvertisementWatcher`. */
export const scanningMode: {
  readonly PASSIVE: number
  readonly ACTIVE: number
  readonly NONE: number
}

/**
 * WinRT's `BluetoothLEAdvertisementType`, the `advertisementType` of
 * `BluetoothLEAdvertisementWatcher`'s `'received'` event.
 */
export const advertisementType: {
  readonly CONNECTABLE_UNDIRECTED: number
  readonly CONNECTABLE_DIRECTED: number
  readonly SCANNABLE_UNDIRECTED: number
  readonly NON_CONNECTABLE_UNDIRECTED: number
  readonly SCAN_RESPONSE: number
  readonly EXTENDED: number
}

/**
 * WinRT's `BluetoothLEAdvertisementFlags`, bits of `BluetoothLEAdvertisement.flags` and
 * `BluetoothLEAdvertisementSnapshot.flags`.
 */
export const advertisementFlags: {
  readonly NONE: number
  readonly LIMITED_DISCOVERABLE_MODE: number
  readonly GENERAL_DISCOVERABLE_MODE: number
  readonly CLASSIC_NOT_SUPPORTED: number
  readonly DUAL_MODE_CONTROLLER_CAPABLE: number
  readonly DUAL_MODE_HOST_CAPABLE: number
}

/**
 * WinRT's `BluetoothLEAdvertisementDataTypes`, the `dataType` of `dataSections`,
 * `getSectionsByType()`, and `bytePatterns`.
 */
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
