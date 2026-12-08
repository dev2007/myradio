"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePlayer } from "@/lib/player-context";
import { useFavorites, useHistory } from "@/lib/favorites-context";
import { useShareAutoPlay } from "@/lib/use-share-autoplay";
import { useSpectrum } from "@/lib/use-spectrum";
import { fauxFrequency, FREQ_MAX, FREQ_MIN } from "@/lib/freq";
import { shareStation } from "@/lib/share";
import { toast } from "@/lib/toast";
import type { Station } from "@/types/station";
import { ThemeToggle } from "./ThemeToggle";
import { ToastHost } from "./ToastHost";
import { RadioFaceMenu } from "./RadioFaceMenu";

/** 音量推子 LED 段数 */
const VOL_SEGMENTS = 20;
/** 液晶区左右滑动切台阈值 */
const SWIPE_THRESHOLD = 40;
/** 换台键长按连发：起步延迟与重复间隔 */
const REPEAT_START = 400;
const REPEAT_INTERVAL = 140;
/** 液晶频道列表行高与可视行数（只渲染窗口内的行，避免焦点落在溢出隐藏的行上） */
const LCD_ROW_H = 28;
const LCD_VISIBLE_ROWS = 9;
/** 液晶顶部伪频率刻度线：每 2MHz 一条 */
const FREQ_TICKS = Array.from({ length: 11 }, (_, i) => FREQ_MIN + i * 2);

