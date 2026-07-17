import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ACCESS_PROTOCOL_VERSION,
  type CommandResultPayload,
  type ServerMessage,
} from "@cultivation-mud/access-protocol";
import type { FeedEntry, GameSocketState } from "./types.js";

const SESSION_KEY = "cultivation-mud-session";

function socketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) return configured;
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/game`;
}

function channelOf(text: string): FeedEntry["channel"] {
  if (/\[世界\]|世界频道/u.test(text)) return "world";
  if (/\[附近\]|附近频道|说：/u.test(text)) return "nearby";
  if (/\[群组\]|群聊/u.test(text)) return "group";
  if (/私聊|密语/u.test(text)) return "private";
  return "system";
}

function commandKey(command: string): string {
  return command.trim().split(/\s/u)[0]?.toLocaleLowerCase("en-US") ?? "";
}

export function rememberSession(account: string, secret: string): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ account, secret }));
}

export function useGameSocket(): GameSocketState {
  const [connection, setConnection] = useState<GameSocketState["connection"]>("connecting");
  const [authenticated, setAuthenticated] = useState(false);
  const [entries, setEntries] = useState<FeedEntry[]>([]);
  const [latest, setLatest] = useState<ReadonlyMap<string, CommandResultPayload>>(new Map());
  const [recoverySecret, setRecoverySecret] = useState<string | null>(null);
  const [serverHello, setServerHello] = useState<GameSocketState["serverHello"]>(null);
  const socket = useRef<WebSocket | undefined>(undefined);
  const pending = useRef<string[]>([]);
  const sequence = useRef(0);
  const retry = useRef(0);
  const reconnectTimer = useRef<number | undefined>(undefined);
  const heartbeat = useRef<number | undefined>(undefined);
  const bootstrapTimer = useRef<number | undefined>(undefined);
  const manuallyClosed = useRef(false);

  const append = useCallback((entry: Omit<FeedEntry, "id" | "occurredAt">) => {
    setEntries(current => [
      ...current.slice(-499),
      { ...entry, id: ++sequence.current, occurredAt: new Date() },
    ]);
  }, []);

  const connect = useCallback(() => {
    window.clearTimeout(reconnectTimer.current);
    window.clearInterval(heartbeat.current);
    window.clearTimeout(bootstrapTimer.current);
    const previous = socket.current;
    socket.current = undefined;
    previous?.close();
    manuallyClosed.current = false;
    setConnection(retry.current ? "reconnecting" : "connecting");
    const ws = new WebSocket(socketUrl());
    socket.current = ws;
    ws.addEventListener("open", () => {
      if (socket.current !== ws) {
        ws.close();
        return;
      }
      retry.current = 0;
      setConnection("connected");
      ws.send(JSON.stringify({
        type: "hello",
        protocolVersion: ACCESS_PROTOCOL_VERSION,
        client: "player-web/1.0.0",
      }));
      const remembered = sessionStorage.getItem(SESSION_KEY);
      if (remembered) {
        try {
          const credentials = JSON.parse(remembered) as { account: string; secret: string };
          pending.current.push("login");
          ws.send(JSON.stringify({
            type: "command",
            protocolVersion: ACCESS_PROTOCOL_VERSION,
            command: `login ${credentials.account} ${credentials.secret}`,
          }));
        } catch {
          sessionStorage.removeItem(SESSION_KEY);
        }
      }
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
      if (message.type === "hello") {
        setServerHello(message);
        window.clearInterval(heartbeat.current);
        heartbeat.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: "ping",
              protocolVersion: ACCESS_PROTOCOL_VERSION,
              timestamp: Date.now(),
            }));
          }
        }, message.heartbeatIntervalMs);
        return;
      }
      if (message.type === "pong") return;
      if (message.type === "protocol_error") {
        append({ kind: "error", channel: "system", text: `${message.code}：${message.message}` });
        return;
      }
      if (message.type === "event") {
        append({ kind: "event", channel: channelOf(message.text), text: message.text });
        return;
      }
      if (message.type === "text") {
        const secret = message.text.match(/恢复密钥：([^\r\n]+)/u)?.[1];
        if (secret) setRecoverySecret(secret);
        if (/已自动登录|欢迎回来/u.test(message.text)) {
          const authenticationCommand = commandKey(pending.current[0] ?? "");
          if (authenticationCommand === "login" || authenticationCommand === "register") {
            pending.current.shift();
          }
          setAuthenticated(true);
          window.clearTimeout(bootstrapTimer.current);
          bootstrapTimer.current = window.setTimeout(() => {
            if (socket.current !== ws || ws.readyState !== WebSocket.OPEN) return;
            for (const command of ["look", "status", "vitals", "quests", "inventory"]) {
              pending.current.push(command);
              ws.send(JSON.stringify({ type: "command", protocolVersion: ACCESS_PROTOCOL_VERSION, command }));
            }
          }, 80);
        }
        if (/账号或恢复密钥不正确/u.test(message.text)) {
          if (commandKey(pending.current[0] ?? "") === "login") pending.current.shift();
          sessionStorage.removeItem(SESSION_KEY);
        }
        append({ kind: "text", channel: channelOf(message.text), text: message.text });
        return;
      }
      const command = pending.current.shift();
      if (command) {
        const key = commandKey(command);
        setLatest(current => {
          const next = new Map(current);
          next.set(key, message.result);
          return next;
        });
      }
      append({
        kind: "result",
        channel: "system",
        text: [message.result.title, ...message.result.lines].filter(Boolean).join("\n"),
        command,
        result: message.result,
      });
      if (message.result.disconnect) setAuthenticated(false);
    });
    ws.addEventListener("close", () => {
      if (socket.current !== ws) return;
      window.clearInterval(heartbeat.current);
      window.clearTimeout(bootstrapTimer.current);
      setConnection("offline");
      if (manuallyClosed.current) return;
      retry.current += 1;
      const wait = Math.min(15_000, 500 * 2 ** Math.min(retry.current, 5));
      reconnectTimer.current = window.setTimeout(connect, wait);
    });
    ws.addEventListener("error", () => {
      if (socket.current !== ws) return;
      append({ kind: "error", channel: "system", text: "连接发生错误，正在准备重试。" });
    });
  }, [append]);

  useEffect(() => {
    connect();
    return () => {
      manuallyClosed.current = true;
      window.clearTimeout(reconnectTimer.current);
      window.clearInterval(heartbeat.current);
      window.clearTimeout(bootstrapTimer.current);
      const current = socket.current;
      socket.current = undefined;
      current?.close();
    };
  }, [connect]);

  const send = useCallback((command: string) => {
    const value = command.trim();
    if (!value || socket.current?.readyState !== WebSocket.OPEN) return;
    pending.current.push(value);
    socket.current.send(JSON.stringify({
      type: "command",
      protocolVersion: ACCESS_PROTOCOL_VERSION,
      command: value,
    }));
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setAuthenticated(false);
    manuallyClosed.current = true;
    if (socket.current?.readyState === WebSocket.OPEN) {
      pending.current.push("quit");
      socket.current.send(JSON.stringify({ type: "command", command: "quit" }));
    }
  }, []);

  return useMemo(() => ({
    connection,
    authenticated,
    entries,
    latest,
    recoverySecret,
    serverHello,
    send,
    reconnect: connect,
    clearRecoverySecret: () => setRecoverySecret(null),
    logout,
  }), [authenticated, connect, connection, entries, latest, logout, recoverySecret, send, serverHello]);
}
