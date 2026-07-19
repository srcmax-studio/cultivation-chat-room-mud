import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ACCESS_PROTOCOL_VERSION,
  type CommandResultPayload,
  type ServerMessage,
} from "@cultivation-mud/access-protocol";
import type { FeedChannel, FeedEntry, GameSocketState } from "./types.js";

const SESSION_KEY = "cultivation-mud-player-session-v2";

interface StoredSession {
  sessionId: string;
  sessionToken: string;
  expiresAt: string;
}

function socketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) return configured;
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/game`;
}

function commandKey(command: string): string {
  return command.trim().split(/\s/u)[0]?.toLocaleLowerCase("en-US") ?? "";
}

export function resultCacheKeys(
  command: string,
  result: CommandResultPayload,
): string[] {
  const keys = new Set([commandKey(command)]);
  if (result.view) keys.add(result.view);
  if (result.view === "scene") keys.add("look");
  if (result.view === "character") keys.add("status");
  return [...keys].filter(Boolean);
}

const QUEST_MUTATION_COMMANDS = new Set([
  "accept", "ac", "接取", "接任务",
  "abandon", "ab", "放弃任务", "弃任务",
  "submit", "su", "提交任务", "交任务",
]);

export function questRefreshCommand(
  command: string | undefined,
  result: CommandResultPayload,
): "quests" | null {
  if (!command || result.type === "error") return null;
  return QUEST_MUTATION_COMMANDS.has(commandKey(command)) ? "quests" : null;
}

function requestId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `web:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

function readSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredSession>;
    if (!value.sessionId || !value.sessionToken || !value.expiresAt) throw new Error("invalid session");
    if (new Date(value.expiresAt) <= new Date()) throw new Error("expired session");
    return value as StoredSession;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

