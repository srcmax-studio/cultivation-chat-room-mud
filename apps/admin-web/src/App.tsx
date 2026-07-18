import {
  Activity,
  ArchiveRestore,
  Boxes,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  FileWarning,
  FlaskConical,
  Gauge,
  GitBranch,
  Landmark,
  LogOut,
  Menu,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  Upload,
  UserRoundSearch,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AdminApi, ApiError, type AdminIdentity } from "./api.js";

type View =
  | "dashboard"
  | "accounts"
  | "sects"
  | "reports"
  | "economy"
  | "content"
  | "seasons"
  | "calendar"
  | "rollouts"
  | "risk"
  | "audit";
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

function localDateTime(offsetMs: number): string {
  const date = new Date(Date.now() + offsetMs);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function csv(value: string): string[] {
  return [...new Set(value.split(",").map(item => item.trim()).filter(Boolean))];
}

export function CalendarWorkspace({ items, create, action }: {
  items: Json[];
  create(payload: Json): void;
  action(id: string, action: "submit" | "approve" | "cancel"): void;
}) {
  const [definitionId, setDefinitionId] = useState("");
  const [startsAt, setStartsAt] = useState(() => localDateTime(60 * 60_000));
  const [endsAt, setEndsAt] = useState(() => localDateTime(2 * 60 * 60_000));
  const [timeZone, setTimeZone] = useState("Asia/Shanghai");
  const [targetType, setTargetType] = useState<"SERVERS" | "PLAYER_GROUPS">("SERVERS");
  const [serverIds, setServerIds] = useState("local");
  const [groupIds, setGroupIds] = useState("");
  const [dependencies, setDependencies] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const contentDependencies = csv(dependencies).map(item => {
      const separator = item.indexOf("@");
      return separator < 0
        ? { packId: item }
        : { packId: item.slice(0, separator), checksum: item.slice(separator + 1) };
    });
    create({
      definitionId,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      timeZone,
      target: {
        type: targetType,
        serverIds: csv(serverIds),
        ...(targetType === "PLAYER_GROUPS" ? { groupIds: csv(groupIds) } : {}),
      },
      contentDependencies,
    });
  };
  return <>
    <form className="compact-form operations-form" onSubmit={submit}>
      <label>事件定义<input required value={definitionId} onChange={event => setDefinitionId(event.target.value)} /></label>
      <label>开始时间<input required type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label>
      <label>结束时间<input required type="datetime-local" value={endsAt} onChange={event => setEndsAt(event.target.value)} /></label>
      <label>时区<input required value={timeZone} onChange={event => setTimeZone(event.target.value)} /></label>
      <fieldset className="segmented-field"><legend>目标类型</legend><div className="segmented-control"><button type="button" className={targetType === "SERVERS" ? "active" : ""} onClick={() => setTargetType("SERVERS")}>服务器</button><button type="button" className={targetType === "PLAYER_GROUPS" ? "active" : ""} onClick={() => setTargetType("PLAYER_GROUPS")}>玩家分组</button></div></fieldset>
      <label>服务器 ID<input required value={serverIds} onChange={event => setServerIds(event.target.value)} /></label>
      {targetType === "PLAYER_GROUPS" && <label>分组 ID<input required value={groupIds} onChange={event => setGroupIds(event.target.value)} /></label>}
      <label>内容依赖<input value={dependencies} onChange={event => setDependencies(event.target.value)} /></label>
      <button className="primary form-command" type="submit"><CalendarDays size={16} />创建草稿</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>活动</th><th>窗口</th><th>目标</th><th>审批</th><th>运行</th><th>操作</th></tr></thead><tbody>{items.map(item => {
      const id = String(item.id);
      const target = (item.target ?? {}) as Json;
      const runs = (item.runs ?? []) as Json[];
      return <tr key={id}><td>{String(item.title)}<small>{String(item.definitionId)} / {id}</small></td><td>{new Date(String(item.startsAt)).toLocaleString()}<small>{new Date(String(item.endsAt)).toLocaleString()} / {String(item.timeZone)}</small></td><td>{String(item.targetType)}<small>{((target.serverIds ?? []) as string[]).join(", ")}</small></td><td>{String(item.approvalStatus)}</td><td>{String(item.status)}<small>{runs.map(run => `${String(run.serverId)}:${String(run.status)}`).join(" / ")}</small></td><td className="row-actions">{item.status === "DRAFT" && <button type="button" onClick={() => action(id, "submit")}><Play size={14} />提交</button>}{item.status === "PENDING_APPROVAL" && <button type="button" onClick={() => action(id, "approve")}><CheckCircle2 size={14} />审批</button>}{!["COMPLETED", "CANCELLED", "ROLLED_BACK"].includes(String(item.status)) && <button type="button" className="danger-text" onClick={() => action(id, "cancel")}>取消</button>}</td></tr>;
    })}</tbody></table>{!items.length && <p className="empty">暂无运营排期。</p>}</div>
  </>;
}

