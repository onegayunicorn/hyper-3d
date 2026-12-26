import * as T from 'three';
import {sculpt,profile,fabric,C,sin,cos,tau,mix,abs,PI,sqrt,max,min,gauss,clamp,smooth} from './sculpture.js';

export function portrait(state,skinColor,hairColor,eyeColor,gold) {
  const root=new T.Group();
  const {line,grid,oval,loft,hoop}=sculpt(root);
  const skin=fabric('white',.6,0,{vertexColors:true});
  const base=C(skinColor), soft=fabric(skinColor),dark=fabric('#21131d'), brow=fabric(C(hairColor).multiplyScalar(.42));
  const jaw=(state.jaw-50)*.022, eyes=.87+state.eyes*.0026;
  const shape=profile([
    [149.8,.05,7.25,7.2],[150.2,2.04,8.8,4.6],[151.45,3.94,9.1,.2],[153.5,5.64,9,-3.4],
    [155.7,6.41,9.48,-6.45],[158.3,7.12,9.47,-8.18],[160,7.22,9.24,-8.65],
    [162,7.32,9.61,-8.54],[165.2,7.14,9.28,-8],[168,6.4,7.6,-6.66],[170.6,3.9,4.4,-4],[171.6,.05,.3,.2]
  ]);
  const width=(w,y)=>w*(1+jaw*.14*gauss(y-153,2.6));
  function sculptDepth(x,y) {
    const a=abs(x);
    return .7*gauss(x,2.7)*gauss(y-154.5,1.4) + .51*gauss(a-4,1.8)*gauss(y-158.35,1.28)
      -.57*gauss(a-3,1.9)*gauss(y-160,1.04) + .22*gauss(a-2.95,2)*gauss(y-161.7,.63)
      + 1.34*gauss(x,.83)*gauss(y-158.89,2.32) + 1.72*gauss(x,.94)*gauss(y-157.02,.84)
      + .86*gauss(a-1,.56)*gauss(y-156.64,.52) - .27*gauss(x,1.61)*gauss(y-152.74,.48);
  }
  function depth(x,y){
    const [w,f,b]=shape(y),co=sqrt(max(0,1-(x/width(w,y))**2));
    return (f+b+(f-b)*co**.69)*.5+sculptDepth(x,y)*smooth(0,.45,co);
  }
  grid(skin,144,120,(u,v)=>{
    const y=mix(149.8,171.6,v),[w,f,b]=shape(y),a=u*tau,x=width(w,y)*sin(a),front=cos(a)>0;
    const z=front?depth(x,y):(f+b+(f-b)*cos(a))*.5;
    const tint=base.clone();
    if(front){
      const d=abs(x);
      tint.lerp(C('#ba4257'),.22*gauss(d-4.5,2)*gauss(y-157.4,1.42));
      tint.lerp(C('#572439'),.53*gauss(d-3.5,2)*gauss(y-160.57,.76));
      tint.multiplyScalar(1-.28*gauss(y-156.32,.4)*gauss(d,1.5)-.13*gauss(d-5.1,1.35)*gauss(y-155,2.15));
    }
    return [x,y,z,tint.multiplyScalar(1-.26*smooth(163,167,y))];
  },true);
  const irisColor=C(eyeColor), white=fabric('#fffdfa',.17), eyeMat=fabric('white',.25,0,{vertexColors:true});
  for(const side of [-1,1]) {
    const s=side;
    oval(soft,[s*7,157.82,.03],.89,1.91,1.09,s*.11);
    oval(fabric(base.clone().multiplyScalar(.52)),[s*7.43,157.95,.68],.34,1.05,.4,s*.12);
    oval(fabric(base.clone().multiplyScalar(.18)),[s*.84,156.44,depth(.84,156.44)],.34,.102,.095,s*.2);
    if(state.earrings) {
      oval(gold,[s*7.37,156.44,1],.32,.36,.33);
      hoop(gold,[s*7.65,154.69,1.05],1.24,1.72,.135,s*.68);
    }
    function eye(t,h){
      const x=s*(3.14+1.69*eyes*t), y=159.83+.23*t+h*eyes;
      return [x,y,depth(x,y)+.075+.52*max(0,1-t*t-(h/.73)**2)];
    }
    const arch=t=>max(0,1-t*t)**.79;
    grid(eyeMat,80,32,(u,v)=>{
      const t=2*u-1,h=arch(t)*mix(-.43,.68,v),[x,y,z]=eye(t,h);
      const r=Math.hypot(1.69*t+.1,y-159.96)/eyes;
      const col=C('#ffefeb').multiplyScalar(1-.38*v**3-.28*abs(t)**4);
      if(r<.673) col.copy(irisColor).multiplyScalar(.54+.68*min(1,r*1.7)+.22*sin(60*Math.atan2(t,h))).lerp(C('#100d19'),max(smooth(.48,.66,r),1-smooth(.25,.335,r)));
      return [x,y,z,col];
    },false,s<0);
    for(const upper of [false,true]) {
      grid(dark,40,4,(u,v)=>{
        const t=mix(-1,upper?1.265:1,u),h=arch(t)*(upper?.68:-.43)+max(0,t-1)*.94;
        const p=eye(t,h);
        p[1]+=(v-.15)*(upper?.26:.091)*(upper?1:-1)*sin(PI*u)**.7*(u+.55);
        p[2]+=.075;return p;
      });
    }
    const pt=eye(-.195,.24); oval(white,[pt[0],pt[1],pt[2]+.041],.106,.106,.059);
    grid(brow,44,5,(u,v)=>{
      const x=s*(1.22+4.2*u),y=161.53+.64*sin(u*2.86)+.22*u-.44*u**6+(.53-.33*u)*sin(PI*u)**.29*v;
      return [x,y,depth(x,y)+.061+.066*sin(v*PI)];
    },false,s<0);
  }
  for(const top of [true,false]){
    const lip=fabric(top?'#93334b':'#bd5364',.36);
    grid(lip,52,12,(u,v)=>{
      const t=u*2-1,x=t*(2.21+.007*state.lips),a=1-t*t;
      const y=154.05+.22*t*t+.045*cos(t*PI*3)+v*a**.82*(top?.46+.21*gauss(abs(t)-.32,.24):-.672)*(.62+.0076*state.lips);
      return [x,y,depth(x,y)+.055+a*(.41*(1-v)+.36*sin(v*PI))];
    },false,!top);
  }
  line(fabric('#601d30'),Array.from({length:25},(_,i)=>{
    const t=i/12-1,x=t*(2.21+.007*state.lips),y=154.05+.22*t*t+.045*cos(t*PI*3);
    return [x,y,depth(x,y)+.475-.41*t*t];
  }),.045);

  // Combed crown and individually tapered locks share the same fibre shading.
  const hair=fabric('white',.394,.12,{vertexColors:true});
  const tone=C(hairColor);
  const fiber=(u,v,id)=>tone.clone().multiplyScalar(.87+.14*cos(45*u+id)+.13*cos(102*u)+.07*sin(187*u+v*3)+.24*sin(v*21+id));
  grid(hair,160,48,(u,v)=>{
    const a=tau*u, f=cos(a),limit=2.26-1.17*smooth(-.36,.85,f)+.1*gauss(sin(a)+.23,.17);
    const b=mix(limit,.001,v), x=8.59*sin(b)*sin(a)-.55*v;
    return [x,161.35+11.56*cos(b),.34+(f>0?11.54:10.91)*sin(b)*f,fiber(u*2,v,0)];
  },true);
  const bob=state.hair===1, long=state.hair===0, length=bob?145:long?119:128;
  function lock(id,points,rx,rz,angle=0) {
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    grid(hair,32,46,(u,v)=>{
      const a=tau*u,p=path.getPoint(1-v),width=smooth(0,.34,v)**.44*smooth(1,.83,v)**.38;
      const w=rx*width*sin(a),d=rz*width*cos(a),r=angle+.25*sin(7*v+id);
      return [p.x+w*cos(r)-d*sin(r),p.y,p.z+d*cos(r)+w*sin(r),fiber(u,v,id)];
    },true);
  }
  for(let i=-6;i<=6;i++){
    const k=i/6,s=Math.sign(k),a=abs(k),end=length+6*a+2*sin(i*4);
    lock(i,[[k*3,169,-2],[k*7,164,-7.4+3*a],[k*8.4,155,-8+3*a],[k*9.54,146,-9.96+2*a],
      [k*12+.85*sin(i),mix(146,end,.53),-12.8+1.9*a],[k*12.6-s*1.4,end,-12+2*a]],2.58,2.66);
  }
  for(const s of [-1,1]){
    const front=s===1 && state.hair!==2;
    for(let i=0;i<4;i++){
      const z=5.6-i*1.85,x=7.83+i*.35;
      const sweep=[[-1.95,171.3,4.42-i*.85],[s*4.75,169.73,6.26-i*1.13],[s*x,165,z],[s*(x+.76),158,z-1.5],[s*(x+.28),152,z-1.72]];
      const end=length+2.6*i;
      if(bob) sweep.push([s*(x+1),148,z],[s*(x-1.06),144+i*.63,z+1.1]);
      else if(front) sweep.push([s*(x+1.44),145,7.32-i*.73],[s*(x+3.9),138,11.54-i*.69],[s*(x+4.08),131,15-i*.59],[s*(x+2.52),end,14.3-i*.37]);
      else sweep.push([s*(x+2.27),146,-5.54-i*.81],[s*(x+3.42),139,-10.88-i*.7],[s*(x+2),end,-11-i*.4]);
      lock(i+4,sweep,1.81,2.18,s*.53);
    }
    lock(5,[[-1.75,170.7,5.1],[s*4.14,168.8,7.33],[s*7.41,164,6.6],[s*7.45,158,4.44],[s*8.12,152,5.18],[s*7.3,146,6.6]],.66,.64);
  }
  return root;
}
