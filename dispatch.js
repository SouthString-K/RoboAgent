(() => {
  const get = id => document.getElementById(id);
  const form = get("mission-form"), input = get("mission-input"), send = get("mission-send");
  const stop = get("mission-stop"), output = get("mission-output"), frame = get("mission-frame");
  const statusText = get("mission-state"), details = get("mission-detail"), warm = get("mission-warm");
  const archive = get("mission-archive"), recording = get("mission-recording");
  const replayChoice = get("mission-replay-choice"), replayVideo = get("mission-replay-video");
  const examples = {
    doctor: ["把桌子上的水递给医生。", "Bring the water on the desk to the doctor."],
    woman: ["把桌子上的水递给家具区的女人。", "Bring the water on the desk to the woman in the furniture area."]
  };
  const replayInstructions = {
    doctor: ["把办公室桌上的蓝盖水瓶递给站在沙发旁的医生。","Bring the blue-capped bottle from the office desk to the doctor standing beside the sofa."],
    woman: ["把办公室桌上的蓝盖水瓶递给坐在沙发上的女士。","Bring the blue-capped bottle from the office desk to the woman sitting on the sofa."],
  };
  const messages = {
    instruction:["请写一条递送指令，例如「把桌子上的水递给医生」。","Enter a delivery request, such as “Bring the water on the desk to the doctor.”"],
    object:["当前场地支持递送桌上的水瓶。请说明物体和接收者。","This scene supports water-bottle delivery. Specify the bottle and recipient."],
    recipient:["要递给哪一位？家具区有坐在沙发上的女士和站在沙发旁的医生，请指明其中一位。","Who should receive the water: the doctor or the woman on the sofa?"],
    no_match:["地图里没有同时符合该区域和人物描述的接收者。请核对区域或坐站姿态。","No person matches that area and description. Check the area or posture."],
    unsupported_person:["地图已定位到这位人物。当前场地为家具区的医生和女士配备了接水动作。","This person is on the map. The doctor and woman in the furniture area support handover."],
    busy:["仿真设备正在执行另一条指令，请在该任务结束后再发送。","The simulator is running another task. Send this instruction when it finishes."],
    lost:["连接中断，正在重新读取本次运行。","Connection interrupted. Reconnecting to this run."],
    error:["无法连接仿真服务。请重新发送这条指令。","Could not reach the simulator. Send the instruction again."],
    sending:["正在提交任务…","Submitting task…"], stopping:["正在停止仿真…","Stopping simulation…"],
    expired:["本次运行已结束或服务已重启，可以重新发送指令。","The run has expired or the service restarted. You can send another instruction."]
  };
  const phases = {
    map:["确定取物点与接收者","Resolving pickup and recipient"],initializing:["初始化","Initializing"],perceive:["绑定场景目标","Resolving the scene target"],
    navigate_pickup:["前往取物桌","Navigating to the desk"],align_grasp:["调整抓取站位","Aligning for grasp"],
    grasp:["抓取","Grasping"],carry:["携物导航","Carrying the bottle"],approach_recipient:["接近接收者","Approaching the recipient"],
    grasp_loading:["等待抓取模型","Waiting for the grasp model"],
    handover:["递交水瓶","Handing over the bottle"],verify:["核验掌面承托","Checking palm support"],complete:["交接完成","Handover complete"],
    starting:["正在启动仿真","Starting the simulator"],planning:["正在规划任务","Planning the task"],
    setup:["加载场地和控制器","Loading scene and controllers"],success:["交接成功","Handover verified"],
    failed:["任务未完成","Task incomplete"],cancelled:["本次任务已停止","Run stopped"],
    navigate_to:["导航","Navigation"],perceive_scene:["观测场景","Observing the scene"],
    vlm_select_target:["确认目标物","Identifying the bottle"],plan_object_stance:["规划取物站位","Planning grasp stance"],
    servo_to_object:["调整桌边站位","Aligning at the desk"],vla_grasp:["抓取水瓶","Grasping the bottle"],
    vlm_verify_person:["确认接收者","Verifying recipient"],plan_handover_stance:["规划交接站位","Planning the handover stance"],
    servo_to_person:["接近接收者","Approaching the recipient"],handover_give:["递交与接触验收","Handover and contact verification"],
    speak_report:["核对终态","Checking the final state"]
  };
  const lang = () => document.documentElement.lang==="en" ? 1 : 0;
  const t = (zh,en)=>[zh,en][lang()];
  const labels = {doctor:["医生","Doctor"],woman:["沙发上的女士","Woman on the sofa"]};
  const milestones={
    map:["定位","Locate"],navigate_pickup:["到桌边","Go to desk"],grasp:["抓取","Grasp"],
    carry:["运送","Carry"],approach_recipient:["接近接收者","Approach recipient"],handover:["递交","Hand over"],report:["验收","Verify"]
  };
  let planKey="";
  function showPlan(plan,phase){
    const el=get("mission-plan"), active=({align_grasp:"grasp",grasp_loading:"grasp",verify:"report",complete:"report"})[phase] || phase;
    const keys=(plan?.stages||[]).filter(k=>k in milestones);
    const key=[lang(),plan?.source,...keys,active].join("/");
    if(key===planKey)return;
    planKey=key;el.hidden=!keys.length;
    const source=plan?.source==="llm_template" ? "Kimi" : t("场景模板","Scene template");
    el.title=t("本次任务计划 · ","Task plan · ")+source;
    el.setAttribute("aria-label",el.title);
    el.replaceChildren(...keys.map(k=>{const li=document.createElement("li");li.textContent=milestones[k][lang()];if(k===active)li.setAttribute("aria-current","step");return li;}));
  }
  let scene=window.MISSION_SCENE;
  const storage = "roboagent.activeRun.v2";
  let available=false, run=null, snapshot=null, notice="", lastFrame="", timer, requestKey=null;
  let streaming=false, retryStreamAt=0;
  let clarification="", submitting=false, stopping=false;
  let replay=null;
  function store(key) { try {if(key)localStorage.setItem(storage,key);else localStorage.removeItem(storage);}catch{} }
  function saved() {try {return localStorage.getItem(storage);}catch{return null;} }
  function showNotice(code="") {
    notice=code; get("mission-message").textContent=messages[code]?.[lang()] || "";
  }
  function refreshControls() {
    const locked=submitting || Boolean(run && (!snapshot || snapshot.state==="running"));
    send.disabled=!available || locked;
    input.disabled=!available || locked;
    stop.disabled=stopping;
    form.querySelectorAll("[data-example]").forEach(b=>b.disabled=!available || locked);
  }
  function localized(value) {
    if(typeof value==="string")return value;
    if(Array.isArray(value))return value[lang()] || value[0];
    return value?.[lang() ? "en":"zh"] || value?.en || value?.zh || "";
  }
  function verifiedResult(result) {
    const force=Number(result.verification?.palm_support_n ?? result.palm_force_n ?? result.recipient_palm_force_n ?? result.support_force_n);
    const confirmation=t("已确认水瓶由接收者托住，机械手已松开。","Bottle supported by the recipient, robot hand released.");
    const support=force>0 ? t(" 掌面承托力 "," Palm support ")+force.toFixed(2)+" N" : "";
    const retry=result.grasp_method==="project_geometry_expert_retry"
      ? t(" · 抓取由几何控制器重试完成"," · Grasp completed by the geometry controller on retry") : "";
    return confirmation+support+retry;
  }
  function render() {
    refreshControls();
    if(replay){renderReplay();return;}
    if(scene && window.renderMissionMap) {
      get("mission-map").hidden=false;
      window.renderMissionMap(scene,snapshot,lang()===1 ? "en" : "zh");
    }
    if(!snapshot)return;
    const s=snapshot,u=s.update||{},r=s.result||{};
    const running=s.state==="running";
    output.hidden=false;stop.hidden=!running;
    const phase=u.skill || u.phase || "starting";
    showPlan(s.plan,phase);
    statusText.textContent=(phases[running?phase:s.state]?.[lang()] || localized(u.message) || t("仿真运行中","Simulation running"));
    get("mission-target").textContent=t("接收者 · ","Recipient · ")+(labels[s.recipient]?.[lang()] || s.recipient);
    if(running) {
      const stamp=Number(u.sim_time_s);
      details.textContent=[lang()===1 ? (phases[phase]?.[1] || localized(u.message)) : localized(u.message),Number.isFinite(stamp)?t("仿真时间 ","Sim time ")+stamp.toFixed(1)+" s":""].filter(Boolean).join(" · ");
    } else if(s.state==="success") {
      details.textContent=verifiedResult(r);
    } else if(s.state==="failed") {
      const phaseName=phases[r.failed_phase || phase]?.[lang()];
      const reason=localized(r.message || r.error || u.message).split(/[：:]\s*\{/)[0];
      details.textContent=(lang()===0 && reason) || (phaseName ? t("未通过验收 · ","Verification failed · ")+phaseName : t("仿真进程未完成交接。","The simulator ended before handover was verified."));
    } else details.textContent="";
    if(!lastFrame)warm.textContent=running?t("等待本次运行的首帧…","Waiting for the first live frame…"):t("本次运行未收到画面。","No frame was received for this run.");
  }
  function lastAt(entries,time) {
    let left=0,right=entries.length;
    while(left<right) {
      const mid=Math.floor((left+right)/2);
      if(entries[mid].t<=time)left=mid+1;
      else right=mid;
    }
    return left-1;
  }
  function timeSeries(entries) {
    return Array.isArray(entries) ? entries.filter(item=>Number.isFinite(item?.t)).sort((a,b)=>a.t-b.t) : [];
  }
  function renderReplay() {
    const {key, data, samples, positions, routes, overviews, metadataDone}=replay;
    const time=replayVideo.currentTime;
    const sample=samples[lastAt(samples,time)];
    const positionIndex=lastAt(positions,time);
    const route=routes[lastAt(routes,time)];
    const overview=overviews[lastAt(overviews,time)]?.overview;
    const phase=sample?.phase;
    const verified=data?.result?.success===true && (phase==="complete" || replayVideo.ended);
    const instruction=localized(data?.instruction);
    const recordedInstruction=lang() && /\p{Script=Han}/u.test(instruction) ? "" : instruction;
    get("mission-replay-instruction").textContent=recordedInstruction || replayInstructions[key][lang()];
    replayVideo.setAttribute("aria-label", t("递水任务录像 · ","Water delivery recording · ")+labels[key][lang()]);
    get("mission-target").textContent=t("接收者 · ","Recipient · ")+labels[key][lang()];
    showPlan(data?.plan,phase);
    if(scene && window.renderMissionMap) {
      window.renderMissionMap(scene,{
        id:"replay-"+key, mode:"replay", state:verified ? "success" : "running", recipient:key,
        route:{path:route?.path,overview}, update:{phase,robot_xy:positions[positionIndex]?.robot_xy},
        trace:positions.slice(0,positionIndex+1).map(position=>position.robot_xy)
      },lang() ? "en" : "zh");
    }
    let state=t("录像回放","Recorded replay");
    let detail="";
    if(replayVideo.error){
      state=t("录像暂不可用","Recording unavailable");
    } else if(verified){
      state=t("交接已验证","Handover verified");
      detail=verifiedResult(data.result);
    } else if(phases[phase]){
      state=phases[phase][lang()];
      detail=t("录像时间 ","Playback time ")+time.toFixed(1)+" s";
    } else if(metadataDone && !samples.length){
      detail=location.protocol==="file:" ? t("通过网页打开可同步路线与任务阶段。","Open the web version for the synchronized map and task stages.")
        : t("路线与阶段数据暂不可用。","Synchronized route and task stages are unavailable.");
    }
    if(statusText.textContent!==state)statusText.textContent=state;
    if(details.textContent!==detail)details.textContent=detail;
  }
  async function selectReplay(key) {
    if(!Object.hasOwn(examples,key))return;
    const entry={key,data:null,samples:[],positions:[],routes:[],overviews:[],metadataDone:false};
    replay=entry;
    replayVideo.pause();
    const source="./assets/live-replays/"+key;
    replayVideo.src=source+".mp4";
    replayVideo.load();
    renderReplay();
    try {
        let data;
        if (window.loadOfflineData) {
          data = (await window.loadOfflineData()).replays[key];
        } else {
          const response=await fetch(source+".json");
          if(!response.ok)throw Error(response.status);
          data=await response.json();
        }
        if(data?.recipient!==key)throw Error("Unexpected recipient");
        entry.data=data;
        entry.samples=timeSeries(data.samples);
        entry.positions=entry.samples.filter(sample=>Array.isArray(sample.robot_xy)
          && Number.isFinite(sample.robot_xy[0]) && Number.isFinite(sample.robot_xy[1]));
        entry.routes=timeSeries(data.routes);
        entry.overviews=entry.routes.filter(route=>Array.isArray(route.overview) && route.overview.length>1);
    } catch {
      // The video remains available even if the synchronized metadata is missing.
    }
    entry.metadataDone=true;
    if(replay===entry)renderReplay();
  }
  function showReplay() {
    for(const id of ["mission-live-title","mission-live-copy","mission-live-heading"])get(id).hidden=true;
    for(const id of ["mission-replay-title","mission-replay-controls","mission-replay-heading"])get(id).hidden=false;
    warm.hidden=true;
    stop.hidden=true;
    output.hidden=false;
    replayVideo.hidden=false;
    replayChoice.onchange=()=>selectReplay(replayChoice.value);
    for(const type of ["timeupdate","seeking","seeked","ended","loadedmetadata","error"]) {
      replayVideo.addEventListener(type,renderReplay);
    }
    replayVideo.addEventListener("play",()=>window.dispatchEvent(new Event("recording-pause")));
    selectReplay(replayChoice.value);
  }
  frame.onload=()=>{if(frame.hidden)frame.hidden=false;if(!warm.hidden)warm.hidden=true;};
  frame.onerror=()=>{
    if(streaming){streaming=false;retryStreamAt=Date.now()+2000;}
    lastFrame="";frame.hidden=true;warm.hidden=false;
  };
  function displayFrame(key,data) {
    if(!data.frame)return;
    if(data.state==="running" && data.stream && Date.now()>=retryStreamAt) {
      if(!streaming) {
        streaming=true;lastFrame="stream";
        frame.src="./api/runs/"+key+"/stream";
      }
      return;
    }
    streaming=false;
    if(lastFrame!==data.frame) {
      lastFrame=data.frame;frame.src="./api/runs/"+key+"/frame?v="+encodeURIComponent(data.frame);
    }
  }
  function schedule(key,ms) {clearTimeout(timer);timer=setTimeout(()=>poll(key),ms);}
  async function poll(key) {
    if(run!==key)return;
    try{
      const resp=await fetch("./api/runs/"+key,{cache:"no-store"});
      if(run!==key)return;
      if(resp.status===404){store(null);run=null;snapshot=null;output.hidden=true;render();showNotice("expired");refreshControls();return;}
      if(!resp.ok)throw Error(resp.status);
      const data=await resp.json();if(run!==key)return;
      snapshot=data;
      if(notice==="lost")showNotice();
      displayFrame(key,data);
      if(data.instruction)input.value=data.instruction;
      render();
      if(data.state==="running")schedule(key,data.frame && !streaming ? 150 : 400);
      else {store(null);requestKey=null;stopping=false;showNotice();refreshControls();}
    }catch{if(run===key){showNotice("lost");schedule(key,1500);}}
  }
  async function connect() {
    if(location.hostname==="southstring-k.github.io" || location.pathname.includes("/present/show/") || !["http:","https:"].includes(location.protocol))return false;
    // GitHub Pages hosts the recordings. The local preview also provides the runtime.
    try{
      const r=await fetch("./api/runtime",{cache:"no-store"});
      if(r.ok){const j=await r.json();return j.service==="roboagent-simulation" && j.available;}
    }catch{}
    return false;
  }
  function setExample(e) {
    input.value=examples[e][lang()];clarification="";requestKey=null;showNotice();
    input.focus();
  }
  form.querySelectorAll("[data-example]").forEach(b=>b.onclick=()=>setExample(b.dataset.example));
  input.oninput=()=>{requestKey=null;};
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(send.disabled)return;
    const text=input.value.trim();if(!text){input.focus();return;}
    const instruction=clarification && !/水|瓶|water|bottle/i.test(text)?clarification+t("，递给"," to ")+text:text;
    submitting=true;refreshControls();showNotice("sending");
    requestKey ||= crypto.randomUUID();
    try{
      const resp=await fetch("./api/runs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({instruction,ticket:requestKey})});
      const data=await resp.json();
      if(resp.status===422){clarification=instruction;showNotice(data.clarify);return;}
      if(!resp.ok){showNotice(resp.status===409?"busy":"error");return;}
      clearTimeout(timer);run=data.id;store(run);clarification="";lastFrame="";streaming=false;retryStreamAt=0;
      frame.removeAttribute("src");frame.hidden=true;warm.hidden=false;
      snapshot={id:data.id,state:"running",recipient:data.recipient,update:{}};stopping=false;showNotice();render();
      archive.open=false;
      output.scrollIntoView({block:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      poll(run);
    }catch{showNotice("error");}
    finally{submitting=false;refreshControls();}
  });
  stop.onclick=async()=>{
    if(!run || stopping)return;stopping=true;refreshControls();showNotice("stopping");
    try{const r=await fetch("./api/runs/"+run,{method:"DELETE"});if(!r.ok)throw Error(r.status);}
    catch{showNotice("error");stopping=false;refreshControls();}
  };
  recording.onchange=()=>window.dispatchEvent(new CustomEvent("dispatch-take",{detail:{take:recording.value}}));
  archive.addEventListener("toggle",()=>{
    if(!archive.open)window.dispatchEvent(new Event("recording-pause"));
    else if(replay)replayVideo.pause();
  });
  window.addEventListener("languagechange",()=>{
    if(!run && Object.values(examples).flat().includes(input.value))input.value=examples.woman.includes(input.value)?examples.woman[lang()]:examples.doctor[lang()];
    showNotice(notice);render();
  });
  input.value=examples.woman[lang()];render();
  connect().then(ok=>{
    available=ok;
    form.hidden=!ok;
    if(!ok)showReplay();
    else {fetch("./api/scene",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(s=>{if(s?.people){scene=s;render();}}).catch(()=>{});const key=saved();if(key && /^[a-f0-9]{32}$/.test(key)){run=key;poll(key);}}
    refreshControls();
  });
})();
