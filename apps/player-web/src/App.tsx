import {
  Activity,
  Backpack,
  BookOpen,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Compass,
  HeartPulse,
  LogOut,
  Map,
  Menu,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Swords,
  UserRound,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { CommandResultPayload } from "@cultivation-mud/access-protocol";
import { rememberSession, useGameSocket } from "./useGameSocket.js";
import type { ConnectionState, FeedEntry } from "./types.js";

const COMMANDS = [
  "help", "look", "go north", "go east", "go south", "go west", "map", "scan",
  "status", "vitals", "inventory", "equipment status", "quests", "guide", "mail list",
  "cultivate", "techniques", "martialarts", "daoheart", "recipes", "craft status",
  "events list", "combat log", "rank", "leaderboard realm", "expedition list",
  "friend list", "group members", "sect status", "mentor list", "company status",
  "trade list", "auction list", "achievements", "history", "time", "discord status",
];

const QUICK_GROUPS = [
  { label: "探索", icon: Compass, commands: ["look", "scan", "map", "players"] },
  { label: "成长", icon: Sparkles, commands: ["cultivate", "techniques", "daoheart", "vitals"] },
  { label: "事务", icon: Backpack, commands: ["inventory", "quests", "mail list", "recipes"] },
  { label: "多人", icon: Users, commands: ["who", "group members", "sect status", "leaderboard realm"] },
  { label: "战斗", icon: Swords, commands: ["combat log", "rank", "expedition list", "events list"] },
];

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  const labels: Record<ConnectionState, string> = {
    connecting: "连接中",
    connected: "已连接",
    reconnecting: "重连中",
    offline: "已断线",
  };
  return (
    <span className={`connection-badge ${state}`} role="status" aria-live="polite" aria-label={labels[state]}>
      {state === "connected" ? <Wifi size={14} /> : <WifiOff size={14} />}
      <span className="connection-label">{labels[state]}</span>
    </span>
  );
}

function AuthView({
  connection,
  onSubmit,
}: {
  connection: ConnectionState;
  onSubmit(mode: "login" | "register", account: string, value: string): void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [account, setAccount] = useState("");
  const [value, setValue] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(mode, account.trim(), value.trim());
  };
  return (
    <main className="auth-screen">
      <div className="auth-scrim" />
      <section className="auth-content" aria-labelledby="auth-title">
        <div className="brand-lockup">
          <span className="brand-seal" aria-hidden="true">灵</span>
          <div>
            <p>SrcMax Studio</p>
            <h1 id="auth-title">修真聊天群 MUD</h1>
          </div>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <div className="segmented" aria-label="身份操作">
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>登录</button>
            <button type="button" className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>注册</button>
          </div>
          <label>
            灵网账号
            <input
              autoComplete="username"
              minLength={3}
              maxLength={24}
              required
              value={account}
              onChange={event => setAccount(event.target.value)}
              placeholder="3–24 位账号"
            />
          </label>
          <label>
            {mode === "login" ? "恢复密钥" : "角色名"}
            <input
              autoComplete={mode === "login" ? "current-password" : "off"}
              minLength={mode === "login" ? 8 : 2}
              maxLength={mode === "login" ? 128 : 20}
              required
              type={mode === "login" ? "password" : "text"}
              value={value}
              onChange={event => setValue(event.target.value)}
              placeholder={mode === "login" ? "仅在本设备会话中使用" : "2–20 位角色名"}
            />
          </label>
          <button className="primary-command" type="submit" disabled={connection !== "connected"}>
            <ShieldCheck size={18} />
            {mode === "login" ? "进入九州灵网" : "创建角色"}
          </button>
          <ConnectionBadge state={connection} />
        </form>
      </section>
    </main>
  );
}

export function RecoveryModal({
  secret,
  onDone,
}: {
  secret: string;
  onDone(): void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(secret);
    setCopied(true);
  };
  return (
    <div className="modal-backdrop" role="presentation">
      <section className="recovery-dialog" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
        <div className="dialog-heading">
          <ShieldCheck size={22} />
          <h2 id="recovery-title">恢复密钥仅显示一次</h2>
        </div>
        <code>{secret}</code>
        <button type="button" className="copy-command" onClick={() => void copy()}>
          <Clipboard size={17} /> {copied ? "已复制" : "复制密钥"}
        </button>
        <label className="confirm-row">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          我已将密钥保存到安全的离线位置
        </label>
        <button type="button" className="primary-command" disabled={!confirmed} onClick={onDone}>
          进入游戏 <ChevronRight size={18} />
        </button>
      </section>
    </div>
  );
}

function ResultBlock({ result, empty = "暂无数据" }: { result?: CommandResultPayload; empty?: string }) {
  if (!result) return <p className="empty-state">{empty}</p>;
  return (
    <div className={`result-block ${result.type}`}>
      {result.title && <h3>{result.title}</h3>}
      {result.lines.map((line, index) => <p key={`${line}-${index}`}>{line}</p>)}
    </div>
  );
}

