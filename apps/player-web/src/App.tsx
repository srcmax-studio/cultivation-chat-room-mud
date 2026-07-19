import {
  Backpack,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Compass,
  HeartPulse,
  LogOut,
  Map,
  Menu,
  MessageCircle,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Swords,
  Sun,
  Trash2,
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
import { useGameSocket } from "./useGameSocket.js";
import type { ConnectionState, FeedEntry } from "./types.js";
import { CombatLogPanel } from "./CombatLogPanel.js";
import {
  resultData,
  type CharacterView,
  type EquipmentView,
  type InventoryView,
  type MapView,
  type QuestListView,
  type QuestView,
  type SceneView,
  type SessionView,
} from "./viewModels.js";

const COMMANDS = [
  "help", "look", "go north", "go east", "go south", "go west", "map", "scan",
  "status", "vitals", "inventory", "equipment status", "quests", "guide", "mail list",
  "cultivate", "techniques", "martialarts", "daoheart", "recipes", "craft status",
  "events list", "combat log", "rank", "season status", "leaderboard realm", "expedition list",
  "friend list", "group members", "sect status", "mentor list", "company status",
  "trade list", "auction list", "achievements", "history", "time", "discord status", "sessions list",
];

const QUICK_GROUPS = [
  { label: "探索", icon: Compass, commands: ["look", "scan", "map", "players"] },
  { label: "成长", icon: Sparkles, commands: ["cultivate", "techniques", "daoheart", "vitals"] },
  { label: "事务", icon: Backpack, commands: ["inventory", "quests", "mail list", "sessions list"] },
  { label: "多人", icon: Users, commands: ["who", "group members", "sect status", "season status", "leaderboard realm"] },
  { label: "战斗", icon: Swords, commands: ["combat log", "rank", "expedition list", "events list"] },
];

const UI_SETTINGS_KEY = "cultivation-mud-ui-settings";
const QUICK_COMMANDS_KEY = "cultivation-mud-quick-commands";
const ONBOARDING_KEY = "cultivation-mud-onboarding-v1";

interface UiSettings {
  theme: "dark" | "light" | "system";
  fontSize: number;
  reducedMotion: boolean;
  highContrast: boolean;
}

const DEFAULT_SETTINGS: UiSettings = {
  theme: "system",
  fontSize: 100,
  reducedMotion: false,
  highContrast: false,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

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
  error,
  onSubmit,
}: {
  connection: ConnectionState;
  error?: string | null;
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
          {error && <p className="auth-error" role="alert">{error}</p>}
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

export function WorldPane({ latest, send }: { latest: ReadonlyMap<string, CommandResultPayload>; send(command: string): void }) {
  const scene = resultData<SceneView>(latest.get("look"), "scene");
  const map = resultData<MapView>(latest.get("map"), "map");
  const [mapOpen, setMapOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const selected = map?.rooms.find(room => room.id === selectedRoom) ?? map?.rooms.find(room => room.current);
  const directExit = scene?.exits.find(exit => exit.targetId === selected?.id);
  return (
    <section className="pane world-pane" aria-label="场景">
      <div className="pane-heading">
        <div><Compass size={18} /><h2>当前场景</h2></div>
        <IconCommand title="刷新场景" onClick={() => send("look")}><RefreshCw size={17} /></IconCommand>
      </div>
      {scene ? (
        <div className="scene-view">
          <div className="scene-title-row">
            <div><h3>{scene.name}</h3><p>{scene.areaId}</p></div>
            <span>灵气 {scene.aura.toFixed(1)} · 危险 {scene.danger}</span>
          </div>
          <p>{scene.description}</p>
          <div className="exit-list" aria-label="场景出口">
            {scene.exits.map(exit => (
              <button key={`${exit.direction}:${exit.targetId}`} type="button" onClick={() => send(`go ${exit.direction}`)}>
                <span>{exit.direction}</span><strong>{exit.targetName}</strong><ChevronRight size={15} />
                {(exit.requirements?.length ?? 0) > 0 && (
                  <small className="entry-requirements">
                    准入（同时满足）：{exit.requirements!.map(requirement => requirement.label).join("；")}
                  </small>
                )}
              </button>
            ))}
          </div>
          {(scene.npcs.length > 0 || scene.objects.length > 0) && (
            <div className="scene-actors">
              {scene.npcs.map(npc => <button key={npc.id} type="button" onClick={() => send(`talk ${npc.id}`)}><UserRound size={14} />{npc.name}</button>)}
              {scene.objects.map(object => <button key={object.id} type="button" onClick={() => send(`interact ${object.id}`)}><Sparkles size={14} />{object.name}</button>)}
            </div>
          )}
        </div>
      ) : <ResultBlock result={latest.get("look")} empty="正在读取场景…" />}
      <div className="quick-list">
        <button type="button" onClick={() => {
          if (mapOpen) {
            setMapOpen(false);
            return;
          }
          setMapOpen(true);
          send("map");
        }}><Map size={16} />地图</button>
        <button type="button" onClick={() => send("players")}><Users size={16} />附近</button>
        <button type="button" onClick={() => send("events list")}><Sparkles size={16} />事件</button>
      </div>
      {mapOpen && (
        <section className="map-explorer" aria-label="交互地图">
          <header><h3>九州灵网地图</h3><IconCommand title="关闭地图" onClick={() => setMapOpen(false)}><X size={16} /></IconCommand></header>
          <div className="map-room-list">
            {map?.rooms.map(room => (
              <button
                key={room.id}
                type="button"
                className={`${room.current ? "current" : ""} ${room.id === selected?.id ? "selected" : ""}`}
                onClick={() => setSelectedRoom(room.id)}
              >
                <span>{room.areaId}</span><strong>{room.name}</strong><small className="danger">险 {room.danger}</small>
                {(room.entryConditions?.length ?? 0) > 0 && <small className="gate-count">准入要求 {room.entryConditions!.length}</small>}
              </button>
            )) ?? <p className="empty-state">正在载入地图…</p>}
          </div>
          {selected && (
            <footer>
              <div>
                <strong>{selected.name}</strong>
                <span>灵气 {selected.aura.toFixed(1)} · 危险 {selected.danger}</span>
                {(selected.entryConditions?.length ?? 0) > 0 && (
                  <ul aria-label="准入要求">
                    {selected.entryConditions!.map(requirement => (
                      <li key={`${requirement.type}:${requirement.value}`}>{requirement.label}</li>
                    ))}
                  </ul>
                )}
              </div>
              {directExit && <button type="button" onClick={() => send(`go ${directExit.direction}`)}>前往<ChevronRight size={15} /></button>}
            </footer>
          )}
        </section>
      )}
    </section>
  );
}

function TerminalPane({ entries, combat, send }: { entries: FeedEntry[]; combat?: CommandResultPayload; send(command: string): void }) {
  const [channel, setChannel] = useState<FeedEntry["channel"]>("all");
  const [mode, setMode] = useState<"network" | "combat">("network");
  const output = useRef<HTMLDivElement>(null);
  const filtered = channel === "all" ? entries : entries.filter(entry => entry.channel === channel);
  useEffect(() => {
    output.current?.scrollTo({ top: output.current.scrollHeight, behavior: "smooth" });
  }, [filtered.length]);
  const tabs: Array<{ value: FeedEntry["channel"]; label: string }> = [
    { value: "all", label: "全部" },
    { value: "world", label: "世界" },
    { value: "city", label: "城市" },
    { value: "nearby", label: "附近" },
    { value: "group", label: "群组" },
    { value: "private", label: "私聊" },
    { value: "combat", label: "战斗" },
    { value: "system", label: "系统" },
  ];
  return (
    <section className="pane terminal-pane" aria-label="灵网消息">
      <div className="terminal-view-tabs" role="tablist" aria-label="中央视图">
        <button type="button" role="tab" aria-selected={mode === "network"} className={mode === "network" ? "active" : ""} onClick={() => setMode("network")}><MessageCircle size={15} />灵网</button>
        <button type="button" role="tab" aria-selected={mode === "combat"} className={mode === "combat" ? "active" : ""} onClick={() => setMode("combat")}><Swords size={15} />战斗</button>
      </div>
      <div className="terminal-body">
        {mode === "network" ? (
          <div className="network-view">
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
          </div>
        ) : <CombatLogPanel result={combat} send={send} />}
      </div>
      <CommandComposer onSend={send} />
    </section>
  );
}

function CharacterPanel({
  status,
  vitals,
}: {
  status?: CommandResultPayload;
  vitals?: CommandResultPayload;
}) {
  const data = resultData<CharacterView>(status, "character");
  if (!data) return <><ResultBlock result={status} /><ResultBlock result={vitals} /></>;
  return (
    <div className="character-dashboard">
      <header><div><strong>{data.character.name}</strong><span>{data.character.publicId}</span></div><b>论道 {data.character.rank}</b></header>
      <dl className="stat-grid">
        <div><dt>体力</dt><dd>{data.character.energy}</dd></div>
        <div><dt>学识</dt><dd>{data.character.knowledge}</dd></div>
      </dl>
      <div className="wallet-grid">
        {data.wallets.map(wallet => <div key={wallet.currency}><span>{wallet.label}</span><strong>{wallet.balance}</strong></div>)}
      </div>
      <ResultBlock result={vitals} />
    </div>
  );
}

function InventoryPanel({
  inventory,
  equipment,
  send,
}: {
  inventory?: CommandResultPayload;
  equipment?: CommandResultPayload;
  send(command: string): void;
}) {
  const data = resultData<InventoryView>(inventory, "inventory");
  const equipped = resultData<EquipmentView>(equipment, "equipment");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [sort, setSort] = useState("name");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const categories = [...new Set(data?.items.map(item => item.category) ?? [])].sort();
  const items = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("zh-CN");
    const output = (data?.items ?? []).filter(item =>
      (category === "ALL" || item.category === category) &&
      (!normalized || item.name.toLocaleLowerCase("zh-CN").includes(normalized) || item.itemId.toLocaleLowerCase("en-US").includes(normalized)),
    );
    return [...output].sort((left, right) => {
      if (sort === "quantity") return right.quantity - left.quantity;
      if (sort === "quality") return String(left.quality).localeCompare(String(right.quality));
      return left.name.localeCompare(right.name, "zh-CN");
    });
  }, [category, data?.items, query, sort]);
  const keyOf = (item: InventoryView["items"][number]) => item.instanceId ?? item.itemId;
  const toggle = (key: string) => setSelected(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const selectedItems = (data?.items ?? []).filter(item => selected.has(keyOf(item)));
  const inspectSelected = () => selectedItems.forEach(item => send(`inspect ${item.itemId}`));
  const useSelected = () => {
    selectedItems.filter(item => item.category === "CONSUMABLE").forEach(item => send(`use ${item.itemId} 1`));
    send("inventory");
  };

  if (!data) return <><ResultBlock result={inventory} /><ResultBlock result={equipment} /></>;
  return (
    <div className="inventory-workspace">
      <div className="inventory-tools">
        <label><Search size={14} /><input aria-label="搜索背包" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索物品" /></label>
        <select aria-label="背包分类" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="ALL">全部分类</option>
          {categories.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
        <select aria-label="背包排序" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="name">名称</option><option value="quantity">数量</option><option value="quality">品质</option>
        </select>
      </div>
      <div className="inventory-list" aria-label="背包物品">
        {items.map(item => {
          const key = keyOf(item);
          return (
            <label key={key} className={selected.has(key) ? "selected" : ""}>
              <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />
              <span className={`quality-swatch quality-${String(item.quality ?? "MUNDANE").toLocaleLowerCase("en-US")}`} aria-hidden="true" />
              <span><strong>{item.name}</strong><small>{item.category} · {item.quality ?? "MUNDANE"}</small></span>
              <b>{item.quantity}{item.unit}</b>
            </label>
          );
        })}
        {!items.length && <p className="empty-state">没有匹配的物品。</p>}
      </div>
      {selected.size > 0 && (
        <div className="batch-actions" role="toolbar" aria-label="批量背包操作">
          <span>已选 {selected.size}</span>
          <button type="button" onClick={inspectSelected}>鉴定</button>
          <button type="button" onClick={useSelected} disabled={!selectedItems.some(item => item.category === "CONSUMABLE")}>使用</button>
          <IconCommand title="清除选择" onClick={() => setSelected(new Set())}><X size={15} /></IconCommand>
        </div>
      )}
      <section className="equipment-strip" aria-label="当前装备">
        <h3>当前装备</h3>
        {equipped?.equipment.length
          ? equipped.equipment.map(item => <button type="button" key={item.slot} onClick={() => send(`inspect ${item.itemId}`)}><span>{item.slot}</span><strong>{item.name}</strong></button>)
          : <p className="empty-state">尚未装备物品。</p>}
      </section>
    </div>
  );
}

const QUEST_CATEGORY_LABELS: Record<string, string> = {
  NORMAL: "普通",
  LONG: "长线",
  BRANCH: "支线",
  GROUP: "组队",
  SECT: "宗门",
  PRODUCTION: "生产",
  DAILY: "日常",
  WEEKLY: "周常",
  WORLD: "世界",
};

const QUEST_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: "可接取",
  ACTIVE: "进行中",
  READY: "待提交",
  COMPLETED: "已完成",
  ABANDONED: "已放弃",
  EXPIRED: "已过期",
  UPCOMING: "即将开放",
  UNAVAILABLE: "未开放",
};

const QUEST_AVAILABILITY_LABELS: Record<string, string> = {
  OPEN: "开放中",
  UPCOMING: "未开始",
  CLOSED: "已截止",
};

function formatQuestTime(value: string, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  } catch {
    return date.toLocaleString("zh-CN");
  }
}

function questStatusLabel(quest: QuestView): string {
  if (quest.status === "COMPLETED" && quest.period) return "本期已完成";
  return QUEST_STATUS_LABELS[quest.status] ?? quest.status;
}

function questSortRank(quest: QuestView): number {
  if (quest.status === "READY") return 0;
  if (quest.status === "ACTIVE") return 1;
  if (
    quest.period?.availability === "OPEN" &&
    ["AVAILABLE", "ABANDONED"].includes(quest.status)
  ) return 2;
  if (["AVAILABLE", "ABANDONED"].includes(quest.status)) return 3;
  if (quest.status === "COMPLETED") return 4;
  if (quest.period?.availability === "OPEN") return 5;
  if (quest.period) return 6;
  return 7;
}

function questAction(quest: QuestView): { label: string; command?: string; disabled?: boolean } | null {
  if (quest.period?.availability === "UPCOMING") return { label: "未开始", disabled: true };
  if (quest.period?.availability === "CLOSED") return { label: "已截止", disabled: true };
  if (quest.status === "AVAILABLE") return { label: "接取", command: `accept ${quest.id}` };
  if (quest.status === "ABANDONED") return { label: "重新接取", command: `accept ${quest.id}` };
  if (quest.status === "READY") return { label: "提交", command: `submit ${quest.id}` };
  if (quest.status === "ACTIVE") return { label: "放弃", command: `abandon ${quest.id}` };
  if (quest.status === "UPCOMING") return { label: "未开始", disabled: true };
  if (quest.status === "UNAVAILABLE") return { label: "未开放", disabled: true };
  return null;
}

export function QuestPanel({ result, send }: { result?: CommandResultPayload; send(command: string): void }) {
  const data = resultData<QuestListView>(result, "quests");
  const [tracked, setTracked] = useState(() => localStorage.getItem("cultivation-mud-tracked-quest"));
  const track = (id: string) => {
    setTracked(id);
    localStorage.setItem("cultivation-mud-tracked-quest", id);
  };
  if (!data) return <ResultBlock result={result} />;
  const sorted = [...data.quests].sort((left, right) =>
    questSortRank(left) - questSortRank(right) ||
    Number(right.id === tracked) - Number(left.id === tracked) ||
    left.title.localeCompare(right.title, "zh-CN"),
  );
  return (
    <div className="quest-tracker">
      <div className="quest-list-time" aria-label="任务目录时间">
        <span>服务器时间</span>
        <time dateTime={data.serverNow}>{formatQuestTime(data.serverNow, data.timeZone)}</time>
        <small>{data.timeZone}</small>
      </div>
      {sorted.map(quest => {
        const action = questAction(quest);
        const periodTimeZone = quest.period?.timezone ?? data.timeZone;
        const statusClass = quest.status.toLocaleLowerCase("en-US").replaceAll("_", "-");
        return (
          <article key={quest.id} className={quest.id === tracked ? "tracked" : ""} data-status={quest.status}>
            <header>
              <div><span>{QUEST_CATEGORY_LABELS[quest.category] ?? quest.category}</span><h3>{quest.title}</h3></div>
              <button type="button" aria-label={`追踪${quest.title}`} aria-pressed={quest.id === tracked} onClick={() => track(quest.id)}>{quest.id === tracked ? <CheckCircle2 size={18} /> : <Check size={18} />}</button>
            </header>
            <p>{quest.description}</p>
            {quest.startRoomName && <div className="quest-start-room"><span>接取地点</span><strong>{quest.startRoomName}</strong></div>}
            {quest.period && (
              <section className="quest-period" aria-label={`${quest.title}周期`}>
                <div className="quest-period-heading">
                  <span>本期</span>
                  <strong>{quest.period.label}</strong>
                  <b className={`availability-${quest.period.availability.toLocaleLowerCase("en-US")}`}>{QUEST_AVAILABILITY_LABELS[quest.period.availability]}</b>
                </div>
                <div className="quest-period-times">
                  <span>{quest.period.availability === "UPCOMING" ? "开放于" : "起始"} <time dateTime={quest.period.startsAt}>{formatQuestTime(quest.period.startsAt, periodTimeZone)}</time></span>
                  <span>截止 <time dateTime={quest.period.endsAt}>{formatQuestTime(quest.period.endsAt, periodTimeZone)}</time></span>
                  <span>刷新 {quest.period.refreshAt
                    ? <time dateTime={quest.period.refreshAt}>{formatQuestTime(quest.period.refreshAt, periodTimeZone)}</time>
                    : <em>无固定时间</em>}</span>
                </div>
                <small>{periodTimeZone}</small>
              </section>
            )}
            {quest.history && (
              <div className="quest-history">
                <span>历史：累计完成 {quest.history.completedPeriods} 期</span>
                <span>{quest.history.previous
                  ? `上一记录：${quest.history.previous.label} · ${QUEST_STATUS_LABELS[quest.history.previous.status] ?? quest.history.previous.status}`
                  : "暂无上期记录"}</span>
                {quest.history.previous?.completedAt && <time dateTime={quest.history.previous.completedAt}>完成于 {formatQuestTime(quest.history.previous.completedAt, periodTimeZone)}</time>}
              </div>
            )}
            <div className="quest-steps">
              {quest.steps.map(step => (
                <div key={step.id} className={step.complete ? "complete" : ""}>
                  <span>{step.complete ? <Check size={13} /> : null}{step.text}</span>
                  <progress max={step.required} value={step.current} aria-label={`${step.text}进度`} />
                  <small>{step.current}/{step.required}</small>
                </div>
              ))}
            </div>
            <footer>
              {action && <button type="button" disabled={action.disabled} onClick={() => action.command && send(action.command)}>{action.label}</button>}
              <span className={`quest-status status-${statusClass}`}>{questStatusLabel(quest)}</span>
            </footer>
          </article>
        );
      })}
    </div>
  );
}

function SessionsPanel({ result, send }: { result?: CommandResultPayload; send(command: string): void }) {
  const data = resultData<SessionView>(result, "sessions");
  if (!data) return <ResultBlock result={result} empty="正在读取浏览器会话…" />;
  const revoke = (id: string) => {
    send(`sessions revoke ${id}`);
    send("sessions list");
  };
  return (
    <section className="session-manager" aria-label="浏览器会话">
      <header><h3>浏览器会话</h3><button type="button" onClick={() => { send("sessions all"); send("sessions list"); }}>撤销其他设备</button></header>
      <div>
        {data.sessions.map(session => (
          <article key={session.id}>
            <div><strong>{session.deviceName}</strong><span>{session.remoteAddress}</span><small>有效至 {new Date(session.expiresAt).toLocaleString("zh-CN")}</small></div>
            {session.current
              ? <b>当前</b>
              : <button type="button" onClick={() => revoke(session.id)}>撤销</button>}
          </article>
        ))}
      </div>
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
    social: { commands: ["friend list", "group members", "sect status", "sessions list"], results: ["friend", "group", "sect", "mentor"] },
  };
  const view = views[tab]!;
  return (
    <section className="pane inspector-pane" aria-label="角色信息">
      <div className="inspector-tabs" role="tablist">
        {tabs.map(item => {
          const Icon = item.icon;
          return <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} title={item.label} onClick={() => { setTab(item.id); if (item.id === "quests") send("quests"); }}><Icon size={17} /><span>{item.label}</span></button>;
        })}
      </div>
      <div className="inspector-content">
        {tab === "character" && <CharacterPanel status={latest.get("status")} vitals={latest.get("vitals")} />}
        {tab === "inventory" && <InventoryPanel inventory={latest.get("inventory")} equipment={latest.get("equipment")} send={send} />}
        {tab === "quests" && <QuestPanel result={latest.get("quests")} send={send} />}
        {tab === "growth" && view.results.map(key => <ResultBlock key={key} result={latest.get(key)} />)}
        {tab === "social" && <>{view.results.map(key => <ResultBlock key={key} result={latest.get(key)} />)}<SessionsPanel result={latest.get("sessions")} send={send} /></>}
      </div>
      <div className="panel-actions">
        {view.commands.map(command => <button type="button" key={command} onClick={() => send(command)}>{command}</button>)}
      </div>
    </section>
  );
}

