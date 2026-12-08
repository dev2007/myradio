/** 电台名稳定 hash → 88.0–107.9 伪频率（同一电台指针位置恒定） */
export function fauxFrequency(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return 88 + (h % 200) / 10;
}

export const FREQ_MIN = 88;
export const FREQ_MAX = 108;
