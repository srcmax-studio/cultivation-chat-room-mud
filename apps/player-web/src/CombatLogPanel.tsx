import {
  ArrowDownToLine,
  Clipboard,
  Download,
  Filter,
  Pause,
  Play,
  RotateCcw,
  Swords,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CommandResultPayload } from "@cultivation-mud/access-protocol";
import { resultData, type CombatLogView } from "./viewModels.js";

const CATEGORY_LABELS = {
  damage: "伤害",
  healing: "治疗",
  status: "状态",
  resource: "资源",
  system: "系统",
} as const;

type Category = keyof typeof CATEGORY_LABELS;

interface DisplayRow {
  id: string;
  round: number;
  categories: Category[];
  text: string;
  summary?: boolean;
}

export function CombatLogPanel({
  result,
  send,
}: {
  result?: CommandResultPayload;
  send(command: string): void;
}) {
  const data = resultData<CombatLogView>(result, "combat-log");
  const [enabled, setEnabled] = useState<Set<Category>>(
    () => new Set(Object.keys(CATEGORY_LABELS) as Category[]),
  );
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const [autoScroll, setAutoScroll] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() =>
    (data?.entries ?? []).filter(entry => entry.categories.some(category => enabled.has(category))),
  [data?.entries, enabled]);
  const rows = useMemo(() => {
    const byRound = new Map<number, CombatLogView["entries"]>();
    for (const entry of filtered) {
      const group = byRound.get(entry.round) ?? [];
      group.push(entry);
      byRound.set(entry.round, group);
    }
    const output: DisplayRow[] = [];
    for (const [round, entries] of byRound) {
      if (collapsed.has(round)) {
        output.push({
          id: `round:${round}`,
          round,
          categories: ["system"],
          text: `第 ${round} 回合 · ${entries.length} 条事件`,
          summary: true,
        });
      } else {
        output.push(...entries);
      }
    }
    return output;
  }, [collapsed, filtered]);

  useEffect(() => {
    if (!autoScroll || !viewport.current) return;
    viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [autoScroll, rows.length]);

  if (!data) {
    return (
      <section className="combat-log empty-combat" aria-label="战斗日志">
        <Swords size={28} />
        <p>暂无战斗记录。</p>
        <button type="button" onClick={() => send("combat log")}><RotateCcw size={16} />刷新</button>
      </section>
    );
  }

  const rowHeight = 56;
  const viewportHeight = 420;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 4);
  const end = Math.min(rows.length, start + Math.ceil(viewportHeight / rowHeight) + 8);
  const visible = rows.slice(start, end);
  const jumpToBottom = () => {
    setAutoScroll(true);
    if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  };
  const toggleCategory = (category: Category) => {
    setEnabled(current => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };
  const toggleRound = (round: number) => {
    setCollapsed(current => {
      const next = new Set(current);
      if (next.has(round)) next.delete(round);
      else next.add(round);
      return next;
    });
  };
  const text = filtered.map(entry => entry.text).join("\n");
  const copy = () => void navigator.clipboard.writeText(text);
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `combat-${data.combat.id}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="combat-log" aria-label="战斗日志">
      <header className="combat-header">
        <div>
          <span><Swords size={16} />战斗日志</span>
          <h2>{data.combat.title}</h2>
          <p>{data.combat.rounds} 回合 · {data.combat.status}{data.combat.winnerName ? ` · 胜者 ${data.combat.winnerName}` : ""}</p>
        </div>
        <select
          aria-label="最近战斗"
          value={data.combat.id}
          onChange={event => send(`combat log ${event.target.value}`)}
        >
          {data.recent.map(combat => (
            <option key={combat.id} value={combat.id}>{combat.type} · {combat.id.slice(0, 8)}</option>
          ))}
        </select>
      </header>
      <div className="combat-toolbar">
        <span className="toolbar-label"><Filter size={15} />筛选</span>
        {(Object.keys(CATEGORY_LABELS) as Category[]).map(category => (
          <label key={category} className={`filter-chip ${enabled.has(category) ? "active" : ""}`}>
            <input type="checkbox" checked={enabled.has(category)} onChange={() => toggleCategory(category)} />
            {CATEGORY_LABELS[category]}
          </label>
        ))}
        <button type="button" title={autoScroll ? "暂停自动滚动" : "恢复自动滚动"} aria-label={autoScroll ? "暂停自动滚动" : "恢复自动滚动"} onClick={() => setAutoScroll(value => !value)}>
          {autoScroll ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button type="button" title="回到底部" aria-label="回到底部" onClick={jumpToBottom}><ArrowDownToLine size={16} /></button>
        <button type="button" title="复制日志" aria-label="复制日志" onClick={copy}><Clipboard size={16} /></button>
        <button type="button" title="导出日志" aria-label="导出日志" onClick={download}><Download size={16} /></button>
      </div>
      <div
        className="combat-viewport"
        ref={viewport}
        onScroll={event => {
          const element = event.currentTarget;
          setScrollTop(element.scrollTop);
          if (element.scrollHeight - element.scrollTop - element.clientHeight > 80) setAutoScroll(false);
        }}
      >
        <div className="combat-virtual-space" style={{ height: rows.length * rowHeight }}>
          <div style={{ transform: `translateY(${start * rowHeight}px)` }}>
            {visible.map((entry, index) => {
              const absoluteIndex = start + index;
              const previous = rows[absoluteIndex - 1];
              const firstInRound = !previous || previous.round !== entry.round || entry.summary;
              return (
                <article key={entry.id} className={`combat-entry ${entry.summary ? "summary" : ""}`} style={{ height: rowHeight }}>
                  <button
                    type="button"
                    className="round-toggle"
                    aria-label={`${collapsed.has(entry.round) ? "展开" : "折叠"}第 ${entry.round} 回合`}
                    onClick={() => toggleRound(entry.round)}
                  >
                    {firstInRound ? `R${entry.round}` : "·"}
                  </button>
                  <p>{entry.text}</p>
                  <span>{entry.categories.map(category => CATEGORY_LABELS[category]).join(" · ")}</span>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
