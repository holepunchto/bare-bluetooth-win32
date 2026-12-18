import { EventEmitter, EventMap } from 'bare-events'

/**
 * The local Bluetooth controller, as WinRT's `BluetoothAdapter`. Obtained from
 * `BluetoothAdapter.getDefaultAsync()`; cannot be constructed directly.
 */
export class BluetoothAdapter {
  /** The Windows device interface identifier of the adapter. */
  readonly deviceId: string
  /** The Bluetooth address of the adapter. */
  readonly bluetoothAddress: bigint
  /** Whether the adapter supports Bluetooth Low Energy (BLE). */
  readonly isLowEnergySupported: boolean
  /** Whether the adapter supports the BLE central role. */
  readonly isCentralRoleSupported: boolean
  /** Whether the adapter supports the BLE peripheral role. */
  readonly isPeripheralRoleSupported: boolean

  /**
   * Resolve the system's default `BluetoothAdapter`, or `null` when the machine has no Bluetooth
   * adapter.
   */
  static getDefaultAsync(): Promise<BluetoothAdapter | null>

  /** Resolve the `Radio` for this adapter, or `null` when none is available. */
  getRadioAsync(): Promise<Radio | null>
}

export interface RadioEventMap extends EventMap {
  /**
   * Emitted when the radio state changes; read `radio.state` for the new value. A listener keeps
   * the process alive until it is removed or the radio is destroyed.
   */
  stateChanged: []
}

/**
 * A Bluetooth radio, as WinRT's `Windows.Devices.Radios.Radio`. Obtained from
 * `adapter.getRadioAsync()`; cannot be constructed directly.
 */
export class Radio extends EventEmitter<RadioEventMap> {
  /** The current radio state, one of `constants.radioState`. Still readable after `destroy()`. */
  readonly state: number

  /**
   * Unsubscribe from native state changes and remove `'stateChanged'` listeners. `state` remains
   * readable afterwards, and listeners added after `destroy()` do not subscribe again.
   */
  destroy(): void

  [Symbol.dispose](): void
}

export interface BluetoothLEDeviceEventMap extends EventMap {
  /**
   * Emitted when `device.connectionStatus` changes. A listener keeps the process alive until it is
   * removed or the device is destroyed.
   */
  connectionStatusChanged: []
}

/**
 * A remote BLE peripheral, as WinRT's `BluetoothLEDevice`. Obtained from
 * `BluetoothLEDevice.fromBluetoothAddressAsync()`; cannot be constructed directly.
 *
 * Creating a device does not connect to it: Windows brings the link up with the first GATT
 * operation. Destroy a device when done with it; its getters throw and its GATT calls reject
 * afterwards.
 */
export class BluetoothLEDevice extends EventEmitter<BluetoothLEDeviceEventMap> {
  /**
   * Resolve a `BluetoothLEDevice` for `address`, or `null` when Windows does not know it. Creating
   * a device does not connect to it, and Windows may find a device in its cache while the
   * peripheral is absent. Rejects with `TypeError` or `RangeError` if `address` or `addressType` is
   * invalid.
   * @param address - The Bluetooth address as an unsigned 64-bit `bigint`.
   * @param addressType - One of `constants.addressType`.
   */
  static fromBluetoothAddressAsync(
    address: bigint,
    addressType?: number
  ): Promise<BluetoothLEDevice | null>

  /** The Windows device interface identifier of the device. Throws after `destroy()`. */
  readonly deviceId: string
  /**
   * The advertised name until Windows has connected, then the device's own name. Throws after
   * `destroy()`.
   */
  readonly name: string
  /** The Bluetooth address of the device. Throws after `destroy()`. */
  readonly bluetoothAddress: bigint
  /** The address type of the device, one of `constants.addressType`. Throws after `destroy()`. */
  readonly bluetoothAddressType: number
  /**
   * The current connection status, one of `constants.connectionStatus`. Throws after `destroy()`.
   */
  readonly connectionStatus: number
  /**
   * The `BluetoothDeviceId` of the device, returning the same object on every read. Throws after
   * `destroy()`, though an id read beforehand stays valid.
   */
  readonly bluetoothDeviceId: BluetoothDeviceId

  /**
   * Discover the GATT services of the device. Discovery is a GATT operation and may bring the link
   * up. A status other than `SUCCESS` still resolves; only a failed call (invalid `cacheMode`, a
   * destroyed device, or a WinRT failure) rejects.
   * @param cacheMode - One of `constants.cacheMode`.
   */
  getGattServicesAsync(cacheMode?: number): Promise<GattDeviceServicesResult>

  /**
   * Discover the GATT services of the device matching `uuid`. Discovery is a GATT operation and may
   * bring the link up. A status other than `SUCCESS` still resolves; only a failed call (invalid
   * `uuid` or `cacheMode`, a destroyed device, or a WinRT failure) rejects.
   * @param uuid - Full 128-bit service UUID (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
   * @param cacheMode - One of `constants.cacheMode`.
   */
  getGattServicesForUuidAsync(uuid: string, cacheMode?: number): Promise<GattDeviceServicesResult>

  /**
   * Close the underlying WinRT `BluetoothLEDevice` and remove `'connectionStatusChanged'`
   * listeners. Getters throw and discovery calls reject afterwards.
   */
  destroy(): void

  [Symbol.dispose](): void
}

/**
 * Snapshot result of `device.getGattServicesAsync()` or `device.getGattServicesForUuidAsync()`,
 * read once when the call completes. Cannot be constructed directly.
 *
 * A `status` other than `constants.gattCommunicationStatus.SUCCESS` resolves rather than
 * rejecting; only a failed call rejects.
 */
export class GattDeviceServicesResult {
  /** The outcome of the GATT call, one of `constants.gattCommunicationStatus`. */
  readonly status: number
  /**
   * The ATT error code from `constants.gattProtocolError` when `status` is `PROTOCOL_ERROR`, or
   * `undefined` when nothing was refused.
   */
  readonly protocolError: number | undefined
  /** Frozen array of discovered services. */
  readonly services: readonly GattDeviceService[]
}

/**
 * A GATT service on a remote device, as WinRT's `GattDeviceService`. Obtained from
 * `GattDeviceServicesResult.services`; cannot be constructed directly.
 *
 * Separate discoveries may return wrappers around the same WinRT service: calling `destroy()` on
 * one can close it for a result from another discovery. GATT operations on that other wrapper then
 * reject with `"The object has been closed"` (`0x80000013`), while its `uuid` and
 * `attributeHandle` still read; on the wrapper where `destroy()` was called, getters throw and
 * discovery calls reject.
 *
 * Measured on Windows 11 with an iPad as the peripheral: the link dropped about 9 s after the last
 * GATT operation even with the device and its services open, and a discovery after `destroy()`
 * returned a fresh working service.
 */
