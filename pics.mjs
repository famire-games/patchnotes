// 그림으로만 올리는 공지(림버스 정기 업데이트 · 연운 버전 개요)의 글을 읽음 (update.mjs 가 씀)
//   스팀 그림 → 아주 긴 그림은 위에서부터 잘라서 → Gemini 가 적힌 그대로 옮겨 적음 → 그 글을 본문으로 요약
import { execSync } from 'node:child_process';
import { gemini } from './summ.mjs';
export const picsOf = s => [...new Set([...String(s).matchAll(/\{STEAM_CLAN_IMAGE\}(\/[^\s"'\]\[]+\.(?:png|jpe?g|webp))/gi)].map(m => 'https://clan.akamai.steamstatic.com/images' + m[1]))];
// 같은 공지의 한국어판(스팀 상점이 쓰는 공지 목록에서 올린 시각이 같은 것) → { headline, body } 또는 null. 한국어 이름을 공식 그대로 쓰려고
const KO = {};
export async function koreanOf(appid, date) {
  KO[appid] ??= fetch(`https://store.steampowered.com/events/ajaxgetpartnereventspageable/?clan_accountid=0&appid=${appid}&offset=0&count=100&l=koreana&origin=https:%2F%2Fstore.steampowered.com`, { signal: AbortSignal.timeout(30000) }).then(r => r.json()).then(j => j.events || []).catch(e => { console.error('  한국어판 목록 실패', e.message); return []; });
  const near = b => Math.abs(b.posttime - date);
  return (await KO[appid]).map(e => e.announcement_body).filter(b => b?.language === 4 && near(b) < 120).sort((a, b) => near(a) - near(b))[0] || null;
}
// 그림 크기 [가로, 세로] (PNG · JPEG 머리 부분만 읽음)
function sizeOf(b) {
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; b[0] === 0xff && i < b.length - 9;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); }
  return [0, 0];
}
// 긴 그림을 자를 때만 sharp 를 받아 씀 (평소 실행은 아무것도 설치하지 않음)
let sharp;
async function cutter() {
  if (!sharp) try { sharp = (await import('sharp')).default; } catch { execSync('npm i --no-save --no-audit --no-fund --ignore-scripts sharp@0.34.4', { cwd: import.meta.dirname, stdio: 'ignore', timeout: 90000 }); sharp = (await import('sharp')).default; }
  return sharp;
}
const TALL = 2600, STEP = 1700, LAP = 70;   // 이보다 길면 1,700px 씩, 줄이 반으로 잘리지 않게 70px 겹쳐서
export async function readPics(urls) {
  const parts = [];
  for (const u of urls.slice(0, 20)) {
    const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('그림 ' + r.status);
    const b = Buffer.from(await r.arrayBuffer()), [w, h] = sizeOf(b), type = b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : 'image/webp';
    if (h <= TALL) { parts.push({ mimeType: type, data: b.toString('base64') }); continue; }
    const S = await cutter();
    for (let y = 0; y < h; y += STEP) { if (y && h - y <= LAP) break; parts.push({ mimeType: 'image/jpeg', data: (await S(b).extract({ left: 0, top: y, width: w, height: Math.min(STEP + LAP, h - y) }).jpeg({ quality: 85 }).toBuffer()).toString('base64') }); }
  }
  if (parts.length > 45) throw new Error('그림이 너무 많음 ' + parts.length);
  const out = [];
  for (let k = 0; k < parts.length; k += 6) {
    const images = parts.slice(k, k + 6);
    const r = await gemini(`These ${images.length} images are consecutive pages of an official game update notice. For each image, write out the notice text exactly as written, line by line in reading order, in its original language.
Copy every number, date, time, name and symbol exactly. Do not translate, summarize, explain or add anything. Leave out logos and the small interface text inside game screenshots. Two consecutive images may overlap by a line or two: write such lines only once.
Answer with JSON only: {"pages":["text of image 1", "text of image 2"]} with exactly ${images.length} strings (use "" for an image without notice text).`, undefined, { images, schema: { type: 'OBJECT', properties: { pages: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['pages'] } });
    if (!Array.isArray(r.pages) || !r.pages.some(p => p.trim())) throw new Error('글을 읽지 못함');
    out.push(...r.pages);
  }
  return out.map(p => p.trim()).filter(Boolean).join('\n');
}
