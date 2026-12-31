/* Continuous camera hand-off, chapter navigation and film-strip movement. */
(() => {
  'use strict';
  const { $, $$, clamp, movePlayback, motion, fullEl, onlang }=window.RA;
  const doc=document.documentElement;
  const home=$('#home'), header=$('#header'), menu=$('#menu'), system=$('#system');
  const slot=$('.lab-slot'), screen=$('#lab-screen'), lab=$('#lab'), subject=$('#joint-replay');
  const toast=$('.lab-toast',screen);
  const line=document.createElement('i');
  line.className='itinerary';line.setAttribute('aria-hidden','true');menu.append(line);
  const nav=$$('a',menu).map((a,i)=>{
    a.style.setProperty('--order',i);
    return {a,target:$(a.hash)};
  });
  const meter = (q, a, b)=>clamp((q-a)/(b-a),0,1);
  const smooth=(q,a,b)=>{const r=meter(q,a,b);return r*r*(3-2*r)};
  const interp=(a,b,t)=>a+(b-a)*t;
  const px=x=>x.toFixed(2)+'px';
  const set=(el,name,val)=>el.style.setProperty('--'+name,val);
  const sections=[$('#training'),$('#demos')];
  const feeds=$$('.sensors>*');
  let headingOffset,edge,openHeight,landing,introEnd,width,height,dock;
  const chapters=$$('main>.chapter');
  let previous=-1,activeLink=null,waiting=false,geometryDirty=true,ride=null;
  let cut=null;
  const title=$('.intro',system);
  // The shot follows the scroll position. The wipe completes on its own, so
  // resting the wheel between chapters always leaves one legible picture.
  function revealFilm(show){
    const isShown=screen.classList.contains('projecting');
    if(isShown===show)return;
    screen.classList.toggle('projecting',show);
    if(cut && cut.playState==='running'){cut.reverse();return}
    cut=screen.animate([
      {clipPath:'inset(0 0 0 100% round 34px 0 0 34px)'},
      {clipPath:'inset(0 0 0 0 round 0px 0 0 0px)'}
    ],{duration:show?485:365,easing:'cubic-bezier(.63,.04,.23,1)',direction:show?'normal':'reverse'});
    cut.onfinish=()=>{cut=null};
  }

  function refreshGeometry(){
    width=doc.clientWidth;height=innerHeight;openHeight=home.offsetHeight;
    const pad=parseFloat(getComputedStyle(doc).scrollPaddingTop)||0;
    headingOffset=pad;
    const anchorOffset=pad+parseFloat(getComputedStyle(system).scrollMarginTop);
    const anchor=system.getBoundingClientRect().top+scrollY;
    // Arrive a few pixels before the automatic scroll stops.
    landing=Math.max(openHeight*.8,anchor-Math.max(25,anchorOffset)-clamp(height*.069,26,65));
    // The introduction is pinned above the moving frame only when enough space opens.
    const intro=$('.intro',system);
    introEnd=anchor-landing+intro.offsetTop+intro.offsetHeight;
    const rect=slot.getBoundingClientRect();
    dock={left:rect.left,top:rect.top+scrollY,width:rect.width,height:rect.height};
    edge=innerWidth<=700?10:15;
    set(home,'open-height',px(openHeight));
    geometryDirty=false;
  }
  function handleFlight(y,changed){
    const disabled=motion.matches||!!fullEl();
    const p=disabled?1:clamp(y/landing,0,1);
    if(previous===p&&!changed)return;
    previous=p;
    const visible= !disabled && p<1, inMotion=visible&&p>.01;
    const showing=p>=.203;
    const hide= !disabled&&p>=.495;
    home.classList.toggle('cover-out',hide);
    header.classList.toggle('over-stage',inMotion&&p<.74);
    // Only the incoming film is played as the title recedes.
    movePlayback(inMotion&&showing&&!ride?.distant?lab:null);
    if(home.inert!==(!disabled&&showing))home.inert=!disabled&&showing;
    const copy=smooth(p,0,.231);
    const film=smooth(p,0,.213);
    set(home,'copy-alpha',disabled?1:1-copy);
    set(home,'copy-rise',px(disabled?0:-Math.min(103,openHeight*.122)*copy));
    set(home,'film-alpha',disabled?1:1-film);
    set(home,'film-rise',px(disabled?0:Math.min(40,y*.35)+film*26));
    set(home,'shot-alpha',disabled?1:1-smooth(p,.345,.49));
    set(home,'push',disabled?1:(1+.064*smooth(p,0,.45)).toFixed(4));
    const t=smooth(p,.49,1);
    const x=dock.left*t;
    const w=interp(width,dock.width,t),h=interp(height,dock.height,t);
    const offset=(dock.top-y)*t,cap=Math.max(0,height-h-edge*t);
    const top=interp(Math.min(offset,cap),offset,smooth(p,.73,.99));
    const intro=p===1?1:smooth(top,introEnd+2,introEnd+51);
    const stack=smooth(p,.755,.982);
    const lift=inMotion?y-landing:0;
    title.style.pointerEvents=intro<.6?'none':'';
    set(system,'intro-alpha',intro);
    set(system,'intro-lift',px(lift+(1-intro)*18));
    set(system,'pair-rise',px(p>.70&&inMotion?top-(dock.top-y):0));
    set(system,'label-alpha',smooth(p,.858,.99));
    set(system,'side-label-alpha',smooth(p,.924,.996));
    set(system,'stack-alpha',stack);
    set(system,'route-enter',smooth(p,.797,.939));
    set(system,'route-wipe',(100-100*smooth(p,.775,.917)).toFixed(2)+'%');
    set(system,'flow-wipe',(100-101*smooth(p,.786,.956)).toFixed(2)+'%');
    set(system,'stack-dx',px((1-stack)*Math.min(41,width*.04)));
    set(system,'reveal-edge',((1-smooth(p,.727,1))*97).toFixed(2)+'%');
    feeds.forEach((node,i)=>{
      const v=smooth(p,.865+i*.021,.945+i*.026);
      set(node,'feed-alpha',v);
      set(node,'feed-rise',px((1-v)*20));
    });
    if(!inMotion){
      if(screen.classList.contains('flying')){
        cut?.cancel();cut=null;
        screen.classList.remove('flying','projecting');
        screen.removeAttribute('style');
        window.RA.jointFraming(0);
        subject.style.removeProperty('transform');toast.style.removeProperty('transform');
        screen.inert=false;
      }
      return;
    }
    // Carry the live joint replay through the move. Its clock survives a reversal.
    if(ride?.distant||(!screen.classList.contains('flying')&&p>.51)){
      screen.classList.toggle('projecting',showing);
    }
    if(changed||!screen.classList.contains('flying')){
      screen.classList.add('flying');
      screen.inert=true;
      screen.style.width=px(width);screen.style.height=px(height);
    }
    // Cancel nonuniform scaling so the moving G1 stays in proportion during docking.
    const sx=w/width,sy=h/height;
    window.RA.jointFraming(w/h,1-t);
    set(screen,'backdrop',(1-smooth(p,.52,.963)).toFixed(3));
    set(screen,'feather',(t*22).toFixed(2)+'%');
    screen.style.transform='translate3d('+px(x)+','+px(top)+',0) scale('+sx+','+sy+')';
    screen.style.borderRadius=px(edge*t/sx)+' / '+px(edge*t/sy);
    subject.style.transform='scaleX('+(sy/sx)+')';
    const ix=interp(Math.min(width*.056,76),w*.5,t),iy=interp(Math.min(height*.067,56),0,t);
    toast.style.transform='translate3d('+px(ix/sx)+','+px(-iy/sy)+',0) scale('+1/sx+','+1/sy+') translateX('+(-50*t)+'%)';
    revealFilm(showing);
  }

  const pills=[];
  function rail(host,selector){
    if(!host)return;
    const bar=document.createElement('i');
    bar.className='rail';bar.setAttribute('aria-hidden','true');
    host.appendChild(bar);
    let last=-1;
    const items=$$('button',host);
    items.forEach((b,i)=>set(b,'order',i));
    const follow=()=>{
      const i=items.findIndex(el=>el.getAttribute('aria-pressed')==='true');
      const item=items[i];
      if(!item||!item.offsetWidth||motion.matches){
        host.classList.remove('tracked');bar.style.opacity=0;return;
      }
      const node=selector?$(selector,item):item;
      let left=0,top=0,n=node;
      while(n&&n!==host){left+=n.offsetLeft;top+=n.offsetTop;n=n.offsetParent}
      if(n!==host)return;
      bar.style.borderRadius=getComputedStyle(node).borderTopLeftRadius;
      bar.style.width=node.offsetWidth+'px';bar.style.height=node.offsetHeight+'px';
      bar.style.transform='translate3d('+left+'px,'+top+'px,0)';
      bar.style.opacity=1;host.classList.add('tracked');
      if(last<0)bar.getAnimations().forEach(a=>{if(a.transitionProperty)a.finish()});
      last=i;
    };
    new MutationObserver(follow).observe(host,{attributes:true,subtree:true,attributeFilter:['aria-pressed']});
    new ResizeObserver(follow).observe(host);
    pills.push(follow);follow();
  }
  rail($('#frames'));
  $$('.choices').forEach(el=>rail(el,'.choice-pic'));
  $$('.scene-tools>*').forEach((el,i)=>set(el,'order',i));
  function markNav(link,force=false){
    if(!force&&activeLink===link)return;
    activeLink=link;
    nav.forEach(({a})=>{
      if(link===a)a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    });
    menu.classList.toggle('tracked',!motion.matches&&innerWidth>900);
    if(!link||motion.matches||innerWidth<=900){line.style.opacity=0;return}
    line.style.width=link.offsetWidth+'px';
    line.style.transform='translateX('+link.offsetLeft+'px)';
    line.style.opacity='1';
  }
  function frame(){
    waiting=false;
    const changed=geometryDirty;
    if(changed)refreshGeometry();
    const y=Math.max(0,scrollY),limit=Math.max(1,doc.scrollHeight-height);
    const focused=nav.filter(({target})=>target.getBoundingClientRect().top<height*.33).at(-1);
    const edges=sections.map(el=>el.getBoundingClientRect().top);
    header.classList.toggle('scrolled',y>38);
    set(header,'read',clamp(y/limit,0,1));
    const selected=y+1>=limit?nav.at(-1):focused;
    markNav(ride?ride.link:selected?.a||(y>landing*.62?nav[0].a:null),changed);
    handleFlight(y,changed);
    if(!motion.matches)sections.forEach((el,i)=>{
      const reveal=smooth(edges[i],height*.29,height*1.01);
      set(el,'edge',(reveal*5.25).toFixed(3)+'%');
      set(el,'bend',px(Math.min(width*.065,76)*reveal));
    });
  }
  function requestFrame(){
    if(!waiting){waiting=true;requestAnimationFrame(frame)}
  }
  function measure(){
    geometryDirty=true;requestFrame();
    pills.forEach(update=>update());
  }

  /* Give consecutive sections their own entrance order, also on the way back. */
  const reveals=new Map();
  function register(selector,effect,delay=0,gap=0){
    $$(selector).forEach((el,i)=>{
      el.dataset.effect=effect;
      set(el,'wait',(delay+gap*i)+'ms');
      reveals.set(el,effect);
    });
  }
  register('.chapter:not(.system) .intro h2, .process-head h2','label');
  register('.chapter:not(.system) .intro p','text',85);
  register('.room-tabs','text',122);
  register('#homes .choice[data-kind=route]','tile',0,65);
  register('#homes .choice[data-kind=real]','tile',0,65);
  register('#runs .choice','tile',0,76);
  register('.screen-holder','media',62);
  register('.chapters','aside',132);
  register('.gallery-meta,.event-copy,.computing,.learn-provenance','text',80);
  register('#nav-player','media',35);
  register('.learn-flow .learn-stage','tile',40,100);
  register('#learn-policy,.training-notes','text',70);
  register('.hardware-stage','media',10);
  register('.component','aside',56,68);
  const enters=new IntersectionObserver(entries=>{
    for(const item of entries){
      const el=item.target;
      if(motion.matches)continue;
      if(item.isIntersecting||ride?.prepared?.has(el)){
        el.classList.remove('is-waiting');
      }else if(item.boundingClientRect.height>0){
        const above=item.boundingClientRect.bottom<innerHeight*.1;
        set(el,'from',(above?-1:1)*(reveals.get(el)==='aside'?16:40)+'px');
        el.classList.remove('media-ready');
        el.classList.add('is-waiting');
      }
    }
  },{rootMargin:'8% 0px 12% 0px',threshold:0});

  function configure(){
    doc.classList.toggle('travel',!motion.matches);
    previous=-1;geometryDirty=true;
    enters.disconnect();
    reveals.forEach((effect,el)=>{
      el.classList.remove('is-waiting','media-ready');
      el.classList.toggle('enter-set',!motion.matches);
      if(!motion.matches){
        const r=el.getBoundingClientRect();
        if(r.top>=innerHeight*.962||r.bottom<=0)el.classList.add('is-waiting');
        enters.observe(el);
      }
    });
    frame();pills.forEach(update=>update());
  }
  document.addEventListener('transitionend',e=>{
    if(e.target.dataset.effect==='media'&&e.propertyName==='translate'&&!e.target.classList.contains('is-waiting'))e.target.classList.add('media-ready');
  });

  /* Anchor links use a bounded acceleration curve. Native scrolling stays free. */
  function stop(){
    if(!ride)return;
    cancelAnimationFrame(ride.id);
    const {passing,prepared}=ride;
    ride=null;
    passing.forEach(el=>el.classList.remove('passing'));
    // Re-observe every early entrance. An interrupted jump may not reach it.
    prepared.forEach(el=>{enters.unobserve(el);enters.observe(el)});
    window.RA.routeTarget=null;
    header.classList.remove('moving');
    dispatchEvent(new Event('ra-arrive'));requestFrame();
  }
  function followLink(el,to,keyboard){
    stop();
    const start=scrollY;
    const targetY=()=>{
      const offset=headingOffset+(parseFloat(getComputedStyle(to).scrollMarginTop)||0);
      return to===home?0:clamp(scrollY+to.getBoundingClientRect().top-offset,0,doc.scrollHeight-innerHeight);
    };
    const distance=Math.abs(targetY()-start);
    const shared=(to===home||to===system)&&start<landing+height*.38;
    const duration=motion.matches||distance<6?0:shared
      ?clamp(535+685*distance/landing,545,1230)
      :clamp(500+Math.sqrt(distance)*7,570,1190);
    const link=nav.find(item=>item.target===to)?.a||null;
    const distant=duration>0&&!shared&&distance>height*1.68;
    const passing=[],prepared=new Set();
    if(distant){
      const minY=Math.min(start,targetY()),maxY=Math.max(start,targetY())+height;
      // Skipped chapters appear as a continuous strip, with no empty frames.
      for(const chapter of chapters){
        const bounds=chapter.getBoundingClientRect();
        if(chapter!==to&&bounds.bottom+start>minY&&bounds.top+start<maxY)passing.push(chapter);
      }
      passing.forEach(el=>el.classList.add('passing'));
    }
    ride={link,id:0,distant,passing,prepared};
    window.RA.routeTarget=to;
    header.classList.toggle('moving',duration>0);
    const begin=performance.now();
    const step=now=>{
      if(!ride)return;
      const t=duration?clamp((now-begin)/duration,0,1):1;
      if(distant&&!ride.approaching&&t>=.285){
        ride.approaching=true;
        const targetTop=targetY()-scrollY;
        for(const node of reveals.keys()){
          if(!to.contains(node))continue;
          const bounds=node.getBoundingClientRect();
          if(bounds.top<targetTop+height*1.05&&bounds.bottom>targetTop)prepared.add(node);
        }
        prepared.forEach(node=>node.classList.remove('is-waiting'));
      }
      const f=shared?t*t*(3-2*t):distant
        ?(t<.5?2*t*t:1-2*(1-t)**2)
        :(t<.5?4*t*t*t:1-4*(1-t)**3);
      window.scrollTo({top:interp(start,targetY(),f),behavior:'instant'});
      if(t<1){ride.id=requestAnimationFrame(step)}
      else{
        stop();
        if(keyboard){
          const focus=to.querySelector('h1,h2')||to;
          focus.tabIndex=-1;focus.focus({preventScroll:true});
          focus.addEventListener('blur',()=>focus.removeAttribute('tabindex'),{once:true});
        }
        requestFrame();
      }
    };
    if(location.hash!==el.hash)history.pushState(null,'',el.hash);
    step(begin);
  }
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]');
    if(!a||!a.hash||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.button!==0)return;
    const target=document.getElementById(a.hash.slice(1));if(!target)return;
    e.preventDefault();followLink(a,target,e.detail===0);
  });
  ['wheel','touchstart','pointerdown','popstate'].forEach(name=>addEventListener(name,stop,{passive:true}));
  addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','PageDown','PageUp','Home','End','Escape',' '].includes(e.key))stop()});
  addEventListener('scroll',requestFrame,{passive:true});
  addEventListener('resize',measure,{passive:true});
  addEventListener('pageshow',measure);
  motion.addEventListener('change',()=>{stop();configure()});
  document.fonts.ready.then(measure);
  const geometryObserver=new ResizeObserver(measure);
  geometryObserver.observe(slot);
  geometryObserver.observe(home);
  geometryObserver.observe($('.system-pair'));
  geometryObserver.observe($('.intro',system));
  onlang(measure);
  configure();
})();

