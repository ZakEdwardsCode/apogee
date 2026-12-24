#!/bin/bash
# raw bake -> optimised files in public/assets/workshop
set -e; B=/home/user/apogee/.asset-cache/workshop/${BAKE:-baked}; O=/home/user/apogee/public/assets/workshop; cd /home/user/apogee
node -e "
const sharp=require('sharp'),fs=require('fs');const B='$B/',O='$O/';(async()=>{for(const [n,w,h,q] of [['lm_floor',1536,1264,92],['lm',2048,2048,90],['pano',2048,1024,72],['door',3120,1296,80]]){if(!fs.existsSync(B+n+'.rgb'))continue;await sharp(fs.readFileSync(B+n+'.rgb'),{raw:{width:w,height:h,channels:3}}).flip().webp({quality:q,smartSubsample:true,effort:5}).toFile(O+n+'.webp')}})()"
[ "$1" = maps ] && exit 0
T=$B/t; npx gltf-transform dedup $B/room.glb $T.0.glb --materials false --meshes false >/dev/null; npx gltf-transform prune $T.0.glb $T.1.glb --keep-attributes true >/dev/null; npx gltf-transform resize $T.1.glb $T.2.glb --width 512 --height 512 >/dev/null; npx gltf-transform resize $T.2.glb $T.2b.glb --slots '{normalTexture,metallicRoughnessTexture}' --width 256 --height 256 >/dev/null 2>&1 || npx gltf-transform resize $T.2.glb $T.2b.glb --pattern '*{nor,arm,rough,metal}*' --width 256 --height 256 >/dev/null; npx gltf-transform webp $T.2b.glb $T.3.glb --quality 76 >/dev/null; npx gltf-transform meshopt $T.3.glb $O/room.glb --level medium >/dev/null
rm $T.*.glb; ls -la $O; du -sh $O