export class GattDeviceService {
  /** 128-bit UUID of the service, lowercased. Throws after `destroy()` on this object. */
  readonly uuid: string
  /** The attribute handle of the service. Throws after `destroy()` on this object. */
  readonly attributeHandle: number

  /**
   * Discover all characteristics of the service. A status other than `SUCCESS` still resolves;
   * only a failed call (invalid `cacheMode`, a destroyed service, or `"The object has been closed"`
   * when closed through another discovery's wrapper) rejects.
   * @param cacheMode - One of `constants.cacheMode`.
   */
  getCharacteristicsAsync(cacheMode?: number): Promise<GattCharacteristicsResult>

  /**
   * Discover the characteristics of the service matching `uuid`. A status other than `SUCCESS`
   * still resolves; only a failed call (invalid `uuid` or `cacheMode`, a destroyed service, or
   * `"The object has been closed"` when closed through another discovery's wrapper) rejects.
   * @param uuid - Full 128-bit characteristic UUID (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
   * @param cacheMode - One of `constants.cacheMode`.
   */
  getCharacteristicsForUuidAsync(
    uuid: string,
    cacheMode?: number
  ): Promise<GattCharacteristicsResult>

  /**
   * Close the WinRT `GattDeviceService` and release it; does not control the link. Getters throw
   * and characteristic discovery calls reject on this object afterwards.
   */
  destroy(): void

  [Symbol.dispose](): void
}

/**
 * Snapshot result of `service.getCharacteristicsAsync()` or
 * `service.getCharacteristicsForUuidAsync()`, read once when the call completes. Cannot be
 * constructed directly.
 *
 * A `status` other than `constants.gattCommunicationStatus.SUCCESS` resolves rather than
 * rejecting; only a failed call rejects.
 */
export class GattCharacteristicsResult {
  /** The outcome of the GATT call, one of `constants.gattCommunicationStatus`. */
  readonly status: number
  /**
   * The ATT error code from `constants.gattProtocolError` when `status` is `PROTOCOL_ERROR`, or
   * `undefined` when nothing was refused.
   */
  readonly protocolError: number | undefined
  /** Frozen array of discovered characteristics. */
  readonly characteristics: readonly GattCharacteristic[]
}

/**
 * Event payload emitted by `GattCharacteristic`'s `'valueChanged'` event, copied when Windows
 * delivers the value.
 */
export interface GattValueChanged {
  /** The delivered value bytes. */
  characteristicValue: Uint8Array
  /** Delivery timestamp in milliseconds since the Unix epoch. */
  timestamp: number
}

export interface GattCharacteristicEventMap extends EventMap {
  /**
   * Emitted when Windows delivers a value from the peripheral; values arrive in order, one at a
   * time. A listener keeps the process alive until it is removed or `destroy()` is called.
   *
   * The local `'valueChanged'` listener and the Client Characteristic Configuration Descriptor are
   * independent: a listener alone receives nothing, and removing the last listener does not write
   * `NONE`.
   */
  valueChanged: [valueChanged: GattValueChanged]
}

/**
 * A GATT characteristic on a remote service, as WinRT's `GattCharacteristic`. Obtained from
 * `GattCharacteristicsResult.characteristics`; cannot be constructed directly.
 *
 * WinRT's characteristic is not closable: `destroy()` drops this object's `'valueChanged'`
 * listeners and turns its `'valueChanged'` off for good, while the getters, reads, and writes keep
 * working. After its `GattDeviceService` is destroyed its getters still read, while
 * `readValueAsync()`, `writeValueWithResultAsync()`, and
 * `writeClientCharacteristicConfigurationDescriptorWithResultAsync()` reject with
 * `"The object has been closed"` (`0x80000013`).
 */
export class GattCharacteristic extends EventEmitter<GattCharacteristicEventMap> {
  /** 128-bit UUID of the characteristic, lowercased. */
  readonly uuid: string
  /** The attribute handle of the characteristic. */
  readonly attributeHandle: number
  /**
   * Bitmask of WinRT characteristic property flags; test them against
   * `constants.characteristicProperties`.
   */
  readonly characteristicProperties: number

  /**
   * Read the characteristic's value, resolving to a `GattReadResult`. `UNCACHED` reads from the
   * peripheral; `CACHED`, or no `cacheMode`, may answer with the last value Windows has for it,
   * read or notified.
   *
   * A peripheral's refusal is a result, not a rejection: `status` is `PROTOCOL_ERROR` and
   * `protocolError` is the ATT error code, which `constants.gattProtocolError` names. Rejects on an
   * invalid `cacheMode` or after its service is destroyed (`"The object has been closed"`).
   * @param cacheMode - One of `constants.cacheMode`; omit to allow Windows' cached value.
   */
  readValueAsync(cacheMode?: number): Promise<GattReadResult>

  /**
   * Write `value` to the characteristic, resolving to a `GattWriteResult`. Without `writeOption`
   * the write went with response, measured on a characteristic that allows both.
   *
   * A write without response (`WRITE_WITHOUT_RESPONSE`) is not acknowledged by the peripheral:
   * `SUCCESS` means Windows sent it (measured: `SUCCESS` with an `undefined` `protocolError` where
   * the peripheral refuses writes), and a read right after it may reach the peripheral first.
   *
   * A peripheral's refusal is a result, not a rejection: `status` is `PROTOCOL_ERROR` and
   * `protocolError` is the ATT error code, which `constants.gattProtocolError` names. Rejects if
   * `value` is not a `Uint8Array` or is 4 GiB or larger, on an invalid `writeOption`, or after its
   * service is destroyed (`"The object has been closed"`).
   * @param value - Bytes to write, less than 4 GiB.
   * @param writeOption - One of `constants.writeOption`.
   */
  writeValueWithResultAsync(value: Uint8Array, writeOption?: number): Promise<GattWriteResult>

  /**
   * Write `value` to the characteristic's Client Characteristic Configuration Descriptor (CCCD),
   * resolving to a `GattWriteResult`. The peripheral sends values only after the CCCD write
   * (`NOTIFY` or `INDICATE`); writing `NONE` stops them.
   *
   * An active subscription kept the link up in our measurements. After a disconnect the
   * characteristic is closed: discover it again and write the CCCD again.
   *
   * A status other than `SUCCESS` still resolves; only a failed call (an invalid `value`, a WinRT
   * failure, or `"The object has been closed"` after its service is destroyed) rejects.
   * @param value - One of `constants.clientCharacteristicConfigurationDescriptorValue`.
   */
  writeClientCharacteristicConfigurationDescriptorWithResultAsync(
    value: number
  ): Promise<GattWriteResult>

