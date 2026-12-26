import * as T from 'three';
import {sculpt,profile,fabric,C,sin,cos,tau,mix,abs,PI,max,min,gauss,clamp,smooth} from './sculpture.js';
import {portrait} from './portrait.js';

export const tones=['#ffdbbe','#f1bd9a','#d99c78','#be805a','#a66445','#834a34','#603427','#41241d'];
export const colors=['#211923','#482a25','#874536','#cd9757','#f4d9af','#b0a2bc','#783569','#223e5a'];
export const irises=['#542815','#af7439','#597957','#648ead','#a89f96','#835caa'];
export const cloth=['#17151e','#7b1539','#153b4c','#434480','#964885','#e9dbcf'];
export const presets={
  Slim:[169,22,38,31,33,58], Athletic:[175,51,73,45,44,61], Curvy:[172,48,48,34,68,55], Full:[168,85,56,74,86,43]
};
export const measures=['height','build','shoulders','waist','hips','legs'];
export const presetValues=name=>Object.fromEntries(measures.map((k,i)=>[k,presets[name][i]]));
export const defaults={...presetValues('Curvy'),skin:2, hair:0, hairColor:0, eyeColor:0,jaw:46,eyes:58,lips:55,outfit:0,cloth:0,necklace:true,earrings:true,bangles:true};

export function disposeGroup(group) {
  const materials=new Set();
  group.traverse(o=>{if(o.geometry){o.geometry.dispose();materials.add(o.material)}});
  materials.forEach(m=>m.dispose()); group.removeFromParent();
}

