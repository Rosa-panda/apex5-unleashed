// #3 曲线编辑器（ADR-029 F2 自 panels.tsx 逐字搬出）
// v0.4.4：旧版预设给后端传了 edge=127，会把摇杆写成「在中心就输出 100%」并存进手柄。
// 本版只开放预设「默认」（= 出厂直线，center/edge 后端归零）；即时/延迟和自定义曲线在真机核实前暂停写入；
// 每次写入前后端自动备份，可在这里撤销；检测到被写坏的曲线给一键恢复。
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../../api'
import { BTN, BTN_ACC, BTN_DANGER, CurveCanvas, Err, NoDev, Row, stickBankProblem, useFlash } from '../ui'

// 本版只开放「默认」（= 出厂直线）；即时/延迟等真机核实后再开放
const STICK_PRESETS: Array<[string, number]> = [
  ['默认', 0],
]

const SIDE_NAME = { left: '左摇杆', right: '右摇杆' } as const

export function StickCfgPanel() {
  const [p, setP] = useState<any>(null)
  const [side, setSide] = useState<'left' | 'right'>('left')
  const [backups, setBackups] = useState<any[]>([])
  const [msg, flash] = useFlash()
  const load = useCallback(() => { api.expProfile().then(setP).catch(e => flash('', e)) }, [flash])
  const loadBackups = useCallback(() => {
    api.expBackups().then((r: any) => setBackups(r.backups || [])).catch(() => setBackups([]))
  }, [])
  useEffect(() => { load(); loadBackups() }, [load, loadBackups])
  if (!p) return <div className="space-y-2"><NoDev /><Err e={msg} /></div>
  const s = p.sticks[side] ?? { type: 0, center: 0, edge: 0, points: [63, 63, 127, 127], bank: [0, 12, 25, 37, 50, 62, 75, 87, 100], is_round: 0 }
  const pt: [[number, number], [number, number]] = [[s.points[0], s.points[1]], [s.points[2], s.points[3]]]
  const t = p.triggers[side] ?? { zero: 0, end: 255 }
  const done = (r: any, ok: string) => { setP(r); flash(ok); loadBackups() }
  const problems = (['left', 'right'] as const)
    .map(x => [x, p.sticks[x] && !p.sticks[x].is_not_stick ? stickBankProblem(p.sticks[x].bank) : null] as const)
    .filter(([, why]) => why)
  const slotBackups = backups.filter(b => b.slot === p.slot)
  const applyPreset = (name: string, type: number) => {
    if (!window.confirm(`把${SIDE_NAME[side]}设成「${name}」曲线？\n会写进手柄并保存，写之前自动备份，可在下方「撤销上次写入」恢复。`)) return
    api.expStick(side, { preset: type })
      .then((r: any) => done(r, `✓ ${SIDE_NAME[side]}已设为「${name}」`)).catch(ex => flash('', ex))
  }
  const resetBoth = () => {
    if (!window.confirm('两侧摇杆恢复出厂直线曲线？\n只动摇杆曲线，键位、宏、灯光不变。写之前自动备份。')) return
    api.expStickReset().then((r: any) => done(r, '✓ 两侧摇杆已恢复出厂直线')).catch(e => flash('', e))
  }
  const restore = (b: any) => {
    if (!window.confirm(`把槽 ${b.slot + 1} 恢复成 ${b.time} 写入前的样子？\n整槽档案（键位/曲线/体感等）都回到那时，当前状态会先备份。`)) return
    api.expRestore(b.name).then((r: any) => done(r, `✓ 已恢复到 ${b.time} 之前`)).catch(e => flash('', e))
  }
  return (
    <div className="space-y-2">
      {problems.length > 0 && (
        <div className="space-y-1 rounded-md border border-red-500/40 bg-red-500/10 p-2 text-[11px] text-red-200">
          {problems.map(([x, why]) => <div key={x}>⚠ {SIDE_NAME[x]}：{why}</div>)}
          <div className="flex items-center gap-2">
            <button className={BTN_DANGER} onClick={resetBoth}>两侧摇杆恢复出厂直线</button>
            <span className="text-[10px] text-red-200/80">旧版本的预设按钮会写出这种曲线，点这里修复</span>
          </div>
        </div>
      )}
      <Row label="侧">
        {(['left', 'right'] as const).map(x => (
          <button key={x} className={side === x ? BTN_ACC : BTN} onClick={() => setSide(x)}>
            {SIDE_NAME[x]}
          </button>
        ))}
        <span className="text-[10px] text-text-low">
          {s.is_not_stick ? '⚠ 此摇杆被映射走（center=127 哨兵）' : `类型 ${s.type}（0默认/1快/2慢/3自定义）`}
        </span>
      </Row>
      <div className="flex gap-3">
        <CurveCanvas center={s.center} edge={s.edge} p1={pt[0]} p2={pt[1]}
          bank={s.bank.map((b: number) => b)} />
        <div className="flex-1 space-y-1 text-[10px] text-text-low">
          <div>死区 {s.center}　边缘收缩 {s.edge}　控制点 P1({pt[0][0]},{pt[0][1]}) P2({pt[1][0]},{pt[1][1]}){s.is_round ? '　圆形化' : ''}</div>
          <div className="text-amber-300">
            即时/延迟预设和自定义曲线（死区/边缘/控制点）本版暂停写入，要等真机核实。需要细调请先用飞智空间站。
          </div>
        </div>
      </div>
      <Row label="预设">
        {STICK_PRESETS.map(([name, type]) => (
          <button key={name} className={BTN} onClick={() => applyPreset(name, type)}>{name}</button>
        ))}
        <button className={BTN} onClick={resetBoth}>两侧恢复出厂直线</button>
      </Row>
      <Row label="撤销">
        <button className={BTN} disabled={!slotBackups.length} onClick={() => slotBackups[0] && restore(slotBackups[0])}>
          {slotBackups.length ? `撤销上次写入（${slotBackups[0].time}）` : '暂无可撤销的写入'}
        </button>
        {slotBackups.length > 1 && (
          <select className="rounded border border-border-soft bg-black/30 px-1 py-0.5 text-[11px]" value=""
            onChange={e => { const b = slotBackups.find(x => x.name === e.target.value); if (b) restore(b) }}>
            <option value="">更早的备份…</option>
            {slotBackups.slice(1).map(b => <option key={b.name} value={b.name}>{b.time}（{b.reason}）</option>)}
          </select>
        )}
      </Row>
      <Row label={`扳机行程 ${t.zero}..${t.end}`}>
        <span className="text-[10px] text-amber-300">只读：扳机行程曲线本版暂停写入（控制点公式待真机核实），需要调请先用飞智空间站</span>
      </Row>
      <Err e={msg} />
    </div>
  )
}