/** 换台键：单击切一台，按住 400ms 后以 140ms/台 连发 */
function RepeatButton({
  action,
  children,
  ...rest
}: React.ComponentPropsWithoutRef<"button"> & { action: () => void }) {
  const timer = useRef<{ t?: number; i?: number }>({});
  const repeated = useRef(false);

  const stop = useCallback(() => {
    clearTimeout(timer.current.t);
    clearInterval(timer.current.i);
    timer.current = {};
  }, []);

  useEffect(() => stop, [stop]);

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        repeated.current = false;
        stop();
        timer.current.t = window.setTimeout(() => {
          timer.current.i = window.setInterval(action, REPEAT_INTERVAL);
          repeated.current = true;
        }, REPEAT_START);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onClick={() => {
        // 连发期间 pointerup 附带的 click 不重复切台；键盘 Enter/Space 正常触发
        if (repeated.current) {
          repeated.current = false;
          return;
        }
        action();
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

/** 液晶屏台标：favicon 走代理，失败回退首字母渐变块 */
function StationMark({ station, size }: { station: Station; size: number }) {
  const [failed, setFailed] = useState(false);
  return station.favicon && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/favicon?url=${encodeURIComponent(station.favicon)}`}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-lg bg-white/10 object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#cb4f3b]/60 to-[#22d3ee]/50 font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {station.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function RadioFace() {
  const {
    current,
    state,
    error,
    volume,
    setVolume,
    toggle,
    playStation,
    sleepRemaining,
    sleepPending,
    pressSleepTimer,
    getAnalyser,
  } = usePlayer();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const { history } = useHistory();
  // 液晶屏默认展示播放历史列表
  const [listTab, setListTab] = useState<"favorites" | "history">("history");
  const [menuOpen, setMenuOpen] = useState(false);
  /** 设置抽屉的触发按钮：关闭抽屉后焦点回归 */
  const menuOpenerRef = useRef<HTMLButtonElement | null>(null);
  const [randomLoading, setRandomLoading] = useState(false);
  useShareAutoPlay();
  const { machineRef, setBar } = useSpectrum(state === "playing", getAnalyser);

  const isLoading = state === "loading";
  const isPlaying = state === "playing";

  const channels = listTab === "favorites" ? favorites : history;
  const channelIndex = current ? channels.findIndex((s) => s.uuid === current.uuid) : -1;

  /** 换台（环形）：当前台不在列表中时，向下第一档进列表头、向上进列表尾 */
  const stepChannel = useCallback(
    (dir: number) => {
      if (channels.length === 0) {
        toast(listTab === "favorites" ? "收藏列表是空的，先收藏几个电台吧" : "还没有播放历史");
        return;
      }
      const at =
        channelIndex === -1
          ? dir > 0
            ? 0
            : channels.length - 1
          : (channelIndex + dir + channels.length) % channels.length;
      playStation(channels[at]);
    },
    [channels, channelIndex, playStation, listTab]
  );

  /** 随机播放：先切历史列表让液晶屏立即显示新电台，再开播（连接期间播放键显示光晕） */
  const playRandom = useCallback(async () => {
    if (randomLoading) return;
    setRandomLoading(true);
    try {
      const res = await fetch(`/api/stations?order=random&limit=50&_=${Date.now()}`);
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { items: Station[] };
      const candidates = data.items.filter((s) => s.uuid !== current?.uuid);
      if (candidates.length === 0) throw new Error();
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (listTab === "favorites" && !isFavorite(pick.uuid)) setListTab("history");
      playStation(pick);
    } catch {
      toast("没挑到电台，再试一次吧");
    } finally {
      setRandomLoading(false);
    }
  }, [randomLoading, current, playStation, listTab, isFavorite]);

  const onShare = useCallback(async () => {
    if (!current) return;
    const result = await shareStation(current);
    if (result === "copied") toast("已复制分享链接");
    if (result === "failed") toast("分享失败，请重试");
  }, [current]);

  // 液晶区左右滑动切台
  const swipeStart = useRef<number | null>(null);
  const onLcdTouchStart = useCallback((e: React.TouchEvent) => {
    swipeStart.current = e.touches[0].clientX;
  }, []);
  const onLcdTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = swipeStart.current;
      swipeStart.current = null;
      if (start === null) return;
      const dx = e.changedTouches[0].clientX - start;
      if (Math.abs(dx) < SWIPE_THRESHOLD) return;
      stepChannel(dx < 0 ? 1 : -1);
    },
    [stepChannel]
  );

  // 音量推子：按住拖动，按触点水平位置换算音量
  const faderRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const setVolumeFromClientX = useCallback(
    (clientX: number) => {
      const rect = faderRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      setVolume((clientX - rect.left) / rect.width);
    },
    [setVolume]
  );

  const freq = current ? fauxFrequency(current.name) : 98.5;
  const litSegments = Math.round(volume * VOL_SEGMENTS);
  const statusText = error
    ? error
    : isLoading
      ? "正在连接电台…"
      : isPlaying
        ? "正在播放"
        : current
          ? "已暂停"
          : "待机";
  const sleepText =
    sleepPending !== null
      ? `定时 ${sleepPending} 分钟`
      : sleepRemaining !== null
        ? `睡眠 ${Math.floor(sleepRemaining / 60)}:${String(sleepRemaining % 60).padStart(2, "0")}`
        : null;
  // 列表滚动偏移：选中项保持在视窗第二行，越界钳制
  const listOffset =
    Math.min(Math.max(channelIndex - 1, 0), Math.max(channels.length - 1, 0)) * LCD_ROW_H;

  const tabBtn =
    "face-btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium";

  return (
    <div
      ref={machineRef}
      className="radio-machine relative flex h-dvh flex-col overflow-hidden bg-gradient-to-b from-[var(--radio-body-1)] to-[var(--radio-body-2)] pt-[max(0px,env(safe-area-inset-top))] text-white select-none shadow-[inset_0_0_130px_rgba(0,0,0,0.45)]"
    >
      {/* 液晶区：伪频率刻度条 + 正在播放英雄区 + 频道列表 + 状态行，左右滑动切台 */}
      <section
        aria-label="液晶屏"
        className="mx-3 mt-3 flex min-h-0 flex-1 touch-pan-y flex-col rounded-2xl border border-black/40 bg-[var(--radio-screen)] p-3 shadow-[inset_0_2px_10px_rgba(0,0,0,0.7)]"
        onTouchStart={onLcdTouchStart}
        onTouchEnd={onLcdTouchEnd}
      >
        <div aria-hidden="true" className="relative h-8 shrink-0">
          <div className="absolute inset-x-1 top-5 h-px bg-white/25" />
          {FREQ_TICKS.map((t) => (
            <span
              key={t}
              className="absolute top-3 h-2.5 w-px bg-white/40"
              style={{ left: `${((t - FREQ_MIN) / (FREQ_MAX - FREQ_MIN)) * 100}%` }}
            />
          ))}
          <span
            className="absolute top-2 h-5 w-[3px] rounded-full bg-[#e23b2e] shadow-[0_0_6px_rgba(226,59,46,0.9)]"
            style={{ left: `${((freq - FREQ_MIN) / (FREQ_MAX - FREQ_MIN)) * 100}%` }}
          />
          <span className="absolute left-0 top-0 font-mono text-[10px] text-white/40">{FREQ_MIN}</span>
          <span className="absolute right-0 top-0 font-mono text-[10px] text-white/40">{FREQ_MAX}</span>
        </div>

        {/* 正在播放英雄区：台标 + 台名 + 地区/类型（收音机 App 惯例的主视觉） */}
        <div key={current?.uuid ?? "none"} className="lcd-flash flex shrink-0 items-center gap-3 px-1 pb-2 pt-2">
          {current ? (
            <>
              <StationMark station={current} size={48} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xl font-semibold text-[#7fe9a8]">{current.name}</p>
                <p className="truncate text-xs text-[#7fe9a8]/60">
                  {current.country || "未知地区"}
                  {current.tags[0] && ` · ${current.tags[0]}`}
                  {current.bitrate > 0 && ` · ${current.bitrate} kbps`}
                </p>
              </div>
            </>
          ) : (
            <p className="flex h-12 items-center text-xl text-[#7fe9a8]/60">· 待机 ·</p>
          )}
        </div>

        <div aria-hidden="true" className="mx-1 h-px shrink-0 bg-white/10" />

        {/* 频道列表：紧凑行，只渲染可视窗口内的行（避免焦点落在溢出隐藏的行上） */}
        <div
          key={`${listTab}-${current?.uuid ?? "none"}`}
          className="lcd-flash min-h-0 flex-1 overflow-hidden pt-1"
          aria-label={`${listTab === "favorites" ? "收藏" : "播放历史"}列表`}
        >
          <div style={{ transform: `translateY(${-listOffset}px)` }}>
            {channels.length > 0 ? (
              channels
                .slice(
                  Math.floor(listOffset / LCD_ROW_H),
                  Math.floor(listOffset / LCD_ROW_H) + LCD_VISIBLE_ROWS
                )
                .map((s) => {
                  const isCurrent = current?.uuid === s.uuid;
                  return (
                    <button
                      key={s.uuid}
                      aria-current={isCurrent || undefined}
                      aria-label={`播放 ${s.name}`}
                      onClick={() => playStation(s)}
                      className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left font-mono text-xs transition-colors ${
                        isCurrent ? "bg-[#7fe9a8]/15 text-[#7fe9a8]" : "text-[#7fe9a8]/55"
                      }`}
                    >
                      <span aria-hidden="true" className="w-3 shrink-0 text-[10px]">
                        {isCurrent ? "▶" : ""}
                      </span>
                      <span className="truncate">{s.name}</span>
                    </button>
                  );
                })
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                <span aria-hidden="true" className="text-3xl opacity-40">
                  📻
                </span>
                <p className="px-4 text-xs text-[#7fe9a8]/50">
                  {listTab === "favorites"
                    ? "收藏列表是空的，播放时按 ♥ 收藏电台"
                    : "还没有播放历史，切到的电台会出现在这里"}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* 状态行：LED / 状态文案 / 睡眠定时 / 迷你频谱 */}
        <div className="flex shrink-0 items-center justify-between gap-2 pt-2">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${isPlaying ? "bg-[#ff5a45] shadow-[0_0_8px_2px_rgba(255,90,69,0.7)]" : "bg-white/20"}`}
          />
          <p role={error ? "alert" : "status"} className="min-w-0 flex-1 truncate text-xs text-[#7fe9a8]/80">
            {statusText}
          </p>
          {sleepText && <p className="shrink-0 text-xs text-[#f5c542]">{sleepText}</p>}
          <span className="face-eq face-mini h-3 shrink-0" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} ref={setBar(5 + i)} className="w-1" />
            ))}
          </span>
        </div>
      </section>

      {/* 控制面板：浅一档的面板底色，承载全部实体件 */}
      <div className="face-panel mx-3 mt-3 flex shrink-0 flex-col gap-3 rounded-2xl p-3">
        {/* 面板首行：收藏/历史列表切换 + 睡眠 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setListTab("favorites")}
            aria-pressed={listTab === "favorites"}
            className={`${tabBtn} ${listTab === "favorites" ? "face-btn-active" : ""}`}
          >
            <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z" />
            </svg>
            收藏
          </button>
          <button
            type="button"
            onClick={() => setListTab("history")}
            aria-pressed={listTab === "history"}
            className={`${tabBtn} ${listTab === "history" ? "face-btn-active" : ""}`}
          >
            <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            历史
          </button>
          <button
            type="button"
            onClick={pressSleepTimer}
            aria-label="睡眠定时"
            className="face-btn flex h-11 min-w-[64px] items-center justify-center gap-1 rounded-full px-2.5 text-xs font-medium"
          >
            <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2.5M9 2h6" />
            </svg>
            {sleepText ?? "睡眠"}
          </button>
        </div>

        {/* 主行：圆形喇叭 | 电源键 | 2×2 功能格（随机/♥/▲/▼） */}
        <div className="flex items-center gap-4">
          <div aria-hidden="true" className="face-speaker relative h-30 w-30 shrink-0 rounded-full">
            <div className="face-eq face-eq-warm absolute inset-x-6 bottom-6 top-6 flex items-end justify-center gap-2">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} ref={setBar(i)} className="w-1.5 rounded-sm" />
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-1 justify-center">
            <button
              type="button"
              onClick={toggle}
              aria-label={isPlaying ? "暂停" : "播放"}
              disabled={!current}
              className="face-btn relative flex h-24 w-24 items-center justify-center rounded-full disabled:opacity-40"
            >
              {/* 连接中/播放中的光晕：随机点选后台名先刷新，光晕随后点亮 */}
              {(isLoading || isPlaying) && (
                <span
                  aria-hidden="true"
                  className={`absolute inset-0 rounded-full ring-2 [animation:power-pulse_1.4s_ease-out_infinite] ${
                    isLoading ? "ring-[#f5c542]/80" : "ring-[#ff5a45]/70"
                  }`}
                />
              )}
              {isPlaying ? (
                <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              ) : (
                <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
                </svg>
              )}
            </button>
          </div>

          <div className="grid w-30 shrink-0 grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void playRandom()}
              aria-label="随机播放一个电台"
              aria-busy={randomLoading}
              className="face-btn flex h-14 w-14 items-center justify-center rounded-2xl"
            >
              <svg
                aria-hidden="true"
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 6h3.5c5 0 6.5 12 11.5 12H21" />
                <path d="M3 18h3.5c1.6 0 2.9-1.3 3.9-2.9M21 6h-3c-1.6 0-2.9 1.3-3.9 2.9" />
                <path d="M18 3l3 3-3 3M18 15l3 3-3 3" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => current && toggleFavorite(current)}
              aria-pressed={current ? isFavorite(current.uuid) : false}
              aria-label={current && isFavorite(current.uuid) ? "取消收藏当前电台" : "收藏当前电台"}
              disabled={!current}
              className="face-btn flex h-14 w-14 items-center justify-center rounded-2xl disabled:opacity-40"
            >
              <svg
                aria-hidden="true"
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill={current && isFavorite(current.uuid) ? "#e23b2e" : "none"}
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z" />
              </svg>
            </button>
            <RepeatButton
              action={() => stepChannel(-1)}
              aria-label="上一个电台"
              className="face-btn flex h-14 w-14 items-center justify-center rounded-2xl"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 14.5L12 7.5l7 7" />
              </svg>
            </RepeatButton>
            <RepeatButton
              action={() => stepChannel(1)}
              aria-label="下一个电台"
              className="face-btn flex h-14 w-14 items-center justify-center rounded-2xl"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 9.5l7 7 7-7" />
              </svg>
            </RepeatButton>
          </div>
        </div>

        {/* 面板底行：音量推子 */}
        <div
          ref={faderRef}
          role="slider"
          tabIndex={0}
          aria-label="音量"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(volume * 100)}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setVolumeFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!dragging.current) return;
            setVolumeFromClientX(e.clientX);
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              setVolume(Math.min(volume + 0.05, 1));
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              setVolume(Math.max(volume - 0.05, 0));
            }
          }}
          className="face-fader relative h-10 touch-none cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <div className="absolute inset-x-3 top-1/2 flex -translate-y-1/2 justify-between gap-[2px]">
            {Array.from({ length: VOL_SEGMENTS }, (_, i) => (
              <span
                key={i}
                className={`h-4 flex-1 rounded-[1px] ${i < litSegments ? "face-led-on" : "face-led-off"}`}
              />
            ))}
          </div>
          <span
            aria-hidden="true"
            className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black/40 bg-gradient-to-b from-[var(--radio-knob-1)] to-[var(--radio-knob-2)] shadow-md"
            style={{ left: `calc(${volume * 100}% + ${12 - volume * 24}px)` }}
          />
        </div>
      </div>

      {/* 底行小键：分享 / 主题 / 设置（44px 热区） */}
      <div className="flex shrink-0 items-center justify-center gap-3 px-5 safe-bottom py-2">
        <button
          type="button"
          onClick={() => void onShare()}
          aria-label="分享当前电台"
          disabled={!current}
          className="face-btn flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-40"
        >
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
          </svg>
        </button>
        <ThemeToggle className="face-btn flex h-11 w-11 items-center justify-center rounded-full" />
        <button
          ref={menuOpenerRef}
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="打开搜索与数据备份"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className="face-btn flex h-11 w-11 items-center justify-center rounded-full"
        >
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
          </svg>
        </button>
      </div>

      <RadioFaceMenu
        open={menuOpen}
        onClose={() => {
          setMenuOpen(false);
          menuOpenerRef.current?.focus();
        }}
        listTab={listTab}
        onListTabChange={setListTab}
      />
      <ToastHost />
    </div>
  );
}
