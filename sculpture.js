import * as T from 'three';

export const {sin, cos, exp, abs, pow, PI, sqrt, max, min} = Math;
export const tau = PI*2, mix = (a,b,k)=>a+(b-a)*k;
export const clamp = x=>max(0,min(1,x));
export function smooth(a,b,x) { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); }
export const gauss = (x,w)=>exp(-x*x/(w*w));
export const V = (...coords)=>new T.Vector3(...coords);
export const C = c=>new T.Color(c);
export const fabric = (color, roughness=.6, metalness=0, options={})=>new T.MeshStandardMaterial({color, roughness, metalness,side:T.DoubleSide,...options});

// Shape-preserving cubic interpolation keeps narrow contours from overshooting.
export function profile(rows) {
  const rates=rows.slice(1).map((r,i)=>r.map((v,k)=>(v-rows[i][k])/(r[0]-rows[i][0])));
  const tangents=rows.map((r,i)=>r.map((_,k)=>{
    const a=rates[i-1]?.[k]??rates[i][k], b=rates[i]?.[k]??a;
    return a*b<=0 ? 0 : 2*a*b/(a+b);
  }));
  return y=>{
    let i=0;
    while(i<rows.length-2 && rows[i+1][0]<y) i++;
    const a=rows[i], b=rows[i+1], h=b[0]-a[0], t=clamp((y-a[0])/h);
    return a.slice(1).map((v,k)=>mix(v,b[k+1],t*t*(3-2*t))+t*(1-t)*h*((1-t)*tangents[i][k+1]-t*tangents[i+1][k+1]));
  };
}

export function sculpt(parent) {
  function mesh(geo, mat) {
    const object=new T.Mesh(geo,mat);
    parent.add(object);
    return object;
  }
  function grid(mat, nx,ny, sample, wrap=false, reverse=false) {
    const pts=[], colors=[],indices=[];
    const stride=nx+(wrap?0:1);
    for(let j=0;j<=ny;j++) for(let i=0;i<stride;i++) {
      const [x,y,z,c]=sample(i/nx,j/ny);
      pts.push(x,y,z);
      if(c) colors.push(c.r,c.g,c.b);
      if(j===ny||i===nx) continue;
      const a=j*stride+i,b=j*stride+(i+1)%stride;
      if(reverse) indices.push(a,a+stride,b,b,a+stride,b+stride);
      else indices.push(a,b,a+stride,b,b+stride,a+stride);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    if(colors.length) g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return mesh(g,mat);
  }
  function loft(mat,rows, nx=32,ny=36, edit) {
    const shape=profile(rows);
    return grid(mat,nx,ny,(u,v)=>{
      const y=mix(rows[0][0],rows.at(-1)[0],v),[w,d,x=0,z=0]=shape(y),a=tau*u;
      const p=[x+w*sin(a),y,z+d*cos(a)];
      return edit?edit(p,a,v):p;
    },true);
  }
  function oval(mat,p,x,y,z,rotation=0){
    const obj=mesh(new T.SphereGeometry(1,24,16),mat);
    obj.position.set(...p); obj.scale.set(x,y,z); obj.rotation.z=rotation;
    return obj;
  }
  function line(mat,points,radius,closed=false,sides=7){
    const curve=new T.CatmullRomCurve3(points.map(p=>V(...p)),closed,'catmullrom',.45);
    return mesh(new T.TubeGeometry(curve,max(points.length*2,16),radius,sides,closed),mat);
  }
  function hoop(mat,p,rx,ry,r,axis=0){
    const ring=mesh(new T.TorusGeometry(rx,r,8,48),mat);
    ring.scale.y=ry/rx; ring.rotation.y=axis; ring.position.set(...p);
    return ring;
  }
  return {mesh,grid,loft,oval,line,hoop};
}
