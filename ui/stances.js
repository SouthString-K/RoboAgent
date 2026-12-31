/* Display clock shared by the film, small plan and orbit view. Interaction
   candidates appear only after G1 has reached the observation point. */
(()=>{
  'use strict';
  const {clamp,T}=RA;
  const ease=(v,a,b)=>{const u=clamp((v-a)/(b-a),0,1);return u*u*(3-2*u)};
  const sceneTime=(id,t)=>Math.max(0,t);
  const duration=id=>G1_STANCES[id].frames/G1_STANCES[id].fps;
  function actionFrame(id,frame){
    const samples=G1_STANCES[id].actionSamples;
    if(!samples)return frame;
    const i=clamp(Math.floor(frame),0,samples.length-1);
    return samples[i]+(frame-i)*((samples[i+1]??samples[i])-samples[i]);
  }
  function state(id,time){
    const p=G1_STANCES[id],f=time*p.fps+1e-7;
    const index=p.events.findIndex(e=>e.observe<=f&&f<e.arrival+20);
    const e=p.events[index];
    if(!e)return {f,index,event:null,report:'',alpha:0,other:0,ring:0,selected:0,planning:false,heading:false};
    const {generate,select,lock,depart,arrival}=e;
    const age=f-generate,delta=f-arrival;
    const planning=f<depart;
    const heading=e.kind==='handover'||e.kind==='meet';
    const selected=ease(f,select-3,select+10);
    const report=f<generate?heading?'facing':'observe':f<select?'candidate':f<depart?'selected':
      delta< -21?'approach':delta<0?'aligning':'aligned';
    return {f,index,event:e,report,selected,planning,heading:heading&&delta< -4,
      other:age<0?0:1-ease(f,select+2,lock),
      alpha:age<0?0:(.536+.17*ease(age,0,11)+.2*ease(f,select,select+10)-.43*ease(f,depart-2,depart+17))*(1-ease(delta,-10,0)),
      ring:age<0?0:1-ease(delta,4,13)};
  }
  const words={
    observe:['At the observation point','到达观察位'],
    facing:['Read the person’s facing direction','观察接收人朝向'],
    candidate:['Sample possible stances','生成候选站位'],
    selected:['Select the target stance','选定站位'],
    approach:['Approach the selected stance','走向选定的站位'],
    aligning:['Align with the target','对齐目标站位'],
    aligned:['Pose aligned','站位已对齐']
  };
  function caption(node,id,t){
    const phase=id&&state(id,t).report;
    if(!phase){node.hidden=true;node.dataset.state='';return}
    const text=T(words[phase]);
    if(node.textContent!==text)node.textContent=text;
    node.dataset.state=phase;node.hidden=false;
  }
  function drawMap(ctx,id,project,scale,time){
    const s=state(id,time);
    const p=G1_STANCES[id],track=HOME_TRACKS[id];
    if(s.heading&&track.recipient){
      const a=p.yaw,[cx,cy]=track.recipient;
      const [x,y]=project([cx,cy]),[u,v]=project([cx+.475*Math.cos(a),cy+.475*Math.sin(a)]);
      const r=clamp(Math.hypot(u-x,v-y)/scale,28,91);
      ctx.save();ctx.translate(x,y);ctx.rotate(-a);ctx.scale(scale,scale);
      ctx.beginPath();ctx.moveTo(8,-3);ctx.lineTo(r-10,-3);ctx.lineTo(r-12,-8);ctx.lineTo(r,0);
      ctx.lineTo(r-12,8);ctx.lineTo(r-10,3);ctx.lineTo(8,3);ctx.closePath();
      ctx.lineJoin='round';ctx.lineWidth=3.4;ctx.strokeStyle='#14382e';ctx.stroke();ctx.fillStyle='#95ffda';ctx.fill();
      ctx.restore();
    }
    if(s.ring<=0)return;
    const [x,y,yaw]=track.track[s.event.arrival][0];
    s.event.variants.forEach(([dx,dy,da],i)=>{
      const main=i===1;
      if(!main&&s.other<=0)return;
      const [u,v]=project([x+dx,y+dy]);
      ctx.save();ctx.translate(u,v);ctx.rotate(-yaw-da);ctx.scale(scale,scale);
      ctx.globalAlpha=main?s.ring:s.other*.87;
      const selected=main&&s.selected>.3;
      ctx.strokeStyle='#e0f3ff';ctx.lineWidth=2.5;
      ctx.fillStyle=selected?'#187eda':'#8bd1ffbf';
      ctx.beginPath();ctx.arc(0,0,selected?16:12,0,2*Math.PI);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.moveTo(24,0);ctx.lineTo(14,-6);ctx.lineTo(14,6);ctx.closePath();ctx.fill();
      if(selected){ctx.rotate(yaw+da);ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-7,-.5);ctx.lineTo(-2,5);ctx.lineTo(7,-5);ctx.stroke()}
      ctx.restore();
    });
  }
  function makeStances(view){
    const rig=view.robot;
    const rgb=n=>new THREE.Color(n).convertSRGBToLinear();
    const ice=[rgb(0x75bcf1),rgb(0x3474a4)],cobalt=[rgb(0x077ce9),rgb(0x092e68)];
    const copies=Array.from({length:3},(_,slot)=>{
      const base=new THREE.Group(),body=new THREE.Group();
      base.name='G1 stance '+(slot+1);base.add(body);base.visible=false;
      const materials=ice.map(color=>new THREE.MeshPhongMaterial({
        color,transparent:true,opacity:.65,depthWrite:true,shininess:42,specular:0x313b48,side:THREE.FrontSide
      }));
      const links=rig.links.slice(1,55).map(original=>{
        const link=original.clone(true);
        link.traverse(m=>{
          if(!m.isMesh)return;
          m.material=materials[Number(m.material.color.r<.13)];
          m.renderOrder=4;m.castShadow=m.receiveShadow=false;
        });
        body.add(link);return link;
      });
      const marker=RA.cameraKit.ring3(.284,0x72c6ff,.92,.009);
      marker.renderOrder=2;marker.material.color.copy(ice[0]);
      base.add(marker);view.scene.add(base);
      return {base,body,marker,materials,links,main:slot===1};
    });
    const compass=new THREE.Group();
    for(const edge of [true,false]){
      const pad=edge?.012:0,shape=new THREE.Shape();
      shape.moveTo(.126-pad,-.023-pad);shape.lineTo(.296-pad,-.023-pad);shape.lineTo(.296-pad,-.068-pad);
      shape.lineTo(.407+pad,0);shape.lineTo(.296-pad,.068+pad);shape.lineTo(.296-pad,.023+pad);shape.lineTo(.126-pad,.023+pad);
      const mesh=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshBasicMaterial({color:rgb(edge?0x124434:0x8af5ce),side:THREE.DoubleSide}));
      mesh.position.z=edge?.027:.029;compass.add(mesh);
    }
    compass.visible=false;view.scene.add(compass);
    let record,active=null;
    function sample(id,e){
      const root=HOME_TRACKS[id].track[e.arrival][0];
      rig.sample(record,e.arrival);
      copies.forEach(({base,links},index)=>{
        const [dx,dy,da]=e.variants[index];
        base.position.set(root[0]+dx,root[1]+dy,root[5]+(record.toy?0:.002));
        base.rotation.z=root[2]+da;
        links.forEach((p,n)=>{
          const q=rig.links[n+1];
          p.position.copy(q.position);p.quaternion.copy(q.quaternion);p.scale.copy(q.scale);
        });
      });
    }
    return {
      copies,compass,
      bind(id,source){
        record=source;active=null;
        copies.forEach(c=>c.base.visible=false);compass.visible=false;
        const where=HOME_TRACKS[id].recipient;
        if(where){compass.position.set(...where,0);compass.rotation.z=G1_STANCES[id].yaw}
      },
      update(id,time){
        const s=state(id,time);
        compass.visible=s.heading;
        // Sample on demand. No final-pose sample is taken on room entry.
        if(s.ring>0&&active!==s.event){sample(id,s.event);active=s.event}
        if(!s.ring)active=null;
        copies.forEach(({main,base,body,marker,materials})=>{
          base.visible=(main?s.ring:s.other)>.002;
          if(!base.visible)return;
          body.visible=!main||s.alpha>.002;
          const w=main?s.selected:0;
          materials.forEach((mat,n)=>{
            mat.color.copy(ice[n]).lerp(cobalt[n],w);
            mat.opacity=Math.min(.96,(main?s.alpha:.65*s.other)*(n?1.16:1));
          });
          marker.material.opacity=.92*(main?s.ring:s.other);
          marker.material.color.copy(ice[0]).lerp(cobalt[0],w);
        });
      }
    };
  }
  function preview(id,tag,t,wide,fov){
    const spec=G1_STANCES[id],s=state(id,t);
    const event=s.event||spec.events[0],data=event.camera[tag]||event.camera.angle;
    const [position,focus,lens]=data;
    const [x,y,z]=position.map((p,i)=>p-focus[i]);
    const dolly=ease(s.f,event.observe,event.depart),top=tag==='top';
    const az=top?-Math.PI*.5:Math.atan2(y,x)+(dolly-.45)*.094;
    const el=top?Math.PI*.5-.001:Math.atan2(z,Math.hypot(x,y));
    const radius=Math.hypot(x,y,z)*(1.04-.069*dolly)*10.125/(lens*Math.tan(fov*Math.PI/360))*Math.max(1,1.48/wide);
    return {focus,az,el,radius};
  }
  RA.stance={sceneTime,duration,state,actionFrame,caption,drawMap,makeStances,preview};
})();
