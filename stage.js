import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeAvatar, disposeGroup } from './avatar.js';
import { V, tau, sin, cos, clamp, smooth, mix } from './sculpture.js';

function texture(w,h,draw){
  const canvas=document.createElement('canvas'); canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const result=new T.CanvasTexture(canvas); result.colorSpace=T.SRGBColorSpace;return result;
}

function showroom(scene){
  // A circular velvet alcove with fluted, backlit panels.
  const alcove=texture(2048,1024,(c,w,h)=>{
    c.fillStyle='#100e1c';c.fillRect(0,0,w,h);
    function haze(x,y,rx,ry,color){
      c.save();c.translate(x,y);c.scale(rx,ry);
      const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color);g.addColorStop(1,'transparent');
      c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
    }
    haze(1024,703,985,663,'#594080');
    for(let i=0;i<34;i++){
      let x=i*w/34;
      const g=c.createLinearGradient(x,0,x+w/34,0);
      for(const [p,col] of [[0,'#080810'],[.06,'#403260'],[.14,'#201a36'],[.98,'#12101f']])g.addColorStop(p,col);
      c.globalAlpha=.66;c.fillStyle=g;c.fillRect(x,0,w/34,h);
    }
    c.globalAlpha=1;
    for(const s of [-1,1]) {
      for(let i=0;i<5;i++){
        const x=1024+s*(420+i*124),top=[0,216,38,420,90][i];
        c.fillStyle='#0a0a14';c.fillRect(x-29,0,53,h);
        haze(x,707,154,483,i===1?'#175e784d':'#8849da73');
        c.shadowColor=i===1?'#0deeff':'#a764ff';c.shadowBlur=36;
        c.fillStyle=i===1?'#4dc2d3':i===0?'#c19aff':'#7046a2';
        c.fillRect(x-2,top,4,h-top-137);c.fillRect(x-2,top,4,h-top-137);
        c.shadowBlur=0;
      }
    }
    haze(1024,683,571,555,'#644499');haze(1024,939,772,290,'#593487');
    c.fillStyle='#090812';c.fillRect(0,927,w,97);
    for(let i=0;i<4;i++){
      c.fillStyle=['#6e4a97','#483c68','#211a37','#8459bd'][i];c.fillRect(0,926+24*i,w,3);
    }
    haze(1024,920,796,127,'#a66aff66');
  });
  alcove.wrapS=T.RepeatWrapping;alcove.repeat.x=3;
  const basic=(color,options={})=>new T.MeshBasicMaterial({color,toneMapped:false,...options});
  function place(geo,mat,y=0,z=0,parent=scene){
    const obj=new T.Mesh(geo,mat);obj.position.set(0,y,z);parent.add(obj);return obj;
  }
  const wall=place(new T.CylinderGeometry(308,308,352,192,1,true),basic(0xffffff,{map:alcove,side:T.BackSide}),170);
  const floorMap=texture(1024,1024,(c,w,h)=>{
    const g=c.createRadialGradient(512,512,20,512,512,500);
    g.addColorStop(0,'#6f35a6');g.addColorStop(.23,'#342351');g.addColorStop(.49,'#171325');g.addColorStop(1,'#251a37');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let j=0;j<24;j++){
      c.save();c.translate(512,512);c.rotate(tau*j/24);c.scale(1,5);
      const g=c.createRadialGradient(0,79,0,0,79,50);g.addColorStop(0,j%3===0?'#3198c255':'#814dcd66');g.addColorStop(1,'transparent');
      c.fillStyle=g;c.fillRect(-50,24,100,115);c.restore();
    }
    for(let i=0;i<48;i++){
      c.save();c.translate(512,512);c.rotate(i*tau/48);c.fillStyle='#06041084';c.fillRect(0,0,1.75,512);c.restore();
    }
  });
  place(new T.PlaneGeometry(650,650),basic(0xffffff,{map:floorMap}),-5.85).rotation.x=-Math.PI/2;
  const rings=new T.Group();scene.add(rings);
  function glowPlane(radius,x,y,z,color,opacity,parent=scene,flat=false){
    const map=texture(128,128,(c)=>{
      const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'white');g.addColorStop(.32,'#ffffff70');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,128,128);
    });
    const light=place(new T.PlaneGeometry(radius*2,radius*2),basic(color,{map,blending:T.AdditiveBlending,opacity,transparent:true,depthWrite:false}),y,z,parent);
    light.position.x=x;if(flat)light.rotation.x=-Math.PI/2;return light;
  }
  glowPlane(149,0,101,-105,0x8544fc,.47,rings);
  const ringMap=texture(1024,1024,(c)=>{
    const g=c.createRadialGradient(512,512,0,512,512,512);
    for(const [p,col] of [[0,'#9f56ff00'],[.53,'#9f56ff0a'],[.7,'#9f56ff4a'],[.772,'#bd72ffa6'],[.8,'#e8abff'],[.827,'#b36cff93'],[.9,'#9b54ff30'],[1,'#9147ff00']])g.addColorStop(p,col);
    c.fillStyle=g;c.fillRect(0,0,1024,1024);
  });
  place(new T.PlaneGeometry(184,184),basic(0xffffff,{map:ringMap,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.66}),120,-94,rings);
  place(new T.TorusGeometry(73.6,.61,12,192),basic(0xf2ccff),120,-94,rings);
  place(new T.TorusGeometry(79.4,.14,8,192),basic(0xad71e7),120,-94,rings);
  const top=texture(1024,1024,(c)=>{
    const g=c.createRadialGradient(512,512,0,512,512,512);
    for(const [r,col] of [[0,'#46355c'],[.51,'#2f2344'],[.82,'#422c69'],[.89,'#614593'],[.93,'#483062'],[.97,'#9556d9'],[1,'#e094ff']])g.addColorStop(r,col);
    c.fillStyle=g;c.fillRect(0,0,1024,1024);
    for(let i=0;i<180;i++){
      c.save();c.translate(512,512);c.rotate(i*tau/180);c.fillStyle='#e1bdff95';c.fillRect(-1,466,2,i%5?9:16);c.restore();
    }
  });
  place(new T.CylinderGeometry(64,66,5.6,144),basic(0x170f28),-2.91);
  place(new T.PlaneGeometry(128,128),basic(0xffffff,{map:top,transparent:true,alphaTest:.2}),0).rotation.x=-Math.PI/2;
  for(const [r,y,w,col] of [[57,.04,.164,0xa381cc],[63.75,0,.67,0xffddff],[64.24,-.89,.52,0xa957ff],[65.55,-4.14,.49,0xb363ff],[67,-5.62,.16,0x9a52ef],[87,-5.64,.33,0x8655bf],[108,-5.63,.14,0x7647a7],[183,-5.55,.67,0x7546ab],[267,-5.4,.55,0xad73ea]]){
    place(new T.TorusGeometry(r,w,8,192),basic(col),y).rotation.x=-Math.PI/2;
  }
  place(new T.PlaneGeometry(167,167),basic(0xffffff,{map:ringMap,transparent:true,blending:T.AdditiveBlending,depthWrite:false}),-5.2).rotation.x=-Math.PI/2;
  const shadow=texture(128,128,(c)=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#05020f');g.addColorStop(.43,'#06040ea1');g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  for(const [x,z,w,h] of [[0,0,87,62],[13,3,18,34],[-10,9,18,34]]){
    const o=place(new T.PlaneGeometry(w,h),basic(0xffffff,{map:shadow,transparent:true,depthWrite:false}),.11,z);o.position.x=x;o.rotation.x=-Math.PI/2;
  }
  const dust=[];
  for(let i=0;i<300;i++)dust.push(462*sin(i*37.03),100+111*sin(i*7.81),-154+88*cos(i*2.9));
  const motes=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(dust,3)),new T.PointsMaterial({size:.84,color:0xe3c4ff,transparent:true,opacity:.57,depthWrite:false}));rings.add(motes);
  scene.add(new T.HemisphereLight(0xffedf8,0xc795da,1.33));
  for(const [x,y,z,color,intensity] of [[-65,95,118,0xffead6,2.12],[80,48,75,0xffdfef,.64],[75,50,-42,0xdf91ff,3.04],[-92,35,-66,0x69dfff,2.67],[0,-60,-73,0x9861ff,1.17]]){
    const light=new T.DirectionalLight(color,intensity); light.position.set(x,y,z);rings.add(light);
  }
  return angle=>{wall.rotation.y=angle;rings.rotation.y=angle};
}

