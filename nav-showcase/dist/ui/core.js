/* Shared controls, transport and the opening film strip. */
(function () {
  'use strict';
  // The optional single-file edition supplies the same resource paths as local URLs.
  const asset=window.ROBONEXUS_ASSET || (path=>path);
  // In the portable HTML the last clips may still be arriving from disk.
  // One pending selection per player. Scrubbing or choosing another room
  // while loading must never start a movie the visitor already left.
  const waiting=new WeakMap();
  function waitForMedia(video,path,resume){
    // On the offline preview a local worker can take over an HTTP video
    // between two seeks. Use one request mode for both sets of byte ranges.
    // Keep file://, embedded blobs and the hosted site on their normal path.
    if(window.ROBONEXUS_ASSET && location.protocol==='http:' && video.crossOrigin===null){
      video.crossOrigin='anonymous';
    }
    const clip=window.ROBONEXUS_WAIT?.(path);
    if(!clip){waiting.delete(video);return false}
    if(waiting.get(video)!==clip){
      waiting.set(video,clip);
      clip.then(()=>{
        if(waiting.get(video)!==clip)return;
        waiting.delete(video);resume();
      });
    }
    return true;
  }
  const $ = (sel, root=document) => root.querySelector(sel);
  const $$ = (sel, root=document) => [...root.querySelectorAll(sel)];
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  const clock=t=>Math.floor(Math.max(0,t||0)/60)+':'+String(Math.floor(Math.max(0,t||0))%60).padStart(2,'0');
  const icon=id=>'<svg class="ic" aria-hidden="true"><use href="#ic-'+id+'"/></svg>';
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  if(location.hash==='#stance') history.replaceState(history.state,'',location.pathname+location.search+'#training');
  let chinese=false;
  try {chinese=localStorage.getItem('robonexus-language')==='zh'}catch(e){}
  const requestedLanguage=new URLSearchParams(location.search).get('lang');
  if(['en','zh'].includes(requestedLanguage))chinese=requestedLanguage==='zh';
  const T=(en,zh)=>Array.isArray(en)?en[+chinese]:zh==null?en:chinese?zh:en;
  const langListeners=new Set();
  const label=(el,en,zh)=>{
    if(zh!=null)el.dataset.label=en+'|'+zh;
    const text=T(el.dataset.label.split('|'));
    el.setAttribute('aria-label',text);
    // Full-image play targets retain their accessible label. A browser
    // tooltip over the movie would hide the hands when paused for inspection.
    if(!el.matches('.hit,.learn-hit'))el.title=text;
  };
  function translate(root=document) {
    $$('[data-zh]',root).forEach(el=>{
      if(!('en' in el.dataset)) el.dataset.en=el.textContent;
      el.textContent=T(el.dataset.en, el.dataset.zh);
    });
    $$('[data-label]',root).forEach(el=>label(el));
  }
  function language(){
    document.documentElement.lang=T('en','zh-CN');
    document.title='RoboNexus '+T('— Humanoid Navigation and Mobile Manipulation','— 人形机器人导航与移动操作');
    $('#translate span').textContent=T('中文','EN');
    $('#translate').setAttribute('aria-label', T('切换到中文','Switch to English'));
    translate();
    langListeners.forEach(fn=>fn());
  }
  const onlang=fn=>{langListeners.add(fn);fn()};
  $('#translate').onclick=()=>{
    chinese=!chinese;
    const choice=chinese?'zh':'en';
    try{localStorage.setItem('robonexus-language',choice)}catch(e){}
    if(new URLSearchParams(location.search).has('lang')){
      try{
        const url=new URL(location.href);
        url.searchParams.set('lang',choice);
        history.replaceState(history.state,'',url);
      }catch(e){}
    }
    language();
  };
  language();
  const menu=$('.menu-toggle');
  function closeMenu(state=false) {
    document.body.classList.toggle('menu-open',state);
    menu.setAttribute('aria-expanded',state);
    menu.innerHTML=icon(state?'close':'menu');
    label(menu,state?'Close menu':'Menu',state?'关闭菜单':'菜单');
  }
  menu.onclick=()=>closeMenu(!document.body.classList.contains('menu-open'));
  document.addEventListener('click',e=>{
    if((!e.target.closest('#header')||e.target.closest('#header a')) && menu.getAttribute('aria-expanded')==='true')closeMenu();
  });
  addEventListener('resize',()=>{
    if(innerWidth>900 && menu.getAttribute('aria-expanded')==='true')closeMenu();
  },{passive:true});
  const pressed=(el,status)=>el.setAttribute('aria-pressed',Boolean(status));
  const fullEl=()=>document.fullscreenElement||document.webkitFullscreenElement||$('.pseudo-full');
  let resumePage=null;
  function fullscreenState(){
    const full=fullEl();
    document.body.classList.toggle('is-full',!!full);
    if(!full&&resumePage){
      const {el,top,y}=resumePage;resumePage=null;
      // Native fullscreen removes a player from layout. Restore its place
      // after the browser returns it to the document, including on mobile.
      const restore=()=>{
        if(fullEl())return;
        const dest=el.tagName==='DIALOG'||!el.isConnected?y:scrollY+el.getBoundingClientRect().top-top;
        window.scrollTo({top:dest,behavior:'instant'});
      };
      restore();requestAnimationFrame(restore);
    }
    $$('[data-full]').forEach(el=>{
      const expanded=!!full&&full.id===el.dataset.full;
      el.innerHTML=icon(expanded?'exit':'full');
      label(el,expanded?'Exit full screen':'Full screen',expanded?'退出全屏':'全屏');
    });
    updatePlayers(); window.dispatchEvent(new Event('resize'));
  }
  async function toggleFull(el){
    if(!el)return;
    if(el.classList.contains('pseudo-full')){el.classList.remove('pseudo-full');fullscreenState();return}
    if(fullEl()){await (document.exitFullscreen||document.webkitExitFullscreen)?.call(document);return}
    resumePage={el,top:el.getBoundingClientRect().top,y:scrollY};
    try{
      const enter=el.requestFullscreen||el.webkitRequestFullscreen;
      if(enter && el.tagName!=='DIALOG'){await enter.call(el);return}
    }catch(e){}
    el.classList.add('pseudo-full');fullscreenState();
  }
  document.addEventListener('fullscreenchange',fullscreenState);
  document.addEventListener('webkitfullscreenchange',fullscreenState);
  document.addEventListener('click',e=>{let button=e.target.closest('[data-full]');if(button)toggleFull(document.getElementById(button.dataset.full))});
  const players=new Set();
  let openDialog=null, movingVideo=null;
  function movePlayback(video){
    if(movingVideo===video)return;
    movingVideo=video;
    updatePlayers();
  }
  function updatePlayers(){
    const focus=fullEl()||openDialog||movingVideo;
    const destination=window.RA.routeTarget;
    const active=Array.from(players).filter(item=>item.visible && (!destination||destination.contains(item.root)));
    const center=item=>Math.abs(item.root.getBoundingClientRect().top+item.root.getBoundingClientRect().height/2-innerHeight/2);
    const playing=focus ? Array.from(players).find(item=>focus.contains(item.video)) : active.sort((a,b)=>center(a)-center(b))[0];
    players.forEach(item=>item.awake(!document.hidden && item===playing));
  }
  function register(item){
    players.add(item);
    // A fragment URL can lay out the cover and scroll to a later chapter
    // before the first callback. Only the newest observation is current.
    const io=new IntersectionObserver(entries=>{
      const latest=entries[entries.length-1];
      item.visible=latest.intersectionRatio>=.18||
        (latest.intersectionRect.height>=innerHeight*.46&&latest.intersectionRect.width>0);
      updatePlayers();
    },{threshold:[0,.05,.08,.11,.14,.18,.25,.5,.75,.95,1]});
    io.observe(item.root);
  }
  document.addEventListener('visibilitychange',updatePlayers);
  addEventListener('ra-arrive',updatePlayers);
  let scrollId;addEventListener('scroll',()=>{cancelAnimationFrame(scrollId);scrollId=requestAnimationFrame(updatePlayers)},{passive:true});
  // Anchor the film or diagram to the control that opened it. A native dialog
  // still manages focus, keyboard navigation and the background's inert state.
  let trigger=null,unfold=null,closing=false;
  function foldedFrame(dialog){
    const target=dialog.getBoundingClientRect(),start=trigger?.getBoundingClientRect();
    if(!start?.width||start.bottom<0||start.top>innerHeight)return 'scale(.92)';
    const x=start.left+start.width/2-target.left-target.width/2;
    const y=start.top+start.height/2-target.top-target.height/2;
    return 'translate3d('+x+'px,'+y+'px,0) scale('+clamp(start.width/target.width,.135,.52)+')';
  }
  function showDialog(el,source){
    openDialog=el;trigger=source;
    document.body.classList.add('modal-open');el.showModal();updatePlayers();
    if(motion.matches)return;
    unfold=el.animate([
      {transform:foldedFrame(el),opacity:0},
      {opacity:1,offset:.36},
      {transform:'none',opacity:1}
    ],{duration:525,easing:'cubic-bezier(.21,.79,.22,1)'});
  }
  function dismiss(dialog){
    if(closing||!dialog.open)return;
    if(motion.matches||dialog.classList.contains('pseudo-full')){dialog.close();return}
    const style=getComputedStyle(dialog);
    const from={transform:style.transform,opacity:style.opacity};
    unfold?.cancel();closing=true;dialog.classList.add('dismissing');
    const end=foldedFrame(dialog);
    unfold=dialog.animate([from,{transform:end,opacity:0}],{
      easing:'cubic-bezier(.5,0,.7,.45)',duration:210,fill:'forwards'
    });
    unfold.onfinish=()=>{if(dialog.open)dialog.close()};
  }
  $$('dialog').forEach(dialog=>{
    dialog.addEventListener('close',()=>{
      unfold?.cancel();unfold=null;trigger=null;closing=false;
      $('.switch-frame',dialog)?.remove();
      dialog.classList.remove('pseudo-full','dismissing');document.body.classList.remove('modal-open','is-full');
      openDialog=null;fullscreenState();
    });
    // Escape uses the native immediate close. Pointer dismissal folds the panel.
    $('[data-dismiss]',dialog).onclick=()=>dismiss(dialog);
    dialog.addEventListener('click',e=>{if(e.target===dialog&&!dialog.classList.contains('pseudo-full'))dismiss(dialog)});
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if($('.pseudo-full')){e.preventDefault();toggleFull($('.pseudo-full'));return}
      if(document.body.classList.contains('menu-open')){closeMenu();menu.focus()}
    }
    if((e.code==='Space'||e.code==='KeyK')&&!e.altKey&&!e.metaKey&&!e.ctrlKey && !e.target.closest('input,button,a,textarea,[contenteditable]')){
      const player=Array.from(players).find(p=>p.active);
      if(player){e.preventDefault();player.toggle()}
    }
  });
  const paintSlider=(el,progress,length)=>{
    if(!length)return;
    if(Number(el.max)!==length)el.max=length;
    el.value=progress;el.style.setProperty('--played',clamp(100*progress/length,0,100)+'%');
    el.setAttribute('aria-valuetext',clock(progress)+' / '+clock(length));
  };
  const setPlay=(button,wants)=>{
    if(button.dataset.state===(wants?'playing':'paused'))return;
    button.dataset.state=wants?'playing':'paused';button.innerHTML=icon(wants?'pause':'play');
    label(button,wants?'Pause':'Play',wants?'暂停':'播放');
  };
  window.RA={$, $$, asset, waitForMedia, clamp, clock, icon, motion,T,label,translate,onlang,pressed,register,updatePlayers,movePlayback,showDialog,paintSlider,setPlay,toggleFull,fullEl};
  /* An incoming shot is revealed only after its first frame is decoded. */
  const takes=$$('.take'), clips=window.COVER, frames=$('#frames'), shot=$('#shot-title'), slider=$('#reel-seek'), key=$('#reel-toggle');
  let current=0, front=0, transaction=0, raf, pending=false;
  const film={
    root:$('#home'),get video(){return $('video',takes[front])},
    active:false,wants:!motion.matches&&!navigator.connection?.saveData,
    awake(state){
      if(state===this.active)return;
      this.active=state;
      if(state&&this.wants)start();else{this.video.pause();draw()}
    },
    toggle(){
      this.wants=!this.wants;
      if(this.wants){if(this.video.ended)this.video.currentTime=0;start()}else{this.video.pause();draw()}
      setPlay(key,this.wants);
    }
  };
  const thumbs=clips.map((c,i)=>{
    let b=document.createElement('button');b.className='snip';
    let img=new Image();img.src=asset(c.thumb||'media/reel/'+c.id+'.webp');img.alt='';img.draggable=false;
    b.appendChild(img);frames.appendChild(b);b.onclick=()=>select(i,false);return b;
  });
  function info(){
    shot.textContent=T(clips[current].name);
    thumbs.forEach((b,i)=>{pressed(b,i===current);label(b,...clips[i].name)});
    setPlay(key,film.wants);
  }
  // Pan on the film clock so pausing or scrubbing always gives the same crop.
  function focusAt(keys, time){
    const right=keys.findIndex(([seconds])=>seconds>=time);
    if(right<0)return keys[keys.length-1][1];
    if(!right)return keys[0][1];
    const [start,a]=keys[right-1], [end,b]=keys[right];
    const t=(time-start)/(end-start);
    return a+(b-a)*t*t*(3-2*t);
  }
  function draw(){
    cancelAnimationFrame(raf);
    const v=film.video, length=Number.isFinite(v.duration)?v.duration:clips[current].seconds;
    const pos=v.currentTime;
    const clip=clips[current],slot=takes[front];
    if(clip.pan?.length)slot.style.setProperty('--focus',focusAt(clip.pan,pos).toFixed(2)+'%');
    if(clip.phonePan?.length)slot.style.setProperty('--phone-focus',focusAt(clip.phonePan,pos).toFixed(2)+'%');
    if(clip.tabletPan?.length)slot.style.setProperty('--tablet-focus',focusAt(clip.tabletPan,pos).toFixed(2)+'%');
    paintSlider(slider,pos,length);
    if($('#elapsed').textContent!==clock(pos))$('#elapsed').textContent=clock(pos);
    if($('#duration').textContent!==clock(length))$('#duration').textContent=clock(length);
    if(!v.paused&&film.active)raf=requestAnimationFrame(draw);
  }
  function start(){
    if(!film.active||!film.wants)return;
    const v=film.video;
    if(!v.hasAttribute('src'))return;
    v.muted=true;
    v.play().catch(e=>{
      if(v!==film.video||!film.active||e.name==='AbortError')return;
      film.wants=false;setPlay(key,false);
    });
    draw();
  }
  function prepare(i,index){
    const take=takes[index], c=clips[i], v=$('video',take);
    if(v.dataset.shot===String(i))return v;
    take.dataset.clip=c.id;
    take.style.setProperty('--focus',c.focus||'50%');
    take.style.setProperty('--phone-focus',c.phoneFocus||'var(--focus)');
    take.style.setProperty('--tablet-focus',c.tabletFocus||'var(--focus)');
    take.classList.toggle('anchor-left',!!c.anchorLeft);
    take.classList.toggle('is-portrait',c.id==='portrait' || !!c.portrait);
    v.dataset.shot=i;v.poster=asset(c.poster||c.thumb||'media/reel/'+c.id+'.webp');v.preload='auto';
    const path=c.src||'media/reel/'+c.id+'.mp4';
    const deliver=()=>{
      if(v.dataset.shot!==String(i))return;
      v.src=asset(path);v.load();
      if(v===film.video)start();
    };
    if(waitForMedia(v,path,deliver)){
      v.removeAttribute('src');v.load();
    }else deliver();
    return v;
  }
  function select(i,automatic){
    if(i<0||i>=clips.length)return;
    const ticket=++transaction;
    if(!automatic)film.wants=true;
    if(i===current){
      pending=false;film.video.currentTime=0;info();start();return;
    }
    pending=true;
    const prev=front,next=1-prev,incoming=prepare(i,next);
    const enter=()=>{
      if(transaction!==ticket || !pending)return;
      pending=false;film.video.pause();
      current=i;front=next;
      takes[next].parentElement.classList.add('started');
      takes[prev].classList.remove('active');takes[next].classList.add('active');
      if(incoming.currentTime>0)incoming.currentTime=0;
      info();if(!motion.matches)shot.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:400,easing:'ease-out'});
      draw();start();
    };
    if(incoming.readyState>=2)enter();else{
      incoming.addEventListener('loadeddata',enter,{once:true});
      setTimeout(enter,1200);
    }
  }
  takes.forEach(take=>{
    const v=$('video',take);
    v.onended=()=>{if(v===film.video&&film.wants&&!pending)select((current+1)%clips.length,true)};
    v.onplaying=v.onloadedmetadata=v.onseeked=()=>{if(v===film.video)draw()};
    v.ontimeupdate=()=>{
      if(!pending&&v===film.video&&film.active&&film.wants&&v.duration-v.currentTime<1.8&&!navigator.connection?.saveData)prepare((current+1)%clips.length,1-front);
    };
  });
  key.onclick=()=>film.toggle();slider.oninput=()=>{if(film.video.readyState){film.video.currentTime=+slider.value;draw()}};
  frames.onkeydown=e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    e.preventDefault();const i=(thumbs.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1)+clips.length)%clips.length;
    thumbs[i].focus();select(i,false);
  };
  let touchAt;
  film.root.addEventListener('touchstart',e=>{touchAt=e.target.closest('button,input,a')?null:e.touches[0]},{passive:true});
  film.root.addEventListener('touchend',e=>{
    if(!touchAt)return;
    const d=touchAt.clientX-e.changedTouches[0].clientX;
    if(Math.abs(d)>50&&Math.abs(touchAt.clientY-e.changedTouches[0].clientY)<35)select((current+(d>0?1:-1)+clips.length)%clips.length,false);
  },{passive:true});
  onlang(info);
  prepare(0,0);draw();register(film);
  motion.addEventListener('change',()=>{if(motion.matches&&film.wants)film.toggle()});
  /* High-resolution framework plate. Scroll or drag to inspect it at 2–4×. */
  const paper=$('.paper'), figure=$('img',paper), dialog=$('#method-modal');let zoom=1,drag;
  function resizePaper(next) {
    const x=(paper.scrollLeft+paper.clientWidth/2)/paper.scrollWidth;
    const y=(paper.scrollTop+paper.clientHeight/2)/paper.scrollHeight;
    zoom=clamp(next,1,4);
    const width=Math.min(paper.clientWidth,paper.clientHeight*(figure.naturalWidth/figure.naturalHeight || 2));
    figure.style.width=width*zoom+'px';figure.style.marginBlock=Math.max(0,(paper.clientHeight-figure.clientHeight)/2)+'px';
    paper.scrollLeft=(x||.5)*paper.scrollWidth-paper.clientWidth/2;
    paper.scrollTop=(y||.5)*paper.scrollHeight-paper.clientHeight/2;
    paper.classList.toggle('zoomed',zoom>1);
    $('[data-scale="-1"]').disabled=zoom===1;$('[data-scale="1"]').disabled=zoom===4;
  }
  $$('[data-open-method]').forEach(b=>b.onclick=()=>{showDialog(dialog,b);resizePaper(1)});
  $$('[data-scale]').forEach(b=>b.onclick=()=>resizePaper(zoom+Number(b.dataset.scale)));
  figure.onload=()=>{if(dialog.open)resizePaper(zoom)};
  figure.ondblclick=()=>resizePaper(zoom===1?2:1);
  figure.draggable=false;
  paper.onpointerdown=e=>{if(e.pointerType==='mouse'&&zoom>1){drag=[e.clientX,e.clientY,paper.scrollLeft,paper.scrollTop];paper.setPointerCapture(e.pointerId)}};
  paper.onpointermove=e=>{if(drag){paper.scrollLeft=drag[2]+drag[0]-e.clientX;paper.scrollTop=drag[3]+drag[1]-e.clientY}};
  paper.onlostpointercapture=()=>{drag=null};
  addEventListener('resize',()=>{if(dialog.open)resizePaper(zoom)});
})();

