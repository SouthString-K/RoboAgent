/* Walkable cuts of the RoboHome sets. The browser scene, film and route
   map use the same 24 fps time samples and local gait keys. */
(function(){
  'use strict';
  const { $, $$, icon, label, T, onlang, pressed, clamp, motion, simulation:sim, cameraKit, stance }=window.RA;
  const { View, ring3, shadow, readBytes, orbit, init3D, loadScript, mix, halfPi }=cameraKit;
  const {stage,root,transport}=sim;
  const layer=document.createElement('div');layer.className='home-view';layer.setAttribute('role','img');layer.hidden=true;layer.tabIndex=0;
  const controls=document.createElement('div');controls.className='home-tools';controls.hidden=true;
  const toggle=document.createElement('button');toggle.className='scene-toggle';
  controls.innerHTML='<div class="seg home-angles"><button data-room-view="angle">3/4</button><button data-room-view="side"></button><button data-room-view="top"></button></div>'+
    '<div class="seg"><button id="home-follow"></button><button id="home-walls"></button></div>'+
    '<button class="circle" id="home-plus">'+icon('plus')+'</button><button class="circle" id="home-minus">'+icon('minus')+'</button>';
  stage.append(layer,controls,toggle);
  let active=false,spinning=false,angle='angle',follow=true,cutaway=true,zoom=1,manual=null,room=null;
  let last=0,drawTicket=0,requestId=0;
  function titles(){
    label(layer,'Drag to orbit. Use arrow keys to rotate and + or − to zoom.','拖动或使用方向键旋转视角，用加减键缩放。');
    label($('#home-plus'),'Zoom in','放大');label($('#home-minus'),'Zoom out','缩小');
    $('[data-room-view=side]').textContent=T('Side','侧面');$('[data-room-view=top]').textContent=T('Top','俯视');
    $('#home-follow').textContent=T('Follow','跟随');$('#home-walls').textContent=T('Cutaway','剖面');
    update();
  }
  function update(){
    const available=sim.selected().kind==='route';
    toggle.hidden=!available;
    toggle.innerHTML=spinning?'<i class="loading"></i>3D':active?icon('camera')+T('Film','影片'):icon('interact')+T('3D view','三维视图');
    pressed(toggle,active);stage.classList.toggle('in-3d',active);
    layer.hidden=!active;controls.hidden=!active;
    $$('[data-room-view]').forEach(b=>pressed(b,!manual&&angle===b.dataset.roomView));
    pressed($('#home-follow'),follow);pressed($('#home-walls'),cutaway);
    $('#home-plus').disabled=zoom>=2.16;$('#home-minus').disabled=zoom<=.65;
    if(active)request();
  }
  onlang(titles);
  function request(){
    if(drawTicket||!active)return;
    drawTicket=requestAnimationFrame(t=>{
      drawTicket=0;if(!active||!room)return;
      if(t-last<31){request();return}
      const amount=motion.matches?1:1-Math.exp(-Math.min(t-last,120)*.009);last=t;
      if(room.render(transport.timepoint,amount))request();
    });
  }
  function homeAngles(){
    return manual||{angle:[-1.98,.68],side:[-halfPi,.22],top:[-halfPi,halfPi-.001]}[angle];
  }
  sim.repaint=request;
  const switchView=mode=>{angle=mode;follow=mode!=='top';manual=null;zoom=1;update()};
  $$('[data-room-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.roomView));
  $('#home-follow').onclick=()=>{follow=!follow;update()};
  $('#home-walls').onclick=()=>{cutaway=!cutaway;update()};
  function scale(s){zoom=clamp(zoom*s,.65,2.16);update()}
  $('#home-plus').onclick=()=>scale(1.18);$('#home-minus').onclick=()=>scale(1/1.18);
  orbit(layer,(x,y)=>{
    const [a,b]=homeAngles();manual=[a-x*.009,clamp(b+y*.006,.06,halfPi-.002)];update();
  },scale);
  new ResizeObserver(request).observe(stage);
  const read=loadScript;
  // A given take needs at most one walker and one recipient.
  async function prepare(id) {
    if(!await init3D())throw new Error('WebGL unavailable');
    const set=HOME_TRACKS[id], walking=set.track[0].length>1;
    const human=walking?(id==='crossing'?'knit':'plaid'):null;
    const files=['materials.js','set-'+id+'.js'];
    if(human)files.push('actor-'+human+'.js');
    if(set.recipient)files.push('actor-woman.js');
    if(id==='detour'||id==='dining')files.push('receive.js','plush.js');
    await Promise.all(files.map(read));
    return human;
  }
  sim.switchRoom=entry=>{
    active=false;spinning=false;requestId++;update();
  };
  toggle.onclick=async()=>{
    if(active||spinning){
      if(active&&!motion.matches){
        transport.video.animate([{opacity:.2,scale:1.035},{opacity:1,scale:1}],{duration:460,easing:'ease-out'});
      }
      active=false;spinning=false;requestId++;update();return
    }
    const {id}=sim.selected(),ticket=++requestId;
    spinning=true;update();
    try{
      const human=await prepare(id);
      if(ticket!==requestId)return;
      if(!room)room=new Home();
      room.setRoom(id,human);
      active=true;spinning=false;cutaway=true;switchView('angle');
      if(!motion.matches){
        layer.animate([{opacity:0,clipPath:'inset(5% 6% round 26px)'},{opacity:1,clipPath:'inset(0% 0% round 0px)'}],{duration:620,easing:'cubic-bezier(.22,.7,.11,1)'});
        controls.animate([{opacity:0,translate:'0 -10px'},{opacity:1,translate:'none'}],{duration:470,delay:170,fill:'backwards',easing:'ease-out'});
      }
    }catch(error){
      console.warn('The rendered floor plan is being used instead.',error.message);
      if(error.message==='WebGL unavailable')toggle.style.display='none';
      active=false;spinning=false;update();
      if(!stage.classList.contains('large-map'))$('.minimap',root).click();
    }
  };
  /* WebGL may be unavailable on power-saving devices. Expose the floor plan instead. */
  if(!window.WebGLRenderingContext&&!window.WebAssembly)toggle.style.display='none';
  const textures=new Map();
  const changed=()=>{request();window.dispatchEvent(new Event('ra-material'))};
  function texture(name,tiles=false){
    if(textures.has(name))return textures.get(name);
    const tex=new THREE.TextureLoader().load(window.ROOM_MATERIALS[name],changed,undefined,()=>{});
    tex.encoding=THREE.sRGBEncoding;tex.anisotropy=4;
    if(tiles)tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    textures.set(name,tex);return tex;
  }
  function handoverOffsets(record){
    if(record.decoded)return record.decoded;
    if(record.offsets)return record.decoded=new Int16Array(readBytes(record.offsets));
    // Each frame stores changes in vertex coordinates. Common small deltas
    // fit one byte. A high bit skips unchanged coordinates, 127 escapes to
    // a signed 16-bit value. Both rooms reuse the losslessly decoded poses.
    const bytes=new Uint8Array(readBytes(record.deltas));
    const stride=readBytes(record.index).byteLength/2*3;
    const values=new Int16Array(stride*record.keys);
    let n=0;
    for(let j=0;j<bytes.length;){
      const code=bytes[j++];
      if(code>127)n+=code-127;
      else values[n++]=code===127?bytes[j++]|(bytes[j++]<<8):code-63;
    }
    if(n!==values.length)throw Error('Incomplete handover animation');
    for(let j=stride;j<n;j++)values[j]+=values[j-stride];
    return record.decoded=values;
  }
  function person(name){
    const data=window['ACTOR_'+name.toUpperCase()];
    const faces=new Uint16Array(readBytes(data.faces)),uv=Float32Array.from(new Uint16Array(readBytes(data.uv)),x=>x/65535);
    const xyz=Float32Array.from(new Int16Array(readBytes(data.neutral)),x=>x*.0001);
    const delta=data.poses?new Int8Array(readBytes(data.poses)):null;
    const geom=new THREE.BufferGeometry(),attr=new THREE.BufferAttribute(xyz.slice(),3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('position',attr);geom.setIndex(new THREE.BufferAttribute(faces,1));geom.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geom.computeVertexNormals();
    const mat=new THREE.MeshLambertMaterial({map:texture(name),side:THREE.DoubleSide});
    const actor=new THREE.Mesh(geom,mat);
    actor.castShadow=true;actor.receiveShadow=true;actor.add(shadow(.74));
    actor.place=([x,y,yaw,distance,strength])=>{
      actor.position.set(x,y,.005);actor.rotation.z=yaw;
      if(!delta)return;
      const step=((.04+distance/data.stride)%1)*8,f=Math.floor(step),
        n=xyz.length,start=f*n,next=(f+1)%8*n;
      const vertices=attr.array;let sole=1;
      for(let i=0;i<n;i++){
        vertices[i]=xyz[i]+mix(delta[start+i],delta[next+i],step-f)*strength/260;
        if(i%3===2)sole=Math.min(sole,vertices[i]);
      }
      actor.position.z=.005-sole;attr.needsUpdate=true;
    };
    // Sparse animated vertices from the receiver's arms, spine and hands.
    if(name==='woman'&&window.TRANSFER){
      const record=window.TRANSFER;
      const index=new Uint16Array(readBytes(record.index)),values=handoverOffsets(record);
      let last=-1;
      actor.receive=t=>{
        const frame=clamp((t-record.first)/record.stride,0,record.keys-1);
        if(frame===last)return;last=frame;
        const lo=Math.floor(frame),hi=Math.min(lo+1,record.keys-1),u=frame-lo;
        const stride=index.length*3;
        for(let k=0;k<index.length;k++){
          for(let a=0;a<3;a++){
            const i=k*3+a,j=index[k]*3+a;
            attr.array[j]=xyz[j]+mix(values[lo*stride+i],values[hi*stride+i],u)/record.quant;
          }
        }
        attr.needsUpdate=true;geom.computeVertexNormals();
      };
    }
    return actor;
  }
  const fabrics={mat_floor_tile:['floor_tile',.77],mat_floor_wood:['floor_wood',.4],mat_table_oak:['table_oak',.66],mat_walnut:['wood_walnut',.8],mat_sofa_fabric:['sofa_fabric',1.7],mat_rug:['rug_woven',.4]};
  function architecture(objects,id) {
    const [left,right,front,back]=HOME_TRACKS[id].bounds;
    const root=new THREE.Group(),batches=new Map();
    // The primitives are grouped by texture and cut plane, keeping draw calls low.
    for(const desc of objects){
      const [kind,role,x,y,z,a,b,c,rx,ry,rz,r,g,blue,bevel,name]=desc.length===16?desc:[...desc.slice(0,6),desc[5],...desc.slice(6)];
      const edge=(role===1 || (z>1 && (y>=back-.19 || y<=front+.085) && b<.131));
      const side=role===3?'hanging':edge?(y>=back-.19?'back':y<=front+.16?'front':x>=right-.16?'right':x<=left+.16?'left':'inner'):'';
      const wall=!!side, floor=role===2;
      const item=fabrics[name];
      const key=(wall?side:floor?'floor':'solid')+(item?.[0]||'');
      if(!batches.has(key))batches.set(key,{pos:[],normals:[],color:[],uv:[],index:[],wall,floor,item,side});
      const batch=batches.get(key);
      const quat=new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'ZYX'));
      let geo;
      if(kind==='b'){
        const curved=bevel>.021;
        geo=new THREE.BoxGeometry(a*2,b*2,c*2,curved?5:1,curved?5:1,curved?5:1);
        if(curved){
          const pos=geo.attributes.position,norm=geo.attributes.normal,rad=Math.min(a*.8,b*.8,c*.8,bevel);
          const corner=new THREE.Vector3(a-rad,b-rad,c-rad),inverse=corner.clone().negate();
          for(let i=0;i<pos.count;i++){
            const v=new THREE.Vector3().fromBufferAttribute(pos,i),base=v.clone().clamp(inverse,corner);
            const n=v.sub(base).normalize();base.addScaledVector(n,rad);
            pos.setXYZ(i,base.x,base.y,base.z);norm.setXYZ(i,n.x,n.y,n.z);
          }
        }
      }else if(kind==='c'){
        geo=new THREE.CylinderGeometry(a,a,c*2,a<.01?6:14);geo.rotateX(halfPi);
      }else{
        geo=new THREE.SphereGeometry(1,10,6);geo.scale(a,b,c);
      }
      geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(quat));geo.translate(x,y,z);
      const {position,normal}=geo.attributes;
      // Keep shared corners indexed even when several pieces use this material.
      const base=batch.pos.length/3;
      for(const i of geo.index.array)batch.index.push(base+i);
      for(let i=0;i<position.count;i++){
        const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
        const px=position.getX(i),py=position.getY(i),pz=position.getZ(i);
        batch.pos.push(px,py,pz);
        batch.normals.push(nx,ny,nz);
        const shade=wall?.65:floor?1.02:name==='mat_floor_tile'?.62:.827;
        const saturation=item&&name==='mat_floor_wood'?1.36:1;
        batch.color.push(r*shade*saturation,g*shade*saturation,blue*shade*saturation);
        if(item){
          if(Math.abs(nz)>.65)batch.uv.push(px*item[1],py*item[1]);
          else batch.uv.push((Math.abs(nx)>.5?py:px)*item[1],pz*item[1]);
        }
      }
      geo.dispose();
    }
    const walls=[];
    const cutCenter={value:new THREE.Vector4()}, aperture={value:-1};
    function portalMaterial(mat){
      mat.softPortal={center:cutCenter,radius:aperture};
      mat.onBeforeCompile=shader=>{
        shader.uniforms.cutCenter=cutCenter;
        shader.uniforms.aperture=aperture;
        shader.fragmentShader='uniform vec4 cutCenter;uniform float aperture;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\n'+
          'if(aperture>0.0 && 1.0/gl_FragCoord.w<cutCenter.z){\n'+
          ' float d=distance(gl_FragCoord.xy,cutCenter.xy)/aperture;\n'+
          ' float m=smoothstep(0.65,1.0,d);\n'+
          ' float hash=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(0.06711,0.005837))));\n'+
          ' if(hash>m)discard;\n'+
          '}\n');
      };
    }
    for(const data of batches.values()){
      const geom=new THREE.BufferGeometry();
      geom.setAttribute('position',new THREE.Float32BufferAttribute(data.pos,3));
      geom.setIndex(data.index);
      geom.setAttribute('normal',new THREE.Float32BufferAttribute(data.normals,3));
      geom.setAttribute('color',new THREE.Float32BufferAttribute(data.color,3));
      if(data.item)geom.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));
      const mat=new THREE.MeshLambertMaterial({vertexColors:true,map:data.item?texture(data.item[0],true):null,side:THREE.FrontSide});
      if(!data.floor)portalMaterial(mat);
      const object=new THREE.Mesh(geom,mat);object.castShadow=!data.floor&&!data.wall;object.receiveShadow=true;
      if(data.wall)walls.push([object,data.side]);
      root.add(object);
    }
    if(id==='lab'){
      // Restore the furnished lab mesh, batched by colour in one geometry.
      const verts=[],tints=[];
      for(const [raw,triangles,rgb] of window.LAB_TABLES){
        const positions=new Int16Array(readBytes(raw)), every=new Uint16Array(readBytes(triangles));
        for(const j of every){
          const i=j*3;
          verts.push(positions[i]/4200-13.775,positions[i+1]/4200+.135,positions[i+2]/4200);
          tints.push(...rgb);
        }
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
      geo.computeVertexNormals();
      const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
      portalMaterial(mat);
      const specimen=new THREE.Mesh(geo,mat);specimen.castShadow=true;specimen.receiveShadow=true;
      root.add(specimen);
    }
    const local=new THREE.Vector3();
    root.setCut=(value,view,subject,interactive=false)=>{
      const angle=view.az;
      const visible={back:Math.sin(angle)<-.16,front:Math.sin(angle)>.16,left:Math.cos(angle)>.16,right:Math.cos(angle)<-.16,inner:false,hanging:false};
      // Keep the room shell for navigation. Dissolve only geometry in front
      // of the subject, with a screen-space soft stipple at the rim.
      for(const [w,side] of walls){
        w.visible=interactive?
          visible[side]||(side==='inner'&&(!value||view.elv<1.16))||(!value&&side==='hanging'):
          !value||visible[side];
      }
      aperture.value=-1;
      if(value&&view.elv<1.3){
        local.set(subject[0],subject[1],.71).applyMatrix4(view.camera.matrixWorldInverse);
        const near=-local.z;
        local.applyMatrix4(view.camera.projectionMatrix);
        const {width:w,height:h}=view.renderer.present?view.renderer:view.renderer.domElement;
        cutCenter.value.set((local.x+1)*.5*w,(local.y+1)*.5*h,near-.24,0);
        aperture.value=Math.max(.18,Math.min(.52,2.42/near))*h;
      }
    };
    return root;
  }
  class Home extends View{
    constructor(host=layer){
      super(host,true);
      this.renderer.enableMotion?.(false);
      this.rooms={};this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      const lights=this.scene.children.filter(s=>s.isLight);
      lights.forEach((l,i)=>{l.intensity=[.76,.755,.24,.172,.08][i]});
      const lamp=this.key=lights[1];lamp.color.setHex(0xfff2df);lamp.castShadow=true;
      this.scene.add(lamp.target);
      Object.assign(lamp.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.2,far:20});
      lamp.shadow.camera.updateProjectionMatrix();lamp.shadow.mapSize.set(1536,1536);lamp.shadow.bias=-.00025;lamp.shadow.normalBias=.013;
      this.robot.attachBottle();this.robot.traverse(o=>{if(o.isMesh&&!o.material.transparent)o.castShadow=true});
      this.ring=ring3(.295,0x548b5a,.95,.011);this.robot.add(this.ring);
      this.candidates=stance.makeStances(this);
    }
    setRoom(id,human){
      if(this.id!==id)this.renderer.resetScene?.();
      if(this.id===id)return;
      if(this.current)this.current.group.visible=false;
      if(!this.rooms[id]){
        const layout=HOME_TRACKS[id],record=window['POSE_'+id.toUpperCase()];
        const set=architecture(window['ROOM_'+id.toUpperCase()],id);
        if(record.toy)this.robot.installBear(record.toy);
        const walking=human?person(human):null,waiting=layout.recipient?person('woman'):null;
        const group=new THREE.Group();
        group.add(set);
        if(waiting){
          waiting.place([...layout.recipient,G1_STANCES[id].yaw,0,0]);
          if(record.toy)waiting.position.z=id==='detour'?.004:0;
          group.add(waiting);
        }
        if(walking){
          if(id!=='detour')walking.add(ring3(.308,0xa95582,.95,.012));
          group.add(walking);
        }
        this.scene.add(group);
        this.rooms[id]={layout,set,record,walking,waiting,group};
      }
      this.current=this.rooms[id];this.current.group.visible=true;this.az=null;this.id=id;
      this.ring.visible=id!=='detour';
      this.candidates.bind(id,this.current.record);
      const [cx,cy]=this.current.layout.center;
      this.key.position.set(cx+2.76,cy-4.14,7.5);this.key.target.position.set(cx,cy,.2);
    }
    pose(videoTime){
      const t=stance.sceneTime(this.id,videoTime);
      this.candidates.update(this.id,videoTime);
      const {layout,record,walking,waiting}=this.current;
      // Keep exact alignment keys on the film's frame boundary.
      const raw=clamp(t*layout.fps,0,layout.track.length-1),nearest=Math.round(raw);
      const frame=Math.abs(raw-nearest)<1e-8?nearest:raw,lo=Math.floor(frame),hi=Math.ceil(frame);
      const sample=i=>lo===hi?layout.track[lo][i]:layout.track[lo][i].map((v,j)=>(j===2?cameraKit.angular:mix)(v,layout.track[hi][i][j],frame-lo));
      const root=sample(0);
      this.robot.sample(record,frame);
      const grip=stance.actionFrame(this.id,frame);
      if(record.toy)this.robot.bear.pose(this.id,grip);
      // The toy and the receiving hands use the same world-space contact height.
      this.robot.position.set(root[0],root[1],root[5]+(record.toy?0:.002));this.robot.rotation.z=root[2];
      if(walking)walking.place(sample(1));
      if(record.toy&&waiting?.receive)waiting.receive(grip/layout.fps+(this.id==='detour'?2:0));
      return root;
    }
    render(t,blend,cameraSettings,setupOnly=false){
      if(!this.size())return;
      const {layout,set}=this.current;
      const root=this.pose(t),phase=stance.state(this.id,t),planning=phase.planning;
      const anchor=planning?layout.track[phase.event.arrival][0]:root;
      if(this.wasPlanning!==planning){this.az=null;this.wasPlanning=planning}
      let settings;
      if(cameraSettings)settings=cameraSettings(root,this.width/this.height);
      else {
        const [az,el]=homeAngles(),[cx,cy,width]=layout.center;
        const wide=this.width/this.height;
        const full=Math.max(width/Math.min(wide,1.8),width*.49)*2.25;
        const near=Math.max(5.83,7.68/wide);
        const focus=follow?[anchor[0]-.05,anchor[1],.69]:[cx,cy,.36];
        settings={focus,az,el,radius:(follow?near:full)/zoom,cutaway};
        if(planning&&follow&&!manual&&angle==='angle'){
          const initial=stance.preview(this.id,angle,t,wide,this.camera.fov);
          settings={...initial,radius:initial.radius/zoom,cutaway};
        }
      }
      const moving=this.look(settings.focus,settings.az,settings.el,settings.radius,blend);
      if(setupOnly)return moving;
      set.setCut(settings.cutaway,this,anchor,this.id==='detour');
      if(this.renderer.present)this.renderer.present(this.scene,this.camera);
      else this.renderer.render(this.scene,this.camera);
      return moving;
    }
  }
  window.RA.roomKit={Home,prepare};
})();

