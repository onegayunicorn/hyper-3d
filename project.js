export const listing=Object.freeze({
  source:'Mint',title:'Free GLB models',url:'https://mint.gg/free-glb-models',license:'CC0 (reported)'
});
export const samples=Object.freeze({female:'./samples/female.glb',male:'./samples/male.glb'});
export const names=Object.freeze({builtin:'Built-in avatar',female:'Female base mesh',male:'Male base mesh'});

const hasFields=(object,keys)=>object!==null&&typeof object==='object'&&!Array.isArray(object)&&
  Object.keys(object).length===keys.length&&keys.every(key=>Object.hasOwn(object,key));

export function makePreset(avatar,model,linked){
  return {format:'afterglow',version:1,avatar:{...avatar},model,links:linked?[{...listing}]:[]};
}

export function validatePreset(data,valid){
  if(!hasFields(data,['format','version','avatar','model','links'])||data.format!=='afterglow'||data.version!==1||
     !valid(data.avatar)||![...Object.keys(names),'local'].includes(data.model)||!Array.isArray(data.links)||data.links.length>1)
    throw new Error('Unsupported project. Choose an Afterglow version 1 JSON preset.');
  // Only catalog entries with canonical public URLs and metadata are restorable.
  for(const link of data.links){
    const keys=Object.keys(listing);
    if(!hasFields(link,keys)||!keys.every(key=>link[key]===listing[key]))
      throw new Error('This preset contains an unrecognized listing. No changes made.');
  }
  return makePreset(data.avatar,data.model,data.links.length>0);
}

export function readDraft(record,valid){
  if(record===undefined)return;
  if(record?.version!==1||!valid(record.draft)||(record.saved!=null&&!valid(record.saved)))
    throw new Error('Unrecognized local draft.');
  const preset=record.project===undefined?makePreset(record.draft,'builtin',false):validatePreset(record.project,valid);
  return {preset,saved:record.saved};
}

export async function readPreset(file,valid){
  if(!/\.json$/i.test(file.name)||!file.size||file.size>65536)throw new Error('Choose a JSON preset up to 64 KB.');
  let data;
  try{data=JSON.parse(await file.text())}catch{throw new Error('Unreadable JSON. The current project is unchanged.')}
  return validatePreset(data,valid);
}
