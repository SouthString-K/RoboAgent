/* The 3D views share one decoded robot assembly. Browser data is local.
   Coordinates are metres, +X forward and +Z up. Motion data never leaves the page. */
(function(){
  'use strict';
  const { $, $$, asset, T, onlang, label, translate, icon, clamp, clock, motion, pressed, Transport }=window.RA;
  const tau=2*Math.PI, halfPi=Math.PI*.5, mix=(a,b,t)=>a+(b-a)*t;
  const normalizeAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const angular=(from,to,amount)=>from+normalizeAngle(to-from)*amount;
  const platform=$('#platform');
  let device=null,activePart='all',gearDirty=true,gearShown=false;
  const tick=performance.now();let queued=false,previous=tick;
  function schedule(){if(!queued){queued=true;requestAnimationFrame(animate)}}
  function animate(now){
    queued=false;
    if(window.RA.routeTarget)return;
    if(now-previous<30){schedule();return}
    const dt=Math.max(.001,Math.min(.1,(now-previous)/1000||.016));previous=now;
    const blend=motion.matches?1:1-Math.exp(-dt*8.8);
    if(gearShown&&device&&gearDirty){
      gearDirty=false;
      if(device.render(blend)){gearDirty=true;schedule()}
    }
  }
  function orbit(el,onmove,onzoom){
    const pointers=new Map();let spacing=0;
    const gap=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)};
    el.addEventListener('pointerdown',e=>{
      if(e.button!==0||e.target.closest('button'))return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2)spacing=gap();
    });
    el.addEventListener('pointermove',e=>{
      const p=pointers.get(e.pointerId);
      if(!p)return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pointers.size===2&&onzoom){
        const curr=gap();if(spacing>5)onzoom(curr/spacing);spacing=curr;
      }else onmove(e.clientX-p.x,e.clientY-p.y);
    });
    el.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId));
    el.addEventListener('keydown',e=>{
      if(e.target!==el)return;
      const dx=+(e.key==='ArrowRight')-+(e.key==='ArrowLeft'),dy=+(e.key==='ArrowUp')-+(e.key==='ArrowDown');
      if(dx||dy){e.preventDefault();onmove(dx*17,dy*14)}
      if(onzoom&&('+=-'.includes(e.key))){e.preventDefault();onzoom(e.key==='-'?1/1.2:1.2)}
    });
    el.addEventListener('wheel',e=>{
      if(onzoom && (e.ctrlKey||e.metaKey||el.closest(':fullscreen,.pseudo-full'))){
        e.preventDefault();onzoom(Math.exp(-e.deltaY*.0035));
      }
    },{passive:false});
  }
  let gearAz=-.38,gearEl=.105;
  orbit(platform,(dx,dy)=>{
    gearAz-=dx*.012;gearEl=clamp(gearEl+dy*.006,-.4,.75);gearDirty=true;schedule();
  });
  const parts=['head','lidar','chest','hand'];
  const partLabels=[['Head camera','头部相机'],['LiDAR','激光雷达'],['Chest camera','胸前相机'],['Hand','灵巧手']];
  const pins=parts.map((x,i)=>{
    const button=document.createElement('button');button.className='pin';button.hidden=true;
    label(button,...partLabels[i]);button.onclick=()=>$$('.component button')[i].click();
    platform.appendChild(button);return button;
  });
  // Give each small part a separate touch target. A leader connects the
  // label to the true projected point on G1 as it rotates.
  const labels=document.createElementNS('http://www.w3.org/2000/svg','svg');
  labels.setAttribute('aria-hidden','true');labels.classList.add('part-lines');
  labels.innerHTML=parts.map(()=>'<g><path/><circle r="4.2"/></g>').join('');
  platform.appendChild(labels);
  const pointers=Array.from(labels.children);
  pins.forEach((button,i)=>{
    const mark=pointers[i];
    for(const key of ['pointerenter','focus'])button.addEventListener(key,()=>mark.classList.add('lit'));
    for(const key of ['pointerleave','blur'])button.addEventListener(key,()=>mark.classList.remove('lit'));
  });
  // The label is keyboard-accessible and stays well clear of adjacent parts.
  // Also accept a short tap on the corresponding dot, distinct from an orbit.
  let pointerOrigin;
  platform.addEventListener('pointerdown',e=>{
    pointerOrigin=e.isPrimary&&e.button===0&&!e.target.closest('button')?[e.clientX,e.clientY]:null;
  });
  platform.addEventListener('pointercancel',()=>{pointerOrigin=null});
  platform.addEventListener('pointerup',e=>{
    const start=pointerOrigin;pointerOrigin=null;
    if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return;
    const bounds=platform.getBoundingClientRect();
    let best=11,hit=null;
    pointers.forEach((g,i)=>{
      if(pins[i].hidden)return;
      const dot=g.children[1];
      const d=Math.hypot(e.clientX-bounds.left-dot.cx.baseVal.value,e.clientY-bounds.top-dot.cy.baseVal.value);
      if(d<best){best=d;hit=pins[i]}
    });
    hit?.click();
  });
  function drawPins(points,idx){
    const all=idx===-1;
    pins.forEach((b,i)=>{
      const [x,y]=points[i];
      b.hidden=(!all&&i!==idx)||Math.abs(x)>.975||Math.abs(y)>.975;
      pointers[i].style.display=b.hidden?'none':'';
      b.classList.toggle('selected',!all);
      pressed(b,!all&&i===idx);
    });
    const w=platform.clientWidth,h=platform.clientHeight;
    const inset=Math.min(25,w*.04);
    let prevTop=-100;
    const side=pins.map((b,i)=>i===1||i===3&&points[i][0]<.1);
    const reach=dir=>Math.min(.267*h,w*.5-inset-Math.max(...pins.map((b,i)=>side[i]===dir?b.offsetWidth:0)));
    const left=w*.5-reach(true),right=w*.5+reach(false);
    pins.forEach((b,i)=>{
      if(b.hidden)return;
      const [x,y]=points[i],px=(.5+.5*x)*w,py=(.5-.5*y)*h;
      const ax=side[i]?left:right;
      const y0=all?py+[-.026,.037,.022,.018][i]*h:py+.034*h;
      const ay=clamp(i===2?Math.max(prevTop+50,y0):y0,29,h-80);
      if(i===0)prevTop=ay;
      b.dataset.place=side[i]?'left':'right';
      b.style.left=ax+'px';b.style.top=ay+'px';
      const line=pointers[i],mid=px+(ax-px)*.54;
      line.children[0].setAttribute('d','M'+px+' '+py+' Q'+mid+' '+ay+' '+(ax+(side[i]?-5:5))+' '+ay);
      line.children[1].setAttribute('cx',px);
      line.children[1].setAttribute('cy',py);
    });
  }
  window.addEventListener('robot-part',e=>{
    activePart=e.detail;gearDirty=true;
    gearAz={head:-.37,lidar:-1.2,chest:-.45,hand:-1.06,all:-.38}[activePart];
    gearEl={head:.06,lidar:.25,chest:.13,hand:.08,all:.105}[activePart];
    schedule();
  });
  onlang(()=>{pins.forEach((b,i)=>label(b,...partLabels[i]));invalidate()});
  /* All animation loops sleep when a view is out of frame or settled. */
  function invalidate(){gearDirty=true;schedule()}
  new ResizeObserver(invalidate).observe(platform);
  new IntersectionObserver(entries=>{gearShown=entries[entries.length-1].isIntersecting;invalidate()}).observe(platform);
  const readBytes=s=>Uint8Array.fromBase64?Uint8Array.fromBase64(s).buffer:Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer;
  const imports=new Map();
  async function loadScript(file) {
    const pending=window.ROBONEXUS_WAIT?.('ui/'+file);
    if(pending)await pending;
    if(!imports.has(file))imports.set(file,new Promise((resolve,reject)=>{
      const el=document.createElement('script');el.src=asset('ui/'+file);
      el.onload=resolve;el.onerror=()=>{imports.delete(file);reject(new Error('Could not load '+file))};
      document.head.appendChild(el);
    }));
    return imports.get(file);
  }
  let engine;
  function init3D(){
    if(!engine)engine=(async()=>{
      // Software WebGL can take hundreds of ms to draw one CAD frame.
      // On those devices use the compact moving mesh and the local rasterizer.
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=1;
      const options={failIfMajorPerformanceCaveat:true};
      const gl=window.WebGLRenderingContext&&(canvas.getContext('webgl2',options)||canvas.getContext('webgl',options));
      let fast=!!gl;
      if(gl){
        let renderer=gl.getParameter(gl.RENDERER)||'';
        // Firefox exposes the renderer directly. Only request the optional
        // detailed name if a browser reports the generic WebKit string.
        if(/^(?:WebKit )?WebGL(?: 2)?$/i.test(renderer)){
          const ext=gl.getExtension('WEBGL_debug_renderer_info');
          if(ext)renderer=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        }
        if(window.WebAssembly&&/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(renderer))fast=false;
        // This 1-pixel probe is never attached. Release it once the capability
        // check is over without dispatching a lost-context event on Firefox.
        if(gl.getParameter(gl.VENDOR)!=='Mozilla')gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      const files=['three.js',fast?'g1.js':'g1-motion.js'];
      if(!fast&&window.WebAssembly)files.push('soft.js');
      await Promise.all(files.map(loadScript));
      return fast||!!window.RA.SoftRenderer;
    })().catch(()=>false);
    return engine;
  }
  let deferred=false;
  addEventListener('ra-arrive',()=>{if(deferred){deferred=false;approach.observe(platform)}invalidate()});
  const approach=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      approach.unobserve(platform);
      if(window.RA.routeTarget){deferred=true;continue}
      init3D().then(async enabled=>{
        try{
          if(enabled)await loadScript('g1.js');
          device=enabled?new Hardware():new Photo();
        }catch(e){device=new Photo()}
        invalidate();
      });
    }
  },{rootMargin:'540px 0px'});
  approach.observe(platform);
  const geometries=new WeakMap();
  function robotMeshes(model){
    if(geometries.has(model))return geometries.get(model);
    const {mesh,parts}=model,raw=readBytes(mesh);
    const cache=parts.map(([j,mat,offset,n,fo,length,name])=>{
      const geom=new THREE.BufferGeometry();
      const vertices=Float32Array.from(new Int16Array(raw,offset,n*3),x=>x/50000);
      geom.setAttribute('position',new THREE.BufferAttribute(vertices,3));
      // The mesh archive keeps positions and indices compact, so add a small
      // local UV projection for materials that carry the Inspired hand finish.
      // A bounding-box projection stays stable for every individual hand link.
      const uv=new Float32Array(n*2);
      let xmin=Infinity,xmax=-Infinity,zmin=Infinity,zmax=-Infinity;
      for(let k=0;k<n;k++){
        const x=vertices[k*3],z=vertices[k*3+2];
        xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);
        zmin=Math.min(zmin,z);zmax=Math.max(zmax,z);
      }
      const sx=Math.max(xmax-xmin,.0001),sz=Math.max(zmax-zmin,.0001);
      for(let k=0;k<n;k++){
        uv[k*2]=(vertices[k*3]-xmin)/sx;
        uv[k*2+1]=(vertices[k*3+2]-zmin)/sz;
      }
      geom.setAttribute('uv',new THREE.BufferAttribute(uv,2));
      geom.setIndex(new THREE.BufferAttribute(new Uint16Array(raw,fo,length),1));
      geom.computeVertexNormals();geom.computeBoundingSphere();
      return {j,mat,geom,name};
    });
    geometries.set(model,cache);return cache;
  }
  function robot3D(light=false,fullDetail=false){
    const root=new THREE.Group();
    const model=fullDetail?window.G1_MODEL:window.RA.SoftRenderer?window.G1_MOTION:window.G1_MODEL||window.G1_MOTION;
    const groups=Array.from({length:55},()=>new THREE.Group());
    groups.forEach(g=>root.add(g));
    const alloy=(color,specular,shininess)=>new THREE.MeshPhongMaterial({color:new THREE.Color(color).convertSRGBToLinear(),specular:new THREE.Color(specular).convertSRGBToLinear(),shininess,side:THREE.DoubleSide});
    const black=alloy(0x1b1b1b,0x34373b,35),silver=alloy(light?0x94999e:0xb0b4ba,0x81898b,31),lens=alloy(0x1a2226,0x8aa6a4,38);
    function finishTexture(base,edge,dark){
      const c=document.createElement('canvas');c.width=c.height=192;
      const g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,c.width,c.height);
      // The real Inspire FTP hand is a satin silver shell with dark rubber
      // joints. Keep the grain subtle so the hand reads as machined hardware.
      g.globalAlpha=.15;g.strokeStyle=edge;g.lineWidth=1;
      for(let y=2;y<192;y+=5){g.beginPath();g.moveTo(0,y);g.lineTo(192,y+1);g.stroke()}
      g.globalAlpha=.08;g.lineWidth=2;
      for(let i=-192;i<384;i+=28){g.beginPath();g.moveTo(i,0);g.lineTo(i+192,192);g.stroke()}
      g.globalAlpha=.14;g.fillStyle=dark;
      for(let i=0;i<150;i++){
        const x=(i*47)%192,y=(i*83)%192,r=i%5===0?1.1:.45;
        g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
      }
      const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
      tex.repeat.set(3.5,3.5);tex.anisotropy=2;return tex;
    }
    const inspire=alloy(0xd7d9d7,0x737674,30);inspire.map=finishTexture('#d7d9d7','#6b706d','#4c514e');inspire.bumpMap=inspire.map;inspire.bumpScale=.006;inspire.needsUpdate=true;
    const tactile=alloy(0x292b2a,0x242625,22);tactile.map=finishTexture('#292b2a','#666a67','#111312');tactile.bumpMap=tactile.map;tactile.bumpScale=.008;tactile.needsUpdate=true;
    const materials={
      g1_titanium:silver,ftp_shell:inspire,g1_carbon:black,mid360:alloy(0x282d2f,0x797f84,50),
      d435_lens:lens,d455_optics:lens,d455_housing:alloy(0x3e3c3a,0x6a625e,28),fastener_steel:silver,d455_bracket:silver,
      ftp_tactile:tactile,ftp_joint:black,d455_glass:alloy(0x101417,0x394243,70)
    };
    // Soft graphite picks up the room lights. No outlines or emissive trim.
    const graphite=alloy(0x353638,0x656361,31);
    for(const {j,mat,geom,name} of robotMeshes(model)){
      const part=new THREE.Mesh(geom,name==='head_link'&&mat==='g1_carbon'?graphite:materials[mat]||black);
      part.name=name;groups[j].add(part);
    }
    // Recessed, non-emissive glass behind the sensor opening.
    const inset=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),alloy(0x0e1013,0x393a39,49));
    inset.position.set(.034,0,.385); inset.scale.set(.017,.043,.042); inset.name='sensor_backing'; groups[16].add(inset);
    const target=new THREE.Quaternion(),b=new THREE.Quaternion();
    root.attachBottle=()=>{
      if(groups[55])return;
      const group=new THREE.Group();
      // Keep the recorded origin at the base of the bottle.
      function profile(points,color,spec=0x52504a){
        const shape=points.map(([r,z])=>new THREE.Vector2(r*.001,z*.001));
        const geo=new THREE.LatheGeometry(shape,24);
        const part=new THREE.Mesh(geo,alloy(color,spec,37));
        part.rotation.x=halfPi;group.add(part);
      }
      profile([[0,0],[25,0],[29,1],[31,5],[31,119],[30.8,126],[29,131],[18,144],[16,148],[16,156],[0,156]],0xbcd2d5,0x797979);
      profile([[0,151],[17.7,151],[18,154],[17.1,155],[18.6,156],[18.6,173],[17.5,175],[0,175]],0x6886a4);
      profile([[31,44],[31.65,44],[31.65,112],[31,112]],0xe5e3da);
      profile([[31.72,48],[31.72,51]],0x829994);
      profile([[31.72,55],[31.72,56.5]],0x80958f);
      groups.push(group);root.add(group);group.visible=false;root.bottle=group;
    };
    root.pose=(distance,amount,frames=model)=>{
      const g=frames.rig;
      if(groups[55])groups[55].visible=!!g[0][54];
      const step=(((distance/frames.stride)%1)+1)%1*32;
      const next=Math.floor(step),m=step-next,a=g[next+1],c=g[(next+1)%32+1];
      for(let j=0;j<g[0].length;j++){
        const part=groups[j+1],base=g[0][j],u=a[j],v=c[j];
        part.position.set(mix(base[0],mix(u[0],v[0],m),amount),mix(base[1],mix(u[1],v[1],m),amount),mix(base[2],mix(u[2],v[2],m),amount));
        target.fromArray(u,3);b.fromArray(v,3);target.slerp(b,m);
        part.quaternion.fromArray(base,3).slerp(target,amount);
      }
    };
    root.links=groups;
    root.installBear=shapes=>{
      if(root.bear)return;
      root.bear=window.RA.makePlush(shapes);root.add(root.bear);
    };
    root.sample=(record,frame)=>{
      if(!record.data)record.data=new Int16Array(readBytes(record.payload));
      const f=clamp(frame,0,record.frames-1),i=Math.floor(f),pct=f-i;
      const stride=record.count*7,data=record.data;
      let a=i*stride,c=Math.min(i+1,record.frames-1)*stride;
      if(root.bear)root.bear.visible=!!record.toy;
      if(root.bottle)root.bottle.visible=record.count===55&&!record.toy&&(!record.visible||!!record.visible[i]);
      for(let j=1;j<=record.count;j++,a+=7,c+=7){
        const part=j===55&&record.toy?root.bear:groups[j];
        part.position.set(mix(data[a],data[c],pct)*.0001,mix(data[a+1],data[c+1],pct)*.0001,mix(data[a+2],data[c+2],pct)*.0001);
        part.quaternion.fromArray(data,a+3).normalize();
        if(pct>.0001)part.quaternion.slerp(target.fromArray(data,c+3).normalize(),pct);
      }
    };
    root.pose(0,0);return root;
  }
  function shadow(scale=1){
    const node=document.createElement('canvas');node.width=node.height=128;const g=node.getContext('2d');
    const grad=g.createRadialGradient(64,64,0,64,64,64);grad.addColorStop(0,'#242a2f80');grad.addColorStop(.28,'#22262a60');grad.addColorStop(1,'#22292d00');g.fillStyle=grad;g.fillRect(0,0,128,128);
    const obj=new THREE.Mesh(new THREE.PlaneGeometry(1.14*scale,.76*scale),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(node),transparent:true,depthWrite:false}));
    obj.position.z=.006;return obj;
  }
  class View {
    constructor(el,light=false,fullDetail=false){
      this.el=el;
      this.scene=new THREE.Scene();this.light=light;this.camera=new THREE.PerspectiveCamera(light?27:39,1,.028,80);this.camera.up.set(0,0,1);
      this.renderer=window.RA.SoftRenderer?new window.RA.SoftRenderer(light):
        new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
      this.renderer.outputEncoding=THREE.sRGBEncoding;this.renderer.setClearColor(0x000000,0);
      this.renderer.domElement.setAttribute('aria-hidden','true');el.appendChild(this.renderer.domElement);
      const sky=new THREE.HemisphereLight(0xf6f7f8,0xb0b3b5,light?.48:.39);sky.position.set(0,0,1);this.scene.add(sky);
      const lamp=(color,intensity,x,y,z)=>{const l=new THREE.DirectionalLight(color,intensity);l.position.set(x,y,z);this.scene.add(l)};
      lamp(0xfafafa,light?.90:1.01,3,-.5,4);
      lamp(0xecf0f1,light?.54:.95,-2,3,2.3);
      lamp(0xffffff,.63,-1,-2,1);
      lamp(0xf1f0ef,.29,2,3,-.4);
      this.robot=robot3D(light,fullDetail);this.scene.add(this.robot);
      const mark=shadow(light?1.22:.86);this.robot.add(mark);
      this.center=new THREE.Vector3();this.aim=new THREE.Vector3();
    }
    size(){
      const w=this.el.clientWidth,h=this.el.clientHeight;if(!h||!w)return false;
      if(w===this.width && h===this.height)return true;
      this.width=w;this.height=h;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
      const cap=this.light?1160000:980000;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,this.light?1.75:1.5,Math.sqrt(cap/(w*h))));
      this.renderer.setSize(w,h,false);
      return true;
    }
    look(center,az,elevation,radius,amount){
      if(this.az==null)amount=1;
      this.center.lerp(this.aim.set(...center),amount);
      this.az=angular(this.az??az,az,amount);
      this.elv=mix(this.elv??elevation,elevation,amount);this.radius=mix(this.radius??radius,radius,amount);
      const r=Math.cos(this.elv)*this.radius;
      this.camera.position.set(r*Math.cos(this.az),r*Math.sin(this.az),this.radius*Math.sin(this.elv)).add(this.center);
      this.camera.lookAt(this.center);this.camera.updateMatrixWorld();
      return Math.abs(normalizeAngle(this.az-az))+Math.abs(this.elv-elevation)+Math.abs(this.radius-radius)+this.center.distanceTo(this.aim)>.0014;
    }
  }


  /* Grid, contact shadows, direction rings and sampled path ribbons. */
  function gridFloor(){
    const g=new THREE.PlaneGeometry(52,52);
    const m=new THREE.ShaderMaterial({
      uniforms:{origin:{value:new THREE.Vector2()}},
      transparent:true,depthWrite:false,
      vertexShader:'varying vec3 pos; void main(){ pos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader:[
        'varying vec3 pos; uniform vec2 origin;',
        'float grid(vec2 p){vec2 d=abs(fract(p-0.5)-0.5)/max(fwidth(p),vec2(0.0001)); return 1.0-min(min(d.x,d.y),1.0);}',
        'void main(){vec2 p=pos.xy; float d=length(p-origin);',
        'float major=grid(p),minor=grid(p*4.);float intensity=(major*.21 + minor*.082)*(1.-smoothstep(1.1,3.2,d));',
        'gl_FragColor=vec4(.75,.64,.51,intensity);}'
      ].join('\n'),
      extensions:{derivatives:true}
    });
    const obj=new THREE.Mesh(g,m);obj.renderOrder=-2;return obj;
  }
  function ring3(radius,color,alpha,width=.011) {
    const g=new THREE.RingGeometry(radius-width,radius+width,90);
    const m=new THREE.MeshBasicMaterial({color,opacity:alpha,transparent:true,side:THREE.DoubleSide,depthWrite:false});
    const obj=new THREE.Mesh(g,m);obj.position.z=.013;return obj;
  }
  const pinsXYZ=[[.071,.008,1.265],[-.006,-.003,1.24],[.113,0,1.10],[.053,-.23,.594]];
  class Hardware extends View{
    constructor(){
      super(platform,true,true);
      this.renderer.enableMotion?.(false);
      this.markers=pinsXYZ.map(x=>new THREE.Vector3(...x));
      this.point=new THREE.Vector3();
    }
    render(blend){
      if(!this.size())return;
      let idx=parts.indexOf(activePart);
      const all=idx===-1;
      let center=all?[0,0,.62]:pinsXYZ[idx].slice();
      if(!all)center[2]-=idx<=1?.106:.03;
      const target=all?3.48:[1.48,1.51,1.71,1.38][idx];
      if(!this.arrived)this.arrived=performance.now();
      const entry=motion.matches||!all?0:Math.max(0,1-(performance.now()-this.arrived)/1540)**2;
      const moving=this.look(center,gearAz-entry*.79,gearEl+.056*entry,target*(1+entry*.14),blend);
      // Pin positions must describe the frame on screen, even during a drag.
      const points=this.markers.map(marker=>{
        const p=this.point.copy(marker).project(this.camera);
        return [p.x,p.y];
      });
      const shown=()=>{
        $('img',platform).hidden=true;
        drawPins(points,idx);
      };
      if(this.renderer.present)this.renderer.present(this.scene,this.camera,shown);
      else{this.renderer.render(this.scene,this.camera);shown()}
      return moving||entry>0;
    }
  }
  window.RA.cameraKit={View,robot3D,robotMeshes,ring3,shadow,gridFloor,readBytes,orbit,init3D,loadScript,mix,angular,halfPi};
  class Photo {
    constructor(){
      platform.querySelector('canvas')?.remove();$('img',platform).hidden=false;
      $('.orbit-hint').hidden=true;platform.classList.add('photo');
      platform.removeAttribute('tabindex');label(platform,'Unitree G1 EDU','宇树 G1 EDU');
    }
    render(){
      const idx=parts.indexOf(activePart);
      drawPins([[0,.79],[-.06,.74],[0,.56],[-.28,-.04]],idx);
    }
  }
})();

