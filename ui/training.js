/* One clock for the replay and illustrative diagrams. No training traces are loaded. */
(()=>{
  'use strict';
  const {$,$$,asset,waitForMedia,T,onlang,clamp,pressed,label,motion,setPlay,register,icon}=RA;
  const root=$('#learning'),video=$('#learn-film'),stage=$('#teaching-screen');
  const steps=$$('.learn-stage',root);
  const controls=[$('#learn-toggle'),$('#step-control')],hit=$('.learn-hit',root),slider=$('#learn-slider');
  const tabs=name=>$$('[data-mode="'+name+'"] button',root);
  const levels=$$('.learn-level button',root);
  const tint='#355f4c',green='#588b69',ink='#282c30',grey='#5b6268',line='#cbd1d3',chalk='#f4f5f5';
  const tau=Math.PI*2;
  const quiet=()=>motion.matches||!!navigator.connection?.saveData;
  const query=new URLSearchParams(location.hash==='#training'?location.search:'');
  // Each code points to one film. The diagrams use a few drawn paths, not a model dump.
  const featured={sidestep:'12',turn:'04',wait:'01'};
  const films={
    '00':['turn','pass'],'01':['wait','cross'],'02':['turn','pass'],'03':['wait','cross'],'04':['turn','stop'],
    '10':['turn','stop'],'11':['turn','cross'],'12':['sidestep','pass'],'13':['sidestep','pass'],'14':['turn','stop']
  };
  const getDemo=()=>films[key()];
  const demoNames={sidestep:['Sidestep','侧移'],turn:['Turn','转身'],wait:['Wait','等待']};
  const observations={
    pass:['A pedestrian approaches head-on.','行人迎面靠近。'],
    stop:['A pedestrian approaches and stops in front of G1.','行人迎面走来，在 G1 前方站定。'],
    cross:['A pedestrian crosses the route.','行人从前方横穿。']
  };
  const reactions={
    sidestep:['G1 steps sideways to leave a gap as the person passes.','G1 向侧方让出空间，与行人错身通过。'],
    turn:['G1 turns its body and changes course to pass on the open side.','G1 转动身体，改从空出来的一侧绕过。'],
    wait:['G1 slows to a stop, waits for the person to pass, then walks on.','G1 减速站住，等行人通过后再向前走。']
  };
  const sideStories={
    sidestep:['Step out of the way','往旁边让一步','A small step to the side keeps the two paths apart. G1 can keep moving without cutting in front.','往旁边挪一步，两条路线就能错开。G1 可以继续移动，给行人留下通道。'],
    turn:['Turn toward open space','转向有空隙的一侧','G1 turns its body toward the open side. This changes the direction of the next step and takes it around the person.','G1 把身体转向空出来的一侧。下一步就能沿新的方向迈出，绕过对方。'],
    wait:['Let the person go first','等行人先通过','G1 holds its position. The paths still cross, but G1 and the pedestrian reach the crossing at different times.','G1 先站住，让行人通过。两条路线仍然交叉，但双方会错开时间到达交叉点。']
  };
  const lessons=[
    ['Keep moving straight','沿原路直走','If G1 continues straight ahead, the two paths meet at the same time. That leaves too little space.','照原来的方向和速度走，G1 和行人会同时到达交叉点，彼此离得太近。'],
    null,
    ['Return to the goal','重新走向目标','Once the way is clear, G1 heads back toward the goal. Making progress after yielding is also part of the task.','行人通过后，G1 重新朝目标走。训练时，给人让路和继续前进都会影响反馈。']
  ];
  const senses=[
    ['See what moves','分辨谁在移动','Compare recent LiDAR views. A cluster of returns moving across the route can reveal a crossing pedestrian.','对比前后几次雷达观测。远处的墙基本不动，近处不断变化的一簇点可能是横穿的行人。'],
    ['Feel the current step','判断身体的运动','The position of the legs and the motion of the torso tell G1 how it is moving as it chooses its next step.','根据腿部姿态和躯干运动，G1 能感知自己正在往哪边走，再调整下一步。'],
    ['Keep the goal in view','记住目标方向','As G1 gives way, the direction of the goal changes relative to its body. That direction helps G1 get back on course.','让行时，目标相对身体的方向会变化。知道目标在哪一侧，G1 才能在避让后及时回到原来的路线。']
  ];
  const practice=[
    ['Practise','仿真试走','The same goal can lead to very different encounters. G1 tries walking in open rooms and narrow passages as people move around it.','目标相同，路上遇到的人却会变。G1 在开阔空间和狭窄过道里反复试走，遇到横穿、迎面走来或突然停下的行人。'],
    ['Give feedback','比较后果','In simulation the trainer can see both paths. It rewards leaving room and reaching the goal, and discourages cutting in or getting too close.','仿真中可以同时看到双方的路线。留出空间并走向目标，会得到更好的反馈；抢行、贴得太近或碰撞，会得到较差的反馈。'],
    ['Learn from experience','改进走法','Reinforcement learning makes successful responses more likely in similar situations. A brief wait can be better than pushing straight ahead.','强化学习把多次试走的反馈用来改进策略。相似场景再次出现时，G1 更可能采取之前有效的走法，比如先停一步让人通过。'],
    ['Use onboard sensing','在真机上应用','On the robot, the learned policy uses recent sensor observations, body motion and the goal. It adjusts as the person moves.','到了真机上，G1 只靠连续的机载观测、自身运动和目标方向，边走边判断该往旁边让、转身绕开，还是先等一等。']
  ];

  const initial=/^[01][0-4]$/.test(query.get('scene'))?query.get('scene'):(featured[query.get('example')]||'04');
  let family=+initial[0],level=+initial[1],sense=0,teach=0;
  let awake=false,loaded=false,requested=false,play=!quiet()&&!query.has('at'),pendingTime=clamp(Number(query.get('at'))||0,0,5.95);
  let last=-1,clockFrame=-1,loop=0,generation=0,ready=false,forced=null,highlightTimer=0;
  // WebKit suspends decoding as soon as a movie leaves the screen. When a
  // phone shows the lower plots, advance the recorded sample clock there and
  // seek the movie once on return. Never decode invisible frames in a loop.
  let filmVisible=true,chartClock=null;
  const readTime=()=>chartClock?(chartClock.at+(performance.now()-chartClock.start)/1000)%6:
    (ready?video.currentTime:pendingTime);
  const key=()=>''+family+level;
  function ctx(canvas,w=432){
    const g=canvas.getContext('2d'),s=canvas.width/w;
    g.setTransform(s,0,0,s,0,0);g.clearRect(0,0,w,canvas.height/s);
    g.lineCap='round';g.lineJoin='round';g.textBaseline='middle';
    return g;
  }
  function word(g,text,x,y,color=grey,size=14,align='left',weight=510){
    g.font=weight+' '+size+'px Inter,"PingFang SC","Microsoft Yahei",sans-serif';
    g.textAlign=align;g.fillStyle=color;g.fillText(text,x,y);
  }
  function graph(g,points,color=ink,width=1.5,dash=[]){
    if(points.length<2)return;
    g.beginPath();g.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)g.lineTo(...points[i]);
    g.setLineDash(dash);g.lineWidth=width;g.strokeStyle=color;g.stroke();g.setLineDash([]);
  }
  function dot(g,x,y,r,fill,edge,width=1){
    g.beginPath();g.arc(x,y,r,0,tau);
    if(fill){g.fillStyle=fill;g.fill()}
    if(edge){g.lineWidth=width;g.strokeStyle=edge;g.stroke()}
  }
  function arrow(g,a,b,color,width=2,head=6){
    const d=Math.atan2(b[1]-a[1],b[0]-a[0]);
    graph(g,[a,b],color,width);
    const h=k=>[b[0]-head*Math.cos(d+k*.54),b[1]-head*Math.sin(d+k*.54)];
    graph(g,[h(-1),b,h(1)],color,width);
  }
  function outline(g,points,fill,stroke,width=1){
    g.beginPath();g.moveTo(...points[0]);points.slice(1).forEach(p=>g.lineTo(...p));g.closePath();
    if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  function pointer(g,x,y,a,size){
    g.save();g.translate(x,y);g.rotate(-a);
    outline(g,[[size,0],[-size*.79,size*.68],[-size*.45,0],[-size*.79,-size*.68]],ink,'#fff',1.45);
    g.restore();
  }
  function ripple(g,x,y,size){
    graph(g,[[x-size,y],[x+size,y]],line,.9,[3,3]);
    graph(g,[[x,y-size],[x,y+size]],line,.9,[3,3]);
    for(let i=1;i<=4;i++)dot(g,x,y,i*size/4,null,line,.8);
  }
  const sensePlot=$('#sense-plot'),trainPlot=$('#teach-plot');
  const atlas=new Image(),plum='#93516a',graphite='#3d4444',teal='#267358';
  const bound=x=>clamp(x,0,1),lerp=(a,b,u)=>a+(b-a)*u;
  const smooth=(x,a,b)=>{const u=bound((x-a)/(b-a));return u*u*(3-2*u)};
  function fade(g,x,fn){g.save();g.globalAlpha=x;fn();g.restore()}
  function pathSample(points,at){
    for(let i=1;i<points.length;i++){
      let [a,x,y]=points[i-1],[b,u,v]=points[i];
      if(at<=b){
        const k=bound((at-a)/(b-a));
        const w=.34*k+.66*k*k*(3-2*k);
        return [lerp(x,u,w),lerp(y,v,w)];
      }
    }
    return points.at(-1).slice(1);
  }
  const curves={
    sidestep:{
      g:[[0,43,143],[1.42,126,143],[2.62,162,197],[3.54,233,198],[4.94,325,150],[6,389,143]],
      p:[[0,386,114],[2.82,217,143],[6,43,157]],start:1.42,end:3.54
    },
    turn:{
      g:[[0,43,173],[1.27,126,170],[2.4,148,106],[3.38,221,93],[4.38,299,108],[5.34,349,163],[6,388,173]],
      p:[[0,382,158],[2.64,221,172],[6,221,172]],start:1.27,end:3.38
    },
    wait:{
      g:[[0,44,156],[1.72,143,156],[3.9,143,156],[6,388,156]],
      p:[[0,248,74],[2.93,219,156],[5.05,196,234],[6,182,273]],start:1.72,end:3.9
    }
  };
  function figure(g,x,y,row,frame,size=108){
    const w=size*192/224;
    g.save();g.translate(x,y);
    g.beginPath();g.ellipse(-4,0,size*.204,size*.049,0,0,tau);
    g.fillStyle='rgba(48,50,50,.13)';g.fill();
    if(atlas.naturalWidth)g.drawImage(atlas,192*(Math.floor(frame+160)%16),224*row,192,224,-w/2,-.818*size,w,size);
    else dot(g,0,-12,10,row>3?plum:tint);
    g.restore();
  }
  function legend(g,x,y,name,color,dash=false){
    graph(g,[[x,y],[x+22,y]],color,3,dash?[4,4]:[]);
    word(g,name,x+30,y,graphite,15,'left',535);
  }
  function lineCue(g,p,color,check){
    const [x,y]=p;
    dot(g,x,y,13,color,'white',2.4);
    if(check)graph(g,[[x-5,y],[x-1,y+4],[x+5,y-4]],'#fff',2.4);
    else {graph(g,[[x-4,y-4],[x+4,y+4]],'#fff',2.4);graph(g,[[x-4,y+4],[x+4,y-4]],'#fff',2.4)}
  }
  function drawDecision(g,action,t,mode){
    const s=curves[action],y0=s.g[0][2],bad=mode===0;
    const go=bad?[[0,43,y0],[3,219,y0],[6,388,y0]]:s.g;
    const future=bad?Math.min(t,2.23):t;
    const pTime=bad?Math.min(t,2.57):t;
    const p=pathSample(s.p,pTime),q=pathSample(go,future);
    const walking=action==='wait'&&t>s.start&&t<s.end&&!bad;
    let rg=walking?3:0,fg=future*14;
    if(action==='turn'&&future>s.start&&!bad&&future<4.08){
      rg=1;fg=15*smooth(future,s.start,4.08);
    }else if(!bad&&action==='sidestep'&&future>s.start&&future<2.58)rg=2;
    if(bad&&future>=2.23)rg=3;
    const distance=(points,to)=>{
      let out=0,last=pathSample(points,0);
      for(let i=0;i<=to;i+=.1){let v=pathSample(points,i);out+=Math.hypot(v[0]-last[0],v[1]-last[1]);last=v}
      return out;
    };
    // The miniature uses a common ground plane, direction of travel and phase.
    const gg=g.createLinearGradient(0,0,0,243);
    gg.addColorStop(0,'#f6f7f7');gg.addColorStop(1,'#e7edeb');
    g.fillStyle=gg;g.fillRect(0,0,432,243);
    for(let x=-100;x<552;x+=44)graph(g,[[x,43],[x-22,243]],'#dce4e1',.8);
    for(let y=65;y<=243;y+=31)graph(g,[[0,y],[432,y]],'#dce4e1',.8);
    legend(g,16,21,'G1',teal);
    legend(g,91,21,T('Person','行人'),plum,true);
    word(g,T('Illustration','路线示意'),415,21,'#717a76',14,'right',480);
    const poly=(points,to)=>Array.from({length:60},(_,i)=>pathSample(points,i*to/59));
    if(!bad)graph(g,[[43,y0],[388,y0]],'#c5cac9',1.86,[3,5]);
    const exit=go.at(-1).slice(1);
    dot(g,...exit,10,'#e1ede7',teal,1.5);dot(g,...exit,4,teal);
    graph(g,poly(go,6),bad?plum:teal,2.4,[6,6]);
    graph(g,poly(go,future),teal,4.2);
    graph(g,poly(s.p,6),plum,2.55,[4,6]);
    const from=pathSample(s.p,action==='turn'?1.64:3.93),to=pathSample(s.p,action==='turn'?2.41:4.74);
    arrow(g,from,to,plum,2.25,9);
    if(bad){dot(g,219,y0,30,'#a6527320',plum,1.1)}
    if(walking)dot(g,q[0],q[1],19,null,teal,2);
    const person=()=>{
      let row=action==='wait'?5:action==='turn'&&pTime>=2.64?6:4;
      let frame=row===6?15:distance(s.p,pTime)*.204;
      figure(g,p[0],p[1],row,frame,113);
    };
    const g1=()=>figure(g,q[0],q[1],rg,fg,106);
    if(p[1]<q[1]){person();g1()}else{g1();person()}
    if(bad)lineCue(g,[219,y0+32],plum,false);
    else if(walking){
      dot(g,q[0]-27,q[1]-70,12,teal,'#fff',2);
      graph(g,[[q[0]-30,q[1]-74],[q[0]-30,q[1]-66]],'white',2.5);
      graph(g,[[q[0]-24,q[1]-74],[q[0]-24,q[1]-66]],'white',2.5);
    }else if(t>4.6)lineCue(g,[387,y0+26],teal,true);
  }
  function drawScan(g,action,t){
    const cx=206,cy=133;
    ripple(g,cx,cy,103);
    const scan=curves[action],step=pathSample(scan.g,t);
    const rel=(time)=>{
      const p=pathSample(scan.p,time);
      return [cx+clamp((p[0]-step[0])*.42,-154,153),cy+clamp((p[1]-step[1])*.69,-76,78)];
    };
    for(let i=0;i<122;i++){
      const a=(i*.0083+.117)*tau;
      const r=84+14*Math.sin(a*3.8)+2*Math.cos(i*.879);
      if(Math.cos(a*3.3)>.81)continue;
      dot(g,cx+1.522*r*Math.cos(a),cy+r*Math.sin(a),1.53,'#acb8b3');
    }
    legend(g,15,20,T('Earlier','之前'),'#a3b2ab',true);legend(g,124,20,T('Now','现在'),plum);
    word(g,T('LiDAR view','感知示意'),416,20,grey,14,'right');
    for(let j=4;j>=0;j--){
      const [x,y]=rel(Math.max(t-j*.218,0)),alpha=1-j*.1875;
      fade(g,alpha,()=>{
        for(let i=0;i<13;i++){
          const a=(i/12-.5)*2.39+Math.atan2(cy-y,cx-x),r=13.7+Math.sin(i*2.36)*.814;
          dot(g,x+Math.cos(a)*r,y+Math.sin(a)*r,j?1.91:2.43,j?'#8a706e':plum);
        }
        if(!j)dot(g,x,y,21,'#a14e720c','#a14e7270',1);
      });
    }
    const [x,y]=rel(t),flip=x>282;
    const tx=x+(flip?-1:1)*31,ty=y+(y>162?-35:34);
    graph(g,[[x+(flip?-1:1)*14,y+Math.sign(ty-y)*13],[tx,ty]],plum,1.25);
    word(g,T('Person','行人'),tx+(flip?-4:4),ty,plum,15,flip?'right':'left',585);
    dot(g,cx,cy,17,'#ffffffec','#548b70',1.35);
    pointer(g,cx,cy,0,11);
    word(g,'G1',cx,cy+30,ink,15,'center',620);
  }
  function drawBody(g,action,t){
    const p=pathSample(curves[action].g,t);
    const delay=action==='wait'&&t>1.72&&t<3.9;
    const signs=[T('Body heading','身体朝向'),T('Current step','当前步态')];
    const labels=[T(action==='turn'?'Turning':'Facing ahead',action==='turn'?'改变朝向':'朝向前方'),
      delay?T('Standing','站定'):T('Walking','行走中')];
    for(let j=0;j<2;j++){
      const x=166,y=66+j*93;
      graph(g,[[85,y-3],[121,y-3],[135,y],[152,y]],'#7e948b',1.3);
      dot(g,85,y-3,4.5,'#35775d','#fff',1.5);
      word(g,signs[j],x,y-9,grey,14.6);word(g,labels[j],x,y+17,tint,19,'left',610);
      const a=j===0?(action==='turn'?Math.sin(t*.79)*1.12:.06):(delay?0:(.31*Math.sin(t*5)));
      const x0=372,y0=y+2;
      dot(g,x0,y0,27,'#ecf0ef','#c6d3ce',1.4);
      if(j)for(let n=0;n<2;n++)graph(g,[[x0+(n?6:-6),y0-6+(n?1:-1)*a*17],[x0+(n?6:-6),y0+6+(n?1:-1)*a*17]],teal,6.5);
      else pointer(g,x0,y0,a,16);
    }
  }
  function drawGoal(g,action,t){
    const points=curves[action].g,at=pathSample(points,t),target=[375,103];
    const pos=([x,y])=>[48+(x-43)*.766,145+(y-150)*.62];
    graph(g,Array.from({length:47},(_,i)=>pos(pathSample(points,i*t/46))),teal,3.5);
    const q=pos(at);
    graph(g,[q,target],tint,2,[5,5]);pointer(g,...q,Math.atan2(q[1]-target[1],target[0]-q[0]),13);
    word(g,T('Goal','目标'),373,39,ink,17,'center',560);
    word(g,T('Direction to the goal','目标相对方向'),21,26,tint,16,'left',540);
    word(g,'G1',q[0],q[1]+28,ink,15,'center',610);
  }

  const practiceStages=$$('.practice-stage',root),fieldFrames=$$('.practice-lab img',root);
  const alternate=$$('.encounter-views [data-replay]',stage),scrub=$('.replay-seek',stage);
  controls.push($('.replay-control',stage));
  alternate.forEach(el=>el.onclick=()=>{
    const counterpart=tabs('example').find(b=>b.dataset.example===el.dataset.replay);
    counterpart?.click();
  });
  scrub.oninput=()=>seek(+scrub.value/20);
  let pin=-1,autoTeach=true,selectedPractice=-1,currentScene=-1,repetitions=0;
  const setText=(node,value)=>{if(node.textContent!==value)node.textContent=value};
  const explain=(pair,name)=>{
    setText($('#learn-'+name+'-stat'),T(pair[0],pair[1]));
    setText($('#learn-'+name+'-copy'),T(pair[2],pair[3]));
  };
  function practiceStep(i,force){
    if(i===selectedPractice&&!force)return;
    selectedPractice=i;
    practiceStages.forEach((e,j)=>pressed(e,i===j));
    const [a,b,c,d]=practice[i];
    setText($('#practice-lead'),T(a,b));setText($('#practice-detail'),T(c,d));
    $('#practice-auto').hidden=pin<0;
  }
  function options(){
    const [action,meet]=getDemo();
    const languageGap=T(' ','');
    setText($('.learn-count',root),T(demoNames[action]));
    setText($('#learn-scene-copy'),T(observations[meet])+languageGap+T(reactions[action]));
    setText($('.encounter-caption p',stage),T(reactions[action]));
    setText($('.encounter-situation',stage),T(observations[meet]));
    alternate.forEach(el=>pressed(el,featured[el.dataset.replay]===key()));
    stage.classList.toggle('is-featured',Object.values(featured).includes(key()));
    explain(senses[sense],'sense');
    explain(lessons[teach]||sideStories[action],'teach');
    for(const [name,index] of [['scene',family],['sense',sense],['teach',teach]])
      tabs(name).forEach((el,i)=>pressed(el,i===index));
    tabs('example').forEach(el=>pressed(el,featured[el.dataset.example]===key()));
    levels.forEach((el,i)=>{pressed(el,level===i);label(el,'Level '+i,'难度 '+i)});
    $('#body-model').hidden=sense!==1;
    $('#goal-model').hidden=sense!==2;
    if(currentScene!==key()){
      currentScene=key();repetitions=0;
      $('#practice-scene').src=asset('media/learn/'+key()+'.webp');
    }
    label(sensePlot,senses[sense][0],senses[sense][1]);
    const change=lessons[teach]||sideStories[action];
    label(trainPlot,change[0],change[1]);
  }
  function paint(time,refresh=false){
    const frame=clamp(Math.floor(time*20+.004),0,119);
    if(clockFrame===frame&&!refresh)return;
    if(play&&clockFrame>92&&frame<21&&!refresh)repetitions=(repetitions+1)%4;
    clockFrame=frame;last=frame;
    const t=frame/20,action=getDemo()[0];
    const value=t.toFixed(1)+' s';
    slider.value=frame;slider.style.setProperty('--played',frame/119*100+'%');
    slider.setAttribute('aria-valuetext',value+' / 6.0 s');
    scrub.value=frame;scrub.style.setProperty('--played',frame/119*100+'%');
    scrub.setAttribute('aria-valuetext',value+' / 6.0 s');
    setText($('#learn-time'),value);
    root.dataset.step=frame;
    const stageIndex=forced??repetitions;
    steps.forEach((el,i)=>el.classList.toggle('reading',i===stageIndex));
    const review=t+6*(repetitions%2);
    if(autoTeach){
      const n=Math.floor(review/4);
      if(n!==teach){teach=n;options()}
    }
    [drawScan,drawBody,drawGoal][sense](ctx(sensePlot),action,t);
    // Let the viewer read each choice while the short film loops.
    const m=autoTeach?(review<4?Math.min(2.6,.92*review):review<8?1.34+.69*(review-4):4.10+.47*(review-8)):
      teach===0?2.6:teach===1?(1.4+.44*t):4.07+t*.31;
    drawDecision(ctx(trainPlot),action,m,teach);
    practiceStep(pin>=0?pin:repetitions,refresh);
    fieldFrames.forEach((el,i)=>el.classList.toggle('now',i===Math.min(2,Math.floor(frame/40))));
  }
  practiceStages.forEach((b,i)=>b.onclick=()=>{
    pin=pin===i?-1:i;forced=pin>=0?3:null;
    clearTimeout(highlightTimer);
    paint(readTime(),true);
  });
  $('#practice-auto').onclick=()=>{
    pin=-1;forced=null;paint(readTime(),true);
  };
  atlas.onload=()=>paint(readTime(),true);
  atlas.src=asset('media/learn/poses.webp');


  function display(){
    controls.forEach(b=>setPlay(b,play));
    stage.classList.toggle('stopped',!play);
    hit.innerHTML=play?'':icon('play');
    label(hit,play?'Pause':'Play',play?'暂停':'播放');
    root.classList.toggle('learn-running',play&&awake&&ready);
  }
  function tick(){
    loop=0;
    if(!play||!awake||!ready)return;
    if(chartClock||!video.seeking)paint(readTime());
    loop=requestAnimationFrame(tick);
  }
  function schedule(){
    cancelAnimationFrame(loop);loop=0;
    display();
    if(ready&&play&&awake&&!filmVisible){
      if(!chartClock)chartClock={at:video.currentTime,start:performance.now()};
      video.pause();
      loop=requestAnimationFrame(tick);
      return;
    }
    if(chartClock){
      const time=readTime();
      chartClock=null;
      if(ready&&loaded){
        pendingTime=clamp(time,0,5.95);
        video.currentTime=pendingTime;
        paint(pendingTime,true);
      }
    }
    if(!play||!awake||!ready){video.pause();return}
    if(video.seeking)return;
    const seq=generation;
    if(video.paused)video.play().catch(error=>{
      if(generation!==seq||error.name==='AbortError'||!awake)return;
      play=false;display();
    });
    loop=requestAnimationFrame(tick);
  }
  function seek(t,pause=true){
    if(pause)play=false;
    chartClock=null;
    forced=null;
    pendingTime=clamp(t,0,5.95);
    if(video.readyState>=1&&loaded)video.currentTime=pendingTime;
    paint(pendingTime,true);schedule();
  }
  function load(){
    chartClock=null;
    requested=true;
    const seq=++generation,id=key(),path='media/learn/'+id+'.mp4';
    video.pause();last=-1;ready=loaded=false;
    delete root.dataset.step;
    root.setAttribute('aria-busy','true');
    root.removeAttribute('data-scene');
    stage.classList.add('changing');
    video.poster=asset('media/learn/'+id+'.webp');
    options();schedule();paint(pendingTime,true);
    function settle(){
      // A seek during metadata can drop the first loadeddata event back
      // to HAVE_METADATA. Commit this generation on the next decoded frame.
      if(seq!==generation||ready||!loaded||video.readyState<2||video.seeking)return;
      ready=true;
      root.dataset.scene=id;
      root.removeAttribute('aria-busy');
      stage.classList.remove('changing');
      schedule();
    }
    function media(){
      if(generation!==seq||waitForMedia(video,path,media))return;
      const file=asset(path);
      video.onloadedmetadata=()=>{
        if(seq!==generation)return;
        loaded=true;
        if(pendingTime>0)video.currentTime=pendingTime;
      };
      video.onloadeddata=video.onseeked=video.oncanplay=settle;
      video.src=file;video.load();
    }
    media();
  }
  const toggle=()=>{
    if(!play)autoTeach=true;
    play=!play;forced=null;
    if(!requested)load();
    schedule();
  };
  function failed(){
    ++generation;
    chartClock=null;
    root.removeAttribute('aria-busy');
    stage.classList.remove('changing');
    $('.learn-count').textContent=T('Play to retry','点播放重试');
    requested=ready=loaded=play=false;schedule();
  }
  controls.forEach(b=>b.onclick=toggle);hit.onclick=toggle;
  video.addEventListener('seeked',()=>{
    if(!ready||chartClock||video.seeking)return;
    paint(video.currentTime);
    // A browser can restart its media clock during a visibility change,
    // before the seek completes. Restart the plot loop in either case.
    if(play&&awake&&(!loop||video.paused))schedule();
  });
  video.addEventListener('error',()=>{
    if(!video.error)return;
    failed();
  });
  video.muted=true;video.loop=true;
  slider.oninput=()=>seek(+slider.value/20);
  $('#prev-command').onclick=()=>seek((Math.max(0,last)+110)%120/20);
  $('#next-command').onclick=()=>seek((Math.max(0,last)+10)%120/20);
  function switchReadout(which,i){
    if(which==='sense')sense=i;else{autoTeach=teach===i&&!autoTeach;teach=i}
    forced=which==='sense'?1:2;
    clearTimeout(highlightTimer);
    if(play)highlightTimer=setTimeout(()=>{forced=null},1600);
    options();paint(readTime(),true);
    if(!motion.matches){
      const card=$(which==='sense'?'#learn-senses':'#learn-feedback');
      $('.learn-frame',card).animate([{opacity:.42,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:360,easing:'ease-out'});
    }
  }
  function change(a,b){
    if(family===a&&level===b&&requested)return;
    family=a;level=b;forced=null;pendingTime=0;autoTeach=true;load();
  }
  tabs('scene').forEach((b,i)=>b.onclick=()=>change(i,level));
  levels.forEach((b,i)=>b.onclick=()=>change(family,i));
  for(const mode of ['sense','teach'])tabs(mode).forEach((b,i)=>b.onclick=()=>switchReadout(mode,i));
  tabs('example').forEach(b=>b.onclick=()=>{
    const id=featured[b.dataset.example];
    if(!id)return;
    play=!quiet();forced=null;autoTeach=true;pin=-1;
    if(id===key()&&requested){seek(0,false);return}
    change(+id[0],+id[1]);
  });
  onlang(()=>{
    options();display();paint(readTime(),true);
  });
  new IntersectionObserver(rows=>{
    const visible=rows.at(-1).isIntersecting;
    if(visible===filmVisible)return;
    filmVisible=visible;schedule();
  }).observe(stage);
  register({root,video,awake:visible=>{
    if(visible===awake)return;
    awake=visible;
    if(visible&&!requested)load();
    schedule();
  }});
  const preload=new IntersectionObserver(rows=>{
    if(rows.at(-1).isIntersecting){preload.disconnect();if(!requested)load()}
  },{rootMargin:'600px 0px'});
  preload.observe(root);
  motion.addEventListener('change',()=>{if(motion.matches){play=false;schedule()}});
})();
