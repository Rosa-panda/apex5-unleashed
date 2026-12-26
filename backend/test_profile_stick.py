# -*- coding: utf-8 -*-
r"""v0.4.4 摇杆曲线热修单测（纯离线，不碰总线）。

覆盖：
- 出厂档案按新布局解析（core = [type, center, p1x, p1y, p2x, p2y, end]，edge 在 extra[11]）
- 预设「默认」写出的摇杆区与出厂字节逐字相同（救援按钮可放心用）
- 旧版前端 bug（预设带 edge=127）不再生效：center/edge 一律归零
- 旧版写坏的 bank（九点全 150 = 在中心就 100%）被写前检查拦下
- 写前备份 / 列表 / 撤销往返；备份上限
- normalise_for_switch 把被映射走的摇杆回成出厂直线
- 空间站在用手柄时不自动抢回控制

运行：python -m pytest backend/test_profile_stick.py -v
"""
import os
import sys
import time

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "app"))

import profile as P   # noqa: E402  backend/app/profile.py（sys.path 第一位，盖过标准库同名模块）
import engine as E    # noqa: E402

CORE = slice(P.OFF_JOYSTICK_CURVE, P.OFF_JOYSTICK_CURVE + 14)
EXTRA = slice(P.OFF_JOYSTICK_EXTRA, P.OFF_JOYSTICK_EXTRA + 24)
FACTORY_CORE_SIDE = [0, 0, 63, 63, 127, 127, 127]
FACTORY_BANK_RAW = [50, 62, 75, 87, 100, 112, 125, 137, 150]


def _side_extra(blob, sid):
    off = P.OFF_JOYSTICK_EXTRA + sid * 12
    return list(blob[off:off + 12])


def test_module_is_project_profile():
    assert hasattr(P, "parse_profile") and hasattr(P, "validate_blob")


def test_factory_bytes_match_upstream():
    b = P.factory_blob(0)
    for sid in (0, 1):
        off = P.OFF_JOYSTICK_CURVE + sid * 7
        assert list(b[off:off + 7]) == FACTORY_CORE_SIDE
        assert _side_extra(b, sid)[1:10] == FACTORY_BANK_RAW
        assert _side_extra(b, sid)[11] == 0


def test_factory_parse_new_layout():
    st = P.parse_profile(P.factory_blob(0))["sticks"]
    for side in ("left", "right"):
        s = st[side]
        assert s["center"] == 0 and s["edge"] == 0
        assert s["points"] == [63, 63, 127, 127] and s["end"] == 127
        assert s["bank_problem"] is None and not s["is_not_stick"]


def test_preset_default_is_byte_identical_to_factory():
    fac = P.factory_blob(2)
    b = bytearray(fac)
    for side in ("left", "right"):
        P.set_stick(b, side, preset=P.CURVE_DEFAULT)
    assert bytes(b) == bytes(fac)


def test_reset_sticks_repairs_old_bug_blob():
    fac = P.factory_blob(1)
    bad = bytearray(fac)
    # 旧版前端：预设「默认」带 edge=127 → 旧后端把 edge 写进 core[2]、bank 九点全满
    for sid in (0, 1):
        off = P.OFF_JOYSTICK_EXTRA + sid * 12
        bad[off + 1:off + 10] = bytes([150] * 9)
    with pytest.raises(ValueError):
        P.validate_blob(bad)
    assert P.parse_profile(bad)["sticks"]["left"]["bank_problem"]
    P.reset_sticks(bad)
    assert bytes(bad) == bytes(fac)
    P.validate_blob(bad)


def test_preset_ignores_caller_center_edge():
    b = P.factory_blob(0)
    P.set_stick(b, "left", preset=P.CURVE_DEFAULT, center=0, edge=127)
    assert bytes(b) == bytes(P.factory_blob(0))


def test_custom_curve_cross_clamp_and_edge_in_extra():
    b = P.factory_blob(0)
    P.set_stick(b, "right", center=70, edge=60)
    core = list(b[P.OFF_JOYSTICK_CURVE + 7:P.OFF_JOYSTICK_CURVE + 14])
    ex = _side_extra(b, 1)
    assert core[0] == P.CURVE_CUSTOM and core[1] == 70
    assert core[6] == 127                       # 核心块 end 原样保留
    assert ex[11] == 30                         # edge 夹到 100-center，写在 extra[11]
    assert ex[0] == P.CURVE_CUSTOM


def test_bank_problem_rules():
    assert P.stick_bank_problem(FACTORY_BANK_RAW) is None
    assert P.stick_bank_problem([150] * 9)                       # 中心就满输出
    assert P.stick_bank_problem([50, 60, 150, 150, 150, 150, 150, 150, 150])  # 25% 就满
    assert P.stick_bank_problem([50, 70, 60, 80, 90, 100, 110, 120, 130])     # 不单调
    assert P.stick_bank_problem([50, 51, 52, 53, 54, 55, 56, 57, 58])         # 推到底才 8%
    assert P.stick_bank_problem([255] * 9) is None               # 老协议未写档不判


