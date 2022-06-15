import type { MessageComponent } from './MessageComponent.js'
import type { CommandSender } from '../../CommandSender.js'
import { LineBreakMessageComponent } from './components/LineBreakMessageComponent.js'
import { TextMessageComponent } from './components/TextMessageComponent.js'
import { MentionMessageComponent } from './components/MentionMessageComponent.js'
import { MentionAllMessageComponent } from './components/MentionAllMessageComponent.js'
import { EmojiMessageComponent } from './components/EmojiMessageComponent.js'
import { ChannelRedirectMessageComponent } from './components/ChannelRedirectMessageComponent.js'
import type { MessageToCreate } from 'qq-guild-bot'

export class MessageBuilder {
  msg_id: string | undefined;
  components: MessageComponent[] = [];

  build(): MessageToCreate {
    let output = '';
    for (const component of this.components) {
      output += component;
    }
    return {
      content: output,
      msg_id: this.msg_id
    };
  }

  toString(): string {
    return this.build().content ?? '';
  }

  static fromSender(sender: CommandSender): MessageBuilder {
    const builder = new MessageBuilder();
    builder.msg_id = sender.data.msg.id;
    return builder;
  }

  component(component: MessageComponent): MessageBuilder {
    this.components.push(component);
    return this;
  }

  break(): MessageBuilder {
    return this.component(new LineBreakMessageComponent());
  }

  text(text: string): MessageBuilder {
    return this.component(new TextMessageComponent(text));
  }

  line(text: string): MessageBuilder {
    return this.component(new TextMessageComponent(text)).break();
  }

  mention(userId: string): MessageBuilder {
    return this.component(new MentionMessageComponent(userId));
  }

  mentionAll(): MessageBuilder {
    return this.component(new MentionAllMessageComponent());
  }

  emoji(id: string) {
    return this.component(new EmojiMessageComponent(id));
  }

  channelRedirect(id: string) {
    return this.component(new ChannelRedirectMessageComponent(id));
  }
}
