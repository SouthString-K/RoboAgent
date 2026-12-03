#!/usr/bin/env python3
"""Execute one live, local MuJoCo bottle-delivery mission for the web viewer."""

from __future__ import annotations

import argparse
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
import math
import os
from pathlib import Path
import signal
import sys
from threading import Condition, Event, Thread
import time
import traceback

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "Agent_system"
CHECKPOINT = ROOT / "VLA_Manipulation/checkpoints/g1_joint_20261130_step020000_merged/pretrained_model"
OBJECT = "water_bottle_blue"
ROLES = {
    "doctor": ("per_sofa_standing", "医生"),
    "woman": ("per_sofa_seated", "女士"),
}


class MissionCancelled(RuntimeError):
    pass


def atomic_write(path: Path, contents: bytes) -> None:
    temp = path.with_name(path.name + ".tmp")
    temp.write_bytes(contents)
    temp.replace(path)


def write_json(path: Path, data: dict) -> None:
    atomic_write(path, (json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode())


class LiveFrameRenderer:
    """Render only the latest physical pose in a thread-owned MuJoCo context."""

    WIDTH = 800
    HEIGHT = 450
    FPS = 30

    def __init__(self, mj, model, robot_body, recipient, output):
        self.mj = mj
        self.model = model
        self.robot_body = robot_body
        self.recipient = recipient
        self.recipient_body = model.body(ROLES[recipient][0]).id
        self.output = output
        self.condition = Condition()
        self.pending = None
        self.closing = False
        self.frames = 0
        self.skipped = 0
        self.render_ms = None
        self.error = None
        self.timestamps = deque(maxlen=self.FPS)
        self.camera_follow = None
        self.thread = Thread(target=self.run, name="mujoco-live-video", daemon=True)
        self.thread.start()

    def submit(self, data, phase):
        pose = (data.qpos.copy(), data.mocap_pos.copy(), data.mocap_quat.copy(), phase, float(data.time))
        with self.condition:
            if self.error:
                return
            if self.pending is not None:
                if self.pending[3:] == pose[3:]:
                    self.pending = pose
                    return
                self.skipped += 1
            self.pending = pose
            self.condition.notify()

    def statistics(self):
        with self.condition:
            times = self.timestamps
            elapsed = (times[-1] - times[0]) if len(times) > 1 else 0.0
            fps = (len(times) - 1) / elapsed if elapsed > 0 else 0.0
            return {
                "frame": self.frames,
                "video_fps": round(fps, 2),
                "video_target_fps": self.FPS,
                "video_render_ms": self.render_ms,
                "video_skipped_snapshots": self.skipped,
                "video_error": self.error,
            }

    def close(self):
        with self.condition:
            self.closing = True
            self.condition.notify()
        self.thread.join(timeout=5)
        if self.thread.is_alive():
            with self.condition:
                self.error = "仿真画面最后一帧发布超时"
            print(self.error, file=sys.stderr, flush=True)

    def take_pose(self, deadline):
        with self.condition:
            while True:
                if self.pending is None:
                    if self.closing:
                        return None
                    self.condition.wait()
                    continue
                remaining = deadline - time.monotonic()
                if remaining <= 0 or self.closing:
                    pose, self.pending = self.pending, None
                    return pose
                self.condition.wait(remaining)

    def set_camera(self, camera, data, phase):
        robot_xy = data.qpos[:2]
        azimuth, distance, elevation, height = 125, 3.1, -15, .79
        if phase == "carry":
            azimuth, distance = 178, 3.2
        if phase in ("approach_recipient", "handover", "verify", "complete"):
            robot_xy = .60 * robot_xy + .40 * data.xpos[self.recipient_body, :2]
            azimuth, distance = 46, 2.7
        if phase in ("handover", "verify", "complete"):
            azimuth = 242 if self.recipient == "woman" else 276
            distance, elevation = 2.6, -18
            if self.recipient == "doctor":
                height = .90
        rotation = data.xmat[self.robot_body].reshape(3, 3)
        yaw = math.atan2(rotation[1, 0], rotation[0, 0])
        view = (azimuth, distance, elevation, height)
        if self.camera_follow is not None:
            last_xy, last_yaw, last_time, last_view = self.camera_follow
            if view == last_view and data.time >= last_time:
                blend = -math.expm1(-(data.time - last_time) / .12)
                robot_xy = last_xy + blend * (robot_xy - last_xy)
                yaw = last_yaw + blend * math.remainder(yaw - last_yaw, math.tau)
        self.camera_follow = (robot_xy.copy(), yaw, data.time, view)
        camera.azimuth = math.degrees(yaw) + azimuth
        camera.distance, camera.elevation = distance, elevation
        camera.lookat[:] = (*robot_xy, height)

    def run(self):
        try:
            import cv2
            import numpy as np

            data = self.mj.MjData(self.model)
            camera = self.mj.MjvCamera()
            camera.type = self.mj.mjtCamera.mjCAMERA_FREE
            rgb = np.empty((self.HEIGHT, self.WIDTH, 3), dtype=np.uint8)
            bgr = np.empty_like(rgb)
            deadline = 0.0
            with self.mj.Renderer(self.model, height=self.HEIGHT, width=self.WIDTH) as renderer:
                while (pose := self.take_pose(deadline)) is not None:
                    start = time.monotonic()
                    qpos, mocap_pos, mocap_quat, phase, simulation_time = pose
                    data.time = simulation_time
                    data.qpos[:] = qpos
                    data.mocap_pos[:] = mocap_pos
                    data.mocap_quat[:] = mocap_quat
                    self.mj.mj_kinematics(self.model, data)
                    self.mj.mj_comPos(self.model, data)
                    self.mj.mj_camlight(self.model, data)
                    self.set_camera(camera, data, phase)
                    renderer.update_scene(data, camera=camera)
                    renderer.render(out=rgb)
                    cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR, dst=bgr)
                    ok, compressed = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 83])
                    if not ok:
                        raise RuntimeError("无法编码当前仿真画面")
                    atomic_write(self.output, compressed.tobytes())
                    done = time.monotonic()
                    with self.condition:
                        self.frames += 1
                        self.render_ms = round((done - start) * 1000, 2)
                        self.timestamps.append(done)
                    deadline = start + 1 / self.FPS
        except Exception as error:
            with self.condition:
                self.error = str(error)
            traceback.print_exc()