  /**
   * Drop this object's `'valueChanged'` listeners and turn its `'valueChanged'` off for good
   * (discover the characteristic again to listen again). Writes nothing to the peripheral, and the
   * getters, reads, and writes keep working.
   */
  destroy(): void

  [Symbol.dispose](): void
}

/**
 * Snapshot result of `characteristic.readValueAsync()`, read once when the call completes. Cannot
 * be constructed directly.
 *
 * A peripheral's refusal is a result, not a rejection: `status` is `PROTOCOL_ERROR` and
 * `protocolError` is the ATT error code, which `constants.gattProtocolError` names.
 */
export class GattReadResult {
  /** The outcome of the read, one of `constants.gattCommunicationStatus`. */
  readonly status: number
  /** Bytes read, or an empty `Uint8Array` when nothing was read. */
  readonly value: Uint8Array
  /**
   * The ATT error code from `constants.gattProtocolError` when `status` is `PROTOCOL_ERROR`, or
   * `undefined` when nothing was refused.
   */
  readonly protocolError: number | undefined
}

/**
 * Snapshot result of `characteristic.writeValueWithResultAsync()` or
 * `characteristic.writeClientCharacteristicConfigurationDescriptorWithResultAsync()`, read once
 * when the call completes. Cannot be constructed directly.
 *
 * For `writeValueWithResultAsync()`, a peripheral's refusal is a result, not a rejection: `status`
 * is `PROTOCOL_ERROR` and `protocolError` is the ATT error code, which
 * `constants.gattProtocolError` names. On a write without response, `SUCCESS` only means Windows
 * sent it.
 */
export class GattWriteResult {
  /** The outcome of the write, one of `constants.gattCommunicationStatus`. */
  readonly status: number
  /**
   * The ATT error code from `constants.gattProtocolError` when `status` is `PROTOCOL_ERROR`, or
   * `undefined` when nothing was refused.
   */
  readonly protocolError: number | undefined
}

/** Event payload emitted by `GattServiceProvider`'s `'advertisementStatusChanged'` event. */
export interface GattServiceProviderAdvertisementStatusChanged {
  /** The new advertisement status, one of `constants.advertisementStatus`. */
  status: number
  /** The Bluetooth error code, one of `constants.bluetoothError`. */
  error: number
}

export interface GattServiceProviderEventMap extends EventMap {
  /**
   * Emitted when WinRT reports an advertisement status change. Both `STARTED` and
   * `STARTED_WITHOUT_ALL_ADVERTISEMENT_DATA` mean the provider is advertising; the latter when
   * some advertisement data did not fit (measured with `serviceData`).
   */
  advertisementStatusChanged: [
    advertisementStatusChanged: GattServiceProviderAdvertisementStatusChanged
  ]
}

/**
 * A local GATT service provider, as WinRT's `GattServiceProvider`. Obtained from
 * `GattServiceProvider.createAsync()`; cannot be constructed directly.
 *
 * The adapter must support the peripheral role (`BluetoothAdapter.isPeripheralRoleSupported`);
 * creating a provider works from a plain `bare` process, with no Windows app package needed.
 *
 * Advertising keeps the process alive from a successful `startAdvertising()` until a successful
 * `stopAdvertising()` or `destroy()`, with or without listeners; an aborted advertisement keeps it
 * alive too, until you stop it. It does not keep the provider reachable: keep a reference to the
 * provider, its service or one of its characteristics while it serves, or the collector takes them
 * together and the advertisement stops.
 */
export class GattServiceProvider extends EventEmitter<GattServiceProviderEventMap> {
  private constructor()

  /**
   * Create a `GattServiceProvider` for `serviceUuid`, resolving to a `GattServiceProviderResult`.
   * An `error` other than `SUCCESS` still resolves; only a failed call (an invalid `serviceUuid` or
   * a WinRT failure) rejects.
   *
   * Measured on Windows 11: two providers with the same service UUID are accepted.
   * @param serviceUuid - Full 128-bit service UUID (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
   */
  static createAsync(serviceUuid: string): Promise<GattServiceProviderResult>

  /**
   * The local GATT service of this provider, returning the same `GattLocalService` on every read.
   */
  readonly service: GattLocalService
  /** The provider's advertisement status, one of `constants.advertisementStatus`. */
  readonly advertisementStatus: number

  /**
   * Start advertising this service; a successful call keeps the process alive (including after
   * `ABORTED`) until a successful `stopAdvertising()` or `destroy()`, with or without listeners.
   *
   * Measured on Windows 11: the first start with both flags set reported `ABORTED` then `STARTED`;
   * with `serviceData`, `ABORTED` then `STARTED_WITHOUT_ALL_ADVERTISEMENT_DATA`; after a stop,
   * later starts raised no events; `startAdvertising()` without `parameters` left
   * `advertisementStatus` at `CREATED`.
   * @param parameters - A `GattServiceProviderAdvertisingParameters` (not a plain object); omit
   * for WinRT's overload without parameters.
   * @throws if `parameters` is given and is not a `GattServiceProviderAdvertisingParameters`, if
   * the provider is destroyed, or if WinRT rejects starting (`0x8000000E` when already started).
   */
  startAdvertising(parameters?: GattServiceProviderAdvertisingParameters): void

  /**
   * Stop advertising this service; a successful call lets the process exit.
   *
   * Measured on Windows 11: `stopAdvertising()` neither changed `advertisementStatus` nor raised
   * `'advertisementStatusChanged'`, so `advertisementStatus` after a stop is not meaningful.
   * @throws if the provider is destroyed, or if WinRT rejects stopping (`0x8000000E` when not
   * started).
   */
  stopAdvertising(): void

  /**
   * Call WinRT's stop if it is advertising, remove `'advertisementStatusChanged'` listeners, and
   * release the event channel; the provider's finalizer does the same. `startAdvertising()` and
   * `stopAdvertising()` throw afterwards, while `service` and its characteristics stay usable.
   */
  destroy(): void

  [Symbol.dispose](): void
}

/**
 * Advertising parameters for `GattServiceProvider.startAdvertising()`, as WinRT's
 * `GattServiceProviderAdvertisingParameters`. It has no local name.
 *
 * Starts from WinRT's defaults: `false` for `isConnectable` and `isDiscoverable`, and `null` for
 * `serviceData`.
 */
