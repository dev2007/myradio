"use client";

import { useIsStandalone } from "@/lib/use-standalone";
import type { Station } from "@/types/station";
import { AppShell } from "./AppShell";
import { RadioFace } from "./RadioFace";

interface ShellSwitchProps {
  initialItems: Station[];
  initialError: string | null;
}

/** 布局切换：PWA standalone 安装运行时用「掌上机」机面布局，浏览器标签页用现有双页布局。
 *  SSR 恒出浏览器布局，standalone 首帧一次切换 */
export function ShellSwitch({ initialItems, initialError }: ShellSwitchProps) {
  const standalone = useIsStandalone();
  if (standalone) return <RadioFace />;
  return <AppShell initialItems={initialItems} initialError={initialError} />;
}
