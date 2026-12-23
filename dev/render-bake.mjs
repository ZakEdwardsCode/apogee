// Bakes the satellite ground maps in public/assets/render/. Run once: node dev/render-bake.mjs
// Source imagery is US Government work in the public domain (NASA GIBS / USGS Astrogeology).
import sharp from 'sharp';
import fs from 'node:fs';
const cache = '.asset-cache/render/', out = 'public/assets/render/';
fs.mkdirSync(cache, { recursive: true }); fs.mkdirSync(out, { recursive: true });
const gibs = (layer, b, w, h, t = '') => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&STYLES=&SRS=EPSG:4326&FORMAT=image/jpeg&LAYERS=${layer}&BBOX=${b.join(',')}&WIDTH=${w}&HEIGHT=${h}${t}`;
const usgs = (map, layer) => (b, w, h) => `https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/${map}&SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&STYLES=&SRS=EPSG:4326&FORMAT=image/jpeg&LAYERS=${layer}&BBOX=${b.join(',')}&WIDTH=${w}&HEIGHT=${h}`;
async function get(name, url) {
  const f = cache + name;
  if (!fs.existsSync(f)) {
    const r = await fetch(url); const b = Buffer.from(await r.arrayBuffer());
    if (!r.ok || !String(r.headers.get('content-type')).startsWith('image')) throw new Error(name + ' ' + r.status + ' ' + b.toString().slice(0, 300));
    fs.writeFileSync(f, b);
  }
  return sharp(f, { limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
}
const D = Math.PI / 180;
const SITES = {
  coast: { lat: 23.85, lon: -76.25, R: 6371e3, src: (b, w, h) => gibs('BlueMarble_NextGeneration', b, w, h) },
  desert: { lat: 37.12, lon: -110.35, R: 6371e3, src: (b, w, h) => gibs('BlueMarble_ShadedRelief', b, w, h) },
  alpine: { lat: 46.02, lon: 7.75, R: 6371e3, src: (b, w, h) => gibs('BlueMarble_ShadedRelief', b, w, h) },
  mars: { lat: 19.1, lon: -33.2, R: 3389.5e3, src: usgs('mars/mars_simp_cyl.map', 'MDIM21_color') },
  moon: { lat: 0.67, lon: 23.47, R: 1737.4e3, src: usgs('earth/moon_simp_cyl.map', 'LROC_WAC') },
};
async function bake(id, s, half, size, tag) {
  // source box in degrees, a bit larger than needed
  const dLat = Math.min(60, half / s.R / D * 1.04);
  const la0 = Math.max(-89, s.lat - dLat), la1 = Math.min(89, s.lat + dLat);
  const maxAbs = Math.min(84, Math.max(Math.abs(la0), Math.abs(la1)));
  const dLon = Math.min(110, half * 1.42 / s.R / D / Math.max(0.35, Math.cos(maxAbs * D)));
  let lo0 = s.lon - dLon, lo1 = s.lon + dLon;
  const b = [Math.max(-180, lo0), la0, Math.min(180, lo1), la1];
  const h = Math.min(2048, size), w = Math.min(4096, Math.round(h * (b[2] - b[0]) / (b[3] - b[1])));
  const { data, info } = await get(`${id}_${tag}.jpg`, s.src(b, w, h));
  const px = Buffer.alloc(size * size * 4), c = [0, 0, 0];
  const la = s.lat * D;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    // azimuthal equidistant around the site: +x east, row 0 = north
    const x = ((i + 0.5) / size * 2 - 1) * half, y = (1 - (j + 0.5) / size * 2) * half;
    const rho = Math.hypot(x, y) || 1e-6, a = rho / s.R;
    const lat = Math.asin(Math.cos(a) * Math.sin(la) + y * Math.sin(a) * Math.cos(la) / rho);
    const lon = s.lon * D + Math.atan2(x * Math.sin(a), rho * Math.cos(la) * Math.cos(a) - y * Math.sin(la) * Math.sin(a));
    const u = Math.min(info.width - 1.001, Math.max(0, (lon / D - b[0]) / (b[2] - b[0]) * info.width - 0.5));
    const v = Math.min(info.height - 1.001, Math.max(0, (b[3] - lat / D) / (b[3] - b[1]) * info.height - 0.5));
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
    for (let k = 0; k < 3; k++) {
      const p = (yy, xx) => data[(yy * info.width + xx) * info.channels + k];
      c[k] = (p(y0, x0) * (1 - fx) + p(y0, x0 + 1) * fx) * (1 - fy) + (p(y0 + 1, x0) * (1 - fx) + p(y0 + 1, x0 + 1) * fx) * fy;
    }
    const o = (j * size + i) * 4;
    let water = 0;
    if (s.R === 6371e3) {
      const t = Math.min(1, Math.max(0, (c[2] - c[0] - 5) / 9)); water = t * t * (3 - 2 * t);
      if (id === 'alpine' && (c[0] + c[1] + c[2]) > 170) water = 0;
      if (id === 'desert' && (c[0] + c[1] + c[2]) > 130) water = 0;
    }
    px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255 - water * 200; // alpha never 0 so rgb survives
  }
  await sharp(px, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 84, alphaQuality: 80, exact: true }).toFile(`${out}${id}_${tag}.webp`);
  console.log(id, tag, fs.statSync(`${out}${id}_${tag}.webp`).size >> 10, 'kB');
}
for (const [id, s] of Object.entries(SITES)) {
  await bake(id, s, 200e3, 1024, 'near').catch(e => console.log(id, 'near', e.message));
  await bake(id, s, id === 'moon' ? 1200e3 : 1800e3, 2048, 'far').catch(e => console.log(id, 'far', e.message));
}
const e = await get('earth_globe.jpg', gibs('VIIRS_SNPP_CorrectedReflectance_TrueColor', [-180, -90, 180, 90], 2048, 1024, '&TIME=2023-04-10'));
await sharp(e.data, { raw: { width: 2048, height: 1024, channels: 3 } }).webp({ quality: 84 }).toFile(out + 'earth_globe.webp');
