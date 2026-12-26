// 设置页（2026-09-20 重构）：真设置，不只说明文字——
// 联动行为开关 / 开机自启 / 封面缓存管理 / 数据目录 / 关于与安全机制。
import { useCallback, useEffect, useState } from 'react'
import {
  FolderOpen, Gamepad2, HardDrive, Info, Power, ShieldCheck, ToggleLeft, Vibrate, Zap,
} from 'lucide-react'
import { api } from '../api'
import type { VibFixStatus } from '../api'
import StickRescue from '../components/StickRescue'
import { setExpLabVisible, useExpLabVisible } from '../explabPref'

function Toggle({ on, onChange, label, desc }: {
  on: boolean
  onChange: (v: boolean) => void
  label: string
  desc: string
}) {
  return (
    <div className="flex w-full items-start gap-3 rounded-xl border border-border-soft/80 bg-inset p-3 transition-colors hover:border-line-strong">
      <label className="switch mt-0.5">
        <input type="checkbox" checked={on} aria-label={label} onChange={e => onChange(e.target.checked)} />
        <span className="switch-track" />
      </label>
      <span className="min-w-0">
        <span className={`block text-[13px] ${on ? 'text-text-hi' : 'text-text-mid'}`}>{label}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-text-low">{desc}</span>
      </span>
    </div>
  )
}

