/* A local rolling map of the same geometry as the illustrative stereo inputs. */
(()=>{
  const {T,clamp}=window.RA;
  const {xy,period,fps,amplitude,obstacles}=window.SYSTEM_TRACE;
  const tau=Math.PI*2;
  function labMap(button){
    const c=button.querySelector('canvas'),g=c.getContext('2d');
    let w=0,h=0,dpi=1,clock=0,large=false;
    const circle=(x,y,r)=>{g.beginPath();g.arc(x,y,r,0,tau)};
    const line=(x,y,a,b)=>{g.beginPath();g.moveTo(x,y);g.lineTo(a,b)};
    const stroke=(color,r)=>{g.lineWidth=r;g.strokeStyle=color;g.stroke()};
    const fill=color=>{g.fillStyle=color;g.fill()};
    const label=(str,x,y,s,align,color)=>{
      g.textAlign=align;g.textBaseline='middle';g.font='530 '+s+'px Inter,sans-serif';g.fillStyle=color;g.fillText(str,x,y);
    };
    function prepare(){
      w=button.clientWidth;h=button.clientHeight;if(!w||!h)return;
      large=button.classList.contains('pop-feed');
      dpi=Math.min(2.5,Math.max(devicePixelRatio||1,large?1.4:2));
      c.width=Math.round(w*dpi);c.height=Math.round(h*dpi);g.setTransform(dpi,0,0,dpi,0,0);draw(clock);
    }
    function draw(t){
      clock=t;if(!w||!h)return;
      const f=(t*fps)%xy.length,i=Math.floor(f),p=xy[i],q=xy[(i+1)%xy.length];
      const smooth=j=>(p[j]+(q[j]+(!j&&i===xy.length-1?1000*period:0)-p[j])*(f-i))*.001;
      const pos=smooth(0),yaw=smooth(2);
      const sc=Math.min(w/(large?11:9.05),h/(large?6.82:4.69));
      const rx=w*.355,mid=h*.503;
      const X=u=>rx+(u-pos)*sc,Y=v=>mid-v*sc;
      const curve=u=>Y(amplitude*Math.sin(u*tau/period));
      const cy=curve(pos),R=large?clamp(w*.016,7,14):clamp(w*.036,4.7,7.2);
      const min=pos-rx/sc,max=pos+(w-rx)/sc;
      g.clearRect(0,0,w,h);g.save();g.lineCap='round';g.lineJoin='round';
      g.fillStyle='#f1f3f3';g.fillRect(0,0,w,h);
      for(let i=Math.floor(min*12/period);i<=Math.ceil(max*12/period);i++){
        const u=X(i*period/12);line(u,0,u,h);stroke(i%3?'#40505215':'#52615d2d',.8);
        for(let j=-9;j<=9;j++){circle(u,Y(j*.5),.68);fill('#4b5f5655')}
      }
      for(let j=-8;j<=8;j++){
        line(0,Y(j*.5),w,Y(j*.5));stroke(j%2?'#424c5019':'#43535a21',.7);
      }
      for(const sign of [-1,1]){
        const row=Y(2.81*sign);
        line(0,row,w,row);stroke('#5162528a',2);
        for(let i=Math.floor(min*2/period);i<=Math.ceil(max*2/period);i++){
          const u=X(period*(i*.5+.03));g.fillStyle='#707875';g.fillRect(u-sc*.07,row,sc*.14,sign*sc*.22);
        }
      }
      for(let n=Math.floor(min/period)-1;n<=Math.ceil(max/period);n++){
        for(const [i,[bx,by,dx,dy]]of obstacles.entries()){
          const u=X(n*period+bx),v=Y(by),a=dx*sc,b=dy*sc;
          if(u+a<0||u-a>w)continue;
          g.beginPath();g.roundRect(u-a,v-b,2*a,2*b,Math.max(1.5,a*.17));
          fill(i?'#acbdb3':'#b5a8b0');stroke(i?'#3a654ebd':'#6d5966bf',large?1.35:.86);
          g.save();g.clip();
          for(let j=-1.8*a;j<=2.5*a;j+=a*.57){line(u+j-a,v+b,u+j+a,v-b);stroke('#34493c57',large?1:.6)}
          g.restore();
        }
      }
      const sw=large?clamp(w*.0041,2.4,4):1.7;
      g.beginPath();g.moveTo(0,mid);g.lineTo(w,mid);g.setLineDash([sw,sw*2.4]);stroke('#3f534565',sw*.68);g.setLineDash([]);
      for(const dir of [-1,1]){
        g.beginPath();g.moveTo(rx,cy);
        for(let a=1;a<=w+1;a+=1.65){
          const u=rx+a*dir;if(u<0||u>w)break;
          g.lineTo(u,curve(pos+a*dir/sc));
        }
        stroke(dir<0?'#3c5e4521':'#697f720b',3.8*sw);
        if(dir>0)g.setLineDash([sw*1.55,sw*2.04]);
        stroke(dir<0?'#385f46':'#254831',dir<0?sw:sw*.89);
        g.setLineDash([]);
      }
      g.save();g.translate(rx,cy);g.rotate(-yaw*.67);
      const radius=2.37*sc,cone=g.createRadialGradient(0,0,R,0,0,radius);
      cone.addColorStop(0,'#376348a3');cone.addColorStop(1,'#48795800');
      g.beginPath();g.moveTo(0,0);g.arc(0,0,radius,-.785,.785);g.closePath();fill(cone);
      g.rotate(-yaw*.33);const phase=t%1;
      circle(0,0,R*(1.18+phase*.99));g.globalAlpha=1-phase;stroke('#3369488f',1.24);g.globalAlpha=1;
      circle(0,0,R);fill('#356445');stroke('#ffffff',1.2);
      g.beginPath();g.moveTo(R*.7,0);g.lineTo(-.49*R,-.52*R);g.lineTo(-R*.26,0);g.lineTo(-.49*R,.52*R);g.closePath();fill('#e8eee9');
      g.restore();
      if(large){
        const sz=clamp(w*.0228,11,17),m=sz*1.21;
        label(T('Local path','局部路径'),m,m,sz,'left','#2b3436');
        label(T('G1  ·  top view','G1  ·  俯视'),m,h-m,sz*.89,'left','#455349');
        const b=w-m;line(b-sc,h-m,b,h-m);stroke('#232c27',1.4);
        for(const u of [b-sc,b]){line(u,h-m-3,u,h-m+3);stroke('#232c27',1.35)}
        label('1 m',b-sc-8,h-m,sz*.82,'right','#5c6762');
      }
      g.restore();
    }
    new ResizeObserver(prepare).observe(button);prepare();
    return draw;
  }
  window.RA.labMap=labMap;
})();
