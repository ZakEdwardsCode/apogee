// renders the distant stand-ins for firs and palms; run through tools/world/build_far.py
import * as THREE from 'three'; import { Bag } from '../src/world/assets'; import { broadModel, FAR_FRAME, firModel, palmModel } from '../src/world/trees';
const g = globalThis as any; g.__bake = async (kind: 'fir' | 'palm' | 'broad') => {
  const sh = { u: {}, env: { applyHaze() {} } } as never, bag = new Bag(sh), m = kind === 'fir' ? await firModel(bag) : kind === 'broad' ? await broadModel(bag) : await palmModel(bag), TW = 256 * 2, TH = 512 * 2, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(TW * 4, TH, false); r.autoClear = false; const out: string[] = [];
  for (const mask of [false, true]) { r.setScissorTest(false); r.setClearColor(mask ? '#000' : kind === 'fir' ? '#3c5a26' : '#6f8a35', 1); r.clear(); r.setScissorTest(true);
    m.forEach((lods, i) => { const [H, W, cx] = FAR_FRAME[kind][i]! as [number, number, number], s = new THREE.Scene(), c = new THREE.OrthographicCamera(cx - W / 2, cx + W / 2, H, 0, .1, 100); c.position.z = 50; for (const p of lods[0]!) { const o = p.material as THREE.MeshStandardMaterial, b = new THREE.MeshBasicMaterial({ map: o.map, color: mask ? '#fff' : o.color, vertexColors: !!p.geometry.attributes.color, alphaTest: o.alphaTest || 0, side: THREE.DoubleSide }); if (mask) b.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(1.0);').replace('#include <colorspace_fragment>', ''); }; const e = new THREE.Mesh(p.geometry, b); e.frustumCulled = false; s.add(e); } r.setViewport(i * TW, 0, TW, TH); r.setScissor(i * TW, 0, TW, TH); r.render(s, c); });
    out.push(r.domElement.toDataURL('image/png')); }
  return out; };
g.__ready = true;
