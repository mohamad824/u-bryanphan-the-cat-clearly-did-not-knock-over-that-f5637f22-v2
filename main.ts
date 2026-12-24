// main.ts - deterministic 1024x1024 PNG renderer (Node built-ins only)
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const FINAL = 1024;
const SCALE = 2;
const W = FINAL * SCALE;
const H = FINAL * SCALE;
const OUT = "/output/entry.png";

type RGB = [number, number, number];

const MUSTARD: RGB = [218, 164, 47];
const ARCH: RGB = [244, 229, 198];
const ARCH_SHADOW: RGB = [226, 204, 160];
const TEAL: RGB = [15, 124, 123];
const TEAL_EDGE: RGB = [26, 148, 147];
const CAT: RGB = [128, 141, 158];
const CAT_DARK: RGB = [108, 120, 132];
const CAT_LIGHT: RGB = [164, 182, 196];
const STRIPE: RGB = [74, 86, 98];
const MUG: RGB = [194, 60, 45];
const MUG_DARK: RGB = [170, 52, 39];
const RIM: RGB = [140, 40, 30];
const COFFEE: RGB = [32, 26, 14];
const COFFEE_LIGHT: RGB = [52, 42, 26];
const PUDDLE: RGB = [110, 62, 30];
const PUDDLE_LIGHT: RGB = [150, 90, 45];
const PAD: RGB = [62, 48, 34];
const EYE: RGB = [26, 26, 26];
const WHITE: RGB = [255, 255, 255];
const PINK: RGB = [210, 120, 108];

const fb = new Uint8Array(W * H * 3);

function idx(x: number, y: number) { return (y * W + x) * 3; }
function setPixel(x: number, y: number, c: RGB, a = 1) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = idx(x, y);
  if (a >= 1) { fb[i]=c[0]; fb[i+1]=c[1]; fb[i+2]=c[2]; }
  else {
    fb[i] = Math.round(fb[i]*(1-a) + c[0]*a);
    fb[i+1] = Math.round(fb[i+1]*(1-a) + c[1]*a);
    fb[i+2] = Math.round(fb[i+2]*(1-a) + c[2]*a);
  }
}
function fillRect(x0:number,y0:number,x1:number,y1:number,c:RGB){
  for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) setPixel(x,y,c);
}
function fillEllipse(cx:number,cy:number,rx:number,ry:number,c:RGB,a=1){
  const x0=Math.floor(cx-rx), x1=Math.ceil(cx+rx);
  const y0=Math.floor(cy-ry), y1=Math.ceil(cy+ry);
  for(let y=y0;y<y1;y++){
    for(let x=x0;x<x1;x++){
      const dx=(x+0.5-cx)/rx, dy=(y+0.5-cy)/ry;
      if(dx*dx+dy*dy<=1) setPixel(x,y,c,a);
    }
  }
}
function fillPolygon(pts:number[][], c:RGB){
  let minY=H, maxY=0;
  for(const p of pts){ if(p[1]<minY) minY=p[1]; if(p[1]>maxY) maxY=p[1]; }
  minY=Math.max(0,Math.floor(minY)); maxY=Math.min(H-1,Math.ceil(maxY));
  for(let y=minY;y<=maxY;y++){
    const xs:number[]=[];
    for(let i=0;i<pts.length;i++){
      const a=pts[i], b=pts[(i+1)%pts.length];
      if((a[1]<=y && b[1]>y)||(b[1]<=y && a[1]>y)){
        const t=(y-a[1])/(b[1]-a[1]);
        xs.push(a[0]+t*(b[0]-a[0]));
      }
    }
    xs.sort((u,v)=>u-v);
    for(let k=0;k+1<xs.length;k+=2){
      const x0=Math.max(0,Math.ceil(xs[k]));
      const x1=Math.min(W,Math.floor(xs[k+1]));
      for(let x=x0;x<x1;x++) setPixel(x,y,c);
    }
  }
}
function thickLine(pts:number[][], w:number, c:RGB){
  // stamp circles along segments
  const r=Math.floor(w/2);
  for(let i=0;i<pts.length;i++){
    const [x,y]=pts[i];
    for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){
      if(dx*dx+dy*dy<=r*r) setPixel(x+dx,y+dy,c);
    }
  }
  for(let i=0;i+1<pts.length;i++){
    const [x0,y0]=pts[i], [x1,y1]=pts[i+1];
    const steps=Math.ceil(Math.hypot(x1-x0,y1-y0));
    for(let s=0;s<=steps;s++){
      const t=s/steps;
      const x=Math.round(x0+t*(x1-x0));
      const y=Math.round(y0+t*(y1-y0));
      for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){
        if(dx*dx+dy*dy<=r*r) setPixel(x+dx,y+dy,c);
      }
    }
  }
}
function roundedRect(x0:number,y0:number,x1:number,y1:number,r:number,c:RGB){
  fillRect(x0+r,y0,x1-r,y1,c);
  fillRect(x0,y0+r,x0+r,y1-r,c);
  fillRect(x1-r,y0+r,x1,y1-r,c);
  fillEllipse(x0+r,y0+r,r,r,c);
  fillEllipse(x1-r,y0+r,r,r,c);
  fillEllipse(x0+r,y1-r,r,r,c);
  fillEllipse(x1-r,y1-r,r,r,c);
}
function triangle(x1:number,y1:number,x2:number,y2:number,x3:number,y3:number,c:RGB){
  fillPolygon([[x1,y1],[x2,y2],[x3,y3]],c);
}

