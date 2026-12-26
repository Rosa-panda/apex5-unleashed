// 测试区显示开关（v0.4.4）：默认隐藏（ADR-027 D5「体验区默认关闭」）。
// 新键名 = 所有老用户升级后也先关一次；在设置页打开后记住。
import { useEffect, useState } from 'react'

const KEY = 'apex5-show-explab-v044'
const EVT = 'apex5-explab-pref'

export function getExpLabVisible(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function setExpLabVisible(v: boolean) {
  try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* 存不了就只在本次会话生效 */ }
  window.dispatchEvent(new Event(EVT))
}

export function useExpLabVisible(): boolean {
  const [v, setV] = useState(getExpLabVisible)
  useEffect(() => {
    const on = () => setV(getExpLabVisible())
    window.addEventListener(EVT, on)
    return () => window.removeEventListener(EVT, on)
  }, [])
  return v
}
