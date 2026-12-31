/* One household delivery, with the recorded camera motion in clip space.
   The two inset cameras, task log, route and live view use the same frame. */
(() => {
  'use strict';
  const { $, $$, T, asset, clock, pressed, onlang, label, motion, clamp, Transport,
          cameraKit, roomKit, popCameras, cameraSync, stance }=window.RA;
  const {orbit,mix,halfPi}=cameraKit;
  const root=$('#nav-player'), host=$('.flight-view'), film=$('#nav-film'), layer=$('#scene');
  const canvas=$('#course'), glass=canvas.getContext('2d');
  let ctx=glass, plane=null,ink=null, lastInk=-1,matte=null, mattePromise;
  let presented=null;
  const companions=[$('#ego'),$('#range')];
  const feeds=cameraSync(film,companions);
  const closeCamera=popCameras(root);
  const log=$('#mission-log'),response=$('#response'),fold=$('#task-fold'),panelKey=$('#panels');
  const cues=$('.nav-cues'),tasks=$('#checkpoints');
  const model=HOME_TRACKS.detour, fps=model.fps, track=model.track, last=track.length-1;
  const path=track.map(row=>row[0]),crossing=track.map(row=>row[1]);
  const display=G1_STANCES.detour.events[0],duration=stance.duration('detour');
  const comparison=RA.encounter(model);
  const sceneTime=t=>stance.sceneTime('detour',t);
  const phases=[
    [0,['Walk','出发'],['Leave the dining area','抱着小熊出发'],['I’m carrying the bear into the living room.','我抱着小熊往客厅走。']],
    [1.875,['Yield','避让'],['Make room for the walker','侧移，绕过行人'],['Someone’s walking toward me.','前面有人走来。']],
    [display.observe/fps,['Observe','观察'],['Check the recipient’s facing','观察接收人朝向'],['I can see which way you’re facing.','现在看清你朝哪边了。']],
    [display.depart/fps,['Approach','走近'],['Step into the chosen pose','走向选中的站位'],['I’ll walk up to you from the front.','我走到你面前。']],
    [display.arrival/fps,['Deliver','交接'],['Hand over the bear','递出小熊'],['I’m in position. Here’s the bear.','到位了，现在递出小熊。']]
  ];
  const readout=$('.policy-reading',root),speech=$('.request-text',root);
  const direction=$('output',readout),arrow=$('path',readout);
  function showTravel(t,sample){
    const active=t<model.stop;
    readout.hidden=!active;speech.hidden=active;
    if(!active)return;
    const [vx,vy]=model.travel[sample];
    const side=Math.abs(vy)>Math.abs(vx);
    const moving=Math.hypot(vx,vy)>.09;
    const value=!moving?T('Holding position','站定'):side?
      (vy<0?T('Sidestep right','向右侧移'):T('Sidestep left','向左侧移')):
      vx<0?T('Step back','向后退'):T('Move forward','向前走');
    if(direction.textContent!==value)direction.textContent=value;
    const deg=Math.atan2(-vy,vx)*180/Math.PI;
    arrow.setAttribute('transform','rotate('+deg+' 21 21)');
    arrow.style.opacity=moving?'1':'0';
  }
  // Derive speed from the horizontal root track, in simulation time.
  // A 1/6-second window suppresses quantization in the exported positions.
  const speed=path.map((row,i)=>{
    const a=Math.max(0,i-2),b=Math.min(last,i+2);
    return Math.hypot(path[b][0]-path[a][0],path[b][1]-path[a][1])*fps/(b-a);
  });
  const peak=Math.max(...speed),gauge=$('.pace i',root);
  const speedText=$$('.walk-compact,.walk-value',root);
  let lastSpeed=-1;
  let player,current=-1,done=false,expanded=true,panels=true,plan=true,through=true,follow=true,angle='angle',manual=null;
  // Use the space under the two cameras while someone crosses the left HUD.
  // Keep the expanded task list clear of the approaching walker and the poses.
  const clearWindows={
    angle:[[14,75],[148,188],[222,314]],
    side:[[0,303]],
    front:[[203,304]],
    top:[[0,394]]
  };
  const mission=$('.mission',root),summary=document.createElement('span');
  summary.className='compact-step';
  fold.insertBefore(summary,$('.walk-compact',fold));
  let pinned=null,overlayHud=false,compact=false;
  function fitTask(force=false){
    const f=Math.floor(time*fps+.0001);
    root.classList.toggle('front-angle',overlayHud&&angle==='front'&&!manual&&width<=height*2.23);
    const dock=pinned===null&&overlayHud&&!manual&&zoom===1&&
      clearWindows[angle]?.some(([a,b])=>f>=a&&f<=b);
    const open=pinned??!dock;
    if(!force&&dock===compact&&open===expanded)return;
    const moving=compact!==dock;
    compact=dock;expanded=open;
    fold.setAttribute('aria-expanded',String(open));
    root.classList.toggle('dock-log',compact);
    root.classList.toggle('log-closed',!open);
    log.inert=!open;
    // Do not draw the full checklist for a frame over the camera feeds.
    if(moving&&!motion.matches&&panels){
      mission.animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'none'}],
        {duration:250,easing:'ease-out'});
    }
  }
  let zoom=1,mag=1,room=null,engine=null,failed=false,live=false,time=0,lastDraw=0,job=0;
  let width=0,height=0,aspect=16/9,density=1;
  const smooth=(v,a,b)=>{const f=clamp((v-a)/(b-a),0,1);return f*f*(3-2*f)};
  const frame=t=>clamp(Math.floor(sceneTime(t)*fps+.0001),0,last);
  // Named angles are full-resolution Cycles cameras of this same performance.
  // Only the selected extra stream is decoded. Orbiting and changing the
  // cutaway hand control back to the interactive scene at the same timestamp.
  const angles=new Map();
  window.RA.views={};
  let desired=null,visible=null;
  const primary=()=>visible?.video||film;
  const mapping=()=>visible?.data||matte;
  const fittedWidth=()=>visible?.name==='top'?Math.min(width,height*16/9):Math.max(width,height*16/9);
  function addAngle(name){
    const video=document.createElement('video');
    video.dataset.src='media/nav/'+name+'.mp4';
    video.className='angle-film';
    video.setAttribute('aria-hidden','true');
    video.muted=true;video.playsInline=true;video.disablePictureInPicture=true;
    video.preload='none';video.hidden=true;
    film.after(video);
    const take={video,name,frame:null,data:null,unavailable:false};
    angles.set(name,take);
    const fail=()=>{
      take.unavailable=true;
      if(desired===take){loadAngle();request()}
    };
    video.addEventListener('error',fail);
    // Ignore any cached angle that belongs to a different edit. Use
    // the synchronized 3D camera until a matching take is available.
    video.addEventListener('loadedmetadata',()=>{
      if(Number.isFinite(video.duration)&&Math.abs(video.duration-duration)>1/fps)fail();
    });
    for(const name of ['loadeddata','seeked','canplay','playing']){
      video.addEventListener(name,()=>{if(take===desired)request()});
    }
    if(video.requestVideoFrameCallback){
      const arrived=(_,frame)=>{
        take.frame=frame.mediaTime;
        if(take===visible||take===desired)request();
        video.requestVideoFrameCallback(arrived);
      };
      video.requestVideoFrameCallback(arrived);
    }
    cameraKit.loadScript('camera-'+name+'.js').then(()=>{
      const data=window.RA.views[name];
      data.knots=new Uint16Array(cameraKit.readBytes(data.outlines));
      take.data=data;request();
    }).catch(fail);
    return take;
  }
  function loadAngle(){
    let name=!manual&&through&&zoom>=1&&angle!=='angle'&&
      (angle==='top'?!follow:follow)?angle:'';
    let next=name?(angles.get(name)||addAngle(name)):null;
    if(next?.unavailable)next=null;
    if(next===desired)return;
    if(desired){
      desired.video.pause();
      companions.length=2;
      clearTimeout(desired.watch);
    }
    desired=next;
    if(next){
      next.timeout=false;
      next.watch=setTimeout(()=>{next.timeout=true;request()},1400);
      companions.push(next.video);
      if(!film.hasAttribute('src'))player.load();
      feeds(player,true);
    }
  }
  function holdFrame(){
    if(live||motion.matches)return;
    const source=primary();
    if(source.readyState<2||!source.videoWidth)return;
    const still=document.createElement('canvas');
    still.className='camera-cut';still.setAttribute('aria-hidden','true');
    still.width=canvas.width;still.height=canvas.height;
    const image=still.getContext('2d');
    const w=fittedWidth()*mag*density,h=w*9/16;
    image.fillStyle='#e9ebed';image.fillRect(0,0,still.width,still.height);
    image.drawImage(source,(still.width-w)*.5,(still.height-h)*.5,w,h);
    image.drawImage(canvas,0,0);
    $('.camera-cut',host)?.remove();
    host.append(still);
    const cut=still.animate([
      {opacity:1,transform:'scale(1)',clipPath:'inset(0)'},
      {opacity:.87,transform:'scale(1.012)',clipPath:'inset(0 12% 0 0)',offset:.24},
      {opacity:0,transform:'scale(1.044)',clipPath:'inset(0 100% 0 0)'}
    ],{duration:455,easing:'cubic-bezier(.25,.63,.21,1)'});
    cut.onfinish=cut.oncancel=()=>still.remove();
  }
  function useAngle(){
    const loaded=desired&&(desired===visible||(desired.data&&desired.video.readyState>=2&&
      !desired.video.seeking&&Math.abs(desired.video.currentTime-time)<.135));
    // Keep the outgoing picture while buffering. A slow or absent preset
    // still has its corresponding live camera.
    const waiting=desired&&!loaded&&!desired.timeout;
    const next=loaded?desired:waiting?visible:null;
    if(next!==visible){
      if(next||!needsModel())holdFrame();
      if(visible)visible.video.hidden=true;
      visible=next;
      if(visible){
        clearTimeout(visible.watch);
        visible.video.hidden=false;
        visible.video.classList.toggle('overhead',visible.name==='top');
      }
    }
    const mode=visible?.name||'angle';
    if(host.dataset.camera!==mode)host.dataset.camera=mode;
    return !visible&&(!waiting||live)&&needsModel()&&!!room;
  }

  if(film.requestVideoFrameCallback){
    const reveal=(now,info)=>{
      presented=info.mediaTime;
      request();
      film.requestVideoFrameCallback(reveal);
    };
    film.requestVideoFrameCallback(reveal);
  }
  const dismiss=()=>{if(root.classList.contains('watch-feed'))closeCamera()};
  const tabs=phases.map(([t],i)=>{
    const b=document.createElement('button');
    b.onclick=()=>{dismiss();player.seek(t);if(!player.wants)player.toggle()};
    cues.append(b);
    const item=document.createElement('li');
    item.innerHTML='<i><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg></i><span></span>';
    tasks.append(item);
    return {b,item};
  });
  function updateTask(t,force=false){
    const k=phases.reduce((old,p,i)=>t+.0001>=p[0]?i:old,0);
    const u=sceneTime(t);
    const complete=u>=19.2;
    if(k!==current||complete!==done||force){
      current=k;done=complete;
      summary.textContent=T(phases[k][1]);
      tabs.forEach(({b,item},i)=>{
        pressed(b,i===k);
        item.classList.toggle('checked',i<k||complete);
        item.classList.toggle('working',i===k&&!complete);
        if(i===k)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
      });
    }
    const sample=frame(t);
    showTravel(t,sample);
    if(force||lastSpeed!==sample){
      lastSpeed=sample;
      const value=speed[sample],rate=value/peak;
      const text=rate<.075?T('Still','站定'):rate<.37?T('Slow','慢行'):T('Moving','行走');
      for(const meter of speedText)if(meter.textContent!==text)meter.textContent=text;
      gauge.style.setProperty('--speed',rate.toFixed(3));
    }
    const message=complete?T('The bear is in your arms.','小熊已经交到你手里了。'):
      k===1&&u>=5.75?T('He’s clear. I’ll round the table.','已经错开了，我绕过茶几。'):
      k===1&&u>=4.125?T('I’ll turn and pass behind him.','我转向，从他身后通过。'):
      k===1&&u>=2.45?T('I’ll step back and move aside.','我先后撤，侧移让出通道。'):
      k===2&&u>=display.select/fps?T('The blue pose faces you. I’ll use that one.','蓝色站位正对着你，我选这里。'):
      k===2&&u>=display.generate/fps?T('I’m comparing places to stand.','我在比较几个交接站位。'):
      T(phases[k][3]);
    if(response.textContent!==message){
      response.textContent=message;
      if(!motion.matches&&!force&&expanded&&panels){
        response.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:370,easing:'ease-out'});
      }
    }
  }
  function ui(){
    $$('[data-view]',root).forEach(b=>pressed(b,!manual&&angle===b.dataset.view));
    pressed($('#follow'),follow);pressed($('#plan'),plan);pressed($('#through'),through);pressed(panelKey,panels);
    $('#zoom-in').disabled=zoom>=2.14;$('#zoom-out').disabled=zoom<=(failed?1:.68);
    fitTask(true);
    root.classList.toggle('panels-off',!panels);
    root.classList.toggle('no-plan',!plan);
    $('.views-pair').inert=!panels;$('.mission').inert=!panels;
    if(!plan)glass.clearRect(0,0,width,height);
    if(plane)plane.visible=plan;
  }
  fold.onclick=()=>{pinned=!expanded;ui();request()};
  panelKey.onclick=()=>{dismiss();panels=!panels;ui();request()};
  $('#plan').onclick=()=>{plan=!plan;ui();request()};
  $('#follow').onclick=()=>{follow=!follow;updateView()};
  $('#through').onclick=()=>{through=!through;updateView()};
  const select=name=>{
    manual=null;angle=name;
    follow=name!=='top';zoom=1;
    if(name==='angle')through=true;
    updateView();
  };
  $$('[data-view]',root).forEach(b=>b.onclick=()=>select(b.dataset.view));
  // This is the Cycles camera expressed as a spherical orbit about the G1.
  function shot(root,t){
    const h=smooth(t,1.33,7.53),r=smooth(t,6,10);
    const u=smooth(t,1.36,4.03)*(1-smooth(t,5.31,8.185)),meet=smooth(t,9.45,11.57);
    const lift=smooth(t,2.43,4.52)*(1-smooth(t,5.23,7.52));
    const lock=smooth(t,.86,2.61)*(1-smooth(t,5.06,7.58));
    const cx=mix(root[0],4.875,lock),cy=mix(root[1],1.617,lock);
    const focus=[cx-.109-.197*u-.209*meet+.21*lift,cy+.054+.276*u-.31*lift,.737+.058*u+.084*meet-.159*lift];
    const dx=cx-1.98+2.7*h-.058*meet+.34*u+1.856*lift-focus[0];
    const dy=cy-2.38-.34*h-.797*u-.179*meet+.787*lift-focus[1];
    const dz=2.475+.873*h-.808*r+.446*u+1.45*lift-focus[2];
    const radius=Math.hypot(dx,dy,dz)*(34.5/(34.5+.87*u));
    return {az:Math.atan2(dy,dx),el:Math.atan2(dz,Math.hypot(dx,dy)),focus,radius};
  }
  function poseAt(p,wide){
    if(stance.state("detour",time).planning&&(follow||angle==='top'&&!manual)){
      const q=stance.preview('detour',angle,time,wide,room.camera.fov);
      if(manual)[q.az,q.el]=manual;
      return {...q,radius:q.radius/zoom,cutaway:through};
    }
    const u=sceneTime(time);
    const shotView=shot(p,u);
    let az=shotView.az,el=shotView.el,focus=shotView.focus,radius=shotView.radius;
    const meet=smooth(u,7.7,11.2);
    if(angle==='front'){
      const bend=smooth(u,.70,3.18)*(1-smooth(u,4.30,7.053));
      const lift=smooth(u,.85,2.782)*(1-smooth(u,5.731,8.078));
      az=-Math.PI-1.252*bend+.979*smooth(u,6.027,9.641);
      el=.256+.789*lift+.105*meet;radius=3.66+.46*lift-.117*meet;
    }
    if(angle==='side'){
      const bend=smooth(u,1.025,4.349)*(1-smooth(u,4.972,7.812));
      az=-halfPi+.911*bend+.079-.11*meet;
      const rise=smooth(u,3.96,5.445)*(1-smooth(u,5.97,7.71));
      el=.252+.189*bend+.059*meet+.488*rise;radius=3.65+.436*bend-.18*meet;
    }
    if(angle==='top'){az=-halfPi;el=halfPi-.001;radius=5.3}
    if(angle!=='angle'||manual){
      const offset=angle==='top'?0:meet;
      focus=[p[0]-.316*offset,p[1],.725+.096*offset];
    }
    // Match the front film's wider composition while following both subjects.
    // An orbit remains centred on G1 so dragging the camera stays predictable.
    if(angle==='front'&&!manual&&follow){
      const f=time*fps+72;
      const pan=(a,b)=>.5-.5*Math.cos(Math.PI*clamp((f-a)/(b-a),0,1));
      const entry=pan(106,163)*(1-pan(216,283)),cross=pan(160,217)*(1-pan(224,274));
      const exit=pan(214,256)*(1-pan(269,305));
      radius/=1-.11*entry-.163*cross-.115*exit;
      const dx=.076*pan(108,153)*(1-pan(178,212))+.043*pan(222,246)*(1-pan(252,278))-.05*exit;
      const dy=.008*entry+.189*cross+.021*exit;
      const span=radius*36/34.5;
      const x=span*dx,y=span*dy*9/16;
      focus[0]-=x*Math.sin(az)+y*Math.sin(el)*Math.cos(az);
      focus[1]+=x*Math.cos(az)-y*Math.sin(el)*Math.sin(az);
      focus[2]+=y*Math.cos(el);
    }
    if(manual)[az,el]=manual;
    if(!follow){
      focus=[4.03,2.165,.26];
      radius=Math.max(8.54,14.97/wide)*(angle==='top'?1.03:1.132);
      if(angle==='top'){
        // Reserve space for the left task log. The entire journey stays in
        // one fixed map while the robot and pedestrian move through it.
        focus=[3.43,2.175,.16];
        radius=Math.max(9.79,17.405/wide);
      }
      if(!manual&&angle!=='top'){
        az=angle==='side'?-halfPi:angle==='front'?-Math.PI:-2.01;el=.797;
      }
    }
    return {az,el,focus,radius:radius/zoom,cutaway:through};
  }
  function scale(factor){
    zoom=clamp(zoom*factor,failed?1:.68,2.14);
    if(Math.abs(zoom-1)<.002)zoom=1;
    updateView();
  }
  $('#zoom-in').onclick=()=>scale(1.16);
  $('#zoom-out').onclick=()=>scale(1/1.16);
  orbit(layer,(dx,dy)=>{
    if((dx===0&&dy===0)||failed)return;
    const pose=poseAt(path[frame(time)],aspect);
    manual=[pose.az-dx*.008,clamp(pose.el+dy*.006,.09,halfPi-.002)];
    updateView();
  },scale);
  layer.addEventListener('dblclick',()=>select('angle'));
  layer.addEventListener('keydown',event=>{
    if(event.key==='Home'){event.preventDefault();select('angle')}
  });
  function needsModel(){return !failed&&(!!manual||angle!=='angle'||!follow||!through||zoom<.999)}
  function prepare(){
    prepareMasks();
    if(engine||failed)return;
    engine=roomKit.prepare('detour').then(human=>{
      const instance=new roomKit.Home(layer);instance.setRoom('detour',human);
      const decal=document.createElement('canvas');decal.width=1230;decal.height=660;
      ink=decal.getContext('2d',{willReadFrequently:!!window.RA.SoftRenderer});
      const texture=new THREE.CanvasTexture(decal);texture.encoding=THREE.sRGBEncoding;
      texture.generateMipmaps=false;texture.minFilter=THREE.LinearFilter;
      plane=new THREE.Mesh(new THREE.PlaneGeometry(8.2,4.4),
        new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false}));
      plane.position.set(4.10,2.20,.018);plane.renderOrder=1;plane.visible=plan;
      instance.scene.add(plane);
      room=instance;
      room.camera.fov=2*Math.atan(36*9/32/34.5)*180/Math.PI;
      room.camera.updateProjectionMatrix();
      room.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()});
      room.renderer.domElement.addEventListener('webglcontextrestored',()=>{
        failed=false;root.classList.remove('flat-only');select('angle');
      });
      root.classList.remove('preparing');
      request();
    }).catch(fallback);
  }
  // If WebGL is disabled, keep both sensors, the route and the calibrated film.
  const atlas=document.createElement('img');atlas.alt='';atlas.className='nav-atlas';
  function fallback(){
    failed=true;root.classList.remove('preparing');root.classList.add('flat-only');
    host.insertBefore(atlas,layer);
    atlas.src=asset('media/sim/detour-map.webp');
    manual=null;follow=angle!=='top';through=true;live=false;zoom=Math.max(1,zoom);
    root.classList.remove('is-live');
    label(layer,'Simulation playback. Use the top view for a floor plan.','仿真回放，可切换俯视图查看平面路线。');
    updateView();
  }
  function updateView(){
    dismiss();
    ui();
    loadAngle();
    const top=failed&&angle==='top'&&!desired;
    root.classList.toggle('atlas',top);
    if(needsModel()&&!room){root.classList.add('preparing');prepare()}
    request();
  }
  function resize(){
    width=host.clientWidth;height=host.clientHeight;
    if(!width||!height)return;
    overlayHud=getComputedStyle(mission).position==='absolute';
    fitTask();
    aspect=width/height;
    density=Math.min(devicePixelRatio||1,2,2160/width);
    canvas.width=Math.round(width*density);canvas.height=Math.round(height*density);
    ctx.setTransform(density,0,0,density,0,0);
    request();
  }
  // Projection is calibrated to the 16:9 plate, including the crop on phones.
  function projector(index){
    if(ctx===ink)return ([x,y])=>[x*150,(4.4-y)*150];
    if(failed&&!visible&&angle==='top'){
      const [cx,cy,w]=model.center, ratio=Math.min(width,height*16/9)*mag/w;
      return ([x,y])=>[width*.5+(x-cx)*ratio,height*.5-(y-cy)*ratio];
    }
    const p=(visible?.data.projection||window.COURSE)[index],w=fittedWidth()*mag,h=w*9/16;
    return ([x,y,z=.016])=>{
      const d=p[12]*x+p[13]*y+p[14]*z+p[15];
      if(d<.025)return null;
      return [width*.5+w*(p[0]*x+p[1]*y+p[2]*z+p[3])/(2*d),
              height*.5-h*(p[4]*x+p[5]*y+p[6]*z+p[7])/(2*d)];
    };
  }
  function prepareMasks(){
    if(!mattePromise)mattePromise=cameraKit.loadScript('occlusion.js').then(()=>{
      matte=window.FILM_OCCLUSION;
      matte.knots=new Uint16Array(cameraKit.readBytes(matte.outlines));
      request();
    }).catch(()=>{mattePromise=null});
  }
  // The same geometry used by Cycles masks out the route where it passes
  // under a foot, behind a leg or below the dining room furniture.
  function subtractSilhouettes(index){
    const matte=mapping();
    if(!matte||failed&&!visible&&angle==='top')return;
    const scale=fittedWidth()/matte.width*mag;
    const ox=(width-matte.width*scale)*.5,oy=(height-matte.height*scale)*.5;
    ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';
    ctx.translate(ox,oy);ctx.scale(scale,scale);ctx.beginPath();
    const {knots:p,index:offset}=matte;
    for(let k=offset[index];k<offset[index+1];){
      const n=p[k++];
      for(let i=0;i<n;i++){
        const x=p[k++]+.5,y=p[k++]+.5;
        if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');ctx.restore();
  }
  function overlay(index,toFloor=false){
    if(!plan)return;
    if(index<0){
      if(toFloor){ink.clearRect(0,0,1230,660);plane.material.map.needsUpdate=true;lastInk=-1}
      else glass.clearRect(0,0,width,height);
      return;
    }
    if(toFloor&&lastInk===index)return;
    ctx=toFloor?ink:glass;
    ctx.clearRect(0,0,toFloor?1230:width,toFloor?660:height);
    const project=projector(index);
    const dpr=toFloor?.9:clamp(width/1190,.69,1.6),t=index/fps;
    ctx.lineJoin='round';ctx.lineCap='round';
    function draw(pts,color,breadth,alpha=1,dash=[],speed=0,glow=false){
      if(alpha<.005||pts.length<2)return;
      ctx.save();ctx.beginPath();
      let begun=false;
      for(const pt of pts){
        const v=project(pt);
        if(!v||Math.abs(v[0])>width*7||Math.abs(v[1])>height*7){begun=false;continue}
        if(!begun){ctx.moveTo(...v);begun=true}else ctx.lineTo(...v);
      }
      ctx.setLineDash(dash.map(a=>a*dpr));ctx.lineDashOffset=-speed*dpr*(motion.matches?0:t);
      ctx.globalAlpha=alpha;ctx.lineWidth=(breadth+2.2)*dpr;ctx.strokeStyle='#0e1817a6';
      if(glow){ctx.shadowColor='#10291b42';ctx.shadowBlur=dpr*7}
      ctx.stroke();ctx.shadowBlur=0;ctx.strokeStyle=color;ctx.lineWidth=breadth*dpr;ctx.stroke();ctx.restore();
    }
    const circle=(q,r,begin=0,end=2*Math.PI,steps=56)=>{
      const pts=[];
      for(let k=0;k<=steps;k++){
        const phi=mix(begin,end,k/steps);
        pts.push([q[0]+Math.cos(phi)*r,q[1]+Math.sin(phi)*r,.019]);
      }
      return pts;
    };
    const future=smooth(t,1.64,2.4),personFade=1-smooth(t,6.21,7.15);
    const current=path[index],walker=crossing[index];
    const gap=Math.hypot(current[0]-walker[0],current[1]-walker[1]);
    // Keep both ground markers distinct when the bodies are side by side.
    const footprint=1-.118*(1-smooth(gap,.596,.837));
    // Yaw is the third field of a route sample, not its elevation.
    const flat=a=>[a[0],a[1],.019];
    const routeColor='#a3ed9e';
    const base=model.direct.map(flat);
    draw(base,'#ffffff',2.45,(1-smooth(t,4.77,6.49))*(1-.18*future),[7.5,7.8],0);
    const targetEnd=index<display.select?display.observe:display.arrival;
    if(index<targetEnd){
      const remaining=path.slice(index,targetEnd+1).map(flat);
      draw(remaining,'#d4f4d2',2.75,future*.9,[1.5,8.4],12.9);
      
    }
    draw(path.slice(0,Math.min(index+1,targetEnd+1)).map(flat),routeColor,3.78,.98,[],0,true);
    if(personFade>.02){
      const leaves=crossing.slice(Math.max(39,index-31),index+1).map(flat);
      draw(leaves,'#ebc6e6',2.18,.78*personFade,[2,5.5]);
      draw(circle(walker,.249*footprint),'#f4add4',2.15,.98*personFade);
      // The short pedestrian arrow rides on the floor. Its tip is a sample of
      // the same curved walk, so it turns through the doorway with him.
      const guide=smooth(t,1.69,2.3)*(1-smooth(t,5.42,6.05));
      if(guide>.01){
        const tip=Math.min(index+18,last),tipAt=flat(crossing[tip]);
        const points=crossing.slice(index+6,tip+1).map(flat);
        const end=points.at(-4);
        const a=Math.atan2(tipAt[1]-end[1],tipAt[0]-end[0]);
        const fin=sign=>[tipAt[0]-.115*Math.cos(a+sign*.54),tipAt[1]-.115*Math.sin(a+sign*.54),.019];
        draw(points,'#f4b1d7',2.32,.89*guide);
        draw([fin(1),tipAt,fin(-1)],'#f4b1d7',2.65,guide);
      }
    }
    // The arrow follows the measured displacement in the replay.
    const fwd=current[2];
    const [vx,vy]=model.travel[index],magnitude=Math.hypot(vx,vy);
    if(magnitude>.035&&t<model.stop){
      const a=fwd+Math.atan2(vy,vx),size=.329+.34*magnitude;
      const point=(d,turn=0)=>[current[0]+d*Math.cos(a+turn),current[1]+d*Math.sin(a+turn),.022];
      const tip=point(size);
      const fin=sign=>[tip[0]-.117*Math.cos(a+.56*sign),tip[1]-.117*Math.sin(a+.56*sign),.022];
      draw([point(.26*footprint),tip],'#c3f9ba',3.85,.98);
      draw([fin(-1),tip,fin(1)],'#cdf6bd',3.65,.98);
    }
    draw(circle(current,.252*footprint),'#b4f3b2',2.45,1,[],0,true);
    draw(circle(current,.295*footprint,fwd-.49,fwd+.49,22),'#e7ffe4',3.8,1);
    if(failed&&!visible&&angle==='top'){
      for(const [pt,color] of [[current,routeColor],[walker,'#f4add4'],[model.recipient,'#ffffff']]){
        const p=project(pt);ctx.beginPath();ctx.arc(...p,6*dpr,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
        ctx.strokeStyle='#18201d';ctx.lineWidth=1.5*dpr;ctx.stroke();
      }
    }
    if(toFloor){plane.material.map.needsUpdate=true;lastInk=index}
    else subtractSilhouettes(index);
    ctx=glass;
  }
  function draw(now){
    job=0;
    if(!width||!height)return;
    const dt=Math.min(94,Math.max(1,now-lastDraw));lastDraw=now;
    const alpha=motion.matches?1:1-Math.exp(-dt*.0121);
    const target=useAngle();
    const exposure=visible?visible.frame:presented;
    const clock=visible?visible.video.currentTime:time;
    const sampleTime=exposure!=null&&!primary().seeking&&Math.abs(exposure-clock)<.105?exposure:clock;
    const i=frame(sampleTime),routeIndex=i;
    const viewTime=Math.floor(sampleTime*fps+.0001)/fps;
    let moving=false;
    if(target&&!live){
      const initial=stance.state("detour",time).planning?poseAt(path[i],aspect):shot(path[i],sceneTime(time));
      room.az=null;
      room.render(viewTime,1,()=>({...initial,radius:initial.radius/mag,cutaway:true}),true);
    }
    if(target) {
      if(!live)glass.clearRect(0,0,width,height);
      overlay(routeIndex,true);
      moving=room.render(viewTime,alpha,poseAt);
    }else{
      mag=mix(mag,Math.max(1,zoom),alpha);
      if(Math.abs(mag-Math.max(1,zoom))<.0003)mag=Math.max(1,zoom);else moving=true;
      const active=primary();
      active.style.transform='scale('+mag+')';atlas.style.transform=active.style.transform;
    }
    if(target!==live){
      live=target;
      root.classList.toggle('is-live',live);
      if(!motion.matches)layer.animate([{opacity:live?0:1},{opacity:live?1:0}],{duration:310,easing:'ease-out'});
    }
    if(!live)overlay(routeIndex);
    if(moving)request();
  }
  function request(){if(!job)job=requestAnimationFrame(draw)}
  new ResizeObserver(resize).observe(host);
  addEventListener('ra-material',request);
  addEventListener('ra-arrive',request);
  function tick(t,d,p){
    time=t;
    fitTask();
    updateTask(t);
    comparison(t,p);
    feeds(p);
    request();
  }
  // Review a particular instant without the first autoplay advancing past
  // it. Gallery links keep their own timestamp when visiting other chapters.
  const query=location.hash==='#navigation'?new URLSearchParams(location.search):null;
  const at=query?.has('scene')?null:query?.get('at');
  const still=/^\d+(?:\.\d+)?$/.test(at)&&Number(at)<duration;
  player=new Transport({root:'#nav-player',video:'#nav-film',bar:'#nav-controls',full:'nav-player',duration,
    auto:!still,state:p=>feeds(p,true),tick,rates:[1,.5]});
  if(still){
    if(query.get('rate')==='0.5')player.rate=.5;
    player.sync();
    player.seek(Number(at));
    // A link to a paused frame should show either the entire introduction
    // and player together, or start at the controls on shorter screens.
    // Measure the final layout rather than the animated entry transform.
    const layoutTop=el=>{
      let y=0;
      for(;el;el=el.offsetParent)y+=el.offsetTop;
      return y-scrollY;
    };
    const alignReview=()=>{
      if(location.hash!=='#navigation'||player.wants||document.fullscreenElement||root.classList.contains('pseudo-full'))return;
      const header=$('#header').offsetHeight,top=layoutTop(root),bottom=top+root.offsetHeight;
      const heading=layoutTop($('#navigation .intro'));
      if(heading>=header+6&&bottom<=innerHeight-8)return;
      const room=innerHeight-header;
      const include=bottom-heading<=room-20;
      const y=include ? heading-Math.min(26,(room-bottom+heading)/2) : top-8;
      window.scrollTo({top:scrollY+y-header,behavior:'instant'});
    };
    let opened=false;
    window.addEventListener('pageshow',()=>{
      // WebKit can finish the initial fragment scroll after pageshow.
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        opened=true;
        alignReview();
      }));
    },{once:true});
    onlang(()=>{
      if(!opened||location.hash!=='#navigation')return;
      const box=root.getBoundingClientRect();
      if(box.top>-innerHeight*.22&&box.top<innerHeight*.5&&box.bottom>innerHeight*.42)
        requestAnimationFrame(alignReview);
    });
  }
  onlang(()=>{
    tabs.forEach(({b,item},i)=>{
      b.textContent=T(phases[i][1]);
      $('span',item).textContent=T(phases[i][2]);
    });
    updateTask(time,true);
    ui();
  });
  // Preload the interactive room near its chapter, without blocking first paint.
  const approach=new IntersectionObserver(entries=>{
    if(!entries[entries.length-1].isIntersecting)return;
    prepareMasks();
    if(navigator.connection?.saveData)return;
    approach.disconnect();prepare();
  },{rootMargin:'40% 0px 45%'});
  approach.observe(root);
  resize();player.draw();
  window.RA.navigation=player;
  // A review link can open directly on a filmed camera at the requested
  // instant. Ignore gallery links and unknown values, including file names.
  const firstView=query?.get('view');
  if(!query?.has('scene')&&['front','side','top'].includes(firstView))select(firstView);
})();
