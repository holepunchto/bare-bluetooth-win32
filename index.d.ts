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
  static readonly STATE: {
    readonly UNKNOWN: number
    readonly ON: number
    readonly OFF: number
    readonly DISABLED: number
  }

  readonly state: number

  destroy(): void

  [Symbol.dispose](): void
}

export interface BluetoothLEAdvertisement {
  localName: string
  serviceUuids: string[]
  flags: number | null
}

export interface BluetoothLEAdvertisementReceived {
  bluetoothAddress: bigint
  bluetoothAddressType: number
  rawSignalStrengthInDBm: number
  advertisementType: number
  timestamp: number
  transmitPowerLevelInDBm: number | null
  isAnonymous: boolean
  isConnectable: boolean
  isScannable: boolean
  isDirected: boolean
  isScanResponse: boolean
  advertisement: BluetoothLEAdvertisement
}

export const BluetoothAddressType: {
  readonly PUBLIC: number
  readonly RANDOM: number
  readonly UNSPECIFIED: number
}

export const BluetoothLEAdvertisementType: {
  readonly CONNECTABLE_UNDIRECTED: number
  readonly CONNECTABLE_DIRECTED: number
  readonly SCANNABLE_UNDIRECTED: number
  readonly NON_CONNECTABLE_UNDIRECTED: number
  readonly SCAN_RESPONSE: number
  readonly EXTENDED: number
}

export const BluetoothLEAdvertisementFlags: {
  readonly NONE: number
  readonly LIMITED_DISCOVERABLE_MODE: number
  readonly GENERAL_DISCOVERABLE_MODE: number
  readonly CLASSIC_NOT_SUPPORTED: number
  readonly DUAL_MODE_CONTROLLER_CAPABLE: number
  readonly DUAL_MODE_HOST_CAPABLE: number
}

export interface BluetoothLEAdvertisementWatcherEventMap extends EventMap {
  received: [event: BluetoothLEAdvertisementReceived]
  stopped: [error: number]
}

export class BluetoothLEAdvertisementWatcher extends EventEmitter<BluetoothLEAdvertisementWatcherEventMap> {
  static readonly STATUS: {
    readonly CREATED: number
    readonly STARTED: number
    readonly STOPPING: number
    readonly STOPPED: number
    readonly ABORTED: number
  }

  static readonly SCANNING_MODE: {
    readonly PASSIVE: number
    readonly ACTIVE: number
    readonly NONE: number
  }

  readonly status: number

  scanningMode: number

  start(): void

  stop(): void

  destroy(): void

  [Symbol.dispose](): void
}
