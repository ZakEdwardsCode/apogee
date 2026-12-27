// Turns raw Poly Haven glTF into small meshopt+webp GLBs with LODs. usage: node build_models.mjs [id...]
// HD=1 makes the console's copies in public/assets/big/models: pictures twice as sharp and far more shape up close. The far copies stay the same, since those are also what you bump into.
// Node names in the output: v<variant>_l<lod>  (+ _g for the glass/alpha part when a source has several materials they stay as primitives)
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weldPrimitive, simplifyPrimitive, meshopt, prune, dedup, unweld } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '../..'), SRC = ROOT + '/.asset-cache/ph/model', HD = !!process.env.HD, OUT = ROOT + (HD ? '/public/assets/big/models' : '/public/assets/world/models');
fs.mkdirSync(OUT, { recursive: true }); await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
// kind: solid -> simplify; plant -> thin leaves then simplify a little. tris per lod.
const R = (tex, lods, o = {}) => ({ kind: 'solid', tex, lods, ...o }), P = (tex, lods, o = {}) => ({ kind: 'plant', tex, lods, ...o });
const SPEC = {
  coast_rocks_05: R(1024, [5000, 900]), boulder_01: R(1024, [3500, 500]), namaqualand_boulder_03: R(1024, [3000, 450]), namaqualand_boulder_04: R(1024, [3000, 450]), namaqualand_boulder_05: R(1024, [2600, 400]), namaqualand_boulder_06: R(1024, [2600, 400]),
  rock_moss_set_01: R(1024, [1600, 300], { pick: /rock0[1346]$/ }), rock_07: R(512, [1800, 300]), rock_09: R(512, [1800, 300]), namaqualand_rocks_01: R(512, [700, 120]), namaqualand_stones_01: R(512, [500, 90]),
  moon_rock_01: R(512, [2200, 320], { pick: /LOD0/ }), moon_rock_02: R(512, [2200, 320]), moon_rock_03: R(512, [2200, 320]), moon_rock_04: R(512, [2200, 320]), moon_rock_05: R(512, [2200, 320]), moon_rock_06: R(512, [2200, 320]),
  dead_tree_trunk: R(512, [3000]), dry_branches_medium_01: R(512, [900]), tree_stump_01: R(512, [3500]),
  modular_wooden_pier: R(1024, [6000], { pick: /section_0[23]$|_section_05/ }), ship_pinnace: R(512, [16000], { per: true }), ocean_buoy: R(512, [5000]),
  wooden_crate_01: R(512, [2400], { merge: true }), wooden_military_crate: R(512, [4500], { merge: true }), plastic_crate_03: R(512, [6000]), plastic_jerrycan: R(512, [3000]), metal_jerrycan_green: R(512, [3500], { merge: true }), metal_toolbox: R(512, [5000], { merge: true }), tool_cart: R(1024, [12000]), power_box_01: R(512, [6000], { merge: true }), wooden_picnic_table: R(512, [4000]), Barrel_02: R(512, [2688]), utility_box_02: R(512, [5000]), propane_tank: R(512, [3500]), metal_tool_chest: R(512, [7000], { merge: true }), plastic_container: R(512, [3800]), portable_searchlight: R(512, [7000]), wooden_lantern_01: R(512, [5000], { merge: true }),
  quiver_tree_01: P(1024, [9000, 1800]), quiver_tree_02: P(1024, [6000, 1300]), searsia_lucida: P(512, [3600, 700], { pick: /_[acd]_/ }), othonna_cerarioides: P(512, [3400, 700], { pick: /_[acd]$/ }), didelta_spinosa: P(512, [4500, 900], { pick: /large|medium/ }),
  wild_rooibos_bush: P(512, [2600, 500], { pick: /_[abc]$/ }), shrub_02: P(512, [2600, 600]), leipoldtia_schultzei: P(512, [4000, 700], { pick: /Large|Medium/ }),
  // the garden
  anthurium_botany_01: P(512, [1300, 300], { pick: /_[ab]$/ }), calathea_orbifolia_01: P(512, [1100, 260], { pick: /_[abc]$/ }), pachira_aquatica_01: P(512, [2200, 500], { pick: /_d$/, merge: true }), /* also shipped as rock_face_0*_hd, built with 1024 here and renamed */ rock_face_01: R(512, [2600, 420]), rock_face_02: R(512, [2200, 380]), planter_pot_clay: R(512, [500]), watering_can_metal_01: R(512, [1500]),
  celandine_01: P(512, [600], { pick: /_[abe]_/ }), dandelion_01: P(512, [900], { pick: /_[abc]_/ }), flower_empodium: P(512, [360], { pick: /_[abc]_/ }), flower_gazania: P(512, [448], { pick: /_[abc]_/ }), flower_ursinia: P(512, [800], { pick: /_[abc]_/ }), flower_heliophila: P(512, [1500], { pick: /medium|small/ }), periwinkle_plant: P(512, [900], { pick: /_0[346]_/ }),
  fern_02: P(512, [784, 260]), cheiridopsis_succulent: P(512, [1200], { pick: /_[abc]_/ }), crystalline_iceplant: P(512, [600], { pick: /_[abc]_/ }), weed_plant_02: P(512, [500], { pick: /_[ab]_/ }), grass_medium_02: P(512, [500], { pick: /_[cde]$/ }), grass_medium_01: P(512, [330], { pick: /tall_[abc]/ }),
};
const only = process.argv.slice(2);
function comps(idx, nV) { const p = new Int32Array(nV).map((_, i) => i), f = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; }; for (let i = 0; i < idx.length; i += 3) { const a = f(idx[i]); p[f(idx[i + 1])] = a; p[f(idx[i + 2])] = a; } return f; }
function thin(prim, target) {
  const ind = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION').getArray(), n = pos.length / 3; if (ind.length / 3 <= target) return;
  const f = comps(ind, n), list = new Map(); for (let i = 0; i < ind.length; i += 3) { const r = f(ind[i]); let c = list.get(r); if (!c) list.set(r, c = { t: 0, s: [0, 0, 0], n: 0, r }); c.t++; for (let k = 0; k < 3; k++) { const v = ind[i + k]; c.n++; for (let a = 0; a < 3; a++) c.s[a] += pos[v * 3 + a]; } }
  const cs = [...list.values()], total = ind.length / 3; if (cs.length < 40) return; const med = total / cs.length;
  const big = cs.filter(c => c.t > med * 12), small = cs.filter(c => c.t <= med * 12), bt = big.reduce((s, c) => s + c.t, 0), st = total - bt;
  const keep = Math.min(1, Math.max(.02, (target - Math.min(bt, target * .35)) / st)), sc = Math.min(2.2, Math.pow(1 / keep, .5)); const kept = new Map(); let acc = 0; for (const c of small) { acc += keep; if (acc >= 1) { acc -= 1; kept.set(c.r, c); } } for (const c of big) kept.set(c.r, null);
  const np = new Float32Array(pos), done = new Uint8Array(n), out = []; for (let i = 0; i < ind.length; i += 3) { const r = f(ind[i]); if (!kept.has(r)) continue; const c = kept.get(r); for (let k = 0; k < 3; k++) { const v = ind[i + k]; out.push(v); if (c && !done[v]) { done[v] = 1; for (let a = 0; a < 3; a++) { const m = c.s[a] / c.n; np[v * 3 + a] = m + (pos[v * 3 + a] - m) * sc; } } } }
  prim.getAttribute('POSITION').setArray(np); prim.getIndices().setArray(new Uint32Array(out));
}
const tri = p => p.getIndices().getCount() / 3;
const credits = {};
for (const [id, S] of Object.entries(SPEC)) {
  if (only.length && !only.includes(id)) continue;
  const was = S.tex; if (HD) { S.tex = was >= 1024 ? 2048 : 1024; S.lods = S.lods.map((n, i) => i ? n : Math.round(n * (S.kind === 'plant' ? 1.8 : 4))); }
  const src = await io.read(`${SRC}/${id}/${id}.gltf`), root = src.getRoot(); src.createExtension(EXTTextureWebP).setRequired(true);
  const buf = root.listBuffers()[0], scene = root.listScenes()[0];
  let nodes = root.listNodes().filter(n => n.getMesh() && (!S.pick || S.pick.test(n.getName()))); nodes.sort((a, b) => a.getName() < b.getName() ? -1 : 1);
  const groups = S.merge ? [nodes] : nodes.map(n => [n]); const outNodes = [];
  groups.forEach((g, v) => S.lods.forEach((target, l) => {
    const mesh = src.createMesh(`v${v}_l${l}`), all = g.flatMap(n => n.getMesh().listPrimitives().map(p => [p, n])); const tot = all.reduce((s, [p]) => s + tri(p), 0);
    for (const [p, n] of all) {
      const q = p.clone(); for (const s of q.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) q.setAttribute(s, null); else q.setAttribute(s, q.getAttribute(s).clone()); q.setIndices(p.getIndices().clone());
      // bake node transform (rest pose), leaving variants centred on their own origin
      const m = n.getWorldMatrix(), P_ = q.getAttribute('POSITION').getArray().slice(), N_ = q.getAttribute('NORMAL').getArray().slice(); const off = S.merge ? [0, 0, 0] : [m[12], m[13], m[14]];
      for (let i = 0; i < P_.length; i += 3) { const [x, y, z] = [P_[i], P_[i + 1], P_[i + 2]], [a, b, c] = [N_[i], N_[i + 1], N_[i + 2]]; for (let k = 0; k < 3; k++) { P_[i + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k] - off[k]; N_[i + k] = m[k] * a + m[4 + k] * b + m[8 + k] * c; } const L = Math.hypot(N_[i], N_[i + 1], N_[i + 2]) || 1; for (let k = 0; k < 3; k++) N_[i + k] /= L; }
      q.getAttribute('POSITION').setArray(P_); q.getAttribute('NORMAL').setArray(N_);
      weldPrimitive(q, {}); const want = Math.max(24, Math.round(target * (S.per ? 1 / groups.length : 1) * tri(q) / tot));
      if (S.kind === 'plant' && tri(q) > want) { const nm = (p.getMaterial()?.getName() || ''); if (!/trunk$|branches$/.test(nm)) thin(q, want); weldPrimitive(q, {}); }
      if (tri(q) > want * 1.05) simplifyPrimitive(q, { simplifier: MeshoptSimplifier, ratio: want / tri(q), error: S.kind === 'plant' ? .03 : .06, lockBorder: false });
      mesh.addPrimitive(q);
    }
    outNodes.push(src.createNode(`v${v}_l${l}`).setMesh(mesh));
  }));
  for (const n of root.listNodes()) if (!outNodes.includes(n)) n.dispose(); outNodes.forEach(n => scene.addChild(n));
  // textures
  const alphas = fs.readdirSync(`${SRC}/${id}`).filter(f => /^alpha_.*(alpha|opacity)/i.test(f));
  for (const m of root.listMaterials()) {
    const bt = m.getBaseColorTexture(); const leafy = S.kind === 'plant' || m.getAlphaMode() !== 'OPAQUE';
    if (bt) {
      let im = sharp(bt.getImage()).resize(S.tex, S.tex); let nm = m.getName().replace(id, '').replace(/^_/, ''); let af = alphas.length === 1 && (/alpha_alpha|opacity/i.test(alphas[0])) ? alphas[0] : alphas.find(f => nm && f.toLowerCase().includes(nm.toLowerCase()));
      if (/trunk|branches/.test(nm) && alphas.length === 1 && !/^alpha_alpha/i.test(alphas[0])) af = null;
      if (af && leafy) { const a = await sharp(`${SRC}/${id}/${af}`).resize(S.tex, S.tex).toColourspace('b-w').extractChannel(0).raw().toBuffer(); const rgb = await im.removeAlpha().raw().toBuffer(), o = Buffer.alloc(S.tex * S.tex * 4); for (let i = 0; i < a.length; i++) { o[i * 4] = rgb[i * 3]; o[i * 4 + 1] = rgb[i * 3 + 1]; o[i * 4 + 2] = rgb[i * 3 + 2]; o[i * 4 + 3] = a[i]; } im = sharp(o, { raw: { width: S.tex, height: S.tex, channels: 4 } }); m.setAlphaMode('MASK').setAlphaCutoff(.4).setDoubleSided(true); }
      else { m.setAlphaMode(/glass/.test(nm) ? 'BLEND' : 'OPAQUE'); if (/glass/.test(nm)) m.setBaseColorFactor([1, 1, 1, .25]); }
      bt.setImage(await im.webp({ quality: HD ? 90 : 80, alphaQuality: HD ? 95 : 85, effort: 6 }).toBuffer()).setMimeType('image/webp').setURI('');
    }
    const small = S.kind === 'plant'; m.setOcclusionTexture(null);
    if (small && was <= 512) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setRoughnessFactor(.75).setMetallicFactor(0); }
    else { const nt = m.getNormalTexture(); if (nt && nt.getMimeType() !== 'image/webp') nt.setImage(await sharp(nt.getImage()).resize(S.tex, S.tex).webp({ quality: HD ? 90 : 80, effort: 6 }).toBuffer()).setMimeType('image/webp').setURI(''); const mr = m.getMetallicRoughnessTexture(); if (mr && mr.getMimeType() !== 'image/webp') mr.setImage(await sharp(mr.getImage()).resize(S.tex / 2, S.tex / 2).webp({ quality: 75, effort: 6 }).toBuffer()).setMimeType('image/webp').setURI(''); }
  }
  await src.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeTexcoord: 12, quantizeNormal: 8 }));
  if (HD) { const web = await io.read(`${ROOT}/public/assets/world/models/${id}.glb`), cut = r => r.listMaterials().filter(m => m.getAlphaMode() === 'MASK').length; if (cut(web.getRoot()) !== cut(root)) throw new Error(`${id}: the leaf cut-outs are missing, run fetch.py again`); }
  await io.write(`${OUT}/${id}.glb`, src);
  console.log(id, (fs.statSync(`${OUT}/${id}.glb`).size / 1024 | 0) + 'KB', root.listMeshes().map(m => m.getName() + ':' + m.listPrimitives().reduce((s, p) => s + tri(p), 0)).join(' '));
}