function CommandDrawer({ open, onClose, send }: { open: boolean; onClose(): void; send(command: string): void }) {
  const [custom, setCustom] = useState<string[]>(() => readJson<string[]>(QUICK_COMMANDS_KEY, ["status", "vitals"]));
  const [value, setValue] = useState("");
  if (!open) return null;
  const save = (commands: string[]) => {
    setCustom(commands);
    localStorage.setItem(QUICK_COMMANDS_KEY, JSON.stringify(commands));
  };
  const add = () => {
    const command = value.trim();
    if (!command || custom.includes(command)) return;
    save([...custom, command].slice(-12));
    setValue("");
  };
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
      <section className="custom-commands">
        <h3><Settings size={16} />自定义</h3>
        <div>
          {custom.map(command => (
            <span key={command}>
              <button type="button" onClick={() => { send(command); onClose(); }}>{command}</button>
              <button type="button" title={`移除 ${command}`} aria-label={`移除 ${command}`} onClick={() => save(custom.filter(item => item !== command))}><Trash2 size={13} /></button>
            </span>
          ))}
        </div>
        <form onSubmit={event => { event.preventDefault(); add(); }}>
          <input aria-label="自定义快捷命令" value={value} onChange={event => setValue(event.target.value)} maxLength={120} />
          <button type="submit" title="添加快捷命令" aria-label="添加快捷命令"><Plus size={16} /></button>
        </form>
      </section>
    </aside>
  );
}

