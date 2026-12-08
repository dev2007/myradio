"use client";

import { useEffect, useRef } from "react";
import type { Station } from "@/types/station";
import { usePlayer } from "./player-context";

/** 分享链接 ?station=uuid 打开时自动播放该电台；
 *  成功后清除 URL 参数，避免刷新时意外重新自动播放。
 *  拉取期间用户手动开播则让位。 */
export function useShareAutoPlay() {
  const { current, playStation } = usePlayer();
  const autoPlayRef = useRef(false);
  const currentRef = useRef<Station | null>(null);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    if (autoPlayRef.current) return;
    const uuid = new URLSearchParams(window.location.search).get("station");
    if (!uuid) return;
    autoPlayRef.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    (async () => {
      try {
        const res = await fetch(`/api/stations?uuid=${encodeURIComponent(uuid)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { items: Station[] };
        if (!currentRef.current && data.items[0]) {
          playStation(data.items[0]);
        }
      } catch {
        // 静默失败：用户可手动选择电台
      }
    })();
  }, [playStation]);
}