export class GattServiceProviderAdvertisingParameters {
  /** Create a `GattServiceProviderAdvertisingParameters` with WinRT's default values. */
  constructor()

  /**
   * Whether advertising is connectable (`false` by default). Setting a non-boolean throws
   * `TypeError` without changing the value.
   */
  isConnectable: boolean
  /**
   * Whether advertising is discoverable (`false` by default). Setting a non-boolean throws
   * `TypeError` without changing the value.
   */
  isDiscoverable: boolean
  /**
   * Service data bytes for the advertisement (`null` by default), copied in when set and out when
   * read; setting `null` clears it. Setting anything other than `null` or a `Uint8Array` of less
   * than 4 GiB throws `TypeError` or `RangeError` without changing the value.
   */
  serviceData: Uint8Array | null
}

/**
 * Snapshot result of `GattServiceProvider.createAsync()`, read once when the call completes. Cannot
 * be constructed directly.
 *
 * An `error` other than `constants.bluetoothError.SUCCESS` resolves rather than rejecting; only a
 * failed call rejects.
 */
export class GattServiceProviderResult {
  private constructor()

  /** The outcome of creating the provider, one of `constants.bluetoothError`. */
  readonly error: number
  /** The created `GattServiceProvider`, or `null` when none was created. */
  readonly serviceProvider: GattServiceProvider | null
}

/**
 * Parameters for creating a `GattLocalCharacteristic`, as WinRT's
 * `GattLocalCharacteristicParameters`.
 *
 * Starts from WinRT's defaults: `NONE` for `characteristicProperties`, `PLAIN` for
 * `readProtectionLevel` and `writeProtectionLevel`, and `null` for `staticValue`.
 */
export class GattLocalCharacteristicParameters {
  /** Create a `GattLocalCharacteristicParameters` with WinRT's default values. */
  constructor()

  /**
   * Bitmask of `constants.characteristicProperties` (`0` to `0xffffffff`; `NONE` by default).
   * Setting a non-integer or out-of-range value throws `TypeError` or `RangeError` without changing
   * the value.
   */
  characteristicProperties: number
  /**
   * Read protection level, one of `constants.protectionLevel` (`PLAIN` by default). Setting an
   * invalid value throws `TypeError` or `RangeError` without changing the value.
   */
  readProtectionLevel: number
  /**
   * Write protection level, one of `constants.protectionLevel` (`PLAIN` by default). Setting an
   * invalid value throws `TypeError` or `RangeError` without changing the value.
   */
  writeProtectionLevel: number
  /**
   * Static value for the characteristic (`null` by default), copied in when set and out when read;
   * setting `null` clears it. Setting anything other than `null` or a `Uint8Array` of less than 4 GiB
   * throws `TypeError` or `RangeError` without changing the value.
   */
  staticValue: Uint8Array | null
}

/**
 * A local GATT service of a `GattServiceProvider`, as WinRT's `GattLocalService`. Obtained from
 * `serviceProvider.service`; cannot be constructed directly.
 *
 * A service keeps its `GattServiceProvider` and its characteristics alive.
 */
export class GattLocalService {
  private constructor()

  /** 128-bit UUID of the service, lowercased. */
  readonly uuid: string
  /** Characteristics created on this service, read when asked as a frozen array. */
  readonly characteristics: readonly GattLocalCharacteristic[]

  /**
   * Create a characteristic with `uuid` and `parameters` on this service, resolving to a
   * `GattLocalCharacteristicResult`. An `error` other than `SUCCESS` still resolves; only a failed
   * call (an invalid `uuid`, a `parameters` that is not a `GattLocalCharacteristicParameters`, or a
   * WinRT failure) rejects.
   *
   * Measured on Windows 11: a characteristic with `WRITE` and a static value comes back with no
   * properties (Windows drops `WRITE`), and two characteristics with the same UUID in one service
   * are accepted.
   * @param uuid - Full 128-bit characteristic UUID (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
   * @param parameters - A `GattLocalCharacteristicParameters` (not a plain object).
   */
  createCharacteristicAsync(
    uuid: string,
    parameters: GattLocalCharacteristicParameters
  ): Promise<GattLocalCharacteristicResult>
}

/**
 * Snapshot result of `service.createCharacteristicAsync()`, read once when the call completes.
 * Cannot be constructed directly.
 *
 * An `error` other than `constants.bluetoothError.SUCCESS` resolves rather than rejecting; only a
 * failed call rejects.
 */
export class GattLocalCharacteristicResult {
  private constructor()

  /** The outcome of creating the characteristic, one of `constants.bluetoothError`. */
  readonly error: number
  /** The created `GattLocalCharacteristic`, or `null` when none was created. */
  readonly characteristic: GattLocalCharacteristic | null
}

/**
 * Event arguments delivered by `GattLocalCharacteristic`'s `'readRequested'` event, as WinRT's
 * `GattReadRequestedEventArgs`. Cannot be constructed directly.
 *
 * WinRT's deferral is handled automatically: it completes when the request ends.
 */
export class GattReadRequestedEventArgs {
  private constructor()

  /**
   * Resolve the incoming `GattReadRequest`, or `null` when Windows doesn't provide an accessible
   * request. Repeated calls on the same instance return the same promise.
   *
   * Rejects if WinRT's `GetRequestAsync()` fails or if the request ends before it can be read
   * (canceled, timed out after the 10 s deadline, ended by `characteristic.destroy()`, or when a
   * `'readRequested'` listener throws synchronously).
   */
  getRequestAsync(): Promise<GattReadRequest | null>
}

/**
 * A client read request on a `GattLocalCharacteristic`, as WinRT's `GattReadRequest`. Obtained from
 * `args.getRequestAsync()`; cannot be constructed directly.
 *
 * Answer at most once with `respondWithValue()` or `respondWithProtocolError()`. Every request ends
 * exactly once: an unanswered request is answered with `constants.gattProtocolError.UNLIKELY_ERROR`
 * (once its `GattReadRequest` exists) and ends after a 10 s deadline (measured on Windows 11:
 * Windows itself cancels an unanswered request after about 20 s), when the `GattReadRequest` is
 * garbage-collected, on `characteristic.destroy()`, when no `'readRequested'` listener remains as
 * it arrives or a listener throws synchronously, or when Bare exits. A request canceled by the
 * client or Windows ends without an error response.
 */
export class GattReadRequest {
  private constructor()

