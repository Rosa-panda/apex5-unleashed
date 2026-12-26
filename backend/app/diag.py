# 摇杆诊断（ADR-027，体验区 #9）：0xEF 运动分发采样 + ADC 校准 + 自动校准开关。
# cmd240 ADC 校准（RESEARCH §C：payload [1]=开始 [2]=结束）细节真机未验，UI 标注。
import threading
import time

import protocol


class StickSampler:
    """订阅运动分发，环形缓冲摇杆原始值。start(seconds) 后的样本才算数。"""

    MAX = 60 * 400                       # ~1 分钟 @370Hz 上限

    def __init__(self):
        self.samples = []
        self.since = None                # 开始采样的 monotonic 时刻；None = 不采

    def on_motion(self, m):
        if self.since is None:
            return
        self.samples.append((m["t"], m["lx"], m["ly"], m["rx"], m["ry"]))
        if len(self.samples) > self.MAX:
            self.samples = self.samples[-self.MAX // 2:]

    def start(self, seconds):
        self.since = time.monotonic()
        self.until = self.since + seconds
        self.samples = []
        return {"ok": True, "seconds": seconds}

    def data(self):
        """返回采样统计 + 降采样散点（前端画图用）。"""
        if self.since is None:
            return {"running": False}
        running = time.monotonic() < self.until
        s = self.samples
        out = {"running": running, "n": len(s)}
        if s:
            for name, ix, iy in (("left", 1, 2), ("right", 3, 4)):
                xs, ys = [p[ix] for p in s], [p[iy] for p in s]
                out[name] = {"min_x": min(xs), "max_x": max(xs),
                             "min_y": min(ys), "max_y": max(ys),
                             "center_x": sum(xs) / len(xs), "center_y": sum(ys) / len(ys)}
            step = max(1, len(s) // 1200)
            out["points"] = [[p[1], p[2], p[3], p[4]] for p in s[::step]]
            span = s[-1][0] - s[0][0]
            out["rate_hz"] = round(len(s) / span, 1) if span > 0 else None
        if not running:
            self.since = None
        return out


class Diagnostics:
    CALIB_MAX_SEC = 90          # 校准窗口兜底：用户忘了点「完成」/ 关了窗口，到点自动发结束

    def __init__(self, engine):
        self.engine = engine
        self.sampler = StickSampler()
        self.raw = None                  # RawStreamHub（appctx 接线），校准期间占流
        self._calib = None               # 校准进行中：{"since", "n", "ext", "last"}
        self._calib_timer = None

    def on_motion(self, m):
        self.sampler.on_motion(m)
        c = self._calib
        if c:
            c["n"] += 1
            for k in ("lx", "ly", "rx", "ry"):
                v = m[k]
                lo, hi = c["ext"][k]
                c["ext"][k] = [min(lo, v), max(hi, v)]
                c["last"][k] = v

    def sample(self, seconds):
        if not self.engine.online:
            raise RuntimeError("设备不在线")
        return self.sampler.start(seconds)

    ADC_CALIB_ENABLED = False      # v0.4.4 下架测试区里的裸按钮；校准只走下面的救援流程

    def adc_calib(self, stage):
        """cmd240：stage 'start'|'stop'（裸报文，测试区按钮已下架）。"""
        if not self.ADC_CALIB_ENABLED:
            raise RuntimeError("测试区 ADC 校准按钮已下架，请用「设置 → 摇杆救援」里的校准流程")
        if not self.engine.online:
            raise RuntimeError("设备不在线")
        payload = bytes([1 if stage == "start" else 2])
        self.engine.send_checked(protocol.build_crc(240, payload), 240, source="diag")
        return {"ok": True, "stage": stage}

    # ---- 摇杆校准救援（设置页）：给被旧版 ADC 校准按钮写歪量程的手柄重新校准 ----
    # 旧按钮提示「松开摇杆别碰」，若固件靠「开始→结束」之间摇杆扫过的行程记量程，
    # 松手不动会记成零量程 → 摇杆超灵敏（推断，未经真机验证）。这里的流程相反：
    # 开始后让用户把两个摇杆推到边缘转圈、扳机按到底，再发结束；窗口有超时兜底。
    def calib_begin(self):
        if not self.engine.online:
            raise RuntimeError("设备不在线")
        if self._calib:
            raise RuntimeError("校准已在进行中")
        self.engine.send_checked(protocol.build_crc(240, bytes([1])), 240, source="calib")
        self._calib = {"since": time.monotonic(), "n": 0,
                       "ext": {k: [32767, -32768] for k in ("lx", "ly", "rx", "ry")},
                       "last": {k: 0 for k in ("lx", "ly", "rx", "ry")}}
        if self.raw:
            self.raw.demands["calib"] = True
            try:
                self.raw.eval("calib")
            except Exception:
                pass
        self._calib_timer = threading.Timer(self.CALIB_MAX_SEC, self._auto_end)
        self._calib_timer.daemon = True
        self._calib_timer.start()
        return self.calib_status()

    def _auto_end(self):
        try:
            self.calib_end()
        except Exception:
            pass

    def calib_end(self):
        """发结束。发送失败保留状态（手柄可能还在校准态），可重试，超时兜底会再试一次。"""
        if not self._calib:
            return {"running": False}
        self.engine.send_checked(protocol.build_crc(240, bytes([2])), 240, source="calib")
        res = self.calib_status()
        self._calib_clear()
        res["running"] = False
        res["finished"] = True
        return res

    def _calib_clear(self):
        self._calib = None
        if self._calib_timer:
            self._calib_timer.cancel()
            self._calib_timer = None
        if self.raw:
            self.raw.demands["calib"] = False
            try:
                self.raw.eval("calib")
            except Exception:
                pass

    def calib_undo(self):
        """撤销旧版「摇杆体检」面板能做的全部操作：补发 ADC 校准「结束」（可能只点了开始、手柄卡在
        校准态）+ 把「摇杆自动校准」开回去（面板上有开/关按钮）。两步独立，各自报结果。"""
        if not self.engine.online:
            raise RuntimeError("设备不在线")
        out = {"stop": "", "autocal": ""}
        try:
            self.engine.send_checked(protocol.build_crc(240, bytes([2])), 240, source="calib")
        except Exception as e:
            out["stop"] = str(e)
        try:
            self.autocal(True)
        except Exception as e:
            out["autocal"] = str(e)
        self._calib_clear()
        return out

    def calib_status(self):
        c = self._calib
        if not c:
            return {"running": False}
        return {"running": True, "elapsed": round(time.monotonic() - c["since"], 1),
                "max_sec": self.CALIB_MAX_SEC, "n": c["n"],
                "ext": {k: list(v) for k, v in c["ext"].items()}, "last": dict(c["last"])}

    def autocal(self, on):
        """自动校准开关 = cmd19 sub6（bit5）。"""
        self.engine.send_checked(
            protocol.build(protocol.CMD_SETTING, bytes([6, 1 if on else 0])),
            protocol.CMD_SETTING, source="diag")
        return {"ok": True, "autocal": on}