export function makeAvatar(state,previous) {
  const avatar=new T.Group(), body=new T.Group();
  avatar.add(body); avatar.name='Character';body.name='Body';
  const {grid,oval,loft,line,hoop}=sculpt(body);
  const base=C(tones[state.skin]);
  const skin=fabric('white',.62,0,{vertexColors:true}), plain=fabric(base,.58);
  const suit=fabric(cloth[state.cloth],.385,.12), binding=fabric(C(cloth[state.cloth]).multiplyScalar(.6),.34,.18);
  const gold=fabric('#ffc672',.24,.61,{emissive:0x663509,emissiveIntensity:.56});
  const polish=fabric('#70263d',.26,.18);
  const B=(state.build-50)/50, H=(state.hips-50)/50,W=(state.waist-50)/50,S=(state.shoulders-50)/50;
  const shoulder=16+S*3+B*1.2, hip=18.4+H*3.2+B*2.3, waist=min(hip-.72,13.1+W*3.3+B*2.45), ribs=14.65+S*.89+B*1.74;
  const thigh=8.38+H*1.02+B*1.35, thickness=1+B*.18;
  const legDelta=(state.legs-50)*.114;
  const Y=y=>y+legDelta*smooth(6,81,y), legX=s=>s*(11.55+H*.95+B*1.54)+1.35;
  const headKey=[state.skin,state.hair,state.hairColor,state.eyeColor,state.jaw,state.eyes,state.lips,state.earrings].join('/');
  const head=previous?.userData.headKey===headKey?previous.getObjectByName('Head'):portrait(state,tones[state.skin],colors[state.hairColor],irises[state.eyeColor],gold);
  head.position.y=legDelta;head.name='Head'; avatar.add(head);avatar.userData.headKey=headKey;
  const scale=state.height/(172.91+legDelta);
  avatar.scale.set(1,scale,1);

  // Paired leg sections open into a common pelvis. Each side meets on the
  // front and back midline, and follows one profile up to the collar.
  const frame=profile([
    [3.1,2.67,2.1,2.1,0,-.8],[5.8,3.03,3.24,3.14,0,-1.07],[9.8,2.87,3.45,3,0,-.96],
    [16,3.52,3.89,3.9,0,-.9],[25,4.97,4.82,5.55,0,-.74],[31,5.42,5.43,5.98,0,-.42],
    [37.8,4.79,5.44,4.79,0,.35],[42.35,4.91,5.62,4.91,0,.62],[45,5,5.77,5.22,0,.53],
    [53,6.03,7,6.37,0,.3],[64,7.36,8.69,7.65,0,.28],[74,8.29,9.39,8.98,0,.18],
    [79,8.56,9.44,9.85,0,.03],[81,8.68,9.45,10.87,.075,0],[84,8.94,9.84,12.13,.41,0],
    [88,9.1,10.55,12.68,.82,0],[92,9.2,10.83,12.09,1,0],[97,8.4,10.86,10.55,1,0],
    [102,7.1,10.34,9.23,1,0],[108,6.9,9.43,8.46,1,0],[114,7,9.74,8.9,1,0],
    [120,7.6,10.38,9.61,1,0],[126,8,10.91,10.08,1,0],[132,8,10.79,9.91,1,0],
    [137,7.6,9.03,8.63,1,0],[140,6,7.79,7.11,1,0],[142,4,6.42,5.76,1,0],
    [144,3,5.56,5.45,1,0],[146.8,3,5.06,5.18,1,0],[151,3,5.54,5.5,1,0],[155,2,5.7,5.47,1,0]
  ]);
  const breadth=profile([[78,2*thigh],[84,hip-.37],[89,hip],[94,hip-.71],[99,mix(waist,hip,.55)],
    [108,waist],[114,mix(waist,ribs,.59)],[120,ribs],[126,ribs+1.23],[131,shoulder+.05],
    [135,shoulder+1.95],[137.36,shoulder+2.12],[139.4,shoulder+.6],[140.4,shoulder-2.52],
    [142,8.13+S*.55],[144,5.39+B*.36],[147,4.81+B*.36],[151,5.17+B*.36],[155,5.53]]);
  for(const s of [-1,1]){
    const center=profile([[3,abs(legX(s))],[14,abs(legX(s))-.58],[33,10.8+s*1.15+B*1.54+H*.8],
      [43,9.45+s*.69+B*1.44+H],[60,9.14+s*.47+B*1.45+H],[75,thigh+.62],[80,thigh]]);
    const sections=new Map();
    function surface(t,y,offset=0,tint=false){
      if(!sections.has(y)) sections.set(y,[...frame(y),...breadth(y),...center(y)]);
      const [w,f,b,k,z0,bw,cx]=sections.get(y),a=PI*t,l=sin(a),m=cos(a),rear=m<0;
      const h=smooth(68,80,y),legWidth=w*(1+B*mix(.085,.172,smooth(10,56,y))+H*.116*smooth(39,71,y));
      const outer=mix(cx+legWidth,bw,h),inner=max(0,cx-legWidth)*(1-h);
      const x=inner+(outer-inner)*l**(2-k);
      const soft=1+B*(.093+.081*smooth(9,65,y))*(1-smooth(132,146,y))+H*.088*gauss(y-86,16)+W*.135*gauss(y-107,11);
      let z=z0+(rear?b:f)*soft*m*mix(2*l,1,k);
      z+=s*(-2.78+4.49*smooth(2,44,y))*(1-smooth(45,82,y));
      const front=max(0,m), back=max(0,-m),u=abs(x);
      if(y>79){
        z-=back*(1.13*gauss(x-7.13,5.62)*gauss(y-87.2,6.38)-.51*gauss(x,1.34)*gauss(y-110,20));
        z+=front*(.58*gauss(x,6.85)*gauss(y-98.54,4.2)-.28*gauss(x,1.37)*gauss(y-110,7)
          -.51*gauss(x,.55)*gauss(y-103.25,.84)+.47*gauss(y-139+.112*x,.53)*gauss(x-6,4));
        const radius=(x-(ribs*.525))/(6.6+.61*B);
        z+=(5.17+1.23*B)*Math.exp(-radius*radius*.94-((y-127.83)/(y<127.83?4.78:7.69))**2)*smooth(0,.46,front);
      }
      const p=[s*(x+offset*l),Y(y),z+offset*m];
      if(tint){
        const shade=.99-.15*gauss(y-117.9,2.1)*front-.23*gauss(y-149,3.5)*front-.42*gauss(y-103.3,.44)*gauss(u,.42)*front
          -.105*gauss(y-79,6)*gauss(u,3)-.17*gauss(y-132,7)*l**8-.19*gauss(y-5,2.61);
        p.push(base.clone().multiplyScalar(shade).lerp(C('#aa493b'),.074*gauss(y-42.3,4.23)));
      }
      return p;
    }
    const sporty=state.outfit===1, one=state.outfit===2;
    const low=t=>79.18+(sporty?6.64:10.39)*sin(PI*t)**1.66-.73*sin(PI*tau*t)**2;
    const band=t=>(sporty?96.92:90.83)+(sporty?1:3.85)*sin(PI*t)**2;
    const under=t=>(sporty?116.57:120.08)+.6*sin(PI*t)**2;
    const neckline=t=>{
      const f=cos(PI*t),x=sin(PI*t);
      return 129.56+(sporty?4.8:7.25)*gauss(x-.702,.355)*smooth(-.16,.59,f)-3.05*(1-x)**2*smooth(0,.65,f)-4.36*smooth(.35,-.5,f)+(sporty?3.1:0);
    };
    function section(mat,start,end,n){
      grid(mat,64,n,(t,v)=>surface(t,mix(start(t),end(t),v),0,mat===skin),false,s<0);
    }
    section(skin,()=>3.1,low,76);
    section(suit,low,band,22);
    section(one?suit:skin,band,under,42);
    section(suit,under,neckline,27);
    section(skin,neckline,()=>155,50);
    for(const edge of (one?[low,neckline]:[low,band,under,neckline])){
      line(binding,Array.from({length:41},(_,i)=>surface(i/40,edge(i/40))),edge===under?.31:.213);
    }
    const strap=(t,y,off)=>surface(t,y,off);
    const xTop=surface(.251,136)[0];
    const path=[strap(.25,135.5,.27),strap(.252,137,.22),strap(.265,139,.28),[xTop,Y(140.83),4.4],
      [s*10.77,Y(141.7),.42],[s*10.84,Y(140.68),-4.4],strap(.74,139,.33),strap(.756,136,.31),strap(.75,131,.36),strap(.75,126,.33)];
    const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)));
    grid(binding,6,44,(u,v)=>{
      const p=curve.getPoint(v);return [p.x+(u-.5)*(sporty?3.12:1.49),p.y+.095*sin(PI*u),p.z];
    });
    if(!sporty){
      const p=surface(.25,136.22,.54);hoop(gold,p,.77,.78,.138,s*.55);
      const hipPin=surface(.314,band(.314)-1.38,.13);
      hoop(gold,hipPin,1.04,1.12,.18,s*.88);
    }
    // Separate upper-arm contour rolls over the shoulder into the axilla.
    const arm=shoulder-.21, elbow=max(shoulder+5.52,waist+6.1)+B*.88, wrist=max(elbow+2.51,hip+5.6+B);
    const hand=wrist-.75, zz=s*1.25, r=thickness;
    const armRows=[
      [79.41,.76,.93,hand,3+zz],[81.6,1.54,3,hand,2.7+zz],[84.22,1.71,3.4,hand+.19,2.23+zz],[88.13,1.96,2.48,wrist,1.5+zz],
      [91.52,2.28,2.93,wrist,1+zz],[98.51,3.18,3.86,wrist-.75,-.41+zz],[104.6,3.59,4.06,elbow+1.13,-1.4+zz],
      [108.95,3.42,3.77,elbow,-1.86+zz],[115.4,3.82,4.51,mix(arm,elbow,.74),-1.54+zz*.62],
      [123.53,4.38,5.16,mix(arm,elbow,.52),-.49],[130,4.89,5.51,arm+1.79,.09],[134.86,5.52,5.98,arm+.68,.14],
      [137.45,4.98,5.58,arm,.11],[139.54,3.43,4.21,arm-1.19,.16],[140.47,1.75,2.23,arm-2.2,.14],[140.81,.12,.15,arm-3,.11]
    ].map(([y,w,d,x,z])=>[Y(y),w*(y<89?1+B*.078:r),d*(y<89?1:r),s*x,z]);
    loft(skin,armRows,36,84,(p,a,v)=>[...p,base.clone().multiplyScalar(1-.176*gauss(v-.21,.13)-.17*gauss(v-.84,.11)*max(0,-s*sin(a)))]);
    for(let i=0;i<4;i++){
      const z=zz+4.9-i*1.4,y=[74.32,73.5,74.32,75.62][i],x=hand-.57+i*.19;
      loft(plain,[[Y(y),.18,.18,s*(x-.52),z+.48],[Y(y+.61),.58,.56,s*(x-.23),z+.39],[Y(y+3),.643,.653,s*x,z+.3],[Y(80),.706,.697,s*(x+.49),z],[Y(82.6),.6,.61,s*hand,z-.15]],14,14);
      oval(polish,[s*(x+.34),Y(y+.89),z+.4],.16,.68,.39,-s*.17);
    }
    loft(plain,[[Y(78.79),.34,.32,s*(hand-1.75),zz+6.75],[Y(79.69),.71,.77,s*(hand-1.64),zz+6.66],[Y(82.51),.96,.91,s*(hand-1.08),zz+5.73],[Y(85.83),1.05,1.46,s*hand,zz+3.43],[Y(86.84),.5,.64,s*hand,zz+2.44]],18,20);
    if(state.bangles && s===-1){
      for(const y of [89.7,90.8,92.2])line(gold,Array.from({length:24},(_,i)=>[s*wrist+(2.68+B*.48)*sin(i*PI/12),Y(y)+.26*sin(i*PI/12),1.15+zz+(3.34+B*.56)*cos(i*PI/12)]),.22,true);
    }
    // Foot cross-sections advance from heel to toe along the local Z axis.
    const foot=new T.Group(); body.add(foot);foot.position.set(legX(s),0,-s*2.78-1.1);foot.rotation.y=s*.13;
    const fp=profile([[-5,.14,2.12,2.31],[-4,2.08,.51,4.41],[-1,3.1,0,7.93],[1.35,3.18,.05,8.62],[4,3.32,.37,6.67],[8,3.94,.31,4.68],[11,4.53,0,3.69],[13.72,4.26,.12,2.95],[15.28,2.21,.63,2.24],[15.69,.07,1,1.48]]);
    grid(plain,36,44,(u,v)=>{
      const a=tau*u,z=mix(-5,15.69,v),[w,b,t]=fp(z);
      return [w*sin(a),mix(b,t,.5+.5*cos(a)),z];
    },true,true);
    const toe=sculpt(foot);
    for(let i=0;i<5;i++){
      const x=s*[-3.03,-1.04,.73,2.29,3.67][i],z=15.59-i*.45,w=[1.17,.92,.84,.77,.67][i];
      toe.oval(plain,[x,w,z],w,w,2.95-i*.21);
      toe.oval(polish,[x,1.95*w,z+1.21-.12*i],w*.63,.117,.73-i*.074);
    }
  }
  if(state.necklace){
    const chain=Array.from({length:60},(_,i)=>{
      const a=i*tau/60,t=cos(a);return [6.76*sin(a),Y(143.32-5.74*max(0,t)**3),t*(t>0?9.92:6.86)];
    });
    line(gold,chain,.12,true);
    const gem=new T.Mesh(new T.OctahedronGeometry(1),gold);gem.scale.set(.84,1.48,.54); gem.position.set(0,Y(136.34),10.56);body.add(gem);
  }
  return avatar;
}
