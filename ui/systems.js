/* Continuous architecture schematic. Both renderers read the same rigid
   G1 link transforms. Cameras and map share one periodic, obstacle-only route. */
(() => {
  'use strict';
  const { $, $$, asset, T, onlang, label, translate, icon, clamp, clock, motion, pressed, Transport, cameraKit, cameraSync, popCameras }=window.RA;
  const { View,ring3,orbit,gridFloor,init3D,loadScript,readBytes,halfPi }=cameraKit;
  const trace=window.SYSTEM_TRACE;
  // A fixed centre for each lane keeps the hip and knee signals apart
  // even when their angles have opposite signs. All angles use the same
  // vertical gain, as do the two velocity components. Numeric values are
  // absolute. Scaling is constant across playback, rotation and scrubbing.
  const lanes=trace.samples[0].map((_,j)=>{
    const channel=trace.samples.map(frame=>frame[j]);
    const min=Math.min(...channel),max=Math.max(...channel);
    return {mid:(min+max)/2,half:(max-min)/2};
  });
  const scales=[Math.max(...lanes.slice(0,2).map(s=>s.half)),Math.max(...lanes.slice(2).map(s=>s.half))];
  const fields=[['Shoulder','肩关节'],['Elbow','肘关节'],['Hip','髋关节'],['Knee','膝关节'],['Ankle','踝关节']];
  const joints=[36,39,8,11,12],forwardInk='#355f47',lateralInk='#8e657c',ink='#23282c';
  const canvas=$('#traces'), g=canvas.getContext('2d');
  const lab=$('#lab'), feeds=cameraSync(lab,[$('#depth')]), board=$('#system-board'), plot=$('#signals');
  const subject=$('#joint-replay'),container=$('#lab-screen'),slot=$('.lab-slot');
  let W=1,H=1,L=1,R=1,Y=1,h=1,compact=false,markers=[],focus=-1,shown=false,lastDraw=-1;
  let flyingAspect=0,opening=0;
  const frameRadius=aspect=>Math.max(2.39+.085*opening,1.447/(flyingAspect||aspect));
  const aimHeight=()=>.619+.064*opening;
  let player, tick=0,model=null,az=-.89,el=.108,boot=false;
  popCameras(board);
  const mix=(a,b,t)=>a+(b-a)*t;
  const localize=(v,w,h)=>[(v.x*.5+.5)*w,(.5-v.y*.5)*h];
  // A small contact grid translates under the anchored pelvis.
  class Articulation extends View {
    constructor(){
      // Render the central stage only. A widescreen hand-off has empty
      // margins, so this puts more of the pixel budget on G1's silhouette.
      const mount=document.createElement('div');
      mount.className='projection';
      subject.append(mount);
      super(mount);
      this.floor=gridFloor();this.scene.add(this.floor);
      this.orbit=ring3(.477,0x456753,.48,.005);
      this.orbit.position.z=.002;this.scene.add(this.orbit);
      this.orbit2=ring3(.502,0x60796c,.28,.0025);
      this.scene.add(this.orbit2);
      this.cursor=new THREE.Vector3();
      this.renderer.enableMotion?.();
      this.renderer.domElement.addEventListener('webglcontextlost',()=>{$('img',subject).hidden=false});
      this.renderer.domElement.addEventListener('webglcontextrestored',()=>paint(tick,true));
    }
    display(t,done){
      if(!this.size())return done([]);
      const f=clamp(t*trace.fps,0,trace.samples.length-1);
      this.robot.sample(window.POSE_SYSTEM,f);
      const tr=trace.xy[Math.floor(f)];
      const [dx,dy,yaw]=tr.map(x=>x*.001);
      const offX=(dx/trace.period*8)%1,offY=dy%1;
      this.floor.material.uniforms.origin.value.set(offX,offY);
      this.floor.position.set(-offX,-offY,0);
      this.floor.position.applyAxisAngle(new THREE.Vector3(0,0,1),-yaw);
      this.floor.rotation.z=-yaw;
      this.look([.006,0,aimHeight()],az,el,frameRadius(this.camera.aspect),1);
      const projected=joints.map(j=>{
        const point=this.robot.links[j].getWorldPosition(this.cursor).project(this.camera);
        return localize(point,this.width,this.height);
      });
      const submitted=()=>{$('img',subject).hidden=true;done(projected)};
      if(this.renderer.present)this.renderer.present(this.scene,this.camera,submitted);
      else{this.renderer.render(this.scene,this.camera);submitted()}
    }
  }
  // Devices without WebGL keep the same joint samples and use a projected
  // point cloud of G1's actual meshes. The chart always stays synchronized.
  class ProjectedActor {
    constructor(){
      this.canvas=document.createElement('canvas');this.ctx=this.canvas.getContext('2d');
      subject.append(this.canvas);this.obj=cameraKit.robot3D(false);
      this.camera=new THREE.PerspectiveCamera(39,1,.025,10);this.camera.up.set(0,0,1);
      this.cloud=[];
      this.obj.links.forEach((group,link)=>{
        group.children.forEach(ob=>{
          const a=ob.geometry?.attributes.position;
          if(!a||ob.material.transparent)return;
          const colors=ob.name.includes('head_link')||ob.name.includes('motor')?'#535b61':ob.material.color.r>.17?'#555e65':'#697277';
          const stride=a.count>100?5:2;
          ob.updateMatrix();
          let points=[];
          for(let i=0;i<a.count;i+=stride)points.push(new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(ob.matrix));
          this.cloud.push({group,link,colors,points});
        });
      });
      this.tmp=new THREE.Vector3();this.mx=new THREE.Matrix4();this.mat=new THREE.Matrix4();
    }
    display(t,done){
      const w=subject.clientWidth,h=subject.clientHeight;
      if(w<1||h<1)return done([]);
      const ctx=this.ctx;
      if(this.canvas.width!==w*1.5||this.canvas.height!==h*1.5){
        this.canvas.width=Math.round(w*1.5);this.canvas.height=Math.round(h*1.5);
        ctx.setTransform(1.5,0,0,1.5,0,0);
      }
      ctx.clearRect(0,0,w,h);
      this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
      const rr=frameRadius(this.camera.aspect);
      this.camera.position.set(Math.cos(az)*Math.cos(el)*rr,Math.sin(az)*Math.cos(el)*rr,aimHeight()+Math.sin(el)*rr);
      this.camera.lookAt(.006,0,aimHeight());this.camera.updateMatrixWorld();
      this.obj.sample(window.POSE_SYSTEM,t*trace.fps);this.obj.updateMatrixWorld(true);
      this.mx.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
      ctx.globalAlpha=.74;
      const width=clamp(h/252,.96,2.2);
      for(const {group,colors,points} of this.cloud){
        if(!group.visible)continue;
        ctx.fillStyle=colors;
        this.mat.multiplyMatrices(this.mx,group.matrixWorld);
        for(const point of points){
          const v=this.tmp.copy(point).applyMatrix4(this.mat);
          ctx.fillRect((v.x*.5+.5)*w,(.5-v.y*.5)*h,width,width);
        }
      }
      $('img',subject).hidden=true;
      done(joints.map(i=>localize(this.obj.links[i].position.clone().project(this.camera),w,h)));
    }
  }
  async function initialize(){
    if(boot)return;boot=true;
    try{
      const [accel]=await Promise.all([init3D(),loadScript('set-system.js')]);
      try{model=accel?new Articulation():new ProjectedActor()}
      catch(err){console.warn('Using G1 point view',err.stack);$('.projection',subject)?.remove();model=new ProjectedActor()}
      paint(tick,true);
      if(!window.G1_MOTION)await loadScript('g1-motion.js');
      inset=new window.RA.G1Inset((model.robot||model.obj).links,cameraKit.robotMeshes(window.G1_MOTION));
      paint(tick,true);
    }catch(error){console.warn('G1 model unavailable',error.message)}
  }
  const resize=()=>{
    const rect=board.getBoundingClientRect(),p=plot.getBoundingClientRect();
    const scale=Math.max(1.75,Math.min(devicePixelRatio||1,2));
    W=rect.width;H=rect.height;L=p.left-rect.left;Y=p.top-rect.top;R=L+p.width;h=p.height;
    compact=Y>h*.38;
    geometry();
    canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
    g.setTransform(scale,0,0,scale,0,0);paint(tick,true);
  };
  new ResizeObserver(resize).observe(board);
  new ResizeObserver(()=>paint(tick,true)).observe(subject);
  new IntersectionObserver(entries=>{
    shown=entries[entries.length-1].isIntersecting;
    if(shown){initialize();paint(tick,true)}
  },{rootMargin:'400px 0px 120px'}).observe(board);
  // The first scroll starts loading before the camera wipe. A stationary cover
  // does not need to fetch the rig, the pose data or a renderer.
  window.RA.jointFraming=(aspect,spread=0)=>{
    if(aspect&&!boot)initialize();
    const prev=frameRadius(1);
    flyingAspect=aspect;opening=spread;
    if(model&&Math.abs(frameRadius(1)-prev)>.003&&lab.paused)paint(tick,true);
  };
  orbit(subject,(dx,dy)=>{
    az-=dx*.011;el=clamp(el+dy*.008,-.19,.69);paint(tick,true);slot.classList.add('touched');
  });
  $('#recenter').onclick=()=>{
    const start=performance.now(),a=az,b=el;
    const d=Math.atan2(Math.sin(-.89-a),Math.cos(-.89-a));
    const frame=now=>{
      const q=motion.matches?1:1-(1-clamp((now-start)/490,0,1))**3;
      az=a+d*q;el=mix(b,.108,q);paint(tick,true);
      if(q<1)requestAnimationFrame(frame);else slot.classList.remove('touched');
    };
    requestAnimationFrame(frame);
  };
  function paint(t,redraw=false){
    if(!redraw&&((!shown&&!flyingAspect)||performance.now()-lastDraw<26))return;
    lastDraw=performance.now();
    if(model)model.display(t,points=>{markers=points;graph(t)});
    else graph(t);
  }
  let grid=null,inset=null,probe=null,pinned=-1;
  const steps=$('.plan-flow',board),map=$('#lab-map');
  const drawPlan=window.RA.planner(steps);
  const drawMap=window.RA.labMap(map);
  const mint='#457959';
  const angleInk=['#42735a','#2a6644','#5d8066','#4f785f','#45715b'];
  // Keyboard, pointer and touch can all pin a channel. The values are
  // ordinary text, so assistive technology can inspect a paused sample too.
  const channelList=$('.joint-keys',board);
  const channelButtons=fields.map((name,j)=>{
    const el=document.createElement('button');el.type='button';
    const caption=document.createElement('span'),reading=document.createElement('span');
    el.append(caption,reading);pressed(el,false);channelList.append(el);
    el.addEventListener('click',e=>{e.stopPropagation();pin(j+2)});
    el.addEventListener('focus',()=>{if(el.matches(':focus-visible')){focus=j+2;graph(tick)}});
    el.addEventListener('blur',()=>{if(focus===j+2){focus=-1;graph(tick)}});
    return {el,caption,reading};
  });
  function pin(i){
    pinned=pinned===i?-1:i;
    channelButtons.forEach(({el},j)=>pressed(el,pinned===j+2));
    graph(tick);
  }
  let press=null;
  const nearestMarker=e=>{
    const b=subject.getBoundingClientRect(),dx=e.clientX-b.left,dy=e.clientY-b.top;
    let best=e.pointerType==='touch'?17:11,hit=-1;
    markers.forEach(([u,v],i)=>{
      const r=Math.hypot(dx-u,dy-v);
      if(r<best){hit=i+2;best=r}
    });
    return hit;
  };
  subject.addEventListener('pointermove',e=>{
    if(e.buttons||e.pointerType==='touch'||container.classList.contains('flying'))return;
    const hit=nearestMarker(e);
    subject.style.cursor=hit!==-1?'pointer':'';
    if(hit!==focus){focus=hit;graph(tick)}
  });
  subject.addEventListener('pointerdown',e=>{
    press=e.isPrimary&&e.button===0?[e.clientX,e.clientY,nearestMarker(e)]:null;
    subject.style.cursor='';
  });
  subject.addEventListener('pointerup',e=>{
    if(press&&press[2]>=0&&Math.hypot(e.clientX-press[0],e.clientY-press[1])<5)pin(press[2]);
    press=null;
  });
  subject.addEventListener('pointercancel',()=>{press=null});
  subject.addEventListener('pointerleave',()=>{focus=-1;graph(tick)});
  const geometry=()=>{
    const w=R-L;
    const margin=compact?1:clamp(w*.047,15,40);
    const x=L+margin,end=R-(compact?1:Math.min(13,w*.016)),width=end-x;
    const tiny=width<373,short=h<307,slim=width<473,thin=width<312;
    const label=clamp(width*.028,short?11.5:13.2,Math.min(18.25,h*.047));
    const small=clamp(width*.0225,short?10.1:11.35,Math.min(14.45,h*.0366));
    const mapW=width*(slim?.315:.327);
    const start=x+width*(tiny?.487:slim?.49:.463),bar=end-start,now=start+bar*.5;
    const interval=bar<212?4:8;
    const per=bar/interval;
    // Reserve touch-sized rows even on the smallest embedded landscape view.
    const row=Math.max(24.35,h*.068),lift=(row-h*.068)*5;
    const a=Y+h*.038,b=Y+h*.27-lift*.36,c=Y+h*.599-lift;
    const heights=[Y+h*.377-lift*.548,Y+h*.487-lift*.855,
      ...Array.from({length:5},(_,j)=>Y+h*.984-(4.5-j)*row)];
    const sty=(el,attrs)=>Object.entries(attrs).forEach(([k,v])=>el.style.setProperty(k,Math.round(v*100)/100+'px'));
    sty(steps,{left:x,top:Y+h*.083,width,height:h*.126-lift*.078,'font-size':clamp(width*.024,short?10.25:11.6,Math.min(h*.036,16.1))});
    steps.classList.toggle('slim',slim);
    sty(map,{'--mx':x,'--my':Y+h*.325-lift*.356,'--mw':mapW,'--mh':h*.213-lift*.635});
    const showAngle=width>=383&&!short||width>447;
    const bodyEnd=x+width*(tiny?.235:showAngle?.193:.208);
    const left=bodyEnd+small*.15,right=start-(slim?7:13);
    channelList.classList.toggle('wide',showAngle);
    sty(channelList,{left:left-L,top:heights[2]-Y-row*.5,width:right-left,height:row*5,'font-size':small});
    channelButtons.forEach(({el,caption,reading},i)=>{
      caption.textContent=T(fields[i]);
      el.title=T('Track right '+fields[i][0].toLowerCase(),'跟踪右侧'+fields[i][1]);
      el.style.setProperty('--joint-color',angleInk[i]);
    });
    grid={bodyEnd,showAngle,robotX:slot.offsetLeft,robotY:slot.offsetTop,x,end,width,start,now,bar,per,interval,margin,heights,tiny,slim,thin,short,label,small,mapW,a,b,c};
  };
  const dot=(x,y,r,color,edge,lw=1)=>{
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill();
    if(edge){g.strokeStyle=edge;g.lineWidth=lw;g.stroke()}
  };
  const text=(s,x,y,color,size,align='left',weight=500,max)=>{
    g.fillStyle=color;g.font=weight+' '+size+'px Inter, sans-serif';g.textAlign=align;g.textBaseline='middle';
    if(max)g.fillText(s,x,y,max);else g.fillText(s,x,y);
    return g.measureText(s).width;
  };
  const stroke=(color,lw=1)=>{g.strokeStyle=color;g.lineWidth=lw;g.stroke()};
  const rule=(x,y,u,v,color,lw=1)=>{
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);stroke(color,lw);
  };
  const box=(x,y,w,h,r,fill,edge)=>{
    g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill();if(edge)stroke(edge)
  };
  function stream(x,y,u,v,color,time,weight=1){
    const d=(u-x)*.5;
    g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+d,y,u-d,v,u,v);stroke(color,weight);
    if(time==null)return;
    const k=time%1,j=1-k;
    const cx=x*j*j*j+3*k*j*j*(x+d)+3*k*k*j*(u-d)+k*k*k*u;
    dot(cx,y+(v-y)*k*k*(3-2*k),1.72,color.slice(0,7)+'ea');
  }
  function graph(t){
    if(!grid||R-L<5||H<4)return;
    const {bodyEnd,showAngle,x,end,width,start,now,bar,per,interval,heights,tiny,slim,thin,short,label:fs,small:sm,mapW,a,b,c}=grid;
    const focusId=focus!==-1?focus:pinned;
    drawPlan(t);drawMap(t);
    const samples=trace.samples,fps=trace.fps;
    const f=clamp(Math.round(t*fps*1e6)*1e-6,0,samples.length-1),k=Math.floor(f),last=samples.length-1;
    const rowValue=(i,j)=>samples[(i+samples.length)%samples.length][j];
    const value=j=>mix(rowValue(k,j),rowValue(k+1,j),f-k);
    const base='#ffffff',row=heights[3]-heights[2];
    const sz=clamp(fs*1.345,14,h*.057);
    g.clearRect(0,0,W,H);g.lineCap=g.lineJoin='round';g.setLineDash([]);
    if(!compact){
      stream(L-1,Y+h*.081,x-3,a,ink+'63',t*.81);
      stream(L-1,Y+h*.414,x-3,a+4,ink+'38');
      stream(L-1,Y+h*.412,x-3,b,forwardInk+'84',t*.93);
      stream(L-1,Y+h*.782,x-3,c,mint+'86',t*.96);
    }
    const tag=(n,title,top,tint)=>{
      box(x,top-sz*.5,sz,sz,sz*.264,tint+'0b',tint+'bc');
      text(n,x+sz*.5,top+.45,tint,sm,'center',650);
      const origin=x+sz+fs*.44;
      return origin+text(title,origin,top+.2,ink,fs,'left',610);
    };
    const plan=tag('A',T('Task planning','任务规划'),a,ink);
    const fb=text(T('Feedback','反馈'),end,a,'#576069',sm,'right',480);
    const loX=plan+sm*1.28,hiX=end-fb-sm*.96;
    if(hiX>loX){
      rule(loX,a,hiX,a,'#3f4a5137',1.03);
      rule(loX,a,loX+4,a-3.2,'#434f56b1');
      rule(loX,a,loX+4,a+3.2,'#434f56b1');
      const q=(t*.5)%1,pt=hiX-q*(hiX-loX);
      dot(pt,a,2.45,'#385f48',base,1);
    }
    const route=tag('B',T('Navigation','导航'),b,forwardInk);
    const jointsEnd=tag('C',T('Joint motion','关节运动'),c,mint);
    const rStart=start-(slim?7:13);
    for(const [left,top,unit]of [[route,b,'m/s'],[jointsEnd,c,'rad']]){
      if(rStart-left>sm*2.06){
        const len=text(unit,rStart,top,'#59636b',sm*.94,'right',440);
        if(rStart-len-left>sm*1.9)rule(left+sm,top,rStart-len-sm*.71,top,'#344b5929');
      }
    }
    // Common clock across the two measured velocity components and five joints.
    const stepTime=bar<182?interval*.5:interval*.25;
    for(let i=-interval*.5;i<=interval*.5;i+=stepTime*.5){
      const u=now+i*per;
      const major=!(i%stepTime),outer=Math.abs(i)===interval*.5;
      if(i)rule(u,b+sm*1.19,u,Y+h*.998,major?'#28343521':'#2d34380f');
      if(!major)continue;
      const txt=i?(i<0?'−':'+')+Math.abs(i)+(slim?'s':' s'):T('now','当前');
      text(txt,u,b+.1,i?'#626c72':ink,sm*(i?.94:1.02),outer?(i<0?'left':'right'):'center',i?450:650);
    }
    rule(start,c,end,c,'#33433c35');
    for(let i=0;i<=28;i++){
      const u=start+bar*i/28,r=i%7===0?3:1.25;
      rule(u,c-r,u,c+r,'#3e50474c');
    }
    const glow=g.createLinearGradient(now-13,0,now+13,0);
    glow.addColorStop(0,'#52675900');glow.addColorStop(.5,'#6a9b7a25');glow.addColorStop(1,'#52675900');
    g.fillStyle=glow;g.fillRect(now-13,b+sm,26,Y+h*.993-b-sm);
    rule(now,b+sm,now,Y+h*.993,'#28393270',1.1);
    // Both views use the same CAD joints in the same pose.
    const bodySpace=bodyEnd-x;
    const span=Math.min(row*5.17,bodySpace*1.83);
    const pointX=x+.464*bodySpace,low=Y+.981*h,top=low-span;
    const ty=low-span*.036;
    let bodyPoints=[];
    const aura=g.createRadialGradient(pointX,ty-.46*span,1,pointX,ty-.46*span,.54*span);
    aura.addColorStop(0,'#4b98611a');aura.addColorStop(1,'#558b6200');
    g.fillStyle=aura;g.fillRect(x,top,bodySpace,span);
    for(const ry of [.041,.061]){
      g.beginPath();g.ellipse(pointX,ty,.25*span,ry*span,0,0,Math.PI*2);
      stroke(ry>.05?'#40624a4a':'#47645170',.9);
    }
    if(inset){
      bodyPoints=inset.draw(g,f,pointX,top,span);
      // The arm and leg nearest the viewer identify the five measured joints.
      for(const [u,v] of [[0,1],[1,2],[3,4],[4,5],[6,7],[7,8],[9,10],[10,11]]){
        rule(...bodyPoints[u],...bodyPoints[v],u<6?'#63846c44':'#425f489c',u<6?.85:1.23);
      }
      for(const k of [0,1,2,3,4,5,8])dot(...bodyPoints[k],1.5,'#45614ac7');
    }
    const sourcePts=[6,7,9,10,11].map(j=>bodyPoints[j]);
    grid.anchors=sourcePts;
    const index=i=>now+(i-f)*per/fps;
    const lo=Math.floor(f-interval*fps/2),hi=Math.ceil(f+interval*fps/2);
    for(let i=0;i<7;i++){
      const nav=i<2,top=heights[i],active=i===focusId;
      const color=nav?(i===0?forwardInk:lateralInk):angleInk[i-2];
      const source=sourcePts[i-2],left=nav?x+mapW+(start-x-mapW)*.13:bodyEnd+sm*.15;
      const caption=nav?['vₓ','vᵧ'][i]:T(fields[i-2]);
      const number=(Math.abs(value(i))<5?0:value(i)*.001).toFixed(2).replace('-','−');
      if(active){
        const pad=nav?(heights[1]-heights[0])*.47:row*.48;
        const wash=g.createLinearGradient(left,0,end,0);
        wash.addColorStop(0,color+'00');wash.addColorStop(.36,color+'17');wash.addColorStop(.9,color+'09');wash.addColorStop(1,color+'00');
        g.fillStyle=wash;g.fillRect(left-3,top-pad,end-left+3,pad*2);
      }
      if(source){
        const [sx,sy]=source;
        // Leader starts at the mechanical joint, with a dark keyline over the mesh.
        stream(sx,sy,left-5,top,'#ffffffd8',null,active?3.6:2.2);
        stream(sx,sy,left-5,top,color+(active?'ff':'93'),active?t*.98:null,active?1.49:.96);
        dot(sx,sy,active?6.5:4,color+'30',color+'83');
        dot(sx,sy,active?4.2:2.86,active?ink:color,'#ffffff',1.35);
      }
      if(nav){
        text(caption,left,top,color,sm*1.14,'left',600,Math.max(11,rStart-left-sm*3.56));
        text(number,rStart,top,active?ink:color,sm*(slim?.91:.96),'right',480,Math.min(sm*3.55,Math.max(20,rStart-left-sm*1.34)));
      }else{
        const {el,reading}=channelButtons[i-2];
        if(reading.textContent!==number)reading.textContent=number;
        el.classList.toggle('linked',active);
      }
      // A bounded min/max for each channel, fixed across the loop.
      const magnitude=nav?(heights[1]-heights[0])*.345:row*.271;
      const step=magnitude/scales[nav?0:1],mid=lanes[i].mid;
      const at=j=>top-(rowValue(j,i)-mid)*step,mark=top-(value(i)-mid)*step;
      rule(start,top,end,top,'#303b421d');
      g.save();g.beginPath();g.rect(start,top-magnitude-4,bar,magnitude*2+8);g.clip();
      for(let pass=0;pass<2;pass++){
        g.beginPath();
        g.moveTo(now,mark);
        const dir=pass?1:-1,fin=pass?hi:lo;
        for(let j=pass?k+1:k;pass?j<=fin:j>=fin;j+=dir)g.lineTo(index(j),at(j));
        g.setLineDash(pass?[3.15,4.08]:[]);stroke(color+(pass?active?'fa':'ae':'f6'),(nav?1.86:1.44)+(active?.76:0));g.setLineDash([]);
        g.lineTo(index(fin),top);g.lineTo(now,top);g.closePath();
        g.fillStyle=color+(pass?nav?'16':'11':nav?'40':'2a');g.fill();
      }
      g.restore();
      const size=nav?4.36:3.38;
      dot(now,mark,size+(active?5:2.5),color+(active?'55':'22'));
      dot(now,mark,size+(active?1:0),active?ink:color,base,1.22);
      if(!nav&&markers.length&&!container.classList.contains('flying')){
        const joint=markers[i-2],bx=grid.robotX+joint[0],by=grid.robotY+joint[1];
        if(!compact){
          const y=at(hi),u=Math.min(end,index(hi));
          if(u<end-1)rule(u,y,end,y,color+'43');
          dot(end,y,active?3.65:2.3,color);
          stream(end+1,y,bx-4,by,color+(active?'ea':'62'),active?t*.8:null,active?1.66:1.02);
        }
        dot(bx,by,active?9.8:5.65,color+(active?'51':'22'),color+(active?'fd':'b0'),1.08);
        dot(bx,by,active?4.55:2.76,active?ink:color,'#ffffff',1.12);
      }
      if(active&&!showAngle&&!nav){
        box(now+5,top-sm*.96,sm*3.9,sm*1.92,5,'#e6eee8',color+'75');
        text(number,now+5+sm*1.95,top+.1,ink,sm,'center',575);
      }
    }
    if(probe!==null&&probe>=start&&probe<=end){
      const at=(probe-now)/per;
      rule(probe,b+sm,probe,Y+h*.991,'#2b3e3387');
      const o=clamp(probe-sm*1.94,start,end-sm*3.88);
      box(o,c-sm*.86,sm*3.88,sm*1.72,5,'#f6f9f6','#5d75666e');
      text((at>0?'+':'')+at.toFixed(1)+'s',o+sm*1.94,c,ink,sm*.9,'center',540);
    }
  }
  function target(e){
    const rect=board.getBoundingClientRect();
    const x=e.clientX-rect.left,y=e.clientY-rect.top;
    if(!grid)return [-1,null];
    const {anchors,start,end,b,heights}=grid;
    if(anchors)for(let j=0;j<anchors.length;j++){
      const p=anchors[j];if(p&&Math.hypot(x-p[0],y-p[1])<9)return [j+2,null]
    }
    let winner=-1,delta=Infinity;
    for(let j=0;j<heights.length;j++){
      const d=Math.abs(y-heights[j]);
      if(d<delta&&d<.5*(j<2?heights[1]-heights[0]:heights[3]-heights[2])){delta=d;winner=j}
    }
    return [winner,y>b+.025*h&&x>=start&&x<=end?x:null];
  }
  plot.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')return;
    const [row,position]=target(e);
    plot.style.cursor=position!==null?'crosshair':row>=0?'pointer':'default';
    if(focus!==row||position!==probe){focus=row;probe=position;graph(tick)}
  });
  plot.addEventListener('pointerleave',()=>{focus=-1;probe=null;graph(tick)});
  plot.addEventListener('click',e=>{
    const [row,position]=target(e);
    if(position!==null){const d=trace.samples.length/trace.fps;player.seek((tick+(position-grid.now)/grid.per+d)%d);return}
    pin(row);
  });
  function advance(t,d,p){
    tick=t;feeds(p);paint(t,!p.active||lab.paused||lab.seeking);
  }
  player=new Transport({root:'#signal-stage',video:'#lab',bar:'#lab-controls',full:'signal-stage',duration:trace.samples.length/trace.fps,
    state:p=>feeds(p,true),tick:advance});
  onlang(()=>{player.draw();resize()});
  window.RA.signalReplay=player;
  document.fonts.ready.then(resize);

  /* The image and description stay in sync with the 3D mechanism in viewer.js. */
  const items=[
    ['head','RealSense D435i',['Head camera','头部相机'],['The higher viewpoint shows the toy between the arms after pickup.','抱起玩偶后，从较高的视角可以看到双臂之间的玩偶。'],['Head view after pickup','抱取后的头部视角']],
    ['lidar','Livox MID-360',['3D LiDAR','三维激光雷达'],['The laser scan and inertial measurements help localize G1 as it moves around the room.','利用激光扫描和惯性测量，机器人在室内行走时持续估计自身位置。'],['Point cloud of the lab','实验室点云']],
    ['chest','RealSense D455F',['Chest camera','胸前相机'],['Color and depth observations locate the target as the robot approaches the table.','接近桌子时，机器人用彩色图像和深度观测来定位目标。'],['Chest view on approach','接近目标时的胸前视角']],
    ['hand','Inspire FTP',['Dexterous hands','灵巧手'],['Each hand has six actuated degrees of freedom. Two hands cradle the toy, while a single hand holds the bottle.','每只手有六个主动自由度。玩偶由双手抱取，水瓶用一只手握持。'],['Two-arm pickup','双臂抱取']]
  ];
  const components=$('#components');
  components.innerHTML=items.map(([id,name],i)=>'<div class="component">'+
    '<button aria-controls="detail-'+id+'" aria-expanded="'+(i===0)+'"><span class="hardware-name"></span><strong>'+name+'</strong>'+icon('plus')+'</button>'+
    '<div class="detail" id="detail-'+id+'"><div><div class="detail-content"><img loading="lazy" src="'+asset('media/hardware/'+id+'.webp')+'" alt=""><p></p></div></div></div></div>').join('');
  const cards=$$('.component',components);let opened=0,focused=-1;
  function pick(i,notify=true){
    opened=i;focused=i;
    cards.forEach((el,n)=>{
      const trigger=$('button',el),open=opened===n;
      trigger.setAttribute('aria-expanded',open);
      $('use',trigger).setAttribute('href',open?'#ic-minus':'#ic-plus');
      $('.detail',el).setAttribute('aria-hidden',!open);
    });
    if(notify)window.dispatchEvent(new CustomEvent('robot-part',{detail:items[i]?.[0]||'all'}));
  }
  cards.forEach((el,i)=>{$('button',el).onclick=()=>pick(focused===i?-1:i)});
  $('#turntable').onclick=()=>pick(-1);
  pick(0,false);focused=-1;
  onlang(()=>cards.forEach((el,i)=>{
    $('.hardware-name',el).textContent=T(items[i][2]);
    $('p',el).textContent=T(items[i][3]);$('img',el).alt=T(items[i][4]);
  }));
})();