  /**
   * Byte offset into the characteristic value from which the client is reading, copied when the
   * request is acquired. Remains readable after the request ends or `characteristic.destroy()`.
   */
  readonly offset: number
  /**
   * The read request's buffer length (WinRT's `Length`), copied when the request is acquired.
   * Remains readable after the request ends or `characteristic.destroy()`.
   */
  readonly length: number
  /**
   * The state of the request, one of `constants.requestState`. Read from WinRT while the request is
   * pending. Once it has ended, the state it ended in: WinRT's when it reports `COMPLETED` or
   * `CANCELED`, otherwise `COMPLETED` if an answer went out or is on its way (yours, or the
   * automatic `UNLIKELY_ERROR` of the deadline or `characteristic.destroy()`) and `CANCELED` if
   * none did.
   * Still readable after `characteristic.destroy()`.
   */
  readonly state: number

  /**
   * Answer the read request with `value` (copied). Passing anything other than a `Uint8Array` of
   * less than 4 GiB throws `TypeError` or `RangeError` without ending the request. If WinRT rejects
   * the response, this throws and the request has still ended: it can't be answered again.
   * @param value - Bytes to return to the client, less than 4 GiB.
   * @throws if `value` is not a `Uint8Array` of less than 4 GiB, if the request has already been
   * answered or has ended, or if WinRT rejects the response.
   */
  respondWithValue(value: Uint8Array): void

  /**
   * Refuse the read request with an ATT protocol error code. Passing a non-integer or an integer
   * outside `0` to `255` throws `TypeError` or `RangeError` without ending the request. If WinRT
   * rejects the response, this throws and the request has still ended: it can't be answered again.
   * @param protocolError - An ATT error code (`0` to `255`), named in
   * `constants.gattProtocolError`.
   * @throws if `protocolError` is not an integer from `0` to `255`, if the request has already been
   * answered or has ended, or if WinRT rejects the response.
   */
  respondWithProtocolError(protocolError: number): void
}

/**
 * Event arguments delivered by `GattLocalCharacteristic`'s `'writeRequested'` event, as WinRT's
 * `GattWriteRequestedEventArgs`; cannot be constructed directly.
 */
export class GattWriteRequestedEventArgs {
  private constructor()

  /**
   * Resolve the incoming `GattWriteRequest`, or `null` when Windows doesn't provide an accessible
   * request. Repeated calls on the same instance return the same promise.
   *
   * Rejects if WinRT's `GetRequestAsync()` fails or if the request ends before it can be read
   * (canceled, timed out after the 10 s deadline, ended by `characteristic.destroy()`, or when a
   * `'writeRequested'` listener throws synchronously).
   */
  getRequestAsync(): Promise<GattWriteRequest | null>
}

/**
 * A client write request on a `GattLocalCharacteristic`, as WinRT's `GattWriteRequest`. Obtained
 * from `args.getRequestAsync()`; cannot be constructed directly.
 *
 * Answer at most once. A write with response (`option` is
 * `constants.writeOption.WRITE_WITH_RESPONSE`) is answered with `respond()` or
 * `respondWithProtocolError()`; a write without response only with `respond()`, which accepts it
 * (nothing goes back to the client). Every request ends exactly once: an unanswered request ends
 * after a 10 s deadline, when the `GattWriteRequest` is garbage-collected, on
 * `characteristic.destroy()`, when no `'writeRequested'` listener remains as it arrives or a
 * listener throws synchronously, or when Bare exits; a write with response that ends this way is
 * answered with `constants.gattProtocolError.UNLIKELY_ERROR` (once its `GattWriteRequest`
 * exists). A request canceled by the client or Windows ends without an error response.
 */
export class GattWriteRequest {
  private constructor()

  /**
   * The bytes the client wrote, copied when the request is acquired. Remains readable after the
   * request ends or `characteristic.destroy()`.
   */
  readonly value: Uint8Array
  /**
   * Byte offset into the characteristic value at which the client writes, copied when the request
   * is acquired. Remains readable after the request ends or `characteristic.destroy()`.
   */
  readonly offset: number
  /**
   * How the client wrote, one of `constants.writeOption`, copied when the request is acquired.
   * Remains readable after the request ends or `characteristic.destroy()`.
   */
  readonly option: number
  /**
   * The state of the request, one of `constants.requestState`. While the request is pending: read
   * from WinRT for a write with response, `PENDING` for a write without response. Once it has
   * ended, for a write with response: WinRT's when it reports `COMPLETED` or `CANCELED`, otherwise
   * `COMPLETED` if an answer went out or is on its way (yours, or the automatic `UNLIKELY_ERROR` of
   * the deadline or `characteristic.destroy()`) and `CANCELED` if none did; for a write without
   * response: `COMPLETED` once `respond()` accepted it, `CANCELED` for every other ending.
   * Still readable after `characteristic.destroy()`.
   */
  readonly state: number

  /**
   * Accept the write: for a write with response, send the acknowledgement; for a write without
   * response, only end the request. If WinRT rejects the response, this throws and the request has
   * still ended: it can't be answered again.
   * @throws if the request has already been answered or has ended, or if WinRT rejects the
   * response.
   */
  respond(): void

  /**
   * Refuse a write with response with an ATT protocol error code. Passing a non-integer or an
   * integer outside `0` to `255`, or calling this on a write without response, throws without
   * ending the request. If WinRT rejects the response, this throws and the request has still
   * ended: it can't be answered again.
   * @param protocolError - An ATT error code (`0` to `255`), named in
   * `constants.gattProtocolError`.
   * @throws if `protocolError` is not an integer from `0` to `255`, if the write was sent without
   * response, if the request has already been answered or has ended, or if WinRT rejects the
   * response.
   */
  respondWithProtocolError(protocolError: number): void
}

/**
 * A client subscribed to a `GattLocalCharacteristic`'s notifications or indications, as WinRT's
 * `GattSubscribedClient`. Obtained from `characteristic.subscribedClients` or a
 * `GattClientNotificationResult`; cannot be constructed directly.
 *
 * Each read of `characteristic.subscribedClients` returns new objects: compare clients by what they
 * do, not by identity. WinRT's `Session` and `MaxNotificationSizeChanged` are not exposed.
 */
export class GattSubscribedClient {
  private constructor()

  /** The largest value, in bytes, a notification to this client can carry; read from WinRT each time. */
  readonly maxNotificationSize: number
}

/**
 * The outcome of a notification to one client, as WinRT's `GattClientNotificationResult`, read once
 * when `characteristic.notifyValueAsync()` completes. Cannot be constructed directly.
 */
export class GattClientNotificationResult {
  private constructor()