// soft shadow layer (alpha buffer)
const shadow = new Uint8Array(W*H);
function shadowEllipse(cx:number,cy:number,rx:number,ry:number,a:number){
  const x0=Math.floor(cx-rx), x1=Math.ceil(cx+rx);
  const y0=Math.floor(cy-ry), y1=Math.ceil(cy+ry);
  for(let y=y0;y<y1;y++){
    for(let x=x0;x<x1;x++){
      const dx=(x+0.5-cx)/rx, dy=(y+0.5-cy)/ry;
      if(dx*dx+dy*dy<=1){
        const i=y*W+x;
        shadow[i]=Math.min(255, shadow[i]+a);
      }
    }
  }
}
function boxBlur(src:Uint8Array, w:number,h:number, radius:number):Uint8Array{
  const out=new Uint8Array(src.length);
  // horizontal
  const tmp=new Uint8Array(src.length);
  for(let y=0;y<h;y++){
    let sum=0, cnt=0;
    for(let x=0;x<w;x++){
      // sliding window
    }
  }
  // simple: separable box blur with prefix sums
  for(let y=0;y<h;y++){
    const row=y*w;
    // prefix
    const pref=new Uint32Array(w+1);
    for(let x=0;x<w;x++) pref[x+1]=pref[x]+src[row+x];
    for(let x=0;x<w;x++){
      const l=Math.max(0,x-radius), r=Math.min(w-1,x+radius);
      const cnt=r-l+1;
      tmp[row+x]=Math.round((pref[r+1]-pref[l])/cnt);
    }
  }
  for(let x=0;x<w;x++){
    const pref=new Uint32Array(h+1);
    for(let y=0;y<h;y++) pref[y+1]=pref[y]+tmp[y*w+x];
    for(let y=0;y<h;y++){
      const t=Math.max(0,y-radius), b=Math.min(h-1,y+radius);
      const cnt=b-t+1;
      out[y*w+x]=Math.round((pref[b+1]-pref[t])/cnt);
    }
  }
  return out;
}