export function RolloutWorkspace({ items, create, action }: {
  items: Json[];
  create(payload: Json): void;
  action(id: string, action: string, extra?: Json): void;
}) {
  const [packId, setPackId] = useState("");
  const [checksum, setChecksum] = useState("");
  const [serverIds, setServerIds] = useState("local");
  const [testAccounts, setTestAccounts] = useState("");
  const [percentageBps, setPercentageBps] = useState(500);
  const [stagingDatabase, setStagingDatabase] = useState("");
  const [rollbackStrategy, setRollbackStrategy] = useState("QUARANTINE_NEW_STATE");
  const [errorThresholdBps, setErrorThresholdBps] = useState(500);
  const [minimumSampleSize, setMinimumSampleSize] = useState(100);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create({
      packId,
      checksum,
      serverIds: csv(serverIds),
      testAccountIds: csv(testAccounts),
      percentageBps,
      ...(stagingDatabase.trim() ? { stagingDatabase: stagingDatabase.trim() } : {}),
      rollbackStrategy,
      errorThresholdBps,
      minimumSampleSize,
    });
  };
  return <>
    <form className="compact-form rollout-form" onSubmit={submit}>
      <label>内容包 ID<input required value={packId} onChange={event => setPackId(event.target.value)} /></label>
      <label className="span-two">版本 checksum<input required value={checksum} onChange={event => setChecksum(event.target.value)} /></label>
      <label>服务器 ID<input required value={serverIds} onChange={event => setServerIds(event.target.value)} /></label>
      <label>测试账号 ID<input value={testAccounts} onChange={event => setTestAccounts(event.target.value)} /></label>
      <label>灰度万分比<input min={0} max={10000} type="number" value={percentageBps} onChange={event => setPercentageBps(Number(event.target.value))} /></label>
      <label>预演数据库<input value={stagingDatabase} onChange={event => setStagingDatabase(event.target.value)} /></label>
      <label>回滚策略<select value={rollbackStrategy} onChange={event => setRollbackStrategy(event.target.value)}><option value="QUARANTINE_NEW_STATE">隔离新增状态</option><option value="RETAIN_COMPATIBLE_STATE">保留兼容状态</option><option value="COMPENSATE_LEDGER_ONLY">仅账本补偿</option></select></label>
      <label>错误率阈值<input min={1} max={10000} type="number" value={errorThresholdBps} onChange={event => setErrorThresholdBps(Number(event.target.value))} /></label>
      <label>最小样本<input min={10} max={1000000} type="number" value={minimumSampleSize} onChange={event => setMinimumSampleSize(Number(event.target.value))} /></label>
      <button className="primary form-command" type="submit"><GitBranch size={16} />创建发布</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>内容包</th><th>阶段</th><th>受众</th><th>观测</th><th>预演</th><th>操作</th></tr></thead><tbody>{items.map(item => {
      const id = String(item.id);
      const observations = (item.observations ?? {}) as Json;
      const servers = (item.serverIds ?? []) as string[];
      return <tr key={id}><td>{String(item.packId)}<small>{id}</small><small className="checksum">{String(item.checksum)}</small></td><td>{String(item.stage)}<small>{String(item.approvalStatus)}</small></td><td>{String(item.percentageBps)} bps<small>{servers.join(", ")}</small></td><td>{String(observations.requests ?? 0)} 请求<small>{String(observations.errors ?? 0)} 错误 / {String(observations.errorRateBps ?? 0)} bps</small></td><td>{item.dryRun ? "通过" : "未运行"}<small>{String(item.stagingDatabase)}</small></td><td className="row-actions">{item.stage === "DEVELOPMENT" && <button type="button" onClick={() => action(id, "dry-run")}><FlaskConical size={14} />预演</button>}{item.stage === "STAGING" && item.approvalStatus === "DRAFT" && <button type="button" onClick={() => action(id, "submit")}><Play size={14} />提交</button>}{item.approvalStatus === "PENDING" && <button type="button" onClick={() => action(id, "approve")}><CheckCircle2 size={14} />审批</button>}{item.stage === "STAGING" && item.approvalStatus === "APPROVED" && <button type="button" onClick={() => action(id, "promote", { targetStage: "CANARY" })}>灰度</button>}{["STAGING", "CANARY"].includes(String(item.stage)) && item.approvalStatus === "APPROVED" && <button type="button" onClick={() => action(id, "promote", { targetStage: "LIVE" })}>正式</button>}{["CANARY", "LIVE"].includes(String(item.stage)) && <button type="button" className="danger-text" onClick={() => action(id, "rollback")}><RotateCcw size={14} />回滚</button>}</td></tr>;
    })}</tbody></table>{!items.length && <p className="empty">暂无内容发布记录。</p>}</div>
  </>;
}

