"""Local preview and MuJoCo job service. GitHub Pages serves dist/ separately."""
import atexit
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from mission_scene import ground_recipient, person_for, scene
from flask import Flask, Response, abort, jsonify, redirect, request, send_from_directory

SITE = Path(__file__).resolve().parent
PREFIX = "/Humanoid-Nav"
app = Flask(__name__, static_folder=None)
app.config.update(MAX_CONTENT_LENGTH=8192, TRUSTED_HOSTS=["localhost", "127.0.0.1"])
lock = threading.RLock()
jobs = {}
work = tempfile.TemporaryDirectory(prefix="roboagent-runs-")


@dataclass
class Run:
    key: str
    ticket: str
    instruction: str
    recipient: str
    folder: Path
    process: subprocess.Popen
    stopped: bool = False
    done: threading.Event = field(default_factory=threading.Event)


def read_json(path):
    try:
        data = json.loads(path.read_text())
        return data if isinstance(data, dict) else {}
    except (FileNotFoundError, ValueError):
        return {}


def terminate(run, sig=signal.SIGTERM):
    # The worker owns its simulator and helper processes.
    try:
        os.killpg(run.process.pid, sig)
    except ProcessLookupError:
        pass


def reap(run):
    try:
        run.process.wait(timeout=30*60)
    except subprocess.TimeoutExpired:
        terminate(run, signal.SIGKILL)
        run.process.wait()
    # A worker can exit before its perception or VLA subprocess.
    terminate(run)
    run.done.set()


@atexit.register
def shutdown():
    for run in list(jobs.values()):
        if not run.done.is_set():
            terminate(run)


@app.before_request
def local_origin():
    if request.method in {"POST", "DELETE"} and request.headers.get("Origin"):
        if urlsplit(request.headers["Origin"]).netloc != request.host:
            abort(403)


@app.get("/")
def home():
    return redirect(PREFIX + "/")


@app.get(PREFIX + "/")
@app.get(PREFIX + "/<path:asset>")
def static_page(asset="index.html"):
    return send_from_directory(SITE / "dist", asset, conditional=True)


def simulator_python():
    if os.environ.get("ROBOAGENT_SIM_PYTHON"):
        return Path(os.environ["ROBOAGENT_SIM_PYTHON"])
    return Path.home() / "anaconda3/bin/python"


@app.get(PREFIX + "/api/scene")
def get_scene():
    return jsonify(scene())


@app.get(PREFIX + "/api/runtime")
def capabilities():
    return jsonify(service="roboagent-simulation", available=simulator_python().is_file()
                   and (SITE / "run_mission.py").is_file())


@app.post(PREFIX + "/api/runs")
def launch():
    payload = request.get_json()
    if not isinstance(payload, dict):
        abort(400)
    text = payload.get("instruction")
    ticket = payload.get("ticket")
    if not isinstance(text, str) or not 0 < len(text.strip()) <= 500:
        abort(400)
    if not isinstance(ticket, str) or not re.fullmatch(r"[a-zA-Z0-9-]{8,80}", ticket):
        abort(400)
    recipient, issue = ground_recipient(text.strip())
    if issue:
        return jsonify(clarify=issue), 422
    with lock:
        for run in jobs.values():
            if run.ticket == ticket and run.instruction == text.strip():
                return jsonify(id=run.key, recipient=run.recipient)
            if not run.done.is_set():
                return jsonify(error="busy"), 409
        while len(jobs) >= 4:
            key = next(iter(jobs))
            old = jobs.pop(key)
            shutil.rmtree(old.folder, ignore_errors=True)
        if not simulator_python().is_file() or not (SITE / "run_mission.py").is_file():
            return jsonify(error="unavailable"), 503
        key = uuid.uuid4().hex
        folder = Path(work.name) / key
        folder.mkdir()
        args = [str(simulator_python()), str(SITE / "run_mission.py"),
                "--instruction", text.strip(), "--recipient", recipient, "--output", str(folder)]
        with (folder / "worker.log").open("wb") as log:
            proc = subprocess.Popen(args, cwd=SITE.parent, stdout=log, stderr=subprocess.STDOUT,
                                    stdin=subprocess.DEVNULL, start_new_session=True,
                                    env={**os.environ, "MUJOCO_GL": "egl", "PYTHONUNBUFFERED": "1"})
        run = Run(key, ticket, text.strip(), recipient, folder, proc)
        jobs[key] = run
        threading.Thread(target=reap, args=(run,), daemon=True).start()
    return jsonify(id=key, recipient=recipient), 202


def get_run(key):
    with lock:
        run = jobs.get(key)
    if run is None:
        abort(404)
    return run


@app.get(PREFIX + "/api/runs/<key>")
def status(key):
    run = get_run(key)
    state = read_json(run.folder / "status.json")
    result = read_json(run.folder / "result.json")
    if run.stopped:
        label = "cancelled"
    elif result:
        label = "success" if result.get("success") is True else "failed"
    elif run.done.is_set():
        label = "failed"
    else:
        label = "running"
    frame = run.folder / "frame.jpg"
    return jsonify(id=key, state=label, recipient=run.recipient, instruction=run.instruction,
                   stream=True,
                   update=state, result=result, target=person_for(run.recipient), route=read_json(run.folder / "route.json"), plan=read_json(run.folder / "plan.json"),
                   frame=str(frame.stat().st_mtime_ns) if frame.exists() else None)


@app.get(PREFIX + "/api/runs/<key>/frame")
def frame(key):
    return send_from_directory(get_run(key).folder, "frame.jpg", max_age=0)


@app.get(PREFIX + "/api/runs/<key>/stream")
def stream(key):
    run = get_run(key)
    path = run.folder / "frame.jpg"

    def frames():
        delivered = None
        while True:
            finished = run.done.is_set() or run.stopped
            try:
                if path.stat().st_mtime_ns != delivered:
                    # The worker atomically replaces this file. Sample the newest
                    # complete image even when a client falls behind.
                    with path.open("rb") as image:
                        delivered = os.fstat(image.fileno()).st_mtime_ns
                        jpeg = image.read()
                    yield (b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                           + str(len(jpeg)).encode() + b"\r\n\r\n" + jpeg + b"\r\n")
            except FileNotFoundError:
                pass
            if finished:
                break
            time.sleep(.008)
        yield b"--frame--\r\n"

    return Response(frames(), content_type="multipart/x-mixed-replace; boundary=frame",
                    headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.delete(PREFIX + "/api/runs/<key>")
def cancel(key):
    run = get_run(key)
    with lock:
        if not run.done.is_set() and not (run.folder / "result.json").exists():
            run.stopped = True
            terminate(run)
            def enforce_stop():
                if not run.done.wait(timeout=5):
                    terminate(run, signal.SIGKILL)
            threading.Thread(target=enforce_stop, daemon=True).start()
    return jsonify(stopped=run.stopped)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8768, threaded=True)
