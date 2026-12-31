/* On devices without WebGL, project the same local three.js buffers using a
   small, import-free depth rasterizer. Source and compiler in rev4/soft3d.c. */
(()=>{
  'use strict';
  const bytes=window.RA.cameraKit.readBytes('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');
  // A browser can also restrict WASM compilation. Leave the photographic
  // and film fallbacks in place in that case.
  let wasm;
  try{wasm=new WebAssembly.Instance(new WebAssembly.Module(bytes),{}).exports}
  catch{return}
  const heap=wasm.__heap_base.value;
  const memory=wasm.memory;
  const reserve=bytes=>{
    if(memory.buffer.byteLength<bytes)
      memory.grow(Math.ceil((bytes-memory.buffer.byteLength)/65536));
  };
  const textures=new WeakMap();
  const align=n=>(n+15)&~15;
  const drawTex=(tex)=>{
    const image=tex?.image;
    if(!image?.width||!image.height)return;
    const cache=textures.get(tex);
    if(cache?.version===tex.version)return cache;
    let c;
    if(image.getContext)c=image;
    else{
      c=document.createElement('canvas');
      c.width=image.width;c.height=image.height;
      c.getContext('2d',{willReadFrequently:true}).drawImage(image,0,0);
    }
    const result={version:tex.version,w:c.width,h:c.height,data:c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data};
    textures.set(tex,result);return result;
  };
  // Keep the G1 link meshes, furniture and materials in a worker's WASM heap.
  // Send the camera and bone transforms each frame. Only skinned geometry
  // and changing textures (the floor track) require new attribute data.
  // A blob keeps the same renderer working in the double-clickable HTML.
  function actorThread(){
    'use strict';
    let mod,memory,heap,maxVertices=0;
    const parts=new Map();
    const ensure=end=>{
      if(memory.buffer.byteLength<end)memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536));
    };
    const keep=(T,src)=>{
      if(!src)return 0;
      const start=heap;
      heap=(heap+T.BYTES_PER_ELEMENT*src.length+15)&~15;
      ensure(heap);new T(memory.buffer,start,src.length).set(src);
      return start;
    };
    self.onmessage=({data})=>{
      if(data.module){
        mod=new WebAssembly.Instance(new WebAssembly.Module(data.module),{}).exports;
        memory=mod.memory;heap=mod.__heap_base.value;
        return;
      }
      const {w,h,updates,poses,sx,sy,shade,reset}=data;
      if(reset){parts.clear();heap=mod.__heap_base.value;maxVertices=0}
      for(const {id,n,count,flags,v,normal,color,uv,index,tex} of updates){
        let mesh=parts.get(id);
        if(!mesh){
          maxVertices=Math.max(maxVertices,n);
          const attr=[keep(Float32Array,v),keep(Float32Array,normal),keep(Float32Array,color),
            keep(Float32Array,uv),keep(Uint32Array,index),0,0,0];
          mesh={n,count,flags,attr};parts.set(id,mesh);
        }else{
          if(v)new Float32Array(memory.buffer,mesh.attr[0],v.length).set(v);
          if(normal)new Float32Array(memory.buffer,mesh.attr[1],normal.length).set(normal);
        }
        if(tex){
          const a=mesh.attr;
          if(a[6]!==tex.w||a[7]!==tex.h){
            a[5]=keep(Uint8Array,tex.data);a[6]=tex.w;a[7]=tex.h;
          }else new Uint8Array(memory.buffer,a[5],tex.data.length).set(tex.data);
        }
      }
      const len=w*h*4,rgba=heap,z=rgba+len,shadow=z+len;
      const params=shadow+(shade?640*640*4:0),scratch=params+56*4;
      ensure(scratch+maxVertices*64);
      const k=new Float32Array(memory.buffer,params,56);
      mod.begin(w,h,rgba,z,shade?shadow:0,sx,sy);
      for(let i=0;i<poses.length;i+=57){
        const id=poses[i],caster=id<0;
        const {n,count,flags,attr}=parts.get(caster?~id:id);
        k.set(poses.subarray(i+1,i+57));
        mod.render(n,count,flags|(caster?256:0),params,scratch,...attr);
      }
      const frame=data.buffer?.length===len?data.buffer:new Uint8ClampedArray(len);
      frame.set(new Uint8ClampedArray(memory.buffer,rgba,len));
      self.postMessage(frame,[frame.buffer]);
    };
  }
  class SoftRenderer{
    constructor(light){
      this.light=light;
      this.domElement=document.createElement('canvas');
      this.ctx=this.domElement.getContext('2d',{alpha:true});
      this.domElement.dataset.renderer='cpu';
      this.shadowMap={enabled:false};
      this.mvp=new THREE.Matrix4();
      this.meshMatrix=new THREE.Matrix4();
      this.normal=new THREE.Matrix3();
      this.params=new Float32Array(56);
      this.frustum=new THREE.Frustum();
      this.ratio=1;
      this.gridPoints=Array.from({length:2},()=>new THREE.Vector3());
    }
    setClearColor(){}
    setPixelRatio(n){this.ratio=n}
    setSize(w,h){
      const cap=this.isActor?720000:this.light?427000:550000;
      const ratio=Math.min(this.isActor?Math.max(this.ratio,1.65):this.ratio,Math.sqrt(cap/(w*h)));
      this.width=Math.max(1,Math.round(w*ratio));
      this.height=Math.max(1,Math.round(h*ratio));
      if(!this.worker)this.fitSurface();
    }
    ground(mesh){
      const {width:w,height:h,ctx:c}=this;
      this.meshMatrix.multiplyMatrices(this.mvp,mesh.matrixWorld);
      const [a,b]=this.gridPoints;
      const grid=(x,y)=>[w*(x+1)*.5,h*(1-y)*.5];
      const line=(x,y,tx,ty,major)=>{
        a.set(x,y,0).applyMatrix4(this.meshMatrix);
        b.set(tx,ty,0).applyMatrix4(this.meshMatrix);
        if(a.z>1||b.z>1||a.z<0||b.z<0)return;
        c.beginPath();c.moveTo(...grid(a.x,a.y));c.lineTo(...grid(b.x,b.y));
        c.strokeStyle=major?'#3942442c':'#39424411';c.stroke();
      };
      c.save();c.globalCompositeOperation='destination-over';c.lineWidth=1;
      for(let i=-10;i<=10;i++){
        for(let j=-10;j<10;j++){
          line(i/4,j/4,i/4,(j+1)/4,i%4===0);
          line(j/4,i/4,(j+1)/4,i/4,i%4===0);
        }
      }
      c.restore();
    }
    resetScene(){
      // No old-room pixels may land after a room change. Reuse the worker
      // allocation on the next submission rather than piling up static sets.
      if(!this.worker)return;
      if(this.job)this.job.retired=true;
      this.written.clear();this.next=null;this.refresh=true;
    }
    enableMotion(actor=true){
      this.isActor=actor;
      if(!window.Worker)return;
      let url;
      try{
        url=URL.createObjectURL(new Blob(['(',actorThread.toString(),')();'],{type:'text/javascript'}));
        const worker=this.worker=new Worker(url);
        this.written=new Map();
        worker.onmessage=({data})=>{
          const job=this.job;
          if(!job||this.worker!==worker)return;
          this.job=null;
          const {w,h,grids,done}=job;
          if(!job.retired&&w===this.width&&h===this.height){
            this.fitSurface();
            this.ctx.putImageData(new ImageData(data,w,h),0,0);
            for(const mesh of grids)this.ground(mesh);
            done();
          }
          this.buffer=data;
          const next=this.next;this.next=null;
          if(next)next();
          else delete this.domElement.dataset.pending;
        };
        worker.onerror=e=>{e.preventDefault();this.resumeLocal()};
        worker.onmessageerror=()=>this.resumeLocal();
        worker.postMessage({module:bytes});
      }catch{this.resumeLocal()}
      finally{if(url)URL.revokeObjectURL(url)}
    }
    resumeLocal(){
      this.worker?.terminate();
      const restore=this.next||this.job?.retry;
      this.worker=this.next=this.job=null;
      delete this.domElement.dataset.pending;
      if(this.width)this.fitSurface();
      if(restore)restore();
    }
    fitSurface(){
      if(this.domElement.width!==this.width)this.domElement.width=this.width;
      if(this.domElement.height!==this.height)this.domElement.height=this.height;
      if(!this.worker)this.image=this.ctx.createImageData(this.width,this.height);
    }
    layout(scene,camera){
      scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
      this.mvp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.mvp);
      const opaque=[],clear=[],casters=[],grids=[];
      let sx=0,sy=0;
      scene.traverseVisible(object=>{
        if(object.isDirectionalLight&&object.castShadow){
          sx=object.target.position.x;sy=object.target.position.y;
        }
        if(!object.isMesh||!object.material?.visible)return;
        if(object.material.isShaderMaterial){grids.push(object);return}
        if(this.shadowMap.enabled&&object.castShadow)casters.push(object);
        if(object.frustumCulled&&!this.frustum.intersectsObject(object))return;
        (object.material.transparent?clear:opaque).push(object);
      });
      return {sx,sy,grids,casters,objects:opaque.concat(clear.sort((a,b)=>a.renderOrder-b.renderOrder))};
    }
    uniform(object,camera,k){
      const m=object.material;
      this.meshMatrix.multiplyMatrices(this.mvp,object.matrixWorld);
      k.set(this.meshMatrix.elements);k.set(object.matrixWorld.elements,16);
      k.set(this.normal.getNormalMatrix(object.matrixWorld).elements,32);
      k[41]=m.color.r;k[42]=m.color.g;k[43]=m.color.b;k[44]=m.opacity;
      k[45]=m.isMeshPhongMaterial?Math.min(1,Math.sqrt(m.specular.r)*1.49):0;
      camera.position.toArray(k,46);k[49]=+this.light;
      k[53]=-1;
      if(m.softPortal){
        m.softPortal.center.value.toArray(k,50);
        k[53]=m.softPortal.radius.value;
      }
    }
    flags(object,shadow=false){
      const m=object.material;
      return (m.isMeshBasicMaterial?1:0)|(m.depthWrite?2:0)|(m.map?.wrapS===THREE.RepeatWrapping?8:0)|
        (m.map?.flipY?16:0)|(m.side===THREE.DoubleSide?32:0)|(object.receiveShadow?128:0)|(shadow?256:0);
    }
    present(scene,camera,done=()=>{}){
      if(!this.worker){this.render(scene,camera);done();return}
      // At most one outstanding frame and one latest pose. Never replay a
      // queue of stale frames after dragging the time handle or orbiting.
      const retry=()=>this.present(scene,camera,done);
      if(this.job){this.next=retry;return}
      const {grids,objects,casters,sx,sy}=this.layout(scene,camera),updates=[];
      const w=this.width,h=this.height,poses=new Float32Array((casters.length+objects.length)*57);
      this.job={w,h,grids,done,retry};
      this.domElement.dataset.pending='1';
      try{
        let i=0;
        const queue=(object,shadow)=>{
          const {material:m,geometry:g,id}=object;
          const a=g.attributes,n=a.position.count;
          if(n<3||!m?.color||m.opacity<=0)return;
          const last=this.written.get(id);
          const v=a.position.version,normal=a.normal?.version,tex=m.map?.version;
          if(!last){
            updates.push({id,n,count:g.index?.count||n,v:a.position.array,normal:a.normal?.array,
              color:m.vertexColors?a.color?.array:null,uv:m.map?a.uv?.array:null,index:g.index?.array,
              flags:this.flags(object),tex:drawTex(m.map)});
            this.written.set(id,{v,normal,tex});
          }else if(last.v!==v||last.normal!==normal||last.tex!==tex){
            updates.push({id,v:last.v!==v?a.position.array:null,
              normal:last.normal!==normal?a.normal?.array:null,tex:last.tex!==tex?drawTex(m.map):null});
            last.v=v;last.normal=normal;last.tex=tex;
          }
          poses[i++]=shadow?~id:id;
          this.uniform(object,camera,poses.subarray(i,i+56));i+=56;
        };
        for(const o of casters)queue(o,true);
        for(const o of objects)queue(o,false);
        const buffer=this.buffer,reset=this.refresh;
        this.buffer=null;this.refresh=false;
        this.worker.postMessage({w,h,updates,poses:poses.subarray(0,i),buffer,sx,sy,shade:!!casters.length,reset},
          buffer?[poses.buffer,buffer.buffer]:[poses.buffer]);
      }catch{this.resumeLocal()}
    }
    render(scene,camera){
      const {sx,sy,grids,casters,objects}=this.layout(scene,camera);
      const pixels=this.width*this.height,rgba=heap,depth=rgba+pixels*4,shadows=depth+pixels*4;
      const parms=align(shadows+(casters.length?640*640*4:0)),scratch=parms+56*4;
      const k=this.params;
      reserve(scratch+1024*1024);
      wasm.begin(this.width,this.height,rgba,depth,casters.length?shadows:0,sx,sy);
      const draw=(object,shadow=false)=>{
        const m=object.material,geo=object.geometry,attrs=geo.attributes,n=attrs.position.count;
        if(n<3||!m?.color||m.opacity<=0)return;
        const tex=shadow?null:drawTex(m.map);
        const index=geo.index;
        const count=index?index.count:n;
        const projected=scratch;
        let ptr=scratch+n*64;
        reserve(ptr+48*n+count*4+(tex?.data.length||0)+128);
        const buf=memory.buffer;
        const copy=attr=>{
          if(!attr)return 0;
          const a=ptr;
          new Float32Array(buf,a,attr.array.length).set(attr.array);
          ptr+=attr.array.length*4;
          return a;
        };
        const p=copy(attrs.position),normals=shadow?0:copy(attrs.normal);
        const colors=!shadow&&m.vertexColors?copy(attrs.color):0;
        const uv=tex?copy(attrs.uv):0;
        const indices=index?ptr:0;
        if(index){new Uint32Array(buf,ptr,count).set(index.array);ptr+=count*4}
        if(tex)new Uint8Array(buf,ptr,tex.data.length).set(tex.data);
        this.uniform(object,camera,k);
        new Float32Array(buf,parms,k.length).set(k);
        const flags=this.flags(object,shadow);
        wasm.render(n,count,flags,parms,projected,p,normals,colors,uv,indices,tex?ptr:0,tex?.w||0,tex?.h||0);
      };
      for(const o of casters)draw(o,true);
      for(const o of objects)draw(o);
      this.image.data.set(new Uint8ClampedArray(memory.buffer,rgba,pixels*4));
      this.ctx.putImageData(this.image,0,0);
      for(const mesh of grids)this.ground(mesh);
    }
  }
  window.RA.SoftRenderer=SoftRenderer;
})();
