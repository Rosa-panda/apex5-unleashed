// 摇杆救援（v0.4.4，设置页）：旧版测试区的曲线预设会把摇杆写成「在中心就输出 100%」
// 并存进手柄。测试区默认隐藏后，修复入口放在这里，所有人都找得到。
import { useState } from 'react'
import { api } from '../api'
import { stickBankProblem } from '../pages/exp/ui'

export default function StickRescue() {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState<string[] | null>(null)
  const [last, setLast] = useState<any>(null)

  const say = (t: string) => setMsg(t)
  const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

  const check = async () => {
    setBusy(true)
    try {
      const p: any = await api.expProfile()
      const out: string[] = []
      for (const [side, name] of [['left', '左摇杆'], ['right', '右摇杆']] as const) {
        const s = p.sticks?.[side]
        const why = s && !s.is_not_stick ? stickBankProblem(s.bank) : null
        if (why) out.push(`${name}：${why}`)
      }
      setBad(out)
      const b: any = await api.expBackups().catch(() => null)
      setLast((b?.backups || []).find((x: any) => x.slot === p.slot) ?? null)
      say(out.length ? '' : `✓ 当前槽（槽 ${p.slot + 1}）两侧摇杆曲线正常`)
    } catch (e) {
      say(`✗ ${errText(e)}`)
    } finally { setBusy(false) }
  }

  const reset = async () => {
    if (!window.confirm('两侧摇杆恢复出厂直线曲线？\n只动摇杆曲线，键位、宏、灯光不变。写之前自动备份。')) return
    setBusy(true)
    try { await api.expStickReset(); setBad([]); say('✓ 两侧摇杆已恢复出厂直线，已存进手柄') }
    catch (e) { say(`✗ ${errText(e)}`) } finally { setBusy(false) }
  }

  const undo = async () => {
    if (!last) return
    if (!window.confirm(`把槽 ${last.slot + 1} 恢复成 ${last.time} 写入前的样子？\n整槽档案都会回到那时，当前状态会先备份。`)) return
    setBusy(true)
    try { await api.expRestore(last.name); say(`✓ 已恢复到 ${last.time} 之前`); setLast(null) }
    catch (e) { say(`✗ ${errText(e)}`) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-2 text-[12px] text-text-mid">
      <p className="text-[11px] leading-relaxed text-text-low">
        旧版本（v0.4.3 及更早）测试区「曲线编辑器」的预设按钮会把摇杆写成推满不回中，并存进手柄。
        摇杆在中心就有输出、一直漂的，先点「检查」。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn !py-1 !text-[12px]" disabled={busy} onClick={check}>检查摇杆曲线</button>
        <button className="btn !py-1 !text-[12px]" disabled={busy} onClick={reset}>两侧摇杆恢复出厂直线</button>
        {last && <button className="btn !py-1 !text-[12px]" disabled={busy} onClick={undo}>撤销上次写入（{last.time}）</button>}
      </div>
      {bad && bad.length > 0 && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-2 text-[11px] text-red-200">
          {bad.map(t => <div key={t}>⚠ {t}</div>)}
          <div className="mt-1">点「两侧摇杆恢复出厂直线」修复。</div>
        </div>
      )}
      {msg && <div className="text-[12px] text-accent">{msg}</div>}
    </div>
  )
}
