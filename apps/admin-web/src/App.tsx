import {
  Activity,
  ArchiveRestore,
  Boxes,
  CircleDollarSign,
  ClipboardCheck,
  FileWarning,
  Gauge,
  Landmark,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Upload,
  UserRoundSearch,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AdminApi, ApiError, type AdminIdentity } from "./api.js";

type View = "dashboard" | "accounts" | "sects" | "reports" | "economy" | "content" | "audit";
type Json = Record<string, unknown>;

const api = new AdminApi();

function Login({ onLogin }: { onLogin(identity: AdminIdentity): void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(await api.login(username, password));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "登录失败");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="login-title">
        <div className="admin-mark"><Shield size={24} /><span>九州灵网</span></div>
        <h1 id="login-title">管理与运营控制台</h1>
        <form onSubmit={event => void submit(event)}>
          <label>管理员账号<input required autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} /></label>
          <label>密码<input required minLength={12} type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="primary" disabled={busy}><Shield size={17} />{busy ? "验证中" : "安全登录"}</button>
        </form>
      </section>
    </main>
  );
}

export function ConfirmDialog({
  title,
  target,
  onCancel,
  onConfirm,
}: {
  title: string;
  target: string;
  onCancel(): void;
  onConfirm(reason: string): void;
}) {
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  return (
    <div className="dialog-backdrop">
      <section role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="confirm-dialog">
        <div className="dialog-title"><ShieldAlert size={21} /><h2 id="confirm-title">{title}</h2></div>
        <label>目标确认<input aria-label="目标确认" value={confirmation} onChange={event => setConfirmation(event.target.value)} placeholder={target} /></label>
        <label>操作原因<textarea value={reason} onChange={event => setReason(event.target.value)} minLength={4} /></label>
        <div className="dialog-actions">
          <button type="button" onClick={onCancel}>取消</button>
          <button type="button" className="danger" disabled={confirmation !== target || reason.trim().length < 4} onClick={() => onConfirm(reason.trim())}>确认执行</button>
        </div>
      </section>
    </div>
  );
}

function Toolbar({ title, busy, refresh }: { title: string; busy: boolean; refresh(): void }) {
  return (
    <div className="view-toolbar"><h1>{title}</h1><button type="button" title="刷新" aria-label="刷新" onClick={refresh} disabled={busy}><RefreshCw size={17} /></button></div>
  );
}

