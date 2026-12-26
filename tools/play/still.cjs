// Does your body stay still on the screen when the frame rate wobbles? Launch, ride and glide at uneven frame times; how many pixels do the body and head jump from one frame to the next, beyond a smooth path?
module.exports=async({run,p})=>{await run(.1,{b:[0]});await run(1);
const r=await p.evaluate(()=>{const s=__sky;s.craft.finish(s.W,'first',.95);s.save.flown=3;s.build();s.hero.place(10,-50,1);
 const dts=[1/60,1/60,1/30,1/60,1/45,1/60,1/60,.05,1/60,1/30];let n=0;const P=__pad,hold=(i,v)=>{P.buttons[i].pressed=v;P.buttons[i].value=+v};
 const out={},log=[];const w=(o)=>{const v=o.clone().project(s.cam);return[v.x*960,v.y*540]};
 let head=null;s.hero.ch.group.traverse(o=>{if(!head&&/head/i.test(o.name))head=o});
 const go=(sec,name)=>{const A=[],V=s.hero.pos.clone();let t=0;while(t<sec){const d=dts[n++%dts.length];s.step(d,false);t+=d;const a=w(s.hero.rocket.position),b=w(s.hero.ch.group.position);let h=[0,0];if(head){head.getWorldPosition(V);h=w(V)}A.push([d,...a,...b,...h,s.hero.mode]);}
  const m=[0,0,0];let sum=0;for(let i=2;i<A.length;i++){if(A[i][7]!==A[i-2][7])continue;for(let k=0;k<3;k++){const j=(q)=>{const v1=(A[i][q]-A[i-1][q])/A[i][0],v0=(A[i-1][q]-A[i-2][q])/A[i-1][0];return (v1-v0)*A[i][0]};const e=Math.hypot(j(1+2*k),j(2+2*k));m[k]=Math.max(m[k],e);if(k===1)sum+=e}}out[name]={mode:s.hero.mode,speed:+s.hero.vel.length().toFixed(0),rocket:+m[0].toFixed(1),body:+m[1].toFixed(1),head:+m[2].toFixed(1),bodyMean:+(sum/A.length).toFixed(2)}};
 hold(7,true);go(2.7,'light');hold(7,false);go(1.5,'burn1');go(3,'burn2');go(4,'coast');hold(0,true);go(.1,'x');hold(0,false);go(4,'glide');P.axes[0]=.8;go(3,'turn');P.axes[0]=0;return{head:head&&head.name,out}});
console.log('head part',r.head);for(const[k,v]of Object.entries(r.out))console.log(k.padEnd(7),JSON.stringify(v))}
