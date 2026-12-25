// Orthographic 3D renderer. Layers are convex, horizontal and never cross,
// so we can draw back-to-front without a depth buffer or GPU dependency.
(() => {
  const canvas = document.querySelector('#vault');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', {alpha:true});
  if (!ctx || !window.ResizeObserver || !window.IntersectionObserver || !window.Path2D || !Path2D.prototype.roundRect) return;
  const figure = canvas.parentElement;
  const motion = document.querySelector('#motion');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = media.matches, visible = false, raf = 0;
  let yaw=.675, pitch=.497, targetYaw=yaw, targetPitch=pitch, tilt=0, lift=0;
  let px=0, py=0, drag=null, last=0, time=0, base=0, Z=0;
  let c,s,e,h;
  const TAU=Math.PI*2, {sin,cos,PI}=Math;
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const project=(x,y,z)=>[c*x-s*y, (s*x+c*y)*e-z*h+base];
  const path=(points, close=true)=>{
    const line=new Path2D();
    points.forEach(([x,y],i)=>i?line.lineTo(x,y):line.moveTo(x,y));
    if(close) line.closePath();
    return line;
  };
  function fill(shape,style){ctx.fillStyle=style;ctx.fill(shape)}
  function stroke(shape,style,width=1){
    ctx.strokeStyle=style;ctx.lineWidth=width;ctx.stroke(shape);
  }
  function paint(gradient,colors){
    colors.forEach((v,i)=>Array.isArray(v)?gradient.addColorStop(...v):gradient.addColorStop(i/(colors.length-1),v));
    return gradient;
  }
  const ramp=(x,y,X,Y,...colors)=>paint(ctx.createLinearGradient(x,y,X,Y),colors);
  function haze(x,y,rx,ry,color){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
    ctx.fillStyle=paint(ctx.createRadialGradient(0,0,0,0,0,1),[color,[.52,color.slice(0,7)+Math.round(parseInt(color.slice(7),16)*.31).toString(16).padStart(2,'0')],'transparent']);
    ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function dot(x,y,r,color){
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=color;ctx.fill();
  }
  function onFace(z,draw){
    ctx.save();ctx.transform(c,s*e,-s,c*e,0,base-z*h);draw();ctx.restore();
  }
  // Rounded-square cross sections shared by the machined edge, case and glass.
  const shapeCache=new Map();
  function shape(a,r){
    const key=a*100+r;
    if(shapeCache.has(key))return shapeCache.get(key);
    const pts=[];
    for(let j=0;j<4;j++){
      const angle=j*PI/2, cx=(j===0||j===3?1:-1)*(a-r), cy=(j<=1?1:-1)*(a-r);
      for(let i=0;i<=10;i++){
        const v=angle+PI*i/20;
        pts.push([cx+cos(v)*r,cy+sin(v)*r]);
      }
    }
    shapeCache.set(key,pts);return pts;
  }
  function rim(a,r,z){return path(shape(a,r).map(([x,y])=>project(x,y,z)))}
  function wall(a,r,z,d,style,bevel=0){
    const ring=shape(a,r), end=bevel?shape(a+bevel,r+bevel):ring;
    const upper=ring.map(([x,y])=>project(x,y,z));
    const lower=end.map(([x,y])=>project(x,y,z-d));
    let left=0,right=0;
    upper.forEach(([x],i)=>{if(x<upper[left][0])left=i;if(x>upper[right][0])right=i});
    const run=[];
    for(let n=right;n!==left;n=(n+1)%ring.length)run.push(n);
    run.push(left);
    const side=path([...run.map(i=>upper[i]),...run.reverse().map(i=>lower[i])]);
    fill(side,style);return side;
  }
  function metal(a,z,d,r){
    const w=a*(Math.abs(c)+Math.abs(s))-(Math.abs(c)+Math.abs(s)-1)*r;
    const front=(c*Math.sign(s)-s*Math.sign(c))*(a-r);
    const bright=clamp((front+w)/(2*w),.09,.91);
    const edge=clamp(7/w,.015,.04);
    const silver=ramp(-w,0,w,0,'#403d62',[.015,'#c3bceb'],[.064,'#4b485f'],[bright-.052,'#55516b'],[bright-.014,'#a19bbc'],[bright,'#e7e2ff'],[bright+.025,'#524c72'],[bright+.07,'#27233e'],[.92,'#27263c'],[.982,'#9c97be'],'#484363');
    wall(a-3,r-3,z,3,silver,3);
    const panel=wall(a,r,z-2.8,d-5.5,ramp(-w,0,w,0,
      '#10101f',[.013,'#474159'],[.035,'#26253b'],[.19,'#202036'],[bright-.075,'#24243b'],[bright-edge,'#36324e'],[bright,'#696380'],[bright+edge,'#242138'],[bright+.08,'#111121'],[.89,'#0f0e1b'],[.966,'#2d2a40'],[.99,'#57536a'],'#17182e'));
    ctx.save();ctx.clip(panel);
    for(let i=4.2;i<d-2;i+=1.8)stroke(rim(a,r,z-i),'#dad0ff0b',.53);
    stroke(rim(a,r,z-3.9),'#09091699',1.25);
    stroke(rim(a,r,z-d+4.2),'#070610b3',1.2);
    ctx.restore();
    wall(a,r,z-d+3,3,silver,-3);
    stroke(rim(a-3,r-3,z-d),'#725db682',.85);
  }
  function hardware(a,z,side,kind){
    // Vertical detail planes on both visible faces follow the case rotation.
    const axis=side?Math.sign(s):Math.sign(c);
    const u=side?-s:c,v=(side?c:s)*e;
    if(Math.abs(u)<.13)return;
    const [x,y]=side?project(axis*a,0,z):project(0,axis*a,z);
    ctx.save();ctx.transform(u,v,0,h,x,y);
    const sign=u>0?1:-1;ctx.scale(sign,1);
    if(kind==='lid'){
      for(let i=0;i<3;i++){
        const X=-110+15*i;
        ctx.fillStyle='#060712';ctx.beginPath();ctx.roundRect(X-1,-1,10,5,1.7);ctx.fill();
        ctx.fillStyle=i!==2?'#cbb5ff':'#9e73fa';ctx.fillRect(X,0,8,2.5);
        haze(X+3,1,17,9,'#8754ffaa');
      }
      for(let i=0;i<15;i++){
        ctx.fillStyle='#090910';ctx.fillRect(54+i*4,-4,2.1,11);
        ctx.fillStyle='#c3b7f338';ctx.fillRect(55+i*4,7,1.6,1.2);
      }
    }else if(kind==='fins'){
      for(let i=-a+26;i<a-25;i+=5){
        ctx.fillStyle='#070611';ctx.fillRect(i,-6,3.1,12);
        ctx.fillStyle='#9482cc77';ctx.fillRect(i,-6,.8,12);
      }
    }else{
      for(let i=-117;i<=114;i+=6){
        ctx.fillStyle=i%5===0?'#a291f7a6':'#9282c358';
        ctx.fillRect(i,0,1.1,i%5===0?7:4);
      }
    }
    ctx.restore();
  }
  function glass(a,r,z,d,energy){
    const w=a*(Math.abs(c)+Math.abs(s)), corner=(c*Math.sign(s)-s*Math.sign(c))*(a-r);
    const t=clamp((corner+w)/(2*w),.12,.88);
    const face=wall(a,r,z,d,ramp(-w,0,w,0,'#9474ff',[.04,'#4d21aa'],[.19,'#632bee88'],[t-.09,'#4b19c3ac'],[t-.025,'#7853eecc'],[t,'#e1cfff'],[t+.014,'#966bff'],[t+.08,'#4820a8c9'],[.89,'#351277a8'],[.97,'#8965eca1'],'#cfc8ff'));
    ctx.save();ctx.clip(face);
    for(let i=0;i<d;i+=3.5)stroke(rim(a,r,z-i),'#efe1ff2a',.6);
    stroke(rim(a,r,z-d+1.6),'#c9a2ff',1.4);
    stroke(rim(a,r,z-d+4),'#f8deff77',.75);
    for(const x of [-w+17,corner,w-18])haze(x,base-z*h+w*e-Math.abs(x-corner)*.32,26,69,'#b89aff77');
    ctx.restore();
    const top=rim(a,r,z);
    fill(top,ramp(-w,-75,w,170,'#624fedc9','#2b1563c7','#6f38edbd','#2b1559c7'));
    stroke(top,'#cdbbff',1.6);
    stroke(rim(a-4,r-4,z),'#a790fea3',.85);
    if(energy){
      ctx.save();ctx.shadowColor='#8232ff';ctx.shadowBlur=16;stroke(rim(a-8,r-5,z),'#ae84ff',3.2);ctx.restore();
      stroke(rim(a-8,r-5,z),'#f4e8ff',1.5);
    }
    onFace(z,()=>{
      for(let j=0;j<4;j++){
        ctx.rotate(PI/2);
        for(let i=-a+30;i<a-25;i+=9){
          stroke(path([[i,a-16],[i,a-26],[i-5,a-31]],false),'#ede3ff76',.86);
          dot(i-5,a-31,1.25,'#ebe2ff99');
        }
      }
    });
  }
  function band(a,r,z,d){
    const w=a*1.38;
    const glow=ramp(-w,0,w,0,'#6442dc','#b187ff','#f7e9ff','#ad82ff','#6338f4');
    ctx.save();ctx.shadowBlur=18;ctx.shadowColor='#721aff';
    wall(a,r,z,d,glow);ctx.restore();
    wall(a,r,z-.7,1.35,'#f5e9ff');
  }
  function circuit(z,size){
    onFace(z,()=>{
      for(let j=0;j<4;j++){
        ctx.rotate(PI/2);
        for(let i=-size+12;i<size-9;i+=8){
          const step=Math.abs(i)%19;
          stroke(path([[i,size],[i,size-7-step],[i-8,size-15-step],[i-8,size-31-step]],false),'#a880ff78',.95);
          dot(i,size,1.4,'#d5baff');
        }
      }
    });
  }
  function lock(z){
    onFace(z,()=>{
      // Etched stipple, registration marks and machined fasteners on the lid.
      for(let j=-15;j<=15;j++){
        for(let i=-15;i<=15;i++){
          if(i*i+j*j<105||Math.abs(i*j)>200)continue;
          dot(i*8,j*8,.92,'#c2b6fa36');
        }
      }
      for(let j=0;j<4;j++){
        ctx.rotate(PI/2);
        const X=125;
        dot(X,X,6.6,'#9390a7');dot(X,X-1.5,6.5,'#080918');
        dot(X,X-1,4.1,'#36374a');stroke(path([[X-2.5,X-1],[X+2.5,X-1]],false),'#10101a',2);
        stroke(path([[-36,136],[36,136]],false),'#9d95bd6e',1.2);
        stroke(path([[-19,137],[19,137]],false),'#ece6ff8a',1.2);
      }
      // Project a raised lock in the same plane as the plate.
      ctx.rotate(-.11);
      const shackle=new Path2D();
      shackle.moveTo(-32,-6);shackle.lineTo(-32,-32);shackle.arc(0,-32,32,PI,TAU);shackle.lineTo(32,-6);
      const body=new Path2D();
      body.roundRect(-53,-14,106,78,13);
      const key=new Path2D();
      key.arc(0,18,11,0,TAU);
      key.moveTo(-4.5,20);key.lineTo(4.5,20);key.lineTo(7,43);key.lineTo(-7,43);key.closePath();
      ctx.lineCap='round';
      ctx.save();ctx.translate(3,4);stroke(shackle,'#6552ae',16);fill(body,'#7660c8');ctx.restore();
      ctx.shadowColor='#a178ff';ctx.shadowBlur=23;
      stroke(shackle,'#ede6ff',15);fill(body,'#efe9ff');ctx.shadowBlur=0;
      stroke(shackle,'#fff',12);fill(body,ramp(-42,9,45,51,'#f9f7ff','#fcfbff','#d7caff'));
      stroke(body,'#ffffff',2);fill(key,'#27203f');
    });
  }
  function lid(z){
    metal(154,z,32,26);
    const top=rim(151,23,z);
    fill(top,ramp(-165,-105,164,74,'#292940','#242036','#0e0d1b','#35304c'));
    stroke(top,ramp(-199,-110,179,-12,'#9286b3','#e6deff','#676484','#f3eaff','#9489b4'),1.5);
    stroke(rim(147,21,z),'#080913',2.3);
    stroke(rim(145,20,z),'#767096',.85);
    const surface=rim(141,18,z);
    fill(surface,ramp(-130,-220,156,-22,'#514b69','#28293d','#201f32','#12131f','#2b2a48'));
    stroke(surface,'#aaa1d177',1.3);
    ctx.save();ctx.clip(surface);
    haze(-100,base-z*h-74,214,94,'#b6a6ff22');
    haze(74,base-z*h+84,120,45,'#8d46ff50');
    fill(surface,ramp(-145,-100,120,-70,'#dfd7ff00',[.21,'#dfd7ff06'],[.23,'#dfd7ff0b'],[.58,'#dfd7ff01'],[.76,'#dfd7ff08'],'#dfd7ff00'));
    ctx.restore();
    lock(z+1);hardware(154,z-18,0,'lid');hardware(154,z-18,1,'scale');
  }
  function drawVault(){
    const gap=Z;
    const bottom=-91-gap,lower=-39-gap*.45,upper=31+gap*.2,top=133+gap;
    const a=149;
    haze(0,base+155,257,104,'#4f28c063');
    haze(0,base+160,210,71,'#03020be8');
    band(133,22,bottom-35,5);
    metal(a,bottom,36,24);
    hardware(a,bottom-15,0,'scale');hardware(a,bottom-18,1,'fins');
    fill(rim(a-3,21,bottom),ramp(-207,0,207,0,'#67607d','#342d56','#16162d'));
    stroke(rim(a-4,21,bottom),'#c7baff',1.3);
    circuit(bottom+1,129);
    metal(125,bottom+15,14,18);
    band(125,18,bottom+20,5);
    haze(0,base+68,259,82,'#7e25ffac');
    glass(150,23,lower,14,true);
    metal(129,lower+23,21,17);
    hardware(129,lower+12,0,'fins');hardware(129,lower+12,1,'fins');
    band(127,16,lower+28,5);
    glass(106,18,upper-6,upper-lower-34,false);
    haze(0,base+6,232,87,'#7c2aff99');
    glass(153,24,upper,9,true);
    metal(121,upper+16,14,16);
    band(122,16,upper+21,5);
    const core=top-38;
    glass(111,14,core,core-upper-21,false);
    haze(0,base-42,236,77,'#7526ff9c');
    band(147,23,top-32,5);
    lid(top);
  }
  // All circuit paths use a fixed seed so reduced-motion and live views match.
  let seed=179;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const stars=Array.from({length:245},()=>[(rand()-.5)*930,(rand()-.5)*565,rand()]);
  const wires=[];
  for(const sign of [-1,1]){
    for(const slope of [-1,1]){
      for(let k=0;k<11;k++){
        const y=slope*(k*11-34),x=165+rand()*203;
        const y2=y+slope*(x-105)*.418, len=9+rand()*100;
        wires.push({sign,slope,k,points:[[105*sign,y],[sign*x,y2],[sign*(x+len),y2],
          [sign*565,y2+slope*(565-x-len)*.418]],speed:rand(),end:rand()});
      }
    }
  }
  function board(){
    haze(8,24,452,292,'#4b2d9274');
    haze(-12,55,365,228,'#532aaa60');
    for(const [x,y,f] of stars){
      const alpha=clamp((1-Math.abs(y)/300)*(.48+.35*sin(f*50+time*.8)),0,.82);
      ctx.globalAlpha=alpha;
      dot(x,y,.28+f*.8,f>.8?'#c3b6ff':'#8b69fa');
    }
    ctx.globalAlpha=1;
    for(const {sign,k,points:p,speed,end} of wires){
      const active=k%4===0;
      const opacity=active?'b2':k%2?'4a':'25';
      stroke(path(p,false),ramp(95*sign,0,515*sign,0,'#9274ff22','#8556ff'+opacity,'#8450ff00'),active?1.1:.8);
      const [x,y]=p[1];
      if(end>.46){
        dot(x,y,2.1,'#a688ff87');dot(x,y,1.2,'#181428');
      }
      if(active||end<.19){
        const t=(time*(.07+speed*.08)+end)%1;
        const [X,Y]=p[2];
        const m=t*3,i=Math.floor(m),j=m-i;
        const a=p[i],b=p[i+1],u=a[0]+(b[0]-a[0])*j,v=a[1]+(b[1]-a[1])*j;
        if(active){
          haze(X,Y,14,12,'#7243ffb0');dot(X,Y,1.9,'#cdbeff');
          ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
          stroke(path([[-24,0],[0,0]],false),ramp(-24,0,0,0,'#b081ff00','#c493ff'),1.35);
          ctx.restore();
        }
        haze(u,v,16,13,'#843dffc7');dot(u,v,1.7,'#e7dfff');
      }
    }
  }
  function draw(){
    const {width:w,height:height}=canvas;
    const scale=Math.min(w/837,height/580);
    ctx.setTransform(scale,0,0,scale,w*.5,height*.5);
    ctx.clearRect(-w/scale,-height/scale,2*w/scale,2*height/scale);
    ctx.lineJoin='round';ctx.lineCap='round';
    c=cos(yaw);s=sin(yaw);e=sin(pitch);h=cos(pitch);
    base=-11+(paused?0:sin(time*1.05)*3.4);
    Z=lift+(paused?0:sin(time*1.05)*1.5);
    board();drawVault();
  }
  function size(){
    const rect=canvas.getBoundingClientRect();
    const pixelRatio=Math.min(devicePixelRatio || 1,2,1800/rect.width);
    canvas.width=Math.round(rect.width*pixelRatio);canvas.height=Math.round(rect.height*pixelRatio);
    if(canvas.width&&canvas.height)draw();
  }
  function queue(){
    if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(frame);
  }
  function frame(stamp){
    raf=0;if(!visible||document.hidden)return;
    const elapsed=Math.min(64,stamp-last);
    if(elapsed<30 && !drag && !paused){queue();return}
    last=stamp;
    if(!paused)time+=elapsed/1000;
    const rate=paused?1:1-Math.exp(-elapsed/(drag?40:165));
    const move=drag||paused?0:1;
    const scroll=clamp(-figure.getBoundingClientRect().top/figure.offsetHeight,0,1);
    yaw+=(targetYaw+move*(px*.11+scroll*.37+.022*sin(time*.5))-yaw)*rate;
    pitch+=(clamp(targetPitch+move*py*.055,.31,.7)-pitch)*rate;
    tilt+=(move*scroll-tilt)*rate;
    lift=tilt*34;
    draw();
    if(!paused)queue();
  }
  function button(){
    motion.setAttribute('aria-label',paused?'Play animation':'Pause animation');
    motion.querySelector('use').setAttribute('href',paused?'#play':'#pause');
    queue();
  }
  function reset(){targetYaw=.675;targetPitch=.497;px=py=0;queue()}
  function finish(ev){
    if(drag&&ev.pointerId===drag.id){drag=null;queue()}
  }
  canvas.addEventListener('pointerdown',ev=>{
    if(!ev.isPrimary||ev.button!==0)return;
    drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY,yaw,pitch};
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove',ev=>{
    if(!ev.isPrimary)return;
    if(drag){
      targetYaw=drag.yaw+(ev.clientX-drag.x)*.009;
      targetPitch=clamp(drag.pitch-(ev.clientY-drag.y)*.004,.31,.7);
    }else if(ev.pointerType==='mouse'){
      const box=canvas.getBoundingClientRect();
      px=(ev.clientX-box.left)/box.width*2-1;py=(ev.clientY-box.top)/box.height*2-1;
    }
    if(drag||!paused)queue();
  });
  canvas.addEventListener('pointerleave',()=>{px=py=0});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,finish);
  canvas.addEventListener('dblclick',reset);
  canvas.addEventListener('keydown',ev=>{
    if(ev.key==='Home'){reset();return}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(ev.key))return;
    ev.preventDefault();
    if(ev.key==='ArrowLeft'||ev.key==='ArrowRight')targetYaw+=ev.key==='ArrowLeft'?-.22:.22;
    else targetPitch=clamp(targetPitch+(ev.key==='ArrowUp'?.06:-.06),.31,.7);
    queue();
  });
  motion.addEventListener('click',()=>{paused=!paused;button()});
  media.addEventListener('change',()=>{paused=media.matches;button()});
  document.addEventListener('visibilitychange',queue);
  new ResizeObserver(size).observe(canvas);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;queue()}).observe(figure);
  canvas.hidden=false;
  size();button();
  figure.querySelector('.still').hidden=true;
  figure.querySelector('figcaption').hidden=false;
})();
