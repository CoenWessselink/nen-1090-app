import {deflateSync} from 'node:zlib';
const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let n=0;n<8;n++)value=(value>>>1)^((value&1)?0xedb88320:0);
  return value>>>0;
});
function chunk(type,payload){
  const name=Buffer.from(type),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(payload.length);
  let crc=0xffffffff;
  for(const block of [name,payload])for(const byte of block)crc=crcTable[(crc^byte)&255]^(crc>>>8);
  sum.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([size,name,payload,sum]);
}
export function testImage(index){
  const width=1024,height=768,header=Buffer.alloc(13),stride=width+1,rows=Buffer.alloc(stride*height);
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    rows[y*stride+x+1]=((x*(index+3)+y*13)^(Math.floor(x/7)+Math.floor(y/5))*11)&255;
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
