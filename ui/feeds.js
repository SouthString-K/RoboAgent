/* One master clock per diagram. The small cameras never compete with the
   gallery for autoplay, and the same frame survives enlargement or scrubbing. */
(() => {
  'use strict';
  const { $, $$, asset, waitForMedia, onlang, label, motion, pressed }=window.RA;
  function cameraSync(source,feeds){
    let pending=null;
    // Let a decoder finish one correction before asking it to find another
    // keyframe. Under load a new seek every RAF can starve a paused feed.
    const correction=new WeakMap();
    const sync=(controller,exact=false)=>{
      pending=controller;
      if(!source.hasAttribute('src'))return;
      const playing=controller.active&&controller.wants&&!source.paused&&!source.seeking&&source.readyState>=2;
      for(const v of feeds){
        if(!v.hasAttribute('src')){
          if(waitForMedia(v,v.dataset.src,()=>{if(feeds.includes(v))sync(pending,true)}))continue;
          v.src=asset(v.dataset.src);
          v.muted=true;
          v.addEventListener('loadedmetadata',()=>{if(feeds.includes(v))sync(pending,true)});
          v.addEventListener('canplay',()=>{if(feeds.includes(v))sync(pending)});
          v.addEventListener('seeked',()=>{if(feeds.includes(v))sync(pending)});
          v.load();
        }
        if(!playing&&!v.paused)v.pause();
        if(v.playbackRate!==controller.rate)v.playbackRate=controller.rate;
        if(v.readyState<1)continue;
        const now=performance.now();
        const offset=source.currentTime-v.currentTime,lag=Math.abs(offset);
        const jump=exact||!playing,prev=correction.get(v);
        const since=prev?now-prev.time:Infinity;
        if(lag>(jump?.009:.059)&&(jump||(!v.seeking&&(since>330||lag>.375)))){
          // Some decoders suspend the clock for the duration of a seek. If
          // a correction leaves the same camera behind again, compensate for
          // the measured delay. Pauses and manual seeks stay frame accurate.
          const lead=!jump&&lag<.375&&since<1250?
            Math.min(.18*controller.rate,Math.max(0,prev.lead+offset*.8)):0;
          correction.set(v,{time:now,lead});
          v.currentTime=Math.max(0,Math.min(v.duration-.001,source.currentTime+lead));
        }
        // Queue play even while the target frame is decoding. Waiting for
        // canplay after every rate change can otherwise leave it suspended.
        if(playing&&v.paused&&!v.ended)v.play().catch(()=>{});
      }
    };
    for(const event of ['waiting','pause'])source.addEventListener(event,()=>feeds.forEach(v=>v.pause()));
    for(const event of ['seeking','seeked','playing'])source.addEventListener(event,()=>{if(pending)sync(pending,true)});
    return sync;
  }
  function popCameras(root){
    const buttons=$$('button[data-stream]',root);
    if(!buttons.length)return;
    const scrim=document.createElement('div');
    scrim.className='feed-shade';scrim.hidden=true;
    root.appendChild(scrim);
    const names=buttons.map(b=>b.dataset.label.split('|'));
    let selected=null,flight;
    function show(btn){
      const next=btn===selected?null:btn,target=next||selected;
      if(!target)return;
      flight?.cancel();
      const a=target.getBoundingClientRect();
      selected=next;
      scrim.hidden=!selected;
      root.classList.toggle('watch-feed',!!selected);
      buttons.forEach((b,i)=>{
        const active=b===selected;
        pressed(b,active);
        b.classList.toggle('pop-feed',active);
        $('use',b).setAttribute('href',active?'#ic-close':'#ic-full');
        label(b,...(active?(b.dataset.stream==='floor'?['Close floor plan','收起路线图']:['Close camera view','收起相机画面']):names[i]));
      });
      if(motion.matches)return;
      const z=target.getBoundingClientRect();
      if(!a.width||!z.width)return;
      const dx=a.left+a.width*.5-z.left-z.width*.5,dy=a.top+a.height*.5-z.top-z.height*.5;
      flight=target.animate([
        {translate:dx+'px '+dy+'px',scale:(a.width/z.width)+' '+(a.height/z.height),borderRadius:'14px'},
        {translate:'0 0',scale:'1 1',borderRadius:'14px'}
      ],{duration:next?495:330,easing:'cubic-bezier(.22,.75,.18,1)'});
      if(next)scrim.animate([{opacity:0},{opacity:1}],{duration:310});
    }
    buttons.forEach(b=>b.onclick=()=>show(b));
    scrim.onclick=()=>show(null);
    window.addEventListener('keydown',e=>{
      if(selected&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();show(null)}
    },true);
    // Some browsers reserve Escape for the native full-screen surface.
    // Collapse its overlay as well so the normal page is ready on return.
    const leaveScreen=()=>{
      if(selected&&!document.fullscreenElement&&!document.webkitFullscreenElement)show(null);
    };
    for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,leaveScreen);
    return ()=>show(null);
  }
  Object.assign(window.RA,{cameraSync,popCameras});
})();