class Publisher:
    STATUS_INTERVAL = .15

    def __init__(self, directory: Path, recipient: str):
        self.directory = directory
        self.recipient = recipient
        self.video = None
        self.last_status = 0.0
        self.start = time.monotonic()
        self.sim = None
        self.rt = None
        self.phase = "initializing"
        self.progress = 0.0
        self.message = "正在初始化仿真与本地控制器"
        self.state = "running"
        self.trace = []
        self.write()

    def write(self):
        now = time.monotonic()
        xy = self.sim.d.qpos[:2].tolist() if self.sim is not None else None
        if xy and (not self.trace or math.dist(self.trace[-1], xy) >= .08):
            self.trace.append([round(v, 3) for v in xy])
        write_json(self.directory / "status.json", {
            "state": self.state, "phase": self.phase, "progress": self.progress,
            "message": self.message, "recipient": self.recipient,
            "sim_time_s": float(self.rt.t) if self.rt else 0,
            "elapsed_s": round(now - self.start, 2),
            "robot_xy": xy, "trace": self.trace,
            **(self.video.statistics() if self.video else {"frame": 0, "video_target_fps": LiveFrameRenderer.FPS}),
        })
        self.last_status = now

    def stage(self, phase, progress, message):
        self.phase, self.progress, self.message = phase, progress, message
        self.capture()
        self.write()
        print(f"{phase}: {message}", flush=True)

    def capture(self):
        if self.video is not None:
            self.video.submit(self.sim.d, self.phase)

    def tick(self):
        self.capture()
        if time.monotonic() - self.last_status >= self.STATUS_INTERVAL:
            self.write()

    def start_video(self, mj):
        self.video = LiveFrameRenderer(mj, self.sim.m, self.sim.pid, self.recipient, self.directory / "frame.jpg")

    def finish_video(self):
        if self.video is not None:
            self.capture()
            self.video.close()


class SmolVLAPreload:
    def __init__(self, directory):
        from middle_execution.manipulation.smolvla_client import SmolVLAClient, SmolVLAClientConfig

        class PreloadedSmolVLAClient(SmolVLAClient):
            def __init__(self, config):
                super().__init__(config)
                self.stop_requested = Event()

            def interrupt_startup(self):
                # start() holds the lock until the child answers a ping.
                # Exit that wait before closing the client normally.
                self.stop_requested.set()
                process = self._proc
                if process is not None:
                    process.terminate()

            def _wait_ready_in_worker(self, timeout_s):
                # The child may have spawned just after cleanup requested a stop.
                if self.stop_requested.is_set():
                    self.interrupt_startup()
                return super()._wait_ready_in_worker(timeout_s)

        self.client = PreloadedSmolVLAClient(SmolVLAClientConfig.from_config(
            checkpoint_dir=CHECKPOINT, log_path=directory / "smolvla.log",
        ))
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="smolvla-preload")
        self.ready = self.pool.submit(self.start)

    def start(self):
        start = time.monotonic()
        self.client.start()
        return round(time.monotonic() - start, 2)

    def release(self):
        if not self.ready.done() and not self.ready.cancel():
            self.client.interrupt_startup()
        self.client.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, exc_traceback):
        try:
            self.release()
        finally:
            self.pool.shutdown(wait=True, cancel_futures=True)


def run_mission(instruction, recipient, pub):
    pub.stage("planning", .02, "上层 Agent 正在解析任务并生成执行队列")
    os.environ.setdefault("MUJOCO_GL", "egl")
    egl = Path("/usr/share/glvnd/egl_vendor.d/10_nvidia.json")
    if egl.is_file():
        os.environ.setdefault("__EGL_VENDOR_LIBRARY_FILENAMES", str(egl))
    sys.path.insert(0, str(PROJECT))
    with SmolVLAPreload(pub.directory) as preload:
        return execute_mission(instruction, recipient, pub, preload)