  /**
   * The client notified. For `notifyValueAsync(value, subscribedClient)` this is the
   * `subscribedClient` passed in; for `notifyValueAsync(value)` a new `GattSubscribedClient`, or
   * `null` if Windows reports none.
   */
  readonly subscribedClient: GattSubscribedClient | null
  /** The outcome of the notification, one of `constants.gattCommunicationStatus`. */
  readonly status: number
  /**
   * The ATT error code, which `constants.gattProtocolError` names, when WinRT reports one;
   * otherwise `undefined`.
   */
  readonly protocolError: number | undefined
  /** The number of bytes Windows sent. */
  readonly bytesSent: number
}

export interface GattLocalCharacteristicEventMap extends EventMap {
  /**
   * Emitted when a remote GATT client reads this characteristic; call `args.getRequestAsync()` and
   * answer the request once. Adding the first listener subscribes to WinRT's `ReadRequested` event
   * and keeps the process alive until the last listener is removed, `destroy()` is called, or the
   * characteristic is garbage-collected.
   */
  readRequested: [args: GattReadRequestedEventArgs]
  /**
   * Emitted when a remote GATT client writes this characteristic; call `args.getRequestAsync()` and
   * answer the request once. Adding the first listener subscribes to WinRT's `WriteRequested`
   * event and keeps the process alive until the last listener is removed, `destroy()` is called,
   * or the characteristic is garbage-collected; `'readRequested'`, `'writeRequested'` and
   * `'subscribedClientsChanged'` listeners keep it alive independently.
   */
  writeRequested: [args: GattWriteRequestedEventArgs]
  /**
   * Emitted with no arguments when a client subscribes or unsubscribes; read
   * `characteristic.subscribedClients` for the clients now subscribed. Adding the first listener
   * subscribes to WinRT's `SubscribedClientsChanged` event and keeps the process alive until the
   * last listener is removed, `destroy()` is called, or the characteristic is garbage-collected.
   */
  subscribedClientsChanged: []
}

/**
 * A characteristic on a `GattLocalService`, as WinRT's `GattLocalCharacteristic`. Obtained from
 * `GattLocalCharacteristicResult.characteristic` or `service.characteristics`; cannot be
 * constructed directly.
 *
 * `service.createCharacteristicAsync()` and `service.characteristics` return the same
 * `GattLocalCharacteristic` object for a characteristic, so one listener set answers each request.
 * A characteristic keeps its `GattLocalService` (and its `GattServiceProvider`) alive, and the
 * service keeps its characteristics: they are collected together once none of them is reachable.
 */
export class GattLocalCharacteristic extends EventEmitter<GattLocalCharacteristicEventMap> {
  private constructor()

  /** 128-bit UUID of the characteristic, lowercased. */
  readonly uuid: string
  /**
   * Bitmask of WinRT characteristic property flags; test them against
   * `constants.characteristicProperties`.
   */
  readonly characteristicProperties: number
  /** Read protection level of the characteristic, one of `constants.protectionLevel`. */
  readonly readProtectionLevel: number
  /** Write protection level of the characteristic, one of `constants.protectionLevel`. */
  readonly writeProtectionLevel: number
  /**
   * Static value of the characteristic copied into a new `Uint8Array` on each read, or `null` when
   * none was set.
   */
  readonly staticValue: Uint8Array | null
  /**
   * The clients subscribed to this characteristic's notifications or indications, read from WinRT
   * each time as a frozen array of new `GattSubscribedClient` objects.
   */
  readonly subscribedClients: readonly GattSubscribedClient[]

  /**
   * Send `value` to every subscribed client, as a notification or an indication depending on what
   * each client subscribed to. Resolves to a frozen array with one result per client, whatever
   * each result's `status`. A value longer than a client's `maxNotificationSize` is cut to that
   * size: `bytesSent` says how much went out.
   *
   * Rejects if `value` is not a `Uint8Array` or is 4 GiB or larger, or if WinRT fails the operation.
   * @param value - Bytes to send, less than 4 GiB.
   */
  notifyValueAsync(value: Uint8Array): Promise<readonly GattClientNotificationResult[]>
  /**
   * Send `value` to one subscribed client. Resolves to its result, whatever its `status`; the
   * result's `subscribedClient` is the `subscribedClient` passed in. A value longer than its
   * `maxNotificationSize` is cut to that size.
   *
   * Rejects if `value` is not a `Uint8Array` or is 4 GiB or larger, if `subscribedClient` is not a
   * `GattSubscribedClient`, or if WinRT fails the operation: on Windows 11, a client that is no
   * longer subscribed rejects with `0x8000000E`, and a client of another characteristic with
   * `0x80070057`.
   * @param value - Bytes to send, less than 4 GiB.
   * @param subscribedClient - A client from `subscribedClients`.
   */
  notifyValueAsync(
    value: Uint8Array,
    subscribedClient: GattSubscribedClient
  ): Promise<GattClientNotificationResult>

  /**
   * Unsubscribe from WinRT's `ReadRequested`, `WriteRequested` and `SubscribedClientsChanged`,
   * remove `'readRequested'`, `'writeRequested'` and `'subscribedClientsChanged'` listeners, turn
   * the three events off for good, and end its pending requests
   * (answering acquired reads and writes with response with `UNLIKELY_ERROR`, rejecting pending
   * `args.getRequestAsync()` promises, and releasing its native event resources so the process can
   * exit); a collected characteristic does the same.
   * Getters remain readable afterwards, and `subscribedClients` and `notifyValueAsync()` keep
   * working: the characteristic stays published.
   */
  destroy(): void

  [Symbol.dispose](): void
}

/**
 * The identifier of a Bluetooth device, as WinRT's `BluetoothDeviceId`. Obtained from
 * `device.bluetoothDeviceId`, `session.deviceId`, or `BluetoothDeviceId.fromId()`; cannot be
 * constructed directly.
 *
 * Stays valid after the `BluetoothLEDevice` or `GattSession` it came from is destroyed; it has no
 * `destroy()`.
 */
export class BluetoothDeviceId {
  /**
   * Create a `BluetoothDeviceId` from a Windows device interface identifier string.
   * @param id - Windows device interface identifier string (such as `device.deviceId`).
   * @throws if `id` is not a string, or if WinRT rejects `id` (`0x80070057`).
   */
  static fromId(id: string): BluetoothDeviceId

  /** The Windows device interface identifier string. */
  readonly id: string
  /** Whether the identifier refers to a Bluetooth Classic device. */
  readonly isClassicDevice: boolean
  /** Whether the identifier refers to a Bluetooth Low Energy device. */
  readonly isLowEnergyDevice: boolean
}

/** Event payload emitted by `GattSession`'s `'sessionStatusChanged'` event. */
export interface GattSessionStatusChanged {
  /** The new session status, one of `constants.sessionStatus`. */
  status: number
  /** The Bluetooth error code, one of `constants.bluetoothError`. */
  error: number
}