function CommandPalette({ open, close, send }: { open: boolean; close(): void; send(command: string): void }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) window.setTimeout(() => input.current?.focus(), 0);
    else setQuery("");
  }, [open]);
  if (!open) return null;
  const commands = COMMANDS.filter(command => command.toLocaleLowerCase("en-US").includes(query.toLocaleLowerCase("en-US"))).slice(0, 18);
  const run = (command: string) => { send(command); close(); };
  return (
    <div className="modal-backdrop palette-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <section className="command-palette" role="dialog" aria-modal="true" aria-label="命令面板">
        <label><Search size={18} /><input ref={input} aria-label="搜索命令" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Escape") close(); if (event.key === "Enter" && commands[0]) run(commands[0]); }} /></label>
        <div>{commands.map(command => <button key={command} type="button" onClick={() => run(command)}><span>{command}</span><ChevronRight size={15} /></button>)}</div>
      </section>
    </div>
  );
}

function SettingsPanel({ open, close }: { open: boolean; close(): void }) {
  const [settings, setSettings] = useState<UiSettings>(() => ({ ...DEFAULT_SETTINGS, ...readJson<Partial<UiSettings>>(UI_SETTINGS_KEY, {}) }));
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.classList.toggle("high-contrast", settings.highContrast);
    root.classList.toggle("reduce-motion", settings.reducedMotion);
    root.style.setProperty("--font-scale", `${settings.fontSize / 100}`);
    localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);
  if (!open) return null;
  return (
    <aside className="settings-panel" aria-label="显示设置">
      <header><h2>显示设置</h2><IconCommand title="关闭设置" onClick={close}><X size={18} /></IconCommand></header>
      <fieldset><legend>主题</legend><div className="setting-segmented">
        <button type="button" className={settings.theme === "light" ? "active" : ""} onClick={() => setSettings(current => ({ ...current, theme: "light" }))}><Sun size={16} />浅色</button>
        <button type="button" className={settings.theme === "dark" ? "active" : ""} onClick={() => setSettings(current => ({ ...current, theme: "dark" }))}><Moon size={16} />深色</button>
        <button type="button" className={settings.theme === "system" ? "active" : ""} onClick={() => setSettings(current => ({ ...current, theme: "system" }))}><Monitor size={16} />系统</button>
      </div></fieldset>
      <label className="range-setting"><span>字号 <b>{settings.fontSize}%</b></span><input type="range" min="85" max="130" step="5" value={settings.fontSize} onChange={event => setSettings(current => ({ ...current, fontSize: Number(event.target.value) }))} /></label>
      <label className="toggle-setting"><span>减少动效</span><input type="checkbox" role="switch" checked={settings.reducedMotion} onChange={event => setSettings(current => ({ ...current, reducedMotion: event.target.checked }))} /></label>
      <label className="toggle-setting"><span>高对比度</span><input type="checkbox" role="switch" checked={settings.highContrast} onChange={event => setSettings(current => ({ ...current, highContrast: event.target.checked }))} /></label>
    </aside>
  );
}

