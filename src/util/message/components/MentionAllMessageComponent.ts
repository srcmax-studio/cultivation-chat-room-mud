import { MessageComponent } from '../MessageComponent.js'

export class MentionAllMessageComponent extends MessageComponent {
  constructor() {
    super('');
  }

  override toString(): string {
    return ' @everyone ';
  }
}
