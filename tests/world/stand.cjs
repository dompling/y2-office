// Original, baked 40 cm triangular display stand with a solid base.
module.exports=function stand(edit=()=>{}){
  const vertices=new Float32Array([0,0,0,.4,0,0,.2,0,.4,.2,.55,.2]);
  const data=Buffer.concat([Buffer.from(vertices.buffer),Buffer.from([0,1,2,0,3,1,1,3,2,2,3,0])]);
  const doc={asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    buffers:[{byteLength:data.length}],bufferViews:[{buffer:0,byteLength:48},{buffer:0,byteOffset:48,byteLength:12}],
    accessors:[{bufferView:0,componentType:5126,count:4,type:"VEC3",min:[0,0,0],max:[.4,.55,.4]},
      {bufferView:1,componentType:5121,count:12,type:"SCALAR"}]};
  edit(doc,data);
  const text=JSON.stringify(doc),json=Buffer.from(text.padEnd(Math.ceil(text.length/4)*4));
  const header=Buffer.alloc(20),bin=Buffer.alloc(8);
  [0x46546c67,2,28+json.length+data.length,json.length,0x4e4f534a].forEach((v,i)=>header.writeUInt32LE(v,4*i));
  bin.writeUInt32LE(data.length,0);bin.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,json,bin,data]);
};