export function OnboardingPanel({
  open,
  close,
  latest,
  send,
}: {
  open: boolean;
  close(): void;
  latest: ReadonlyMap<string, CommandResultPayload>;
  send(command: string): void;
}) {
  const tasks = [
    { id: "scene", label: "确认当前场景", command: "look", done: Boolean(resultData<SceneView>(latest.get("look"), "scene")) },
    { id: "character", label: "查看角色状态", command: "status", done: Boolean(resultData<CharacterView>(latest.get("status"), "character")) },
    { id: "map", label: "载入九州地图", command: "map", done: Boolean(resultData<MapView>(latest.get("map"), "map")) },
    { id: "quests", label: "查看任务与周期", command: "quests", done: Boolean(resultData<QuestListView>(latest.get("quests"), "quests")) },
  ];
  const completed = tasks.filter(task => task.done).length;
  useEffect(() => {
    if (completed === tasks.length) localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ dismissed: true, completed: true }));
  }, [completed, tasks.length]);
  if (!open) return null;
  return (
    <aside className="onboarding-panel" aria-label="新手引导">
      <header><div><span>入门行程</span><h2>{completed}/{tasks.length}</h2></div><IconCommand title="跳过引导" onClick={() => { localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ dismissed: true })); close(); }}><X size={18} /></IconCommand></header>
      <progress max={tasks.length} value={completed} aria-label="新手引导进度" />
      <ol>{tasks.map(task => <li key={task.id} className={task.done ? "done" : ""}><button type="button" onClick={() => send(task.command)}>{task.done ? <CheckCircle2 size={17} /> : <span>{tasks.indexOf(task) + 1}</span>}<strong>{task.label}</strong><ChevronRight size={15} /></button></li>)}</ol>
    </aside>
  );
}

