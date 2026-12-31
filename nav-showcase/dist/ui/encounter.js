/* Compare the two routes. Relative movement comes from the animated
   pelvis track, independently of the camera or training data. */
(()=>{
  'use strict';
  const { $, $$, T, onlang, clamp, pressed }=RA;
  RA.encounter=run=>{
    const box=$('#encounter'),map=$('.pass-map canvas',box).getContext('2d');
    const plot=$('.trace-chart canvas',box).getContext('2d');
    const slider=$('input',box),buttons=$$('button',box),values=$$('output',box);
    const fps=run.fps,N=Math.ceil(run.stop*fps),moss='#265c42',graphite='#585165',berry='#9e476f';
    const [cx,cy,w]=run.center;
    const project=([x,y])=>[1120*(.5+(x-cx)/w),315-1120*(y-cy)/w];
    const route=run.track.slice(0,N).map(p=>project(p[0]));
    const walker=run.track.slice(0,N).map(p=>project(p[1]));
    const baseline=run.direct.map(project);
    let frame=-1,active=false,player=null;
    slider.max=N-1;
    function curve(g,coords,clr,width,dashes=[],until=coords.length){
      g.setLineDash(dashes);
      g.beginPath();g.strokeStyle=clr;g.lineWidth=width;
      for(let i=0;i<until;i++)g[i?'lineTo':'moveTo'](...coords[i]);
      g.stroke();g.setLineDash([]);
    }
    function dot(g,point,clr,r){
      g.beginPath();g.arc(...point,r,0,Math.PI*2);
      g.fillStyle=clr;g.strokeStyle='#fff';g.lineWidth=r*.26;
      g.fill();g.stroke();
    }
    function drawFloor(k){
      map.clearRect(0,0,1120,630);
      map.lineCap=map.lineJoin='round';
      curve(map,baseline,'#ffffffe8',12);
      curve(map,baseline,'#52575d',5,[13,13]);
      curve(map,walker,'#ffffffbf',9);
      curve(map,walker,berry+'a3',4,[6,9]);
      curve(map,route,'#fff',14);
      curve(map,route,moss+(active?'7e':'ed'),7);
      dot(map,route[0],'#fff',11);
      dot(map,route.at(-1),moss,12);
      if(!active)return;
      curve(map,walker,berry,5,[],k+1);
      curve(map,route,moss,8,[],k+1);
      dot(map,walker[k],berry,17);
      dot(map,route[k],moss,21);
      const [x,y]=route[k];
      map.save();map.translate(x,y);map.rotate(-run.track[k][0][2]);
      map.fillStyle='#fff';map.beginPath();
      map.moveTo(-8,-9);map.lineTo(13,0);map.lineTo(-8,9);map.lineTo(-4,0);map.fill();
      map.restore();
    }
    // Resolve a short displacement into forward and lateral components.
    const travel=run.track.map(([p],i)=>{
      const a=Math.max(0,i-5),b=Math.min(run.track.length-1,i+5);
      const [ax,ay]=run.track[a][0],[bx,by]=run.track[b][0];
      const dx=(bx-ax)*fps/(b-a),dy=(by-ay)*fps/(b-a);
      const cs=Math.cos(p[2]),sn=Math.sin(p[2]);
      return [cs*dx+sn*dy,cs*dy-sn*dx];
    });
    const peak=Math.max(...travel.slice(0,N).flat().map(Math.abs),.01);
    run.travel=travel.map(pair=>pair.map(v=>v/peak));
    let left=89,right=1314;
    const x=i=>left+(right-left)*i/(N-1),y=v=>146-v*120;
    const buildPoints=()=>[0,1].map(j=>run.travel.slice(0,N).map((v,i)=>[x(i),y(v[j])]));
    let points=buildPoints();
    const direction=(v,i)=>Math.abs(v)<.09?'—':i===0?
      (v<0?T('Back','后撤'):T('Forward','前进')):(v<0?T('Right','向右'):T('Left','向左'));
    function drawPlot(k){
      const small=plot.canvas.clientWidth<482;
      const height=small?509:354;
      if(plot.canvas.height!==height||small!==(left>90)){
        plot.canvas.height=height;
        left=small?126:89;right=small?1292:1314;
        slider.style.left=(left/1344*100)+'%';
        slider.style.width=((right-left)/1344*100)+'%';
        points=buildPoints();
      }
      plot.setTransform(1,0,0,1,0,0);
      plot.clearRect(0,0,1344,height);
      const factor=height/354;
      plot.scale(1,factor);
      plot.lineJoin=plot.lineCap='round';
      plot.fillStyle='#edf3ef';
      const retreat=run.travel.findIndex(v=>v[0]<-.16);
      const recover=run.travel.findIndex((v,i)=>i>retreat&&v[0]>.16);
      if(retreat>=0&&recover>retreat)plot.fillRect(x(retreat),14,x(recover)-x(retreat),257);
      plot.font='485 '+(small?47:32)+'px Inter,Arial,sans-serif';
      const write=(s,px,py)=>{
        plot.save();plot.scale(1,1/factor);plot.fillText(s,px,py*factor);plot.restore();
      };
      plot.textBaseline='middle';plot.textAlign='right';
      for(const v of [1,.5,0,-.5,-1]){
        curve(plot,[[left,y(v)],[right,y(v)]],v?'#d9dddc':'#959b9a',v?1.7:2.6);
        if(!v||Math.abs(v)===1){
          plot.fillStyle='#595f62';write(v>0?'+':v<0?'−':'·',left-16,y(v));
        }
      }
      plot.textAlign='center';
      for(let t=0;t<=run.stop;t+=2){
        const q=x(t*fps);
        plot.fillStyle='#595f62';write(t+' s',q,318);
      }
      curve(plot,points[1],graphite,small?6:4.8);
      curve(plot,points[0],moss,small?7:6);
      if(active){
        curve(plot,[[x(k),12],[x(k),279]],'#181d1e',2.25);
        plot.save();plot.scale(1,1/factor);
        run.travel[k].slice(0,2).forEach((v,i)=>dot(plot,[x(k),y(v)*factor],i?graphite:moss,small?15:11));
        plot.restore();
      }
      values.forEach((el,i)=>{
        const s=active?direction(run.travel[k][i],i):'—';
        if(el.textContent!==s)el.textContent=s;
      });
      buttons.forEach(b=>pressed(b,active&&Math.abs(k-Number(b.dataset.at)*fps)<.98));
      slider.value=k;
      const at=(k/fps).toFixed(1);
      slider.setAttribute('aria-valuetext',active?at+' s, '+values.map(v=>v.textContent).join(', '):T('Outside navigation','导航段之外'));
    }
    function update(time,p,force=false){
      player=p;
      if(!box.open)return;
      const t=time,now=t>=0&&t<run.stop;
      const k=clamp(Math.floor(t*fps+.0001),0,N-1);
      if(!force&&frame===k&&active===now)return;
      frame=k;active=now;
      drawFloor(k);drawPlot(k);
    }
    const review=t=>{
      if(!player)return;
      if(player.wants)player.toggle();
      player.seek(t);
    };
    slider.oninput=()=>review((Number(slider.value)+.08)/fps);
    buttons.forEach(button=>button.onclick=()=>review(+button.dataset.at));
    function refresh(){if(player)update(player.timepoint,player,true)}
    new ResizeObserver(refresh).observe(plot.canvas);
    box.addEventListener('toggle',refresh);onlang(refresh);
    return update;
  };
})();
