import { AgentConfig } from '../types/arena';

export function generateKaggleAgentPy(config: AgentConfig): string {
  const agg = config.aggression.toFixed(2);
  const cau = config.caution.toFixed(2);
  const hor = config.predictionHorizon.toFixed(2);
  const lr = config.adaptiveLearningRate.toFixed(2);

  return `"""
Offline Generalist Gaming Agent for Kaggle GGA (gga.protocol).
Generated from PolyPlay 32 config: ${config.name}
- Zero network calls, pure local PIL/NumPy visual perception + brief parser.
- Inspects ToolSpec parameter schemas dynamically to prevent refused actions.
- Supports all 11 gga.protocol tools, 200ms (4-frame) decision cadence,
  obs.last_action refusal recovery, and elapsed_s episode resets.
"""

from __future__ import annotations

import base64
import io
import math
from typing import Any

import numpy as np
from PIL import Image

try:
    from gga.protocol import Action, Observation, ToolSpec
except ModuleNotFoundError:
    import os as _os
    from pathlib import Path as _Path
    import sys as _sys

    for _cand in ("/kaggle/input/generalist-gaming-agent", "/kaggle/input/competitions/generalist-gaming-agent"):
        if _os.path.isdir(_cand) and _cand not in _sys.path:
            _sys.path.insert(0, _cand)
    for _r, _d, _f in _os.walk("/kaggle/input", followlinks=True):
        if "gga" in _d and _r not in _sys.path:
            _sys.path.insert(0, _r)
        if "protocol.py" in _f and _os.path.basename(_r) == "gga":
            _parent = str(_Path(_r).parent)
            if _parent not in _sys.path:
                _sys.path.insert(0, _parent)
    from gga.protocol import Action, Observation, ToolSpec


class Agent:
    def __init__(self) -> None:
        # Tuned hyperparameters exported from PolyPlay 32 Agent Lab
        self.base_aggression = ${agg}
        self.base_caution = ${cau}
        self.base_horizon = ${hor}
        self.adaptive_lr = ${lr}

        self.last_elapsed_s: float | None = None
        self._reset_episode()

    def _reset_episode(self) -> None:
        self.tick = 0
        self.eff_aggression = self.base_aggression
        self.eff_caution = self.base_caution
        self.eff_horizon = self.base_horizon
        self.prev_gray: np.ndarray | None = None
        self.prev_player: tuple[float, float] | None = None
        self.smooth_vel: tuple[float, float] = (0.0, 0.0)
        self.prev_targets: list[tuple[float, float]] = []
        self.prev_hazards: list[tuple[float, float]] = []
        self.last_move_vec: tuple[int, int] = (0, 0)
        self.active_key_down: str | None = None
        self.refused_tools: set[str] = set()
        self.refused_keys: set[str] = set()
        self.stagnant_steps = 0
        self.prev_step_elapsed: float | None = None
        self.last_brief_sig: str | None = None
        self.cached_brief_affordances: dict[str, Any] | None = None

    def _decode_rgb(self, raw_image: Any, target_w: int = 64, target_h: int = 40) -> np.ndarray:
        if raw_image is None:
            return np.zeros((target_h, target_w, 3), dtype=np.float32)
        resampling = getattr(Image, "Resampling", Image).BILINEAR
        if isinstance(raw_image, Image.Image):
            img = raw_image.convert("RGB").resize((target_w, target_h), resampling)
            return np.asarray(img, dtype=np.float32)
        if isinstance(raw_image, memoryview):
            raw_image = bytes(raw_image)
        if isinstance(raw_image, str):
            b64 = raw_image.split(",", 1)[-1]
            raw_image = base64.b64decode(b64)
        if isinstance(raw_image, (bytes, bytearray)):
            img = Image.open(io.BytesIO(raw_image)).convert("RGB").resize((target_w, target_h), resampling)
            return np.asarray(img, dtype=np.float32)
        arr = np.asarray(raw_image, dtype=np.float32)
        if arr.ndim == 3 and arr.shape[2] >= 3:
            pil = Image.fromarray(np.clip(arr[:, :, :3], 0, 255).astype(np.uint8)).resize(
                (target_w, target_h), resampling
            )
            return np.asarray(pil, dtype=np.float32)
        return np.zeros((target_h, target_w, 3), dtype=np.float32)

    def _get_field(self, obj: Any, key: str, default: Any = None) -> Any:
        if obj is None:
            return default
        if isinstance(obj, dict):
            return obj.get(key, default)
        return getattr(obj, key, default)

    def _tool_props(self, tools: list[ToolSpec]) -> tuple[dict[str, set[str]], dict[str, dict[str, tuple[float | None, float | None]]]]:
        schemas: dict[str, set[str]] = {}
        bounds: dict[str, dict[str, tuple[float | None, float | None]]] = {}
        for t in tools:
            name = str(self._get_field(t, "name", "") or "")
            if not name:
                continue
            params = (
                self._get_field(t, "parameters", None)
                or self._get_field(t, "input_schema", None)
                or self._get_field(t, "params_schema", None)
                or self._get_field(t, "json_schema", None)
                or self._get_field(t, "schema", None)
                or {}
            )
            props = self._get_field(params, "properties", {}) or {}
            if isinstance(props, dict):
                schemas[name] = set(props.keys())
                bmap: dict[str, tuple[float | None, float | None]] = {}
                for pk, pspec in props.items():
                    if isinstance(pspec, dict):
                        mn = pspec.get("minimum")
                        mx = pspec.get("maximum")
                        if mn is not None or mx is not None:
                            bmap[pk] = (
                                float(mn) if mn is not None else None,
                                float(mx) if mx is not None else None,
                            )
                bounds[name] = bmap
            else:
                schemas[name] = set()
                bounds[name] = {}
        return schemas, bounds

    def _parse_brief(self, info: Any) -> dict[str, Any]:
        desc = str(self._get_field(info, "description", "") or "")
        ctrls = str(self._get_field(info, "controls", "") or "")
        text = f"{desc} {ctrls}".lower()

        has_arrows = "arrow" in text or "wasd" in text or "d-pad" in text
        move_x = has_arrows or any(k in text for k in ("left", "right", "a/d", "steer", "lane", "horizontal", "move"))
        move_y = has_arrows or any(k in text for k in ("up", "down", "w/s", "vertical", "thrust", "move"))
        jump = any(k in text for k in ("jump", "leap", "hop", "flip"))
        fire = any(k in text for k in ("fire", "shoot", "attack", "laser", "detonate", "blast"))
        mouse_drag = any(k in text for k in ("drag", "swipe", "sling", "pull"))
        mouse_scroll = any(k in text for k in ("scroll", "wheel", "zoom"))
        mouse_move = any(k in text for k in ("hover", "cursor", "mouse", "aim"))
        mouse_click = any(k in text for k in ("click", "tap", "select", "aim", "mouse", "pointer"))
        use_wasd = "wasd" in text and "arrow" not in text

        return {
            "move_x": move_x,
            "move_y": move_y,
            "jump": jump,
            "fire": fire,
            "mouse_drag": mouse_drag,
            "mouse_scroll": mouse_scroll,
            "mouse_move": mouse_move,
            "mouse_click": mouse_click,
            "key_left": "a" if use_wasd else "ArrowLeft",
            "key_right": "d" if use_wasd else "ArrowRight",
            "key_up": "w" if use_wasd else "ArrowUp",
            "key_down": "s" if use_wasd else "ArrowDown",
            "key_primary": "Space" if ("space" in text or jump or fire) else "Enter",
        }

    def _cluster_points(self, coords: np.ndarray, merge_dist: float, limit: int) -> list[tuple[float, float]]:
        out: list[tuple[float, float]] = []
        for y_norm, x_norm in coords:
            if not any(math.hypot(x_norm - ox, y_norm - oy) < merge_dist for ox, oy in out):
                out.append((float(x_norm), float(y_norm)))
                if len(out) >= limit:
                    break
        return out

    def _extract_visual_state(
        self, rgb: np.ndarray, prev_rgb: np.ndarray | None, inv_dt: float
    ) -> tuple[tuple[float, float, float, float], list[tuple[float, float, float, float]], list[tuple[float, float, float, float]]]:
        h, w, _ = rgb.shape
        hud_rows = max(2, int(math.ceil(h * 0.09)))
        play = rgb[hud_rows:, :, :]
        ph, pw, _ = play.shape

        # Corner median background color estimation
        corners = np.array([play[0, 0], play[0, -1], play[-1, 0], play[-1, -1]], dtype=np.float32)
        bg = np.median(corners, axis=0)
        bg_diff = np.sum(np.abs(play - bg), axis=2)

        motion = np.zeros((ph, pw), dtype=np.float32)
        if prev_rgb is not None and prev_rgb.shape == rgb.shape:
            motion = np.sum(np.abs(play - prev_rgb[hud_rows:, :, :]), axis=2)

        r, g, b = play[:, :, 0], play[:, :, 1], play[:, :, 2]

        # Color + contrast segmentation (matches calibrated perceptual thresholds)
        player_mask = ((b > 165) & (r < 145)) | ((b - bg[2] > 50) & (b > r + 30) & (b > g + 10))
        hazard_mask = ((r > 170) & (g < 110) & (b < 115)) | ((r - bg[0] > 55) & (r > g + 72) & (r > b + 48))
        target_mask = (
            ((r > 175) & (g > 130) & (b < 110))
            | ((g > 145) & (r < 100) & (b < 165))
            | ((r - bg[0] > 48) & (g - bg[1] > 38) & (r > b + 28))
            | ((g - bg[1] > 48) & (g > r + 18))
            | ((r > 215) & (g > 215) & (b > 215))
        )

        def to_norm(mask: np.ndarray) -> np.ndarray:
            ys, xs = np.where(mask)
            if len(xs) == 0:
                return np.empty((0, 2), dtype=np.float32)
            yn = (ys + hud_rows + 0.5) / float(h)
            xn = (xs + 0.5) / float(w)
            return np.stack([yn, xn], axis=1)

        motion_pts = self._cluster_points(to_norm(motion > 75), 0.08, 10)
        salient_pts = self._cluster_points(to_norm((bg_diff > 135) & (~player_mask) & (~hazard_mask)), 0.085, 10)

        prior_p = self.prev_player
        p_coords = to_norm(player_mask)
        if len(p_coords) > 0:
            px = float(np.mean(p_coords[:, 1]))
            py = float(np.mean(p_coords[:, 0]))
        elif prior_p is not None:
            px, py = prior_p
            if self.last_move_vec != (0, 0):
                best_corr = 0.0
                for mx, my in motion_pts:
                    dx, dy = mx - px, my - py
                    dist = math.hypot(dx, dy)
                    if 0.005 < dist < 0.14:
                        corr = dx * self.last_move_vec[0] + dy * self.last_move_vec[1]
                        if corr > best_corr:
                            best_corr = corr
                            px, py = mx, my
        elif salient_pts:
            px, py = salient_pts[0]
        else:
            px, py = 0.5, 0.5

        raw_vx = max(-0.45, min(0.45, (px - prior_p[0]) * inv_dt)) if prior_p else 0.0
        raw_vy = max(-0.45, min(0.45, (py - prior_p[1]) * inv_dt)) if prior_p else 0.0
        svx = self.smooth_vel[0] * 0.65 + raw_vx * 0.35
        svy = self.smooth_vel[1] * 0.65 + raw_vy * 0.35
        self.smooth_vel = (svx, svy)
        self.prev_player = (px, py)

        raw_targets = self._cluster_points(to_norm(target_mask & (~player_mask) & (~hazard_mask)), 0.08, 12)
        hazards_xy = self._cluster_points(to_norm(hazard_mask), 0.07, 12)

        def near_player_or_trail(cx: float, cy: float) -> bool:
            if math.hypot(cx - px, cy - py) <= 0.09:
                return True
            if prior_p is not None and math.hypot(cx - prior_p[0], cy - prior_p[1]) <= 0.09:
                return True
            return False

        # Augment sparse color targets with motion & salient clusters outside player/hazard halos
        if len(raw_targets) < 2:
            for mx, my in motion_pts:
                if (
                    not near_player_or_trail(mx, my)
                    and not any(math.hypot(hx - mx, hy - my) < 0.07 for hx, hy in hazards_xy)
                    and not any(math.hypot(tx - mx, ty - my) < 0.08 for tx, ty in raw_targets)
                ):
                    raw_targets.append((mx, my))
                    if len(raw_targets) >= 10:
                        break
        if len(raw_targets) == 0:
            for sx, sy in salient_pts:
                if not near_player_or_trail(sx, sy) and not any(
                    math.hypot(hx - sx, hy - sy) < 0.07 for hx, hy in hazards_xy
                ):
                    raw_targets.append((sx, sy))
                    if len(raw_targets) >= 8:
                        break

        targets_with_vel: list[tuple[float, float, float, float]] = []
        for tx, ty in raw_targets:
            vx, vy = 0.0, 0.0
            for ptx, pty in self.prev_targets:
                if math.hypot(tx - ptx, ty - pty) < 0.09:
                    vx = (tx - ptx) * inv_dt
                    vy = (ty - pty) * inv_dt
                    break
            targets_with_vel.append((tx, ty, vx, vy))

        hazards_with_vel: list[tuple[float, float, float, float]] = []
        for hx, hy in hazards_xy:
            vx, vy = 0.0, 0.0
            for phx, phy in self.prev_hazards:
                if math.hypot(hx - phx, hy - phy) < 0.09:
                    vx = (hx - phx) * inv_dt
                    vy = (hy - phy) * inv_dt
                    break
            hazards_with_vel.append((hx, hy, vx, vy))

        self.prev_targets = [(t[0], t[1]) for t in targets_with_vel]
        self.prev_hazards = [(h[0], h[1]) for h in hazards_with_vel]
        return (px, py, svx, svy), targets_with_vel, hazards_with_vel

    def _safe_action(
        self,
        tool: str,
        params: dict[str, Any],
        schemas: dict[str, set[str]],
        bounds: dict[str, dict[str, tuple[float | None, float | None]]],
    ) -> Action:
        if tool in schemas and tool not in self.refused_tools:
            allowed_keys = schemas[tool]
            filtered = {k: v for k, v in params.items() if k in allowed_keys} if allowed_keys else dict(params)
            bmap = bounds.get(tool, {})
            for k, val in list(filtered.items()):
                if k in bmap and isinstance(val, (int, float)) and not isinstance(val, bool):
                    mn, mx = bmap[k]
                    clamped = float(val)
                    if mn is not None:
                        clamped = max(mn, clamped)
                    if mx is not None:
                        clamped = min(mx, clamped)
                    filtered[k] = int(round(clamped)) if isinstance(val, int) else clamped
            return Action(tool=tool, params=filtered)
        if "skip" in schemas:
            return Action(tool="skip", params={})
        fallback = next(iter(schemas.keys()), "skip")
        return Action(tool=fallback, params={})

    def step(self, obs: Observation, tools: list[ToolSpec]) -> Action:
        try:
            info = self._get_field(obs, "info", {})
            desc = str(self._get_field(info, "description", "") or "")
            ctrls = str(self._get_field(info, "controls", "") or "")
            brief_sig = f"{desc}::{ctrls}"

            elapsed = float(self._get_field(obs, "elapsed_s", 0.0) or 0.0)
            brief_changed = self.last_brief_sig is not None and brief_sig != self.last_brief_sig
            if (
                brief_changed
                or self.last_elapsed_s is None
                or elapsed < self.last_elapsed_s - 0.5
                or (elapsed < 0.25 and self.last_elapsed_s >= 0.25)
            ):
                if self.tick > 0:
                    self._reset_episode()

            dt_s = (elapsed - self.prev_step_elapsed) if self.prev_step_elapsed is not None else 0.2
            dt_s = max(0.05, min(1.0, dt_s)) if dt_s > 0.01 else 0.2
            inv_dt = 1.0 / dt_s

            self.last_brief_sig = brief_sig
            self.last_elapsed_s = elapsed
            self.prev_step_elapsed = elapsed
            self.tick += 1

            schemas, bounds = self._tool_props(tools)
            width = int(self._get_field(info, "width", 640) or 640)
            height = int(self._get_field(info, "height", 400) or 400)

            # Inspect obs.last_action for any protocol refusals (supports dict or object fields)
            last_act = self._get_field(obs, "last_action", None)
            if last_act is not None:
                accepted = self._get_field(last_act, "accepted", True)
                refused_reason = str(self._get_field(last_act, "reason", "") or self._get_field(last_act, "error", "") or "")
                refused_flag = (
                    accepted is False
                    or bool(self._get_field(last_act, "refused", None))
                    or bool(refused_reason)
                    or self._get_field(last_act, "status", "") == "refused"
                )
                if refused_flag:
                    prev_tool = self._get_field(last_act, "tool", None)
                    prev_params = self._get_field(last_act, "params", {}) or {}
                    if isinstance(prev_params, dict) and "key" in prev_params:
                        self.refused_keys.add(str(prev_params["key"]))
                    elif (
                        isinstance(prev_params, dict)
                        and isinstance(prev_params.get("keys"), list)
                        and len(prev_params["keys"]) == 1
                        and "key" in refused_reason.lower()
                    ):
                        self.refused_keys.add(str(prev_params["keys"][0]))
                    elif prev_tool and str(prev_tool) not in ("click", "move", "skip"):
                        self.refused_tools.add(str(prev_tool))

            if self.cached_brief_affordances is None:
                self.cached_brief_affordances = self._parse_brief(info)
            aff = self.cached_brief_affordances

            frames = list(self._get_field(obs, "frames", []) or [])
            history = list(self._get_field(obs, "history", []) or [])
            prev_raw = frames[-2] if len(frames) >= 2 else (history[-1] if len(history) >= 1 else None)
            prev_rgb = self._decode_rgb(prev_raw) if prev_raw is not None else None
            cur_rgb = self._decode_rgb(self._get_field(obs, "image", None))

            if prev_rgb is None and self.prev_gray is not None:
                prev_rgb = self.prev_gray
            self.prev_gray = cur_rgb

            prior_p = self.prev_player
            (px, py, pvx, pvy), targets, hazards = self._extract_visual_state(cur_rgb, prev_rgb, inv_dt)
            if prior_p is not None and math.hypot(px - prior_p[0], py - prior_p[1]) < 0.008:
                self.stagnant_steps += 1
            else:
                self.stagnant_steps = 0

            # Online near-miss caution bump
            for hx, hy, _, _ in hazards:
                if math.hypot(px - hx, py - hy) < 0.08:
                    self.eff_caution = min(1.0, self.eff_caution + 0.025 * self.adaptive_lr)
                    break

            # Choose highest-utility predicted target minus hazard proximity risk
            best_target: tuple[float, float] | None = None
            best_u = -1e9
            intercept_x_only = aff["move_x"] and not aff["move_y"] and not aff["fire"]
            intercept_y_only = aff["move_y"] and not aff["move_x"] and not aff["fire"]
            for idx, (tx, ty, vx, vy) in enumerate(targets):
                if intercept_x_only and vy > 0.04 and py > ty:
                    t_hit = max(0.05, min(1.2, (py - ty) / max(0.05, vy)))
                    ptx = tx + vx * t_hit
                    if ptx < 0.04:
                        ptx = 0.08 - ptx
                    elif ptx > 0.96:
                        ptx = 1.92 - ptx
                    ptx = min(0.96, max(0.04, ptx))
                    pty = py
                elif intercept_y_only and abs(vx) > 0.04 and ((px - tx) * vx > 0):
                    t_hit = max(0.05, min(1.2, abs(px - tx) / max(0.05, abs(vx))))
                    pty = ty + vy * t_hit
                    if pty < 0.08:
                        pty = 0.16 - pty
                    elif pty > 0.96:
                        pty = 1.92 - pty
                    ptx = px
                    pty = min(0.96, max(0.08, pty))
                else:
                    ptx = min(0.96, max(0.04, tx + vx * self.eff_horizon * 0.42))
                    pty = min(0.96, max(0.06, ty + vy * self.eff_horizon * 0.42))
                dist = math.hypot(ptx - px, pty - py)
                risk = sum(
                    max(0.0, 0.14 - math.hypot(ptx - hx, pty - hy)) * 8.0 * self.eff_caution
                    for hx, hy, _, _ in hazards
                )
                rot = 1.4 if (self.stagnant_steps > 8 and idx == self.tick % max(1, len(targets))) else 1.0
                u = (rot * (0.6 + self.eff_aggression)) / (dist + 0.08) - risk
                if u > best_u:
                    best_u = u
                    best_target = (ptx, pty)

            # Pointer / drag / move games (when pointer-only OR keyboard unavailable)
            kb_available = any(
                k in schemas and k not in self.refused_tools
                for k in ("hold_keys", "sequence", "press_key", "key_down")
            )
            if (
                aff["mouse_drag"]
                and "drag" in schemas
                and "drag" not in self.refused_tools
                and best_target is not None
                and not aff["move_x"]
            ):
                sx = max(1, min(width - 2, int(round(px * width))))
                sy = max(1, min(height - 2, int(round(py * height))))
                ex = max(1, min(width - 2, int(round(best_target[0] * width))))
                ey = max(1, min(height - 2, int(round(best_target[1] * height))))
                drag_params = {
                    "x": sx, "y": sy, "to_x": ex, "to_y": ey,
                    "start_x": sx, "start_y": sy, "end_x": ex, "end_y": ey,
                    "x1": sx, "y1": sy, "x2": ex, "y2": ey,
                }
                if schemas["drag"]:
                    return self._safe_action("drag", drag_params, schemas, bounds)
                return self._safe_action("drag", {"start_x": sx, "start_y": sy, "end_x": ex, "end_y": ey}, schemas, bounds)

            use_click = (
                "click" in schemas
                and "click" not in self.refused_tools
                and (aff["mouse_click"] or not kb_available)
                and (not aff["move_x"] and not aff["move_y"] or not kb_available)
            )
            if use_click:
                tx, ty = best_target if best_target is not None else (
                    0.2 + (((self.tick * 5) % 6 + 1) / 7.0) * 0.6,
                    0.25 + (((self.tick // 3) % 4 + 1) / 5.0) * 0.55,
                )
                cx = max(0, min(width - 1, int(round(tx * width))))
                cy = max(0, min(height - 1, int(round(ty * height))))
                return self._safe_action("click", {"x": cx, "y": cy, "button": "left"}, schemas, bounds)

            if aff["mouse_scroll"] and "scroll" in schemas and "scroll" not in self.refused_tools and not kb_available:
                cx = max(0, min(width - 1, int(round((best_target[0] if best_target else 0.5) * width))))
                cy = max(0, min(height - 1, int(round((best_target[1] if best_target else 0.5) * height))))
                dy_scroll = 120 if (self.tick % 2 == 0) else -120
                return self._safe_action("scroll", {"x": cx, "y": cy, "delta_x": 0, "delta_y": dy_scroll}, schemas, bounds)

            if aff["mouse_move"] and "move" in schemas and "move" not in self.refused_tools and best_target is not None and not kb_available:
                cx = max(0, min(width - 1, int(round(best_target[0] * width))))
                cy = max(0, min(height - 1, int(round(best_target[1] * height))))
                return self._safe_action("move", {"x": cx, "y": cy}, schemas, bounds)

            # 9-heading TTC keyboard selection with moving hazard & trail awareness
            dirs = (-1, 0, 1)
            best_dx, best_dy = 0, 0
            best_score = -1e9
            speed = math.hypot(pvx, pvy)
            des_x = (best_target[0] - px - pvx * 0.25) if best_target else 0.0
            des_y = (best_target[1] - py - pvy * 0.25) if best_target else 0.0
            dmag = math.hypot(des_x, des_y) or 1.0
            ux, uy = (des_x / dmag, des_y / dmag) if best_target else (0.0, 0.0)

            move_x = aff["move_x"] or self.stagnant_steps > 6
            move_y = aff["move_y"] or self.stagnant_steps > 6
            has_trail_risk = speed > 0.14 and any(
                abs(hvx) < 0.01 and abs(hvy) < 0.01 and math.hypot(hx - px, hy - py) < 0.105
                for hx, hy, hvx, hvy in hazards
            )

            for cdx in (dirs if move_x else (0,)):
                for cdy in (dirs if move_y else (0,)):
                    if has_trail_risk:
                        if abs(cdx) + abs(cdy) != 1:
                            continue
                        if cdx * pvx + cdy * pvy < -0.04:
                            continue

                    step_mag = math.hypot(cdx, cdy) or 1.0
                    nx, ny = cdx / step_mag, cdy / step_mag
                    score = (nx * ux + ny * uy) * (1.0 + self.eff_aggression * 0.65)
                    for t_look in (0.10, 0.22, 0.35):
                        sx = px + nx * 0.28 * t_look
                        sy = py + ny * 0.28 * t_look
                        if sx < 0.04 or sx > 0.96 or sy < 0.08 or sy > 0.96:
                            score -= (6.5 if has_trail_risk else 2.5) / (t_look + 0.1)
                        for hx, hy, hvx, hvy in hazards:
                            if has_trail_risk and (hx - px) * cdx + (hy - py) * cdy <= 0:
                                continue
                            phx = hx + hvx * t_look
                            phy = hy + hvy * t_look
                            hd = math.hypot(sx - phx, sy - phy)
                            safe = 0.095 + 0.055 * self.eff_caution
                            if hd < safe:
                                score -= ((safe - hd) / safe) * (4.5 + 3.5 * self.eff_caution) / (t_look + 0.1)
                    if score > best_score:
                        best_score = score
                        best_dx, best_dy = cdx, cdy

            self.last_move_vec = (best_dx, best_dy)

            keys: list[str] = []
            if best_dx < 0 and aff["key_left"] not in self.refused_keys:
                keys.append(aff["key_left"])
            elif best_dx > 0 and aff["key_right"] not in self.refused_keys:
                keys.append(aff["key_right"])
            if best_dy < 0 and aff["key_up"] not in self.refused_keys:
                keys.append(aff["key_up"])
            elif best_dy > 0 and aff["key_down"] not in self.refused_keys:
                keys.append(aff["key_down"])

            needs_primary = False
            if aff["jump"]:
                needs_primary = any(0.01 < hx - px < 0.19 and abs(hy - py) < 0.12 for hx, hy, _, _ in hazards)
            elif aff["fire"] and best_target is not None:
                needs_primary = abs(best_target[0] - px) < 0.16 or abs(best_target[1] - py) < 0.16
            elif self.stagnant_steps > 10 and self.tick % 3 == 0:
                needs_primary = True

            if needs_primary and aff["key_primary"] not in self.refused_keys:
                keys.append(aff["key_primary"])

            # Slight >200ms hold duration avoids micro-gaps between 200ms GGA decision frames
            if len(keys) >= 1 and "hold_keys" in schemas and "hold_keys" not in self.refused_tools:
                hk_params: dict[str, Any] = {"keys": keys}
                if not schemas["hold_keys"] or "duration_ms" in schemas["hold_keys"]:
                    hk_params["duration_ms"] = 240
                elif "duration" in schemas["hold_keys"]:
                    hk_params["duration"] = 240
                elif "ms" in schemas["hold_keys"]:
                    hk_params["ms"] = 240
                return self._safe_action("hold_keys", hk_params, schemas, bounds)
            if len(keys) >= 1 and "sequence" in schemas and "sequence" not in self.refused_tools:
                steps = [{"tool": "hold_keys", "params": {"keys": keys, "duration_ms": 220}}]
                return self._safe_action("sequence", {"steps": steps}, schemas, bounds)
            if len(keys) >= 1 and "press_key" in schemas and "press_key" not in self.refused_tools:
                return self._safe_action("press_key", {"key": keys[0]}, schemas, bounds)
            if len(keys) >= 1 and "key_down" in schemas and "key_down" not in self.refused_tools:
                if self.active_key_down and self.active_key_down != keys[0] and "key_up" in schemas:
                    old_k = self.active_key_down
                    self.active_key_down = None
                    return self._safe_action("key_up", {"key": old_k}, schemas, bounds)
                self.active_key_down = keys[0]
                return self._safe_action("key_down", {"key": keys[0]}, schemas, bounds)
            if self.active_key_down and "key_up" in schemas and "key_up" not in self.refused_tools:
                old_k = self.active_key_down
                self.active_key_down = None
                return self._safe_action("key_up", {"key": old_k}, schemas, bounds)

            return self._safe_action("skip", {}, schemas, bounds)
        except Exception:
            return Action(tool="skip", params={})
`;
}