export default function Settings() {
  const [autoswitch, setAutoswitch] = useState(true)
  const [universalVib, setUniversalVib] = useState(false)
  const [feedback, setFeedback] = useState(true)
  const [autostart, setAutostart] = useState(false)
  const [cache, setCache] = useState<{ count: number; bytes: number } | null>(null)
  const [vibfix, setVibfix] = useState<VibFixStatus | null>(null)
  const [msg, setMsg] = useState('')
  const showLab = useExpLabVisible()

  const load = useCallback(() => {
    api.games().then(g => {
      setAutoswitch(g.autoswitch)
      setUniversalVib(g.universal_vib)
      setFeedback(g.feedback ?? true)
    }).catch(() => {})
    api.autostart().then(r => setAutostart(r.enabled)).catch(() => {})
    api.imgCacheStatus().then(r => setCache({ count: r.count, bytes: r.bytes })).catch(() => {})
    api.vibfix().then(setVibfix).catch(() => setVibfix(null))
  }, [])
  useEffect(() => { load() }, [load])

  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3500) }

  const fmtBytes = (b: number) =>
    b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* ---------- 联动行为 ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <Zap size={14} className="text-accent" /> 联动行为
          <span className="text-text-low">· 与游戏库工具条同源，两边改哪边都算数</span>
        </div>
        <div className="space-y-2">
          <Toggle on={autoswitch} label="切到游戏自动套用"
            desc="前台检测到已收录的游戏时，自动应用它的适配/预设；关掉后一切只手动。"
            onChange={v => { setAutoswitch(v); api.setAutoswitch(v).then(() => flash('✓ 已保存')).catch(() => flash('✗ 保存失败')) }} />
          <Toggle on={universalVib} label="通用震动联动"
            desc="没有专属适配的游戏也把游戏震动转到扳机上（设备端固件路由，全局生效）。"
            onChange={v => { setUniversalVib(v); api.setUniversalVib(v).then(() => flash('✓ 已保存')).catch(() => flash('✗ 保存失败')) }} />
          <Toggle on={feedback} label="适配生效时手柄震动一下"
            desc="全屏游戏里看不到界面提示：进入有适配的游戏、Mod 启动、离开游戏时，手柄短震一下作确认；同一个提示 20 秒内只震一次。"
            onChange={v => { setFeedback(v); api.setFeedback(v).then(() => flash('✓ 已保存')).catch(() => flash('✗ 保存失败')) }} />
        </div>
        <div className="mt-2 text-[11px] text-text-low">
          两个开关都会记住（重启不丢）；适配优先级：官方适配 &gt; 通用联动 &gt; 标准模式。
        </div>
      </div>

      {/* ---------- 摇杆救援（v0.4.4） ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <Gamepad2 size={14} className="text-accent" /> 摇杆漂移 / 推满不回中
        </div>
        <StickRescue />
      </div>

      {/* ---------- 测试区开关（v0.4.4 默认隐藏） ---------- */}
      <div className="card p-5">
        <div className="space-y-2">
          <Toggle on={showLab} label="显示测试区"
            desc="测试区是还没在真机上验证完的实验功能，有些会改写手柄里存的配置。默认隐藏，确实需要再打开。"
            onChange={v => {
              if (v && !window.confirm('测试区里的功能还没在真机上验证完，可能改写手柄里的配置。确定显示？')) return
              setExpLabVisible(v); flash(v ? '✓ 测试区已显示' : '✓ 测试区已隐藏')
            }} />
        </div>
      </div>

      {/* ---------- 游戏震动修复（检测驱动：没装/已禁用就无事发生） ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <Vibrate size={14} className="text-accent" /> 游戏震动修复
          <span className="text-text-low">· 检测到干扰源才会出手</span>
        </div>
        {!vibfix && <div className="text-[12px] text-text-low">检测中…</div>}
        {vibfix?.state === 'absent' && (
          <div className="text-[12px] text-text-low">
            未检测到飞智空间站虚拟手柄，无干扰，无需处理。
          </div>
        )}
        {vibfix?.state === 'enabled' && (
          <div className="space-y-2">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[12px] leading-relaxed text-amber-200">
              检测到 <b>飞智空间站虚拟手柄</b> 正在占用 XInput 0 号槽——原神这类只给 0
              号槽发震动的游戏，震动会全被它吞掉（能玩、不震）。
              修复 = 禁用该虚拟设备（飞智自家的，不碰别的硬件），真手柄独占震动。
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn !py-1 text-[12px]"
                onClick={() => api.vibfixSet(false, 'temporary')
                  .then(() => { flash('✓ 已授权，正在生效…'); setTimeout(load, 1500) })
                  .catch(e => flash(`✗ ${e.message}`))}>
                临时修复（推荐）
              </button>
              <button className="btn !py-1 text-[12px]"
                onClick={() => api.vibfixSet(false, 'permanent')
                  .then(() => { flash('✓ 已授权，正在生效…'); setTimeout(load, 1500) })
                  .catch(e => flash(`✗ ${e.message}`))}>
                永久修复
              </button>
            </div>
            <div className="text-[11px] leading-relaxed text-text-low">
              临时修复：只在本软件运行期间生效，<b>退出后系统自动还原</b>，崩溃/重启也不留残留（启动会自愈）。
              永久修复：重启也保持禁用，但这里永远显示状态，随时一键恢复。
            </div>
          </div>
        )}
        {vibfix?.state === 'disabled' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl border border-border-soft/80 bg-inset p-3 text-[12px] text-text-mid">
              <span className="status-dot bg-ok" />
              <span>
                {vibfix.ledger.mode === 'permanent'
                  ? <>虚拟手柄已<b className="text-text-hi">永久禁用</b>（{vibfix.ledger.since} 由本软件执行），随时可恢复</>
                  : <>震动修复生效中：虚拟手柄已临时禁用，真手柄独占震动，<b className="text-text-hi">本软件退出后自动还原</b></>}
              </span>
            </div>
            <button className="btn !py-1 text-[12px]"
              onClick={() => api.vibfixSet(true)
                .then(() => { flash('✓ 已授权，正在恢复…'); setTimeout(load, 1500) })
                .catch(e => flash(`✗ ${e.message}`))}>
              恢复虚拟手柄（要用空间站键鼠映射时）
            </button>
          </div>
        )}
        {(vibfix?.state === 'enabled' || vibfix?.state === 'disabled') && (
          <div className="mt-2 space-y-2">
            <Toggle on={vibfix.auto} label="自动修复（临时）"
              desc="默认关闭。开启后：打开软件、进入有适配的游戏时发现虚拟手柄抢 0 号槽，就弹系统授权框做临时修复（软件退出自动还原）。不开也行：检测到占用时，页面顶部会有提示和一键修复。"
              onChange={v => api.vibfixAuto(v)
                .then(() => { flash('✓ 已保存'); load() })
                .catch(() => flash('✗ 保存失败'))} />
            <div className="text-[11px] leading-relaxed text-text-low" title="每次出手都记录在数据文件夹的修复账本里（时间/方向/模式留痕）；修复与恢复都要过一次 Windows 授权弹窗，软件不会静默改驱动。">
              每次出手都留痕可查（见数据文件夹账本）；修复与恢复需要你点一次 Windows 授权，软件绝不静默改动 · 悬停查看详情
            </div>
          </div>
        )}
      </div>

      {/* ---------- 应用与系统 ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <Power size={14} className="text-accent" /> 应用与系统
        </div>
        <div className="space-y-2">
          <Toggle on={autostart} label="开机自动启动"
            desc="开机后在托盘待命，不弹窗；写入当前用户的启动项（不需要管理员）。"
            onChange={v => api.setAutostart(v)
              .then(() => { setAutostart(v); flash(v ? '✓ 已开启开机自启' : '✓ 已关闭开机自启') })
              .catch(() => flash('✗ 写入失败'))} />
        </div>
        <div className="mt-2 text-[11px] text-text-low">
          窗口 X = 最小化到托盘（后台继续联动），真退出在角标菜单「退出」。
        </div>
      </div>

      {/* ---------- 数据与缓存 ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <HardDrive size={14} className="text-accent" /> 数据与缓存
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-border-soft bg-[#0d0d14] px-3 py-1.5 text-[12px] text-text-mid">
            封面图缓存：{cache ? `${cache.count} 张 · ${fmtBytes(cache.bytes)}` : '统计中…'}
          </span>
          <button className="btn !py-1 text-[12px]" disabled={!cache || cache.count === 0}
            onClick={() => api.imgCacheClear()
              .then(r => { flash(`✓ 已清除，释放 ${fmtBytes(r.freed_bytes)}`); load() })
              .catch(() => flash('✗ 清除失败'))}
            title="删除已下载的封面图；清掉后后台会按需重新下载，网络不好时游戏库会暂时没图">
            清除封面缓存
          </button>
          <button className="btn !py-1 text-[12px]" onClick={() => api.openDataFolder()
            .then(() => flash('✓ 已在资源管理器打开')).catch(() => flash('✗ 打开失败'))}>
            <FolderOpen size={12} /> 打开数据文件夹
          </button>
        </div>
        <div className="mt-2 text-[11px] text-text-low">
          游戏档案/预设/灯表备份都在 <code className="text-text-mid">%APPDATA%\Apex5Unleashed</code>，备份这个文件夹即备份你的全部数据。
        </div>
      </div>

      {/* ---------- 关于 ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <Info size={14} className="text-accent" /> 关于
        </div>
        <div className="space-y-1.5 text-[13px]">
          <Row k="产品" v="Apex5 Unleashed v0.1" />
          <Row k="协议" v="飞智 Apex 5 私有 HID（VID 37D7 / PID 2501 / usage FFA0）· 实机逆向验证" />
          <Row k="许可证" v="GPLv3（开源）" />
          <Row k="作者" v="laisn + Claude Code 全自动流水线" />
        </div>
      </div>

      {/* ---------- 安全机制 ---------- */}
      <div className="card p-5">
        <div className="mb-3 flex items-center gap-2 text-[12px] text-text-mid">
          <ShieldCheck size={14} className="text-accent" /> 安全机制（自动生效，无需配置）
        </div>
        <div className="space-y-2 text-[12px] leading-relaxed text-text-mid">
          <p>· <b className="text-text-hi">锁存账本</b>：所有下发先记账，状态面板所见即手柄真实状态。</p>
          <p>· <b className="text-text-hi">启动卫生检查</b>：每次手柄连接先无条件复位，清除上次强杀残留的马达/扳机效果。</p>
          <p>· <b className="text-text-hi">代理权检测</b>：总线上出现非本软件命令即为铁证（本进程三条写路径均登记宽限账本，自己人不误报），结合进程扫描（飞智空间站 / Steam / DualSenseX）归因提示。</p>
          <p>· <b className="text-text-hi">预设事务</b>：应用失败自动回滚到 Normal 基线，不留半套效果。</p>
          <p>· <b className="text-text-hi">单 HID 线程</b>：读写集中一个工作线程，流式与队列命令共用写锁防帧交错。</p>
        </div>
      </div>

      <div
        className="flex cursor-help items-center gap-2 text-[11px] text-text-low"
        title="路线图：统一游戏配置格式、社区预设分享。DS 虚拟手柄桥接方案已废弃。"
      >
        <Gamepad2 size={12} /> <ToggleLeft size={12} /> 路线图与已废弃功能 · 悬停查看
        {msg && <span className="ml-auto text-[12px] text-accent">{msg}</span>}
      </div>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-4">
      <span className="w-16 shrink-0 text-text-low">{k}</span>
      <span>{v}</span>
    </div>
  )
}