export function App() {
  const game = useGameSocket();
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);
  const [onboarding, setOnboarding] = useState(() => !readJson<{ dismissed?: boolean }>(ONBOARDING_KEY, {}).dismissed);
  const [mobilePane, setMobilePane] = useState<"world" | "terminal" | "inspector">("terminal");
  const submitAuth = (mode: "login" | "register", account: string, value: string) => {
    game.authenticate(mode, account, value);
  };
  const finishRecovery = () => {
    game.clearRecoverySecret();
  };
  const title = useMemo(() => {
    return resultData<SceneView>(game.latest.get("look"), "scene")?.name ?? "九州灵网";
  }, [game.latest]);
  useEffect(() => {
    const keydown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase("en-US") === "k") {
        event.preventDefault();
        setPalette(value => !value);
      }
      if (event.key === "Escape") {
        setPalette(false);
        setDrawer(false);
        setSettings(false);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  const latency = game.network.latencyMs;
  const networkLabel = latency === null ? "等待心跳" : latency < 120 ? `良好 ${latency}ms` : latency < 350 ? `一般 ${latency}ms` : `较差 ${latency}ms`;

  if (!game.authenticated) {
    return (
      <>
        <AuthView connection={game.connection} error={game.authError} onSubmit={submitAuth} />
        {game.recoverySecret && <RecoveryModal secret={game.recoverySecret} onDone={finishRecovery} />}
        <SettingsPanel open={false} close={() => undefined} />
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="compact-brand"><span>灵</span><div><strong>修真聊天群 MUD</strong><small>{title}</small></div></div>
        <div className="header-actions">
          <ConnectionBadge state={game.connection} />
          <span className="network-quality" title={`网络质量：${networkLabel}`}>{networkLabel}</span>
          {game.pendingCount > 0 && <span className="pending-count" aria-label={`${game.pendingCount} 条命令处理中`}>{game.pendingCount}</span>}
          <IconCommand title="新手引导" onClick={() => setOnboarding(true)}><CircleHelp size={18} /></IconCommand>
          <IconCommand title="命令面板" onClick={() => setPalette(true)}><Search size={18} /></IconCommand>
          <IconCommand title="快捷命令" onClick={() => setDrawer(true)}><Menu size={18} /></IconCommand>
          <IconCommand title="显示设置" onClick={() => setSettings(true)}><Settings size={18} /></IconCommand>
          <IconCommand title="退出" onClick={game.logout}><LogOut size={18} /></IconCommand>
        </div>
      </header>
      <main className={`game-layout mobile-${mobilePane}`}>
        <WorldPane latest={game.latest} send={game.send} />
        <TerminalPane entries={game.entries} combat={game.latest.get("combat")} send={game.send} />
        <InspectorPane latest={game.latest} send={game.send} />
      </main>
      <nav className="mobile-nav" aria-label="移动端主视图">
        <button type="button" className={mobilePane === "world" ? "active" : ""} onClick={() => setMobilePane("world")}><Compass size={19} />场景</button>
        <button type="button" className={mobilePane === "terminal" ? "active" : ""} onClick={() => setMobilePane("terminal")}><MessageCircle size={19} />灵网</button>
        <button type="button" className={mobilePane === "inspector" ? "active" : ""} onClick={() => setMobilePane("inspector")}><HeartPulse size={19} />角色</button>
      </nav>
      <CommandDrawer open={drawer} onClose={() => setDrawer(false)} send={game.send} />
      <CommandPalette open={palette} close={() => setPalette(false)} send={game.send} />
      <SettingsPanel open={settings} close={() => setSettings(false)} />
      <OnboardingPanel open={onboarding && !game.recoverySecret} close={() => setOnboarding(false)} latest={game.latest} send={game.send} />
      {game.recoverySecret && <RecoveryModal secret={game.recoverySecret} onDone={finishRecovery} />}
    </div>
  );
}