function IconCommand({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick(): void;
  children: React.ReactNode;
}) {
  return <button type="button" className="icon-command" title={title} aria-label={title} onClick={onClick}>{children}</button>;
}

export function CommandComposer({ onSend }: { onSend(command: string): void }) {
  const [value, setValue] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [cursor, setCursor] = useState(-1);
  const submit = () => {
    const command = value.trim();
    if (!command) return;
    onSend(command);
    setHistory(current => [...current.filter(item => item !== command), command].slice(-80));
    setCursor(-1);
    setValue("");
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      submit();
    }
    if (event.key === "ArrowUp" && history.length) {
      event.preventDefault();
      const next = cursor < 0 ? history.length - 1 : Math.max(0, cursor - 1);
      setCursor(next);
      setValue(history[next]!);
    }
    if (event.key === "ArrowDown" && cursor >= 0) {
      event.preventDefault();
      const next = cursor + 1;
      if (next >= history.length) {
        setCursor(-1);
        setValue("");
      } else {
        setCursor(next);
        setValue(history[next]!);
      }
    }
  };
  return (
    <div className="command-composer">
      <span aria-hidden="true">›</span>
      <input
        aria-label="游戏命令"
        autoCapitalize="off"
        autoComplete="off"
        list="command-suggestions"
        value={value}
        onChange={event => setValue(event.target.value)}
        onKeyDown={keyDown}
        placeholder="输入命令或中文别名"
      />
      <datalist id="command-suggestions">
        {COMMANDS.map(command => <option key={command} value={command} />)}
      </datalist>
      <IconCommand title="发送命令" onClick={submit}><Send size={18} /></IconCommand>
    </div>
  );
}

function WorldPane({ latest, send }: { latest: ReadonlyMap<string, CommandResultPayload>; send(command: string): void }) {
  return (
    <section className="pane world-pane" aria-label="场景">
      <div className="pane-heading">
        <div><Compass size={18} /><h2>当前场景</h2></div>
        <IconCommand title="刷新场景" onClick={() => send("look")}><RefreshCw size={17} /></IconCommand>
      </div>
      <ResultBlock result={latest.get("look")} empty="正在读取场景…" />
      <div className="direction-pad" aria-label="移动方向">
        <button type="button" onClick={() => send("go northwest")}>西北</button>
        <button type="button" onClick={() => send("go north")}>北</button>
        <button type="button" onClick={() => send("go northeast")}>东北</button>
        <button type="button" onClick={() => send("go west")}>西</button>
        <button type="button" className="center" title="观察周围" aria-label="观察周围" onClick={() => send("scan")}><Activity size={17} /></button>
        <button type="button" onClick={() => send("go east")}>东</button>
        <button type="button" onClick={() => send("go southwest")}>西南</button>
        <button type="button" onClick={() => send("go south")}>南</button>
        <button type="button" onClick={() => send("go southeast")}>东南</button>
      </div>
      <div className="quick-list">
        <button type="button" onClick={() => send("map")}><Map size={16} />地图</button>
        <button type="button" onClick={() => send("players")}><Users size={16} />附近</button>
        <button type="button" onClick={() => send("events list")}><Sparkles size={16} />事件</button>
      </div>
    </section>
  );
}

function TerminalPane({ entries, send }: { entries: FeedEntry[]; send(command: string): void }) {
  const [channel, setChannel] = useState<FeedEntry["channel"]>("all");
  const output = useRef<HTMLDivElement>(null);
  const filtered = channel === "all" ? entries : entries.filter(entry => entry.channel === channel);
  useEffect(() => {
    output.current?.scrollTo({ top: output.current.scrollHeight, behavior: "smooth" });
  }, [filtered.length]);
  const tabs: Array<{ value: FeedEntry["channel"]; label: string }> = [
    { value: "all", label: "全部" },
    { value: "world", label: "世界" },
    { value: "nearby", label: "附近" },
    { value: "group", label: "群组" },
    { value: "private", label: "私聊" },
    { value: "system", label: "系统" },
  ];
  return (
    <section className="pane terminal-pane" aria-label="灵网消息">
      <div className="channel-tabs" role="tablist" aria-label="消息频道">
        {tabs.map(tab => (
          <button key={tab.value} type="button" role="tab" aria-selected={channel === tab.value} className={channel === tab.value ? "active" : ""} onClick={() => setChannel(tab.value)}>
            {tab.label}
          </button>
        ))}
      </div>
      <div className="feed" ref={output} aria-live="polite" aria-relevant="additions">
        {filtered.length ? filtered.map(entry => (
          <article key={entry.id} className={`feed-entry ${entry.kind}`}>
            <time>{entry.occurredAt.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</time>
            {entry.command && <p className="echo">› {entry.command}</p>}
            <div>{entry.text.split("\n").map((line, index) => <p key={index}>{line}</p>)}</div>
          </article>
        )) : <p className="empty-state">当前频道暂无消息。</p>}
      </div>
      <CommandComposer onSend={send} />
    </section>
  );
}

function InspectorPane({ latest, send }: { latest: ReadonlyMap<string, CommandResultPayload>; send(command: string): void }) {
  const [tab, setTab] = useState("character");
  const tabs = [
    { id: "character", label: "角色", icon: UserRound },
    { id: "inventory", label: "背包", icon: Backpack },
    { id: "quests", label: "任务", icon: BookOpen },
    { id: "growth", label: "修炼", icon: Sparkles },
    { id: "social", label: "关系", icon: Users },
  ];
  const views: Record<string, { commands: string[]; results: string[] }> = {
    character: { commands: ["status", "vitals"], results: ["status", "vitals"] },
    inventory: { commands: ["inventory", "equipment status", "mail list"], results: ["inventory", "equipment", "mail"] },
    quests: { commands: ["quests", "events list", "guide"], results: ["quests", "events", "guide"] },
    growth: { commands: ["cultivate", "techniques", "martialarts", "daoheart"], results: ["cultivate", "techniques", "martialarts", "daoheart"] },
    social: { commands: ["friend list", "group members", "sect status", "mentor list"], results: ["friend", "group", "sect", "mentor"] },
  };
  const view = views[tab]!;
  return (
    <section className="pane inspector-pane" aria-label="角色信息">
      <div className="inspector-tabs" role="tablist">
        {tabs.map(item => {
          const Icon = item.icon;
          return <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} title={item.label} onClick={() => setTab(item.id)}><Icon size={17} /><span>{item.label}</span></button>;
        })}
      </div>
      <div className="inspector-content">
        {view.results.map(key => <ResultBlock key={key} result={latest.get(key)} />)}
      </div>
      <div className="panel-actions">
        {view.commands.map(command => <button type="button" key={command} onClick={() => send(command)}>{command}</button>)}
      </div>
    </section>
  );
}

