import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export class PreviewError extends Error {}
const fail=message=>{throw new PreviewError(message)};
const invalid=()=>fail('Invalid or incomplete GLB. Export a binary glTF 2.0 file and try again.');
const embedded=()=>fail('External files are blocked. Embed all buffers and textures in the GLB.');
const raster=/^image[/](png|jpeg|webp|avif)$/i;
const supported=new Set([
  'KHR_lights_punctual','KHR_mesh_quantization','KHR_texture_transform',
  'EXT_texture_webp','EXT_texture_avif','EXT_mesh_gpu_instancing','EXT_materials_bump',
  ...'unlit clearcoat ior sheen specular transmission iridescence anisotropy volume emissive_strength'
    .split(' ').map(key=>'KHR_materials_'+key)
]);

// Validate framing and resource declarations before passing the original bytes to Three.
function checkContainer(bytes){
  const view=new DataView(bytes), length=view.byteLength;
  const word=offset=>view.getUint32(offset,true);
  if(length<24||word(0)!==0x46546c67||word(4)!==2||word(8)!==length)invalid();
  const end=20+word(12);
  if(word(16)!==0x4e4f534a||end%4||end>length)invalid();
  let binLength=0;
  if(end<length){
    if(end+8>length||word(end+4)!==0x004e4942)invalid();
    binLength=word(end);
    if(binLength%4||end+8+binLength!==length)invalid();
  }
  const metadata=new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(bytes,20,end-20));
  const json=JSON.parse(metadata);
  if(json?.asset?.version!=='2.0'||(json.asset.minVersion&&json.asset.minVersion!=='2.0'))invalid();
  for(const key of ['buffers','images','extensionsRequired','extensionsUsed','bufferViews','accessors']){
    if(json[key]!==undefined&&!Array.isArray(json[key]))invalid();
  }
  const required=json.extensionsRequired??[];
  if((json.extensionsUsed??[]).includes('KHR_draco_mesh_compression')||
    required.some(ext=>['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(ext))){
    fail('Compressed GLB unsupported. Export without Draco, Meshopt or KTX2 and embed PNG or JPEG textures.');
  }
  for(const ext of required){
    if(typeof ext!=='string'||!json.extensionsUsed?.includes(ext))invalid();
    if(!supported.has(ext))fail('Unsupported extension '+ext.slice(0,60)+'. Export as standard glTF 2.0.');
  }
  const allowed=new Set();
  function inline(uri,image){
    if(typeof uri!=='string')embedded();
    const comma=uri.indexOf(',');
    if(comma<0||comma>64||!/^data:[^,]+;base64$/i.test(uri.slice(0,comma)))embedded();
    const type=uri.slice(5,comma-7);
    if(image?!raster.test(type):!/^application[/](octet-stream|gltf-buffer)$/i.test(type))embedded();
    if(!/^[A-Za-z0-9+/]+=*$/.test(uri.slice(comma+1)))invalid();
    allowed.add(uri);
  }
  for(const [i,buffer] of (json.buffers??[]).entries()){
    if(!Number.isSafeInteger(buffer.byteLength)||buffer.byteLength<=0)invalid();
    if(buffer.uri!==undefined)inline(buffer.uri,false);
    else if(i!==0||binLength<buffer.byteLength||binLength-buffer.byteLength>3)invalid();
  }
  for(const part of json.bufferViews??[]){
    const start=part.byteOffset??0, size=part.byteLength,buffer=json.buffers?.[part.buffer];
    if(!buffer||!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(size)||size<=0||start+size>buffer.byteLength)invalid();
  }
  for(const image of json.images??[]){
    if(image.uri!==undefined)inline(image.uri,true);
    if(image.bufferView!==undefined){
      if(image.uri!==undefined||!json.bufferViews?.[image.bufferView])invalid();
      if(!raster.test(image.mimeType))fail('Unsupported texture. Embed PNG or JPEG images in the GLB.');
    }else if(!image.uri)embedded();
  }
  return allowed;
}

export async function parseGLB(bytes){
  const allowed=checkContainer(bytes), owned=[];
  const manager=new T.LoadingManager();
  let failed=false;
  manager.setURLModifier(url=>{
    if(!allowed.has(url)){failed=true;embedded()}
    return url;
  });
  // r160 can recover from a failed texture by dropping it. Keep the last complete view instead.
  manager.onError=()=>{failed=true};
  const loader=new GLTFLoader(manager);
  loader.register(parser=>({
    name:'AfterglowEmbeddedImages',
    async beforeRoot(){
      // Issue our own exact URLs for bufferView images so even arbitrary blob: URIs are blocked.
      for(const image of parser.json.images??[]){
        if(image.bufferView===undefined)continue;
        const data=await parser.getDependency('bufferView',image.bufferView);
        const url=URL.createObjectURL(new Blob([data],{type:image.mimeType}));
        owned.push(url);allowed.add(url);
        image.uri=url;delete image.bufferView;
      }
    }
  }));
  try{
    const gltf=await loader.parseAsync(bytes,'');
    if(failed){disposeGLB(gltf);fail('A texture could not be decoded. Embed PNG or JPEG images and retry.')}
    return gltf;
  }finally{owned.forEach(url=>URL.revokeObjectURL(url))}
}

export function disposeGLB(gltf){
  const resources=new Set(),images=new Set();
  for(const scene of gltf.scenes)scene.traverse(node=>{
    if(node.geometry)resources.add(node.geometry);
    if(node.skeleton)resources.add(node.skeleton);
    if(node.isInstancedMesh)resources.add(node);
    for(const mat of [node.material].flat()){
      if(!mat||resources.has(mat))continue;
      resources.add(mat);
      for(const value of Object.values(mat))if(value?.isTexture){
        resources.add(value);images.add(value.image);
      }
    }
  });
  resources.forEach(resource=>resource.dispose());
  images.forEach(image=>image?.close?.());
}

// Evaluate drawn vertices in the authored pose, including morph weights and skinning.
// Exported accessor bounds can include unused vertices and ignore deformation.
export function fitPreview(gltf){
  const model=gltf.scene,box=new T.Box3(),point=new T.Vector3(),matrix=new T.Matrix4();
  const badBounds=()=>fail('No usable visible mesh. Check the model geometry and export again.');
  if(!model)badBounds();
  model.updateMatrixWorld(true);
  model.traverseVisible(node=>{
    if(!node.isMesh||!node.material.visible||node.material.transparent&&node.material.opacity===0)return;
    const {index,attributes,drawRange}=node.geometry;
    if(!attributes.position||attributes.position.itemSize!==3)badBounds();
    const end=Math.min(index?.count??attributes.position.count,drawRange.start+drawRange.count);
    if(end-drawRange.start<3)return;
    const count=node.isInstancedMesh?node.count:1;
    for(let instance=0;instance<count;instance++){
      if(node.isInstancedMesh){node.getMatrixAt(instance,matrix);matrix.premultiply(node.matrixWorld)}
      else matrix.copy(node.matrixWorld);
      for(let i=drawRange.start;i<end;i++){
        node.getVertexPosition(index?index.getX(i):i,point).applyMatrix4(matrix);
        box.expandByPoint(point);
      }
    }
  });
  const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  const extent=Math.max(...size.toArray());
  if(box.isEmpty()||!Number.isFinite(extent)||extent<=0||size.toArray().filter(d=>d>extent*1e-7).length<2)badBounds();
  const scale=Math.min(172/size.y,122/Math.hypot(size.x,size.z));
  const group=new T.Group();
  group.position.set(-center.x,-box.min.y,-center.z).multiplyScalar(scale);
  if(!Number.isFinite(scale)||!group.position.toArray().every(Number.isFinite))badBounds();
  group.scale.setScalar(scale);group.add(model);group.updateMatrixWorld(true);
  return {group,size:size.multiplyScalar(scale),dispose:()=>disposeGLB(gltf)};
}
