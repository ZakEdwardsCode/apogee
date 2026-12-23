// makes the shared tiling textures and the palette from the raw downloads
const sharp=require('/home/user/apogee/node_modules/sharp'),fs=require('fs');
const C='/home/user/apogee/.asset-cache/workshop/',G=C+'gen/',OUT='/home/user/apogee/public/assets/workshop/';fs.mkdirSync(G,{recursive:true});
const py=fs.readFileSync(__dirname+'/lib.py','utf8');
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
(async()=>{
 const pal=[...py.matchAll(/'(\w+)': \('(#\w+)', ([\d.]+), (\d)\)/g)];const S=8,n=8;
 const a=Buffer.alloc(n*S*n*S*3),b=Buffer.alloc(n*S*n*S*3);
 pal.forEach(([,,h,r,m],i)=>{const c=hex(h);for(let y=0;y<S;y++)for(let x=0;x<S;x++){const o=((Math.floor(i/n)*S+y)*n*S+(i%n)*S+x)*3;a.set(c,o);b.set([255,Math.round(r*255),m*255],o)}});
 for(const [buf,name] of [[a,'palette'],[b,'palette_mr']])await sharp(buf,{raw:{width:n*S,height:n*S,channels:3}}).png().toFile(G+name+'.png').then(()=>fs.copyFileSync(G+name+'.png',OUT+name+'.png'));
 const tiles=[...py.matchAll(/'(\w+)': dict\(tex='(\w+)', size=([\d.]+), tint=(None|'(#\w+)')/g)];
 for(const [,name,tex,,,tint] of tiles){
  const {data,info}=await sharp(C+`dl/${tex}/diff.jpg`).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const N=info.width*info.height;let mean=0;const L=new Float32Array(N);
  for(let i=0;i<N;i++){L[i]=(data[i*3]*.3+data[i*3+1]*.59+data[i*3+2]*.11);mean+=L[i]/N}
  const gain={floor:1.1,boards_white:1,boards_teal:1.2,ply:1}[name]||1;
  if(tint){const c=hex(tint);for(let i=0;i<N;i++){const k=1+(L[i]/mean-1)*gain;for(let j=0;j<3;j++){const keep=name==='ply'?.35:0;const base=c[j]*k;data[i*3+j]=Math.max(0,Math.min(255,base*(1-keep)+keep*data[i*3+j]*c[j]/Math.max(1,mean)*1.0))}}}
  else for(let i=0;i<N*3;i++)data[i]=Math.min(255,data[i]*1.22);
  const im=sharp(data,{raw:{width:info.width,height:info.height,channels:3}});
  await im.clone().png().toFile(G+name+'.png');await im.clone().webp({quality:82}).toFile(OUT+name+'.webp');
  if(name!=='boards_teal'){await sharp(C+`dl/${tex}/nor.jpg`).webp({quality:85}).toFile(OUT+tex+'_nor.webp');
   await sharp(C+`dl/${tex}/rough.jpg`).greyscale().webp({quality:75}).toFile(OUT+tex+'_rough.webp');}
 }
})()
