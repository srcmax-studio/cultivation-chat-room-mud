import { MessageComponent } from '../MessageComponent.js'

export class EmojiMessageComponent extends MessageComponent {
  override toString(): string {
    return `<emoji:${this.payload}>`;
  }
}
