"use client";

import { useCallback, useEffect, useRef } from "react";

/** 频谱条数量（喇叭均衡器 5 条 + 迷你波形图 5 条） */
const VIZ_BARS = 5;
/** 频谱分析取低频段前 16 个 bin（人耳敏感区，映射更明显） */
const VIZ_BINS = 16;
/** 频谱条静止幅度与最大幅度 */
const VIZ_MIN = 0.15;
const VIZ_MAX = 0.85;

/**
 * 播放中用 AnalyserNode 实时频谱驱动两组条形（喇叭均衡器 + 迷你波形图）。
 * analyser 为 null（CORS 失败降级/图形库未运行）时关闭 viz-real，走 CSS 伪律动。
 */
export function useSpectrum(
  isPlaying: boolean,
  getAnalyser: () => AnalyserNode | null
): {
  machineRef: React.RefObject<HTMLDivElement | null>;
  setBar: (index: number) => (el: HTMLSpanElement | null) => void;
} {
  const machineRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const barRefs = refs.current;
    const root = machineRef.current;
    const analyser = isPlaying ? getAnalyser() : null;
    // 真实频谱可用与否通过根元素 class 同步到外部系统（CSS 据此启用/禁用伪律动）
    root?.classList.toggle("viz-real", analyser !== null);
    if (!analyser) return;

    const data = new Uint8Array(analyser.frequencyBinCount);
    const smooth = new Array<number>(VIZ_BARS * 2).fill(VIZ_MIN);
    let raf = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      for (let i = 0; i < VIZ_BARS * 2; i++) {
        // 两组条共用同一频段映射（喇叭均衡器与波形图同步律动）
        const band = i % VIZ_BARS;
        const start = Math.floor((band / VIZ_BARS) * VIZ_BINS) + 1;
        const end = Math.max(start + 2, Math.floor(((band + 1) / VIZ_BARS) * VIZ_BINS) + 1);
        let sum = 0;
        for (let j = start; j < end && j < data.length; j++) sum += data[j];
        const v = sum / ((end - start) * 255);
        smooth[i] = smooth[i] * 0.7 + v * 0.3;
        const el = barRefs[i];
        if (el) el.style.transform = `scaleY(${(VIZ_MIN + smooth[i] * VIZ_MAX).toFixed(3)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      root?.classList.remove("viz-real");
      // 停止时清掉内联样式，交还 CSS 基础形态
      for (const el of barRefs) {
        if (el) el.style.transform = "";
      }
    };
  }, [isPlaying, getAnalyser]);

  const setBar = useCallback(
    (index: number) => (el: HTMLSpanElement | null) => {
      refs.current[index] = el;
    },
    []
  );

  return { machineRef, setBar };
}
