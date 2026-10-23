export class BluetoothAdapter {
  readonly deviceId: string
  readonly bluetoothAddress: bigint
  readonly isLowEnergySupported: boolean
  readonly isCentralRoleSupported: boolean
  readonly isPeripheralRoleSupported: boolean

  static getDefaultAsync(): Promise<BluetoothAdapter | null>

  getRadioAsync(): Promise<Radio | null>
}

export class Radio {
  static readonly STATE: {
    readonly UNKNOWN: number
    readonly ON: number
    readonly OFF: number
    readonly DISABLED: number
  }

  readonly state: number
}
