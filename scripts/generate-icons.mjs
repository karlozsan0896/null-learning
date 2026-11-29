// Code-native NULL wordmark, PNG without additional image dependencies.
import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
const glyphs={N:['10001','11001','10101','10011','10001','10001','10001'],U:['10001','10001','10001','10001','10001','10001','01110'],L:['10000','10000','10000','10000','10000','10000','11111']};
function crc(buffer){let n=0xffffffff;for(const byte of buffer){n^=byte;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;}
function chunk(type,data){const name=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc(Buffer.concat([name,data])));return Buffer.concat([length,name,data,checksum]);}
function png(size){
  const raw=Buffer.alloc((size*4+1)*size),scale=Math.floor(size/32),width=23*scale,x0=Math.floor((size-width)/2),y0=Math.floor((size-7*scale)/2);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const p=y*(size*4+1)+1+x*4;raw[p]=18;raw[p+1]=22;raw[p+2]=24;raw[p+3]=255;
    const gx=Math.floor((x-x0)/scale),gy=Math.floor((y-y0)/scale),letter=Math.floor(gx/6),column=gx%6;
    if(letter>=0&&letter<4&&column>=0&&column<5&&gy>=0&&gy<7&&glyphs['NULL'[letter]][gy][column]==='1'){raw[p]=185;raw[p+1]=230;raw[p+2]=164;}
  }
  const header=Buffer.alloc(13);header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
await mkdir('public',{recursive:true});
for(const [name,size]of [['icon-192.png',192],['icon-512.png',512],['icon-maskable.png',512]])await writeFile(`public/${name}`,png(size));