function CommandDrawer({ open, onClose, send }: { open: boolean; onClose(): void; send(command: string): void }) {
  if (!open) return null;
  return (
    <aside className="command-drawer" aria-label="快捷命令">
      <div className="drawer-heading"><h2>快捷命令</h2><IconCommand title="关闭" onClick={onClose}><X size={18} /></IconCommand></div>
      {QUICK_GROUPS.map(group => {
        const Icon = group.icon;
        return (
          <section key={group.label}>
            <h3><Icon size={16} />{group.label}</h3>
            <div>{group.commands.map(command => <button type="button" key={command} onClick={() => { send(command); onClose(); }}>{command}</button>)}</div>
          </section>
        );
      })}
    </aside>
  );
}

export function App() {
  const game = useGameSocket();
  const [pendingAccount, setPendingAccount] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [mobilePane, setMobilePane] = useState<"world" | "terminal" | "inspector">("terminal");
  const submitAuth = (mode: "login" | "register", account: string, value: string) => {
    setPendingAccount(account);
    if (mode === "login") {
      rememberSession(account, value);
      game.send(`login ${account} ${value}`);
    } else {
      game.send(`register ${account} ${value}`);
    }
  };
  const finishRecovery = () => {
    if (game.recoverySecret && pendingAccount) rememberSession(pendingAccount, game.recoverySecret);
    game.clearRecoverySecret();
  };
  const title = useMemo(() => {
    const scene = game.latest.get("look")?.lines[0] ?? "九州灵网";
    return scene.replace(/[【】]/gu, "");
  }, [game.latest]);

  if (!game.authenticated) {
    return (
      <>
        <AuthView connection={game.connection} onSubmit={submitAuth} />
        {game.recoverySecret && <RecoveryModal secret={game.recoverySecret} onDone={finishRecovery} />}
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="compact-brand"><span>灵</span><div><strong>修真聊天群 MUD</strong><small>{title}</small></div></div>
        <div className="header-actions">
          <ConnectionBadge state={game.connection} />
          <IconCommand title="帮助" onClick={() => game.send("help")}><CircleHelp size={18} /></IconCommand>
          <IconCommand title="快捷命令" onClick={() => setDrawer(true)}><Menu size={18} /></IconCommand>
          <IconCommand title="退出" onClick={game.logout}><LogOut size={18} /></IconCommand>
        </div>
      </header>
      <main className={`game-layout mobile-${mobilePane}`}>
        <WorldPane latest={game.latest} send={game.send} />
        <TerminalPane entries={game.entries} send={game.send} />
        <InspectorPane latest={game.latest} send={game.send} />
      </main>
      <nav className="mobile-nav" aria-label="移动端主视图">
        <button type="button" className={mobilePane === "world" ? "active" : ""} onClick={() => setMobilePane("world")}><Compass size={19} />场景</button>
        <button type="button" className={mobilePane === "terminal" ? "active" : ""} onClick={() => setMobilePane("terminal")}><MessageCircle size={19} />灵网</button>
        <button type="button" className={mobilePane === "inspector" ? "active" : ""} onClick={() => setMobilePane("inspector")}><HeartPulse size={19} />角色</button>
      </nav>
      <CommandDrawer open={drawer} onClose={() => setDrawer(false)} send={game.send} />
      {game.recoverySecret && <RecoveryModal secret={game.recoverySecret} onDone={finishRecovery} />}
    </div>
  );
}