export interface GattSessionEventMap extends EventMap {
  /**
   * Emitted when the session status changes. A listener keeps the process alive until it is
   * removed or the session is destroyed.
   */
  sessionStatusChanged: [sessionStatusChanged: GattSessionStatusChanged]
  /**
   * Emitted when `session.maxPduSize` changes. A listener keeps the process alive until it is
   * removed or the session is destroyed.
   */
  maxPduSizeChanged: []
}

/**
 * A GATT session with a remote device, as WinRT's `GattSession`. Obtained from
 * `GattSession.fromDeviceIdAsync()`; cannot be constructed directly.
 *
 * Session status and `maxPduSize` follow the link: a GATT operation (such as a discovery) brings it
 * up. Each event keeps the process alive while it has listeners; remove them or `destroy()` the
 * session when done. After `destroy()` the session's getters and setter throw.
 */
export class GattSession extends EventEmitter<GattSessionEventMap> {
  /**
   * Resolve a `GattSession` for `deviceId`, or `null` when Windows has no session for the id.
   * Rejects with `TypeError` if `deviceId` is not a `BluetoothDeviceId`.
   * @param deviceId - A `BluetoothDeviceId` from `device.bluetoothDeviceId` or
   * `BluetoothDeviceId.fromId()`.
   */
  static fromDeviceIdAsync(deviceId: BluetoothDeviceId): Promise<GattSession | null>

  /**
   * The `BluetoothDeviceId` of the session, returning the same object on every read (distinct from
   * `device.bluetoothDeviceId`). Throws after `destroy()`, though an id read beforehand stays
   * valid.
   */
  readonly deviceId: BluetoothDeviceId
  /** Whether Windows can maintain a connection for this session. Throws after `destroy()`. */
  readonly canMaintainConnection: boolean
  /**
   * WinRT's `MaintainConnection` property: asks Windows to keep the session's link, and does not
   * connect on its own. Setting a non-boolean throws `TypeError` without changing the value;
   * reading or setting throws after `destroy()`.
   *
   * Measured on Windows 11 with an iPad and a Windows 11 PC as peripherals:
   * `maintainConnection = true` did not bring the link up, and the link still dropped while it was
   * set (after about 9 s idle with the iPad and about 20 s with the PC, where an idle link has
   * lasted anywhere from 20 s to over a minute).
   */
  maintainConnection: boolean
  /**
   * The current session status, one of `constants.sessionStatus`, following the link. Throws after
   * `destroy()`.
   */
  readonly sessionStatus: number
  /**
   * The negotiated maximum ATT PDU size in bytes (at least `23`), following the link. Throws after
   * `destroy()`.
   */
  readonly maxPduSize: number

  /**
   * Close the underlying WinRT `GattSession` and remove `'sessionStatusChanged'` and
   * `'maxPduSizeChanged'` listeners. Getters and setting `maintainConnection` throw afterwards.
   */
  destroy(): void

  [Symbol.dispose](): void
}

/**
 * Plain record representing a BLE Advertising Data (AD) section; WinRT's
 * `BluetoothLEAdvertisementDataSection` class is not exposed.
 */
export interface BluetoothLEAdvertisementDataSection {
  /** The AD section type (`0` to `255`), named in `constants.advertisementDataType`. */
  dataType: number
  /** Section payload bytes (copied into a `Uint8Array`). */
  data: Uint8Array
}

/**
 * Plain snapshot of an advertisement's payload delivered on `'received'`, copied on Windows'
 * thread rather than wrapping a `BluetoothLEAdvertisement`.
 */
export interface BluetoothLEAdvertisementSnapshot {
  /** Advertised local name, or `''` when the packet carries none. */
  localName: string
  /** 128-bit advertised service UUIDs, lowercased, empty when the packet carries none. */
  serviceUuids: string[]
  /** Bitmask of `constants.advertisementFlags`, or `0` when the packet carries none. */
  flags: number
  /** Raw AD sections carried in the packet. */
  dataSections: BluetoothLEAdvertisementDataSection[]
}

/**
 * Plain snapshot of a received advertisement packet emitted on `'received'`, copied on Windows'
 * thread.
 */
export interface BluetoothLEAdvertisementReceived {
  /** The Bluetooth address of the advertiser. */
  bluetoothAddress: bigint
  /** The address type of the advertiser, one of `constants.addressType`. */
  bluetoothAddressType: number
  /** Received signal strength (RSSI) in dBm. */
  rawSignalStrengthInDBm: number
  /** Packet type, one of `constants.advertisementType`. */
  advertisementType: number
  /** Arrival timestamp in milliseconds since the Unix epoch. */
  timestamp: number
  /** Advertised transmit power level in dBm, or `undefined` when the packet carries none. */
  transmitPowerLevelInDBm: number | undefined
  /** Whether the advertisement was sent anonymously. */
  isAnonymous: boolean
  /** Whether the advertisement is connectable. */
  isConnectable: boolean
  /** Whether the advertisement is scannable. */
  isScannable: boolean
  /** Whether the advertisement is directed. */
  isDirected: boolean
  /** Whether the advertisement is a scan response. */
  isScanResponse: boolean
  /** Plain snapshot of the packet's advertisement, not a `BluetoothLEAdvertisement`. */
  advertisement: BluetoothLEAdvertisementSnapshot
}

/** WinRT enum, flag, AD data type, and ATT protocol error constants. */
export * as constants from './lib/constants'

/**
 * Plain record representing a manufacturer-specific AD entry; WinRT's `BluetoothLEManufacturerData`
 * class is not exposed.
 */
export interface BluetoothLEManufacturerData {
  /** The 16-bit company identifier (`0` to `0xffff`). */
  readonly companyId: number
  /** Manufacturer payload bytes, excluding the company id (copied on read and write). */
  readonly data: Uint8Array
}

/**
 * Plain record matching bytes inside an AD section for
 * `BluetoothLEAdvertisementFilter.bytePatterns`; WinRT's `BluetoothLEAdvertisementBytePattern`
 * class is not exposed.
 */
export interface BluetoothLEAdvertisementBytePattern {
  /** The AD section type (`0` to `255`), named in `constants.advertisementDataType`. */
  readonly dataType: number
  /** Byte offset (`0` to `0x7fff`) into the section payload. */
  readonly offset: number
  /** Bytes required at `offset` (copied on read and write). */
  readonly data: Uint8Array
}