export function startStage(container,frame,state){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2)); renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping; renderer.toneMappingExposure=1.04;
  const canvas=renderer.domElement;container.prepend(canvas);
  canvas.setAttribute('aria-label','3D character. Drag to rotate, scroll or pinch to zoom.');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.5,1250);
  const rig=showroom(scene);
  let avatar=makeAvatar(state),height=state.height;
  scene.add(avatar);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.dampingFactor=.125;controls.rotateSpeed=.61;controls.zoomSpeed=1.38;
  controls.minPolarAngle=1.16;controls.maxPolarAngle=1.69;
  let distance=430, pending=0, initialized=false;
  function draw(){
    pending=0;
    controls.update();
    const amount=clamp(1-controls.getDistance()/distance);
    const target=mix(height*.464,height*.918,smooth(.01,.805,amount));
    camera.position.y+=target-controls.target.y;controls.target.y=target;
    rig(controls.getAzimuthalAngle());
    renderer.render(scene,camera);
  }
  function invalidate(){ if(!pending)pending=requestAnimationFrame(draw); }
  function reset(){
    const damping=controls.enableDamping;controls.enableDamping=false;controls.update();controls.enableDamping=damping;
    controls.target.set(0,height*.464,0);camera.position.set(0,height*.464+distance*.048,distance*.99885);
    controls.update();invalidate();
  }
  function resize(){
    const rect=container.getBoundingClientRect(), area=frame.getBoundingClientRect();
    const w=rect.width,h=rect.height;
    if(!w||!h)return;
    const old=distance;
    const framing=172+(height-172)*.64;
    distance=Math.max(framing*1.225,85*h/Math.max(area.width,140))/(2*Math.tan(camera.fov*Math.PI/360));
    controls.minDistance=distance*.156;controls.maxDistance=distance*1.26;
    renderer.setSize(w,h,false);
    camera.setViewOffset(w,h,w/2-(area.x-rect.x+area.width/2),0,w,h);
    if(!initialized){reset();initialized=true;}
    else camera.position.sub(controls.target).multiplyScalar(distance/old).add(controls.target);
    invalidate();
  }
  controls.addEventListener('change',invalidate);
  const observer=new ResizeObserver(resize);observer.observe(container);observer.observe(frame);
  resize();cancelAnimationFrame(pending);draw();
  return {
    update(data){
      const next=makeAvatar(data,avatar);disposeGroup(avatar);avatar=next;scene.add(next);
      if(height!==data.height){height=data.height;resize()}
      invalidate();
    },
    reset,
    zoom(mult){camera.position.sub(controls.target).multiplyScalar(mult).add(controls.target);controls.update();invalidate()},
    focus(tab){
      const zoom={Face:.217,Hair:.397,Accessories:.37}[tab]??1;
      camera.position.sub(controls.target).setLength(distance*zoom).add(controls.target);controls.update();invalidate();
    }
  };
}
