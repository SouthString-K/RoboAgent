/* A continuous planning loop. No task script or sequence of commands. */
(()=>{
  const {T}=window.RA;
  const marks=[
    '<path d="m3 16 15-8 15 8-15 8z" fill="#45564928"/><path d="m3 21 15 8 15-8m-30 5 15 8 15-8M11 12l15 8M10 20l14-8"/><circle cx="18" cy="8" r="2.4" class="point"/>',
    '<path d="M7 18h5q3 0 3-4v-3q0-4 4-4h6M15 14v8q0 6 5 6h5M15 18h12"/><circle cx="5" cy="18" r="3" fill="#334037"/><circle cx="28" cy="7" r="3"/><circle cx="30" cy="18" r="3" class="point"/><circle cx="28" cy="28" r="3"/>',
    '<path d="M21 23c-3.2-4.1-7.1-8.9-7.1-12.8a7.1 7.1 0 1 1 14.2 0C28.1 14 24 19 21 23Z"/><circle class="point" cx="21" cy="10" r="2.4"/><path d="M12 30h16c5 0 6-6 1-6h-3M10 24H8q-5 0-5-5t6-5" stroke-dasharray="3 3"/><circle cx="9" cy="30" r="2.4"/>'
  ];
  const names=[['Spatial memory','空间记忆'],['Planner','规划器'],['Waypoint + skill','目标点与技能']];
  window.RA.planner=root=>{
    const nodes=marks.map((paths,i)=>{
      if(i)root.insertAdjacentHTML('beforeend','<i aria-hidden="true"><b></b></i>');
      const d=document.createElement('div');
      d.className='function-node';
      d.innerHTML='<svg aria-hidden="true" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+paths+'</svg><span></span>';
      root.append(d);return d;
    });
    const signals=Array.from(root.querySelectorAll('i b'));let lang='';
    return t=>{
      if(lang!==document.documentElement.lang){
        lang=document.documentElement.lang;
        nodes.forEach((d,i)=>d.lastChild.textContent=T(names[i]));
      }
      const v=t*.50;
      nodes.forEach((d,i)=>{
        const w=.5+.5*Math.cos(Math.PI*2*(v-i*.33));
        d.style.setProperty('--signal',w.toFixed(3));
      });
      signals.forEach((star,i)=>{
        const q=((v-i/3+1)%1)*3;
        star.style.left=(Math.min(q,1)*100).toFixed(2)+'%';
        star.style.opacity=q<1?Math.min(1,q*6,(1-q)*7).toFixed(3):'0';
      });
    };
  };
})();