/**
 * A BLE advertisement, as WinRT's `BluetoothLEAdvertisement`.
 *
 * Unlike WinRT, its lists (`serviceUuids`, `manufacturerData`, `dataSections`) are not live
 * `IVector`s and their entries are not WinRT objects: each list reads as a frozen array of frozen
 * records (copying `Uint8Array` bytes), and you assign a new array to change it (if validation
 * fails, the previous list is kept).
 */
export class BluetoothLEAdvertisement {
  /** Create an empty `BluetoothLEAdvertisement`. */
  constructor()

  /**
   * The local name (`''` by default). In a watcher filter, matches advertised names starting with
   * `localName`; `''` applies no name filter. Setting a non-string throws `TypeError`.
   */
  localName: string

  /**
   * Bitmask of `constants.advertisementFlags` (`0` to `0xffffffff`). Reads `0` when the
   * advertisement has none; setting `0` or `undefined` clears them. Setting anything else (such as
   * `null` or an out-of-range number) throws `TypeError` or `RangeError`.
   */
  get flags(): number
  set flags(flags: number | undefined)

  /**
   * Advertised 128-bit service UUIDs. Reads as a frozen array of lowercased UUID strings; assign an
   * array of full 128-bit UUID strings to replace it.
   */
  serviceUuids: readonly string[]

  /**
   * Manufacturer-specific data entries (`data` excludes the company id). Reads as a frozen array of
   * frozen `{ companyId, data }` records; assign a new array to replace it.
   */
  manufacturerData: readonly BluetoothLEManufacturerData[]

  /**
   * Raw AD data sections. Reads as a frozen array of frozen `{ dataType, data }` records; assign a
   * new array to replace it.
   */
  dataSections: readonly Readonly<BluetoothLEAdvertisementDataSection>[]

  /**
   * Return the manufacturer data entries matching `companyId` as a frozen array of frozen records.
   * @param companyId - The 16-bit company identifier (`0` to `0xffff`).
   * @throws if `companyId` is not an integer from `0` to `0xffff`.
   */
  getManufacturerDataByCompanyId(companyId: number): readonly BluetoothLEManufacturerData[]

  /**
   * Return the AD data sections matching `dataType` as a frozen array of frozen records.
   * @param dataType - The AD section type (`0` to `255`), named in
   * `constants.advertisementDataType`.
   * @throws if `dataType` is not an integer from `0` to `255`.
   */
  getSectionsByType(dataType: number): readonly Readonly<BluetoothLEAdvertisementDataSection>[]
}

/**
 * Filter criteria for `BluetoothLEAdvertisementWatcher`, as WinRT's
 * `BluetoothLEAdvertisementFilter`. Windows drops every advertisement that does not match the
 * watcher's filter before it reaches `'received'`.
 *
 * Measured on Windows 11:
 * - Measured combinations are AND: several `serviceUuids`, several `bytePatterns`, and a
 *   `localName` together with `flags`. Other combinations were not measured.
 * - The filter applies to each packet, not to the device. A device's name often comes in a scan
 *   response without its service UUIDs, so a UUID filter drops the name.
 * - A byte pattern's `offset` plus its `data.byteLength` must be at most `29`; Windows checks it in
 *   `watcher.start()`, which then throws.
 */
export class BluetoothLEAdvertisementFilter {
  /** Create an empty `BluetoothLEAdvertisementFilter`. */
  constructor()

  /**
   * The `BluetoothLEAdvertisement` held by the filter (the same object on every read, not a copy).
   * Assigning a non-`BluetoothLEAdvertisement` throws `TypeError`.
   */
  advertisement: BluetoothLEAdvertisement

  /**
   * Byte-pattern rules matched against AD section payloads. Unlike WinRT, reads as a frozen array
   * of frozen `{ dataType, offset, data }` records rather than a live `IVector`; assign a new array
   * to change it.
   */
  bytePatterns: readonly BluetoothLEAdvertisementBytePattern[]
}

export interface BluetoothLEAdvertisementWatcherEventMap extends EventMap {
  /**
   * Emitted for each advertisement packet matching `advertisementFilter`, delivering a plain
   * snapshot copied on Windows' thread rather than a `BluetoothLEAdvertisement`.
   */
  received: [advertisementReceived: BluetoothLEAdvertisementReceived]
  /**
   * Emitted when WinRT stops the watcher (such as after `stop()`), carrying a
   * `constants.bluetoothError` code. Not emitted when stopped by `destroy()`.
   */
  stopped: [error: number]
}

/**
 * A BLE advertisement scanner, as WinRT's `BluetoothLEAdvertisementWatcher`. Windows drops every
 * advertisement that does not match `advertisementFilter` before it reaches `'received'`.
 *
 * While started, scanning keeps the process alive until `'stopped'` is delivered or `destroy()` is
 * called.
 */
export class BluetoothLEAdvertisementWatcher extends EventEmitter<BluetoothLEAdvertisementWatcherEventMap> {
  /**
   * Create a new advertisement watcher in `CREATED` status with `PASSIVE` scanning mode.
   * @param advertisementFilter - Filter for incoming advertisements; omit to use WinRT's default
   * filter.
   * @throws if `advertisementFilter` is given and is not a `BluetoothLEAdvertisementFilter`.
   */
  constructor(advertisementFilter?: BluetoothLEAdvertisementFilter)

  /**
   * The current watcher status, one of `constants.advertisementWatcherStatus`. Still readable after
   * `destroy()`.
   */
  readonly status: number

  /** The scanning mode, one of `constants.scanningMode` (`PASSIVE` by default). */
  scanningMode: number

  /**
   * The filter the watcher holds, not a copy: changing it changes the watcher's filter. Windows
   * reads the filter when a scan starts, so a change takes effect at the next `start()`. Assigning
   * a non-`BluetoothLEAdvertisementFilter` throws `TypeError` without changing the current filter.
   */
  advertisementFilter: BluetoothLEAdvertisementFilter

  /**
   * Start scanning for advertisements. Keeps the process alive until `'stopped'` is delivered or
   * `destroy()` is called.
   * @throws if the watcher is destroyed, if it is stopping or `'stopped'` has not been delivered
   * yet, or if WinRT rejects starting (measured on Windows 11: including when a byte pattern's
   * `offset` plus `data.byteLength` exceeds `29`).
   */
  start(): void

  /**
   * Request stopping an active scan; `'stopped'` is emitted once scanning has stopped. Does nothing
   * after `destroy()`.
   */
  stop(): void

  /**
   * Stop any active scan without emitting `'stopped'`, release native event channels so the process
   * can exit, and remove `'received'` and `'stopped'` listeners. `start()` throws afterwards, while
   * `status` still reads.
   */
  destroy(): void

  [Symbol.dispose](): void
}