function storeSession(session: StoredSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

function deviceName(): string {
  return [navigator.platform, navigator.userAgent].filter(Boolean).join(" | ").slice(0, 128) || "浏览器";
}

function legacyEventChannel(message: Extract<ServerMessage, { type: "event" }>): FeedChannel {
  if (message.protocolVersion === 2) return message.channel;
  if (message.event === "combat" || message.event === "expedition") return message.event;
  return "system";
}

export function useGameSocket(): GameSocketState {
  const [connection, setConnection] = useState<GameSocketState["connection"]>("connecting");
  const [authenticated, setAuthenticated] = useState(false);
  const [identity, setIdentity] = useState<GameSocketState["identity"]>(null);
  const [entries, setEntries] = useState<FeedEntry[]>([]);
  const [latest, setLatest] = useState<ReadonlyMap<string, CommandResultPayload>>(new Map());
  const [recoverySecret, setRecoverySecret] = useState<string | null>(null);
  const [serverHello, setServerHello] = useState<GameSocketState["serverHello"]>(null);
  const [network, setNetwork] = useState<GameSocketState["network"]>({
    latencyMs: null,
    reconnectAttempt: 0,
    lastMessageAt: null,
  });
  const [pendingCount, setPendingCount] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const socket = useRef<WebSocket | undefined>(undefined);
  const pending = useRef(new Map<string, string>());
  const sequence = useRef(0);
  const retry = useRef(0);
  const reconnectTimer = useRef<number | undefined>(undefined);
  const heartbeat = useRef<number | undefined>(undefined);
  const manuallyClosed = useRef(false);
  const resumedForSocket = useRef(false);

  const append = useCallback((entry: Omit<FeedEntry, "id" | "occurredAt"> & {
    id?: string;
    occurredAt?: Date;
  }) => {
    setEntries(current => [
      ...current.slice(-999),
      {
        ...entry,
        id: entry.id ?? `local:${++sequence.current}`,
        occurredAt: entry.occurredAt ?? new Date(),
      },
    ]);
  }, []);

  const settlePending = useCallback((id: string | undefined): string | undefined => {
    if (!id) return undefined;
    const command = pending.current.get(id);
    pending.current.delete(id);
    setPendingCount(pending.current.size);
    return command;
  }, []);

  const transmitCommand = useCallback((ws: WebSocket, command: string): string | null => {
    const value = command.trim();
    if (!value || ws.readyState !== WebSocket.OPEN) return null;
    const id = requestId();
    pending.current.set(id, value);
    setPendingCount(pending.current.size);
    ws.send(JSON.stringify({
      type: "command",
      protocolVersion: 2,
      requestId: id,
      command: value,
    }));
    return id;
  }, []);

  const bootstrap = useCallback((ws: WebSocket) => {
    for (const command of ["look", "status", "vitals", "quests", "inventory", "sessions list", "combat log"]) {
      transmitCommand(ws, command);
    }
  }, [transmitCommand]);

  const connect = useCallback(() => {
    window.clearTimeout(reconnectTimer.current);
    window.clearInterval(heartbeat.current);
    const previous = socket.current;
    socket.current = undefined;
    previous?.close();
    manuallyClosed.current = false;
    resumedForSocket.current = false;
    setConnection(retry.current ? "reconnecting" : "connecting");
    setNetwork(current => ({ ...current, reconnectAttempt: retry.current }));
    const ws = new WebSocket(socketUrl());
    socket.current = ws;
    ws.addEventListener("open", () => {
      if (socket.current !== ws) {
        ws.close();
        return;
      }
      setConnection("connected");
      ws.send(JSON.stringify({
        type: "hello",
        protocolVersion: ACCESS_PROTOCOL_VERSION,
        client: "player-web/1.6.0",
      }));
    });
    ws.addEventListener("message", event => {
      if (socket.current !== ws) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        append({ kind: "error", channel: "system", text: "服务端返回了无法解析的消息。" });
        return;
      }
      setNetwork(current => ({ ...current, lastMessageAt: new Date() }));
      if (message.type === "hello") {
        setServerHello(message);
        window.clearInterval(heartbeat.current);
        heartbeat.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: "ping",
              protocolVersion: 2,
              timestamp: Date.now(),
            }));
          }
        }, message.heartbeatIntervalMs);
        const remembered = readSession();
        if (message.protocolVersion === 2 && remembered && !resumedForSocket.current) {
          resumedForSocket.current = true;
          const id = requestId();
          ws.send(JSON.stringify({
            type: "resume",
            protocolVersion: 2,
            requestId: id,
            sessionToken: remembered.sessionToken,
            deviceName: deviceName(),
          }));
        }
        return;
      }
      if (message.type === "pong") {
        if (message.timestamp !== undefined) {
          setNetwork(current => ({ ...current, latencyMs: Math.max(0, Date.now() - message.timestamp!) }));
        }
        return;
      }
      if (message.type === "auth_required") {
        setAuthenticated(false);
        setIdentity(null);
        append({ kind: "text", channel: "system", text: message.fallback });
        return;
      }
      if (message.type === "registration_succeeded") {
        setIdentity(message.identity);
        setAuthError(null);
        append({ kind: "event", channel: "system", requestId: message.requestId, text: message.fallback });
        return;
      }
      if (message.type === "recovery_secret") {
        setRecoverySecret(message.recoverySecret);
        append({ kind: "event", channel: "system", requestId: message.requestId, text: message.fallback });
        return;
      }
      if (message.type === "auth_succeeded" || message.type === "session_resumed") {
        storeSession(message.session);
        settlePending(message.requestId);
        setAuthenticated(true);
        setIdentity(message.identity);
        setAuthError(null);
        retry.current = 0;
        setNetwork(current => ({ ...current, reconnectAttempt: 0 }));
        append({ kind: "event", channel: "system", requestId: message.requestId, text: message.fallback });
        bootstrap(ws);
        return;
      }
      if (message.type === "auth_failed") {
        settlePending(message.requestId);
        if (message.code === "SESSION_INVALID") clearSession();
        setAuthenticated(false);
        setIdentity(null);
        setAuthError(message.fallback);
        append({ kind: "error", channel: "system", requestId: message.requestId, text: message.fallback });
        return;
      }
      if (message.type === "session_revoked") {
        const stored = readSession();
        if (!message.sessionId || stored?.sessionId === message.sessionId) clearSession();
        setAuthenticated(false);
        setIdentity(null);
        append({ kind: "event", channel: "system", text: message.fallback });
        return;
      }
      if (message.type === "rate_limited") {
        settlePending(message.requestId);
        append({ kind: "error", channel: "system", requestId: message.requestId, text: message.fallback });
        return;
      }
      if (message.type === "server_draining") {
        setConnection("reconnecting");
        append({ kind: "event", channel: "system", text: message.fallback });
        return;
      }
      if (message.type === "protocol_error") {
        settlePending(message.requestId);
        append({ kind: "error", channel: "system", requestId: message.requestId, text: `${message.code}：${message.message}` });
        return;
      }
      if (message.type === "event") {
        const text = message.protocolVersion === 2 ? message.fallback : message.text;
        append({
          id: message.protocolVersion === 2 ? message.eventId : undefined,
          kind: "event",
          channel: legacyEventChannel(message),
          text,
          requestId: message.protocolVersion === 2 ? message.requestId : undefined,
          occurredAt: new Date(message.occurredAt),
        });
        return;
      }
      if (message.type === "text") {
        append({ kind: "text", channel: "system", text: message.text });
        return;
      }
      if (message.type === "command_started") return;
      if (message.type === "command_progress") {
        append({
          kind: "progress",
          channel: "system",
          requestId: message.requestId,
          text: `${message.fallback} (${Math.round(message.progress * 100)}%)`,
        });
        return;
      }
      if (message.type === "command_result") {
        const id = message.protocolVersion === 2 ? message.requestId : undefined;
        const command = settlePending(id);
        if (command) {
          setLatest(current => {
            const next = new Map(current);
            for (const key of resultCacheKeys(command, message.result)) {
              next.set(key, message.result);
            }
            return next;
          });
        }
        const refreshCommand = questRefreshCommand(command, message.result);
        if (refreshCommand) transmitCommand(ws, refreshCommand);
        append({
          kind: "result",
          channel: "system",
          text: [message.result.title, ...message.result.lines].filter(Boolean).join("\n"),
          command,
          requestId: id,
          result: message.result,
        });
        if (message.result.disconnect) setAuthenticated(false);
      }
    });
    ws.addEventListener("close", () => {
      if (socket.current !== ws) return;
      window.clearInterval(heartbeat.current);
      setConnection("offline");
      pending.current.clear();
      setPendingCount(0);
      if (manuallyClosed.current) return;
      retry.current += 1;
      setNetwork(current => ({ ...current, reconnectAttempt: retry.current }));
      const wait = Math.min(15_000, 500 * 2 ** Math.min(retry.current, 5));
      reconnectTimer.current = window.setTimeout(connect, wait);
    });
    ws.addEventListener("error", () => {
      if (socket.current !== ws) return;
      append({ kind: "error", channel: "system", text: "连接发生错误，正在准备重试。" });
    });
  }, [append, bootstrap, settlePending, transmitCommand]);

  useEffect(() => {
    connect();
    return () => {
      manuallyClosed.current = true;
      window.clearTimeout(reconnectTimer.current);
      window.clearInterval(heartbeat.current);
      const current = socket.current;
      socket.current = undefined;
      current?.close();
    };
  }, [connect]);

  const send = useCallback((command: string) => {
    const current = socket.current;
    return current ? transmitCommand(current, command) : null;
  }, [transmitCommand]);

  useEffect(() => {
    if (!authenticated) return;
    const refreshVisibleQuests = () => {
      if (document.visibilityState === "visible") send("quests");
    };
    document.addEventListener("visibilitychange", refreshVisibleQuests);
    return () => document.removeEventListener("visibilitychange", refreshVisibleQuests);
  }, [authenticated, send]);

  const authenticate = useCallback((
    mode: "login" | "register",
    account: string,
    value: string,
  ) => {
    setAuthError(null);
    send(`${mode} ${account} ${value}`);
  }, [send]);

  const logout = useCallback(() => {
    clearSession();
    setAuthenticated(false);
    setIdentity(null);
    const current = socket.current;
    if (current?.readyState === WebSocket.OPEN) transmitCommand(current, "quit");
  }, [transmitCommand]);

  return useMemo(() => ({
    connection,
    authenticated,
    identity,
    entries,
    latest,
    recoverySecret,
    serverHello,
    network,
    pendingCount,
    authError,
    authenticate,
    send,
    reconnect: connect,
    clearRecoverySecret: () => setRecoverySecret(null),
    logout,
  }), [
    authError,
    authenticate,
    authenticated,
    connect,
    connection,
    entries,
    identity,
    latest,
    logout,
    network,
    pendingCount,
    recoverySecret,
    send,
    serverHello,
  ]);
}