function main(){
  mkdirSync("/output",{recursive:true});

  // 1 background
  fillRect(0,0,W,H,MUSTARD);

  // 2 tall pale arch (rounded top, flat bottom) centered
  roundedRect(574,180,1474,1536,450,ARCH_SHADOW);
  roundedRect(586,170,1462,1526,440,ARCH);

  // 3 teal tabletop lower quarter
  fillRect(0,H*3/4|0,W,H,TEAL);
  // edge line
  for(let x=0;x<W;x++) for(let t=0;t<16;t++) setPixel(x,(H*3/4|0)+t,TEAL_EDGE);

  // 4 shadows
  shadowEllipse(1620,900,300,550,70);
  shadowEllipse(500,1760,340,80,60);
  shadowEllipse(260,1960,220,120,55);
  const blurred=boxBlur(shadow,W,H,40);
  for(let i=0;i<W*H;i++){
    const a=blurred[i]/255;
    if(a>0){
      const x=i%W, y=(i/W)|0;
      const idx3=(y*W+x)*3;
      const v=0.0; // black shadow
      fb[idx3]=Math.round(fb[idx3]*(1-a*0.6));
      fb[idx3+1]=Math.round(fb[idx3+1]*(1-a*0.6));
      fb[idx3+2]=Math.round(fb[idx3+2]*(1-a*0.6));
    }
  }

  // 5 glossy coffee puddle bottom-left
  fillPolygon([[120,1720],[300,1780],[480,1860],[560,1960],[480,2040],[300,2048],[140,1990],[60,1910],[50,1810],[90,1740]],PUDDLE);
  fillEllipse(210,1810,90,50,PUDDLE_LIGHT,0.6);
  for(const [cx,cy,r] of [[360,1660,24],[430,1720,20],[280,1840,22],[180,1880,18],[500,1940,22],[120,1850,16],[300,1970,18]] as number[][]){
    fillEllipse(cx,cy,r,r,PUDDLE);
  }
  fillEllipse(200,2024,50,24,PAD);
  for(const [tx,ty] of [[155,1986],[183,1979],[217,1979],[245,1986]]){
    fillEllipse(tx,ty,12,12,PAD);
  }

  // 6 large red mug on side (left foreground)
  roundedRect(200,1580,860,1780,100,MUG);
  fillEllipse(530,1730,330,50,MUG_DARK); // bottom shading approx
  // rim opening
  fillEllipse(820,1680,60,100,RIM);
  fillEllipse(820,1680,45,80,COFFEE);
  fillEllipse(820,1680,35,68,COFFEE_LIGHT);
  // gloss
  fillEllipse(290,1622,30,22,WHITE,0.16);
  // handle loop on top
  fillEllipse(500,1620,80,60,MUG_DARK);
  fillEllipse(500,1620,55,35,MUG);

  // 7 cat sitting upright right
  fillEllipse(1620,1110,290,350,CAT);
  fillEllipse(1620,1320,290,140,CAT_DARK);
  fillEllipse(1590,960,170,160,CAT_LIGHT);
  // body stripes
  for(const [cx,cy,rx,ry] of [[1420,900,60,44],[1560,870,70,50],[1700,900,60,44],[1480,1010,55,40],[1640,1010,55,40]] as number[][]){
    fillEllipse(cx,cy,rx,ry,STRIPE);
  }
  // head
  fillEllipse(1620,520,260,260,CAT);
  fillEllipse(1500,360,90,60,CAT_LIGHT); // head highlight
  fillEllipse(1625,615,175,145,CAT_LIGHT);
  // ears
  triangle(1400,360,1500,180,1600,360,CAT);
  triangle(1640,360,1740,180,1840,360,CAT);
  triangle(1430,345,1500,230,1570,345,PINK);
  triangle(1670,345,1740,230,1810,345,PINK);
  // head stripes
  thickLine([[1480,300],[1600,300]],20,STRIPE);
  thickLine([[1640,300],[1760,300]],20,STRIPE);
  // eyes
  for(const ex of [1540,1700]){
    fillEllipse(ex,504,74,74,WHITE);
    fillEllipse(ex,504,30,30,EYE);
    fillEllipse(ex-16,496,6,6,WHITE);
    fillEllipse(ex+10,518,3,3,WHITE);
  }
  // nose
  triangle(1610,600,1630,600,1620,626,PINK);
  fillEllipse(1620,608,4,4,WHITE);
  // mouth
  thickLine([[1605,638],[1635,638]],8,STRIPE);
  // whiskers
  for(const [sx,ex2,dy] of [[1450,1280,-30],[1450,1285,0],[1450,1290,30],[1790,1960,-30],[1790,1955,0],[1790,1950,30]] as number[][]){
    thickLine([[sx,590+dy],[ex2,590+dy]],7,STRIPE);
  }

  // 8 front legs/paws
  roundedRect(1420,1380,1500,1536,30,CAT);
  roundedRect(1720,1380,1800,1536,30,CAT);
  fillEllipse(1460,1530,70,30,CAT);
  fillEllipse(1760,1530,70,30,CAT);
  fillEllipse(1350,570,50,50,CAT);
  fillEllipse(1350,570,35,35,CAT_DARK);
  for(const tx of [1425,1465,1505]) fillEllipse(tx,1540,14,12,STRIPE);
  for(const tx of [1725,1765,1805]) fillEllipse(tx,1540,14,12,STRIPE);

  // 9 striped tail curving along table toward mug, curled near handle
  thickLine([[1330,1440],[1200,1500],[980,1520],[760,1540],[560,1560],[470,1620],[430,1700],[500,1760],[590,1740],[620,1680]],74,CAT);
  fillEllipse(1330,1440,30,30,CAT);
  for(const [cx,cy] of [[1200,1500],[980,1520],[760,1540],[560,1560],[470,1620],[430,1700],[500,1760]] as number[][]){
    fillEllipse(cx,cy,18,40,STRIPE);
  }
  // redraw handle over tail crossing
  fillEllipse(500,1620,80,60,MUG_DARK);
  fillEllipse(500,1620,55,35,MUG);

  // downsample 2x -> 1x
  const out=new Uint8Array(FINAL*FINAL*3);
  for(let y=0;y<FINAL;y++){
    for(let x=0;x<FINAL;x++){
      let r=0,g=0,b=0;
      for(let dy=0;dy<SCALE;dy++) for(let dx=0;dx<SCALE;dx++){
        const i=((y*SCALE+dy)*W+(x*SCALE+dx))*3;
        r+=fb[i]; g+=fb[i+1]; b+=fb[i+2];
      }
      const n=SCALE*SCALE;
      const o=(y*FINAL+x)*3;
      out[o]=Math.round(r/n);
      out[o+1]=Math.round(g/n);
      out[o+2]=Math.round(b/n);
    }
  }

  // PNG encode
  mkdirSync("/output",{recursive:true});
  const png=encodePNG(out,FINAL,FINAL);
  writeFileSync(OUT,png);
  console.log(`wrote ${OUT} (${FINAL}x${FINAL})`);
}

