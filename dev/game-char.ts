import * as THREE from 'three';
import '@fontsource-variable/rubik';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Character, type Emote, type MoveState } from '@/game/character/Character';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(innerWidth, innerHeight); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.8; document.body.append(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color('#9fd0f5');
s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.7;
const l = new THREE.DirectionalLight(0xfff3dd, 3.4); l.position.set(4, 7, 6); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); l.shadow.normalBias = 0.01; s.add(l);
const slope = (x: number, z: number): number => (x > 3 ? (x - 3) * 0.35 : 0) + (z < -4 ? 0 : 0);
const fg = new THREE.PlaneGeometry(40, 40, 160, 160).rotateX(-Math.PI / 2); { const p = fg.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, slope(p.getX(i), p.getZ(i))); fg.computeVertexNormals(); }
const f = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: '#7da04a', roughness: 1 })); f.receiveShadow = true; s.add(f);
const c = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.1, 100);
const mv = (speed = 0, o: Partial<MoveState> = {}): MoveState => ({ speed, yawRate: 0, grounded: true, vy: 0, jumpSpeed: 4, gravity: 9.81, groundAt: slope, ...o });
const tube = (len: number, rad: number): THREE.Object3D => { const g = new THREE.Group(), m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 1 }), o = new THREE.MeshPhysicalMaterial({ color: '#ff5a1f', roughness: 0.3, clearcoat: 1 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len * 0.8, 32), m); b.position.y = len * 0.4; const n = new THREE.Mesh(new THREE.ConeGeometry(rad, len * 0.2, 32), o); n.position.y = len * 0.9; g.add(b, n);
  for (let i = 0; i < 4; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(rad * 2, len * 0.12, 0.005), o); k.position.set(Math.cos(i * Math.PI / 2) * rad * 2, len * 0.06, Math.sin(i * Math.PI / 2) * rad * 2); k.rotation.y = -i * Math.PI / 2; g.add(k); } g.traverse((q) => { q.castShadow = true; }); return g; };
const make = async (x: number, z: number, ry: number, m: MoveState, o: { emote?: Emote; t?: number; carry?: [number, number, number]; look?: THREE.Vector3 } = {}): Promise<Character> => {
  const ch = await Character.load(); ch.group.position.set(x, slope(x, z), z); ch.group.rotation.y = ry; s.add(ch.group);
  if (o.carry) ch.setCarry({ object: tube(o.carry[0], o.carry[1]), balance: o.carry[0] * 0.45, length: o.carry[0], radius: o.carry[1], mass: o.carry[2] });
  if (o.look) ch.lookAt(o.look); ch.settle(m, 37); if (o.emote) { ch.play(o.emote); for (let i = 0; i < (o.t ?? 0.9) * 30; i++) ch.update(1 / 30, m); } return ch; };
const row = new URLSearchParams(location.search).get('row') ?? 'carry'; let info: unknown = null;
if (row === 'carry') { await make(-2.6, 0, 0.5, mv(1.2), { carry: [1.8, 0.05, 3] }); await make(-0.6, 0, Math.PI + 0.5, mv(0), { carry: [2.6, 0.075, 12] }); await make(1.6, 0, 0.6, mv(1), { carry: [4, 0.2, 40] }); info = await make(4.2, 0, 0.4, mv(0)); }
else if (row === 'walk') { // ?row=walk: call __walk(speed, turn, dt) once a frame; the camera keeps beside it
  const ch = await make(-8, 0, Math.PI / 2, mv(0)); let on = 0; (window as unknown as Record<string, unknown>).__walk = (v: number, turn: number, dt: number, ahead = false): void => { on += (v - on) * (1 - Math.exp(-7 * dt)); const g = ch.group, h = (g.rotation.y += turn * dt); g.position.x += Math.sin(h) * on * dt; g.position.z += Math.cos(h) * on * dt; ch.update(dt, mv(on, { yawRate: turn, groundAt: () => 0 })); const k = ahead ? 0.3 : 1.5; c.position.set(g.position.x + Math.sin(h + k) * 5, 1.1, g.position.z + Math.cos(h + k) * 5); c.lookAt(g.position.x, 0.72, g.position.z); r.render(s, c); }; }
else { await make(-2.6, 0, 0.2, mv(0), { emote: 'facepalm' }); await make(-1, 0, 0.6, mv(3)); await make(0.6, 0, 0.3, mv(0, { grounded: false, vy: 1 })); await make(2, 0, 0, mv(0), { emote: 'thumbsUp' }); info = await make(3.8, 0, -0.5, mv(0), { look: new THREE.Vector3(3, 30, 9) }); }
const w = window as unknown as Record<string, unknown>;
w.__cam = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 28): void => { c.fov = fov; c.updateProjectionMatrix(); c.position.set(x, y, z); c.lookAt(tx, ty, tz); r.render(s, c); };
(w.__cam as (...a: number[]) => void)(0.6, 1.6, 8.5, 0.6, 1, 0); void info; w.__ready = 1;
