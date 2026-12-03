"""Ground the upper Agent's delivery plan in the capabilities of the live scene."""
from dataclasses import dataclass
from pathlib import Path
import sys

PROJECT = Path(__file__).resolve().parents[1] / "Agent_system"
sys.path.insert(0, str(PROJECT))
from harness_core.blackboard import Blackboard
from common_paths import load_config
from harness_core.harness_runner import HarnessRunner, StageSpec
from harness_core.skill_interface import BaseSkill, SkillRegistry, SkillResult
from upper_agent.llm_planner import LLMPlanner
from mission_scene import person_for


@dataclass
class MissionPlan:
    source: str
    stages: list
    recipient: str
    original_skills: list


def plan_instruction(instruction, recipient):
    config = load_config("models")
    config = {**config, "llm": {**config.get("llm", {}), "timeout_s": 12, "max_retries": 0}}
    planner = LLMPlanner(models_cfg=config)
    bb = Blackboard(task_id="live_delivery", instruction=instruction)
    target = person_for(recipient)
    person = target["label"]["zh"]
    posture = {"standing": "站着的", "seated": "坐在沙发上的"}[target["posture"]]
    bb.metadata["recipient"] = target
    # Short requests use the scene's only bottle as the referent of "water".
    # The planner still receives the user's wording and generates the queue.
    grounded = (f"{instruction}（物体为大办公区桌上的蓝盖水瓶。家具区{posture}{person}"
                f"是 {target['id']}，地图坐标为 {target['xy']} 米。）")
    result = planner.plan(grounded, bb=bb, force_llm=True)
    if result.ok and result.template_name == "fetch_deliver":
        try:
            return bind_plan(result, recipient, result.plan_source)
        except ValueError:
            # The upper Agent can name a waypoint with no controller binding
            # in this scene. Retry with the canonical desk and sofa names.
            pass
    canonical = f"把大办公区桌上的蓝盖水瓶递给家具区{posture}{person}"
    result = planner.plan(canonical, bb=bb)
    if not result.ok or result.template_name != "fetch_deliver":
        raise ValueError("无法将指令解析为场地中的递水任务。")
    return bind_plan(result, recipient, "scene_grounding/" + result.plan_source)


def bind_plan(result, recipient, source):
    target = person_for(recipient)
    stages = [StageSpec("scene", "map", {"recipient": target["id"], "xy": target["xy"]})]
    carrying = False
    for stage in result.stages:
        skill, args = stage.skill_name, stage.args
        if skill == "navigate_to":
            expected = "household_sofa_entry" if carrying else "office_desk_o8_observe"
            if args.get("waypoint") != expected:
                raise ValueError(f"此场景没有为该任务配置路点 {args.get('waypoint')}。")
            key = "carry" if carrying else "navigate_pickup"
        elif skill == "servo_to_object":
            key = "align_grasp"
        elif skill == "vla_grasp":
            if args.get("target_name") != "water_bottle_blue":
                raise ValueError("当前取物桌可递送的是蓝盖水瓶。")
            key, carrying = "grasp", True
        elif skill == "servo_to_person":
            key = "approach_recipient"
        elif skill == "speak_report":
            # The general template stops at the handover stance. This MuJoCo
            # scene adds a release skill gated by measured palm support.
            if not any(s.skill_name == "handover" for s in stages):
                stages.append(StageSpec("transfer_to_recipient", "handover", {"recipient": recipient}))
            key = "report"
        elif skill == "handover_give":
            key = "handover"
        elif skill in {"perceive_scene","vlm_select_target","plan_object_stance","vlm_verify_person","plan_handover_stance"}:
            # These abstract requests are bound inside the live scene's
            # calibrated approach/grasp and recipient alignment handlers.
            continue
        else:
            raise ValueError(f"场地实时执行器不支持技能 {skill}。")
        stages.append(StageSpec(stage.stage_id, key, dict(args)))
    expected = ["map","navigate_pickup","align_grasp","grasp","carry","approach_recipient","handover","report"]
    if [s.skill_name for s in stages] != expected:
        raise ValueError("规划结果缺少取物、运送或交接的必要步骤。")
    return MissionPlan(source, stages, recipient, [s.skill_name for s in result.stages])


class LiveSkill(BaseSkill):
    def __init__(self, name, handler):
        self.name = name
        self.handler = handler

    def execute(self, bb, args):
        value = self.handler()
        if isinstance(value, SkillResult):
            return value
        if value is False:
            return SkillResult("FAIL","PHYSICS_CHECK_FAILED")
        return SkillResult("OK", "LIVE_STAGE_OK", value if isinstance(value, dict) else {})


def execute_plan(plan, bb, handlers):
    registry = SkillRegistry()
    for spec in plan.stages:
        registry.register(LiveSkill(spec.skill_name, handlers[spec.skill_name]))
    result = HarnessRunner(registry).run(plan.stages, bb)
    if result.failed_stage is not None:
        raise RuntimeError(f"{result.failed_stage}: {result.last_result.code}")
    return result.completed_stages
