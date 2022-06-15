import { MessageComponent } from '../MessageComponent.js'

export class ChannelRedirectMessageComponent extends MessageComponent {
  override toString(): string {
    return `<#${this.payload}>`;
  }
}