function CommandTrend({ items }: { items: Json[] }) {
  const maximum = Math.max(1, ...items.map(item => Number(item.total ?? 0)));
  return <div className="trend-chart" aria-label="命令量趋势">{items.map(item => <div className="trend-column" key={String(item.day)}><div className="trend-bar" style={{ height: `${Math.max(4, Number(item.total ?? 0) / maximum * 100)}%` }} title={`${String(item.day)} ${String(item.total ?? 0)}`}><span>{String(item.errors ?? 0)}</span></div><small>{String(item.day).slice(5)}</small></div>)}</div>;
}

export function RiskWorkspace({ data, scan, apply, action }: {
  data: Json | null;
  scan(): void;
  apply(payload: Json): void;
  action(id: string, action: "revoke" | "uphold-appeal" | "revoke-appeal"): void;
}) {
  const anomalies = (data?.anomalies ?? {}) as Json;
  const economy = (data?.economy ?? {}) as Json;
  const currencies = (economy.currencies ?? []) as Json[];
  const trend = (data?.commandTrend ?? []) as Json[];
  const signals = (data?.signals ?? []) as Json[];
  const cases = (data?.cases ?? []) as Json[];
  const appeals = (data?.appeals ?? []) as Json[];
  const [target, setTarget] = useState("");
  const [riskSignalId, setRiskSignalId] = useState("");
  const [ruleId, setRuleId] = useState("RISK.MANUAL_REVIEW.V1");
  const [penalty, setPenalty] = useState("WARNING");
  const [duration, setDuration] = useState(30);
  return <>
    <div className="status-band"><span>负余额 <strong>{String(anomalies.negativeWallets ?? 0)}</strong></span><span>不守恒交易 <strong>{String(anomalies.unbalancedTransactions ?? 0)}</strong></span><span>开放信号 <strong>{signals.filter(item => item.status === "OPEN").length}</strong></span><button type="button" className="primary" onClick={scan}><Radar size={16} />运行扫描</button></div>
    <section className="trend-band"><div><h2>命令趋势</h2><CommandTrend items={trend} /></div><div><h2>经济供需</h2><div className="economy-lines">{currencies.map(item => <div key={String(item.currency)}><span>{String(item.currency)}</span><strong>{String(item.inflationBps)} bps</strong><small>来源 {String(item.sources)} / 回收 {String(item.sinks)}</small></div>)}</div></div></section>
    <form className="compact-form risk-form" onSubmit={event => { event.preventDefault(); apply({ target, riskSignalId, action: penalty, ruleId, durationMinutes: penalty === "WARNING" ? 0 : duration }); }}>
      <label>角色编号<input required value={target} onChange={event => setTarget(event.target.value)} /></label>
      <label>风险信号 ID<input value={riskSignalId} onChange={event => setRiskSignalId(event.target.value)} /></label>
      <label>规则 ID<input required value={ruleId} onChange={event => setRuleId(event.target.value.toUpperCase())} /></label>
      <label>治理动作<select value={penalty} onChange={event => setPenalty(event.target.value)}><option value="WARNING">警告</option><option value="MUTE">临时禁言</option><option value="TEMP_BAN">临时封禁</option></select></label>
      <label>分钟<input disabled={penalty === "WARNING"} min={1} max={43200} type="number" value={duration} onChange={event => setDuration(Number(event.target.value))} /></label>
      <button className="primary form-command" type="submit"><ShieldAlert size={16} />创建案件</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>信号</th><th>对象</th><th>等级</th><th>证据</th><th>状态</th></tr></thead><tbody>{signals.map(item => <tr key={String(item.id)}><td>{String(item.signalType)}<small>{String(item.id)}</small></td><td>{String(item.subjectType)}:{String(item.subjectId)}</td><td><span className={`risk-level ${String(item.severity).toLowerCase()}`}>{String(item.severity)}</span><small>{String(item.score)}</small></td><td className="long-cell">{JSON.stringify(item.evidence ?? {})}</td><td>{String(item.status)}</td></tr>)}</tbody></table>{!signals.length && <p className="empty">暂无风险信号。</p>}</div>
    <div className="split-tables"><div className="table-wrap"><table><thead><tr><th>治理案件</th><th>动作</th><th>状态</th><th>到期</th><th>操作</th></tr></thead><tbody>{cases.map(item => <tr key={String(item.id)}><td>{String(item.ruleId)}<small>{String(item.id)}</small></td><td>{String(item.action)}</td><td>{String(item.status)}</td><td>{item.expiresAt ? new Date(String(item.expiresAt)).toLocaleString() : "-"}</td><td>{!["REVOKED", "EXPIRED"].includes(String(item.status)) && <button type="button" onClick={() => action(String(item.id), "revoke")}>解除</button>}</td></tr>)}</tbody></table></div><div className="table-wrap"><table><thead><tr><th>申诉</th><th>理由</th><th>状态</th><th>操作</th></tr></thead><tbody>{appeals.map(item => <tr key={String(item.id)}><td>{String(item.accountId)}<small>{String(item.id)}</small></td><td className="long-cell">{String(item.reason)}</td><td>{String(item.status)}</td><td className="row-actions">{item.status === "OPEN" && <><button type="button" onClick={() => action(String(item.id), "uphold-appeal")}>维持</button><button type="button" onClick={() => action(String(item.id), "revoke-appeal")}>撤销</button></>}</td></tr>)}</tbody></table></div></div>
  </>;
}

