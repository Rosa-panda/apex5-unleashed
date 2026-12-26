// 摇杆救援（v0.4.4，设置页）：旧版测试区的曲线预设会把摇杆写成「在中心就输出 100%」
// 并存进手柄。测试区默认隐藏后，修复入口放在这里，所有人都找得到。
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { stickBankProblem } from '../pages/exp/ui'

const AXES: Array<[string, string]> = [['lx', '左X'], ['ly', '左Y'], ['rx', '右X'], ['ry', '右Y']]
const cover = (e?: number[]) => (e && e[1] >= e[0] ? Math.round(((e[1] - e[0]) / 65535) * 100) : 0)

// 摇杆校准救援：旧版测试区「ADC 开始/结束」按钮提示「松开别碰」，可能把摇杆量程记成零 →
// 摇杆超灵敏，档案重置 / 空间站重置都救不回（校准值在固件里）。这里按相反的做法重校一遍。
function CalibRescue() {
  const [st, setSt] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const running = !!st?.running
  const runRef = useRef(false)
  runRef.current = running
  const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

  useEffect(() => {
    if (!running) return
    const t = setInterval(() => {
      api.expDiag('calib_status').then(r => { setSt(r); if (!r.running) setMsg('校准窗口已超时，已自动发送结束') }).catch(() => {})
    }, 300)
    return () => clearInterval(t)
  }, [running])
  // 离开页面时若还在校准态，尽力发结束（后端另有超时兜底）
  useEffect(() => () => { if (runRef.current) api.expDiag('calib_end').catch(() => {}) }, [])

  const undo = async () => {
    setBusy(true); setMsg('')
    try {
      const r = await api.expDiag('calib_undo')
      setMsg(`${r.stop ? `校准「结束」发送失败：${r.stop}` : '✓ 已补发校准「结束」'}；${r.autocal ? `自动校准开启失败：${r.autocal}` : '✓ 摇杆自动校准已开启'}。先松手放平几秒，看摇杆是否恢复；没恢复再点「重新校准摇杆」。`)
    } catch (e) { setMsg(`✗ ${errText(e)}`) } finally { setBusy(false) }
  }
  const begin = async () => {
    if (!window.confirm('开始重新校准摇杆？\n开始后，把两个摇杆分别推到最边缘、慢慢转两整圈，再把左右扳机各按到底两次，最后点「完成」。\n手柄需连着电脑、飞智空间站不要同时在操作。')) return
    setBusy(true); setMsg('')
    try { setSt(await api.expDiag('calib_begin')) } catch (e) { setMsg(`✗ ${errText(e)}`) } finally { setBusy(false) }
  }
  const end = async () => {
    const low = AXES.filter(([k]) => cover(st?.ext?.[k]) < 70)
    if (low.length && !window.confirm(`${low.map(x => x[1]).join('、')} 的行程覆盖不到 70%，固件可能记下偏小的量程。\n仍要结束校准吗？（建议先继续转圈）`)) return
    setBusy(true)
    try { await api.expDiag('calib_end'); setSt(null); setMsg('✓ 已发送结束。松手放着，看摇杆是否回到正常；不正常就再做一遍。') }
    catch (e) { setMsg(`✗ 结束失败：${errText(e)}（手柄可能还在校准态，请重试，或拔插 USB / 关机重启手柄）`) }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-2 border-t border-border-soft pt-3 text-[12px] text-text-mid">
      <p className="text-[11px] leading-relaxed text-text-low">
        摇杆变得<b>超级灵敏</b>（不推也乱飘、稍有震动就满偏），重置、空间站都救不回的：多半是旧版测试区「ADC 校准」把摇杆量程写歪了。
        先点①（补发校准「结束」、开回自动校准——旧面板能做的操作全部撤销），不行再点②重新校准一遍。这个流程是按推断做的，没在真机上验证过，不行请用手柄自带校准（见下）。
      </p>
      {!running && (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn !py-1 !text-[12px]" disabled={busy} onClick={undo}>① 撤销体检面板的操作</button>
          <button className="btn !py-1 !text-[12px]" disabled={busy} onClick={begin}>② 重新校准摇杆</button>
        </div>
      )}
      {running && (
        <div className="space-y-1.5 rounded-md border border-accent/40 bg-accent/10 p-2">
          <div className="text-[12px] text-accent">
            校准中（{st.elapsed}s / 最长 {st.max_sec}s）：两个摇杆推到最边缘，慢慢转两整圈；左右扳机各按到底两次；然后点「完成」。
          </div>
          {st.n === 0 && <div className="text-[11px] text-amber-300">还没收到摇杆数据——手柄可能在校准态不上报，照做动作后直接点「完成」即可。</div>}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            {AXES.map(([k, name]) => (
              <div key={k} className="text-[11px]">
                {name} {st.ext?.[k]?.[1] >= st.ext?.[k]?.[0] ? `${st.ext[k][0]} ~ ${st.ext[k][1]}` : '—'}
                <div className="mt-0.5 h-1.5 rounded bg-black/30">
                  <div className="h-full rounded bg-accent" style={{ width: `${cover(st.ext?.[k])}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-text-low">进度条 = 摇杆行程覆盖，越接近满越好。</div>
          <button className="btn !py-1 !text-[12px]" disabled={busy} onClick={end}>完成</button>
        </div>
      )}
      {msg && <div className="text-[12px] text-accent">{msg}</div>}
      <p className="text-[11px] leading-relaxed text-text-low">
        手柄自带校准（官方固件流程）：同时长按 <b>Select + Start + 方向键上</b>，直到手柄短震并亮红色呼吸灯；
        两个摇杆转两整圈、按两下扳机；再短按一次同样的组合键退出。仍不行：长按 <b>Select + Start + Fn</b> 硬件恢复出厂，重启后再校准一次。
      </p>
    </div>
  )
}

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
      <CalibRescue />
    </div>
  )
}
