import { EventEmitter, EventMap } from 'bare-events'

export class BluetoothAdapter {
  readonly deviceId: string
  readonly bluetoothAddress: bigint
  readonly isLowEnergySupported: boolean
  readonly isCentralRoleSupported: boolean
  readonly isPeripheralRoleSupported: boolean

  static getDefaultAsync(): Promise<BluetoothAdapter | null>

  getRadioAsync(): Promise<Radio | null>
}

export interface RadioEventMap extends EventMap {
  stateChanged: []
}

export class Radio extends EventEmitter<RadioEventMap> {
  readonly state: number

  destroy(): void

  [Symbol.dispose](): void
}

export interface BluetoothLEDeviceEventMap extends EventMap {
  connectionStatusChanged: []
}

export class BluetoothLEDevice extends EventEmitter<BluetoothLEDeviceEventMap> {
  static fromBluetoothAddressAsync(
    address: bigint,
    addressType?: number
  ): Promise<BluetoothLEDevice | null>

  readonly deviceId: string
  readonly name: string
  readonly bluetoothAddress: bigint
  readonly bluetoothAddressType: number
  readonly connectionStatus: number
  readonly bluetoothDeviceId: BluetoothDeviceId

  getGattServicesAsync(cacheMode?: number): Promise<GattDeviceServicesResult>

  getGattServicesForUuidAsync(uuid: string, cacheMode?: number): Promise<GattDeviceServicesResult>

  destroy(): void

  [Symbol.dispose](): void
}

export class GattDeviceServicesResult {
  readonly status: number
  readonly protocolError: number | undefined
  readonly services: readonly GattDeviceService[]
}

export class GattDeviceService {
  readonly uuid: string
  readonly attributeHandle: number

  getCharacteristicsAsync(cacheMode?: number): Promise<GattCharacteristicsResult>

  getCharacteristicsForUuidAsync(
    uuid: string,
    cacheMode?: number
  ): Promise<GattCharacteristicsResult>

  destroy(): void

  [Symbol.dispose](): void
}

export class GattCharacteristicsResult {
  readonly status: number
  readonly protocolError: number | undefined
  readonly characteristics: readonly GattCharacteristic[]
}

export class GattCharacteristic {
  readonly uuid: string
  readonly attributeHandle: number
  readonly characteristicProperties: number

  readValueAsync(cacheMode?: number): Promise<GattReadResult>

  writeValueWithResultAsync(value: Uint8Array, writeOption?: number): Promise<GattWriteResult>
}

export class GattReadResult {
  readonly status: number
  readonly value: Uint8Array
  readonly protocolError: number | undefined
}

export class GattWriteResult {
  readonly status: number
  readonly protocolError: number | undefined
}

export class BluetoothDeviceId {
  static fromId(id: string): BluetoothDeviceId

  readonly id: string
  readonly isClassicDevice: boolean
  readonly isLowEnergyDevice: boolean
}

export interface GattSessionStatusChanged {
  status: number
  error: number
}

export interface GattSessionEventMap extends EventMap {
  sessionStatusChanged: [event: GattSessionStatusChanged]
  maxPduSizeChanged: []
}

export class GattSession extends EventEmitter<GattSessionEventMap> {
  static fromDeviceIdAsync(deviceId: BluetoothDeviceId): Promise<GattSession | null>

  readonly deviceId: BluetoothDeviceId
  readonly canMaintainConnection: boolean
  maintainConnection: boolean
  readonly sessionStatus: number
  readonly maxPduSize: number

  destroy(): void

  [Symbol.dispose](): void
}

export interface BluetoothLEAdvertisementDataSection {
  dataType: number
  data: Uint8Array
}

export interface BluetoothLEAdvertisementSnapshot {
  localName: string
  serviceUuids: string[]
  flags: number
  dataSections: BluetoothLEAdvertisementDataSection[]
}

export interface BluetoothLEAdvertisementReceived {
  bluetoothAddress: bigint
  bluetoothAddressType: number
  rawSignalStrengthInDBm: number
  advertisementType: number
  timestamp: number
  transmitPowerLevelInDBm: number | undefined
  isAnonymous: boolean
  isConnectable: boolean
  isScannable: boolean
  isDirected: boolean
  isScanResponse: boolean
  advertisement: BluetoothLEAdvertisementSnapshot
}

export * as constants from './lib/constants'

export interface BluetoothLEManufacturerData {
  readonly companyId: number
  readonly data: Uint8Array
}

export interface BluetoothLEAdvertisementBytePattern {
  readonly dataType: number
  readonly offset: number
  readonly data: Uint8Array
}

export class BluetoothLEAdvertisement {
  constructor()

  localName: string

  get flags(): number
  set flags(flags: number | null | undefined)

  serviceUuids: readonly string[]

  manufacturerData: readonly BluetoothLEManufacturerData[]

  dataSections: readonly Readonly<BluetoothLEAdvertisementDataSection>[]

  getManufacturerDataByCompanyId(companyId: number): readonly BluetoothLEManufacturerData[]

  getSectionsByType(dataType: number): readonly Readonly<BluetoothLEAdvertisementDataSection>[]
}

export class BluetoothLEAdvertisementFilter {
  constructor()

  advertisement: BluetoothLEAdvertisement

  bytePatterns: readonly BluetoothLEAdvertisementBytePattern[]
}

export interface BluetoothLEAdvertisementWatcherEventMap extends EventMap {
  received: [event: BluetoothLEAdvertisementReceived]
  stopped: [error: number]
}

export class BluetoothLEAdvertisementWatcher extends EventEmitter<BluetoothLEAdvertisementWatcherEventMap> {
  constructor(advertisementFilter?: BluetoothLEAdvertisementFilter)

  readonly status: number

  scanningMode: number

  advertisementFilter: BluetoothLEAdvertisementFilter

  start(): void

  stop(): void

  destroy(): void

  [Symbol.dispose](): void
}
