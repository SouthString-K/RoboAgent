(function(){
  'use strict';
  const { $, $$, asset, waitForMedia, T, onlang, label, translate, icon, clamp, clock, motion, register, showDialog, paintSlider, setPlay, pressed }=window.RA;
  const deferAuto=()=>motion.matches || !!navigator.connection?.saveData;
  /* One transport per playback surface. Only the most central visible surface
     plays. It remembers explicit pauses, playback rate and scrub position. */
  // Preserve the outgoing picture until the new film can actually paint a frame.
  function transferPicture(v) {
    const holder=v.parentElement;
    const last=holder.querySelector('.switch-frame');
    if(last)last.remove();
    if(motion.matches||v.readyState<2||!v.videoWidth||!v.offsetWidth||
       holder.classList.contains('in-3d')||holder.classList.contains('large-map'))return;
    const still=document.createElement('canvas');
    still.className='switch-frame'+(getComputedStyle(v).objectFit==='contain'?' fit':'');
    still.setAttribute('aria-hidden','true');
    still.width=v.videoWidth;still.height=v.videoHeight;
    try{still.getContext('2d').drawImage(v,0,0)}catch{return}
    if(holder.id==='film-modal'){
      still.style.inset=v.offsetTop+'px auto auto '+v.offsetLeft+'px';
      still.style.width=v.offsetWidth+'px';still.style.height=v.offsetHeight+'px';
    }
    v.after(still);
    const finish=()=>{
      clearTimeout(watch);
      v.removeEventListener('loadeddata',finish);
      if(!still.isConnected)return;
      if(motion.matches){still.remove();return}
      const animation=still.animate([
        {opacity:1,clipPath:'inset(0% 0% 0% 0%)'},
        {opacity:.87,clipPath:'inset(0% 19% 0% 0%)',offset:.32},
        {opacity:0,clipPath:'inset(0% 100% 0% 0%)'}
      ],{duration:495,easing:'cubic-bezier(.27,.6,.1,1)',fill:'forwards'});
      animation.oncancel=animation.onfinish=()=>still.remove();
    };
    const watch=setTimeout(finish,710);
    v.addEventListener('loadeddata',finish,{once:true});
  }
  class Transport {
    constructor({root,video,bar,full,source='',duration=0,loop=true,auto=true,rates=[1,.25],tick=()=>{},state=()=>{}}){
      this.root=$(root);this.video=$(video);this.bar=$(bar);
      this.loop=loop;this.active=false;this.wants=auto&&!deferAuto();this.rate=1;this.expected=duration;
      this.tick=tick;this.state=state;this.source=source||this.video.dataset.src;this.waitingTime=0;
      this.bar.classList.add('transport');
      this.bar.innerHTML='<button class="circle toggle"></button>'+
        '<time class="now">0:00</time><input class="scrub" type="range" min="0" max="1" step="0.001" value="0" data-label="Seek|播放进度"><time class="end">'+clock(duration)+'</time>'+
        '<div class="seg speeds">'+rates.map(x=>'<button data-rate="'+x+'" aria-pressed="'+(x===1)+'">'+(x===.25?'¼':x===.5?'½':x)+'×</button>').join('')+'</div>'+
        (full?'<button class="plain-ic" data-full="'+full+'" data-label="Full screen|全屏">'+icon('full')+'</button>':'');
      this.btn=$('.toggle',this.bar);this.input=$('.scrub',this.bar);
      this.time=$('.now',this.bar);this.total=$('.end',this.bar);
      this.btn.onclick=()=>this.toggle();this.input.oninput=()=>this.seek(+this.input.value);
      $$('[data-rate]',this.bar).forEach(b=>{
        b.onclick=()=>{this.rate=+b.dataset.rate;this.video.playbackRate=this.rate;this.sync()};
        label(b,'Speed '+b.textContent,'速度 '+b.textContent);
      });
      $$('[data-toggle="'+this.video.id+'"]').forEach(b=>b.onclick=()=>this.toggle());
      const v=this.video;v.muted=true;v.playsInline=true;
      this.draw=this.draw.bind(this);
      v.addEventListener('loadedmetadata',()=>{
        v.playbackRate=this.rate;
        // A fresh source is already on its first frame. Seeking back to
        // zero in loadedmetadata can interrupt the decoder's first play.
        if(this.waitingTime>0)v.currentTime=clamp(this.waitingTime,0,this.duration);
        this.waitingTime=null;
        this.sync();this.draw();
      });
      for(const evt of ['seeked','loadeddata','timeupdate','playing','pause','ratechange']){
        v.addEventListener(evt,()=>{
          if(evt==='timeupdate'&&this.active&&!v.paused&&!v.seeking)return;
          if(evt!=='timeupdate')this.sync();
          this.draw();
        });
      }
      v.addEventListener('ended',()=>{
        // Let the decoder finish rewinding before restarting all cameras.
        // Overlapping play() and seek() can strand WebKit on frame zero.
        if(this.loop&&this.active&&this.wants){
          this.rewinding=true;
          this.seek(0);
        }
        else{this.wants=false;this.sync()}
      });
      v.addEventListener('emptied',()=>{this.rewinding=false});
      v.addEventListener('seeked',()=>{
        if(!this.rewinding)return;
        this.rewinding=false;
        if(v.paused)this.start();
      });
      v.addEventListener('error',()=>{
        if(!v.hasAttribute('src'))return;
        this.root.classList.add('playback-error');this.wants=false;this.sync();
      });
      motion.addEventListener('change',()=>{if(motion.matches){this.wants=false;v.pause();this.sync()}});
      translate(this.bar);this.sync();
      register(this);
    }
    get duration(){return Number.isFinite(this.video.duration)?this.video.duration:this.expected}
    get timepoint(){return this.waitingTime??this.video.currentTime}
    load(){
      const source=this.source;
      if(!source)return false;
      if(waitForMedia(this.video,source,()=>{
        if(this.source!==source)return;
        if(this.active&&this.wants)this.start();
        // A paused review may explicitly request frame zero, too.
        else if(this.waitingTime!==null)this.load();
      }))return false;
      if(!this.video.hasAttribute('src')){
        this.video.src=asset(source);this.video.load();
      }
      return true;
    }
    change(source,poster,duration,play=true){
      const v=this.video;
      if(this.source!==source)transferPicture(v);
      v.pause();v.removeAttribute('src');if(poster)v.poster=asset(poster);
      this.root.classList.remove('playback-error');this.source=source;this.expected=duration;this.waitingTime=0;
      this.wants=play;v.load();this.sync();this.draw();
      if(this.active&&play)this.start();
    }
    seek(t){
      this.load();t=clamp(t,0,this.duration);
      if(this.video.readyState>=1){this.waitingTime=null;this.video.currentTime=t}else this.waitingTime=t;
      this.draw();
    }
    toggle(){
      this.wants=!this.wants;
      if(this.wants){
        if(this.root.classList.contains('playback-error')){this.root.classList.remove('playback-error');this.video.load()}
        this.start();
      }else this.video.pause();
      this.sync();
    }
    start(){
      const v=this.video;
      if(!this.active||!this.wants||!this.source)return;
      if(!this.load())return;
      v.muted=true;
      if(v.playbackRate!==this.rate)v.playbackRate=this.rate;
      v.play().catch(error=>{
        if(error.name==='AbortError'||!this.active)return;
        this.wants=false;this.sync();
      });
      this.draw();
    }
    awake(value){
      if(value===this.active)return;
      this.active=value;
      if(value && this.wants)this.start();
      else{this.video.pause();this.draw()}
      this.sync();
    }
    sync(){
      setPlay(this.btn,this.wants);
      this.root.classList.toggle('paused',!this.wants);
      $$('[data-rate]',this.bar).forEach(b=>pressed(b,+b.dataset.rate===this.rate));
      this.state(this);
    }
    draw(){
      cancelAnimationFrame(this.raf);
      const t=this.timepoint,d=this.duration||0;
      if(this.time.textContent!==clock(t))this.time.textContent=clock(t);
      if(this.total.textContent!==clock(d))this.total.textContent=clock(d);
      paintSlider(this.input,t,d);
      this.tick(t,d,this);
      if(!this.video.paused && this.active)this.raf=requestAnimationFrame(this.draw);
    }
  }
  window.RA.Transport=Transport;
  // Keep the address usable as a review link without adding a history
  // entry for every film. The single HTML edition can stay read-only.
  function sceneLink(kind,id,hold=false){
    if(!/^https?:$/.test(location.protocol))return;
    const url=new URL(location.href);
    for(const key of ['compare','scene','moment','at','rate','view','example'])url.searchParams.delete(key);
    url.hash='simulation';
    url.searchParams.set('lang',T('en','zh'));
    url.searchParams.set(kind,id);
    if(hold)url.searchParams.set('moment','1');
    if(url.href!==location.href){
      try{history.replaceState(history.state,'',url)}catch{/* An embedded browser can disallow URL changes. */}
    }
  }
  window.RA.sceneLink=sceneLink;
  const {stance}=window.RA;
  const homes=[
    {id:'dining',title:['Dining room','餐厅'],duration:29,kind:'route',prompt:['Bring me the teddy bear','把小熊递给我'],
     note:['G1 chooses a stance twice. First it lines up with the bear. At the doorway it checks the recipient’s orientation and plans the handover.','G1 分两次选站位。先在餐桌边对准小熊，再到门口观察接收人的朝向，规划交接位置。'],
     chapters:[[0,'Walk to the table','走到餐桌边'],[51/24,'Choose a grasp stance','观察小熊，生成站位'],[172/24,'Lift the bear','抱起小熊'],[253/24,'Carry it to the doorway','抱着小熊走到门口'],[371/24,'Check the recipient’s facing','观察接收人的朝向'],[389/24,'Choose a handover stance','生成并选择交接站位'],[449/24,'Walk into the selected pose','走向选中的虚影'],[551/24,'Hand over the bear','递出小熊']]},
    {id:'living',title:['Living room','客厅'],duration:17,kind:'route',prompt:['Meet me by the bookcase','到书架边找我'],
     note:['The person by the bookcase is already facing at an angle. G1 approaches from that direction after passing the walker.','书架旁的人一直斜向站立。G1 绕过行人，观察对方的朝向，再从对方面前走近。'],
     chapters:[[0,'Leave the dining area','离开餐厅'],[2.25,'Step back and sidestep','后撤并侧移'],[4.125,'Pass behind the walker','从行人身后绕过'],[205/24,'Check which way they face','观察对方的朝向'],[223/24,'Compare the stances','比较候选站位'],[283/24,'Approach from the front','走到对方正前方'],[379/24,'Match the chosen pose','与选中站位重合']]},
    {id:'crossing',title:['Kitchen','厨房'],duration:19,kind:'route',prompt:['Bring me the water bottle','把水瓶拿给我'],
     note:['G1 makes space for the pedestrian before choosing where to stand in front of the recipient.','G1 先为横穿的行人让出空间。到达观察位后，再选择对方面前的递送位置。'],
     chapters:[[0,'Leave the kitchen','离开厨房'],[2.625,'Back up and move aside','后撤让出通道'],[4.5,'Pass behind the walker','从行人身后绕过'],[245/24,'Observe the recipient','观察接收人'],[263/24,'Choose a handover stance','生成并选择交接站位'],[323/24,'Walk into position','走向选中的虚影'],[426/24,'Present the bottle','递出水瓶']]},
    {id:'study',title:['Study','书房'],duration:17,kind:'route',prompt:['Leave the bottle on the desk','把水瓶放到书桌上'],
     note:['G1 observes the desk, selects a reachable spot and releases the bottle once its base rests on the desktop.','G1 先观察桌面，选择手臂能伸到的站位。瓶底落到桌面后才松开手指。'],
     chapters:[[0,'Follow the hallway','沿走廊前行'],[3.667,'Turn into the study','转入书房'],[144/24,'Observe the desktop','观察桌面'],[156/24,'Select a reachable stance','生成并选择站位'],[202/24,'Step up to the desk','走向书桌'],[275/24,'Set down the bottle','放下水瓶'],[13.96,'Release and withdraw','松手并收回手臂']]},
    {id:'lab',title:['Lab','实验室'],duration:21,kind:'route',prompt:['Pick up the water bottle','拿起桌上的水瓶'],
     note:['This edited MuJoCo replay pauses at the observation point to illustrate the choice of grasp stance. The 3D view follows the same joints.','这段 MuJoCo 仿真回放在观察位停留，演示如何选择抓取站位。三维视图同步回放关节运动。'],
     chapters:[[0,'Enter the lab','进入实验室'],[3.625,'Turn toward the table','转向工作台'],[155/24,'Locate the bottle','观察水瓶'],[169/24,'Compare the stances','比较候选站位'],[227/24,'Walk into position','走向选中的虚影'],[277/24,'Reach for the bottle','伸手抓取水瓶'],[14.6,'Lift the bottle','提起水瓶'],[17,'Leave the workbench','离开工作台']]},
    {id:'bedroom',title:['Bedroom','卧室'],duration:26,kind:'real',prompt:['Pick up the plush dog','抱起小狗玩偶'],
     note:['G1 brings its arms around the toy, lifts it off the vanity and steps back from the bed.','G1 从两侧环抱玩偶，把它从梳妆台上抱起，向床边的空地后退。'],
     chapters:[[0,'Face the toy','面向玩偶'],[3.033,'Spread both arms','张开双臂'],[6.4,'Reach around the toy','从两侧环抱玩偶'],[12.1,'Close the arms','双臂收拢'],[14.65,'Lift clear of the vanity','抱离梳妆台'],[19.6,'Step back and turn','后退转身']]},
    {id:'cup',title:['Dining area','餐区'],duration:33,kind:'real',prompt:['Pick up the cup','拿起杯子'],
     note:['The right hand closes around the lidded cup. Watch how the cup tilts as G1 draws it back and lowers its arm.','右手握住带盖的杯子。随着机器人把杯子收回身侧、放低手臂，可以看到杯身逐渐倾斜。'],
     chapters:[[0,'Line up with the table','对准餐桌'],[3.35,'Raise both hands','抬起双手'],[9.8,'Reach toward the cup','伸手靠近杯子'],[15.15,'Grip the cup','握住杯身'],[17.92,'Lift it off the table','从桌面拿起'],[26.4,'Lower the right arm','放低右臂']]},
    {id:'office',title:['Office','办公区'],duration:30,kind:'real',prompt:['Take the green bottle','拿起绿色水瓶'],
     note:['The fingers open as the wrist moves past the desk edge, then close around the middle of the bottle.','手腕越过桌沿，手指张开，再握住绿色水瓶的中部。'],
     chapters:[[0,'Face the desk','面向办公桌'],[2.15,'Raise the hands','抬手'],[7.3,'Open the right hand','张开右手'],[11.533,'Align the fingers','手指对准瓶身'],[15.3,'Grip and lift','握紧并拿起'],[24.15,'Draw the bottle back','把水瓶收到身侧']]},
  ];
  // The first pose is generated in the room after approaching the target.
  for(const take of homes){
    if(take.kind!=='route')continue;
    take.duration=stance.duration(take.id);
  }
  const demos=[
    {id:'dog',title:['Plush toy','小狗玩偶'],duration:126.666667,kind:'real',
      note:['G1 stops short to leave room for its legs, then revises the pickup stance. The display shows the recorded plan and the robot’s measured position.','G1 为腿部留出空间，提前停下并重新规划抱取站位。画面标出了当时的规划与实测位置。'],
      chapters:[[0,'Navigate to the toy','前往玩偶所在处'],[22,'Adjust the pickup stance','调整抱取站位'],[39.733333,'Lift with both arms','双臂抱起玩偶'],[56.6,'Carry the toy back','抱着玩偶返回'],[92.966667,'Face the seated recipient','对准坐着的接收者'],[104.233333,'Pass the toy','递交玩偶']]},
    {id:'bottle',title:['Water bottle','水瓶'],duration:226.366667,kind:'real',
      note:['G1 takes a second measurement after stopping short of the bottle. At handover, the recipient takes the bottle following a camera timeout.','G1 初次停位未到达目标，重新测量后靠近水瓶。递交时相机超时，随后接收者取走水瓶。'],
      chapters:[[0,'Navigate to the office','前往办公室'],[65.6,'Plan a grasping stance','规划抓取站位'],[93.266667,'Grasp the bottle','抓取水瓶'],[110.033333,'Return through foot traffic','避开行人返回'],[175.766667,'Align for handover','调整交接站位'],[211,'Offer the bottle','递出水瓶']]}
  ];
  const translated=(entry)=>T(entry[1],entry[2]);
  function drawMap(canvas,id,videoTime) {
    const layout=HOME_TRACKS[id],time=stance.sceneTime(id,videoTime);
    const {fps,center:[cx,cy,width],track,recipient}=layout, g=canvas.getContext('2d');
    const now=clamp(Math.floor(time*fps),0,track.length-1);
    const project=([x,y])=>[canvas.width*(.5+(x-cx)/width),canvas.height*.5-(y-cy)/width*canvas.width];
    g.clearRect(0,0,canvas.width,canvas.height);
    g.lineCap='round';g.lineJoin='round';
    const scale=canvas.width/640;
    const trail=(index,color)=>{
      if(now<1||!track[now][index])return;
      g.beginPath();for(let k=0;k<=now;k++){const point=project(track[k][index]);if(k===0)g.moveTo(...point);else g.lineTo(...point)}
      g.strokeStyle='#17221cd9';g.lineWidth=scale*8;g.stroke();g.strokeStyle=color;g.lineWidth=scale*4;g.stroke();
    };
    function marker(data,fill,face){
      if(!data)return;
      const [x,y]=project(data);g.save();g.translate(x,y);g.scale(scale,scale);g.rotate(-data[2]||0);
      g.lineWidth=3;g.strokeStyle='#152019';g.fillStyle=fill;
      g.beginPath();g.arc(0,0,11,0,Math.PI*2);g.fill();g.stroke();
      if(face){g.beginPath();g.moveTo(26,0);g.lineTo(15,-7);g.lineTo(15,7);g.closePath();g.stroke();g.fill()}
      g.restore();
    }
    const a='#a3ed9e',b='#f4add4';trail(1,b);trail(0,a);
    stance.drawMap(g,id,project,scale,videoTime);
    marker(recipient,'#fff');marker(track[now][1],b);marker(track[now][0],a,true);
  }
  function gallery(id,folder,entries){
    const root=$('#'+id),sim=folder==='sim';
    // A review link can open a specific camera frame without auto-playing
    // past it. Resolve only known scene IDs, never a path from the address.
    const query=sim&&location.hash==='#simulation'?new URLSearchParams(location.search):null;
    const requested=query?entries.findIndex(e=>e.id===query.get('scene')):-1;
    const start=Math.max(0,requested);
    const at=query?.get('at');
    const still=requested>=0&&/^\d+(?:\.\d+)?$/.test(at)&&Number(at)<entries[start].duration;
    const src=(entry,ext)=>'media/'+(sim&&entry.kind==='real'?'real':folder)+'/'+entry.id+'.'+ext;
    const poster=entry=>sim&&entry.kind==='route'?src(entry,'webp').replace('.webp','-start.webp'):src(entry,'webp');
    root.classList.toggle('real-gallery',!sim);
    root.innerHTML='<div class="choices" role="group">'+entries.map((e,i)=>'<button class="choice" aria-pressed="'+(i===start)+'">'+
      '<span class="choice-pic"><img loading="lazy" src="'+asset(src(e,'webp'))+'" alt=""></span><span class="choice-caption"><span></span><time>'+clock(e.duration)+'</time></span></button>').join('')+'</div>'+
      '<div class="theater"><div class="screen-holder">'+
      (sim?'<div class="task-line"><span data-zh="任务">Task</span><b></b></div>':'')+
      '<div class="screen" id="'+id+'-screen">'+
      '<div class="stage-clip"><video playsinline muted preload="none" id="'+id+'-video" poster="'+asset(poster(entries[start]))+'"></video>'+
      '<button class="hit" data-label="Play or pause|播放或暂停" data-toggle="'+id+'-video">'+icon('play')+'</button>'+
      (sim?'<div class="prompt"><span data-zh="任务">Task</span><b></b></div>'+
        '<span hidden class="stance-status"></span><button class="minimap"><img loading="lazy" alt=""><canvas width="960" height="540" aria-hidden="true"></canvas><span class="map-enlarge">'+icon('full')+'</span></button>'+
        '<div class="map-caption"><span data-zh="机器人">G1</span><span data-zh="行人">Pedestrian</span><span data-zh="接收者">Recipient</span><span data-zh="站位">Stance</span></div>':'')+
      '</div><div id="'+id+'-controls"></div></div></div><div class="chapters"></div></div>'+
      '<div class="gallery-meta"><div class="format"></div><p class="footnote"></p></div>';
    const choices=$$('.choice',root),chapters=$('.chapters',root),brief=$('.gallery-meta p',root),badge=$('.format',root);
    const stage=$('.stage-clip',root),map=$('.minimap',root),canvas=$('canvas',root);
    const poseLabel=sim?$('.stance-status',stage):null;
    let entry=entries[start],selection=start,active=-1,segments=[];
    const tabs=sim?$$('.room-tabs [data-takes]'):[];
    const memory=new Map();
    if(sim)choices.forEach((el,i)=>{
      el.dataset.kind=entries[i].kind;
      el.dataset.scene=entries[i].id;
      el.hidden=entries[i].kind!==entry.kind;
    });
    const sync=(t,d)=>{
      let idx=0;
      entry.chapters.forEach((ch,i)=>{if(ch[0]<=t+.0001)idx=i});
      const from=entry.chapters[idx][0],to=entry.chapters[idx+1]?.[0]||d;
      if(idx!==active){
        active=idx;
        segments.forEach((el,i)=>{pressed(el,active===i);el.style.removeProperty('--chapter')});
      }
      if(segments[active])segments[active].style.setProperty('--chapter',clamp(100*(t-from)/(to-from),0,100)+'%');
      if(sim)stance.caption(poseLabel,entry.kind==='route'?entry.id:null,t);
      if(sim)stage.classList.toggle('choosing',entry.kind==='route'&&stance.state(entry.id,t).planning);
      if(sim && entry.kind==='route'){
        const sec=stance.sceneTime(entry.id,t);
        // Keep the grip clear on both close-up lenses. Just before the
        // camera cut the plan recedes, while remaining available to expand.
        stage.classList.toggle('grip-detail',entry.id==='dining'&&
          ((sec>=7.8&&sec<10.55)||sec>=23.54));
        $('.map-caption span:last-child',root).hidden=stance.state(entry.id,t).ring===0;
        drawMap(canvas,entry.id,t);
        window.RA.simulation?.repaint?.(t);
      }
    };
    const transport=new Transport({root:'#'+id+'-screen',video:'#'+id+'-video',bar:'#'+id+'-controls',full:id+'-screen',
      source:src(entry,'mp4'),duration:entry.duration,auto:sim&&!still,loop:sim,rates:sim?[1,.5]:[1,.5,2],tick:sync});
    if(sim)window.RA.simulation={stage,root,transport,selected:()=>entry};
    function setText() {
      label($('.choices',root),sim?'Choose a room':'Choose a demonstration',sim?'选择房间':'选择演示');
      choices.forEach((b,i)=>{$('.choice-caption span',b).textContent=T(entries[i].title);pressed(b,i===selection)});
      segments.forEach((b,i)=>{$('span',b).textContent=translated(entry.chapters[i])});
      if(sim){
        const description=T(entry.prompt);
        for(const line of $$('#simulation [data-intro]'))line.hidden=line.dataset.intro!==$('.room-tabs').dataset.selected;
        $('.prompt b',root).textContent=description;
        $('.task-line b',root).textContent=description;
      }
      if(sim&&entry.kind==='real'){
        badge.textContent=T('G1 · Real footage','G1 · 真机实拍');
        brief.textContent=T(entry.note);
      }else if(sim){
        const layout=HOME_TRACKS[entry.id];
        const keys=$$('.map-caption span',root);
        keys[1].hidden=!layout.track[0][1];
        keys[2].hidden=!layout.recipient;
        badge.textContent=['living','crossing'].includes(entry.id)?T('RL navigation · MuJoCo replay','强化学习导航 · MuJoCo 回放'):entry.id==='lab'?T('Blender · MuJoCo replay','Blender · 仿真回放'):T('Blender · Staged simulation','Blender · 仿真演绎');
        stance.caption(poseLabel,entry.id,transport.timepoint);
        brief.textContent=T(entry.note);
        label(map,stage.classList.contains('large-map')?'Close map':'Expand map',stage.classList.contains('large-map')?'收起地图':'展开地图');
      } else {
        badge.textContent=T('Edited run · Playback speed marked','剪辑版 · 画面已标速度');
        brief.textContent=T(entry.note);
      }
    }
    function showPlayer(chapter){
      // On a phone put the film and the selected cue in view together when they fit.
      // Wait for the browser to settle focus before measuring the new chapter list.
      requestAnimationFrame(()=>{
        const rect=transport.root.getBoundingClientRect();
        const header=$('#header').getBoundingClientRect().height+12;
        const available=innerHeight-header-14;
        const seen=Math.min(innerHeight-14,rect.bottom)-Math.max(header,rect.top);
        const cue=chapter?.getBoundingClientRect();
        const together=cue&&cue.top>=rect.bottom-1&&cue.bottom-rect.top<=available;
        if(seen<Math.min(rect.height,available)*.91 || (together&&cue.bottom>innerHeight-14)){
          const keep=together?cue.bottom-rect.top:rect.height;
          const top=scrollY+rect.top-header-Math.max(0,(available-keep)/2);
          window.scrollTo({top,behavior:motion.matches?'instant':'smooth'});
        }
      });
    }
    function choose(i,initial=false){
      if(!initial && selection===i){transport.seek(0);if(!transport.wants)transport.toggle();return}
      const groupSwitch=sim&&entry.kind!==entries[i].kind;
      if(groupSwitch)memory.set(entry.kind,{selection,time:transport.timepoint,wants:transport.wants});
      selection=i;entry=entries[i];active=-1;
      const saved=groupSwitch?memory.get(entry.kind):null;
      if(sim&&(initial||groupSwitch)){
        root.dataset.takes=entry.kind;
        $('.room-tabs').dataset.selected=entry.kind;
        tabs.forEach(el=>pressed(el,el.dataset.takes===entry.kind));
        let slot=0;
        choices.forEach((b,k)=>{
          b.hidden=entries[k].kind!==entry.kind;
          if(b.hidden)return;
          if(groupSwitch&&!motion.matches){
            b.animate([{opacity:0,translate:'0 12px'},{opacity:1,translate:'none'}],
              {duration:410,delay:slot++*51,easing:'cubic-bezier(.19,.72,.15,1)',fill:'backwards'});
          }
        });
        $('.choices',root).scrollLeft=0;
      }
      if((!initial||i>0) && choices[i].parentElement.scrollWidth>choices[i].parentElement.clientWidth){
        const rail=choices[i].parentElement;
        rail.scrollTo({left:choices[i].offsetLeft-rail.offsetLeft-(rail.clientWidth-choices[i].clientWidth)/2,behavior:initial||motion.matches?'instant':'smooth'});
      }
      stage.classList.remove('large-map','grip-detail');
      if(sim)stage.dataset.room=entry.id;
      if(sim){
        map.hidden=entry.kind!=='route';
        if(!map.hidden){$('.map-enlarge',map).innerHTML=icon('full');$('img',map).src=asset('media/sim/'+entry.id+'-map.webp');pressed(map,false)}
      }
      if(sim && !initial)window.RA.simulation?.switchRoom?.(entry);
      if(!initial){
        transport.change(src(entry,'mp4'),poster(entry),entry.duration,saved?.wants??(!groupSwitch||!motion.matches));
        if(saved)transport.seek(saved.time);
      }
      chapters.innerHTML=entry.chapters.map(c=>'<button class="chapter-link"><time>'+clock(c[0])+'</time><span></span>'+icon('play')+'</button>').join('');
      segments=$$('button',chapters);
      segments.forEach((item,n)=>item.style.setProperty('--order',n));
      segments.forEach((b,n)=>b.onclick=()=>{
        transport.seek(entry.chapters[n][0]);if(!transport.wants)transport.toggle();showPlayer(b);
      });
      active=-1;setText();sync(saved?.time||0,entry.duration);
      if(!initial&&!motion.matches){
        chapters.classList.add('swap');
        $('.gallery-meta',root).animate([{opacity:.45,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:440,easing:'ease-out'});
        if(sim){
          $('.prompt',stage).animate([{opacity:.05,translate:'0 9px'},{opacity:1,translate:'none'}],{duration:480,easing:'ease-out'});
        }
      }
    }
    if(map)map.onclick=()=>{
      const expanded=stage.classList.toggle('large-map');pressed(map,expanded);$('.map-enlarge',root).innerHTML=icon(expanded?'exit':'full');setText();
    };
    tabs.forEach(b=>b.onclick=event=>{
      const kind=b.dataset.takes;
      const group=$('.room-tabs');
      if(kind===group.dataset.selected)return;
      const compare=kind==='comparison';
      group.dataset.selected=kind;
      root.hidden=compare;
      $('#baseline-comparison').hidden=!compare;
      if(compare)transport.awake(false);
      window.RA.compare?.setOpen(compare);
      tabs.forEach(el=>pressed(el,el===b));
      if(!compare&&kind!==entry.kind)choose(memory.get(kind)?.selection??entries.findIndex(e=>e.kind===kind));
      else setText();
      if(!compare&&event.isTrusted)sceneLink('scene',entry.id);
      const incoming=compare?$('#baseline-comparison'):root;
      if(!motion.matches)incoming.animate([{opacity:.2,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.16,.8,.26,1)'});
      requestAnimationFrame(window.RA.updatePlayers);
    });
    choices.forEach((b,i)=>b.onclick=event=>{
      choose(i);
      if(sim&&event.isTrusted)sceneLink('scene',entry.id);
      showPlayer();
    });
    choose(start,true);translate(root);onlang(setText);
    if(still){
      if(query.get('rate')==='0.5')transport.rate=.5;
      transport.sync();
      transport.seek(Number(at));
      window.addEventListener('pageshow',()=>{
        if(selection===start&&!transport.wants&&location.hash==='#simulation')showPlayer(segments[active]);
      },{once:true});
    }
    return transport;
  }
  gallery('homes','sim',homes);
  gallery('runs','demo',demos);
  const options=$('#movie-options');
  const movies=[
    {file:'media/reel/highlights',poster:'media/reel/poster.webp',title:['Highlights','集锦'],duration:57},
    ...demos.map(d=>({...d,file:'media/demo/'+d.id}))
  ];
  options.innerHTML=movies.map((d,i)=>'<button aria-pressed="'+(i===0)+'"></button>').join('');
  const trailer=new Transport({root:'#film-modal',video:'#trailer',bar:'#movie-controls',full:'film-modal',
    source:movies[0].file+'.mp4',duration:movies[0].duration,loop:false,auto:false,rates:[1,.5,2]});
  const buttons=$$('button',options);
  onlang(()=>buttons.forEach((b,i)=>b.textContent=T(movies[i].title)));
  function selectDemo(i){
    buttons.forEach((b,n)=>pressed(b,n===i));
    const {file,poster,duration}=movies[i];
    trailer.change(file+'.mp4',poster||file+'.webp',duration);
  }
  buttons.forEach((b,i)=>b.onclick=()=>selectDemo(i));
  $('#watch').onclick=()=>{selectDemo(0);showDialog($('#film-modal'),$('.watch-img'))};
  $('#trailer').onclick=()=>trailer.toggle();
})();