function Dashboard({ data }: { data: Json | null }) {
  const commandHour = (data?.commandHour ?? {}) as Json;
  const metrics = [
    ["服务状态", String(data?.health ?? "-")],
    ["账号", String(data?.accounts ?? 0)],
    ["角色", String(data?.characters ?? 0)],
    ["在线会话", String(data?.online ?? 0)],
    ["一小时命令", String(commandHour.total ?? 0)],
    ["平均延迟", `${Number(commandHour.averageLatencyMs ?? 0).toFixed(1)} ms`],
    ["错误", String(commandHour.errors ?? 0)],
  ];
  return (
    <div className="dashboard-grid">
      {metrics.map(([label, value]) => <div className="metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}
      <section className="wide-section"><h2>接入连接</h2><pre>{JSON.stringify(data?.connections ?? {}, null, 2)}</pre></section>
    </div>
  );
}

function Accounts({ items, onAction }: { items: Json[]; onAction(target: string, action: string): void }) {
  return (
    <div className="table-wrap">
      <table><thead><tr><th>账号</th><th>角色</th><th>权限</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>{items.map((item, index) => {
          const character = (item.character ?? {}) as Json;
          const target = String(character.publicId ?? item.id ?? "");
          return <tr key={String(item.id ?? index)}><td>{String(item.username ?? "-")}</td><td>{String(character.name ?? "-")}<small>{target}</small></td><td>{String(item.role ?? "-")}</td><td>{item.bannedUntil ? "封禁" : item.mutedUntil ? "禁言" : "正常"}</td><td className="row-actions"><button type="button" onClick={() => onAction(target, "mute")}>禁言</button><button type="button" className="danger-text" onClick={() => onAction(target, "ban")}>封禁</button></td></tr>;
        })}</tbody>
      </table>
      {!items.length && <p className="empty">没有匹配账号。</p>}
    </div>
  );
}

function Reports({ items, resolve }: { items: Json[]; resolve(id: string): void }) {
  return <div className="table-wrap"><table><thead><tr><th>举报人</th><th>目标</th><th>原因</th><th>状态</th><th>操作</th></tr></thead><tbody>{items.map(item => <tr key={String(item.id)}><td>{String(item.reporterId)}</td><td>{String(item.targetId)}</td><td className="long-cell">{String(item.reason)}</td><td>{String(item.status)}</td><td><button type="button" disabled={item.status === "RESOLVED"} onClick={() => resolve(String(item.id))}>处理</button></td></tr>)}</tbody></table></div>;
}

function Sects({ items, govern }: { items: Json[]; govern(id: string, action: string): void }) {
  return <div className="table-wrap"><table><thead><tr><th>宗门</th><th>状态</th><th>宗主</th><th>成员</th><th>申请</th><th>队列</th><th>操作</th></tr></thead><tbody>{items.map(item => {
    const id = String(item.id);
    const frozen = item.status === "SUSPENDED";
    return <tr key={id}><td>{String(item.name)}<small>{id}</small></td><td>{String(item.status)}</td><td>{String(item.ownerCharacterId)}</td><td>{String(item.members ?? 0)}</td><td>{String(item.pendingApplications ?? 0)}</td><td>{String(item.activeQueues ?? 0)}</td><td className="row-actions"><button type="button" onClick={() => govern(id, frozen ? "unfreeze" : "freeze")}>{frozen ? "恢复" : "冻结"}</button><button type="button" onClick={() => govern(id, "cancel_queue")}>取消队列</button></td></tr>;
  })}</tbody></table>{!items.length && <p className="empty">没有宗门记录。</p>}</div>;
}

function Economy({ data, compensate }: { data: Json | null; compensate(): void }) {
  const anomalies = (data?.anomalies ?? {}) as Json;
  const wallets = (data?.wallets ?? []) as Json[];
  return <><div className="status-band"><span>玩家负余额 <strong>{String(anomalies.negativePlayers ?? 0)}</strong></span><span>不平账交易 <strong>{String(anomalies.unbalancedTransactions ?? 0)}</strong></span><button type="button" className="primary" onClick={compensate}><CircleDollarSign size={16} />发放补偿</button></div><div className="table-wrap"><table><thead><tr><th>所有者</th><th>类型</th><th>货币</th><th>余额</th></tr></thead><tbody>{wallets.map((wallet, index) => <tr key={String(wallet.id ?? index)}><td>{String(wallet.ownerId)}</td><td>{String(wallet.ownerType)}</td><td>{String(wallet.currency)}</td><td>{String(wallet.balance)}</td></tr>)}</tbody></table></div></>;
}

export function ContentPacks({ items, action, preflight, upload }: {
  items: Json[];
  action(packId: string, action: string): void;
  preflight(pack: Json): Promise<Json>;
  upload(pack: Json): void;
}) {
  const [payload, setPayload] = useState("");
  const [parseError, setParseError] = useState("");
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState<Json | null>(null);
  const [approvedPayload, setApprovedPayload] = useState("");
  const parse = (): Json => {
    const parsed = JSON.parse(payload) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("object required");
    return parsed as Json;
  };
  const submit = async () => {
    try {
      const parsed = parse();
      setParseError("");
      setChecking(true);
      const next = await preflight(parsed);
      setReport(next);
      setApprovedPayload(payload);
    } catch (error) {
      setReport(null);
      setApprovedPayload("");
      setParseError(error instanceof SyntaxError
        ? "请输入有效的内容包 JSON 对象。"
        : error instanceof Error ? error.message : "内容包预检失败。");
    } finally {
      setChecking(false);
    }
  };
  const confirmUpload = () => {
    try {
      upload(parse());
    } catch {
      setParseError("请输入有效的内容包 JSON 对象。");
    }
  };
  const inspection = (report?.pack ?? {}) as Json;
  const metrics = (report?.loadMetrics ?? {}) as Json;
  return <>
    <section className="upload-band">
      <textarea
        aria-label="内容包 JSON"
        aria-invalid={Boolean(parseError)}
        value={payload}
        onChange={event => {
          setPayload(event.target.value);
          setParseError("");
          setReport(null);
          setApprovedPayload("");
        }}
        placeholder="粘贴经过预检的内容包 JSON"
      />
      <button type="button" className="primary" disabled={checking} onClick={() => void submit()}><ClipboardCheck size={16} />{checking ? "预检中" : "上传预检"}</button>
      <button type="button" disabled={!report || approvedPayload !== payload} onClick={confirmUpload}><Upload size={16} />确认上传</button>
      {parseError && <p className="form-error" role="alert">{parseError}</p>}
    </section>
    {report && <div className="status-band" role="status"><span>内容包 <strong>{String(inspection.packId ?? "-")}</strong></span><span>Schema <strong>v{String(inspection.schemaVersion ?? "-")}</strong></span><span>定义 <strong>{String(metrics.definitionCount ?? 0)}</strong></span><span>加载 <strong>{String(metrics.durationMs ?? 0)} ms</strong></span></div>}
    <div className="table-wrap"><table><thead><tr><th>内容包</th><th>版本</th><th>状态</th><th>校验值</th><th>操作</th></tr></thead><tbody>{items.map(item => <tr key={String(item.packId)}><td>{String(item.packId)}</td><td>{String(item.version ?? "-")}</td><td>{item.enabled ? "启用" : "停用"}{item.lastError ? <small className="error-text">{String(item.lastError)}</small> : null}</td><td className="checksum">{String(item.checksum ?? "-")}</td><td className="row-actions"><button type="button" onClick={() => action(String(item.packId), item.enabled ? "disable" : "enable")}>{item.enabled ? "停用" : "启用"}</button><button type="button" onClick={() => action(String(item.packId), "rollback")}><ArchiveRestore size={15} />回滚</button></td></tr>)}</tbody></table></div>
  </>;
}

function Audit({ data }: { data: Json | null }) {
  const items = (data?.admin ?? []) as Json[];
  return <div className="table-wrap"><table><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>目标</th><th>原因</th><th>请求号</th></tr></thead><tbody>{items.map(item => <tr key={String(item.id)}><td>{new Date(String(item.createdAt)).toLocaleString()}</td><td>{String(item.adminUserId)}</td><td>{String(item.action)}</td><td>{String(item.targetType)}:{String(item.targetId)}</td><td>{String(item.reason)}</td><td className="checksum">{String(item.requestId)}</td></tr>)}</tbody></table></div>;
}

export function App() {
  const [identity, setIdentity] = useState<AdminIdentity | null>(() => api.identity());
  const [view, setView] = useState<View>("dashboard");
  const [data, setData] = useState<Json | null>(null);
  const [items, setItems] = useState<Json[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [confirmation, setConfirmation] = useState<{ title: string; target: string; run(reason: string): Promise<void> } | null>(null);

  const load = useCallback(async () => {
    if (!identity) return;
    setBusy(true);
    setError("");
    try {
      if (view === "dashboard") setData(await api.get<Json>("/v1/admin/dashboard"));
      if (view === "accounts") setItems((await api.get<{ items: Json[] }>(`/v1/admin/accounts?query=${encodeURIComponent(query)}`)).items);
      if (view === "sects") setItems((await api.get<{ items: Json[] }>("/v1/admin/sects")).items);
      if (view === "reports") setItems((await api.get<{ items: Json[] }>("/v1/admin/reports")).items);
      if (view === "economy") setData(await api.get<Json>(`/v1/admin/economy${query ? `?character=${encodeURIComponent(query)}` : ""}`));
      if (view === "content") setItems((await api.get<{ items: Json[] }>("/v1/admin/content/packs")).items);
      if (view === "audit") setData(await api.get<Json>("/v1/admin/audit"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "加载失败");
      if (caught instanceof ApiError && caught.code === "ADMIN_SESSION_INVALID") setIdentity(null);
    } finally {
      setBusy(false);
    }
  }, [identity, query, view]);

  useEffect(() => { void load(); }, [load]);
  const navigation: Array<{ id: View; label: string; icon: typeof Gauge }> = [
    { id: "dashboard", label: "运行总览", icon: Gauge },
    { id: "accounts", label: "账号与角色", icon: UserRoundSearch },
    { id: "sects", label: "宗门治理", icon: Landmark },
    { id: "reports", label: "举报审核", icon: FileWarning },
    { id: "economy", label: "账本经济", icon: CircleDollarSign },
    { id: "content", label: "内容包", icon: Boxes },
    { id: "audit", label: "审计日志", icon: ClipboardCheck },
  ];
  const titles: Record<View, string> = { dashboard: "运行总览", accounts: "账号与角色", sects: "宗门治理", reports: "举报与申诉", economy: "账本与经济异常", content: "内容包生命周期", audit: "管理审计" };

  if (!identity) return <Login onLogin={setIdentity} />;

  const moderate = (target: string, action: string) => setConfirmation({
    title: `${action === "ban" ? "封禁" : "禁言"} ${target}`,
    target,
    run: async reason => { await api.post("/v1/admin/moderation", { target, action, minutes: 60, reason, confirmation: target }); await load(); },
  });
  const contentAction = (packId: string, action: string) => setConfirmation({
    title: `${action} 内容包 ${packId}`,
    target: packId,
    run: async reason => { await api.post(`/v1/admin/content/packs/${encodeURIComponent(packId)}/${action}`, { reason, confirmation: packId }); await load(); },
  });
  const governSect = (target: string, action: string) => setConfirmation({
    title: `${action === "freeze" ? "冻结" : action === "unfreeze" ? "恢复" : "取消队列"}宗门 ${target}`,
    target,
    run: async reason => { await api.post("/v1/admin/sects/governance", { target, action, reason, confirmation: target }); await load(); },
  });
  const compensate = () => setConfirmation({
    title: "发放经济补偿",
    target: query,
    run: async reason => { await api.post("/v1/admin/compensations", { target: query, currency: "MUNDANE", amount: "1000", reason, confirmation: query }); await load(); },
  });

  return (
    <div className="admin-shell">
      <header className="topbar"><button className="mobile-menu" type="button" title="打开工作区" aria-label="打开工作区" onClick={() => setMobileNav(true)}><Menu size={19} /></button><div className="top-brand"><Shield size={19} /><strong>九州灵网管理台</strong><span>v1.3.0</span></div><div className="operator"><span>{identity.username}</span><small>{identity.role}</small><button type="button" title="退出" aria-label="退出" onClick={() => void api.logout().then(() => setIdentity(null))}><LogOut size={17} /></button></div></header>
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}><div className="side-heading"><span>工作区</span><button type="button" title="关闭工作区" aria-label="关闭工作区" onClick={() => setMobileNav(false)}><X size={17} /></button></div>{navigation.map(item => { const Icon = item.icon; return <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setData(null); setItems([]); setMobileNav(false); }}><Icon size={17} />{item.label}</button>; })}<div className="side-status"><Activity size={15} />管理 API 已认证</div></aside>
      <main className="workspace"><Toolbar title={titles[view]} busy={busy} refresh={() => void load()} />{(view === "accounts" || view === "economy") && <form className="search-bar" onSubmit={event => { event.preventDefault(); void load(); }}><Search size={17} /><input aria-label="搜索" value={query} onChange={event => setQuery(event.target.value)} placeholder="账号、昵称或永久编号" /><button type="submit">查询</button></form>}{error && <div className="error-banner" role="alert">{error}</div>}{busy && <div className="loading-bar" />}{view === "dashboard" && <Dashboard data={data} />}{view === "accounts" && <Accounts items={items} onAction={moderate} />}{view === "sects" && <Sects items={items} govern={governSect} />}{view === "reports" && <Reports items={items} resolve={id => setConfirmation({ title: `处理举报 ${id}`, target: id, run: async reason => { await api.post("/v1/admin/reports/resolve", { reportId: id, resolution: reason }); await load(); } })} />}{view === "economy" && <Economy data={data} compensate={compensate} />}{view === "content" && <ContentPacks items={items} action={contentAction} preflight={pack => api.post<Json>("/v1/admin/content/preflight", { pack })} upload={pack => void api.post("/v1/admin/content/upload", { pack, reason: "管理台上传" }).then(load).catch(caught => setError(caught instanceof Error ? caught.message : "上传失败"))} />}{view === "audit" && <Audit data={data} />}</main>
      {confirmation && <ConfirmDialog title={confirmation.title} target={confirmation.target} onCancel={() => setConfirmation(null)} onConfirm={reason => void confirmation.run(reason).then(() => setConfirmation(null)).catch(caught => setError(caught instanceof Error ? caught.message : "操作失败"))} />}
    </div>
  );
}
