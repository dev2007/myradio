"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Station } from "@/types/station";
import { usePlayer } from "@/lib/player-context";
import { useFavorites, useHistory } from "@/lib/favorites-context";
import { downloadBackup, importBackup } from "@/lib/backup";
import { toast } from "@/lib/toast";

type MenuTab = "favorites" | "history" | "search";

interface RadioFaceMenuProps {
  open: boolean;
  onClose: () => void;
  listTab: "favorites" | "history";
  onListTabChange: (tab: "favorites" | "history") => void;
}

const TABS: { key: MenuTab; label: string }[] = [
  { key: "favorites", label: "收藏" },
  { key: "history", label: "历史" },
  { key: "search", label: "搜索" },
];

/** 电台行：点击播放，右侧收藏/删除按钮 */
function StationRow({
  station,
  playing,
  onPlay,
  trailing,
}: {
  station: Station;
  playing: boolean;
  onPlay: () => void;
  trailing: React.ReactNode;
}) {
  return (
    <div
      className={`flex h-12 items-center gap-1 rounded-xl border pl-3 pr-1 transition-colors ${
        playing ? "border-primary/60 bg-primary/10" : "border-transparent bg-surface/60"
      }`}
    >
      <button
        type="button"
        onClick={onPlay}
        className="relative min-w-0 flex-1 py-2 text-left after:absolute after:-inset-x-1 after:-inset-y-0.5 after:rounded-xl after:content-['']"
        aria-label={`播放 ${station.name}`}
      >
        <p className="truncate text-sm font-medium text-text">{station.name}</p>
        <p className="truncate text-[11px] text-text-muted">
          {station.country || "未知地区"}
          {station.tags[0] && ` · ${station.tags[0]}`}
        </p>
      </button>
      {trailing}
    </div>
  );
}

/** 机面底部弹起抽屉：频道列表（收藏/历史/搜索）+ 数据备份 */
export function RadioFaceMenu({ open, onClose, listTab, onListTabChange }: RadioFaceMenuProps) {
  const { playStation, current } = usePlayer();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const { history, removeHistory } = useHistory();
  // 收藏/历史跟随外部列表语境，仅「搜索」是本地覆盖态（关闭后语境自动还原）
  const [tabOverride, setTabOverride] = useState<MenuTab | null>(null);
  const tab: MenuTab = tabOverride ?? listTab;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Station[] | null>(null);
  const [searching, setSearching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // 打开时把焦点移入抽屉（Escape 关闭在全局监听里处理）
  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // 搜索 tab：有关键词时防抖 300ms 搜索；无关键词时展示热门电台（收听量优先）
  useEffect(() => {
    if (tab !== "search") return;
    const q = query.trim();
    const id = setTimeout(
      async () => {
        setSearching(true);
        try {
          const url = q
            ? `/api/stations?name=${encodeURIComponent(q)}&limit=30`
            : `/api/stations?order=clickcount&limit=30`;
          const res = await fetch(url);
          setResults(res.ok ? ((await res.json()) as { items: Station[] }).items : []);
        } catch {
          setResults([]);
        } finally {
          setSearching(false);
        }
      },
      q ? 300 : 0
    );
    return () => clearTimeout(id);
  }, [query, tab]);

  const selectTab = useCallback(
    (key: MenuTab) => {
      setTabOverride(key === "search" ? "search" : null);
      if (key === "favorites" || key === "history") onListTabChange(key);
    },
    [onListTabChange]
  );

  const rows =
    tab === "favorites"
      ? favorites
      : tab === "history"
        ? history
        : (results ?? []);

  const emptyText =
    tab === "favorites"
      ? "还没有收藏电台，播放时按 ♥ 收藏"
      : tab === "history"
        ? "播放过的电台会出现在这里"
        : "输入关键词搜索全库电台";

  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { favAdded, histAdded } = await importBackup(file);
      toast(
        favAdded + histAdded === 0
          ? "备份内容与本地数据一致，无需导入"
          : `导入成功：新增收藏 ${favAdded} 个、最近播放 ${histAdded} 条`
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "导入失败，请检查文件");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <>
      {/* 遮罩：打开时覆盖机面，点击关闭 */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-200 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="频道列表与设置"
        className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] flex-col rounded-t-2xl border-t border-border bg-surface shadow-2xl transition-transform duration-300 ease-out safe-bottom ${
          open ? "translate-y-0" : "invisible translate-y-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <h2 className="text-base font-bold text-text">频道列表</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭列表"
            className="relative flex h-9 w-9 items-center justify-center rounded-full text-text-muted transition-colors after:absolute after:-inset-1 after:rounded-full after:content-[''] hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>

        <div role="tablist" aria-label="列表类型" className="flex gap-1.5 px-4 pb-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => selectTab(t.key)}
              className={`relative h-9 rounded-full px-4 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:rounded-full after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                tab === t.key
                  ? "bg-primary/15 text-primary-light"
                  : "text-text-muted hover:text-text"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "search" && (
          <div className="px-4 pb-2">
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value.trim()) setResults(null);
              }}
              placeholder="搜索电台名称（留空看热门）"
              aria-label="搜索电台名称，留空展示热门电台"
              className="h-11 w-full rounded-full border border-border bg-background px-4 text-base text-text placeholder:text-text-muted focus:border-primary/60"
            />
          </div>
        )}

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-2" aria-busy={searching}>
          {rows.length > 0 ? (
            rows.map((s) => (
              <StationRow
                key={s.uuid}
                station={s}
                playing={current?.uuid === s.uuid}
                onPlay={() => playStation(s)}
                trailing={
                  tab === "history" ? (
                    <button
                      type="button"
                      onClick={() => removeHistory(s.uuid)}
                      aria-label={`从历史中删除 ${s.name}`}
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors after:absolute after:-inset-1 after:rounded-full after:content-[''] hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M18 6L6 18M6 6l12 12" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleFavorite(s)}
                      aria-label={isFavorite(s.uuid) ? `取消收藏 ${s.name}` : `收藏 ${s.name}`}
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors after:absolute after:-inset-1 after:rounded-full after:content-[''] hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <svg
                        aria-hidden="true"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill={isFavorite(s.uuid) ? "#e23b2e" : "none"}
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z" />
                      </svg>
                    </button>
                  )
                }
              />
            ))
          ) : (
            <p className="px-2 py-6 text-center text-xs text-text-muted">
              {searching ? "正在加载电台…" : emptyText}
            </p>
          )}
        </div>

        {/* 设置区：备份 + 数据来源 */}
        <div className="border-t border-border px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-text-muted">收藏与播放历史保存在本机浏览器</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={downloadBackup}
                aria-label="导出收藏与播放历史备份文件"
                className="flex h-9 items-center rounded-full border border-border px-3 text-xs font-medium text-text-muted transition-colors hover:border-primary/40 hover:text-text"
              >
                导出
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="从备份文件导入收藏与播放历史"
                className="flex h-9 items-center rounded-full border border-border px-3 text-xs font-medium text-text-muted transition-colors hover:border-primary/40 hover:text-text"
              >
                导入
              </button>
            </div>
          </div>
          <p className="mt-1 text-center text-[10px] text-text-muted">
            数据来源：Radio Browser（开放社区电台数据库）
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => void onImportFile(e.target.files?.[0])}
          />
        </div>
      </div>
    </>
  );
}