def execute_mission(instruction, recipient, pub, preload):
    from mission_plan import execute_plan, plan_instruction

    plan = plan_instruction(instruction, recipient)
    write_json(pub.directory / "plan.json", {"source": plan.source, "stages": [stage.skill_name for stage in plan.stages]})

    import mujoco as mj
    import numpy as np
    from scipy.spatial.transform import Rotation
    from common_paths import ensure_paths, load_config

    ensure_paths()
    from a_sim import paths
    from harness_core.blackboard import Blackboard, NavGoal
    from lower_control.loco_runtime import LocoRuntime
    from middle_execution import NavAdapter, NavAdapterConfig, Nav2Config, RLNavConfig, SiteStaticMap
    from middle_execution.manipulation.vla_skill import DESK_CLEAR_Q_L, UPRIGHT_CARRY_Q, VLAGraspSkill
    from sim_env import agent_office_sim as office
    from sl_policy import SuperLocoV3Policy
    from vla_manip.sim.handover_scenes import solve_robot_stance
    from vla_manip.sim.handover_world import HandoverPersonCfg, _add_human_mocap, load_human_manifest
    from vla_manip.expert.expert_controller import RightArmGraspExpert
    from vla_manip.sim.manip_env import HAND_CLOSE, HAND_OPEN, OfficeManipEnv, hand_from_scalar
    from vla_manip.sim.manip_world import LEFT_ARM_LOCK_Q, ManipObjectCfg

    name, role_label = ROLES[recipient]
    other_recipient = "woman" if recipient == "doctor" else "doctor"
    other_name, _ = ROLES[other_recipient]
    manifest = load_human_manifest()
    scene = load_config("semantic_map")
    people = {
        entry["name"]: office.PersonSpec(
            name=entry["name"], xy=entry["pos"][:2], z=entry["pos"][2], yaw=entry["yaw"],
            posture=entry["posture"], character=entry["character"], role=entry["role"],
        )
        for entry in scene["scene_people"]
    }
    selected = people[name]
    woman = people[ROLES["woman"][0]]
    # The original seated skeleton extends its left hand toward the open side
    # of the coffee table. Both runs use identical people and collision meshes.
    asset_dir = ROOT / "nav-showcase" / "humans"
    woman_pose = json.loads((asset_dir / "f_business_02_seated_receive_left.json").read_text())
    woman_pose["obj_file"] = str(asset_dir / woman_pose["obj_file"])
    manifest["characters"][woman.character]["poses"]["seated_receive"] = woman_pose
    params = load_config("robot_params")
    cfg = office.AgentWorldCfg(
        robot_xy=(-13.45, 2.20), robot_yaw=-math.pi / 2,
        people=list(people.values()),
        objects=[
            ManipObjectCfg(OBJECT, (-14.78, -.095), .76, .2),
            ManipObjectCfg("ceramic_mug_white", (-15.07, -.095), .76, 2.63),
            ManipObjectCfg("cola_can_red", (-14.58, .06), .76, .1),
        ],
        boxes=[office.BoxObstacleSpec("obs_corridor_hallway", (-6.50, .15), 0, (.26, .26, .45), (.76, .38, .22, 1))],
        remove=("office_chair_o8", "office_chair_add4"),
        sim_dt=float(params["sim_dt"]),
    )

    add_person = office._add_person_to_spec

    def add_receiver(spec, person):
        if person.name not in {name, other_name}:
            return add_person(spec, person)
        return _add_human_mocap(
            spec,
            HandoverPersonCfg(
                person.name, person.character, f"{person.posture}_receive",
                person.xy, person.z, person.yaw, role=person.role,
            ),
            manifest,
        )

    office._add_person_to_spec = add_receiver
    try:
        pol = SuperLocoV3Policy(paths.LOCO_MODEL, cmd_mode="smooth", seed=0)
        sim = office.AgentOfficeSim(pol, cfg, viewer=False)
    finally:
        office._add_person_to_spec = add_person
    pub.sim = sim
    adapter_sim = office.DeprivilegedSimAdapter(sim)
    odom = office.OnboardSimOdom(sim, seed=7)
    rt = LocoRuntime(adapter_sim, pol, fast=True, robot_params=params, gravity_comp=True)
    pub.rt = rt
    real_tick = rt.step_tick

    def tick(*args, **kwargs):
        state = real_tick(*args, **kwargs)
        pub.tick()
        return state

    rt.step_tick = tick
    model, data = sim.m, sim.d
    palm_id = model.geom(f"{name}_palm_pad").id
    other_palm_id = model.geom(f"{other_name}_palm_pad").id
    target_palm = {g for g in range(model.ngeom) if model.geom(g).name.startswith(f"{name}_palm_")}
    wrong_palm = {g for g in range(model.ngeom) if model.geom(g).name.startswith(f"{other_name}_palm_")}
    body_id = model.body(f"obj_{OBJECT}").id
    dof_index = int(model.jnt_dofadr[model.body_jntadr[body_id]])
    proof = {
        "instruction": instruction, "recipient": recipient, "recipient_id": name,
        "character": selected.character, "palm_geom": model.geom(palm_id).name,
        "bystander_id": other_name, "bystander_character": people[other_name].character,
        "scene_setup": "Person placements and standing/seated postures come from semantic_map.yaml. The seated woman receives with her left hand beside the coffee table.",
        "scene_people": scene["scene_people"],
        "target_xy_m": list(selected.xy), "target_yaw_rad": selected.yaw,
        "policy": "SuperLocoV3, NavAdapter, SmolVLA grasp with geometry-expert backup, contact-guided right-arm controller",
        "plan_source": plan.source,
        "planned_stages": [{"id": stage.stage_id, "skill": stage.skill_name} for stage in plan.stages],
        "original_skills": plan.original_skills,
        "steps": {},
    }

    def hand_contact():
        return (
            sim.obj_hand_contact_bodies(OBJECT, "left"),
            sim.obj_hand_contact_bodies(OBJECT, "right"),
        )

    def assess():
        force = np.zeros(6)
        pad_force = {palm_id: 0.0, other_palm_id: 0.0}
        support = {"target": 0., "wrong": 0., "external": 0.}
        external_contacts = set()
        for i in range(data.ncon):
            contact = data.contact[i]
            a, b = contact.geom
            if model.geom_bodyid[b] == body_id:
                other, sign = a, 1
            elif model.geom_bodyid[a] == body_id:
                other, sign = b, -1
            else:
                continue
            mj.mj_contactForce(model, data, i, force)
            if other in pad_force:
                pad_force[other] += max(float(force[0]), 0.0)
            frame = np.asarray(contact.frame).reshape(3, 3)
            world_z = sign * float(frame[:, 2] @ force[:3])
            group = "target" if other in target_palm else "wrong" if other in wrong_palm else "external"
            support[group] += max(0.0, world_z)
            if group == "external" and force[0] > .1:
                external_contacts.add(model.geom(other).name or model.body(model.geom_bodyid[other]).name)
        return dict(
            palm_support_n=pad_force[palm_id],
            non_target_palm_support_n=pad_force[other_palm_id],
            target_vertical_support_n=support["target"],
            non_target_vertical_support_n=support["wrong"],
            other_vertical_support_n=support["external"],
            other_contacts=sorted(external_contacts),
            bottle_weight_n=float(model.body_mass[body_id] * 9.81),
            center_to_palm_xy_m=float(np.linalg.norm(data.xipos[body_id, :2] - data.geom_xpos[palm_id, :2])),
            bottle_position_m=data.xpos[body_id].tolist(),
            palm_position_m=data.geom_xpos[palm_id].tolist(),
            bottle_speed_m_s=float(np.linalg.norm(data.qvel[dof_index:dof_index+3])),
            left_hand_contacts=sorted(hand_contact()[0]), right_hand_contacts=sorted(hand_contact()[1]),
            approximate_bottle_tilt_deg=math.degrees(math.acos(np.clip(float(data.xmat[body_id][8]), -1, 1))),
        )

    def walk_to(goal, tolerance=.045, yaw_tolerance=.07, max_secs=16, carry=False):
        rt.watchdog.set_manip_lock(False, now_s=rt.t)
        xy_cap = .20 if carry else .22
        for _ in range(round(max_secs / rt.dt)):
            x, y, yaw = sim.base_pose_truth()
            delta = np.asarray(goal[:2], dtype=float) - [x, y]
            angle = math.remainder(float(goal[2]) - yaw, 2 * math.pi)
            if np.linalg.norm(delta) < tolerance and abs(angle) < yaw_tolerance:
                rt.stand_settle(.48)
                return
            c, s = math.cos(yaw), math.sin(yaw)
            error = np.r_[c*delta[0]+s*delta[1], -s*delta[0]+c*delta[1], angle]
            cap = np.array([xy_cap, .15, .46])
            minimum = np.array([.09, .09, .17])
            commands = np.sign(error) * np.clip(np.abs(error) * [2.5, 2.5, 2.2], minimum, cap)
            commands[np.abs(error) < [.018, .018, .033]] = 0
            rt.set_velocity_cmd(*commands, source="local_approach")
            rt.step_tick()
        raise RuntimeError(f"未到达局部目标位姿 {list(goal)}, 实际 {sim.base_pose_truth().tolist()}")

    def grasp_bottle(bb):
        # Adapt the published expert's live action interface to the same
        # navigation runtime. The expert's geometry comes from MuJoCo.
        from types import SimpleNamespace

        class GraspEnv:
            m, d, pol = model, data, rt.pol
            runtime = SimpleNamespace(arm_index=rt.arm_mux.idx.__getitem__, set_arm=rt.arm_mux.takeover)
            robot_desk_contacts = OfficeManipEnv.robot_desk_contacts
            locomotion_tick = staticmethod(rt.step_tick)

            def __init__(self, current_sim):
                self.sim = current_sim

            def set_right_action_8d(self, arm, grip):
                self.right_action = arm
                rt.arm_mux.set_arm_target("R", arm)
                adapter_sim.set_hand("right", hand_from_scalar(grip))

        rt.stand_settle(.75)
        if rt.pol.standing and np.max(np.abs(rt.pol.last_a)) > 1.25:
            for _ in range(40):
                rt.pol.phase = 0.
                rt.pol.last_a *= .7
                rt.step_tick()
            rt.stand_settle(.45)
        rt.watchdog.set_manip_lock(True, now_s=rt.t)
        expert = RightArmGraspExpert(
            GraspEnv(sim), OBJECT, sim.meta["manifest"][OBJECT],
            "pick up the water bottle with a blue cap", record=False,
        )
        result = expert.run()
        evidence = {
            "method": "project geometry-based grasp expert",
            "stage": result["stage"], "touch_bodies": result["touch_bodies"],
            "clear_table_m": result["clear_table_m"], "gates": result["gates"],
        }
        proof["steps"]["grasp"] = evidence
        if result["stage"] != "done" or len(hand_contact()[1]) < 2 or result["clear_table_m"] < .04:
            raise RuntimeError(f"抓取未通过触觉与抬离桌面检查：{evidence}")
        adapter_sim.set_hand("right", HAND_CLOSE)
        rt.arm_mux.takeover("L", DESK_CLEAR_Q_L, duration=.45)
        rt.stand_settle(.60)
        rt.watchdog.set_manip_lock(False, now_s=rt.t)
        rt.step_for(1.10, cmd_fn=lambda *_: (-.18, 0., 0.))
        rt.arm_mux.enter_carry_mode("R", carry_q=UPRIGHT_CARRY_Q, duration=1.0)
        rt.stand_settle(1.24)
        if len(hand_contact()[1]) < 2:
            raise RuntimeError("退离桌边后未检测到稳定持握")
        rt.watchdog.set_carrying(True, now_s=rt.t)
        rt.arm_mux.set_carry_payload(.34, "R")
        bb.set_carrying(True, OBJECT)

    def try_smolvla(bb):
        # Save this run's desk-side state so an unsuccessful policy attempt can
        # be retried by the expert without leaving the bottle knocked over.
        mask = mj.mjtState.mjSTATE_INTEGRATION
        phys = np.empty(mj.mj_stateSize(model, mask))
        mj.mj_getState(model, data, phys, mask)

        def snapshot(obj, exclude=()):
            return {k: deepcopy(v) for k, v in vars(obj).items() if k not in exclude and not callable(v)}

        saved = [
            (pol, snapshot(pol, ("enc", "contact", "vel_head", "actor"))),
            (rt, snapshot(rt, ("raw", "robot", "pol", "arm_mux", "watchdog"))),
            (odom, snapshot(odom, ("_sim",))),
            (bb, snapshot(bb)),
        ]
        mux = snapshot(rt.arm_mux, ("_r", "gc"))
        watchdog = deepcopy(rt.watchdog.state)
        actuators = {key: getattr(sim, key).copy() for key in ("target", "kp", "kd", "tau_ff")}
        try:
            walk_to((-14.900, -.448, 1.595), tolerance=.022)
            ready_before_grasp = preload.ready.done()
            if not ready_before_grasp:
                pub.stage("grasp_loading", .34, "机器人已到取物桌，正在等待抓取模型就绪")
            wait_start = time.monotonic()
            startup_s = preload.ready.result()
            proof["steps"]["smolvla_preload"] = {
                "ready_before_grasp": ready_before_grasp,
                "startup_s": startup_s,
                "wait_at_desk_s": round(time.monotonic() - wait_start, 2),
            }
            if not ready_before_grasp:
                pub.stage("grasp", .34, "SmolVLA 正在根据机载相机执行抓取")
            grasp = VLAGraspSkill(
                rt, adapter_sim, preload.client, pose_fn=odom.pose, default_target_name=OBJECT, unload_after_grasp=True,
            )
            result = grasp.execute(bb, {"target_name": OBJECT, "z_table": .76,
                                      "task_prompt": "pick up the water bottle with a blue cap"})
            proof["steps"]["smolvla_grasp"] = result.to_dict()
            if result.status == "OK" and len(hand_contact()[1]) >= 2:
                proof["grasp_method"] = "smolvla_camera_policy"
                return True
        except MissionCancelled:
            raise
        except Exception as error:
            proof["steps"]["smolvla_grasp"] = {"error": str(error)}
        finally:
            preload.release()
        mj.mj_setState(model, data, phys, mask)
        mj.mj_forward(model, data)
        for obj, values in saved:
            vars(obj).update(values)
        vars(rt.arm_mux).update(mux)
        rt.watchdog.state = watchdog
        vars(sim).update(actuators)
        return False

    def align_and_release():
        rt.watchdog.set_manip_lock(True, now_s=rt.t)
        rt.arm_mux.takeover("L", LEFT_ARM_LOCK_Q, duration=.72)
        rt.arm_mux.takeover("R", np.array([.26957, -.50469, .35861, -.34496, .19450, -.20180, -.79704]), duration=1.15)
        adapter_sim.set_hand("right", HAND_CLOSE)
        rt.stand_settle(1.48)
        proof["steps"]["handover_setup"] = {"base": sim.base_pose_truth().tolist(), **assess()}
        # Compute the wrist pose from the measured, still-held bottle relative
        # to the wrist. Only joint commands are changed below.
        wrist = model.body("right_wrist_yaw_link").id
        scratch = mj.MjData(model)
        indices = rt.arm_mux.idx["R"]
        qadd = sim.qadr[indices]
        vadd = sim.vadr[indices]
        joint_ids = [model.joint(pol.JN[int(i)]).id for i in indices]
        lower, upper = model.jnt_range[joint_ids].T
        position_jacobian = np.zeros((3, model.nv))
        rotation_jacobian = np.zeros((3, model.nv))
        initial_q = data.qpos[qadd].copy()
        saved_wrist_pos = data.xpos[wrist].copy()
        yaw = math.atan2(float(data.xmat[body_id][3]), float(data.xmat[body_id][0]))
        desired_obj_rot = Rotation.from_euler("z", yaw).as_matrix()
        top = data.geom_xpos[palm_id].copy()
        top[2] += model.geom_size[palm_id, 2]
        colliders = sorted(sim.object_geom_ids(OBJECT))

        lowest_upright = float("inf")
        for geom in colliders:
            local_center = data.xmat[body_id].reshape(3, 3).T @ (data.geom_xpos[geom] - data.xpos[body_id])
            local_geom = data.xmat[body_id].reshape(3, 3).T @ data.geom_xmat[geom].reshape(3, 3)
            sizes = model.geom_size[geom]
            vertical = local_geom[2]
            if model.geom_type[geom] == mj.mjtGeom.mjGEOM_CYLINDER:
                radius = sizes[0] * np.linalg.norm(vertical[:2]) + sizes[1] * abs(vertical[2])
            else:
                radius = np.abs(vertical) @ sizes
            lowest_upright = min(lowest_upright, float(local_center[2]-radius))

        def solve_wrist(position, rotation, q_seed):
            scratch.qpos[:] = data.qpos
            q = q_seed.copy()
            for _ in range(70):
                scratch.qpos[qadd] = q
                mj.mj_kinematics(model, scratch)
                mj.mj_comPos(model, scratch)
                mj.mj_jacBody(model, scratch, position_jacobian, rotation_jacobian, wrist)
                current = scratch.xmat[wrist].reshape(3, 3)
                error = position - scratch.xpos[wrist]
                twist = Rotation.from_matrix(rotation @ current.T).as_rotvec()
                if np.linalg.norm(error) < .0025 and np.linalg.norm(twist) < .035:
                    return q
                J = np.vstack([position_jacobian[:, vadd], .22 * rotation_jacobian[:, vadd]])
                offset = np.r_[error, .22 * twist]
                dq = J.T @ np.linalg.solve(J @ J.T + .0012 * np.eye(6), offset)
                q = np.clip(q + np.clip(dq, -.14, .14), lower + .015, upper - .015)
            err = float(np.linalg.norm(position - scratch.xpos[wrist]))
            if err > .012:
                raise RuntimeError(f"交接手臂目标超出可达范围 ({err:.3f} m)")
            return q

        def servo(goal_position, tick_count, stop_on_contact=False):
            joint_command = data.qpos[qadd].copy()
            for _ in range(tick_count):
                bottle_position = data.xpos[body_id].copy()
                bottle_rotation = data.xmat[body_id].reshape(3, 3)
                rotation_error = Rotation.from_matrix(desired_obj_rot @ bottle_rotation.T).as_rotvec()
                position_error = goal_position - bottle_position

                # The right wrist holds the bottle. Evaluate its Jacobian at the bottle origin.
                mj.mj_jac(model, data, position_jacobian, rotation_jacobian, bottle_position, wrist)
                jacobian = np.vstack((position_jacobian[:, vadd], .12 * rotation_jacobian[:, vadd]))
                target_velocity = np.r_[
                    np.clip(2.4 * position_error, -.18, .18),
                    .12 * np.clip(2 * rotation_error, -.6, .6),
                ]
                joint_velocity = jacobian.T @ np.linalg.solve(
                    jacobian @ jacobian.T + .002 * np.eye(6), target_velocity,
                )
                measured_joints = data.qpos[qadd]
                joint_command = np.clip(
                    joint_command + .02 * np.clip(joint_velocity, -1.1, 1.1),
                    measured_joints - .12,
                    measured_joints + .12,
                )
                joint_command = np.clip(joint_command, lower + .01, upper - .01)
                rt.arm_mux.set_arm_target("R", joint_command)
                rt.step_tick()
                if len(hand_contact()[1]) < 2:
                    raise RuntimeError("对准手掌时未检测到稳定持瓶")
                if stop_on_contact:
                    contact = assess()
                    if contact["palm_support_n"] > .75 and contact["target_vertical_support_n"] > .7:
                        return
                if np.linalg.norm(position_error) < .007 and np.linalg.norm(rotation_error) < .13:
                    return

        rt.watchdog.set_manip_lock(True, now_s=rt.t)
        lift = top[2] + .07 - lowest_upright
        servo(np.r_[data.xpos[body_id, :2], lift], 140)
        servo(np.r_[top[:2], lift], 250)
        servo(np.r_[top[:2], top[2] - lowest_upright - .005], 190, True)
        contact = assess()
        proof["steps"]["contact"] = contact
        xy_error = np.linalg.norm(top[:2] - data.xpos[body_id, :2])
        desired_wrist_rot = data.xmat[wrist].reshape(3, 3).copy()
        if contact["palm_support_n"] < .55 or xy_error > .072 or contact["approximate_bottle_tilt_deg"] > 20:
            raise RuntimeError(f"目标人物的掌面未稳定承托直立水瓶：{contact}")
        pub.stage("verify", .92, f"确认{role_label}的掌面承托，正在张手并核验")
        withdraw = saved_wrist_pos - data.xpos[wrist]
        withdraw[2] = 0
        withdraw = withdraw / max(.05, np.linalg.norm(withdraw))
        for step in range(55):
            alpha = (step + 1) / 55
            blend = alpha * alpha * (3 - 2 * alpha)
            adapter_sim.set_hand("right", HAND_CLOSE * (1 - blend) + HAND_OPEN * blend)
            rt.step_tick()
        proof["steps"]["opened"] = assess()
        offset = .032 * withdraw + [0., 0., .025]
        q = solve_wrist(data.xpos[wrist] + offset, desired_wrist_rot, data.qpos[qadd])
        rt.arm_mux.takeover("R", q, duration=.48)
        rt.stand_settle(.64)
        rt.arm_mux.takeover("R", initial_q, duration=2.0)
        rt.stand_settle(2.2)
        stable = []
        for _ in range(30):
            rt.step_tick()
            stable.append(assess())
        sample = stable[-1]
        proof["verification"] = sample | {
            "min_target_palm_support_n": min(s["palm_support_n"] for s in stable),
            "verified_consecutive_ticks": len(stable),
        }
        return all(success_sample(s) for s in stable)


    def success_sample(sample):
        return (sample["palm_support_n"] > .5 and sample["non_target_palm_support_n"] < .05
                and sample["target_vertical_support_n"] > .75 * sample["bottle_weight_n"]
                and sample["non_target_vertical_support_n"] < .05
                and sample["other_vertical_support_n"] < .15
                and not sample["other_contacts"] and sample["center_to_palm_xy_m"] < .075
                and not (sample["left_hand_contacts"] or sample["right_hand_contacts"])
                and sample["bottle_speed_m_s"] < .05)

    try:
        pub.start_video(mj)
        smap = SiteStaticMap.load_or_build()
        nav = NavAdapter(smap, mode="auto", cfg=NavAdapterConfig(default_mode="auto"), nav2_cfg=Nav2Config(), rl_cfg=RLNavConfig())
        plan_route = nav.nav2.plan
        pickup_pose = (-14.8888, -1.05, math.pi / 2)
        desk_clear_y = -.91
        corridor_poses = (
            (-13.65, -.70, .04), (-10.45, -.44, -.14),
            (-6.42, -.99, .0), (-2.9, -.85, .06),
        )
        living_room_entries = {
            "coffee_table_south": (3.25, -1.53, .15),
            "sofa_entry": (2.95, 1.27, -.55),
        }
        entry_label, entry_pose = min(
            living_room_entries.items(),
            key=lambda entry: math.dist(selected.xy, entry[1][:2]),
        )
        overview_segments = []

        def write_route(path, label):
            payload = {
                "path": path, "goal": label,
                "recipient_id": selected.name, "recipient_xy": selected.xy,
            }
            if len(overview_segments) == 1:
                payload["overview"] = overview_segments[0]
            elif overview_segments:
                payload["overview_segments"] = overview_segments
            write_json(pub.directory / "route.json", payload)

        def publish_route(start, goal, **kwargs):
            route = plan_route(start, goal, **kwargs)
            if route.success:
                write_route(route.waypoints, goal.label)
            return route

        nav.nav2.plan = publish_route
        sees_obstacles = NavAdapter.make_sim_obstacle_perceiver(adapter_sim, rt=rt, pose_fn=odom.pose, imu_noise_deg=.5)
        bb = Blackboard(task_id="live_handover", instruction=instruction)

        def navigate(goal, label, timeout, tolerance=.08):
            result = nav.navigate_to(
                rt, NavGoal(*goal, tolerance_xy=tolerance, tolerance_yaw=.10 if label == "pickup_desk" else .13, label=label), odom.pose,
                bb=bb, perceive_obstacles_fn=sees_obstacles, max_duration_s=timeout,
            )
            proof["steps"][label] = result.to_dict()
            if not result.success:
                raise RuntimeError(f"导航未到达 {label}：{result.code}")

        def map_scene():
            pub.stage("map", .04, f"已在仿真场景中绑定{role_label}及其接水碰撞体")
            # Preview each static-map leg. A failed or disconnected leg starts
            # a new segment, so the preview never draws across a missing path.
            start_xy = odom.pose()[:2]
            desk_clear_pose = (-14.89, desk_clear_y, math.pi / 2)
            preplan_poses = (pickup_pose, desk_clear_pose, *corridor_poses, entry_pose)
            for pose in preplan_poses:
                plan_leg = plan_route(start_xy, pose)
                waypoints = plan_leg.waypoints
                if plan_leg.success and waypoints:
                    if overview_segments and math.dist(overview_segments[-1][-1], waypoints[0]) < 1e-5:
                        overview_segments[-1].extend(waypoints[1:])
                    else:
                        overview_segments.append(list(waypoints))
                start_xy = pose[:2]
            write_route([], "overview")
            rt.stand_settle(.60)
            adapter_sim.set_hand("left", HAND_OPEN)
            adapter_sim.set_hand("right", HAND_OPEN)

        def navigate_pickup():
            pub.stage("navigate_pickup", .12, "沿场地路线前往西侧办公桌")
            navigate(pickup_pose, "pickup_desk", 36)

        def align_grasp():
            pub.stage("align_grasp", .24, "在桌边调整站位并准备抓取蓝盖水瓶")
            walk_to((-14.89, -.51, 1.595), tolerance=.027)
            proof["steps"]["pickup_stance"] = {"pose": sim.base_pose_truth().tolist()}

        def grasp():
            pub.stage("grasp", .34, "SmolVLA 正在根据机载相机执行抓取")
            if not try_smolvla(bb):
                pub.stage("grasp", .40, "抓取未验证，已恢复本次仿真的桌边状态，使用几何抓取专家重试")
                grasp_bottle(bb)
                proof["grasp_method"] = "project_geometry_expert_retry"

        def carry():
            pub.stage("carry", .55, f"持瓶穿过通道，前往{role_label}所在的沙发区")
            # Clear the pickup desk before asking the live navigator to plan
            # around the central obstacle from the open aisle.
            x, y, yaw = sim.base_pose_truth()
            if y > -.84:
                walk_to((x, desk_clear_y, yaw), tolerance=.065, max_secs=10, carry=True)
            for i, goal in enumerate(corridor_poses):
                navigate(goal, f"corridor_{i+1}", 34, tolerance=.18)
                if len(hand_contact()[1]) < 2:
                    raise RuntimeError("持瓶行走时检测到水瓶脱手")
            proof["steps"]["living_room_entry"] = {"label": entry_label, "pose": entry_pose}
            entry_tolerance = .18 if entry_label == "sofa_entry" else .08
            navigate(entry_pose, entry_label, 55, tolerance=entry_tolerance)

        def approach_recipient():
            pub.stage("approach_recipient", .78, f"接近{role_label}，调整交接站位")
            if selected.posture == "seated":
                palm_xy = data.geom_xpos[palm_id, :2]
                yaw = math.pi / 2
                target = tuple(palm_xy - [.105, .420])
                walk_to((target[0] - .08, target[1] - .18, yaw), carry=True)
            else:
                target, yaw = solve_robot_stance(
                    manifest, selected.character, "standing_receive", selected.xy, selected.z, selected.yaw, .72,
                )
            walk_to((*target, yaw), carry=True, tolerance=.03)
            proof["steps"]["recipient_stance"] = dict(pose=sim.base_pose_truth().tolist(), target=[*target, yaw])
            if len(hand_contact()[1]) < 2:
                raise RuntimeError("在交接站位未检测到稳定持握")

        def handover():
            pub.stage("handover", .84, f"对准{role_label}的伸手位置并放下水瓶")
            if not align_and_release():
                raise RuntimeError(f"未验证向{role_label}的脱手交接：{proof.get('verification')}")
            bb.set_carrying(False)
            rt.watchdog.set_carrying(False, now_s=rt.t)

        def report():
            proof["simulation_time_s"] = rt.t
            proof["falls"] = rt.falls
            proof["max_tilt_deg"] = rt.max_tilt_deg
            pub.stage("complete", 1.0, f"已确认水瓶由{role_label}承托，机器人双手已脱离")

        proof["completed_stages"] = execute_plan(plan, bb, {
            "map": map_scene, "navigate_pickup": navigate_pickup, "align_grasp": align_grasp,
            "grasp": grasp, "carry": carry, "approach_recipient": approach_recipient,
            "handover": handover, "report": report,
        })
        return proof
    except Exception as error:
        proof["error"] = str(error)
        proof["verification"] = proof.get("verification", assess())
        proof["failed_phase"] = pub.phase
        write_json(pub.directory / "diagnostics.json", proof)
        raise
    finally:
        pub.finish_video()
        sim.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--instruction", required=True)
    ap.add_argument("--recipient", required=True, choices=ROLES)
    ap.add_argument("--output", required=True, type=Path)
    args = ap.parse_args()
    directory = args.output.resolve()
    directory.mkdir(parents=True, exist_ok=True)
    if (directory / "result.json").exists():
        ap.error("the output must be unused")
    pub = Publisher(directory, args.recipient)

    def terminate(_signum, _frame):
        raise MissionCancelled("任务已取消")

    signal.signal(signal.SIGTERM, terminate)
    try:
        proof = run_mission(args.instruction, args.recipient, pub)
        pub.state = "succeeded"
        write_json(directory / "result.json", dict(success=True, **proof))
        pub.write()
        return 0
    except Exception as error:
        traceback.print_exc()
        diagnostic_file = directory / "diagnostics.json"
        proof = json.loads(diagnostic_file.read_text()) if diagnostic_file.is_file() else {}
        pub.state = "failed"
        pub.message = str(error)
        write_json(directory / "result.json", proof | {
            "success": False, "error": str(error), "recipient": args.recipient, "failed_phase": pub.phase,
        })
        pub.write()
        return 1


if __name__ == "__main__":
    code = main()
    # Shut down controlled subprocesses/renderers first. Skip EGL interpreter
    # teardown, which can crash after the completed run on the NVIDIA backend.
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code)
