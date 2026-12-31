/* Orthographic mechanical inset. Draw the G1 CAD triangles using the same
   rigid link transforms as the orbit view, including the hands and sensors. */
(()=>{
  'use strict';
  const width=232,height=312,scale=height/1.405;
  const ca=Math.cos(.78),sa=Math.sin(.78),ce=Math.cos(.105),se=Math.sin(.105);
  const px=(x,y)=>width*.46+scale*(sa*x+ca*y);
  const py=(x,y,z)=>height*.947-scale*(ce*z-se*(ca*x-sa*y));
  const pivots=[17,20,23,2,5,6,36,39,42,8,11,12];
  class G1Inset {
    constructor(links,parts){
      this.links=links;
      this.parts=parts.map(({j,mat,geom,name})=>{
        const metal=mat==='g1_titanium'||mat==='ftp_shell';
        const tone=metal?1:name==='head_link'?.35:.245;
        const pos=geom.attributes.position.array;
        return {j,tone,pos,norm:geom.attributes.normal.array,tri:geom.index.array,p:new Float32Array(4*pos.length/3)};
      });
      this.canvas=document.createElement('canvas');
      this.canvas.width=width;this.canvas.height=height;this.ctx=this.canvas.getContext('2d');
      this.image=this.ctx.createImageData(width,height);
      this.depth=new Float32Array(width*height);this.frame=-1;
      this.points=pivots.map(()=>[0,0]);
    }
    update(f){
      if(this.frame===f)return;
      this.frame=f;
      const {links,image,points,depth}=this;
      depth.fill(-2);const rgba=image.data;rgba.fill(0);
      for(let i=1;i<=54;i++)links[i].updateMatrix();
      for(let i=0;i<pivots.length;i++){
        const {x,y,z}=links[pivots[i]].position;
        points[i][0]=px(x,y);points[i][1]=py(x,y,z);
      }
      for(const {j,tone,pos,norm,tri,p} of this.parts){
        const m=links[j].matrix.elements;
        for(let i=0,k=0;i<pos.length;i+=3,k+=4){
          const x=pos[i],y=pos[i+1],z=pos[i+2];
          const X=m[0]*x+m[4]*y+m[8]*z+m[12],Y=m[1]*x+m[5]*y+m[9]*z+m[13],Z=m[2]*x+m[6]*y+m[10]*z+m[14];
          const u=norm[i],v=norm[i+1],n=norm[i+2];
          const U=m[0]*u+m[4]*v+m[8]*n,V=m[1]*u+m[5]*v+m[9]*n,N=m[2]*u+m[6]*v+m[10]*n;
          const edge=1-Math.abs((U*ca-V*sa)*ce+N*se);
          const l=.41+.52*Math.max(0,-.28*U-.61*V+.75*N)+.16*Math.max(0,.86*U+.38*V+.42*N);
          p[k]=px(X,Y);p[k+1]=py(X,Y,Z);p[k+2]=ce*(ca*X-sa*Y)+se*Z;p[k+3]=l*tone+.26*edge*edge;
        }
        for(let i=0;i<tri.length;i+=3){
          const a=tri[i]*4,b=tri[i+1]*4,c=tri[i+2]*4;
          const ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1];
          const ar=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
          if(Math.abs(ar)<.003)continue;
          const x0=Math.max(Math.ceil(Math.min(ax,bx,cx)),0),x1=Math.min(Math.floor(Math.max(ax,bx,cx)),width-1);
          const y0=Math.max(Math.ceil(Math.min(ay,by,cy)),0),y1=Math.min(Math.floor(Math.max(ay,by,cy)),height-1);
          const du=(cy-ay)/ar,dv=(ay-by)/ar,eu=(ax-cx)/ar,ev=(bx-ax)/ar;
          for(let y=y0;y<=y1;y++){
            let u=(x0-ax)*du+(y-ay)*eu,v=(x0-ax)*dv+(y-ay)*ev;
            for(let x=x0,j=width*y+x0;x<=x1;x++,j++,u+=du,v+=dv){
              const w=1-u-v;
              if(u<0||v<0||w<0)continue;
              const z=w*p[a+2]+u*p[b+2]+v*p[c+2];
              if(z<depth[j])continue;
              depth[j]=z;
              const l=w*p[a+3]+u*p[b+3]+v*p[c+3],k=j*4;
              rgba[k]=l*204+4;rgba[k+1]=l*225+11;rgba[k+2]=l*222+10;rgba[k+3]=255;
            }
          }
        }
      }
      this.ctx.putImageData(image,0,0);
    }
    draw(g,f,x,y,span){
      this.update(f);
      const ratio=span/height;
      g.drawImage(this.canvas,x-width*.46*ratio,y,ratio*width,span);
      return this.points.map(([u,v])=>[x+(u-width*.46)*ratio,y+v*ratio]);
    }
  }
  window.RA.G1Inset=G1Inset;
})();