def test_validate_skips_mapped_stick():
    b = P.factory_blob(0)
    b[P.OFF_JOYSTICK_CURVE + 1] = P.CENTER_NOT_A_STICK           # 左摇杆映射成键鼠
    off = P.OFF_JOYSTICK_EXTRA
    b[off + 1:off + 10] = bytes([150] * 9)
    P.validate_blob(b)                                           # 不参与，不拦


def test_normalise_for_switch_restores_mapped_stick():
    b = P.factory_blob(0)
    b[P.OFF_JOYSTICK_CURVE + 1] = P.CENTER_NOT_A_STICK
    P.normalise_for_switch(b)
    assert list(b[P.OFF_JOYSTICK_CURVE:P.OFF_JOYSTICK_CURVE + 7]) == FACTORY_CORE_SIDE
    assert _side_extra(b, 0)[1:10] == FACTORY_BANK_RAW
    P.validate_blob(b)


class FakePad:
    """只够 ProfileService.edit 走完的假手柄（记录写入）。"""
    def __init__(self, blob, active=0):
        self.blob = bytearray(blob)
        self.active = active
        self.written = None

    def read_status(self):
        return {"active": self.active}

    def read_config(self, cfg):
        return bytearray(self.blob)

    def apply(self, cfg):
        pass


def _service(tmp_path, monkeypatch, pad):
    svc = P.ProfileService(backup_dir=str(tmp_path))
    monkeypatch.setattr(P.extkeys, "Pad", lambda: pad)

    def fake_commit(self, _pad, blob, cfg, old_version):
        P.validate_blob(blob)
        pad.blob = bytearray(blob)
        pad.written = bytes(blob)
        return old_version + 1
    monkeypatch.setattr(P.ProfileService, "_commit", fake_commit)
    return svc


def test_edit_backs_up_and_restore_roundtrip(tmp_path, monkeypatch):
    fac = bytes(P.factory_blob(0))
    pad = FakePad(fac)
    svc = _service(tmp_path, monkeypatch, pad)
    svc.edit(lambda b: P.set_title(b, "测试"), cfg_id=0, reason="title")
    assert pad.written != fac
    bk = svc.list_backups(0)
    assert len(bk) == 1 and bk[0]["reason"] == "title" and bk[0]["slot"] == 0
    slot, data = svc.read_backup(bk[0]["name"])
    assert slot == 0 and data == fac
    time.sleep(0.002)
    svc.restore_backup(bk[0]["name"])
    assert pad.written == fac
    assert len(svc.list_backups(0)) == 2
    assert svc.list_backups(0)[0]["reason"] == "restore"
    assert svc.list_backups(1) == []


def test_edit_rejects_bad_bank_and_writes_nothing(tmp_path, monkeypatch):
    pad = FakePad(P.factory_blob(0))
    svc = _service(tmp_path, monkeypatch, pad)

    def bad(b):
        b[P.OFF_JOYSTICK_EXTRA + 1:P.OFF_JOYSTICK_EXTRA + 10] = bytes([150] * 9)
    with pytest.raises(ValueError):
        svc.edit(bad, cfg_id=0)
    assert pad.written is None
    assert svc.list_backups() == []


def test_backup_name_validation(tmp_path):
    svc = P.ProfileService(backup_dir=str(tmp_path))
    for name in ("../x.bin", "slot0_x.bin", "slot9_20260101_000000_000000_edit.bin", ""):
        with pytest.raises(ValueError):
            svc.read_backup(name)


def test_backup_keep_limit(tmp_path):
    svc = P.ProfileService(backup_dir=str(tmp_path))
    blob = bytes(P.factory_blob(0))
    for _ in range(P.BACKUP_KEEP + 5):
        svc._backup(0, blob, "edit")
        time.sleep(0.0015)
    assert len(svc.list_backups()) == P.BACKUP_KEEP


# ---- 空间站在用手柄时不自动抢回 ----

def _eng_external(mild, procs):
    eng = E.Engine(force_mock=True)
    eng.proxy = {"holder": "external", "detail": "飞智空间站", "since": E.now(), "mild": mild}
    eng._procs_found = set(procs)
    eng._last_external = time.monotonic() - E.PROXY_RELEASE_TIMEOUT - 1
    return eng


def test_no_auto_reclaim_while_space_station_busy():
    eng = _eng_external(False, {"飞智空间站"})
    eng.maybe_release_proxy()
    assert eng.proxy["holder"] == "external"
    n = sum(1 for e in eng.events if e.get("kind") == "info")
    eng.maybe_release_proxy()                    # 提示只发一次
    assert sum(1 for e in eng.events if e.get("kind") == "info") == n
    eng.reclaim()                                # 手动夺回照常可用
    assert eng.proxy["holder"] == "self"


def test_auto_reclaim_after_space_station_init():
    eng = _eng_external(True, {"飞智空间站"})    # ADR-023 接入初始化指纹
    eng.maybe_release_proxy()
    assert eng.proxy["holder"] == "self"


def test_auto_reclaim_when_other_tool():
    eng = _eng_external(False, {"Steam"})
    eng.maybe_release_proxy()
    assert eng.proxy["holder"] == "self"