function crc32(buf:Uint8Array):number{
  let crc=0xFFFFFFFF;
  const table=crcTable();
  for(let i=0;i<buf.length;i++){
    crc=(crc>>>8)^table[(crc^buf[i])&0xFF];
  }
  return (crc^0xFFFFFFFF)>>>0;
}
let _crcTable:Uint32Array|null=null;
function crcTable():Uint32Array{
  if(_crcTable) return _crcTable;
  const t=new Uint32Array(256);
  for(let n=0;n<256;n++){
    let c=n;
    for(let k=0;k<8;k++) c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);
    t[n]=c>>>0;
  }
  _crcTable=t;
  return t;
}
function writeChunk(type:string,data:Uint8Array):Uint8Array{
  const len=data.length;
  const out=new Uint8Array(4+4+len+4);
  // length
  out[0]=(len>>>24)&0xFF; out[1]=(len>>>16)&0xFF; out[2]=(len>>>8)&0xFF; out[3]=len&0xFF;
  for(let i=0;i<4;i++) out[4+i]=type.charCodeAt(i);
  out.set(data,8);
  // crc over type+data
  const crcBuf=new Uint8Array(4+len);
  for(let i=0;i<4;i++) crcBuf[i]=type.charCodeAt(i);
  crcBuf.set(data,4);
  const c=crc32(crcBuf);
  const ci=8+len;
  out[ci]=(c>>>24)&0xFF; out[ci+1]=(c>>>16)&0xFF; out[ci+2]=(c>>>8)&0xFF; out[ci+3]=c&0xFF;
  return out;
}
function encodePNG(rgb:Uint8Array,w:number,h:number):Uint8Array{
  // IHDR
  const ihdr=new Uint8Array(13);
  const dv=new DataView(ihdr.buffer);
  dv.setUint32(0,w); dv.setUint32(4,h);
  ihdr[8]=8; ihdr[9]=2; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
  // raw scanlines with filter byte 0
  const raw=new Uint8Array(h*(1+w*3));
  for(let y=0;y<h;y++){
    raw[y*(1+w*3)]=0;
    for(let x=0;x<w;x++){
      const si=(y*w+x)*3;
      const di=y*(1+w*3)+1+x*3;
      raw[di]=rgb[si]; raw[di+1]=rgb[si+1]; raw[di+2]=rgb[si+2];
    }
  }
  const idat=deflateSync(raw,{level:6});
  const sig=new Uint8Array([137,80,78,71,13,10,26,10]);
  const ihdrChunk=writeChunk("IHDR",ihdr);
  const idatChunk=writeChunk("IDAT",idat);
  const iendChunk=writeChunk("IEND",new Uint8Array(0));
  const total=sig.length+ihdrChunk.length+idatChunk.length+iendChunk.length;
  const out=new Uint8Array(total);
  let off=0;
  out.set(sig,off); off+=sig.length;
  out.set(ihdrChunk,off); off+=ihdrChunk.length;
  out.set(idatChunk,off); off+=idatChunk.length;
  out.set(iendChunk,off);
  return out;
}

main();
