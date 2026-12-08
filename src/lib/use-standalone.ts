"use client";

import { useSyncExternalStore } from "react";

const MEDIA = "(display-mode: standalone)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(MEDIA);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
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
