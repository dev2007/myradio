"use client";

import { useSyncExternalStore } from "react";

const MEDIA = "(display-mode: standalone)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(MEDIA);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  // 验证捷径：URL 带 ?standalone=1 时强制按机面布局渲染（无需真实安装 PWA）
  try {
    if (new URLSearchParams(window.location.search).has("standalone")) return true;
  } catch {
    // 忽略解析异常
  }
  return window.matchMedia(MEDIA).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/** 是否以 PWA standalone（安装后独立窗口）运行；
 *  SSR 与浏览器标签页返回 false，机面布局据此切换 */
export function useIsStandalone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