export function downloadKaggleAgentPy(config: AgentConfig): void {
  const code = generateKaggleAgentPy(config);
  const blob = new Blob([code], { type: 'text/x-python' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'agent.py';
  a.click();
  URL.revokeObjectURL(url);
}

export function generateKaggleNotebookIpynb(config: AgentConfig): string {
  const agentPy = generateKaggleAgentPy(config);
  const cell1Lines = ['%%writefile /kaggle/working/agent.py\n', ...agentPy.split('\n').map((l, i, arr) => (i < arr.length - 1 ? `${l}\n` : l))];
  const cell2Lines = [
    'import os\n',
    'from pathlib import Path\n',
    'import sys\n',
    '\n',
    'if Path("/kaggle/working").exists():\n',
    '    os.chdir("/kaggle/working")\n',
    '    if "/kaggle/working" not in sys.path:\n',
    '        sys.path.insert(0, "/kaggle/working")\n',
    '\n',
    '_candidates = [\n',
    '    "/kaggle/input/generalist-gaming-agent",\n',
    '    "/kaggle/input/competitions/generalist-gaming-agent",\n',
    ']\n',
    'for _r, _d, _f in os.walk("/kaggle/input", followlinks=True):\n',
    '    if "kaggle_evaluation" in _d or "gga" in _d:\n',
    '        _candidates.append(_r)\n',
    '    if "gga_inference_server.py" in _f and len(Path(_r).parents) >= 2:\n',
    '        _candidates.append(str(Path(_r).parents[1]))\n',
    '    if "protocol.py" in _f and os.path.basename(_r) == "gga":\n',
    '        _candidates.append(str(Path(_r).parent))\n',
    '    for _fn in _f:\n',
    '        if _fn.endswith(".whl") and ("gga" in _fn or "kaggle_evaluation" in _fn):\n',
    '            _candidates.append(os.path.join(_r, _fn))\n',
    '\n',
    'for _c in _candidates:\n',
    '    if os.path.exists(_c) and _c not in sys.path:\n',
    '        sys.path.insert(0, _c)\n',
    '\n',
    'try:\n',
    '    from kaggle_evaluation.gga.gga_inference_server import GGAInferenceServer\n',
    'except ModuleNotFoundError as _exc:\n',
    '    _tree = []\n',
    '    for _r, _d, _f in os.walk("/kaggle/input", followlinks=True):\n',
    '        _tree.append(f"{_r}: dirs={_d[:6]} files={_f[:6]}")\n',
    '        if len(_tree) >= 12:\n',
    '            break\n',
    '    raise RuntimeError(f"Could not locate kaggle_evaluation ({_exc}). /kaggle/input={_tree}") from _exc\n',
    '\n',
    'server = GGAInferenceServer()\n',
    'server.run()',
  ];

  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: {
        display_name: 'Python 3',
        language: 'python',
        name: 'python3',
      },
      language_info: {
        name: 'python',
        version: '3.11.0',
      },
    },
    cells: [
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: cell1Lines,
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: cell2Lines,
      },
    ],
  };

  return JSON.stringify(notebook, null, 2);
}

export function downloadKaggleNotebookIpynb(config: AgentConfig): void {
  const ipynb = generateKaggleNotebookIpynb(config);
  const blob = new Blob([ipynb], { type: 'application/x-ipynb+json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'gga-submission.ipynb';
  a.click();
  URL.revokeObjectURL(url);
}

