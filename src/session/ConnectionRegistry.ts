import type { Session } from "./Session.js";
import type { LiveMessagePublisher } from "../application/social/LiveMessagePublisher.js";
import type { AccessEvent } from "../application/ports/ClientConnection.js";

export class ConnectionRegistry implements LiveMessagePublisher {
  private readonly byConnection = new Map<string, Session>();
  private readonly byAccount = new Map<string, Session>();

  attach(session: Session): Session | undefined {
    const previous = this.byAccount.get(session.accountId);
    if (previous && previous.connection.id !== session.connection.id) {
      previous.connection.sendAccessMessage?.({
        type: "session_revoked",
        ...(previous.browserSessionId ? { sessionId: previous.browserSessionId } : {}),
        reason: "REPLACED",
        fallback: "您的账号已在另一个连接登录。",
      });
      previous.connection.close("您的账号已在另一个连接登录。");
    }
    this.byConnection.set(session.connection.id, session);
    this.byAccount.set(session.accountId, session);
    return previous;
  }

  get(connectionId: string): Session | undefined {
    return this.byConnection.get(connectionId);
  }

  detach(connectionId: string): Session | undefined {
    const session = this.byConnection.get(connectionId);
    if (!session) {
      return undefined;
    }
    this.byConnection.delete(connectionId);
    if (this.byAccount.get(session.accountId)?.connection.id === connectionId) {
      this.byAccount.delete(session.accountId);
    }
    return session;
  }

  onlineCharacterIds(): string[] {
    return [...this.byAccount.values()].map((session) => session.characterId);
  }
  publish(characterIds: readonly string[], message: string | AccessEvent): void {
    const recipients = new Set(characterIds);
    for (const session of this.byAccount.values()) {
      if (!recipients.has(session.characterId)) continue;
      if (typeof message === "string") {
        session.connection.sendText(message);
      } else if (session.connection.sendEvent) {
        session.connection.sendEvent(message);
      } else {
        session.connection.sendText(message.fallback);
      }
    }
  }
}