function Audit({ data }: { data: Json | null }) {
  const items = (data?.admin ?? []) as Json[];
  return <div className="table-wrap"><table><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>目标</th><th>原因</th><th>请求号</th></tr></thead><tbody>{items.map(item => <tr key={String(item.id)}><td>{new Date(String(item.createdAt)).toLocaleString()}</td><td>{String(item.adminUserId)}</td><td>{String(item.action)}</td><td>{String(item.targetType)}:{String(item.targetId)}</td><td>{String(item.reason)}</td><td className="checksum">{String(item.requestId)}</td></tr>)}</tbody></table></div>;
}

export function SeasonWorkspace({ data, action }: {
  data: Json | null;
  action(kind: "switch" | "settle" | "rollback" | "compensate", target: string): void;
}) {
  const runtime = (data?.runtime ?? {}) as Json;
  const definitions = (data?.definitions ?? []) as Json[];
  const operations = (data?.operations ?? []) as Json[];
  const current = String(runtime.currentSeasonId ?? "-");
  const previous = String(runtime.previousSeasonId ?? "");
  return <>
    <div className="status-band">
      <span>当前赛季 <strong>{current}</strong></span>
      <span>上一赛季 <strong>{previous || "无"}</strong></span>
      <span>状态修订 <strong>{String(runtime.revision ?? 0)}</strong></span>
      <span>历史结算 <strong>{String(data?.settlements ?? 0)}</strong></span>
      <button type="button" onClick={() => action("settle", current)}>结算当前赛季</button>
      <button type="button" disabled={!previous} onClick={() => action("rollback", current)}><RotateCcw size={15} />回滚</button>
    </div>
    <div className="table-wrap"><table><thead><tr><th>赛季</th><th>周期</th><th>积分</th><th>定级/段位</th><th>任务与首领</th><th>操作</th></tr></thead><tbody>{definitions.map(item => {
      const id = String(item.id);
      const isCurrent = id === current;
      return <tr key={id}><td>{String(item.name)}<small>{id}</small></td><td>{String(item.startsAt ?? "-")}<small>{String(item.endsAt ?? "-")}</small></td><td>起始 {String(item.startingPoints)}<small>胜 +{String(item.winPoints)} / 负 -{String(item.lossPoints)}</small></td><td>{String(((item.placement ?? {}) as Json).matches ?? 0)} 场<small>{((item.divisions ?? []) as Json[]).map(value => String(value.name)).join("、")}</small></td><td>{((item.questIds ?? []) as string[]).length} 任务<small>{((item.worldBossIds ?? []) as string[]).join("、")}</small></td><td>{isCurrent ? <span>运行中</span> : <button type="button" onClick={() => action("switch", id)}><ArchiveRestore size={14} />切换</button>}</td></tr>;
    })}</tbody></table></div>
    <div className="table-wrap"><table><thead><tr><th>时间</th><th>动作</th><th>赛季变化</th><th>结算</th><th>补偿</th><th>操作</th></tr></thead><tbody>{operations.map(item => <tr key={String(item.id)}><td>{new Date(String(item.createdAt)).toLocaleString()}</td><td>{String(item.action)}<small>{String(item.id)}</small></td><td>{String(item.fromSeasonId ?? "-")} → {String(item.toSeasonId)}</td><td>{String(item.settledCount ?? 0)}</td><td>{String(item.compensatedCount ?? 0)}</td><td>{item.action === "ROLLBACK" && <button type="button" onClick={() => action("compensate", String(item.id))}>补发补偿</button>}</td></tr>)}</tbody></table>{!operations.length && <p className="empty">暂无赛季操作记录。</p>}</div>
  </>;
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
      if (view === "seasons") setData(await api.get<Json>("/v1/admin/seasons"));
      if (view === "calendar") setItems((await api.get<{ items: Json[] }>("/v1/admin/operations/calendar")).items);
      if (view === "rollouts") setItems((await api.get<{ items: Json[] }>("/v1/admin/operations/rollouts")).items);
      if (view === "risk") setData(await api.get<Json>("/v1/admin/risk/dashboard"));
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
    { id: "seasons", label: "赛季运营", icon: ArchiveRestore },
    { id: "calendar", label: "运营日历", icon: CalendarDays },
    { id: "rollouts", label: "内容发布", icon: GitBranch },
    { id: "risk", label: "风险治理", icon: Radar },
    { id: "audit", label: "审计日志", icon: ClipboardCheck },
  ];
  const titles: Record<View, string> = {
    dashboard: "运行总览",
    accounts: "账号与角色",
    sects: "宗门治理",
    reports: "举报与申诉",
    economy: "账本与经济异常",
    content: "内容包安装",
    seasons: "赛季结算与切换",
    calendar: "运营日历",
    rollouts: "内容灰度发布",
    risk: "运营风险治理",
    audit: "管理审计",
  };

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
  const seasonAction = (kind: "switch" | "settle" | "rollback" | "compensate", target: string) => {
    const labels = { switch: "切换到赛季", settle: "结算赛季", rollback: "回滚当前赛季", compensate: "补发回滚补偿" };
    setConfirmation({
      title: `${labels[kind]} ${target}`,
      target,
      run: async reason => {
        const path = `/v1/admin/seasons/${kind}`;
        const payload = kind === "switch"
          ? { targetSeasonId: target, confirmation: target, reason }
          : kind === "compensate"
            ? { rollbackId: target, confirmation: target, reason }
            : { confirmation: target, reason };
        await api.post(path, payload);
        await load();
      },
    });
  };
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
  const fail = (caught: unknown, fallback: string) => setError(caught instanceof Error ? caught.message : fallback);
  const createCalendar = (payload: Json) => {
    void api.post("/v1/admin/operations/calendar/events", payload).then(load).catch(caught => fail(caught, "活动创建失败"));
  };
  const calendarAction = (id: string, action: "submit" | "approve" | "cancel") => {
    if (action === "submit") {
      void api.post(`/v1/admin/operations/calendar/events/${encodeURIComponent(id)}/submit`, {}).then(load).catch(caught => fail(caught, "活动提交失败"));
      return;
    }
    setConfirmation({
      title: `${action === "approve" ? "审批" : "取消"}运营活动 ${id}`,
      target: id,
      run: async reason => {
        await api.post(`/v1/admin/operations/calendar/events/${encodeURIComponent(id)}/${action}`, { confirmation: id, reason });
        await load();
      },
    });
  };
  const createRollout = (payload: Json) => {
    void api.post("/v1/admin/operations/rollouts", payload).then(load).catch(caught => fail(caught, "发布草稿创建失败"));
  };
  const rolloutAction = (id: string, action: string, extra: Json = {}) => {
    if (action === "dry-run" || action === "submit") {
      void api.post(`/v1/admin/operations/rollouts/${encodeURIComponent(id)}/${action}`, {}).then(load).catch(caught => fail(caught, "发布操作失败"));
      return;
    }
    const labels: Record<string, string> = { approve: "审批", promote: extra.targetStage === "LIVE" ? "正式发布" : "进入灰度", rollback: "回滚", disable: "停用" };
    setConfirmation({
      title: `${labels[action] ?? action} ${id}`,
      target: id,
      run: async reason => {
        await api.post(`/v1/admin/operations/rollouts/${encodeURIComponent(id)}/${action}`, { confirmation: id, reason, ...extra });
        await load();
      },
    });
  };
  const scanRisk = () => {
    void api.post("/v1/admin/risk/scan", {}).then(load).catch(caught => fail(caught, "风险扫描失败"));
  };
  const applyRisk = (payload: Json) => {
    const target = String(payload.target ?? "");
    setConfirmation({
      title: `创建治理案件 ${target}`,
      target,
      run: async reason => {
        const riskSignalId = String(payload.riskSignalId ?? "").trim();
        await api.post("/v1/admin/risk/cases", {
          ...payload,
          ...(riskSignalId ? { riskSignalId } : { riskSignalId: undefined }),
          confirmation: target,
          reason,
        });
        await load();
      },
    });
  };
  const riskAction = (id: string, action: "revoke" | "uphold-appeal" | "revoke-appeal") => setConfirmation({
    title: `${action === "revoke" ? "解除治理案件" : action === "uphold-appeal" ? "维持处罚" : "撤销处罚"} ${id}`,
    target: id,
    run: async reason => {
      if (action === "revoke") {
        await api.post(`/v1/admin/risk/cases/${encodeURIComponent(id)}/revoke`, { confirmation: id, reason });
      } else {
        await api.post(`/v1/admin/risk/appeals/${encodeURIComponent(id)}/resolve`, {
          confirmation: id,
          decision: action === "uphold-appeal" ? "UPHOLD" : "REVOKE",
          resolution: reason,
        });
      }
      await load();
    },
  });

  return (
    <div className="admin-shell">
      <header className="topbar"><button className="mobile-menu" type="button" title="打开工作区" aria-label="打开工作区" onClick={() => setMobileNav(true)}><Menu size={19} /></button><div className="top-brand"><Shield size={19} /><strong>九州灵网管理台</strong><span>v1.5.0</span></div><div className="operator"><span>{identity.username}</span><small>{identity.role}</small><button type="button" title="退出" aria-label="退出" onClick={() => void api.logout().then(() => setIdentity(null))}><LogOut size={17} /></button></div></header>
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}><div className="side-heading"><span>工作区</span><button type="button" title="关闭工作区" aria-label="关闭工作区" onClick={() => setMobileNav(false)}><X size={17} /></button></div>{navigation.map(item => { const Icon = item.icon; return <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setData(null); setItems([]); setMobileNav(false); }}><Icon size={17} />{item.label}</button>; })}<div className="side-status"><Activity size={15} />管理 API 已认证</div></aside>
      <main className="workspace"><Toolbar title={titles[view]} busy={busy} refresh={() => void load()} />{(view === "accounts" || view === "economy") && <form className="search-bar" onSubmit={event => { event.preventDefault(); void load(); }}><Search size={17} /><input aria-label="搜索" value={query} onChange={event => setQuery(event.target.value)} placeholder="账号、昵称或永久编号" /><button type="submit">查询</button></form>}{error && <div className="error-banner" role="alert">{error}</div>}{busy && <div className="loading-bar" />}{view === "dashboard" && <Dashboard data={data} />}{view === "accounts" && <Accounts items={items} onAction={moderate} />}{view === "sects" && <Sects items={items} govern={governSect} />}{view === "reports" && <Reports items={items} resolve={id => setConfirmation({ title: `处理举报 ${id}`, target: id, run: async reason => { await api.post("/v1/admin/reports/resolve", { reportId: id, resolution: reason }); await load(); } })} />}{view === "economy" && <Economy data={data} compensate={compensate} />}{view === "content" && <ContentPacks items={items} action={contentAction} preflight={pack => api.post<Json>("/v1/admin/content/preflight", { pack })} upload={pack => void api.post("/v1/admin/content/upload", { pack, reason: "管理台上传" }).then(load).catch(caught => setError(caught instanceof Error ? caught.message : "上传失败"))} />}{view === "seasons" && <SeasonWorkspace data={data} action={seasonAction} />}{view === "calendar" && <CalendarWorkspace items={items} create={createCalendar} action={calendarAction} />}{view === "rollouts" && <RolloutWorkspace items={items} create={createRollout} action={rolloutAction} />}{view === "risk" && <RiskWorkspace data={data} scan={scanRisk} apply={applyRisk} action={riskAction} />}{view === "audit" && <Audit data={data} />}</main>
      {confirmation && <ConfirmDialog title={confirmation.title} target={confirmation.target} onCancel={() => setConfirmation(null)} onConfirm={reason => void confirmation.run(reason).then(() => setConfirmation(null)).catch(caught => setError(caught instanceof Error ? caught.message : "操作失败"))} />}
    </div>
  );
}
