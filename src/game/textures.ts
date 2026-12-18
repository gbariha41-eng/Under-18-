import * as THREE from 'three';

export interface ProceduralTexturePack {
  asphalt: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  buildingFacade: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  hazardBarrel: THREE.CanvasTexture;
  brushedMetal: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  tacticalFabric: THREE.CanvasTexture;
  skinDetail: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Asphalt Road Texture
  const [asphC, asphCtx] = makeCanvas(256, 256);
  asphCtx.fillStyle = '#242830';
  asphCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 30 + Math.floor(Math.random() * 28);
    asphCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    asphCtx.fillRect(x, y, 2, 2);
  }
  asphCtx.fillStyle = '#d9b44a';
  asphCtx.fillRect(124, 0, 8, 256);
  asphCtx.fillStyle = '#cbd5e1';
  asphCtx.fillRect(10, 0, 5, 256);
  asphCtx.fillRect(241, 0, 5, 256);
  const asphalt = finalizeTexture(asphC, aniso, true, 1, 1);

  // 2. Grass / Meadow Texture
  const [grC, grCtx] = makeCanvas(256, 256);
  grCtx.fillStyle = '#3e5c34';
  grCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const g = 70 + Math.floor(Math.random() * 48);
    grCtx.fillStyle = `rgb(${Math.floor(g * 0.6)},${g},${Math.floor(g * 0.5)})`;
    grCtx.fillRect(x, y, 2, 4);
  }
  const grass = finalizeTexture(grC, aniso, true, 40, 40);

  // 3. Desert Sand Texture
  const [sdC, sdCtx] = makeCanvas(256, 256);
  sdCtx.fillStyle = '#bfa074';
  sdCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    sdCtx.fillStyle = `rgba(140, 105, 62, ${0.08 + 0.05 * Math.sin(y * 0.15)})`;
    sdCtx.fillRect(0, y, 256, 4);
  }
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    sdCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,235,200,0.16)' : 'rgba(95,70,40,0.15)';
    sdCtx.fillRect(x, y, 2, 2);
  }
  const sand = finalizeTexture(sdC, aniso, true, 24, 24);

  // 4. Concrete / Military Pad
  const [coC, coCtx] = makeCanvas(256, 256);
  coCtx.fillStyle = '#646b75';
  coCtx.fillRect(0, 0, 256, 256);
  coCtx.strokeStyle = 'rgba(20, 24, 30, 0.25)';
  coCtx.lineWidth = 2;
  for (let k = 0; k <= 256; k += 64) {
    coCtx.beginPath();
    coCtx.moveTo(k, 0);
    coCtx.lineTo(k, 256);
    coCtx.stroke();
    coCtx.beginPath();
    coCtx.moveTo(0, k);
    coCtx.lineTo(256, k);
    coCtx.stroke();
  }
  for (let i = 0; i < 1800; i++) {
    const v = 88 + Math.floor(Math.random() * 35);
    coCtx.fillStyle = `rgba(${v},${v},${v},0.3)`;
    coCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const concrete = finalizeTexture(coC, aniso, true, 6, 6);

  // 5. Skyscraper Facade Windows
  const [fcC, fcCtx] = makeCanvas(256, 512);
  fcCtx.fillStyle = '#252c38';
  fcCtx.fillRect(0, 0, 256, 512);
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 8; col++) {
      const lit = Math.random() > 0.35;
      fcCtx.fillStyle = lit
        ? Math.random() > 0.65
          ? '#a5d8ff'
          : '#fde68a'
        : '#171d27';
      fcCtx.fillRect(10 + col * 30, 10 + row * 31, 20, 20);
      fcCtx.strokeStyle = '#3b4659';
      fcCtx.lineWidth = 1;
      fcCtx.strokeRect(10 + col * 30, 10 + row * 31, 20, 20);
    }
  }
  const buildingFacade = finalizeTexture(fcC, aniso, true, 1, 2);

  // 6. Wood Supply Crate
  const [wdC, wdCtx] = makeCanvas(128, 128);
  wdCtx.fillStyle = '#7c5836';
  wdCtx.fillRect(0, 0, 128, 128);
  wdCtx.strokeStyle = '#47301b';
  wdCtx.lineWidth = 8;
  wdCtx.strokeRect(4, 4, 120, 120);
  wdCtx.beginPath();
  wdCtx.moveTo(8, 8);
  wdCtx.lineTo(120, 120);
  wdCtx.moveTo(120, 8);
  wdCtx.lineTo(8, 120);
  wdCtx.stroke();
  wdCtx.strokeStyle = '#5a3d22';
  wdCtx.lineWidth = 2;
  for (let y = 16; y < 120; y += 16) {
    wdCtx.beginPath();
    wdCtx.moveTo(8, y);
    wdCtx.lineTo(120, y);
    wdCtx.stroke();
  }
  const woodCrate = finalizeTexture(wdC, aniso, true, 1, 1);

  // 7. Explosive Hazard Barrel
  const [hbC, hbCtx] = makeCanvas(128, 128);
  hbCtx.fillStyle = '#b91c1c';
  hbCtx.fillRect(0, 0, 128, 128);
  hbCtx.fillStyle = '#facc15';
  hbCtx.fillRect(0, 46, 128, 28);
  hbCtx.fillStyle = '#18181b';
  for (let x = -20; x < 140; x += 24) {
    hbCtx.beginPath();
    hbCtx.moveTo(x, 46);
    hbCtx.lineTo(x + 12, 46);
    hbCtx.lineTo(x + 2, 74);
    hbCtx.lineTo(x - 10, 74);
    hbCtx.closePath();
    hbCtx.fill();
  }
  const hazardBarrel = finalizeTexture(hbC, aniso, true, 1, 1);

  // 8. Brushed Tactical Metal
  const [bmC, bmCtx] = makeCanvas(128, 128);
  bmCtx.fillStyle = '#333944';
  bmCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const shade = 45 + Math.floor(Math.random() * 20);
    bmCtx.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
    bmCtx.fillRect(0, y, 128, 1);
  }
  const brushedMetal = finalizeTexture(bmC, aniso, true, 1, 1);

  // 9. Water Ripples Normal-like Map (linear space)
  const [wtC, wtCtx] = makeCanvas(256, 256);
  wtCtx.fillStyle = 'rgb(128,128,255)';
  wtCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 8 + Math.random() * 18;
    const g = wtCtx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(155,155,255,0.45)');
    g.addColorStop(0.5, 'rgba(105,105,255,0.25)');
    g.addColorStop(1, 'rgba(128,128,255,0)');
    wtCtx.fillStyle = g;
    wtCtx.beginPath();
    wtCtx.arc(x, y, r, 0, Math.PI * 2);
    wtCtx.fill();
  }
  const waterNormal = finalizeTexture(wtC, aniso, false, 16, 16);

  // 10. Radial Contact Shadow
  const [csC, csCtx] = makeCanvas(128, 128);
  const grad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(csC, 1, true, 1, 1);

  // 11. Tactical Ripstop Fabric Weave
  const [tfC, tfCtx] = makeCanvas(128, 128);
  tfCtx.fillStyle = '#d4d4d8';
  tfCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    tfCtx.fillStyle = y % 8 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)';
    tfCtx.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 4) {
    tfCtx.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
    tfCtx.fillRect(x, 0, 2, 128);
  }
  for (let i = 0; i < 600; i++) {
    tfCtx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    tfCtx.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
  }
  const tacticalFabric = finalizeTexture(tfC, aniso, true, 4, 4);

  // 12. Subtle Organic Skin Tone Texture
  const [skC, skCtx] = makeCanvas(128, 128);
  skCtx.fillStyle = '#f8f0eb';
  skCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1200; i++) {
    skCtx.fillStyle = Math.random() > 0.5 ? 'rgba(180,110,90,0.04)' : 'rgba(255,245,235,0.05)';
    skCtx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const skinDetail = finalizeTexture(skC, aniso, true, 2, 2);

  return {
    asphalt,
    grass,
    sand,
    concrete,
    buildingFacade,
    woodCrate,
    hazardBarrel,
    brushedMetal,
    waterNormal,
    contactShadow,
    tacticalFabric,
    skinDetail,
    dispose: () => {
      asphalt.dispose();
      grass.dispose();
      sand.dispose();
      concrete.dispose();
      buildingFacade.dispose();
      woodCrate.dispose();
      hazardBarrel.dispose();
      brushedMetal.dispose();
      waterNormal.dispose();
      contactShadow.dispose();
      tacticalFabric.dispose();
      skinDetail.dispose();
    },
  };
}
