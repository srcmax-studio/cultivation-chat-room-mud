import { StringDecoder } from 'node:string_decoder'

enum DecoderState {
  Data,
  Iac,
  Option,
  Subnegotiation,
  SubnegotiationIac,
}

const IAC = 255
const SB = 250
const SE = 240
const WILL = 251
const WONT = 252
const DO = 253
const DONT = 254

export class TelnetDecoder {
  private state = DecoderState.Data
  private readonly textDecoder = new StringDecoder('utf8')

  decode(chunk: Buffer): string {
    const data: number[] = []
    for (const byte of chunk) {
      switch (this.state) {
        case DecoderState.Data:
          if (byte === IAC) {
            this.state = DecoderState.Iac
          } else {
            data.push(byte)
          }
          break
        case DecoderState.Iac:
          if (byte === IAC) {
            data.push(byte)
            this.state = DecoderState.Data
          } else if (byte === WILL || byte === WONT || byte === DO || byte === DONT) {
            this.state = DecoderState.Option
          } else if (byte === SB) {
            this.state = DecoderState.Subnegotiation
          } else {
            this.state = DecoderState.Data
          }
          break
        case DecoderState.Option:
          this.state = DecoderState.Data
          break
        case DecoderState.Subnegotiation:
          if (byte === IAC) {
            this.state = DecoderState.SubnegotiationIac
          }
          break
        case DecoderState.SubnegotiationIac:
          this.state = byte === SE ? DecoderState.Data : DecoderState.Subnegotiation
          break
      }
    }
    return this.textDecoder.write(Buffer.from(data))
  }

  end(): string {
    return this.textDecoder.end()
  }
}
