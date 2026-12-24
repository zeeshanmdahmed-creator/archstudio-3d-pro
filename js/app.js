
    import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { TransformControls } from 'three/addons/controls/TransformControls.js';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

    // =========================================================================
    // 1. PROCEDURAL PBR TEXTURES: 8 FLOOR FINISHES + 10 WALL FINISHES + FURNITURE
    // =========================================================================
    const TEXTURES = {};
    function createCanvasTex(size, drawFn, rx = 1, ry = 1, isColor = true) {
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      drawFn(c.getContext('2d'), size);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    }

    function initTextures() {
      // Furniture Woods & Fabrics
      TEXTURES.oak = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#c9a679'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 160; i++) { g.fillStyle = i % 2 ? 'rgba(110,72,34,0.12)' : 'rgba(245,220,185,0.12)'; g.fillRect(0, Math.random() * s, s, 2); }
      }, 2, 2);
      TEXTURES.walnut = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#5c3c24'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 160; i++) { g.fillStyle = i % 2 ? 'rgba(25,12,5,0.18)' : 'rgba(120,80,50,0.12)'; g.fillRect(0, Math.random() * s, s, 2); }
      }, 2, 2);
      TEXTURES.boucle = createCanvasTex(256, (g, s) => {
        g.fillStyle = '#e8e2d8'; g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 4) for (let x = 0; x < s; x += 4) { const v = 216 + Math.floor(Math.random() * 28); g.fillStyle = `rgb(${v},${v-4},${v-10})`; g.fillRect(x, y, 3, 3); }
      }, 6, 6);
      TEXTURES.boucleBump = createCanvasTex(256, (g, s) => {
        g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 4) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, y, s, 1); }
        for (let x = 0; x < s; x += 4) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, 0, 1, s); }
      }, 6, 6, false);
      TEXTURES.marble = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#f5f6f7'; g.fillRect(0, 0, s, s);
        for (let v = 0; v < 16; v++) {
          g.beginPath(); let x = Math.random() * s, y = 0; g.moveTo(x, y);
          g.strokeStyle = `rgba(148,156,168,${0.1 + Math.random() * 0.16})`; g.lineWidth = 1 + Math.random() * 4;
          while (y < s) { x += (Math.random() - 0.46) * 44; y += 28; g.lineTo(x, y); }
          g.stroke();
        }
      }, 0.45, 0.45);
      TEXTURES.rug = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#e2dcd2'; g.fillRect(0, 0, s, s);
        g.strokeStyle = 'rgba(90,84,76,0.28)'; g.lineWidth = 4; g.strokeRect(24, 24, s - 48, s - 48);
        g.beginPath(); g.moveTo(24, s * 0.35); g.lineTo(s - 24, s * 0.35); g.moveTo(24, s * 0.65); g.lineTo(s - 24, s * 0.65); g.stroke();
      }, 1, 1);

      // 8 Floor PBR Textures (world-space UVs: 1 repeat = ~2m)
      TEXTURES.flOak = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#cfb28d'; g.fillRect(0, 0, s, s);
        const rows = 8, rh = s / rows;
        for (let r = 0; r < rows; r++) {
          g.fillStyle = ['#cfb28d', '#c6a781', '#d6bc9a', '#cca983'][r % 4];
          g.fillRect(0, r * rh, s, rh - 1);
          g.fillStyle = 'rgba(85,55,28,0.25)'; g.fillRect(0, r * rh + rh - 1, s, 1.5);
          g.fillRect(((r * 173) % (s - 60)) + 30, r * rh, 1.5, rh);
        }
      }, 0.5, 0.5);
      TEXTURES.flHerringbone = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#6c4d35'; g.fillRect(0, 0, s, s);
        g.strokeStyle = 'rgba(30,18,10,0.35)'; g.lineWidth = 2;
        const step = 64;
        for (let y = -s; y < s * 2; y += step) {
          for (let x = -s; x < s * 2; x += step) {
            g.fillStyle = ((x + y) / step) % 2 === 0 ? '#74543b' : '#5e412c';
            g.fillRect(x, y, step - 1, step / 2 - 1);
            g.strokeRect(x, y, step, step / 2);
          }
        }
      }, 0.55, 0.55);
      TEXTURES.flPorcelain = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#f1f5f9'; g.fillRect(0, 0, s, s);
        g.strokeStyle = '#cbd5e1'; g.lineWidth = 3;
        const n = 3; // 600x600mm tiles over ~1.8m
        for (let i = 0; i <= n; i++) { const p = (i / n) * s; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.moveTo(0, p); g.lineTo(s, p); g.stroke(); }
      }, 0.55, 0.55);
      TEXTURES.flSlate = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#3b434f'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 350; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)'; g.fillRect(Math.random() * s, Math.random() * s, 26, 16); }
        g.strokeStyle = '#1e242c'; g.lineWidth = 3;
        for (let i = 0; i <= 4; i++) { const p = (i / 4) * s; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.moveTo(0, p); g.lineTo(s, p); g.stroke(); }
      }, 0.5, 0.5);
      TEXTURES.flTerracotta = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#c88a65'; g.fillRect(0, 0, s, s);
        const n = 4, st = s / n;
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
          g.fillStyle = ['#c88a65', '#be7f5b', '#cf9370', '#c28460'][(r * 3 + c) % 4];
          g.fillRect(c * st + 2, r * st + 2, st - 4, st - 4);
        }
      }, 0.55, 0.55);
      TEXTURES.flMicrocement = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#b4b8bc'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 700; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(30,41,59,0.05)'; g.fillRect(Math.random() * s, Math.random() * s, 32, 32); }
      }, 0.35, 0.35);
      TEXTURES.flCarpet = createCanvasTex(256, (g, s) => {
        g.fillStyle = '#dfd7ca'; g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 3) for (let x = 0; x < s; x += 3) { const v = 208 + Math.floor(Math.random() * 24); g.fillStyle = `rgb(${v},${v-6},${v-14})`; g.fillRect(x, y, 2, 2); }
      }, 1.2, 1.2);

      // Special Wall Finishes
      TEXTURES.wallFluted = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#a87b4f'; g.fillRect(0, 0, s, s);
        for (let x = 0; x < s; x += 16) {
          g.fillStyle = 'rgba(40,22,8,0.34)'; g.fillRect(x, 0, 4, s);
          g.fillStyle = 'rgba(255,235,205,0.14)'; g.fillRect(x + 4, 0, 4, s);
        }
      }, 1.2, 1.0);
      TEXTURES.wallLinen = createCanvasTex(256, (g, s) => {
        g.fillStyle = '#ebe6dd'; g.fillRect(0, 0, s, s);
        g.strokeStyle = 'rgba(130,120,105,0.14)'; g.lineWidth = 1;
        for (let i = 0; i < s; i += 6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.moveTo(0, i); g.lineTo(s, i); g.stroke(); }
      }, 2, 2);
      TEXTURES.wallConcrete = createCanvasTex(512, (g, s) => {
        g.fillStyle = '#9ca3af'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 600; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'; g.fillRect(Math.random() * s, Math.random() * s, 28, 28); }
        g.strokeStyle = 'rgba(51,65,85,0.22)'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s / 2);
      }, 1, 1);
    }
    initTextures();

    // 8 PBR Floor Materials
    const FLOOR_FINISHES = [
      { id: 'oak',         name: 'Warm Oak Hardwood',    swatch: '#cfb28d', tint2d: 'rgba(207,178,141,0.32)', mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flOak, roughness: 0.58, metalness: 0.02 }) },
      { id: 'herringbone', name: 'Walnut Herringbone',   swatch: '#6c4d35', tint2d: 'rgba(108,77,53,0.24)',   mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flHerringbone, roughness: 0.52, metalness: 0.03 }) },
      { id: 'porcelain',   name: 'Vitrified Porcelain',  swatch: '#e2e8f0', tint2d: 'rgba(226,232,240,0.45)', mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flPorcelain, roughness: 0.16, metalness: 0.05 }) },
      { id: 'marble',      name: 'Carrara Marble',       swatch: '#f5f6f7', tint2d: 'rgba(241,245,249,0.55)', mat: new THREE.MeshStandardMaterial({ map: TEXTURES.marble, roughness: 0.14, metalness: 0.06 }) },
      { id: 'slate',       name: 'Charcoal Slate',       swatch: '#3b434f', tint2d: 'rgba(59,67,79,0.22)',    mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flSlate, roughness: 0.78, metalness: 0.02 }) },
      { id: 'terracotta',  name: 'Terracotta / Travertine', swatch: '#c88a65', tint2d: 'rgba(200,138,101,0.28)', mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flTerracotta, roughness: 0.68, metalness: 0.02 }) },
      { id: 'microcement', name: 'Polished Microcement', swatch: '#b4b8bc', tint2d: 'rgba(180,184,188,0.32)', mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flMicrocement, roughness: 0.36, metalness: 0.04 }) },
      { id: 'carpet',      name: 'Beige Woven Carpet',   swatch: '#dfd7ca', tint2d: 'rgba(223,215,202,0.40)', mat: new THREE.MeshStandardMaterial({ map: TEXTURES.flCarpet, bumpMap: TEXTURES.boucleBump, bumpScale: 0.008, roughness: 0.94 }) },
    ];

    // Wall Types
    const WALL_TYPES = {
      exterior: { name: 'Exterior Structural (230mm)', thickness: 0.23,  height: 3.0, fill2d: '#1e293b' },
      interior: { name: 'Interior Partition (115mm)',  thickness: 0.115, height: 3.0, fill2d: '#475569' },
      low:      { name: 'Low / Half Wall (1.2m)',      thickness: 0.115, height: 1.2, fill2d: '#64748b' },
    };

    // 10 Procedural PBR Wall Finishes
    const WALL_FINISHES = [
      { id: 'cream',       name: 'Warm Cream Plaster',    color: '#f5f2eb', roughness: 0.86 },
      { id: 'white',       name: 'Pure Matte White',      color: '#f8fafc', roughness: 0.85 },
      { id: 'greige',      name: 'Greige Stone',          color: '#d6d1c7', roughness: 0.86 },
      { id: 'sage',        name: 'Sage Mist',             color: '#9db0a0', roughness: 0.85 },
      { id: 'charcoal',    name: 'Charcoal Accent',       color: '#334155', roughness: 0.80 },
      { id: 'navy',        name: 'Deep Navy',             color: '#1e3a5f', roughness: 0.82 },
      { id: 'terracotta',  name: 'Terracotta Clay',       color: '#c26d53', roughness: 0.85 },
      { id: 'fluted-teak', name: 'Vertical Fluted Teak',  color: '#ffffff', roughness: 0.54, tex: 'wallFluted' },
      { id: 'linen',       name: 'Subtle Linen Wallpaper',color: '#ffffff', roughness: 0.90, tex: 'wallLinen' },
      { id: 'concrete',    name: 'Architectural Concrete',color: '#ffffff', roughness: 0.78, tex: 'wallConcrete' },
    ];

    const WALL_MAT_CACHE = new Map();
    function getWallMat(finishId) {
      if (WALL_MAT_CACHE.has(finishId)) return WALL_MAT_CACHE.get(finishId);
      const f = WALL_FINISHES.find(x => x.id === finishId) || WALL_FINISHES[0];
      const m = new THREE.MeshStandardMaterial({ color: f.color, roughness: f.roughness, metalness: 0.02 });
      if (f.tex && TEXTURES[f.tex]) m.map = TEXTURES[f.tex];
      WALL_MAT_CACHE.set(finishId, m);
      return m;
    }

    // Furniture Finish Presets
    const FINISH_PRESETS = [
      { id: 'boucle',   name: 'Cream Bouclé',   color: '#e8e2d8', roughness: 0.92, metalness: 0.0,  tex: 'boucle', bump: 'boucleBump' },
      { id: 'charcoal', name: 'Charcoal Velvet',color: '#34383e', roughness: 0.85, metalness: 0.04, tex: null,     bump: 'boucleBump' },
      { id: 'cognac',   name: 'Cognac Leather', color: '#9c5a32', roughness: 0.42, metalness: 0.06, tex: null,     bump: null },
      { id: 'sage',     name: 'Sage Linen',     color: '#7c8f7b', roughness: 0.88, metalness: 0.0,  tex: null,     bump: 'boucleBump' },
      { id: 'oak',      name: 'Natural Oak',    color: '#c9a679', roughness: 0.58, metalness: 0.02, tex: 'oak',    bump: null },
      { id: 'walnut',   name: 'Deep Walnut',    color: '#5c3c24', roughness: 0.52, metalness: 0.04, tex: 'walnut', bump: null },
      { id: 'marble',   name: 'Carrara Marble', color: '#f4f5f6', roughness: 0.16, metalness: 0.05, tex: 'marble', bump: null },
      { id: 'black',    name: 'Matte Black',    color: '#1e1f22', roughness: 0.48, metalness: 0.25, tex: null,     bump: null },
      { id: 'brass',    name: 'Brushed Brass',  color: '#d4af5a', roughness: 0.28, metalness: 0.88, tex: null,     bump: null },
    ];

    function makeMaterialFromFinish(finishId, customColor = null) {
      const p = FINISH_PRESETS.find(f => f.id === finishId) || FINISH_PRESETS[0];
      const mat = new THREE.MeshStandardMaterial({ color: customColor || p.color, roughness: p.roughness, metalness: p.metalness });
      if (!customColor && p.tex && TEXTURES[p.tex]) { mat.map = TEXTURES[p.tex]; mat.color.set('#ffffff'); }
      if (p.bump && TEXTURES[p.bump]) { mat.bumpMap = TEXTURES[p.bump]; mat.bumpScale = 0.008; }
      return mat;
    }

    const MATS = {
      brass:   new THREE.MeshStandardMaterial({ color: 0xd4af5a, roughness: 0.25, metalness: 0.88 }),
      chrome:  new THREE.MeshStandardMaterial({ color: 0xe4e8ee, roughness: 0.12, metalness: 0.94 }),
      metalDk: new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.42, metalness: 0.72 }),
      oak:     new THREE.MeshStandardMaterial({ map: TEXTURES.oak, roughness: 0.58, metalness: 0.02 }),
      walnut:  new THREE.MeshStandardMaterial({ map: TEXTURES.walnut, roughness: 0.5, metalness: 0.04 }),
      marble:  new THREE.MeshStandardMaterial({ map: TEXTURES.marble, roughness: 0.16, metalness: 0.05 }),
      ceramic: new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.18, metalness: 0.05 }),
      whiteFab:new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.9, bumpMap: TEXTURES.boucleBump, bumpScale: 0.006 }),
      glass:   new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.34, roughness: 0.05, metalness: 0.1 }),
      mirror:  new THREE.MeshStandardMaterial({ color: 0xeef4fa, roughness: 0.04, metalness: 0.96 }),
      leaf:    new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.55, side: THREE.DoubleSide }),
      screenOff: new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.08, metalness: 0.5 }),
      screenOn:  new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x3b82f6, emissiveIntensity: 0.5 }),
      baseboard: new THREE.MeshStandardMaterial({ color: 0xe7e5e0, roughness: 0.65 }),
      wallCap:   new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 }),
      doorWood:  new THREE.MeshStandardMaterial({ map: TEXTURES.oak, color: 0xd9c2a3, roughness: 0.55 }),
    };

    // Populate Wall Finish Dropdowns
    ['prop-wall-finish-a', 'prop-wall-finish-b'].forEach(id => {
      const sel = document.getElementById(id);
      WALL_FINISHES.forEach(f => {
        const opt = document.createElement('option'); opt.value = f.id; opt.textContent = f.name; sel.appendChild(opt);
      });
    });

    // =========================================================================
    // 2. 22 HIGH-RES PROCEDURAL 3D FURNITURE CATALOG (WITH STACKABLE & SUPPORT FLAGS)
    // =========================================================================
    const CATEGORIES = ['All', 'Living', 'Bedroom', 'Dining', 'Office', 'Bath & Kitchen', 'Lighting & Decor', 'Custom GLB'];
    const CATALOG = [
      { type: 'sectional-sofa', name: 'Sectional Sofa',           category: 'Living',           width: 2.75, depth: 1.75, height: 0.84, defaultFinish: 'boucle',   support: false },
      { type: 'accent-armchair',name: 'Accent Armchair',          category: 'Living',           width: 0.86, depth: 0.88, height: 0.84, defaultFinish: 'cognac',   support: false },
      { type: 'coffee-table',   name: 'Coffee Table',             category: 'Living',           width: 1.25, depth: 0.72, height: 0.42, defaultFinish: 'marble',   support: true, topY: 0.42 },
      { type: 'media-console',  name: 'Media Console + TV',       category: 'Living',           width: 2.0,  depth: 0.46, height: 1.48, defaultFinish: 'oak',      support: true, topY: 0.58 },
      { type: 'bookshelf',      name: 'Bookshelf',                category: 'Living',           width: 1.35, depth: 0.38, height: 2.05, defaultFinish: 'oak',      support: false },
      { type: 'sofa-rug',       name: 'Sofa Rug',                 category: 'Living',           width: 2.8,  depth: 2.0,  height: 0.02, defaultFinish: 'boucle',   isRug: true },
      { type: 'queen-bed',      name: 'Queen Bed',                category: 'Bedroom',          width: 1.75, depth: 2.15, height: 1.15, defaultFinish: 'boucle',   support: true, topY: 0.55 },
      { type: 'nightstand',     name: 'Nightstand',               category: 'Bedroom',          width: 0.56, depth: 0.44, height: 0.56, defaultFinish: 'oak',      support: true, topY: 0.56 },
      { type: 'wardrobe',       name: 'Wardrobe',                 category: 'Bedroom',          width: 1.8,  depth: 0.62, height: 2.2,  defaultFinish: 'oak',      support: false },
      { type: 'vanity-desk',    name: 'Vanity Desk',              category: 'Bedroom',          width: 1.2,  depth: 0.48, height: 1.45, defaultFinish: 'walnut',   support: true, topY: 0.76 },
      { type: 'dining-table',   name: 'Dining Table (6-Seat)',    category: 'Dining',           width: 1.95, depth: 0.98, height: 0.76, defaultFinish: 'oak',      support: true, topY: 0.76 },
      { type: 'dining-chair',   name: 'Dining Chair',             category: 'Dining',           width: 0.48, depth: 0.50, height: 0.84, defaultFinish: 'boucle',   support: false },
      { type: 'kitchen-island', name: 'Kitchen Counter / Island', category: 'Bath & Kitchen',   width: 2.1,  depth: 0.95, height: 0.92, defaultFinish: 'marble',   support: true, topY: 0.92 },
      { type: 'fridge',         name: 'Double-Door Fridge',       category: 'Bath & Kitchen',   width: 0.92, depth: 0.76, height: 1.85, defaultFinish: 'black',    support: false },
      { type: 'bathtub',        name: 'Sculptural Bathtub',       category: 'Bath & Kitchen',   width: 1.72, depth: 0.82, height: 0.62, defaultFinish: 'marble',   support: false },
      { type: 'bath-vanity',    name: 'Bath Vanity + Mirror',     category: 'Bath & Kitchen',   width: 1.2,  depth: 0.52, height: 1.92, defaultFinish: 'walnut',   support: true, topY: 0.89 },
      { type: 'executive-desk', name: 'Executive Desk',           category: 'Office',           width: 1.6,  depth: 0.78, height: 0.76, defaultFinish: 'walnut',   support: true, topY: 0.76 },
      { type: 'office-chair',   name: 'Ergonomic Office Chair',   category: 'Office',           width: 0.64, depth: 0.64, height: 1.04, defaultFinish: 'charcoal', support: false },
      { type: 'floor-lamp',     name: 'Arched Floor Lamp',        category: 'Lighting & Decor', width: 0.85, depth: 0.42, height: 2.0,  defaultFinish: 'brass',    support: false },
      { type: 'table-lamp',     name: 'Table Lamp',               category: 'Lighting & Decor', width: 0.30, depth: 0.30, height: 0.46, defaultFinish: 'brass',    stackable: true },
      { type: 'monstera-plant', name: 'Monstera Potted Plant',    category: 'Lighting & Decor', width: 0.52, depth: 0.52, height: 0.95, defaultFinish: 'ceramic',  stackable: true },
      { type: 'wall-art',       name: 'Wall Art Frame',           category: 'Lighting & Decor', width: 1.15, depth: 0.06, height: 0.82, defaultFinish: 'brass',    stackable: true, wallMount: true },
    ];

    const CUSTOM_GLB_MODELS = new Map();
    const THUMBNAIL_CACHE = new Map();

    // =========================================================================
    // 3. PROCEDURAL 3D FURNITURE GEOMETRY BUILDER
    // =========================================================================
    function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.castShadow = cast; m.receiveShadow = true;
      parent.add(m); return m;
    }
    function addRoundedBox(parent, w, h, d, r, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) {
      const geo = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w * 0.4, h * 0.4, d * 0.4));
      return addMesh(parent, geo, mat, x, y, z, rx, ry, rz, cast);
    }

    function buildProceduralModel(type, finishId, customColor, isNight = false) {
      const root = new THREE.Group();
      if (CUSTOM_GLB_MODELS.has(type)) {
        const clone = CUSTOM_GLB_MODELS.get(type).scene.clone(true);
        if (customColor) clone.traverse(c => { if (c.isMesh && c.material) { c.material = c.material.clone(); c.material.color.set(customColor); } });
        root.add(clone); return root;
      }
      const mainMat = makeMaterialFromFinish(finishId, customColor);
      const p1 = new THREE.MeshStandardMaterial({ color: 0xc98a5b, roughness: 0.85 });
      const p2 = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
      const glow = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xffc870, emissiveIntensity: isNight ? 2.8 : 0.25, roughness: 0.2 });

      switch (type) {
        case 'sectional-sofa':
          addRoundedBox(root, 2.72, 0.06, 0.94, 0.015, MATS.walnut, 0, 0.13, -0.4);
          addRoundedBox(root, 0.96, 0.06, 0.84, 0.015, MATS.walnut, -0.88, 0.13, 0.44);
          for (const [lx, lz] of [[-1.28,-0.8],[1.28,-0.8],[1.28,0],[-1.28,0.8],[-0.46,0.8]]) addMesh(root, new THREE.CylinderGeometry(0.025,0.015,0.11,10), MATS.walnut, lx, 0.055, lz);
          for (const sx of [-0.87, 0, 0.87]) addRoundedBox(root, 0.86, 0.22, 0.84, 0.06, mainMat, sx, 0.27, -0.38);
          addRoundedBox(root, 0.92, 0.22, 0.86, 0.06, mainMat, -0.88, 0.27, 0.44);
          addRoundedBox(root, 2.74, 0.56, 0.18, 0.04, mainMat, 0, 0.44, -0.78);
          for (const bx of [-0.86, 0, 0.86]) addRoundedBox(root, 0.83, 0.36, 0.18, 0.07, mainMat, bx, 0.56, -0.62, -0.14);
          addRoundedBox(root, 0.18, 0.46, 0.94, 0.05, mainMat, 1.28, 0.39, -0.4);
          addRoundedBox(root, 0.18, 0.46, 0.94, 0.05, mainMat, -1.28, 0.39, -0.4);
          addRoundedBox(root, 0.36, 0.32, 0.11, 0.05, p1, -1.05, 0.52, -0.48, -0.25, 0.4);
          addRoundedBox(root, 0.34, 0.3, 0.11, 0.05, p2, 1.02, 0.52, -0.48, -0.22, -0.35);
          break;
        case 'accent-armchair':
          for (const [lx, lz] of [[-0.32,-0.32],[0.32,-0.32],[-0.32,0.32],[0.32,0.32]]) addMesh(root, new THREE.CylinderGeometry(0.022,0.014,0.22,10), MATS.walnut, lx, 0.11, lz);
          addRoundedBox(root, 0.78, 0.18, 0.76, 0.06, mainMat, 0, 0.31, 0.02);
          addRoundedBox(root, 0.76, 0.48, 0.16, 0.07, mainMat, 0, 0.58, -0.32, -0.16);
          addRoundedBox(root, 0.12, 0.28, 0.74, 0.05, mainMat, -0.36, 0.46, 0);
          addRoundedBox(root, 0.12, 0.28, 0.74, 0.05, mainMat, 0.36, 0.46, 0);
          break;
        case 'coffee-table':
          addRoundedBox(root, 1.25, 0.045, 0.72, 0.018, mainMat, 0, 0.395, 0);
          for (const px of [-0.36, 0.36]) {
            addMesh(root, new THREE.CylinderGeometry(0.13,0.13,0.36,20), MATS.oak, px, 0.19, 0);
            addMesh(root, new THREE.CylinderGeometry(0.14,0.14,0.03,20), MATS.brass, px, 0.015, 0);
          }
          break;
        case 'media-console':
          for (const [lx, lz] of [[-0.88,-0.16],[0.88,-0.16],[-0.88,0.16],[0.88,0.16]]) addMesh(root, new THREE.CylinderGeometry(0.016,0.012,0.16,8), MATS.brass, lx, 0.08, lz);
          addRoundedBox(root, 2.0, 0.42, 0.44, 0.015, mainMat, 0, 0.37, 0);
          addRoundedBox(root, 1.46, 0.84, 0.03, 0.008, MATS.metalDk, 0, 1.06, -0.08);
          addMesh(root, new THREE.PlaneGeometry(1.42, 0.8), isNight ? MATS.screenOn : MATS.screenOff, 0, 1.06, -0.063);
          break;
        case 'bookshelf':
          for (const [lx, lz] of [[-0.65,-0.17],[0.65,-0.17],[-0.65,0.17],[0.65,0.17]]) addMesh(root, new THREE.BoxGeometry(0.028,2.05,0.028), MATS.metalDk, lx, 1.025, lz);
          for (let s = 0; s < 5; s++) {
            const sy = 0.2 + s * 0.44;
            addRoundedBox(root, 1.32, 0.032, 0.36, 0.006, mainMat, 0, sy, 0);
            addMesh(root, new THREE.BoxGeometry(0.32, 0.22, 0.2), s % 2 ? p1 : p2, s % 2 ? -0.32 : 0.32, sy + 0.13, 0);
          }
          break;
        case 'sofa-rug':
          addRoundedBox(root, 2.8, 0.018, 2.0, 0.006, new THREE.MeshStandardMaterial({ map: TEXTURES.rug, color: customColor || '#ffffff', roughness: 0.95 }), 0, 0.009, 0, 0, 0, 0, false);
          break;
        case 'queen-bed':
          addRoundedBox(root, 1.74, 0.24, 2.12, 0.025, MATS.walnut, 0, 0.2, 0.02);
          addRoundedBox(root, 1.76, 1.12, 0.12, 0.04, mainMat, 0, 0.62, -1.01);
          addRoundedBox(root, 1.64, 0.24, 1.98, 0.05, MATS.whiteFab, 0, 0.41, 0.02);
          addRoundedBox(root, 1.68, 0.12, 1.38, 0.05, mainMat, 0, 0.52, 0.30);
          addRoundedBox(root, 0.66, 0.16, 0.40, 0.07, MATS.whiteFab, -0.38, 0.60, -0.72, 0.25);
          addRoundedBox(root, 0.66, 0.16, 0.40, 0.07, MATS.whiteFab, 0.38, 0.60, -0.72, 0.25);
          break;
        case 'nightstand':
          for (const [lx, lz] of [[-0.22,-0.16],[0.22,-0.16],[-0.22,0.16],[0.22,0.16]]) addMesh(root, new THREE.CylinderGeometry(0.016,0.012,0.14,8), MATS.brass, lx, 0.07, lz);
          addRoundedBox(root, 0.56, 0.42, 0.44, 0.02, mainMat, 0, 0.35, 0);
          addMesh(root, new THREE.BoxGeometry(0.16, 0.018, 0.02), MATS.brass, 0, 0.44, 0.225);
          addMesh(root, new THREE.BoxGeometry(0.16, 0.018, 0.02), MATS.brass, 0, 0.26, 0.225);
          break;
        case 'wardrobe':
          addMesh(root, new THREE.BoxGeometry(1.74, 0.08, 0.56), MATS.metalDk, 0, 0.04, 0);
          addRoundedBox(root, 1.8, 2.12, 0.6, 0.012, mainMat, 0, 1.14, 0);
          for (const hx of [-0.34, 0.24, 0.34]) addMesh(root, new THREE.CylinderGeometry(0.008,0.008,0.68,8), MATS.brass, hx, 1.12, 0.32);
          break;
        case 'vanity-desk':
          for (const [lx, lz] of [[-0.54,-0.18],[0.54,-0.18],[-0.54,0.18],[0.54,0.18]]) addMesh(root, new THREE.CylinderGeometry(0.018,0.012,0.64,8), MATS.brass, lx, 0.32, lz);
          addRoundedBox(root, 1.2, 0.14, 0.46, 0.015, mainMat, 0, 0.69, 0);
          addMesh(root, new THREE.TorusGeometry(0.32, 0.016, 12, 28), MATS.brass, 0, 1.12, -0.18);
          addMesh(root, new THREE.CylinderGeometry(0.31, 0.31, 0.015, 28), MATS.mirror, 0, 1.12, -0.18, Math.PI / 2);
          break;
        case 'dining-table':
          addRoundedBox(root, 1.95, 0.05, 0.98, 0.02, mainMat, 0, 0.735, 0);
          for (const [lx, lz] of [[-0.78,-0.36],[0.78,-0.36],[-0.78,0.36],[0.78,0.36]]) addMesh(root, new THREE.CylinderGeometry(0.03,0.02,0.72,10), mainMat, lx, 0.36, lz);
          break;
        case 'dining-chair':
          addRoundedBox(root, 0.46, 0.06, 0.44, 0.025, mainMat, 0, 0.47, 0);
          addRoundedBox(root, 0.46, 0.34, 0.055, 0.025, mainMat, 0, 0.67, -0.20, -0.12);
          for (const [lx, lz] of [[-0.18,-0.18],[0.18,-0.18],[-0.18,0.18],[0.18,0.18]]) addMesh(root, new THREE.CylinderGeometry(0.014,0.01,0.45,8), MATS.metalDk, lx, 0.225, lz);
          break;
        case 'kitchen-island':
          addRoundedBox(root, 1.98, 0.86, 0.72, 0.01, MATS.oak, 0, 0.43, -0.06);
          addRoundedBox(root, 2.1, 0.06, 0.95, 0.012, mainMat, 0, 0.89, 0);
          addRoundedBox(root, 0.06, 0.92, 0.95, 0.01, mainMat, -1.02, 0.46, 0);
          addRoundedBox(root, 0.06, 0.92, 0.95, 0.01, mainMat, 1.02, 0.46, 0);
          addMesh(root, new THREE.BoxGeometry(0.56, 0.02, 0.38), MATS.chrome, -0.32, 0.915, -0.08);
          break;
        case 'fridge':
          addRoundedBox(root, 0.92, 1.85, 0.74, 0.02, mainMat, 0, 0.925, 0);
          addMesh(root, new THREE.CylinderGeometry(0.01,0.01,0.62,8), MATS.chrome, -0.05, 1.25, 0.39);
          addMesh(root, new THREE.CylinderGeometry(0.01,0.01,0.62,8), MATS.chrome, 0.05, 1.25, 0.39);
          break;
        case 'bathtub': {
          const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.34, 0.58, 28), MATS.ceramic);
          outer.scale.set(2.05, 1, 1); outer.position.set(0, 0.29, 0); outer.castShadow = true; outer.receiveShadow = true; root.add(outer);
          addMesh(root, new THREE.CylinderGeometry(0.018, 0.018, 0.82, 10), MATS.brass, 0.82, 0.41, -0.34);
          break;
        }
        case 'bath-vanity':
          addRoundedBox(root, 1.2, 0.44, 0.5, 0.015, mainMat, 0, 0.64, 0);
          addRoundedBox(root, 1.22, 0.035, 0.52, 0.01, MATS.marble, 0, 0.875, 0);
          addMesh(root, new THREE.CylinderGeometry(0.21, 0.17, 0.14, 20), MATS.ceramic, 0, 0.96, 0.02);
          addMesh(root, new THREE.CylinderGeometry(0.36, 0.36, 0.02, 28), MATS.mirror, 0, 1.48, -0.235, Math.PI / 2);
          if (isNight) {
            addMesh(root, new THREE.TorusGeometry(0.37, 0.012, 8, 32), glow, 0, 1.48, -0.245);
            const pt = new THREE.PointLight(0xffe0a3, 1.5, 4.0); pt.position.set(0, 1.48, -0.1); root.add(pt);
          }
          break;
        case 'executive-desk':
          addRoundedBox(root, 1.6, 0.045, 0.76, 0.015, mainMat, 0, 0.738, 0);
          for (const lx of [-0.72, 0.72]) addMesh(root, new THREE.BoxGeometry(0.035, 0.72, 0.66), MATS.metalDk, lx, 0.36, 0);
          break;
        case 'office-chair':
          addMesh(root, new THREE.CylinderGeometry(0.026,0.026,0.36,10), MATS.metalDk, 0, 0.2, 0);
          addMesh(root, new THREE.CylinderGeometry(0.26,0.28,0.03,16), MATS.metalDk, 0, 0.04, 0);
          addRoundedBox(root, 0.5, 0.08, 0.48, 0.035, mainMat, 0, 0.44, 0);
          addRoundedBox(root, 0.46, 0.54, 0.05, 0.025, mainMat, 0, 0.76, -0.24, -0.1);
          break;
        case 'floor-lamp': {
          addMesh(root, new THREE.CylinderGeometry(0.18, 0.19, 0.22, 20), MATS.marble, -0.28, 0.11, 0);
          const arc = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.28,0.2,0), new THREE.Vector3(-0.30,1.3,0), new THREE.Vector3(-0.08,1.94,0), new THREE.Vector3(0.38,1.68,0)]);
          addMesh(root, new THREE.TubeGeometry(arc, 24, 0.014, 10, false), mainMat);
          addMesh(root, new THREE.SphereGeometry(0.16, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), mainMat, 0.38, 1.58, 0);
          addMesh(root, new THREE.SphereGeometry(0.05, 14, 14), glow, 0.38, 1.56, 0);
          if (isNight) { const pt = new THREE.PointLight(0xffc278, 2.8, 6.0); pt.position.set(0.38, 1.5, 0); root.add(pt); }
          break;
        }
        case 'table-lamp':
          addMesh(root, new THREE.LatheGeometry([new THREE.Vector2(0.01,0), new THREE.Vector2(0.09,0), new THREE.Vector2(0.07,0.14), new THREE.Vector2(0.025,0.24)], 18), mainMat, 0, 0, 0);
          addMesh(root, new THREE.CylinderGeometry(0.10, 0.15, 0.20, 20), glow, 0, 0.34, 0);
          if (isNight) { const pt = new THREE.PointLight(0xffc278, 2.0, 4.0); pt.position.set(0, 0.36, 0); root.add(pt); }
          break;
        case 'monstera-plant': {
          addMesh(root, new THREE.CylinderGeometry(0.16, 0.12, 0.30, 20), MATS.ceramic, 0, 0.15, 0);
          const lGeo = new THREE.SphereGeometry(0.11, 8, 6); lGeo.scale(1.1, 0.12, 1.5);
          for (let i = 0; i < 12; i++) {
            const a = i * 2.39996, h = 0.36 + (i / 12) * 0.52, r = 0.06 + Math.sin((i / 12) * Math.PI) * 0.14;
            addMesh(root, lGeo, MATS.leaf, Math.cos(a) * r, h, Math.sin(a) * r, 0.35, -a, 0.1);
          }
          break;
        }
        case 'wall-art':
          addRoundedBox(root, 1.15, 0.82, 0.04, 0.008, mainMat, 0, 0.41, 0);
          addMesh(root, new THREE.PlaneGeometry(1.06, 0.73), new THREE.MeshStandardMaterial({ color: 0xf1ece3, roughness: 0.9 }), 0, 0.41, 0.022);
          addMesh(root, new THREE.CircleGeometry(0.20, 24), new THREE.MeshStandardMaterial({ color: 0xc26d53, roughness: 0.85 }), -0.18, 0.44, 0.025);
          addMesh(root, new THREE.PlaneGeometry(0.32, 0.42), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }), 0.18, 0.38, 0.025);
          break;
      }
      return root;
    }

    // =========================================================================
    // 4. OFFSCREEN STUDIO THUMBNAIL RENDERER
    // =========================================================================
    const thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbRenderer.setSize(220, 180); thumbRenderer.setPixelRatio(1);
    thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping; thumbRenderer.toneMappingExposure = 1.15;
    const thumbScene = new THREE.Scene();
    thumbScene.environment = new THREE.PMREMGenerator(thumbRenderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const thumbCam = new THREE.PerspectiveCamera(34, 220 / 180, 0.05, 50);
    const tKey = new THREE.DirectionalLight(0xfffaf0, 1.5); tKey.position.set(4, 6, 5); thumbScene.add(tKey);
    thumbScene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 0.7));

    function renderCatalogThumbnail(item) {
      if (THUMBNAIL_CACHE.has(item.type)) return THUMBNAIL_CACHE.get(item.type);
      const group = buildProceduralModel(item.type, item.defaultFinish || 'boucle', null, false);
      thumbScene.add(group);
      const box = new THREE.Box3().setFromObject(group);
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      const d = Math.max(s.x, s.y, s.z, 0.35) * 1.95;
      thumbCam.position.set(c.x + d * 1.05, c.y + d * 0.78, c.z + d * 1.2); thumbCam.lookAt(c);
      thumbRenderer.render(thumbScene, thumbCam);
      const url = thumbRenderer.domElement.toDataURL('image/png');
      thumbScene.remove(group); THUMBNAIL_CACHE.set(item.type, url);
      return url;
    }

    // =========================================================================
    // 5. APPLICATION STATE (MULTI-FLOOR), ROOM DETECTOR & MITER GEOMETRY
    // =========================================================================
    let uid = 1;
    const genId = (p) => `${p}_${Date.now().toString(36)}_${uid++}`;
    const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

    function createEmptyFloor(name = 'Level 0: Ground', height = 3.0, slabThickness = 0.18) {
      return {
        id: genId('fl'), name, height, slabThickness,
        walls: [], openings: [], furniture: [], columns: [], stairs: [], rooms: [],
      };
    }

    const state = {
      viewMode: 'split',
      tool: 'select',
      placingType: null,
      wallType: 'exterior',
      units: 'ft',
      isEvening: false,
      activeCategory: 'All',
      searchQuery: '',

      // Multi-Storey State
      floors: [createEmptyFloor('L0: Ground', 3.0, 0.18)],
      activeFloorIndex: 0,
      showAllFloors3D: true,
      ghostFloorBelow2D: true,

      // Phase 2 Visual & Structural Modes
      wallCutawayMode: 'dollhouse', // 'full' | 'dollhouse' | 'low'
      ceilingMode: 'auto',          // 'auto' | 'show' | 'off'
      falseCeilingCove: true,
      projectionMode: 'persp',      // 'persp' | 'front' | 'rear' | 'left' | 'right' | 'top'
      blueprintMode: false,

      // Phase 3: Walkthrough, Solar & Render State
      showVastu2D: false,
      sun: {
        northAngle: 0,      // degrees (0 = -Z / Top of 2D plan is North)
        timeHours: 13.5,    // 5.0 .. 21.0
        season: 'equinox',  // 'summer' | 'equinox' | 'winter'
        latitude: 17.4,     // Hyderabad default
        showArc3D: true,
        interiorLights: 'auto', // 'auto' | 'on' | 'off'
        playing: false,
      },
      render: {
        preset: 'daylight', // 'daylight' | 'golden' | 'night' | 'clay'
        exposure: 1.08,
        contactAO: true,
        aoIntensity: 0.55,
        vignette: false,
      },
      fp: {
        active: false,
        eyeHeight: 1.65,
        speed: 3.4,
        bob: true,
        yaw: 0,
        pitch: 0,
        pos: new THREE.Vector3(0, 1.65, 2.2),
        vel: new THREE.Vector3(),
        bobPhase: 0,
        keys: {},
        draggingLook: false,
        lastMouse: { x: 0, y: 0 },
        savedCutaway: 'dollhouse',
        savedCeiling: 'auto',
      },

      // Phase 4: BOQ & Cost Estimate State
      boq: { scope:'all', currency:'INR', tab:'summary', floorWaste:10, paintWaste:5, skirtWaste:5,
             coats:2, coverage:10, boxSize:1.44, taxPct:5, customRates:{} },

      underlay: {
        img: null, opacity: 0.5, scale: 0.02, ox: 0, oy: 0, visible: true, locked: true,
        dxfLines: [],
      },

      gizmoMode: 'translate',
      freeY: false,
      wallSnap3D: true,
      autoStack3D: true,

      selected: null, // { kind: 'room'|'wall'|'opening'|'furniture'|'column'|'stair', id }
      history: [],
      redoStack: [],
    };

    const curFloor = () => state.floors[state.activeFloorIndex] || state.floors[0];
    const getFloorBaseY = (idx) => {
      let y = 0;
      for (let i = 0; i < idx; i++) y += (state.floors[i]?.height || 3.0);
      return y;
    };

    const formatLen = (m) => state.units === 'ft' ? `${Math.floor(m * 39.3701 / 12)}'${Math.round((m * 39.3701) % 12)}"` : `${m.toFixed(2)}m`;
    const formatArea = (sqM) => state.units === 'ft' ? `${(sqM * 10.7639).toFixed(1)} ft²` : `${sqM.toFixed(1)} m²`;

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg; el.classList.remove('opacity-0');
      clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('opacity-0'), 2400);
    }

    function saveHistory() {
      state.history.push(JSON.stringify({ floors: state.floors, activeFloorIndex: state.activeFloorIndex }));
      if (state.history.length > 35) state.history.shift();
      state.redoStack = [];
    }

    function undo() {
      if (!state.history.length) return showToast('Nothing to undo');
      state.redoStack.push(JSON.stringify({ floors: state.floors, activeFloorIndex: state.activeFloorIndex }));
      const prev = JSON.parse(state.history.pop());
      state.floors = prev.floors; state.activeFloorIndex = Math.min(prev.activeFloorIndex, state.floors.length - 1);
      state.selected = null; detachGizmo(); renderFloorTabs(); updateInspector(); syncAll();
      showToast('Undid last action');
    }

    function redo() {
      if (!state.redoStack.length) return showToast('Nothing to redo');
      state.history.push(JSON.stringify({ floors: state.floors, activeFloorIndex: state.activeFloorIndex }));
      const next = JSON.parse(state.redoStack.pop());
      state.floors = next.floors; state.activeFloorIndex = Math.min(next.activeFloorIndex, state.floors.length - 1);
      state.selected = null; detachGizmo(); renderFloorTabs(); updateInspector(); syncAll();
      showToast('Redid action');
    }

    // ---- PLANAR-GRAPH MINIMAL-CYCLE ROOM DETECTION (PER FLOOR) ----
    function detectRoomsForFloor(floor = curFloor()) {
      const EPS = 0.08;
      const nodes = [];
      const getNode = (x, y) => {
        for (let i = 0; i < nodes.length; i++) if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < EPS) return i;
        nodes.push({ x, y, adj: [] }); return nodes.length - 1;
      };
      const segs = floor.walls.map(w => ({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }));
      const splitPts = segs.map(() => [0, 1]);
      for (let i = 0; i < segs.length; i++) {
        for (let j = i + 1; j < segs.length; j++) {
          const a = segs[i], b = segs[j];
          const dxa = a.x2 - a.x1, dya = a.y2 - a.y1, dxb = b.x2 - b.x1, dyb = b.y2 - b.y1;
          const denom = dxa * dyb - dya * dxb;
          if (Math.abs(denom) > 1e-6) {
            const t = ((b.x1 - a.x1) * dyb - (b.y1 - a.y1) * dxb) / denom;
            const u = ((b.x1 - a.x1) * dya - (b.y1 - a.y1) * dxa) / denom;
            if (t >= -0.02 && t <= 1.02 && u >= -0.02 && u <= 1.02) {
              splitPts[i].push(Math.max(0, Math.min(1, t))); splitPts[j].push(Math.max(0, Math.min(1, u)));
            }
          }
        }
      }
      const edgeSet = new Set(), halfEdges = [];
      segs.forEach((s, idx) => {
        const ts = [...new Set(splitPts[idx].map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
        for (let k = 0; k < ts.length - 1; k++) {
          const t0 = ts[k], t1 = ts[k + 1];
          if (t1 - t0 < 0.008) continue;
          const u = getNode(s.x1 + (s.x2 - s.x1) * t0, s.y1 + (s.y2 - s.y1) * t0);
          const v = getNode(s.x1 + (s.x2 - s.x1) * t1, s.y1 + (s.y2 - s.y1) * t1);
          if (u === v) continue;
          const key = u < v ? `${u}_${v}` : `${v}_${u}`;
          if (edgeSet.has(key)) continue;
          edgeSet.add(key);
          const id1 = halfEdges.length; halfEdges.push({ from: u, to: v, angle: Math.atan2(nodes[v].y - nodes[u].y, nodes[v].x - nodes[u].x), visited: false });
          const id2 = halfEdges.length; halfEdges.push({ from: v, to: u, angle: Math.atan2(nodes[u].y - nodes[v].y, nodes[u].x - nodes[v].x), visited: false });
          nodes[u].adj.push(id1); nodes[v].adj.push(id2);
        }
      });
      nodes.forEach(n => n.adj.sort((a, b) => halfEdges[a].angle - halfEdges[b].angle));
      const detected = [];
      for (let i = 0; i < halfEdges.length; i++) {
        if (halfEdges[i].visited) continue;
        const cycle = []; let curr = i, safety = 0;
        while (!halfEdges[curr].visited && safety++ < 64) {
          halfEdges[curr].visited = true;
          const he = halfEdges[curr]; cycle.push(nodes[he.from]);
          const revAngle = Math.atan2(nodes[he.from].y - nodes[he.to].y, nodes[he.from].x - nodes[he.to].x);
          const adj = nodes[he.to].adj; if (!adj.length) break;
          let bestIdx = 0;
          for (let k = 0; k < adj.length; k++) {
            const diff = Math.abs(halfEdges[adj[k]].angle - revAngle);
            if (diff < 0.02 || Math.abs(diff - Math.PI * 2) < 0.02) { bestIdx = (k - 1 + adj.length) % adj.length; break; }
          }
          curr = adj[bestIdx];
        }
        if (cycle.length >= 3) {
          let area2 = 0, perim = 0, cx = 0, cy = 0;
          for (let k = 0; k < cycle.length; k++) {
            const p1 = cycle[k], p2 = cycle[(k + 1) % cycle.length];
            const cross = p1.x * p2.y - p2.x * p1.y;
            area2 += cross; perim += Math.hypot(p2.x - p1.x, p2.y - p1.y);
            cx += (p1.x + p2.x) * cross; cy += (p1.y + p2.y) * cross;
          }
          const signedArea = area2 / 2;
          if (signedArea > 0.45 && signedArea < 400) {
            cx /= (3 * area2); cy /= (3 * area2);
            detected.push({ points: cycle.map(p => ({ x: p.x, y: p.y })), area: signedArea, perimeter: perim, cx, cy });
          }
        }
      }
      const prevRooms = floor.rooms || [];
      floor.rooms = detected.map((d, idx) => {
        const match = prevRooms.find(r => Math.hypot(r.cx - d.cx, r.cy - d.cy) < 1.3 || pointInPoly(d.cx, d.cy, r.points));
        return {
          id: match ? match.id : genId('rm'),
          name: match ? match.name : `Room ${idx + 1}`,
          floorFinish: match ? match.floorFinish : 'oak',
          ...d,
        };
      });
    }

    function pointInPoly(px, py, pts) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi + 1e-9) + xi)) inside = !inside;
      }
      return inside;
    }

    // ---- CLEAN CORNER MITERING ----
    function computeMiteredWallQuad(wall, wallsArr = curFloor().walls) {
      const dx = wall.x2 - wall.x1, dy = wall.y2 - wall.y1, len = Math.hypot(dx, dy);
      if (len < 0.01) return null;
      const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, ht = wall.thickness / 2;
      let p1A = { x: wall.x1 + nx * ht, y: wall.y1 + ny * ht }, p1B = { x: wall.x1 - nx * ht, y: wall.y1 - ny * ht };
      let p2A = { x: wall.x2 + nx * ht, y: wall.y2 + ny * ht }, p2B = { x: wall.x2 - nx * ht, y: wall.y2 - ny * ht };
      const lineIntersect = (a1, a2, b1, b2) => {
        const d1x = a2.x - a1.x, d1y = a2.y - a1.y, d2x = b2.x - b1.x, d2y = b2.y - b1.y;
        const det = d1x * d2y - d1y * d2x; if (Math.abs(det) < 1e-4) return null;
        const t = ((b1.x - a1.x) * d2y - (b1.y - a1.y) * d2x) / det;
        return { x: a1.x + t * d1x, y: a1.y + t * d1y };
      };
      const miterEndpoint = (ex, ey, isStart) => {
        const connected = wallsArr.filter(o => o.id !== wall.id && (dist(o.x1, o.y1, ex, ey) < 0.06 || dist(o.x2, o.y2, ex, ey) < 0.06));
        if (connected.length !== 1) return;
        const o = connected[0], odx = o.x2 - o.x1, ody = o.y2 - o.y1, olen = Math.hypot(odx, ody);
        if (olen < 0.01) return;
        const oStart = dist(o.x1, o.y1, ex, ey) < 0.06;
        const oux = (oStart ? odx : -odx) / olen, ouy = (oStart ? ody : -ody) / olen;
        const onx = -ouy, ony = oux, oht = o.thickness / 2, maxMiter = ht * 2.2;
        const oA1 = { x: ex + onx * oht, y: ey + ony * oht }, oA2 = { x: oA1.x + oux, y: oA1.y + ouy };
        const oB1 = { x: ex - onx * oht, y: ey - ony * oht }, oB2 = { x: oB1.x + oux, y: oB1.y + ouy };
        const curA = isStart ? p1A : p2A, curB = isStart ? p1B : p2B;
        const pick = (c1, c2, orig) => {
          const d1 = c1 ? dist(c1.x, c1.y, orig.x, orig.y) : 99, d2 = c2 ? dist(c2.x, c2.y, orig.x, orig.y) : 99;
          const best = d1 < d2 ? c1 : c2;
          return (best && Math.min(d1, d2) <= maxMiter) ? best : orig;
        };
        if (isStart) { p1A = pick(lineIntersect(p1A, p2A, oA1, oA2), lineIntersect(p1A, p2A, oB1, oB2), curA); p1B = pick(lineIntersect(p1B, p2B, oA1, oA2), lineIntersect(p1B, p2B, oB1, oB2), curB); }
        else         { p2A = pick(lineIntersect(p1A, p2A, oA1, oA2), lineIntersect(p1A, p2A, oB1, oB2), curA); p2B = pick(lineIntersect(p1B, p2B, oA1, oA2), lineIntersect(p1B, p2B, oB1, oB2), curB); }
      };
      miterEndpoint(wall.x1, wall.y1, true); miterEndpoint(wall.x2, wall.y2, false);
      return { p1A, p2A, p2B, p1B, nx, ny, ux, uy, len };
    }

    // ---- STAIRCASE PARAMETRIC FOOTPRINT HELPER ----
    function getStairMetrics(st, floorHeight = 3.0) {
      const risers = Math.max(8, Math.round(floorHeight / 0.175));
      const riserH = floorHeight / risers;
      const tread = st.treadDepth || 0.26;
      const fw = st.flightWidth || 1.05;
      let totalW = fw, totalD = risers * tread;
      if (st.type === 'l-shaped') {
        const r1 = Math.floor(risers * 0.55), r2 = risers - r1;
        totalW = fw + r2 * tread;
        totalD = fw + r1 * tread;
      } else if (st.type === 'u-shaped') {
        const r1 = Math.ceil(risers / 2);
        totalW = fw * 2 + 0.12;
        totalD = fw + r1 * tread;
      }
      return { risers, riserH, tread, fw, totalW, totalD };
    }

    // =========================================================================
    // 6. PRELOADED 2-STOREY MODERN DUPLEX SAMPLE
    // =========================================================================
    function makeFurn(type, x, y, rot = 0, finish = null, elevation = 0) {
      const tpl = CATALOG.find(c => c.type === type);
      return {
        id: genId('f'), type: tpl.type, name: tpl.name, x, y, elevation,
        width: tpl.width, depth: tpl.depth, height: tpl.height,
        baseWidth: tpl.width, baseDepth: tpl.depth, baseHeight: tpl.height,
        rotation: rot, finish: finish || tpl.defaultFinish, customColor: null,
      };
    }

    function loadSampleDuplex() {
      // LEVEL 0: GROUND FLOOR (9.0m x 7.0m)
      const f0 = createEmptyFloor('L0: Ground', 3.0, 0.18);
      const g1 = genId('w'), g2 = genId('w'), g3 = genId('w'), g4 = genId('w'), g5 = genId('w'), g6 = genId('w');
      f0.walls = [
        { id: g1, x1: -4.5, y1: -3.5, x2:  4.5, y2: -3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: g2, x1:  4.5, y1: -3.5, x2:  4.5, y2:  3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: g3, x1:  4.5, y1:  3.5, x2: -4.5, y2:  3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: g4, x1: -4.5, y1:  3.5, x2: -4.5, y2: -3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: g5, x1:  0.8, y1: -3.5, x2:  0.8, y2:  3.5, type: 'interior', thickness: 0.115, height: 3.0, finishA: 'fluted-teak', finishB: 'white' },
        { id: g6, x1:  0.8, y1:  0.2, x2:  4.5, y2:  0.2, type: 'interior', thickness: 0.115, height: 3.0, finishA: 'white', finishB: 'greige' },
      ];
      f0.openings = [
        { id: genId('op'), wallId: g3, type: 'door',   t: 0.20, width: 1.1, height: 2.2, sillHeight: 0, flip: false },
        { id: genId('op'), wallId: g3, type: 'window', t: 0.65, width: 2.6, height: 1.8, sillHeight: 0.65, flip: false },
        { id: genId('op'), wallId: g1, type: 'window', t: 0.28, width: 2.4, height: 1.7, sillHeight: 0.75, flip: false },
        { id: genId('op'), wallId: g1, type: 'window', t: 0.78, width: 1.6, height: 1.5, sillHeight: 0.85, flip: false },
        { id: genId('op'), wallId: g5, type: 'door',   t: 0.26, width: 1.0, height: 2.15, sillHeight: 0, flip: false },
        { id: genId('op'), wallId: g5, type: 'door',   t: 0.76, width: 1.0, height: 2.15, sillHeight: 0, flip: true },
      ];
      // 6 Aligned RCC Structural Columns
      const colCoords = [[-4.35,-3.35],[0.8,-3.35],[4.35,-3.35],[-4.35,3.35],[0.8,3.35],[4.35,3.35]];
      f0.columns = colCoords.map(([x, y]) => ({ id: genId('col'), x, y, shape: 'square', width: 0.30, depth: 0.30, rotation: 0, finish: 'concrete' }));
      // L-Shaped Oak + Glass Staircase in Entry/Stair Hall
      f0.stairs = [
        { id: genId('st'), x: 2.65, y: 1.85, type: 'l-shaped', flightWidth: 1.05, treadDepth: 0.26, rotation: 0, flip: false, style: 'oak-glass' },
      ];
      f0.furniture = [
        makeFurn('sofa-rug',       -2.0, -1.2, 0),
        makeFurn('sectional-sofa', -2.1, -2.1, 0, 'boucle'),
        makeFurn('coffee-table',   -1.9, -0.7, 0, 'marble'),
        makeFurn('media-console',   0.25, -1.2, -Math.PI / 2, 'oak'),
        makeFurn('floor-lamp',     -3.8, -2.5, 0.3, 'brass'),
        makeFurn('dining-table',   -2.0,  1.8, 0, 'oak'),
        makeFurn('dining-chair',   -2.6,  1.15, 0, 'boucle'),
        makeFurn('dining-chair',   -1.4,  1.15, 0, 'boucle'),
        makeFurn('dining-chair',   -2.6,  2.45, Math.PI, 'boucle'),
        makeFurn('dining-chair',   -1.4,  2.45, Math.PI, 'boucle'),
        makeFurn('kitchen-island',  2.65, -1.7, 0, 'marble'),
        makeFurn('fridge',          3.95, -2.6, -Math.PI / 2, 'black'),
        makeFurn('monstera-plant',  2.2, -1.7, 0, 'ceramic', 0.92),
      ];
      detectRoomsForFloor(f0);
      f0.rooms.forEach(r => {
        if (r.cx < 0) { r.name = 'Living & Dining'; r.floorFinish = 'oak'; }
        else if (r.cy < 0) { r.name = 'Kitchen'; r.floorFinish = 'porcelain'; }
        else { r.name = 'Entry & Stair Hall'; r.floorFinish = 'marble'; }
      });

      // LEVEL 1: FIRST FLOOR (Aligned directly over Ground Floor)
      const f1 = createEmptyFloor('L1: First', 3.0, 0.18);
      const u1 = genId('w'), u2 = genId('w'), u3 = genId('w'), u4 = genId('w'), u5 = genId('w'), u6 = genId('w');
      f1.walls = [
        { id: u1, x1: -4.5, y1: -3.5, x2:  4.5, y2: -3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: u2, x1:  4.5, y1: -3.5, x2:  4.5, y2:  3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: u3, x1:  4.5, y1:  3.5, x2: -4.5, y2:  3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: u4, x1: -4.5, y1:  3.5, x2: -4.5, y2: -3.5, type: 'exterior', thickness: 0.23, height: 3.0, finishA: 'cream', finishB: 'white' },
        { id: u5, x1:  0.8, y1: -3.5, x2:  0.8, y2:  3.5, type: 'interior', thickness: 0.115, height: 3.0, finishA: 'sage', finishB: 'white' },
        { id: u6, x1: -4.5, y1:  0.4, x2:  0.8, y2:  0.4, type: 'interior', thickness: 0.115, height: 3.0, finishA: 'white', finishB: 'greige' },
      ];
      f1.openings = [
        { id: genId('op'), wallId: u1, type: 'window', t: 0.28, width: 2.2, height: 1.6, sillHeight: 0.8, flip: false },
        { id: genId('op'), wallId: u3, type: 'window', t: 0.68, width: 2.2, height: 1.6, sillHeight: 0.8, flip: false },
        { id: genId('op'), wallId: u3, type: 'window', t: 0.22, width: 1.5, height: 1.6, sillHeight: 0.8, flip: false },
        { id: genId('op'), wallId: u5, type: 'door',   t: 0.28, width: 0.92, height: 2.15, sillHeight: 0, flip: false },
        { id: genId('op'), wallId: u5, type: 'door',   t: 0.78, width: 0.92, height: 2.15, sillHeight: 0, flip: true },
      ];
      f1.columns = colCoords.map(([x, y]) => ({ id: genId('col'), x, y, shape: 'square', width: 0.30, depth: 0.30, rotation: 0, finish: 'concrete' }));
      f1.furniture = [
        // Master Bedroom
        makeFurn('queen-bed',       -2.2, -2.0, 0, 'boucle'),
        makeFurn('nightstand',      -3.5, -2.7, 0, 'oak'),
        makeFurn('table-lamp',      -3.5, -2.7, 0, 'brass', 0.56),
        makeFurn('wardrobe',         0.2, -1.6, -Math.PI / 2, 'oak'),
        makeFurn('accent-armchair', -3.6, -0.5, 0.6, 'cognac'),
        // Home Office / Study
        makeFurn('executive-desk',  -2.2,  1.8, 0, 'walnut'),
        makeFurn('office-chair',    -2.2,  2.55, Math.PI, 'charcoal'),
        makeFurn('bookshelf',       -3.9,  1.9, Math.PI / 2, 'oak'),
      ];
      detectRoomsForFloor(f1);
      f1.rooms.forEach(r => {
        if (r.cx < 0 && r.cy < 0) { r.name = 'Master Bedroom'; r.floorFinish = 'herringbone'; }
        else if (r.cx < 0) { r.name = 'Home Office / Study'; r.floorFinish = 'oak'; }
        else { r.name = 'Upper Landing'; r.floorFinish = 'marble'; }
      });

      state.floors = [f0, f1];
      state.activeFloorIndex = 0;
      state.selected = null;
      detachGizmo();
      renderFloorTabs();
      updateInspector();
      syncAll();
      fit2DView();
    }

    // =========================================================================
    // 7. 2D DRAFTING CANVAS ENGINE (WITH GHOST BELOW, COLUMNS & STAIRCASES)
    // =========================================================================
    const canvas2d = document.getElementById('canvas-2d');
    const ctx = canvas2d.getContext('2d');
    const pane2d = document.getElementById('pane-2d');
    const cam2d = { panX: 0, panY: 0, zoom: 56 };
    const inter2d = {
      mouseWorld: { x: 0, y: 0 }, snappedWorld: { x: 0, y: 0 }, snapType: 'grid',
      isPanning: false, spaceDown: false, shiftDown: false, lastScreen: { x: 0, y: 0 },
      wallStart: null, dragging: null, hoverWall: null,
      calibMode: null, calibPtA: null, calibPtB: null,
    };

    const w2s = (wx, wy) => ({ x: wx * cam2d.zoom + cam2d.panX, y: wy * cam2d.zoom + cam2d.panY });
    const s2w = (sx, sy) => ({ x: (sx - cam2d.panX) / cam2d.zoom, y: (sy - cam2d.panY) / cam2d.zoom });

    function resize2D() {
      const r = pane2d.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas2d.width = Math.floor(r.width * dpr); canvas2d.height = Math.floor(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (cam2d.panX === 0 && cam2d.panY === 0) { cam2d.panX = r.width / 2; cam2d.panY = r.height / 2; }
      render2D();
    }

    function fit2DView() {
      const r = pane2d.getBoundingClientRect();
      if (!r.width || !r.height) return;
      cam2d.panX = r.width / 2; cam2d.panY = r.height / 2;
      cam2d.zoom = Math.max(36, Math.min(82, Math.min(r.width / 13, r.height / 10)));
      render2D();
    }

    function projectOnSeg(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) return { t: 0, x: x1, y: y1, dist: dist(px, py, x1, y1) };
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
      const x = x1 + t * dx, y = y1 + t * dy;
      return { t, x, y, dist: dist(px, py, x, y) };
    }

    function getSnapped(wx, wy, ref = null) {
      let sx = wx, sy = wy, snapType = 'grid', best = 0.24;
      const fl = curFloor();
      const below = state.ghostFloorBelow2D && state.activeFloorIndex > 0 ? state.floors[state.activeFloorIndex - 1] : null;
      const checkWalls = below ? [...fl.walls, ...below.walls] : fl.walls;
      for (const w of checkWalls) {
        for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) {
          const d = dist(wx, wy, px, py);
          if (d < best) { best = d; sx = px; sy = py; snapType = 'endpoint'; }
        }
      }
      if (snapType !== 'endpoint') {
        sx = Math.round(wx * 10) / 10; sy = Math.round(wy * 10) / 10;
        if (ref) {
          const a = Math.abs(Math.atan2(sy - ref.y, sx - ref.x));
          const th = inter2d.shiftDown ? Math.PI / 4 : 0.14;
          if (a < th || Math.abs(a - Math.PI) < th) { sy = ref.y; snapType = 'ortho'; }
          else if (Math.abs(a - Math.PI / 2) < th) { sx = ref.x; snapType = 'ortho'; }
        }
      }
      return { x: sx, y: sy, snapType };
    }

    function findClosestWall(wx, wy, maxD = 0.32) {
      let best = null;
      for (const w of curFloor().walls) {
        const p = projectOnSeg(wx, wy, w.x1, w.y1, w.x2, w.y2);
        if (p.dist < maxD && (!best || p.dist < best.dist)) best = { wall: w, ...p };
      }
      return best;
    }

    function render2D() {
      const r = pane2d.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const fl = curFloor();
      ctx.clearRect(0, 0, r.width, r.height);
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, r.width, r.height);

      // Underlay Image
      if (state.underlay.img && state.underlay.visible) {
        const sc = w2s(state.underlay.ox, state.underlay.oy);
        const iw = state.underlay.img.width * state.underlay.scale * cam2d.zoom;
        const ih = state.underlay.img.height * state.underlay.scale * cam2d.zoom;
        ctx.save(); ctx.globalAlpha = state.underlay.opacity;
        ctx.drawImage(state.underlay.img, sc.x - iw / 2, sc.y - ih / 2, iw, ih);
        ctx.restore();
      }

      // Grid
      const tl = s2w(0, 0), br = s2w(r.width, r.height);
      ctx.beginPath(); ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
      for (let x = Math.floor(tl.x * 2) / 2; x <= br.x; x += 0.5) { const sx = w2s(x, 0).x; ctx.moveTo(sx, 0); ctx.lineTo(sx, r.height); }
      for (let y = Math.floor(tl.y * 2) / 2; y <= br.y; y += 0.5) { const sy = w2s(0, y).y; ctx.moveTo(0, sy); ctx.lineTo(r.width, sy); }
      ctx.stroke();
      ctx.beginPath(); ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
      for (let x = Math.floor(tl.x); x <= br.x; x += 1) { const sx = w2s(x, 0).x; ctx.moveTo(sx, 0); ctx.lineTo(sx, r.height); }
      for (let y = Math.floor(tl.y); y <= br.y; y += 1) { const sy = w2s(0, y).y; ctx.moveTo(0, sy); ctx.lineTo(r.width, sy); }
      ctx.stroke();

      // 2D Ghost Floor Below (Cyan Dashed Structural Underlay)
      if (state.ghostFloorBelow2D && state.activeFloorIndex > 0) {
        const below = state.floors[state.activeFloorIndex - 1];
        ctx.save();
        ctx.strokeStyle = 'rgba(8, 145, 178, 0.45)';
        ctx.fillStyle = 'rgba(8, 145, 178, 0.08)';
        ctx.setLineDash([6, 4]); ctx.lineWidth = 2;
        for (const w of below.walls) {
          const p1 = w2s(w.x1, w.y1), p2 = w2s(w.x2, w.y2);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        }
        for (const col of (below.columns || [])) {
          const sc = w2s(col.x, col.y), cw = col.width * cam2d.zoom, cd = col.depth * cam2d.zoom;
          ctx.strokeRect(sc.x - cw / 2, sc.y - cd / 2, cw, cd);
        }
        for (const st of (below.stairs || [])) {
          const m = getStairMetrics(st, below.height);
          const sc = w2s(st.x, st.y);
          ctx.save(); ctx.translate(sc.x, sc.y); ctx.rotate(st.rotation || 0);
          ctx.fillRect(-m.totalW * cam2d.zoom / 2, -m.totalD * cam2d.zoom / 2, m.totalW * cam2d.zoom, m.totalD * cam2d.zoom);
          ctx.strokeRect(-m.totalW * cam2d.zoom / 2, -m.totalD * cam2d.zoom / 2, m.totalW * cam2d.zoom, m.totalD * cam2d.zoom);
          ctx.fillStyle = 'rgba(8,145,178,0.8)'; ctx.font = '700 9px Inter, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('STAIRWELL CUTOUT', 0, 3);
          ctx.restore();
        }
        ctx.restore();
      }

      // DXF Vector Underlay
      if (state.underlay.dxfLines.length && state.underlay.visible) {
        ctx.save(); ctx.globalAlpha = Math.max(0.25, state.underlay.opacity);
        ctx.strokeStyle = '#0891b2'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (const seg of state.underlay.dxfLines) {
          const p1 = w2s(seg.x1 + state.underlay.ox, seg.y1 + state.underlay.oy);
          const p2 = w2s(seg.x2 + state.underlay.ox, seg.y2 + state.underlay.oy);
          ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        }
        ctx.stroke(); ctx.restore();
      }

      // Auto-Detected Rooms
      for (const rm of fl.rooms) {
        const sel = state.selected?.kind === 'room' && state.selected.id === rm.id;
        const fin = FLOOR_FINISHES.find(f => f.id === rm.floorFinish) || FLOOR_FINISHES[0];
        ctx.save();
        ctx.beginPath();
        rm.points.forEach((p, idx) => { const s = w2s(p.x, p.y); idx === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y); });
        ctx.closePath();
        ctx.fillStyle = sel ? 'rgba(99,102,241,0.18)' : fin.tint2d; ctx.fill();
        if (sel) { ctx.strokeStyle = '#4f46e5'; ctx.lineWidth = 2; ctx.stroke(); }

        const sc = w2s(rm.cx, rm.cy);
        const line1 = rm.name, line2 = `${formatArea(rm.area)} • P: ${formatLen(rm.perimeter)}`;
        ctx.font = '700 10.5px Inter, sans-serif'; const w1 = ctx.measureText(line1).width;
        ctx.font = '600 9px Inter, sans-serif'; const w2 = ctx.measureText(line2).width;
        const pw = Math.max(w1, w2) + 16;
        ctx.fillStyle = sel ? 'rgba(79,70,229,0.92)' : 'rgba(255,255,255,0.88)';
        ctx.strokeStyle = sel ? '#4338ca' : '#cbd5e1'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(sc.x - pw / 2, sc.y - 16, pw, 32, 6); ctx.fill(); ctx.stroke();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = sel ? '#ffffff' : '#0f172a'; ctx.font = '700 10.5px Inter, sans-serif'; ctx.fillText(line1, sc.x, sc.y - 5);
        ctx.fillStyle = sel ? '#e0e7ff' : '#475569'; ctx.font = '600 9px Inter, sans-serif'; ctx.fillText(line2, sc.x, sc.y + 7);
        ctx.restore();
      }

      // Parametric Staircases (CAD 2D)
      for (const st of (fl.stairs || [])) drawStairCAD2D(st, fl.height, state.selected?.kind === 'stair' && state.selected.id === st.id);

      // Furniture
      const ordered = [...fl.furniture].sort((a, b) => (a.type === 'sofa-rug' ? -1 : (a.elevation || 0) - (b.elevation || 0)));
      for (const f of ordered) drawFurnitureCAD2D(f, state.selected?.kind === 'furniture' && state.selected.id === f.id, 1);

      // Mitered Architectural Poche Walls
      for (const w of fl.walls) {
        const quad = computeMiteredWallQuad(w, fl.walls);
        if (!quad) continue;
        const sel = state.selected?.kind === 'wall' && state.selected.id === w.id;
        const wt = WALL_TYPES[w.type] || WALL_TYPES.exterior;
        const q1 = w2s(quad.p1A.x, quad.p1A.y), q2 = w2s(quad.p2A.x, quad.p2A.y);
        const q3 = w2s(quad.p2B.x, quad.p2B.y), q4 = w2s(quad.p1B.x, quad.p1B.y);
        ctx.save();
        ctx.beginPath(); ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y); ctx.lineTo(q3.x, q3.y); ctx.lineTo(q4.x, q4.y); ctx.closePath();
        ctx.fillStyle = sel ? '#4f46e5' : wt.fill2d; ctx.fill();
        ctx.strokeStyle = sel ? '#818cf8' : '#0f172a'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.restore();
        const p1 = w2s(w.x1, w.y1), p2 = w2s(w.x2, w.y2);
        if (quad.len > 0.3) drawDimPill2D(p1, p2, formatLen(quad.len), sel ? '#4f46e5' : '#334155');
        if (sel) {
          const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, off = w.thickness / 2 + 0.32;
          const sA = w2s(mx + quad.nx * off, my + quad.ny * off), sB = w2s(mx - quad.nx * off, my - quad.ny * off);
          drawSideBadge2D(sA.x, sA.y, 'A', '#2563eb'); drawSideBadge2D(sB.x, sB.y, 'B', '#d97706');
        }
      }

      // Openings
      for (const op of fl.openings) {
        const w = fl.walls.find(x => x.id === op.wallId);
        if (w) drawOpening2D(w, op, state.selected?.kind === 'opening' && state.selected.id === op.id);
      }

      // Structural RCC Columns
      for (const col of (fl.columns || [])) drawColumnCAD2D(col, state.selected?.kind === 'column' && state.selected.id === col.id);

      // Phase 3: 2D Vastu / 8-Direction Orientation Overlay
      if (state.showVastu2D) drawVastuOverlay2D(fl);

      // Phase 3: 2D Architectural North Compass (Top-Right of 2D Canvas)
      drawNorthCompass2D(r.width - 42, 46, state.sun.northAngle);

      // Calibration & Tool Previews
      if (inter2d.calibPtA) {
        const a = w2s(inter2d.calibPtA.x, inter2d.calibPtA.y);
        const b = w2s(inter2d.calibPtB ? inter2d.calibPtB.x : inter2d.mouseWorld.x, inter2d.calibPtB ? inter2d.calibPtB.y : inter2d.mouseWorld.y);
        ctx.save(); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(a.x, a.y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(b.x, b.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      if (state.tool === 'wall') {
        const sp = w2s(inter2d.snappedWorld.x, inter2d.snappedWorld.y);
        if (inter2d.wallStart) {
          const p1 = w2s(inter2d.wallStart.x, inter2d.wallStart.y);
          ctx.save(); ctx.strokeStyle = '#4f46e5'; ctx.globalAlpha = 0.65;
          ctx.lineWidth = Math.max(4, WALL_TYPES[state.wallType].thickness * cam2d.zoom);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(sp.x, sp.y); ctx.stroke(); ctx.restore();
          const len = dist(inter2d.wallStart.x, inter2d.wallStart.y, inter2d.snappedWorld.x, inter2d.snappedWorld.y);
          if (len > 0.05) drawDimPill2D(p1, sp, formatLen(len), '#4f46e5');
        }
        ctx.beginPath(); ctx.arc(sp.x, sp.y, inter2d.snapType === 'endpoint' ? 6 : 4, 0, Math.PI * 2);
        ctx.fillStyle = inter2d.snapType === 'endpoint' ? 'rgba(16,185,129,0.35)' : 'rgba(79,70,229,0.35)';
        ctx.strokeStyle = inter2d.snapType === 'endpoint' ? '#10b981' : '#4f46e5'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
      } else if ((state.tool === 'door' || state.tool === 'window') && inter2d.hoverWall) {
        ctx.save(); ctx.globalAlpha = 0.65;
        drawOpening2D(inter2d.hoverWall.wall, { type: state.tool, t: inter2d.hoverWall.t, width: state.tool === 'door' ? 0.95 : 1.5, flip: false }, true);
        ctx.restore();
      } else if (state.tool === 'column') {
        drawColumnCAD2D({ x: inter2d.snappedWorld.x, y: inter2d.snappedWorld.y, shape: 'square', width: 0.30, depth: 0.30, rotation: 0 }, true, 0.6);
      } else if (state.tool === 'stair') {
        drawStairCAD2D({ x: inter2d.snappedWorld.x, y: inter2d.snappedWorld.y, type: 'l-shaped', flightWidth: 1.05, treadDepth: 0.26, rotation: 0, flip: false }, fl.height, true, 0.55);
      } else if (state.tool === 'place-furniture' && state.placingType) {
        const tpl = CATALOG.find(c => c.type === state.placingType);
        if (tpl) drawFurnitureCAD2D({ ...tpl, x: inter2d.snappedWorld.x, y: inter2d.snappedWorld.y, rotation: 0, finish: tpl.defaultFinish }, true, 0.55);
      }
    }


    function drawNorthCompass2D(cx, cy, deg) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.rotate((deg * Math.PI) / 180);
      ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(5, 2); ctx.lineTo(0, -2); ctx.lineTo(-5, 2); ctx.closePath();
      ctx.fillStyle = '#ef4444'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(5, 2); ctx.lineTo(0, -2); ctx.lineTo(-5, 2); ctx.closePath();
      ctx.fillStyle = '#94a3b8'; ctx.fill();
      ctx.fillStyle = '#fca5a5'; ctx.font = '800 8px Inter, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('N', 0, -17.5);
      ctx.restore();
    }

    function drawVastuOverlay2D(fl) {
      let cx = 0, cy = 0, radius = 5.5;
      if (fl.walls.length) {
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        fl.walls.forEach(w => {
          minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
          minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
        });
        cx = (minX + maxX) / 2; cy = (minY + maxY) / 2;
        radius = Math.max(4, Math.hypot(maxX - minX, maxY - minY) * 0.58);
      }
      const sc = w2s(cx, cy), rPx = radius * cam2d.zoom;
      const zones = [
        { lbl: 'N', sub: 'Kuber', col: 'rgba(56,189,248,0.12)' },
        { lbl: 'NE', sub: 'Ishan', col: 'rgba(34,211,238,0.14)' },
        { lbl: 'E', sub: 'Indra', col: 'rgba(250,204,21,0.12)' },
        { lbl: 'SE', sub: 'Agni', col: 'rgba(251,146,60,0.14)' },
        { lbl: 'S', sub: 'Yama', col: 'rgba(248,113,113,0.11)' },
        { lbl: 'SW', sub: 'Nairutya', col: 'rgba(167,139,250,0.13)' },
        { lbl: 'W', sub: 'Varun', col: 'rgba(96,165,250,0.11)' },
        { lbl: 'NW', sub: 'Vayu', col: 'rgba(148,163,184,0.13)' },
      ];
      ctx.save();
      ctx.translate(sc.x, sc.y);
      ctx.rotate((state.sun.northAngle * Math.PI) / 180);
      zones.forEach((z, i) => {
        const a0 = -Math.PI / 2 + (i * Math.PI) / 4 - Math.PI / 8;
        const a1 = a0 + Math.PI / 4;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, rPx, a0, a1); ctx.closePath();
        ctx.fillStyle = z.col; ctx.fill();
        ctx.strokeStyle = 'rgba(245,158,11,0.35)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.stroke();
        const mid = (a0 + a1) / 2;
        const tx = Math.cos(mid) * rPx * 0.82, ty = Math.sin(mid) * rPx * 0.82;
        ctx.setLineDash([]);
        ctx.fillStyle = '#0f172a'; ctx.font = '800 10px Inter, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(z.lbl, tx, ty - 2);
        ctx.fillStyle = '#b45309'; ctx.font = '600 8.5px Inter, sans-serif';
        ctx.fillText(z.sub, tx, ty + 9);
      });
      ctx.restore();
    }

    function drawColumnCAD2D(col, sel, alpha = 1) {
      const sc = w2s(col.x, col.y), w = col.width * cam2d.zoom, d = col.depth * cam2d.zoom;
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(sc.x, sc.y); ctx.rotate(col.rotation || 0);
      ctx.fillStyle = sel ? '#0284c7' : '#0f172a';
      ctx.strokeStyle = sel ? '#38bdf8' : '#334155'; ctx.lineWidth = sel ? 2 : 1.2;
      if (col.shape === 'circle') {
        ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillRect(-w / 2, -d / 2, w, d); ctx.strokeRect(-w / 2, -d / 2, w, d);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-w / 2, -d / 2); ctx.lineTo(w / 2, d / 2); ctx.moveTo(w / 2, -d / 2); ctx.lineTo(-w / 2, d / 2); ctx.stroke();
      }
      ctx.restore();
    }

    function drawStairCAD2D(st, floorHeight, sel, alpha = 1) {
      const m = getStairMetrics(st, floorHeight);
      const sc = w2s(st.x, st.y), tw = m.totalW * cam2d.zoom, td = m.totalD * cam2d.zoom;
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(sc.x, sc.y); ctx.rotate(st.rotation || 0);
      if (st.flip) ctx.scale(-1, 1);
      ctx.fillStyle = sel ? 'rgba(16,185,129,0.22)' : 'rgba(226,232,240,0.92)';
      ctx.strokeStyle = sel ? '#059669' : '#334155'; ctx.lineWidth = sel ? 2 : 1.2;
      ctx.fillRect(-tw / 2, -td / 2, tw, td); ctx.strokeRect(-tw / 2, -td / 2, tw, td);
      // Draw tread lines
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 0.8;
      const tPx = m.tread * cam2d.zoom, fwPx = m.fw * cam2d.zoom;
      if (st.type === 'straight') {
        for (let i = 1; i < m.risers; i++) { const y = -td / 2 + i * tPx; ctx.beginPath(); ctx.moveTo(-tw / 2, y); ctx.lineTo(tw / 2, y); ctx.stroke(); }
      } else if (st.type === 'l-shaped') {
        const r1 = Math.floor(m.risers * 0.55);
        for (let i = 1; i <= r1; i++) { const y = td / 2 - i * tPx; ctx.beginPath(); ctx.moveTo(-tw / 2, y); ctx.lineTo(-tw / 2 + fwPx, y); ctx.stroke(); }
        for (let i = 1; i < m.risers - r1; i++) { const x = -tw / 2 + fwPx + i * tPx; ctx.beginPath(); ctx.moveTo(x, -td / 2); ctx.lineTo(x, -td / 2 + fwPx); ctx.stroke(); }
      } else {
        const r1 = Math.ceil(m.risers / 2);
        for (let i = 1; i <= r1; i++) { const y = td / 2 - i * tPx; ctx.beginPath(); ctx.moveTo(-tw / 2, y); ctx.lineTo(-tw / 2 + fwPx, y); ctx.moveTo(tw / 2 - fwPx, y); ctx.lineTo(tw / 2, y); ctx.stroke(); }
      }
      // Diagonal break line & UP arrow
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-tw / 2, 0); ctx.lineTo(-tw / 2 + fwPx, -12); ctx.stroke();
      ctx.fillStyle = '#0f172a'; ctx.font = '700 9px Inter, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('UP ↑', -tw / 2 + fwPx / 2, td / 4);
      ctx.restore();
    }
    function drawSideBadge2D(x, y, label, bg) {
      ctx.save();
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '700 10px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 0.5);
      ctx.restore();
    }

    function drawDimPill2D(p1, p2, text, bg) {
      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2, dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
      if (len < 34) return;
      const ox = mx + (-dy / len) * 15, oy = my + (dx / len) * 15;
      ctx.save(); ctx.font = '600 9px Inter, sans-serif'; const tw = ctx.measureText(text).width;
      ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(ox - tw / 2 - 4, oy - 7, tw + 8, 14, 3); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, ox, oy + 0.5); ctx.restore();
    }

    function drawOpening2D(wall, op, sel) {
      const dx = wall.x2 - wall.x1, dy = wall.y2 - wall.y1, ang = Math.atan2(dy, dx);
      const sc = w2s(wall.x1 + dx * op.t, wall.y1 + dy * op.t);
      const wPx = op.width * cam2d.zoom, tPx = Math.max(6, wall.thickness * cam2d.zoom + 2);
      ctx.save(); ctx.translate(sc.x, sc.y); ctx.rotate(ang);
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(-wPx / 2, -tPx / 2, wPx, tPx);
      if (op.type === 'door') {
        const dir = op.flip ? -1 : 1;
        ctx.strokeStyle = sel ? '#4f46e5' : '#92400e'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-wPx / 2, 0); ctx.lineTo(-wPx / 2, dir * wPx); ctx.stroke();
        ctx.strokeStyle = sel ? '#6366f1' : '#94a3b8'; ctx.lineWidth = 1.1; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.arc(-wPx / 2, 0, wPx, dir > 0 ? 0 : -Math.PI / 2, dir > 0 ? Math.PI / 2 : 0, false); ctx.stroke();
      } else {
        ctx.strokeStyle = sel ? '#4f46e5' : '#0284c7'; ctx.lineWidth = 1.5; ctx.strokeRect(-wPx / 2, -tPx / 2, wPx, tPx);
        ctx.fillStyle = '#bae6fd'; ctx.fillRect(-wPx / 2 + 2, -2, wPx - 4, 4);
      }
      ctx.restore();
    }

    function drawFurnitureCAD2D(f, sel, alpha = 1) {
      const sc = w2s(f.x, f.y), w = f.width * cam2d.zoom, d = f.depth * cam2d.zoom;
      const preset = FINISH_PRESETS.find(p => p.id === f.finish);
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(sc.x, sc.y); ctx.rotate(f.rotation);
      ctx.fillStyle = f.customColor || (preset ? preset.color : '#cbd5e1');
      ctx.strokeStyle = sel ? '#4f46e5' : '#334155'; ctx.lineWidth = sel ? 2 : 1;
      if (f.type === 'bathtub' || f.type === 'monstera-plant' || f.type === 'table-lamp') {
        ctx.beginPath(); ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.roundRect(-w / 2, -d / 2, w, d, 3); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    // 2D Pointer Events
    canvas2d.addEventListener('contextmenu', e => e.preventDefault());
    canvas2d.addEventListener('mousedown', e => {
      const r = canvas2d.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, world = s2w(sx, sy);

      if (e.button === 2) {
        if (state.tool === 'wall' && inter2d.wallStart) { inter2d.wallStart = null; render2D(); return; }
        inter2d.isPanning = true; inter2d.lastScreen = { x: sx, y: sy }; return;
      }
      if (e.button === 1 || inter2d.spaceDown) { inter2d.isPanning = true; inter2d.lastScreen = { x: sx, y: sy }; return; }
      if (e.button !== 0) return;

      // 2-Point Scale Calibration
      if (inter2d.calibMode === 'A') {
        inter2d.calibPtA = { x: world.x, y: world.y }; inter2d.calibMode = 'B';
        document.getElementById('badge-calib').textContent = 'Calibrate: Click Point B';
        render2D(); return;
      }
      if (inter2d.calibMode === 'B') {
        inter2d.calibPtB = { x: world.x, y: world.y }; inter2d.calibMode = null;
        document.getElementById('badge-calib').classList.add('hidden');
        document.getElementById('calib-unit-label').textContent = state.units;
        document.getElementById('calib-modal').classList.remove('hidden');
        document.getElementById('calib-modal').classList.add('flex');
        render2D(); return;
      }
      if (state.tool === 'wall') {
        const snap = getSnapped(world.x, world.y, inter2d.wallStart);
        if (!inter2d.wallStart) inter2d.wallStart = { x: snap.x, y: snap.y };
        else if (dist(inter2d.wallStart.x, inter2d.wallStart.y, snap.x, snap.y) >= 0.2) {
          saveHistory();
          const wt = WALL_TYPES[state.wallType], fl = curFloor();
          fl.walls.push({
            id: genId('w'), x1: inter2d.wallStart.x, y1: inter2d.wallStart.y, x2: snap.x, y2: snap.y,
            type: state.wallType, thickness: wt.thickness, height: state.wallType === 'low' ? 1.2 : fl.height,
            finishA: 'cream', finishB: 'white',
          });
          inter2d.wallStart = { x: snap.x, y: snap.y };
          detectRoomsForFloor(fl); syncAll();
        }
        render2D(); return;
      }

      if (state.tool === 'column') {
        const snap = getSnapped(world.x, world.y);
        saveHistory();
        const col = { id: genId('col'), x: snap.x, y: snap.y, shape: 'square', width: 0.30, depth: 0.30, rotation: 0, finish: 'concrete' };
        curFloor().columns.push(col); state.selected = { kind: 'column', id: col.id };
        setTool('select'); updateInspector(); syncAll(); return;
      }

      if (state.tool === 'stair') {
        const snap = getSnapped(world.x, world.y);
        saveHistory();
        const st = { id: genId('st'), x: snap.x, y: snap.y, type: 'l-shaped', flightWidth: 1.05, treadDepth: 0.26, rotation: 0, flip: false, style: 'oak-glass' };
        curFloor().stairs.push(st); state.selected = { kind: 'stair', id: st.id };
        setTool('select'); updateInspector(); syncAll(); return;
      }

      if (state.tool === 'door' || state.tool === 'window') {
        const hit = findClosestWall(world.x, world.y, 0.35);
        if (!hit) return showToast('Click on a wall to place');
        saveHistory();
        const op = { id: genId('op'), wallId: hit.wall.id, type: state.tool, t: Math.max(0.1, Math.min(0.9, hit.t)), width: state.tool === 'door' ? 0.95 : 1.5, height: state.tool === 'door' ? 2.15 : 1.5, sillHeight: state.tool === 'door' ? 0 : 0.85, flip: false };
        curFloor().openings.push(op); state.selected = { kind: 'opening', id: op.id };
        updateInspector(); syncAll(); return;
      }

      if (state.tool === 'place-furniture' && state.placingType) {
        const snap = getSnapped(world.x, world.y);
        saveHistory();
        const item = makeFurn(state.placingType, snap.x, snap.y);
        curFloor().furniture.push(item); state.selected = { kind: 'furniture', id: item.id };
        setTool('select'); updateInspector(); syncAll(); return;
      }

      // Select Mode Hit Tests: Column -> Stair -> Furniture -> Opening -> Wall -> Room
      const fl = curFloor();
      for (const col of (fl.columns || [])) {
        if (Math.abs(world.x - col.x) <= Math.max(0.25, col.width / 2) && Math.abs(world.y - col.y) <= Math.max(0.25, col.depth / 2)) {
          state.selected = { kind: 'column', id: col.id }; saveHistory();
          inter2d.dragging = { kind: 'column', id: col.id, ox: world.x - col.x, oy: world.y - col.y };
          updateInspector(); syncAll(); return;
        }
      }
      for (const st of (fl.stairs || [])) {
        const m = getStairMetrics(st, fl.height);
        const dx = world.x - st.x, dy = world.y - st.y, c = Math.cos(-(st.rotation || 0)), s = Math.sin(-(st.rotation || 0));
        if (Math.abs(dx * c - dy * s) <= m.totalW / 2 && Math.abs(dx * s + dy * c) <= m.totalD / 2) {
          state.selected = { kind: 'stair', id: st.id }; saveHistory();
          inter2d.dragging = { kind: 'stair', id: st.id, ox: world.x - st.x, oy: world.y - st.y };
          updateInspector(); syncAll(); return;
        }
      }
      const ordered = [...fl.furniture].sort((a, b) => (a.type === 'sofa-rug' ? -1 : (a.elevation || 0) - (b.elevation || 0)));
      for (let i = ordered.length - 1; i >= 0; i--) {
        const f = ordered[i], dx = world.x - f.x, dy = world.y - f.y, c = Math.cos(-f.rotation), s = Math.sin(-f.rotation);
        if (Math.abs(dx * c - dy * s) <= f.width / 2 && Math.abs(dx * s + dy * c) <= f.depth / 2) {
          state.selected = { kind: 'furniture', id: f.id }; saveHistory();
          inter2d.dragging = { kind: 'furniture', id: f.id, ox: world.x - f.x, oy: world.y - f.y };
          updateInspector(); syncAll(); return;
        }
      }
      for (const op of fl.openings) {
        const w = fl.walls.find(x => x.id === op.wallId);
        if (w && dist(world.x, world.y, w.x1 + (w.x2 - w.x1) * op.t, w.y1 + (w.y2 - w.y1) * op.t) < Math.max(0.35, op.width * 0.45)) {
          state.selected = { kind: 'opening', id: op.id }; saveHistory();
          inter2d.dragging = { kind: 'opening', id: op.id };
          updateInspector(); render2D(); return;
        }
      }
      const hw = findClosestWall(world.x, world.y, 0.25);
      if (hw) { state.selected = { kind: 'wall', id: hw.wall.id }; detachGizmo(); updateInspector(); render2D(); return; }
      for (const rm of fl.rooms) {
        if (pointInPoly(world.x, world.y, rm.points)) {
          state.selected = { kind: 'room', id: rm.id }; detachGizmo(); updateInspector(); render2D(); return;
        }
      }
      if (!state.underlay.locked && (state.underlay.img || state.underlay.dxfLines.length)) {
        inter2d.dragging = { kind: 'underlay', ox: world.x - state.underlay.ox, oy: world.y - state.underlay.oy }; return;
      }
      state.selected = null; detachGizmo(); updateInspector(); syncAll();
    });

    canvas2d.addEventListener('mousemove', e => {
      const r = canvas2d.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, world = s2w(sx, sy);
      const snap = getSnapped(world.x, world.y, state.tool === 'wall' ? inter2d.wallStart : null);
      inter2d.mouseWorld = world; inter2d.snappedWorld = { x: snap.x, y: snap.y }; inter2d.snapType = snap.snapType;
      document.getElementById('status-coords').textContent = `X: ${formatLen(snap.x)} Y: ${formatLen(snap.y)}`;
      document.getElementById('status-snap').textContent = `Snap: ${snap.snapType}`;

      if (inter2d.isPanning) { cam2d.panX += sx - inter2d.lastScreen.x; cam2d.panY += sy - inter2d.lastScreen.y; inter2d.lastScreen = { x: sx, y: sy }; render2D(); return; }
      if (inter2d.dragging) {
        const fl = curFloor();
        if (inter2d.dragging.kind === 'furniture') {
          const f = fl.furniture.find(x => x.id === inter2d.dragging.id);
          if (f) { f.x = Math.round((world.x - inter2d.dragging.ox) * 20) / 20; f.y = Math.round((world.y - inter2d.dragging.oy) * 20) / 20; syncAll(); }
        } else if (inter2d.dragging.kind === 'column') {
          const col = fl.columns.find(x => x.id === inter2d.dragging.id);
          if (col) { col.x = Math.round((world.x - inter2d.dragging.ox) * 20) / 20; col.y = Math.round((world.y - inter2d.dragging.oy) * 20) / 20; syncAll(); }
        } else if (inter2d.dragging.kind === 'stair') {
          const st = fl.stairs.find(x => x.id === inter2d.dragging.id);
          if (st) { st.x = Math.round((world.x - inter2d.dragging.ox) * 20) / 20; st.y = Math.round((world.y - inter2d.dragging.oy) * 20) / 20; syncAll(); }
        } else if (inter2d.dragging.kind === 'opening') {
          const op = fl.openings.find(x => x.id === inter2d.dragging.id);
          const w = op && fl.walls.find(x => x.id === op.wallId);
          if (op && w) { const p = projectOnSeg(world.x, world.y, w.x1, w.y1, w.x2, w.y2); op.t = Math.max(0.08, Math.min(0.92, p.t)); syncAll(); }
        } else if (inter2d.dragging.kind === 'underlay') {
          state.underlay.ox = Number((world.x - inter2d.dragging.ox).toFixed(2));
          state.underlay.oy = Number((world.y - inter2d.dragging.oy).toFixed(2));
          document.getElementById('underlay-ox').value = state.underlay.ox;
          document.getElementById('underlay-oy').value = state.underlay.oy;
          render2D();
        }
        return;
      }
      inter2d.hoverWall = (state.tool === 'door' || state.tool === 'window') ? findClosestWall(world.x, world.y, 0.35) : null;
      render2D();
    });
    window.addEventListener('mouseup', () => { inter2d.isPanning = false; inter2d.dragging = null; });
    canvas2d.addEventListener('wheel', e => {
      e.preventDefault();
      const r = canvas2d.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, before = s2w(sx, sy);
      cam2d.zoom = Math.max(18, Math.min(240, cam2d.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
      cam2d.panX = sx - before.x * cam2d.zoom; cam2d.panY = sy - before.y * cam2d.zoom; render2D();
    }, { passive: false });
    // =========================================================================
    // 8. THREE.JS 3D STUDIO ENGINE: MULTI-STOREY, DOLLHOUSE, CEILINGS, STAIRS & ORTHO ELEVATIONS
    // =========================================================================
    const container3d = document.getElementById('container-3d');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f6);

    const perspCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 150);
    perspCamera.position.set(11.5, 9.8, 12.5);
    const orthoCamera = new THREE.OrthographicCamera(-10, 10, 8, -8, -60, 150);
    let activeCamera = perspCamera;

    const renderer3d = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer3d.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer3d.shadowMap.enabled = true; renderer3d.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer3d.toneMapping = THREE.ACESFilmicToneMapping; renderer3d.toneMappingExposure = 1.08;
    container3d.appendChild(renderer3d.domElement);

    scene.environment = new THREE.PMREMGenerator(renderer3d).fromScene(new RoomEnvironment(), 0.04).texture;

    const controls3d = new OrbitControls(activeCamera, renderer3d.domElement);
    controls3d.enableDamping = true; controls3d.dampingFactor = 0.06;
    controls3d.maxPolarAngle = Math.PI / 2 - 0.01; controls3d.target.set(0, 2.5, 0);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.85); scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xfffaf0, 1.45);
    dirLight.position.set(10, 18, 9); dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.left = -14; dirLight.shadow.camera.right = 14; dirLight.shadow.camera.top = 14; dirLight.shadow.camera.bottom = -14;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const groundGrid = new THREE.GridHelper(32, 32, 0xcbd5e1, 0xe2e8f0);
    groundGrid.position.y = -0.01; scene.add(groundGrid);

    const dynamicGroup3D = new THREE.Group(); scene.add(dynamicGroup3D);
    const wallRegistry3D = [];    // { fullGroup, stubGroup, cx, cz, floorY, floorCentroid }
    const ceilingRegistry3D = []; // { group, ceilingY }

    const contactAOGroup = new THREE.Group(); scene.add(contactAOGroup);

    // ---- PHASE 3: PROCEDURAL GLSL DYNAMIC SKY DOME ----
    const skyUniforms = {
      uTopColor:    { value: new THREE.Color(0x2563eb) },
      uHorizColor:  { value: new THREE.Color(0xdbeafe) },
      uGroundColor: { value: new THREE.Color(0xcbd5e1) },
      uSunDir:      { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
      uSunColor:    { value: new THREE.Color(0xfffbeb) },
      uNightMix:    { value: 0.0 },
    };
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(95, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms,
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor; uniform vec3 uHorizColor; uniform vec3 uGroundColor;
          uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNightMix;
          varying vec3 vWorldDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          void main() {
            vec3 d = normalize(vWorldDir);
            float h = d.y;
            vec3 col = h >= 0.0 ? mix(uHorizColor, uTopColor, pow(h, 0.55)) : mix(uHorizColor, uGroundColor, min(1.0, -h * 4.0));
            float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
            col += uSunColor * pow(sunDot, 220.0) * (1.0 - uNightMix * 0.85) * 1.4;
            col += uSunColor * pow(sunDot, 14.0) * (1.0 - uNightMix) * 0.25;
            if (uNightMix > 0.15 && h > 0.08) {
              float st = step(0.9965, hash(floor(d * 180.0)));
              col += vec3(st * uNightMix * 0.85);
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    scene.add(skyDome);

    // ---- PHASE 3: 3D SUN-PATH ARC & GROUND COMPASS RING ----
    const sunArcGroup = new THREE.Group();
    scene.add(sunArcGroup);
    const sunOrbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    sunArcGroup.add(sunOrbMesh);
    const sunArcLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0xf59e0b, dashSize: 0.45, gapSize: 0.3, transparent: true, opacity: 0.75 })
    );
    sunArcGroup.add(sunArcLine);
    const compassRingGroup = new THREE.Group();
    const cRing = new THREE.Mesh(
      new THREE.RingGeometry(11.6, 11.8, 64),
      new THREE.MeshBasicMaterial({ color: 0x64748b, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
    );
    cRing.rotation.x = -Math.PI / 2; cRing.position.y = 0.02;
    compassRingGroup.add(cRing);
    const nCone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 4), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    nCone.rotation.x = -Math.PI / 2; nCone.position.set(0, 0.08, -12.3);
    compassRingGroup.add(nCone);
    sunArcGroup.add(compassRingGroup);

    // ---- PHASE 3: CONTACT AO TEXTURE & CLAY MODEL MATERIAL ----
    function makeContactAOTexture() {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(64, 64, 18, 64, 64, 64);
      grad.addColorStop(0, 'rgba(10,15,28,0.65)');
      grad.addColorStop(0.65, 'rgba(10,15,28,0.28)');
      grad.addColorStop(1, 'rgba(10,15,28,0.0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      return t;
    }
    const contactAOMat = new THREE.MeshBasicMaterial({
      map: makeContactAOTexture(), transparent: true, opacity: 0.55, depthWrite: false,
    });
    const clayModelMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.82, metalness: 0.02 });
    const claySavedMats = new Map();

    // ---- PHASE 3: REAL SOLAR POSITION CALCULATOR ----
    function computeSolarPosition(timeHours, season, latDeg, northDeg) {
      const declDeg = season === 'summer' ? 23.44 : (season === 'winter' ? -23.44 : 0);
      const lat = (latDeg * Math.PI) / 180;
      const decl = (declDeg * Math.PI) / 180;
      const ha = ((timeHours - 12) * 15 * Math.PI) / 180;
      const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
      const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
      const cosAz = (Math.sin(decl) - Math.sin(alt) * Math.sin(lat)) / (Math.cos(alt) * Math.cos(lat) + 1e-6);
      let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
      if (ha > 0) az = Math.PI * 2 - az; // Afternoon = West
      const worldAz = az + (northDeg * Math.PI) / 180;
      const r = 16;
      const y = r * Math.sin(alt);
      const horiz = r * Math.cos(alt);
      const x = horiz * Math.sin(worldAz);
      const z = -horiz * Math.cos(worldAz);
      return { altDeg: (alt * 180) / Math.PI, azDeg: (az * 180) / Math.PI, vec: new THREE.Vector3(x, y, z) };
    }

    function updateSunAndAtmosphere(rebuildIfLightChanged = false) {
      const s = state.sun;
      const sol = computeSolarPosition(s.timeHours, s.season, s.latitude, s.northAngle);
      const alt = sol.altDeg;

      const autoNight = alt < 8;
      const wantEvening = s.interiorLights === 'on' ? true : (s.interiorLights === 'off' ? false : autoNight);
      const eveningChanged = state.isEvening !== wantEvening;
      state.isEvening = wantEvening;

      dirLight.position.copy(sol.vec);
      skyUniforms.uSunDir.value.copy(sol.vec).normalize();

      const isBlueprint = state.blueprintMode && state.projectionMode !== 'persp';
      skyDome.visible = !isBlueprint;

      if (isBlueprint) {
        scene.background = new THREE.Color(0x0c192c);
        hemiLight.intensity = 1.2; dirLight.intensity = 0.6;
      } else if (alt < -2) {
        skyUniforms.uTopColor.value.setHex(0x020617);
        skyUniforms.uHorizColor.value.setHex(0x0f172a);
        skyUniforms.uGroundColor.value.setHex(0x0b1120);
        skyUniforms.uSunColor.value.setHex(0x93c5fd);
        skyUniforms.uNightMix.value = 1.0;
        dirLight.intensity = 0.22; dirLight.color.setHex(0x93c5fd);
        hemiLight.intensity = 0.26;
      } else if (alt < 16) {
        const t = Math.max(0, (alt + 2) / 18);
        skyUniforms.uTopColor.value.setHex(0x1e3a8a).lerp(new THREE.Color(0x3b82f6), t);
        skyUniforms.uHorizColor.value.setHex(0xf97316).lerp(new THREE.Color(0xfde68a), t);
        skyUniforms.uGroundColor.value.setHex(0x334155).lerp(new THREE.Color(0x94a3b8), t);
        skyUniforms.uSunColor.value.setHex(0xfb923c);
        skyUniforms.uNightMix.value = Math.max(0, 1 - t * 1.4);
        dirLight.intensity = 0.55 + t * 0.9; dirLight.color.setHex(0xffb76b).lerp(new THREE.Color(0xfff1d0), t);
        hemiLight.intensity = 0.4 + t * 0.4;
      } else {
        skyUniforms.uTopColor.value.setHex(0x2563eb);
        skyUniforms.uHorizColor.value.setHex(0xdbeafe);
        skyUniforms.uGroundColor.value.setHex(0xcbd5e1);
        skyUniforms.uSunColor.value.setHex(0xfffbeb);
        skyUniforms.uNightMix.value = 0.0;
        dirLight.intensity = 1.45; dirLight.color.setHex(0xfffaf0);
        hemiLight.intensity = 0.85;
      }

      sunArcGroup.visible = s.showArc3D && state.projectionMode === 'persp' && !state.fp.active;
      compassRingGroup.rotation.y = -(s.northAngle * Math.PI) / 180;
      sunOrbMesh.position.copy(sol.vec);
      sunOrbMesh.visible = alt > -3;
      const pts = [];
      for (let h = 5; h <= 20; h += 0.5) {
        const p = computeSolarPosition(h, s.season, s.latitude, s.northAngle);
        if (p.altDeg >= -1) pts.push(p.vec);
      }
      sunArcLine.geometry.setFromPoints(pts);
      sunArcLine.computeLineDistances();

      const hh = Math.floor(s.timeHours), mm = Math.round((s.timeHours - hh) * 60);
      const timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      const phase = alt < -2 ? 'Night' : (alt < 12 ? (s.timeHours < 12 ? 'Dawn / Golden' : 'Golden Sunset') : (alt > 45 ? 'Midday' : 'Daylight'));
      const elTime = document.getElementById('sun-time-label');
      if (elTime) elTime.textContent = timeStr;
      const elPhase = document.getElementById('sun-readout-phase');
      if (elPhase) elPhase.textContent = `${phase} • ${timeStr}`;
      const elAng = document.getElementById('sun-readout-angles');
      if (elAng) elAng.textContent = `Alt ${Math.round(alt)}° • Az ${Math.round(sol.azDeg)}°`;
      const needle = document.getElementById('north-needle');
      if (needle) needle.style.transform = `rotate(${s.northAngle}deg)`;

      if (eveningChanged && rebuildIfLightChanged) rebuild3DScene();
    }

    function applyClayModelMode(enable) {
      dynamicGroup3D.traverse(obj => {
        if (!obj.isMesh) return;
        if (enable) {
          if (!claySavedMats.has(obj.uuid)) claySavedMats.set(obj.uuid, obj.material);
          obj.material = clayModelMat;
        } else if (claySavedMats.has(obj.uuid)) {
          obj.material = claySavedMats.get(obj.uuid);
        }
      });
    }

    const feedbackBox = new THREE.BoxHelper(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)), 0xef4444);
    feedbackBox.visible = false; scene.add(feedbackBox);

    const transformControls = new TransformControls(activeCamera, renderer3d.domElement);
    transformControls.showY = false;
    transformControls.addEventListener('dragging-changed', e => {
      controls3d.enabled = !e.value;
      if (e.value) saveHistory();
      else { feedbackBox.visible = false; document.getElementById('badge-3d-snap').classList.add('hidden'); document.getElementById('badge-3d-collide').classList.add('hidden'); }
    });

    transformControls.addEventListener('objectChange', () => {
      const obj = transformControls.object;
      if (!obj || !obj.userData.furnId) return;
      const fl = state.floors[obj.userData.floorIdx ?? state.activeFloorIndex];
      const item = fl && fl.furniture.find(x => x.id === obj.userData.furnId);
      if (!item) return;
      const tpl = CATALOG.find(c => c.type === item.type);
      const baseY = getFloorBaseY(obj.userData.floorIdx ?? state.activeFloorIndex);

      let nx = obj.position.x, nz = obj.position.z, ny = Math.max(0, obj.position.y - baseY), nrot = -obj.rotation.y;
      let snappedLabel = null;

      if (state.wallSnap3D && state.gizmoMode === 'translate') {
        let bestWall = null, bestD = 0.35;
        for (const w of fl.walls) {
          const p = projectOnSeg(nx, nz, w.x1, w.y1, w.x2, w.y2);
          const halfD = item.depth / 2 + w.thickness / 2;
          const gap = Math.abs(p.dist - halfD);
          if (gap < bestD && p.t > 0.02 && p.t < 0.98) { bestD = gap; bestWall = { w, p, halfD }; }
        }
        if (bestWall) {
          const { w, p, halfD } = bestWall;
          const vx = nx - p.x, vz = nz - p.y, vl = Math.hypot(vx, vz) || 1;
          const sx = vx / vl, sz = vz / vl;
          nx = p.x + sx * halfD; nz = p.y + sz * halfD;
          const wallAng = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
          const cross = (w.x2 - w.x1) * sz - (w.y2 - w.y1) * sx;
          nrot = cross >= 0 ? wallAng : wallAng + Math.PI;
          obj.position.x = nx; obj.position.z = nz; obj.rotation.y = -nrot;
          snappedLabel = 'Wall-Snapped';
        }
      }

      if (state.autoStack3D && !state.freeY && tpl?.stackable && state.gizmoMode === 'translate') {
        let stackedY = 0;
        for (const other of fl.furniture) {
          if (other.id === item.id) continue;
          const otpl = CATALOG.find(c => c.type === other.type);
          if (!otpl?.support) continue;
          const dx = nx - other.x, dy = nz - other.y, c = Math.cos(-other.rotation), s = Math.sin(-other.rotation);
          if (Math.abs(dx * c - dy * s) <= other.width / 2 && Math.abs(dx * s + dy * c) <= other.depth / 2) {
            const top = (other.elevation || 0) + (otpl.topY || other.height) * (other.height / (other.baseHeight || other.height));
            if (top > stackedY) stackedY = top;
          }
        }
        ny = Number(stackedY.toFixed(2)); obj.position.y = baseY + ny;
        if (ny > 0.05) snappedLabel = 'Stacked on Surface';
      } else if (!state.freeY && state.gizmoMode === 'translate') {
        obj.position.y = baseY + (item.elevation || 0); ny = item.elevation || 0;
      }

      item.x = Number(nx.toFixed(2)); item.y = Number(nz.toFixed(2));
      item.elevation = Number(ny.toFixed(2)); item.rotation = nrot;
      render2D(); updateInspector();
    });
    scene.add(transformControls);

    function attachGizmo(obj) {
      transformControls.camera = activeCamera;
      transformControls.attach(obj);
      transformControls.setMode(state.gizmoMode);
      transformControls.showY = state.gizmoMode === 'rotate' ? true : state.freeY;
      transformControls.showX = state.gizmoMode === 'translate';
      transformControls.showZ = state.gizmoMode === 'translate';
      document.getElementById('gizmo-bar').classList.remove('hidden');
    }

    function detachGizmo() {
      transformControls.detach(); feedbackBox.visible = false;
      document.getElementById('gizmo-bar').classList.add('hidden');
    }

    function updateLighting() {
      renderer3d.toneMappingExposure = state.render.exposure;
      updateSunAndAtmosphere(false);
    }

    // ---- BUILD PARAMETRIC 3D STAIRCASE ----
    function buildStair3D(st, floorHeight, baseY) {
      const m = getStairMetrics(st, floorHeight);
      const g = new THREE.Group();
      g.position.set(st.x, baseY, st.y);
      g.rotation.y = -(st.rotation || 0);
      if (st.flip) g.scale.x = -1;

      const treadMat = st.style === 'concrete-steel' ? getWallMat('concrete') : (st.style === 'marble-brass' ? MATS.marble : MATS.oak);
      const railMat  = st.style === 'concrete-steel' ? MATS.metalDk : (st.style === 'marble-brass' ? MATS.brass : MATS.glass);
      const postMat  = st.style === 'marble-brass' ? MATS.brass : MATS.metalDk;

      const addStep = (x, y, z, w, d) => {
        addMesh(g, new THREE.BoxGeometry(w, 0.055, d), treadMat, x, y, z);
        addMesh(g, new THREE.BoxGeometry(w - 0.04, m.riserH, 0.025), MATS.metalDk, x, y - m.riserH / 2, z - d / 2);
      };

      if (st.type === 'straight') {
        for (let i = 0; i < m.risers; i++) {
          const y = (i + 1) * m.riserH, z = m.totalD / 2 - (i + 0.5) * m.tread;
          addStep(0, y, z, m.fw, m.tread);
        }
        // Handrail panels
        for (const sx of [-m.fw / 2 + 0.02, m.fw / 2 - 0.02]) {
          addMesh(g, new THREE.BoxGeometry(0.03, 0.95, 0.03), postMat, sx, 0.5, m.totalD / 2 - 0.1);
          addMesh(g, new THREE.BoxGeometry(0.03, 0.95, 0.03), postMat, sx, floorHeight + 0.45, -m.totalD / 2 + 0.1);
          const slopeLen = Math.hypot(m.totalD, floorHeight), ang = Math.atan2(floorHeight, m.totalD);
          addMesh(g, new THREE.BoxGeometry(0.025, 0.85, slopeLen), railMat, sx, floorHeight / 2 + 0.45, 0, ang);
        }
      } else if (st.type === 'l-shaped') {
        const r1 = Math.floor(m.risers * 0.55), r2 = m.risers - r1;
        const xF1 = -m.totalW / 2 + m.fw / 2;
        for (let i = 0; i < r1; i++) {
          const y = (i + 1) * m.riserH, z = m.totalD / 2 - (i + 0.5) * m.tread;
          addStep(xF1, y, z, m.fw, m.tread);
        }
        // Intermediate Landing
        const landY = r1 * m.riserH, landZ = -m.totalD / 2 + m.fw / 2;
        addMesh(g, new THREE.BoxGeometry(m.fw, 0.12, m.fw), treadMat, xF1, landY, landZ);
        // Second Flight (90 deg turn to +X)
        for (let i = 0; i < r2; i++) {
          const y = landY + (i + 1) * m.riserH, x = -m.totalW / 2 + m.fw + (i + 0.5) * m.tread;
          addStep(x, y, landZ, m.tread, m.fw);
        }
        // Glass / Steel Guardrails along outer edges
        addMesh(g, new THREE.BoxGeometry(0.03, 0.9, m.totalD), railMat, -m.totalW / 2, floorHeight * 0.45, 0);
        addMesh(g, new THREE.BoxGeometry(m.totalW, 0.9, 0.03), railMat, 0, floorHeight * 0.72, -m.totalD / 2);
      } else {
        // U-Shaped 180° Switchback
        const r1 = Math.ceil(m.risers / 2), r2 = m.risers - r1;
        const x1 = -m.totalW / 2 + m.fw / 2, x2 = m.totalW / 2 - m.fw / 2;
        for (let i = 0; i < r1; i++) addStep(x1, (i + 1) * m.riserH, m.totalD / 2 - (i + 0.5) * m.tread, m.fw, m.tread);
        const landY = r1 * m.riserH, landZ = -m.totalD / 2 + m.fw / 2;
        addMesh(g, new THREE.BoxGeometry(m.totalW, 0.12, m.fw), treadMat, 0, landY, landZ);
        for (let i = 0; i < r2; i++) addStep(x2, landY + (i + 1) * m.riserH, landZ + m.fw / 2 + (i + 0.5) * m.tread, m.fw, m.tread);
        addMesh(g, new THREE.BoxGeometry(0.03, 0.9, m.totalD), railMat, -m.totalW / 2, floorHeight * 0.45, 0);
        addMesh(g, new THREE.BoxGeometry(0.03, 0.9, m.totalD), railMat, m.totalW / 2, floorHeight * 0.72, 0);
      }
      return g;
    }

    // ---- REBUILD MULTI-STOREY 3D SCENE ----
    function rebuild3DScene() {
      const prevSel = state.selected;
      transformControls.detach();
      while (dynamicGroup3D.children.length) dynamicGroup3D.remove(dynamicGroup3D.children[0]);
      while (contactAOGroup.children.length) contactAOGroup.remove(contactAOGroup.children[0]);
      claySavedMats.clear();
      wallRegistry3D.length = 0;
      ceilingRegistry3D.length = 0;

      const indices = state.showAllFloors3D ? state.floors.map((_, i) => i) : [state.activeFloorIndex];

      for (const flIdx of indices) {
        const fl = state.floors[flIdx];
        const baseY = getFloorBaseY(flIdx);
        const belowFl = flIdx > 0 ? state.floors[flIdx - 1] : null;

        // Compute floor centroid for Dollhouse Auto-Cutaway
        let fcx = 0, fcz = 0;
        if (fl.walls.length) {
          fl.walls.forEach(w => { fcx += (w.x1 + w.x2) / 2; fcz += (w.y1 + w.y2) / 2; });
          fcx /= fl.walls.length; fcz /= fl.walls.length;
        }
        const floorCentroid = new THREE.Vector3(fcx, baseY, fcz);

        // 1. Per-Room Floors + Inter-Floor Structural Concrete Slab with Automatic Stairwell Cutouts
        for (const rm of fl.rooms) {
          if (rm.points.length < 3) continue;
          const shape = new THREE.Shape();
          rm.points.forEach((p, i) => i === 0 ? shape.moveTo(p.x, -p.y) : shape.lineTo(p.x, -p.y));
          shape.closePath();

          // Cut stairwell holes for staircases rising from floor below
          if (belowFl && belowFl.stairs && belowFl.stairs.length) {
            for (const st of belowFl.stairs) {
              if (!pointInPoly(st.x, st.y, rm.points)) continue;
              const m = getStairMetrics(st, belowFl.height);
              const hw = m.totalW / 2, hd = m.totalD / 2, c = Math.cos(st.rotation || 0), s = Math.sin(st.rotation || 0);
              const hole = new THREE.Path();
              [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].forEach(([lx, ly], idx) => {
                const wx = st.x + lx * c - ly * s, wy = st.y + lx * s + ly * c;
                idx === 0 ? hole.moveTo(wx, -wy) : hole.lineTo(wx, -wy);
              });
              hole.closePath();
              shape.holes.push(hole);
            }
          }

          // Finish Floor Surface
          const geo = new THREE.ShapeGeometry(shape);
          const pos = geo.attributes.position, uv = geo.attributes.uv;
          for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
          uv.needsUpdate = true; geo.rotateX(-Math.PI / 2);
          const fin = FLOOR_FINISHES.find(f => f.id === rm.floorFinish) || FLOOR_FINISHES[0];
          const fMesh = new THREE.Mesh(geo, fin.mat);
          fMesh.position.y = baseY + 0.005; fMesh.receiveShadow = true;
          dynamicGroup3D.add(fMesh);

          // Extruded Structural Concrete Slab for upper levels
          if (flIdx > 0) {
            const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: fl.slabThickness || 0.18, bevelEnabled: false });
            slabGeo.rotateX(Math.PI / 2);
            const slabMesh = new THREE.Mesh(slabGeo, getWallMat('concrete'));
            slabMesh.position.y = baseY; slabMesh.castShadow = true; slabMesh.receiveShadow = true;
            dynamicGroup3D.add(slabMesh);
          }

          // Smart Ceiling Slab + Optional False Ceiling & Warm LED Cove
          const ceilGroup = new THREE.Group();
          const ceilY = baseY + fl.height - (fl.slabThickness || 0.18);
          const cGeo = new THREE.ShapeGeometry(shape); cGeo.rotateX(Math.PI / 2);
          const cMesh = new THREE.Mesh(cGeo, getWallMat('white'));
          cMesh.position.y = ceilY; ceilGroup.add(cMesh);

          if (state.falseCeilingCove && rm.area > 4.0) {
            // Recessed perimeter cove glow ring & spotlights
            const coveMat = new THREE.MeshStandardMaterial({ color: 0xfff8e7, emissive: 0xffc978, emissiveIntensity: state.isEvening ? 2.4 : 0.45 });
            const dropY = ceilY - 0.14;
            const soffit = new THREE.Mesh(new THREE.RingGeometry(Math.min(1.6, Math.sqrt(rm.area) * 0.34), Math.min(2.1, Math.sqrt(rm.area) * 0.44), 4), getWallMat('white'));
            soffit.rotation.x = Math.PI / 2; soffit.rotation.z = Math.PI / 4; soffit.position.set(rm.cx, dropY, rm.cy);
            ceilGroup.add(soffit);
            const led = new THREE.Mesh(new THREE.RingGeometry(Math.min(1.52, Math.sqrt(rm.area) * 0.32), Math.min(1.6, Math.sqrt(rm.area) * 0.34), 4), coveMat);
            led.rotation.x = Math.PI / 2; led.rotation.z = Math.PI / 4; led.position.set(rm.cx, dropY + 0.02, rm.cy);
            ceilGroup.add(led);
            if (state.isEvening) {
              const pt = new THREE.PointLight(0xffd28a, 1.8, 7.5); pt.position.set(rm.cx, dropY - 0.2, rm.cy); ceilGroup.add(pt);
            }
          }
          dynamicGroup3D.add(ceilGroup);
          ceilingRegistry3D.push({ group: ceilGroup, ceilingY: ceilY });
        }

        // 2. Walls (Full + 0.38m Dollhouse Cutaway Stub)
        for (const w of fl.walls) buildWall3DWithCutaway(w, fl, baseY, floorCentroid);

        // 3. Structural RCC Columns
        for (const col of (fl.columns || [])) {
          const cMat = getWallMat(col.finish || 'concrete');
          const cGeo = col.shape === 'circle'
            ? new THREE.CylinderGeometry(col.width / 2, col.width / 2, fl.height, 20)
            : new THREE.BoxGeometry(col.width, fl.height, col.depth);
          const cm = new THREE.Mesh(cGeo, cMat);
          cm.position.set(col.x, baseY + fl.height / 2, col.y);
          cm.rotation.y = -(col.rotation || 0);
          cm.castShadow = true; cm.receiveShadow = true;
          dynamicGroup3D.add(cm);
        }

        // 4. Parametric Staircases
        for (const st of (fl.stairs || [])) dynamicGroup3D.add(buildStair3D(st, fl.height, baseY));

        // 5. Furniture + Procedural Contact AO Shadows
        for (const f of fl.furniture) {
          const fg = buildProceduralModel(f.type, f.finish, f.customColor, state.isEvening);
          fg.scale.set(f.width / (f.baseWidth || f.width), f.height / (f.baseHeight || f.height), f.depth / (f.baseDepth || f.depth));
          fg.position.set(f.x, baseY + (f.elevation || 0), f.y);
          fg.rotation.y = -f.rotation;
          fg.userData = { furnId: f.id, floorIdx: flIdx };
          dynamicGroup3D.add(fg);

          // Soft Ground Contact AO Plane beneath non-rug floor items
          if (f.type !== 'sofa-rug' && (f.elevation || 0) < 0.05) {
            const ao = new THREE.Mesh(new THREE.PlaneGeometry(f.width * 1.22, f.depth * 1.22), contactAOMat);
            ao.rotation.x = -Math.PI / 2; ao.rotation.z = f.rotation;
            ao.position.set(f.x, baseY + 0.009, f.y);
            contactAOGroup.add(ao);
          }
          if (prevSel?.kind === 'furniture' && prevSel.id === f.id && flIdx === state.activeFloorIndex) attachGizmo(fg);
        }
      }

      // 6. Roof Slab & 0.9m Parapet Rim on Top Floor when viewing All Floors or Elevations
      if (state.showAllFloors3D || state.projectionMode !== 'persp') {
        const topFl = state.floors[state.floors.length - 1];
        const roofY = getFloorBaseY(state.floors.length);
        for (const w of topFl.walls.filter(x => x.type === 'exterior')) {
          const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy);
          if (len < 0.1) continue;
          const pm = new THREE.Mesh(new THREE.BoxGeometry(len + w.thickness, 0.9, w.thickness), getWallMat('white'));
          pm.position.set((w.x1 + w.x2) / 2, roofY + 0.45, (w.y1 + w.y2) / 2);
          pm.rotation.y = -Math.atan2(dy, dx);
          pm.castShadow = true; pm.receiveShadow = true;
          const pWrap = new THREE.Group(); pWrap.add(pm);
          dynamicGroup3D.add(pWrap);
          ceilingRegistry3D.push({ group: pWrap, ceilingY: roofY });
        }
      }

      contactAOGroup.visible = state.render.contactAO;
      contactAOMat.opacity = state.render.aoIntensity;
      if (state.render.preset === 'clay') applyClayModelMode(true);
      updateDollhouseAndCeilings();
    }

    function buildWall3DWithCutaway(wall, floor, baseY, floorCentroid) {
      const dx = wall.x2 - wall.x1, dy = wall.y2 - wall.y1, len = Math.hypot(dx, dy);
      if (len < 0.05) return;
      const fullGroup = new THREE.Group(), stubGroup = new THREE.Group();
      const ang = -Math.atan2(dy, dx);
      fullGroup.position.set(wall.x1, baseY, wall.y1); fullGroup.rotation.y = ang;
      stubGroup.position.set(wall.x1, baseY, wall.y1); stubGroup.rotation.y = ang;

      const t = wall.thickness, h = wall.height || floor.height;
      const matA = getWallMat(wall.finishA || 'cream'), matB = getWallMat(wall.finishB || 'white');
      const wallMats = [MATS.wallCap, MATS.wallCap, MATS.wallCap, MATS.wallCap, matA, matB];
      const stubCapMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
      const stubMats = [MATS.wallCap, MATS.wallCap, stubCapMat, MATS.wallCap, matA, matB];

      // 0.38m Cutaway Stub
      const stubMesh = new THREE.Mesh(new THREE.BoxGeometry(len + t * 0.5, 0.38, t), stubMats);
      stubMesh.position.set(len / 2, 0.19, 0); stubMesh.castShadow = true; stubMesh.receiveShadow = true;
      stubGroup.add(stubMesh);

      const ops = floor.openings.filter(o => o.wallId === wall.id)
        .map(o => ({ ...o, start: Math.max(0, o.t * len - o.width / 2), end: Math.min(len, o.t * len + o.width / 2) }))
        .sort((a, b) => a.start - b.start);

      const box = (bw, bh, bd, x, y, z, mat) => {
        if (bw <= 0.005 || bh <= 0.005) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
        m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; fullGroup.add(m);
      };

      let cur = 0;
      for (const op of ops) {
        if (op.start > cur + 0.01) {
          const sw = op.start - cur;
          box(sw, h, t, cur + sw / 2, h / 2, 0, wallMats);
          box(sw, 0.09, t + 0.016, cur + sw / 2, 0.045, 0, MATS.baseboard);
        }
        const ow = op.end - op.start, oc = (op.start + op.end) / 2;
        if (op.type === 'door') {
          const dh = Math.min(op.height, h - 0.1);
          box(ow, h - dh, t, oc, dh + (h - dh) / 2, 0, wallMats);
          box(0.045, dh, t + 0.02, op.start + 0.022, dh / 2, 0, MATS.walnut);
          box(0.045, dh, t + 0.02, op.end - 0.022, dh / 2, 0, MATS.walnut);
          box(ow, 0.045, t + 0.02, oc, dh - 0.022, 0, MATS.walnut);
          const piv = new THREE.Group(); piv.position.set(op.start + 0.045, 0, 0); piv.rotation.y = op.flip ? 0.45 : -0.45;
          const lw = Math.max(0.2, ow - 0.09);
          addMesh(piv, new THREE.BoxGeometry(lw, dh - 0.045, 0.04), MATS.doorWood, lw / 2, (dh - 0.045) / 2, 0);
          addMesh(piv, new THREE.BoxGeometry(0.11, 0.02, 0.08), MATS.brass, lw - 0.1, 1.0, 0);
          fullGroup.add(piv);
        } else {
          const sh = Math.min(op.sillHeight, h - 0.5), wh = Math.min(op.height, h - sh - 0.1), topY = sh + wh;
          box(ow, sh, t, oc, sh / 2, 0, wallMats);
          box(ow, h - topY, t, oc, topY + (h - topY) / 2, 0, wallMats);
          box(0.045, wh, t + 0.02, op.start + 0.022, sh + wh / 2, 0, MATS.metalDk);
          box(0.045, wh, t + 0.02, op.end - 0.022, sh + wh / 2, 0, MATS.metalDk);
          box(ow, 0.045, t + 0.02, oc, sh + 0.022, 0, MATS.metalDk);
          box(ow, 0.045, t + 0.02, oc, topY - 0.022, 0, MATS.metalDk);
          addMesh(fullGroup, new THREE.BoxGeometry(ow - 0.09, wh - 0.09, 0.015), MATS.glass, oc, sh + wh / 2, 0, 0, 0, 0, false);
        }
        cur = op.end;
      }
      if (len - cur > 0.01) {
        const sw = len - cur;
        box(sw, h, t, cur + sw / 2, h / 2, 0, wallMats);
        box(sw, 0.09, t + 0.016, cur + sw / 2, 0.045, 0, MATS.baseboard);
      }

      dynamicGroup3D.add(fullGroup); dynamicGroup3D.add(stubGroup);
      wallRegistry3D.push({ fullGroup, stubGroup, cx: (wall.x1 + wall.x2) / 2, cz: (wall.y1 + wall.y2) / 2, floorY: baseY, floorCentroid });
    }

    // ---- AUTO-CUTAWAY DOLLHOUSE & SMART CEILING VISIBILITY ----
    function updateDollhouseAndCeilings() {
      const isOrtho = state.projectionMode !== 'persp';
      const camPos = activeCamera.position;

      for (const w of wallRegistry3D) {
        let cut = false;
        if (!isOrtho) {
          if (state.wallCutawayMode === 'low') cut = true;
          else if (state.wallCutawayMode === 'dollhouse') {
            const wx = w.cx - w.floorCentroid.x, wz = w.cz - w.floorCentroid.z;
            const cx = camPos.x - w.floorCentroid.x, cz = camPos.z - w.floorCentroid.z;
            if ((wx * cx + wz * cz) > 0.25 && camPos.y > w.floorY + 0.5) cut = true;
          }
        }
        w.fullGroup.visible = !cut;
        w.stubGroup.visible = cut;
      }

      for (const c of ceilingRegistry3D) {
        if (isOrtho && state.projectionMode !== 'top') c.group.visible = true;
        else if (state.ceilingMode === 'off' || state.projectionMode === 'top') c.group.visible = false;
        else if (state.ceilingMode === 'show') c.group.visible = true;
        else c.group.visible = camPos.y < c.ceilingY - 0.1; // Auto: hidden when orbiting above
      }
    }

    // ---- TRUE ORTHOGRAPHIC ELEVATIONS & ARCHITECTURAL DATUM OVERLAY ----
    function setProjectionMode(mode) {
      state.projectionMode = mode;
      document.querySelectorAll('.elev-btn').forEach(b => b.classList.toggle('active', b.dataset.proj === mode));
      const r = container3d.getBoundingClientRect(), aspect = (r.width || 1) / (r.height || 1);
      const totalH = getFloorBaseY(state.floors.length) + 0.9;
      const midY = totalH / 2;

      if (mode === 'persp') {
        activeCamera = perspCamera;
        controls3d.object = perspCamera;
        controls3d.enableRotate = true;
        controls3d.target.set(0, midY * 0.7, 0);
        document.getElementById('badge-3d-mode').textContent = '3D STUDIO';
        document.getElementById('elev-datum-overlay').classList.add('hidden');
      } else {
        activeCamera = orthoCamera;
        const frustumH = Math.max(10.5, totalH * 1.65);
        orthoCamera.top = frustumH / 2; orthoCamera.bottom = -frustumH / 2;
        orthoCamera.left = (-frustumH * aspect) / 2; orthoCamera.right = (frustumH * aspect) / 2;
        orthoCamera.zoom = 1; orthoCamera.updateProjectionMatrix();
        controls3d.object = orthoCamera;
        controls3d.enableRotate = false;
        controls3d.target.set(0, mode === 'top' ? 0 : midY, 0);
        const distOrtho = 24;
        if (mode === 'front') orthoCamera.position.set(0, midY, distOrtho);
        if (mode === 'rear')  orthoCamera.position.set(0, midY, -distOrtho);
        if (mode === 'left')  orthoCamera.position.set(-distOrtho, midY, 0);
        if (mode === 'right') orthoCamera.position.set(distOrtho, midY, 0);
        if (mode === 'top')   orthoCamera.position.set(0, distOrtho, 0.01);
        orthoCamera.lookAt(controls3d.target);
        const titles = { front: 'SOUTH ELEVATION — ORTHO', rear: 'NORTH ELEVATION — ORTHO', left: 'WEST ELEVATION — ORTHO', right: 'EAST ELEVATION — ORTHO', top: 'ROOF PLAN — ORTHO' };
        document.getElementById('badge-3d-mode').textContent = titles[mode];
      }
      controls3d.update();
      updateLighting();
      updateDollhouseAndCeilings();
      renderElevationDatumSVG();
    }

    function renderElevationDatumSVG() {
      const svg = document.getElementById('elev-datum-overlay');
      const isSide = ['front', 'rear', 'left', 'right'].includes(state.projectionMode);
      if (!isSide) { svg.classList.add('hidden'); return; }
      svg.classList.remove('hidden');
      const r = container3d.getBoundingClientRect();
      if (!r.width || !r.height) return;

      const levels = [{ label: 'GL', y: 0 }];
      let acc = 0;
      state.floors.forEach((fl, i) => {
        acc += fl.height;
        levels.push({ label: i === state.floors.length - 1 ? 'ROOF' : `FFL ${i + 1}`, y: acc });
      });
      levels.push({ label: 'PARAPET', y: acc + 0.9 });

      const strokeCol = state.blueprintMode ? '#38bdf8' : '#334155';
      const textCol = state.blueprintMode ? '#e0f2fe' : '#0f172a';
      const pillBg = state.blueprintMode ? 'rgba(12,25,44,0.88)' : 'rgba(255,255,255,0.88)';
      let html = '';

      for (const lv of levels) {
        const v = new THREE.Vector3(0, lv.y, 0).project(orthoCamera);
        const sy = (1 - v.y) * 0.5 * r.height;
        if (sy < 20 || sy > r.height - 20) continue;
        const valText = lv.y === 0 ? '±0.00m' : `+${formatLen(lv.y)}`;
        html += `<line x1="20" y1="${sy}" x2="${r.width - 118}" y2="${sy}" stroke="${strokeCol}" stroke-width="1" stroke-dasharray="6,4" opacity="0.65"/>`;
        html += `<rect x="${r.width - 114}" y="${sy - 10}" width="106" height="20" rx="4" fill="${pillBg}" stroke="${strokeCol}" stroke-width="1"/>`;
        html += `<text x="${r.width - 61}" y="${sy + 3.5}" text-anchor="middle" fill="${textCol}" font-size="9.5" font-weight="700" font-family="Inter, monospace">${lv.label} ${valText}</text>`;
      }
      svg.innerHTML = html;
    }

    controls3d.addEventListener('change', () => {
      updateDollhouseAndCeilings();
      if (state.projectionMode !== 'persp') renderElevationDatumSVG();
    });

    const raycaster = new THREE.Raycaster();
    let down3d = { x: 0, y: 0 };
    renderer3d.domElement.addEventListener('pointerdown', e => { down3d = { x: e.clientX, y: e.clientY }; });
    renderer3d.domElement.addEventListener('pointerup', e => {
      if (transformControls.dragging || Math.hypot(e.clientX - down3d.x, e.clientY - down3d.y) > 5) return;
      const r = renderer3d.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, activeCamera);
      const hits = raycaster.intersectObjects(dynamicGroup3D.children, true);
      for (const h of hits) {
        let obj = h.object;
        while (obj && !obj.userData.furnId) obj = obj.parent;
        if (obj && obj.userData.furnId) {
          if (obj.userData.floorIdx !== undefined && obj.userData.floorIdx !== state.activeFloorIndex) {
            state.activeFloorIndex = obj.userData.floorIdx; renderFloorTabs();
          }
          state.selected = { kind: 'furniture', id: obj.userData.furnId };
          updateInspector(); attachGizmo(obj); render2D(); return;
        }
      }
    });

    function resize3D() {
      const r = container3d.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const aspect = r.width / r.height;
      perspCamera.aspect = aspect; perspCamera.updateProjectionMatrix();
      const fh = orthoCamera.top - orthoCamera.bottom;
      orthoCamera.left = (-fh * aspect) / 2; orthoCamera.right = (fh * aspect) / 2;
      orthoCamera.updateProjectionMatrix();
      renderer3d.setSize(r.width, r.height);
      if (state.projectionMode !== 'persp') renderElevationDatumSVG();
    }


    // =========================================================================
    // 8B. PHASE 3: FIRST-PERSON WALKTHROUGH ENGINE (COLLISION + STAIR CLIMBING)
    // =========================================================================
    function populateTeleportMenu() {
      const sel = document.getElementById('fp-teleport');
      sel.innerHTML = '<option value="">Teleport to...</option><option value="ext">Front Exterior</option>';
      state.floors.forEach((fl, fi) => {
        fl.rooms.forEach(rm => {
          const opt = document.createElement('option');
          opt.value = `${fi}|${rm.cx.toFixed(2)}|${rm.cy.toFixed(2)}`;
          opt.textContent = `${fl.name} — ${rm.name}`;
          sel.appendChild(opt);
        });
      });
    }

    function enterWalkthrough() {
      if (state.fp.active) return exitWalkthrough();
      if (state.viewMode === '2d') setViewMode('3d');
      if (state.projectionMode !== 'persp') setProjectionMode('persp');
      detachGizmo();

      state.fp.savedCutaway = state.wallCutawayMode;
      state.fp.savedCeiling = state.ceilingMode;
      state.wallCutawayMode = 'full';
      state.ceilingMode = 'show';
      state.fp.active = true;
      controls3d.enabled = false;

      const fl = curFloor(), baseY = getFloorBaseY(state.activeFloorIndex);
      const rm0 = fl.rooms[0];
      state.fp.pos.set(rm0 ? rm0.cx : 0, baseY + state.fp.eyeHeight, rm0 ? rm0.cy + 0.8 : 2.0);
      state.fp.yaw = 0; state.fp.pitch = 0; state.fp.vel.set(0, 0, 0);

      populateTeleportMenu();
      document.getElementById('fp-hud').classList.remove('hidden');
      document.getElementById('btn-walkthrough').classList.add('active');
      document.getElementById('badge-3d-mode').textContent = 'FIRST-PERSON WALKTHROUGH';
      updateDollhouseAndCeilings();
      updateSunAndAtmosphere(false);
      showToast('Walkthrough ON — WASD to move, drag or click to look');
    }

    function exitWalkthrough() {
      if (!state.fp.active) return;
      state.fp.active = false;
      if (document.pointerLockElement === renderer3d.domElement) document.exitPointerLock();
      state.wallCutawayMode = state.fp.savedCutaway;
      state.ceilingMode = state.fp.savedCeiling;
      controls3d.enabled = true;
      perspCamera.position.set(11.5, 9.8, 12.5);
      controls3d.target.set(0, 2.5, 0);
      controls3d.update();
      document.getElementById('fp-hud').classList.add('hidden');
      document.getElementById('btn-walkthrough').classList.remove('active');
      document.getElementById('badge-3d-mode').textContent = '3D STUDIO';
      updateDollhouseAndCeilings();
      updateSunAndAtmosphere(false);
    }

    // Dual Mouse-Look: Pointer Lock + Drag-Look Fallback
    renderer3d.domElement.addEventListener('mousedown', e => {
      if (!state.fp.active) return;
      state.fp.draggingLook = true;
      state.fp.lastMouse = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mouseup', () => { state.fp.draggingLook = false; });
    window.addEventListener('mousemove', e => {
      if (!state.fp.active) return;
      let dx = 0, dy = 0;
      if (document.pointerLockElement === renderer3d.domElement) {
        dx = e.movementX || 0; dy = e.movementY || 0;
      } else if (state.fp.draggingLook) {
        dx = e.clientX - state.fp.lastMouse.x; dy = e.clientY - state.fp.lastMouse.y;
        state.fp.lastMouse = { x: e.clientX, y: e.clientY };
      } else return;
      state.fp.yaw -= dx * 0.0028;
      state.fp.pitch = Math.max(-1.25, Math.min(1.25, state.fp.pitch - dy * 0.0028));
    });
    renderer3d.domElement.addEventListener('dblclick', () => {
      if (state.fp.active && renderer3d.domElement.requestPointerLock) renderer3d.domElement.requestPointerLock();
    });

    function resolveWalkthroughPhysics(dt) {
      const fp = state.fp;
      const spd = (fp.keys['shift'] ? fp.speed * 1.75 : fp.speed);
      const fwd = new THREE.Vector3(-Math.sin(fp.yaw), 0, -Math.cos(fp.yaw));
      const right = new THREE.Vector3(Math.cos(fp.yaw), 0, -Math.sin(fp.yaw));
      const move = new THREE.Vector3();
      if (fp.keys['w'] || fp.keys['arrowup']) move.add(fwd);
      if (fp.keys['s'] || fp.keys['arrowdown']) move.sub(fwd);
      if (fp.keys['d'] || fp.keys['arrowright']) move.add(right);
      if (fp.keys['a'] || fp.keys['arrowleft']) move.sub(right);
      if (move.lengthSq() > 0) move.normalize().multiplyScalar(spd);

      fp.vel.lerp(move, Math.min(1, dt * 10));
      let nx = fp.pos.x + fp.vel.x * dt;
      let nz = fp.pos.z + fp.vel.z * dt;

      let flIdx = 0;
      const footY = fp.pos.y - fp.eyeHeight;
      for (let i = state.floors.length - 1; i >= 0; i--) {
        if (footY >= getFloorBaseY(i) - 0.5) { flIdx = i; break; }
      }
      const fl = state.floors[flIdx];
      const baseY = getFloorBaseY(flIdx);

      const playerR = 0.28;
      for (const w of fl.walls) {
        const len = dist(w.x1, w.y1, w.x2, w.y2);
        if (len < 0.05) continue;
        const p = projectOnSeg(nx, nz, w.x1, w.y1, w.x2, w.y2);
        const minDist = playerR + w.thickness / 2;
        if (p.dist < minDist) {
          const sPos = p.t * len;
          const inDoor = fl.openings.some(op => op.wallId === w.id && op.type === 'door' && Math.abs(sPos - op.t * len) < op.width * 0.48);
          if (!inDoor) {
            const push = minDist - p.dist;
            const vx = (nx - p.x) / (p.dist || 1), vz = (nz - p.y) / (p.dist || 1);
            nx += vx * push; nz += vz * push;
          }
        }
      }
      for (const col of (fl.columns || [])) {
        const cr = playerR + Math.max(col.width, col.depth) / 2;
        const d = dist(nx, nz, col.x, col.y);
        if (d < cr) {
          const push = cr - d;
          nx += ((nx - col.x) / (d || 1)) * push;
          nz += ((nz - col.y) / (d || 1)) * push;
        }
      }

      let targetFootY = baseY;
      for (let i = 0; i < state.floors.length; i++) {
        const sFl = state.floors[i], sBase = getFloorBaseY(i);
        for (const st of (sFl.stairs || [])) {
          const m = getStairMetrics(st, sFl.height);
          const dx = nx - st.x, dz = nz - st.y;
          const c = Math.cos(-(st.rotation || 0)), s = Math.sin(-(st.rotation || 0));
          const lx = dx * c - dz * s, lz = dx * s + dz * c;
          if (Math.abs(lx) <= m.totalW / 2 + 0.2 && Math.abs(lz) <= m.totalD / 2 + 0.2) {
            const prog = Math.max(0, Math.min(1, (m.totalD / 2 - lz) / m.totalD));
            targetFootY = sBase + prog * sFl.height;
          }
        }
      }

      fp.pos.x = nx; fp.pos.z = nz;
      fp.pos.y += (targetFootY + fp.eyeHeight - fp.pos.y) * Math.min(1, dt * 8);

      const speedMag = Math.hypot(fp.vel.x, fp.vel.z);
      if (fp.bob && speedMag > 0.2) fp.bobPhase += dt * speedMag * 2.6;
      const bobY = fp.bob ? Math.sin(fp.bobPhase) * 0.032 * Math.min(1, speedMag / 2) : 0;

      perspCamera.position.set(fp.pos.x, fp.pos.y + bobY, fp.pos.z);
      perspCamera.rotation.order = 'YXZ';
      perspCamera.rotation.y = fp.yaw;
      perspCamera.rotation.x = fp.pitch;

      const rm = fl.rooms.find(r => pointInPoly(nx, nz, r.points));
      document.getElementById('fp-room-label').textContent = `${fl.name} • ${rm ? rm.name : 'Exterior'}`;
    }


    // =========================================================================
    // 8C. PHASE 3: 4K SNAPSHOT EXPORTER & .WEBM VIDEO RECORDER
    // =========================================================================
    function export4KSnapshot() {
      const resVal = document.getElementById('snap-res').value;
      const hideHelpers = document.getElementById('chk-snap-clean').checked;
      const addStamp = document.getElementById('chk-snap-stamp').checked;

      const origW = renderer3d.domElement.width, origH = renderer3d.domElement.height;
      const origPR = renderer3d.getPixelRatio();
      let tw = origW, th = origH;
      if (resVal !== 'viewport') {
        const [w, h] = resVal.split('x').map(Number);
        tw = w; th = h;
      }

      const prevGrid = groundGrid.visible, prevArc = sunArcGroup.visible, prevGiz = transformControls.visible;
      if (hideHelpers) { groundGrid.visible = false; sunArcGroup.visible = false; transformControls.visible = false; }

      renderer3d.setPixelRatio(1);
      renderer3d.setSize(tw, th, false);
      if (activeCamera.isPerspectiveCamera) { activeCamera.aspect = tw / th; activeCamera.updateProjectionMatrix(); }
      else {
        const fh = activeCamera.top - activeCamera.bottom;
        activeCamera.left = (-fh * (tw / th)) / 2; activeCamera.right = (fh * (tw / th)) / 2; activeCamera.updateProjectionMatrix();
      }
      renderer3d.render(scene, activeCamera);

      const out = document.createElement('canvas'); out.width = tw; out.height = th;
      const octx = out.getContext('2d');
      octx.drawImage(renderer3d.domElement, 0, 0, tw, th);

      if (addStamp) {
        const barH = Math.max(36, Math.round(th * 0.042));
        octx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        octx.fillRect(0, th - barH, tw, barH);
        octx.fillStyle = '#f8fafc';
        octx.font = `700 ${Math.round(barH * 0.42)}px Inter, sans-serif`;
        octx.textBaseline = 'middle';
        octx.fillText('ARCHSTUDIO 3D PRO — ARCHITECTURAL RENDER', Math.round(tw * 0.02), th - barH / 2);
        const timeStr = document.getElementById('sun-time-label').textContent;
        const meta = `NORTH ${state.sun.northAngle}°  •  SOLAR ${timeStr}  •  ${curFloor().name.toUpperCase()}  •  ${tw}×${th}`;
        octx.fillStyle = '#94a3b8';
        octx.textAlign = 'right';
        octx.fillText(meta, tw - Math.round(tw * 0.02), th - barH / 2);
      }

      const link = document.createElement('a');
      link.download = `ArchStudio3D_${tw}x${th}.png`;
      link.href = out.toDataURL('image/png');
      link.click();

      groundGrid.visible = prevGrid; sunArcGroup.visible = prevArc; transformControls.visible = prevGiz;
      renderer3d.setPixelRatio(origPR);
      resize3D();
      showToast(`Exported ${tw}×${th} PNG snapshot!`);
    }

    const vidState = { recording: false, recorder: null, chunks: [], mode: 'orbit', startT: 0, dur: 12, syncSun: false, origSunTime: 13.5, curve: null };

    function startVideoRecording() {
      if (vidState.recording) return stopVideoRecording();
      if (state.viewMode === '2d') setViewMode('3d');
      const mode = document.getElementById('vid-mode').value;
      const dur = parseInt(document.getElementById('vid-dur').value, 10) || 12;
      const syncSun = document.getElementById('chk-vid-sun').checked;

      const stream = renderer3d.domElement.captureStream(30);
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      vidState.chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) vidState.chunks.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(vidState.chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `ArchStudio3D_${mode}.webm`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast('Video saved (.webm)!');
      };

      vidState.recording = true; vidState.recorder = rec; vidState.mode = mode;
      vidState.startT = performance.now(); vidState.dur = dur; vidState.syncSun = syncSun;
      vidState.origSunTime = state.sun.timeHours;

      if (mode === 'flythrough') {
        vidState.curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 2.2, 10.5),
          new THREE.Vector3(-2.5, 1.8, 3.2),
          new THREE.Vector3(-2.2, 1.7, -1.2),
          new THREE.Vector3(2.4, 1.9, -1.4),
          new THREE.Vector3(6.5, 5.5, 6.5),
        ]);
      }

      rec.start(200);
      document.getElementById('rec-indicator').classList.remove('hidden');
      document.getElementById('btn-vid-record').textContent = '■ Stop Recording';
      showToast(`Recording ${mode} (${dur}s)...`);
    }

    function stopVideoRecording() {
      if (!vidState.recording) return;
      vidState.recording = false;
      if (vidState.recorder && vidState.recorder.state !== 'inactive') vidState.recorder.stop();
      if (vidState.syncSun) { state.sun.timeHours = vidState.origSunTime; updateSunAndAtmosphere(true); }
      document.getElementById('rec-indicator').classList.add('hidden');
      document.getElementById('btn-vid-record').textContent = '● Start Recording (.webm)';
    }

    let lastFrameT = performance.now();
    function animate3D() {
      requestAnimationFrame(animate3D);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastFrameT) / 1000);
      lastFrameT = now;

      // Solar Timelapse playback
      if (state.sun.playing && !vidState.recording) {
        state.sun.timeHours += dt * 1.1;
        if (state.sun.timeHours > 21) state.sun.timeHours = 5;
        document.getElementById('sun-time-slider').value = state.sun.timeHours.toFixed(1);
        updateSunAndAtmosphere(true);
      }

      // Automated Video Camera Choreography
      if (vidState.recording) {
        const elapsed = (now - vidState.startT) / 1000;
        const pct = Math.min(1, elapsed / vidState.dur);
        document.getElementById('rec-timer').textContent = `REC 00:${String(Math.floor(elapsed)).padStart(2, '0')}`;
        document.getElementById('rec-progress').style.width = `${pct * 100}%`;

        if (vidState.syncSun) {
          state.sun.timeHours = 6 + pct * 15;
          document.getElementById('sun-time-slider').value = state.sun.timeHours.toFixed(1);
          updateSunAndAtmosphere(true);
        }
        if (vidState.mode === 'orbit') {
          const ang = pct * Math.PI * 2 + 0.6;
          perspCamera.position.set(Math.cos(ang) * 14.5, 8.8, Math.sin(ang) * 14.5);
          perspCamera.lookAt(0, 2.4, 0);
          updateDollhouseAndCeilings();
        } else if (vidState.mode === 'flythrough' && vidState.curve) {
          const p = vidState.curve.getPoint(pct);
          const look = vidState.curve.getPoint(Math.min(1, pct + 0.06));
          perspCamera.position.copy(p);
          perspCamera.lookAt(look.x, look.y - 0.15, look.z);
        }
        if (vidState.mode !== 'manual' && elapsed >= vidState.dur) stopVideoRecording();
      } else if (state.fp.active) {
        resolveWalkthroughPhysics(dt);
      } else if (controls3d.enabled) {
        controls3d.update();
      }

      renderer3d.render(scene, activeCamera);
    }
    // =========================================================================
    // 9. DXF PARSER (LINE & LWPOLYLINE) & UNDERLAY CALIBRATION
    // =========================================================================
    document.getElementById('underlay-img-input').addEventListener('change', e => {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          state.underlay.img = img;
          state.underlay.scale = 12 / Math.max(img.width, img.height);
          state.underlay.ox = 0; state.underlay.oy = 0; state.underlay.visible = true;
          render2D(); showToast('Floor plan image loaded! Use 2-Pt Scale Calib for 1:1 scale.');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file); e.target.value = '';
    });

    document.getElementById('dxf-file-input').addEventListener('change', e => {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const lines = ev.target.result.split(/\r?\n/).map(s => s.trim());
        const segs = [];
        for (let i = 0; i < lines.length - 1; i++) {
          if (lines[i] === '0' && lines[i + 1] === 'LINE') {
            let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
            for (let j = i + 2; j < Math.min(lines.length - 1, i + 40); j += 2) {
              if (lines[j] === '0') break;
              if (lines[j] === '10') x1 = parseFloat(lines[j + 1]);
              if (lines[j] === '20') y1 = -parseFloat(lines[j + 1]);
              if (lines[j] === '11') x2 = parseFloat(lines[j + 1]);
              if (lines[j] === '21') y2 = -parseFloat(lines[j + 1]);
            }
            if (dist(x1, y1, x2, y2) > 0.05) segs.push({ x1, y1, x2, y2 });
          } else if (lines[i] === '0' && lines[i + 1] === 'LWPOLYLINE') {
            const pts = []; let closed = false, cx = null;
            for (let j = i + 2; j < Math.min(lines.length - 1, i + 400); j += 2) {
              if (lines[j] === '0') break;
              if (lines[j] === '70') closed = (parseInt(lines[j + 1]) & 1) === 1;
              if (lines[j] === '10') cx = parseFloat(lines[j + 1]);
              if (lines[j] === '20' && cx !== null) { pts.push({ x: cx, y: -parseFloat(lines[j + 1]) }); cx = null; }
            }
            for (let k = 0; k < pts.length - 1; k++) segs.push({ x1: pts[k].x, y1: pts[k].y, x2: pts[k + 1].x, y2: pts[k + 1].y });
            if (closed && pts.length > 2) segs.push({ x1: pts[pts.length - 1].x, y1: pts[pts.length - 1].y, x2: pts[0].x, y2: pts[0].y });
          }
        }
        state.underlay.dxfLines = segs;
        state.underlay.visible = true;
        document.getElementById('btn-dxf-to-walls').disabled = segs.length === 0;
        render2D();
        showToast(segs.length ? `Loaded ${segs.length} DXF vector segments!` : 'No LINE/LWPOLYLINE found in DXF');
      };
      reader.readAsText(file); e.target.value = '';
    });
    document.getElementById('btn-dxf-to-walls').onclick = () => {
      if (!state.underlay.dxfLines.length) return;
      saveHistory();
      const wt = WALL_TYPES[state.wallType], fl = curFloor();
      state.underlay.dxfLines.forEach(s => {
        if (dist(s.x1, s.y1, s.x2, s.y2) >= 0.2) {
          fl.walls.push({
            id: genId('w'), x1: s.x1 + state.underlay.ox, y1: s.y1 + state.underlay.oy,
            x2: s.x2 + state.underlay.ox, y2: s.y2 + state.underlay.oy,
            type: state.wallType, thickness: wt.thickness, height: fl.height, finishA: 'cream', finishB: 'white',
          });
        }
      });
      detectRoomsForFloor(fl); syncAll(); fit2DView();
      showToast(`Converted ${state.underlay.dxfLines.length} DXF lines into walls!`);
    };
    // =========================================================================
    // 10. TURNTABLE MODAL, GLB IMPORTER & UI BINDINGS
    // =========================================================================
    let ttRenderer = null, ttScene = null, ttCam = null, ttControls = null, ttAnimId = null, ttItem = null, ttGroup = null;
    function openTurntableModal(item) {
      ttItem = item;
      document.getElementById('tt-title').textContent = item.name;
      document.getElementById('tt-dims').textContent = `${item.width}m W × ${item.depth}m D × ${item.height}m H`;
      const m = document.getElementById('turntable-modal'); m.classList.remove('hidden'); m.classList.add('flex');
      const c = document.getElementById('tt-canvas-container'); c.innerHTML = '';
      const r = c.getBoundingClientRect();
      ttRenderer = new THREE.WebGLRenderer({ antialias: true }); ttRenderer.setSize(r.width, r.height);
      ttRenderer.toneMapping = THREE.ACESFilmicToneMapping; c.appendChild(ttRenderer.domElement);
      ttScene = new THREE.Scene(); ttScene.background = new THREE.Color(0x0f172a);
      ttScene.environment = new THREE.PMREMGenerator(ttRenderer).fromScene(new RoomEnvironment(), 0.04).texture;
      ttCam = new THREE.PerspectiveCamera(36, r.width / r.height, 0.05, 50);
      ttControls = new OrbitControls(ttCam, ttRenderer.domElement); ttControls.autoRotate = true;
      ttScene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 0.8));
      const loadTT = (fin) => {
        if (ttGroup) ttScene.remove(ttGroup);
        ttGroup = buildProceduralModel(item.type, fin, null, false); ttScene.add(ttGroup);
        const b = new THREE.Box3().setFromObject(ttGroup), ctr = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
        const d = Math.max(sz.x, sz.y, sz.z, 0.4) * 1.9;
        ttCam.position.set(ctr.x + d * 0.75, ctr.y + d * 0.5, ctr.z + d * 0.85); ttControls.target.copy(ctr);
      };
      loadTT(item.defaultFinish || 'boucle');
      const sw = document.getElementById('tt-swatches'); sw.innerHTML = '';
      FINISH_PRESETS.slice(0, 7).forEach(f => {
        const b = document.createElement('button'); b.className = 'w-6 h-6 rounded-full border border-slate-600'; b.style.background = f.color;
        b.onclick = () => loadTT(f.id); sw.appendChild(b);
      });
      const loop = () => { ttAnimId = requestAnimationFrame(loop); ttControls.update(); ttRenderer.render(ttScene, ttCam); }; loop();
    }
    function closeTurntableModal() {
      cancelAnimationFrame(ttAnimId); if (ttRenderer) { ttRenderer.dispose(); ttRenderer = null; }
      const m = document.getElementById('turntable-modal'); m.classList.add('hidden'); m.classList.remove('flex');
    }
    document.getElementById('btn-close-tt').onclick = closeTurntableModal;
    document.getElementById('btn-tt-place').onclick = () => { closeTurntableModal(); if (state.viewMode === '3d') setViewMode('split'); setTool('place-furniture', ttItem.type); };

    // Custom .GLB Importer
    const gltfLoader = new GLTFLoader();
    function handleGLBFile(file) {
      if (!file || (!file.name.toLowerCase().endsWith('.glb') && !file.name.toLowerCase().endsWith('.gltf'))) return showToast('Select a .GLB or .GLTF file');
      const reader = new FileReader();
      reader.onload = ev => {
        gltfLoader.parse(ev.target.result, '', gltf => {
          const m = gltf.scene, b = new THREE.Box3().setFromObject(m), s = b.getSize(new THREE.Vector3());
          const maxD = Math.max(s.x, s.y, s.z, 0.01);
          if (maxD > 3.5 || maxD < 0.25) m.scale.multiplyScalar(1.4 / maxD);
          m.updateMatrixWorld(true);
          const nb = new THREE.Box3().setFromObject(m), ctr = nb.getCenter(new THREE.Vector3()), ns = nb.getSize(new THREE.Vector3());
          m.position.set(-ctr.x, -nb.min.y, -ctr.z);
          m.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
          const wrap = new THREE.Group(); wrap.add(m);
          const typeId = `glb_${Date.now().toString(36)}`;
          CUSTOM_GLB_MODELS.set(typeId, { scene: wrap, baseSize: ns });
          CATALOG.unshift({ type: typeId, name: file.name.replace(/\.(glb|gltf)$/i, '').slice(0, 20), category: 'Custom GLB', width: Number(ns.x.toFixed(2)), depth: Number(ns.z.toFixed(2)), height: Number(ns.y.toFixed(2)), defaultFinish: 'boucle', stackable: ns.y < 0.8 });
          state.activeCategory = 'Custom GLB'; renderCatalogUI(); showToast('Custom .GLB imported!');
        });
      };
      reader.readAsArrayBuffer(file);
    }
    document.getElementById('glb-file-input').addEventListener('change', e => { if (e.target.files[0]) handleGLBFile(e.target.files[0]); e.target.value = ''; });
    const sidebar = document.getElementById('catalog-sidebar'), dropOverlay = document.getElementById('glb-drop-overlay');
    sidebar.addEventListener('dragover', e => { e.preventDefault(); dropOverlay.classList.remove('hidden'); dropOverlay.classList.add('flex'); });
    sidebar.addEventListener('dragleave', e => { if (!sidebar.contains(e.relatedTarget)) { dropOverlay.classList.add('hidden'); dropOverlay.classList.remove('flex'); } });
    sidebar.addEventListener('drop', e => { e.preventDefault(); dropOverlay.classList.add('hidden'); dropOverlay.classList.remove('flex'); if (e.dataTransfer.files[0]) handleGLBFile(e.dataTransfer.files[0]); });

    function renderCatalogUI() {
      const catEl = document.getElementById('catalog-categories'); catEl.innerHTML = '';
      CATEGORIES.forEach(cat => {
        const b = document.createElement('button');
        b.className = `cat-pill shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold border border-slate-800 bg-slate-950 text-slate-400 hover:text-white ${state.activeCategory === cat ? 'active' : ''}`;
        b.textContent = cat; b.onclick = () => { state.activeCategory = cat; renderCatalogUI(); }; catEl.appendChild(b);
      });
      const grid = document.getElementById('catalog-grid'); grid.innerHTML = '';
      const q = state.searchQuery.toLowerCase().trim();
      CATALOG.filter(i => (state.activeCategory === 'All' || i.category === state.activeCategory) && (!q || i.name.toLowerCase().includes(q))).forEach(item => {
        const card = document.createElement('div');
        card.className = 'group relative bg-slate-950 border border-slate-800 hover:border-indigo-500/70 rounded-lg overflow-hidden flex flex-col cursor-pointer transition';
        card.innerHTML = `
          <div class="relative h-20 bg-gradient-to-b from-slate-900 to-slate-950 flex items-center justify-center p-1">
            <img src="${renderCatalogThumbnail(item)}" class="w-full h-full object-contain group-hover:scale-105 transition" />
            <button class="inspect-btn absolute top-1 right-1 w-5 h-5 rounded bg-slate-900/90 hover:bg-indigo-600 text-slate-300 text-[10px] flex items-center justify-center" title="3D Turntable">⬡</button>
          </div>
          <div class="p-1.5 border-t border-slate-800/70">
            <div class="text-[10px] font-semibold text-slate-200 truncate">${item.name}</div>
            <div class="text-[9px] text-slate-500 font-mono">${item.width.toFixed(1)}×${item.depth.toFixed(1)}m</div>
          </div>`;
        card.onclick = e => {
          if (e.target.closest('.inspect-btn')) { e.stopPropagation(); openTurntableModal(item); return; }
          if (state.viewMode === '3d') setViewMode('split');
          setTool('place-furniture', item.type);
        };
        grid.appendChild(card);
      });
    }

    // Populate Room Floor Swatches & Furniture Finish Swatches
    const rfEl = document.getElementById('room-floor-swatches');
    FLOOR_FINISHES.forEach(f => {
      const b = document.createElement('button');
      b.dataset.floorFinish = f.id;
      b.className = 'swatch-btn flex items-center gap-1.5 p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-indigo-500 text-[9.5px] text-slate-300 text-left';
      b.innerHTML = `<span class="w-3.5 h-3.5 rounded shrink-0 border border-slate-600" style="background:${f.swatch}"></span><span class="truncate">${f.name}</span>`;
      b.onclick = () => {
        if (state.selected?.kind !== 'room') return;
        const rm = curFloor().rooms.find(r => r.id === state.selected.id);
        if (rm) { saveHistory(); rm.floorFinish = f.id; updateInspector(); syncAll(); }
      };
      rfEl.appendChild(b);
    });

    const swEl = document.getElementById('finish-swatches');
    FINISH_PRESETS.forEach(f => {
      const b = document.createElement('button');
      b.dataset.finish = f.id;
      b.className = 'swatch-btn flex items-center gap-1 p-1 rounded bg-slate-950 border border-slate-800 text-[9px] text-slate-300';
      b.innerHTML = `<span class="w-3 h-3 rounded-full shrink-0" style="background:${f.color}"></span><span class="truncate">${f.name.split(' ')[0]}</span>`;
      b.onclick = () => {
        if (state.selected?.kind !== 'furniture') return;
        const item = curFloor().furniture.find(x => x.id === state.selected.id);
        if (item) { saveHistory(); item.finish = f.id; item.customColor = null; updateInspector(); syncAll(); }
      };
      swEl.appendChild(b);
    });
    function renderFloorTabs() {
      const wrap = document.getElementById('floor-tabs'); wrap.innerHTML = '';
      state.floors.forEach((fl, idx) => {
        const b = document.createElement('button');
        b.className = `floor-tab px-2.5 py-0.5 rounded-md text-[10.5px] font-semibold border border-slate-700 bg-slate-950 text-slate-300 hover:text-white transition ${idx === state.activeFloorIndex ? 'active' : ''}`;
        b.textContent = fl.name;
        b.onclick = () => {
          state.activeFloorIndex = idx; state.selected = null; detachGizmo();
          renderFloorTabs(); updateInspector(); syncAll();
        };
        wrap.appendChild(b);
      });
    }

    function updateInspector() {
      const empty = document.getElementById('props-empty'), content = document.getElementById('props-content'), badge = document.getElementById('inspector-kind-badge');
      if (!state.selected) { empty.classList.remove('hidden'); content.classList.add('hidden'); badge.textContent = 'None'; return; }
      empty.classList.add('hidden'); content.classList.remove('hidden');
      const k = state.selected.kind, fl = curFloor();
      badge.textContent = k.toUpperCase();

      document.getElementById('prop-furniture-actions').classList.toggle('hidden', k !== 'furniture');
      document.getElementById('prop-simple-delete').classList.toggle('hidden', k === 'furniture' || k === 'room');
      document.getElementById('prop-room-group').classList.toggle('hidden', k !== 'room');
      document.getElementById('prop-wall-group').classList.toggle('hidden', k !== 'wall');
      document.getElementById('prop-column-group').classList.toggle('hidden', k !== 'column');
      document.getElementById('prop-stair-group').classList.toggle('hidden', k !== 'stair');
      document.getElementById('prop-dims-group').classList.toggle('hidden', ['room', 'wall', 'column', 'stair'].includes(k));
      document.getElementById('prop-finish-group').classList.toggle('hidden', k !== 'furniture');
      document.getElementById('prop-flip-group').classList.toggle('hidden', k !== 'opening');

      if (k === 'room') {
        const rm = fl.rooms.find(x => x.id === state.selected.id); if (!rm) return;
        document.getElementById('prop-title').textContent = rm.name;
        document.getElementById('prop-room-name').value = rm.name;
        document.getElementById('prop-room-area').textContent = formatArea(rm.area);
        document.getElementById('prop-room-perim').textContent = formatLen(rm.perimeter);
        rfEl.querySelectorAll('.swatch-btn').forEach(b => b.classList.toggle('active', b.dataset.floorFinish === rm.floorFinish));
      } else if (k === 'wall') {
        const w = fl.walls.find(x => x.id === state.selected.id); if (!w) return;
        document.getElementById('prop-title').textContent = `Wall (${formatLen(dist(w.x1, w.y1, w.x2, w.y2))})`;
        document.getElementById('prop-wall-type').value = w.type || 'exterior';
        document.getElementById('prop-wall-thick').value = w.thickness;
        document.getElementById('prop-wall-thick-val').textContent = `${Math.round(w.thickness * 1000)}mm`;
        document.getElementById('prop-wall-height').value = w.height;
        document.getElementById('prop-wall-height-val').textContent = `${w.height.toFixed(2)}m`;
        document.getElementById('prop-wall-finish-a').value = w.finishA || 'cream';
        document.getElementById('prop-wall-finish-b').value = w.finishB || 'white';
      } else if (k === 'column') {
        const col = fl.columns.find(x => x.id === state.selected.id); if (!col) return;
        document.getElementById('prop-title').textContent = 'Structural RCC Column';
        document.getElementById('prop-col-shape').value = col.shape || 'square';
        document.getElementById('prop-col-w').value = col.width;
        document.getElementById('prop-col-d').value = col.depth;
        document.getElementById('prop-col-finish').value = col.finish || 'concrete';
      } else if (k === 'stair') {
        const st = fl.stairs.find(x => x.id === state.selected.id); if (!st) return;
        const m = getStairMetrics(st, fl.height);
        document.getElementById('prop-title').textContent = 'Parametric Staircase';
        document.getElementById('prop-stair-type').value = st.type;
        document.getElementById('prop-stair-w').value = st.flightWidth;
        document.getElementById('prop-stair-tread').value = st.treadDepth;
        document.getElementById('prop-stair-style').value = st.style || 'oak-glass';
        document.getElementById('stair-code-readout').textContent = `${m.risers} Risers × ${Math.round(m.riserH * 1000)}mm | Going ${Math.round(m.tread * 1000)}mm`;
      } else if (k === 'opening') {
        const op = fl.openings.find(x => x.id === state.selected.id); if (!op) return;
        document.getElementById('prop-title').textContent = op.type === 'door' ? 'Door' : 'Window';
        document.getElementById('prop-width').value = op.width; document.getElementById('prop-height').value = op.height;
        document.getElementById('prop-depth-wrap').classList.add('hidden');
        document.getElementById('prop-elev-wrap').classList.add('hidden');
        document.getElementById('prop-rotate-group').classList.add('hidden');
        document.getElementById('prop-height-wrap').classList.remove('hidden');
      } else if (k === 'furniture') {
        const f = fl.furniture.find(x => x.id === state.selected.id); if (!f) return;
        document.getElementById('prop-title').textContent = f.name;
        document.getElementById('prop-width').value = f.width; document.getElementById('prop-depth').value = f.depth;
        document.getElementById('prop-height').value = f.height; document.getElementById('prop-elev').value = f.elevation || 0;
        document.getElementById('prop-depth-wrap').classList.remove('hidden');
        document.getElementById('prop-height-wrap').classList.remove('hidden');
        document.getElementById('prop-elev-wrap').classList.remove('hidden');
        document.getElementById('prop-rotate-group').classList.remove('hidden');
        const deg = Math.round((((f.rotation * 180) / Math.PI) % 360 + 360) % 360);
        document.getElementById('prop-rot-val').textContent = `${deg}°`; document.getElementById('prop-rot-slider').value = deg;
        swEl.querySelectorAll('.swatch-btn').forEach(b => b.classList.toggle('active', b.dataset.finish === f.finish && !f.customColor));
      }
    }

    function syncAll() {
      try{clearTimeout(window.__asSave);window.__asSave=setTimeout(()=>{try{localStorage.setItem('archstudio3d_autosave_v1',JSON.stringify({floors:state.floors,activeFloorIndex:state.activeFloorIndex,sun:state.sun,boq:state.boq,units:state.units}));const b=document.getElementById('autosave-badge');if(b)b.textContent='Autosaved';}catch(e){}},400);}catch(e){}

      const fl = curFloor();
      render2D();
      updateLighting();
      rebuild3DScene();
      document.getElementById('status-rooms').textContent = `Rooms: ${fl.rooms.length}`;
      document.getElementById('status-walls').textContent = `Walls: ${fl.walls.length}`;
      document.getElementById('status-items').textContent = `Items: ${fl.furniture.length}`;
      const totArea = state.floors.reduce((acc, f) => acc + f.rooms.reduce((s, r) => s + r.area, 0), 0);
      document.getElementById('status-area').textContent = `Building: ${formatArea(totArea)}`;
    }
    function setViewMode(mode) {
      state.viewMode = mode;
      document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
      document.getElementById(`btn-view-${mode}`).classList.add('active');
      document.getElementById('pane-2d').classList.toggle('hidden', mode === '3d');
      document.getElementById('pane-3d').classList.toggle('hidden', mode === '2d');
      requestAnimationFrame(() => { resize2D(); resize3D(); });
    }

    function setTool(toolName, furnType = null) {
      state.tool = toolName; state.placingType = furnType; inter2d.wallStart = null;
      document.querySelectorAll('.tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === toolName));
      document.getElementById('badge-2d-tool').textContent = toolName === 'place-furniture' ? `Place: ${CATALOG.find(c => c.type === furnType)?.name}` : `Tool: ${toolName.toUpperCase()}`;
      canvas2d.style.cursor = toolName === 'select' ? 'default' : 'crosshair';
      render2D();
    }

    function deleteSelected() {
      if (!state.selected || state.selected.kind === 'room') return;
      const k = state.selected.kind, id = state.selected.id, fl = curFloor();
      saveHistory();
      if (k === 'furniture') fl.furniture = fl.furniture.filter(x => x.id !== id);
      else if (k === 'column') fl.columns = fl.columns.filter(x => x.id !== id);
      else if (k === 'stair') fl.stairs = fl.stairs.filter(x => x.id !== id);
      else if (k === 'opening') fl.openings = fl.openings.filter(x => x.id !== id);
      else if (k === 'wall') { fl.walls = fl.walls.filter(x => x.id !== id); fl.openings = fl.openings.filter(x => x.wallId !== id); detectRoomsForFloor(fl); }
      state.selected = null; detachGizmo(); updateInspector(); syncAll();
    }

    // ---- PHASE 2 EVENT LISTENERS ----
    document.getElementById('btn-add-floor').onclick = () => {
      saveHistory();
      const prev = state.floors[state.floors.length - 1];
      const idx = state.floors.length;
      const nf = createEmptyFloor(`L${idx}: Floor ${idx}`, prev.height, prev.slabThickness);
      // Copy structural columns from floor below for instant alignment
      nf.columns = (prev.columns || []).map(c => ({ ...c, id: genId('col') }));
      state.floors.push(nf);
      state.activeFloorIndex = idx;
      renderFloorTabs(); updateInspector(); syncAll();
      showToast(`Added ${nf.name} (columns aligned)`);
    };

    const flSetPop = document.getElementById('floor-settings-popover');
    document.getElementById('btn-floor-settings').onclick = () => {
      const fl = curFloor();
      document.getElementById('fl-set-name').value = fl.name;
      document.getElementById('fl-set-height').value = fl.height;
      document.getElementById('fl-set-slab').value = fl.slabThickness || 0.18;
      flSetPop.classList.toggle('hidden');
    };
    document.getElementById('btn-close-fl-set').onclick = () => flSetPop.classList.add('hidden');
    document.getElementById('fl-set-name').oninput = e => { curFloor().name = e.target.value; renderFloorTabs(); };
    document.getElementById('fl-set-height').onchange = e => { curFloor().height = Math.max(2.4, Math.min(4.5, parseFloat(e.target.value) || 3.0)); syncAll(); };
    document.getElementById('fl-set-slab').onchange = e => { curFloor().slabThickness = Math.max(0.1, Math.min(0.35, parseFloat(e.target.value) || 0.18)); syncAll(); };
    document.getElementById('btn-fl-copy-below').onclick = () => {
      if (state.activeFloorIndex === 0) return showToast('Already on Ground Floor');
      saveHistory();
      const below = state.floors[state.activeFloorIndex - 1], fl = curFloor();
      fl.walls = below.walls.filter(w => w.type === 'exterior').map(w => ({ ...w, id: genId('w'), height: fl.height }));
      fl.columns = (below.columns || []).map(c => ({ ...c, id: genId('col') }));
      detectRoomsForFloor(fl); syncAll(); flSetPop.classList.add('hidden');
      showToast('Copied exterior perimeter & columns from floor below');
    };
    document.getElementById('btn-fl-delete').onclick = () => {
      if (state.floors.length <= 1) return showToast('Cannot delete the only floor');
      saveHistory();
      state.floors.splice(state.activeFloorIndex, 1);
      state.activeFloorIndex = Math.max(0, state.activeFloorIndex - 1);
      flSetPop.classList.add('hidden'); renderFloorTabs(); updateInspector(); syncAll();
    };

    document.getElementById('btn-ghost-below').onclick = e => {
      state.ghostFloorBelow2D = !state.ghostFloorBelow2D;
      e.target.textContent = `2D Ghost Below: ${state.ghostFloorBelow2D ? 'ON' : 'OFF'}`;
      render2D();
    };
    document.getElementById('btn-3d-scope').onclick = e => {
      state.showAllFloors3D = !state.showAllFloors3D;
      e.target.textContent = state.showAllFloors3D ? '3D: All Floors' : '3D: Active Only';
      syncAll();
    };

    // ---- PHASE 3 EVENT LISTENERS ----
    document.getElementById('btn-vastu-2d').onclick = e => {
      state.showVastu2D = !state.showVastu2D;
      e.target.textContent = `🧭 Vastu 2D: ${state.showVastu2D ? 'ON' : 'OFF'}`;
      render2D();
    };
    document.getElementById('btn-walkthrough').onclick = enterWalkthrough;
    document.getElementById('btn-fp-exit').onclick = exitWalkthrough;
    document.getElementById('fp-eye-slider').oninput = e => {
      state.fp.eyeHeight = parseFloat(e.target.value);
      document.getElementById('fp-eye-val').textContent = `${state.fp.eyeHeight.toFixed(2)}m`;
    };
    document.getElementById('fp-bob-chk').onchange = e => { state.fp.bob = e.target.checked; };
    document.getElementById('fp-teleport').onchange = e => {
      const val = e.target.value; if (!val) return;
      if (val === 'ext') { state.fp.pos.set(0, state.fp.eyeHeight, 7.2); state.fp.yaw = 0; }
      else {
        const [fi, x, y] = val.split('|').map(Number);
        state.fp.pos.set(x, getFloorBaseY(fi) + state.fp.eyeHeight, y);
      }
      e.target.value = '';
    };

    // Sun & Atmosphere Studio Panel
    const sunPanel = document.getElementById('panel-sun');
    const renderPanel = document.getElementById('panel-render');
    document.getElementById('btn-sun-panel').onclick = () => {
      renderPanel.classList.add('hidden');
      sunPanel.classList.toggle('hidden');
    };
    document.getElementById('btn-close-sun').onclick = () => sunPanel.classList.add('hidden');
    document.getElementById('btn-render-panel').onclick = () => {
      sunPanel.classList.add('hidden');
      renderPanel.classList.toggle('hidden');
    };
    document.getElementById('btn-close-render').onclick = () => renderPanel.classList.add('hidden');

    // Draggable North Compass Dial
    const northDial = document.getElementById('north-dial');
    let draggingNorth = false;
    const setNorthFromEvent = e => {
      const r = northDial.getBoundingClientRect();
      const ang = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2)));
      const deg = Math.round(((ang * 180) / Math.PI + 360) % 360);
      state.sun.northAngle = deg;
      document.getElementById('sun-north-deg').value = deg;
      updateSunAndAtmosphere(false); render2D();
    };
    northDial.addEventListener('mousedown', e => { draggingNorth = true; setNorthFromEvent(e); });
    window.addEventListener('mousemove', e => { if (draggingNorth) setNorthFromEvent(e); });
    window.addEventListener('mouseup', () => { draggingNorth = false; });
    document.getElementById('sun-north-deg').oninput = e => {
      state.sun.northAngle = ((parseFloat(e.target.value) || 0) % 360 + 360) % 360;
      updateSunAndAtmosphere(false); render2D();
    };
    document.getElementById('sun-time-slider').oninput = e => {
      state.sun.timeHours = parseFloat(e.target.value);
      updateSunAndAtmosphere(true);
    };
    document.getElementById('btn-sun-play').onclick = e => {
      state.sun.playing = !state.sun.playing;
      e.target.textContent = state.sun.playing ? '⏸ Pause' : '▶ Timelapse';
    };
    document.getElementById('sun-season').onchange = e => { state.sun.season = e.target.value; updateSunAndAtmosphere(true); };
    document.getElementById('sun-lat-preset').onchange = e => { state.sun.latitude = parseFloat(e.target.value); updateSunAndAtmosphere(true); };
    document.getElementById('chk-sun-arc').onchange = e => { state.sun.showArc3D = e.target.checked; updateSunAndAtmosphere(false); };
    document.getElementById('sun-interior-lights').onchange = e => { state.sun.interiorLights = e.target.value; updateSunAndAtmosphere(true); };

    // Render Presets, Grading, 4K Snapshot & Video Recorder
    document.querySelectorAll('.preset-btn').forEach(b => b.onclick = () => {
      const p = b.dataset.rpreset;
      state.render.preset = p;
      document.querySelectorAll('.preset-btn').forEach(x => x.classList.toggle('active', x.dataset.rpreset === p));
      applyClayModelMode(p === 'clay');
      if (p === 'daylight') { state.sun.timeHours = 13.5; state.render.exposure = 1.08; }
      if (p === 'golden')   { state.sun.timeHours = 17.6; state.render.exposure = 1.15; }
      if (p === 'night')    { state.sun.timeHours = 20.5; state.render.exposure = 1.22; }
      if (p === 'clay')     { state.sun.timeHours = 14.0; state.render.exposure = 1.05; }
      document.getElementById('sun-time-slider').value = state.sun.timeHours;
      document.getElementById('render-exposure').value = state.render.exposure;
      document.getElementById('render-exp-val').textContent = state.render.exposure.toFixed(2);
      renderer3d.toneMappingExposure = state.render.exposure;
      updateSunAndAtmosphere(true);
    });
    document.getElementById('render-exposure').oninput = e => {
      state.render.exposure = parseFloat(e.target.value);
      document.getElementById('render-exp-val').textContent = state.render.exposure.toFixed(2);
      renderer3d.toneMappingExposure = state.render.exposure;
    };
    document.getElementById('chk-contact-ao').onchange = e => { state.render.contactAO = e.target.checked; contactAOGroup.visible = e.target.checked; };
    document.getElementById('render-ao-int').oninput = e => { state.render.aoIntensity = parseFloat(e.target.value); contactAOMat.opacity = state.render.aoIntensity; };
    document.getElementById('chk-vignette').onchange = e => {
      state.render.vignette = e.target.checked;
      document.getElementById('viewport-vignette').classList.toggle('hidden', !e.target.checked);
    };
    document.getElementById('btn-snap-4k').onclick = export4KSnapshot;
    document.getElementById('btn-vid-record').onclick = startVideoRecording;
    document.getElementById('btn-rec-stop').onclick = stopVideoRecording;

    // Projection, Cutaway & Ceiling Controls
    document.querySelectorAll('.elev-btn').forEach(b => b.onclick = () => setProjectionMode(b.dataset.proj));
    document.getElementById('btn-elev-blueprint').onclick = e => {
      state.blueprintMode = !state.blueprintMode;
      e.target.textContent = state.blueprintMode ? 'Blueprint' : 'Shaded';
      updateLighting(); renderElevationDatumSVG();
    };
    document.querySelectorAll('.cut-btn').forEach(b => b.onclick = () => {
      state.wallCutawayMode = b.dataset.cut;
      document.querySelectorAll('.cut-btn').forEach(x => x.classList.toggle('active', x.dataset.cut === state.wallCutawayMode));
      updateDollhouseAndCeilings();
    });
    document.getElementById('btn-ceiling-mode').onclick = e => {
      const order = ['auto', 'show', 'off'];
      state.ceilingMode = order[(order.indexOf(state.ceilingMode) + 1) % order.length];
      e.target.textContent = `Ceil: ${state.ceilingMode.charAt(0).toUpperCase() + state.ceilingMode.slice(1)}`;
      updateDollhouseAndCeilings();
    };
    document.getElementById('btn-false-ceiling').onclick = e => {
      state.falseCeilingCove = !state.falseCeilingCove;
      e.target.textContent = `Cove: ${state.falseCeilingCove ? 'ON' : 'OFF'}`;
      syncAll();
    };

    // Column & Stair Inspector Bindings
    document.getElementById('prop-col-shape').onchange = e => {
      const col = curFloor().columns.find(x => x.id === state.selected?.id); if (!col) return;
      saveHistory(); col.shape = e.target.value;
      if (col.shape === 'square') { col.width = 0.30; col.depth = 0.30; }
      else if (col.shape === 'rect') { col.width = 0.45; col.depth = 0.25; }
      else { col.width = 0.35; col.depth = 0.35; }
      updateInspector(); syncAll();
    };
    document.getElementById('prop-col-w').onchange = e => { const c = curFloor().columns.find(x => x.id === state.selected?.id); if (c) { saveHistory(); c.width = parseFloat(e.target.value) || 0.3; syncAll(); } };
    document.getElementById('prop-col-d').onchange = e => { const c = curFloor().columns.find(x => x.id === state.selected?.id); if (c) { saveHistory(); c.depth = parseFloat(e.target.value) || 0.3; syncAll(); } };
    document.getElementById('prop-col-finish').onchange = e => { const c = curFloor().columns.find(x => x.id === state.selected?.id); if (c) { saveHistory(); c.finish = e.target.value; syncAll(); } };
    document.getElementById('btn-col-align-all').onclick = () => {
      const col = curFloor().columns.find(x => x.id === state.selected?.id); if (!col) return;
      saveHistory();
      state.floors.forEach((fl, i) => {
        if (i === state.activeFloorIndex) return;
        const exists = fl.columns.some(c => dist(c.x, c.y, col.x, col.y) < 0.15);
        if (!exists) fl.columns.push({ ...col, id: genId('col') });
      });
      syncAll(); showToast('Column aligned across all floors!');
    };

    document.getElementById('prop-stair-type').onchange = e => { const s = curFloor().stairs.find(x => x.id === state.selected?.id); if (s) { saveHistory(); s.type = e.target.value; updateInspector(); syncAll(); } };
    document.getElementById('prop-stair-w').onchange = e => { const s = curFloor().stairs.find(x => x.id === state.selected?.id); if (s) { saveHistory(); s.flightWidth = Math.max(0.85, Math.min(1.6, parseFloat(e.target.value) || 1.05)); updateInspector(); syncAll(); } };
    document.getElementById('prop-stair-tread').onchange = e => { const s = curFloor().stairs.find(x => x.id === state.selected?.id); if (s) { saveHistory(); s.treadDepth = Math.max(0.24, Math.min(0.30, parseFloat(e.target.value) || 0.26)); updateInspector(); syncAll(); } };
    document.getElementById('prop-stair-style').onchange = e => { const s = curFloor().stairs.find(x => x.id === state.selected?.id); if (s) { saveHistory(); s.style = e.target.value; syncAll(); } };
    document.getElementById('btn-stair-flip').onclick = () => { const s = curFloor().stairs.find(x => x.id === state.selected?.id); if (s) { saveHistory(); s.flip = !s.flip; syncAll(); } };
    document.getElementById('btn-stair-rot90').onclick = () => { const s = curFloor().stairs.find(x => x.id === state.selected?.id); if (s) { saveHistory(); s.rotation = ((s.rotation || 0) + Math.PI / 2) % (Math.PI * 2); syncAll(); } };

    document.getElementById('btn-sample').onclick = () => { saveHistory(); loadSampleDuplex(); showToast('Loaded 2-Storey Modern Duplex'); };
    document.getElementById('btn-clear').onclick = () => {
      saveHistory(); const fl = curFloor();
      fl.walls = []; fl.openings = []; fl.furniture = []; fl.columns = []; fl.stairs = []; fl.rooms = [];
      state.selected = null; detachGizmo(); updateInspector(); syncAll(); showToast(`Cleared ${fl.name}`);
    };
    document.getElementById('wall-type-select').onchange = e => { state.wallType = e.target.value; };
    document.querySelectorAll('.tool-btn').forEach(b => b.onclick = () => setTool(b.dataset.tool));
    document.getElementById('btn-view-2d').onclick = () => setViewMode('2d');
    document.getElementById('btn-view-split').onclick = () => setViewMode('split');
    document.getElementById('btn-view-3d').onclick = () => setViewMode('3d');
    document.getElementById('btn-lighting').onclick = e => {
      const goNight = state.sun.timeHours < 19;
      state.sun.timeHours = goNight ? 20.5 : 13.5;
      document.getElementById('sun-time-slider').value = state.sun.timeHours;
      e.target.textContent = goNight ? '🌙 Night' : '☀ Day';
      updateSunAndAtmosphere(true);
    };
    document.getElementById('btn-toggle-units').onclick = e => {
      state.units = state.units === 'm' ? 'ft' : 'm';
      e.target.textContent = state.units;
      updateInspector(); syncAll();
    };
    document.getElementById('btn-undo').onclick = undo;
    document.getElementById('btn-redo').onclick = redo;
    document.getElementById('catalog-search').oninput = e => { state.searchQuery = e.target.value; renderCatalogUI(); };

    // 2D Zoom Buttons
    document.getElementById('btn-2d-zoom-in').onclick = () => { cam2d.zoom = Math.min(240, cam2d.zoom * 1.2); render2D(); };
    document.getElementById('btn-2d-zoom-out').onclick = () => { cam2d.zoom = Math.max(18, cam2d.zoom / 1.2); render2D(); };
    document.getElementById('btn-2d-reset').onclick = fit2DView;
    // 3D Gizmo Bar Controls
    const setGizmoMode = (mode) => {
      state.gizmoMode = mode;
      document.getElementById('btn-gz-move').classList.toggle('active', mode === 'translate');
      document.getElementById('btn-gz-rot').classList.toggle('active', mode === 'rotate');
      if (transformControls.object) attachGizmo(transformControls.object);
    };
    document.getElementById('btn-gz-move').onclick = () => setGizmoMode('translate');
    document.getElementById('btn-gz-rot').onclick = () => setGizmoMode('rotate');
    document.getElementById('btn-gz-free-y').onclick = e => {
      state.freeY = !state.freeY;
      e.target.textContent = `Free Y: ${state.freeY ? 'ON' : 'OFF'}`;
      if (transformControls.object) attachGizmo(transformControls.object);
    };
    document.getElementById('btn-gz-wallsnap').onclick = e => {
      state.wallSnap3D = !state.wallSnap3D;
      e.target.textContent = `Wall-Snap: ${state.wallSnap3D ? 'ON' : 'OFF'}`;
    };
    document.getElementById('btn-gz-autostack').onclick = e => {
      state.autoStack3D = !state.autoStack3D;
      e.target.textContent = `Auto-Stack: ${state.autoStack3D ? 'ON' : 'OFF'}`;
    };
    document.getElementById('btn-gz-detach').onclick = detachGizmo;

    // Underlay Popover Controls
    const ulPop = document.getElementById('underlay-popover');
    document.getElementById('btn-underlay-pop').onclick = () => ulPop.classList.toggle('hidden');
    document.getElementById('btn-close-underlay').onclick = () => ulPop.classList.add('hidden');
    document.getElementById('underlay-opacity').oninput = e => { state.underlay.opacity = e.target.value / 100; document.getElementById('underlay-op-val').textContent = `${e.target.value}%`; render2D(); };
    document.getElementById('underlay-ox').onchange = e => { state.underlay.ox = parseFloat(e.target.value) || 0; render2D(); };
    document.getElementById('underlay-oy').onchange = e => { state.underlay.oy = parseFloat(e.target.value) || 0; render2D(); };
    document.getElementById('underlay-vis').onchange = e => { state.underlay.visible = e.target.checked; render2D(); };
    document.getElementById('underlay-lock').onchange = e => { state.underlay.locked = e.target.checked; };
    document.getElementById('btn-clear-underlay').onclick = () => { state.underlay.img = null; state.underlay.dxfLines = []; document.getElementById('btn-dxf-to-walls').disabled = true; render2D(); showToast('Underlay removed'); };
    document.getElementById('btn-start-calib').onclick = () => {
      if (!state.underlay.img) return showToast('Upload a floor plan image first');
      inter2d.calibMode = 'A'; inter2d.calibPtA = null; inter2d.calibPtB = null;
      document.getElementById('badge-calib').textContent = 'Calibrate: Click Point A';
      document.getElementById('badge-calib').classList.remove('hidden');
      ulPop.classList.add('hidden');
    };
    document.getElementById('btn-calib-cancel').onclick = () => {
      inter2d.calibPtA = null; inter2d.calibPtB = null;
      document.getElementById('calib-modal').classList.add('hidden'); document.getElementById('calib-modal').classList.remove('flex');
      render2D();
    };
    document.getElementById('btn-calib-apply').onclick = () => {
      const val = parseFloat(document.getElementById('calib-dist-input').value) || 4.0;
      const targetMeters = state.units === 'ft' ? val * 0.3048 : val;
      const curDist = dist(inter2d.calibPtA.x, inter2d.calibPtA.y, inter2d.calibPtB.x, inter2d.calibPtB.y);
      if (curDist > 0.05) state.underlay.scale *= (targetMeters / curDist);
      inter2d.calibPtA = null; inter2d.calibPtB = null;
      document.getElementById('calib-modal').classList.add('hidden'); document.getElementById('calib-modal').classList.remove('flex');
      render2D(); showToast('Underlay calibrated to 1:1 world scale!');
    };

    // Inspector Input Bindings
    document.getElementById('prop-room-name').oninput = e => {
      if (state.selected?.kind === 'room') { const rm = curFloor().rooms.find(r => r.id === state.selected.id); if (rm) { rm.name = e.target.value; render2D(); } }
    };
    document.getElementById('prop-wall-type').onchange = e => {
      if (state.selected?.kind === 'wall') {
        const w = curFloor().walls.find(x => x.id === state.selected.id), wt = WALL_TYPES[e.target.value];
        if (w && wt) { saveHistory(); w.type = e.target.value; w.thickness = wt.thickness; w.height = wt.height; updateInspector(); syncAll(); }
      }
    };
    document.getElementById('prop-wall-thick').oninput = e => {
      if (state.selected?.kind === 'wall') { const w = curFloor().walls.find(x => x.id === state.selected.id); if (w) { w.thickness = parseFloat(e.target.value); document.getElementById('prop-wall-thick-val').textContent = `${Math.round(w.thickness * 1000)}mm`; syncAll(); } }
    };
    document.getElementById('prop-wall-height').oninput = e => {
      if (state.selected?.kind === 'wall') { const w = curFloor().walls.find(x => x.id === state.selected.id); if (w) { w.height = parseFloat(e.target.value); document.getElementById('prop-wall-height-val').textContent = `${w.height.toFixed(2)}m`; syncAll(); } }
    };
    document.getElementById('prop-wall-finish-a').onchange = e => {
      if (state.selected?.kind === 'wall') { const w = curFloor().walls.find(x => x.id === state.selected.id); if (w) { saveHistory(); w.finishA = e.target.value; syncAll(); } }
    };
    document.getElementById('prop-wall-finish-b').onchange = e => {
      if (state.selected?.kind === 'wall') { const w = curFloor().walls.find(x => x.id === state.selected.id); if (w) { saveHistory(); w.finishB = e.target.value; syncAll(); } }
    };
    document.getElementById('btn-apply-both-sides').onclick = () => {
      if (state.selected?.kind === 'wall') { const w = curFloor().walls.find(x => x.id === state.selected.id); if (w) { saveHistory(); w.finishB = w.finishA; updateInspector(); syncAll(); showToast('Applied Side A finish to both sides'); } }
    };
    ['prop-width', 'prop-depth', 'prop-height', 'prop-elev'].forEach(id => {
      document.getElementById(id).onchange = () => {
        if (!state.selected) return;
        saveHistory();
        if (state.selected.kind === 'furniture') {
          const f = curFloor().furniture.find(x => x.id === state.selected.id); if (!f) return;
          f.width = Math.max(0.1, parseFloat(document.getElementById('prop-width').value) || f.width);
          f.depth = Math.max(0.1, parseFloat(document.getElementById('prop-depth').value) || f.depth);
          f.height = Math.max(0.02, parseFloat(document.getElementById('prop-height').value) || f.height);
          f.elevation = Math.max(0, parseFloat(document.getElementById('prop-elev').value) || 0);
        } else if (state.selected.kind === 'opening') {
          const op = curFloor().openings.find(x => x.id === state.selected.id); if (!op) return;
          op.width = Math.max(0.4, parseFloat(document.getElementById('prop-width').value) || op.width);
          op.height = Math.max(0.4, parseFloat(document.getElementById('prop-height').value) || op.height);
        }
        syncAll();
      };
    });
    document.getElementById('prop-rot-slider').oninput = e => {
      if (state.selected?.kind === 'furniture') {
        const f = curFloor().furniture.find(x => x.id === state.selected.id);
        if (f) { f.rotation = (parseFloat(e.target.value) * Math.PI) / 180; document.getElementById('prop-rot-val').textContent = `${e.target.value}°`; syncAll(); }
      }
    };
    document.getElementById('prop-color').oninput = e => {
      if (state.selected?.kind === 'furniture') { const f = curFloor().furniture.find(x => x.id === state.selected.id); if (f) { f.customColor = e.target.value; syncAll(); } }
    };
    document.getElementById('btn-dup-selected').onclick = () => {
      if (state.selected?.kind !== 'furniture') return;
      const f = curFloor().furniture.find(x => x.id === state.selected.id); if (!f) return;
      saveHistory(); const copy = { ...f, id: genId('f'), x: f.x + 0.4, y: f.y + 0.4 };
      curFloor().furniture.push(copy); state.selected = { kind: 'furniture', id: copy.id }; updateInspector(); syncAll();
    };
    document.getElementById('btn-rot90-selected').onclick = () => {
      if (state.selected?.kind !== 'furniture') return;
      const f = curFloor().furniture.find(x => x.id === state.selected.id); if (!f) return;
      saveHistory(); f.rotation = (f.rotation + Math.PI / 2) % (Math.PI * 2); updateInspector(); syncAll();
    };
    document.getElementById('btn-reset-size').onclick = () => {
      if (state.selected?.kind !== 'furniture') return;
      const f = curFloor().furniture.find(x => x.id === state.selected.id); if (!f) return;
      saveHistory(); f.width = f.baseWidth; f.depth = f.baseDepth; f.height = f.baseHeight; f.elevation = 0; updateInspector(); syncAll();
    };
    document.getElementById('btn-delete-selected').onclick = deleteSelected;
    document.getElementById('btn-delete-simple').onclick = deleteSelected;
    document.getElementById('btn-flip-opening').onclick = () => {
      if (state.selected?.kind !== 'opening') return;
      const op = curFloor().openings.find(x => x.id === state.selected.id); if (op) { saveHistory(); op.flip = !op.flip; syncAll(); }
    };
    // JSON Modal (Supports Multi-Floor Phase 2 + Backward-Compatible Phase 1 JSON)
    const jsonModal = document.getElementById('json-modal');
    document.getElementById('btn-json-open').onclick = () => {
      document.getElementById('json-textarea').value = JSON.stringify({ floors: state.floors, activeFloorIndex: state.activeFloorIndex }, null, 2);
      jsonModal.classList.remove('hidden'); jsonModal.classList.add('flex');
    };
    document.getElementById('btn-close-json').onclick = () => { jsonModal.classList.add('hidden'); jsonModal.classList.remove('flex'); };
    document.getElementById('btn-copy-json').onclick = () => {
      const ta = document.getElementById('json-textarea'); ta.select(); document.execCommand('copy'); showToast('JSON copied to clipboard!');
    };
    document.getElementById('btn-import-json').onclick = () => {
      try {
        const data = JSON.parse(document.getElementById('json-textarea').value);
        saveHistory();
        if (Array.isArray(data.floors) && data.floors.length) {
          state.floors = data.floors; state.activeFloorIndex = Math.min(data.activeFloorIndex || 0, state.floors.length - 1);
        } else {
          // Backward-compatible Phase 1 single-floor JSON
          const f0 = createEmptyFloor('L0: Ground', 3.0, 0.18);
          f0.walls = data.walls || []; f0.openings = data.openings || []; f0.furniture = data.furniture || []; f0.rooms = data.rooms || [];
          state.floors = [f0]; state.activeFloorIndex = 0;
        }
        state.floors.forEach(f => detectRoomsForFloor(f));
        state.selected = null; detachGizmo(); renderFloorTabs(); updateInspector(); syncAll(); fit2DView();
        jsonModal.classList.add('hidden'); jsonModal.classList.remove('flex'); showToast('Project JSON loaded!');
      } catch { showToast('Invalid JSON format'); }
    };

    // =========================================================================
    // 9. PHASE 4: LIVE QUANTITY TAKEOFF (BOQ) ENGINE, CSV & PDF REPORT
    // =========================================================================
    const CURRENCY_META = { INR:{sym:'₹',mult:1}, USD:{sym:'$',mult:0.012}, AED:{sym:'د.إ',mult:0.044}, GBP:{sym:'£',mult:0.0095}, EUR:{sym:'€',mult:0.011} };
    const BASE_RATES_INR = { masonryExt:7200, masonryInt:6800, masonryLow:6500, rccConcrete:9500, rccSlab:8800,
      floorDefault:1450, skirtingPerM:280, paintDefault:320, doorUnit:18500, windowUnit:14000, stairPerM3:14500, furnDefault:28000 };
    function fmtMoney(v){ const c=CURRENCY_META[state.boq.currency]||CURRENCY_META.INR; return `${c.sym}${Math.round(v).toLocaleString('en-IN')}`; }
    function getRate(key,base){ if(state.boq.customRates[key]!==undefined) return state.boq.customRates[key];
      return Math.max(1,Math.round(base*(CURRENCY_META[state.boq.currency]||CURRENCY_META.INR).mult)); }
    function dlBlob(blob,name){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),5000); }

    function computeBOQ(){
      const b=state.boq, floors=b.scope==='all'?state.floors:[curFloor()];
      let builtUpArea=0,carpetArea=0,netPaintArea=0,totalConcrete=0,furnCount=0;
      const flooringRows=[],rccRows=[],stairRows=[],finishMap={},openingMap={},furnMap={};
      const wallTypeMap={
        exterior:{label:'Exterior Wall (230mm)',len:0,vol:0,grossArea:0,dedArea:0,netArea:0,rateKey:'wall_ext',baseInr:BASE_RATES_INR.masonryExt},
        interior:{label:'Interior Partition (115mm)',len:0,vol:0,grossArea:0,dedArea:0,netArea:0,rateKey:'wall_int',baseInr:BASE_RATES_INR.masonryInt},
        low:{label:'Low / Half Wall (1.2m)',len:0,vol:0,grossArea:0,dedArea:0,netArea:0,rateKey:'wall_low',baseInr:BASE_RATES_INR.masonryLow}};
      floors.forEach(fl=>{
        const flArea=fl.rooms.reduce((s,r)=>s+(r.area||0),0); carpetArea+=flArea; builtUpArea+=flArea*1.12;
        for(const rm of fl.rooms){
          let doorDed=0;
          for(const op of fl.openings){ if(op.type!=='door') continue;
            const w=fl.walls.find(x=>x.id===op.wallId); if(!w) continue;
            const ox=w.x1+(w.x2-w.x1)*op.t, oy=w.y1+(w.y2-w.y1)*op.t;
            if(rm.points.some((pt,i)=>projectOnSeg(ox,oy,pt.x,pt.y,rm.points[(i+1)%rm.points.length].x,rm.points[(i+1)%rm.points.length].y).dist<0.35)) doorDed+=op.width; }
          const netArea=rm.area||0, grossArea=netArea*(1+b.floorWaste/100);
          const netSkirt=Math.max(0,(rm.perimeter||0)-doorDed), grossSkirt=netSkirt*(1+b.skirtWaste/100);
          const rKey=`fl_${rm.floorFinish||'oak'}`, rate=getRate(rKey,BASE_RATES_INR.floorDefault);
          flooringRows.push({floor:fl.name,room:rm.name,finish:rm.floorFinish||'oak',netArea,grossArea,
            boxes:Math.ceil(grossArea/(b.boxSize||1.44)),netSkirt,grossSkirt,rKey,rate,
            total:grossArea*rate+grossSkirt*getRate('skirting',BASE_RATES_INR.skirtingPerM)});
        }
        for(const w of fl.walls){
          const len=dist(w.x1,w.y1,w.x2,w.y2), h=w.height||fl.height, th=w.thickness||0.23;
          const ded=fl.openings.filter(o=>o.wallId===w.id).reduce((s,o)=>s+o.width*o.height,0);
          const netOne=Math.max(0,len*h-ded);
          const wt=wallTypeMap[w.type||w.wallType||'exterior']||wallTypeMap.exterior;
          wt.len+=len; wt.vol+=netOne*th; wt.grossArea+=len*h*2; wt.dedArea+=ded*2; wt.netArea+=netOne*2;
          netPaintArea+=netOne*2;
          [w.finishA||'cream',w.finishB||'white'].forEach(fin=>{
            if(!finishMap[fin]) finishMap[fin]={finish:fin,netArea:0,rateKey:`paint_${fin}`,baseInr:BASE_RATES_INR.paintDefault};
            finishMap[fin].netArea+=netOne; });
        }
        const cols=fl.columns||[]; let colVol=0,colShut=0;
        cols.forEach(c=>{ const area=c.shape==='circle'?Math.PI*(c.width/2)**2:c.width*c.depth;
          const per=c.shape==='circle'?Math.PI*c.width:2*(c.width+c.depth);
          colVol+=area*fl.height; colShut+=per*fl.height; });
        if(cols.length){ const rate=getRate('rcc_col',BASE_RATES_INR.rccConcrete); totalConcrete+=colVol;
          rccRows.push({floor:fl.name,item:`RCC Columns (${cols.length} nos)`,vol:colVol,shut:colShut,steelKg:colVol*120,rKey:'rcc_col',rate,total:colVol*rate}); }
        let slabCutout=0; const gi=state.floors.indexOf(fl);
        if(gi>0) (state.floors[gi-1].stairs||[]).forEach(st=>{const m=getStairMetrics(st,state.floors[gi-1].height); slabCutout+=m.totalW*m.totalD;});
        const netSlabArea=Math.max(0,flArea-slabCutout), slabVol=netSlabArea*(fl.slabThickness||0.15);
        if(slabVol>0.01){ const rate=getRate('rcc_slab',BASE_RATES_INR.rccSlab); totalConcrete+=slabVol;
          rccRows.push({floor:fl.name,item:`RCC Slab (${Math.round((fl.slabThickness||0.15)*1000)}mm, Net ${netSlabArea.toFixed(1)}m²)`,
            vol:slabVol,shut:netSlabArea,steelKg:slabVol*85,rKey:'rcc_slab',rate,total:slabVol*rate}); }
        fl.openings.forEach(op=>{ const key=`${op.type}_${op.width.toFixed(2)}x${op.height.toFixed(2)}`;
          if(!openingMap[key]) openingMap[key]={type:op.type,w:op.width,h:op.height,sill:op.sillHeight??op.sill??0,qty:0,floors:new Set(),
            rKey:`op_${key}`,baseInr:op.type==='door'?BASE_RATES_INR.doorUnit:BASE_RATES_INR.windowUnit};
          openingMap[key].qty++; openingMap[key].floors.add(fl.name); });
        (fl.stairs||[]).forEach(st=>{ const m=getStairMetrics(st,fl.height), vol=m.totalW*m.totalD*0.22;
          totalConcrete+=vol; const rate=getRate('stair_rcc',BASE_RATES_INR.stairPerM3);
          stairRows.push({floor:fl.name,type:st.type||st.stairType||'l-shaped',
            spec:`${m.risers}R × ${Math.round(m.riserH*1000)}mm | G ${Math.round(m.going*1000)}mm`,vol,rKey:'stair_rcc',rate,total:vol*rate}); });
        fl.furniture.forEach(f=>{ furnCount++; const key=`${f.type}__${f.finish||'default'}`;
          if(!furnMap[key]) furnMap[key]={name:f.name||f.type,cat:f.category||'Furniture',
            dims:`${f.width.toFixed(2)}×${f.depth.toFixed(2)}×${f.height.toFixed(2)}m`,finish:f.finish||'Default',qty:0,
            rKey:`furn_${f.type}`,baseInr:BASE_RATES_INR.furnDefault};
          furnMap[key].qty++; });
      });
      let dIdx=1,wIdx=1;
      const openingRows=Object.values(openingMap).map(o=>{ const rate=getRate(o.rKey,o.baseInr);
        return {...o,tag:o.type==='door'?`D${dIdx++}`:`W${wIdx++}`,floorsStr:[...o.floors].join(', '),rate,total:o.qty*rate}; });
      const wallRows=Object.values(wallTypeMap).map(w=>{const rate=getRate(w.rateKey,w.baseInr);return {...w,rate,total:w.vol*rate};});
      const finishRows=Object.values(finishMap).map(f=>{ const gross=f.netArea*(1+b.paintWaste/100), rate=getRate(f.rateKey,f.baseInr);
        return {...f,grossArea:gross,liters:(gross*b.coats)/(b.coverage||10),rate,total:gross*rate}; });
      const furnRows=Object.values(furnMap).map(f=>{const rate=getRate(f.rKey,f.baseInr);return {...f,rate,total:f.qty*rate};});
      const cats=[
        {name:'Masonry & Walls',cost:wallRows.reduce((s,x)=>s+x.total,0),col:'bg-indigo-500'},
        {name:'RCC Structure (Columns & Slabs)',cost:rccRows.reduce((s,x)=>s+x.total,0),col:'bg-slate-400'},
        {name:'Flooring & Skirting',cost:flooringRows.reduce((s,x)=>s+x.total,0),col:'bg-amber-500'},
        {name:'Plaster & Wall Finishes',cost:finishRows.reduce((s,x)=>s+x.total,0),col:'bg-cyan-500'},
        {name:'Doors & Windows',cost:openingRows.reduce((s,x)=>s+x.total,0),col:'bg-emerald-500'},
        {name:'Staircases',cost:stairRows.reduce((s,x)=>s+x.total,0),col:'bg-violet-500'},
        {name:'Furniture & Fixtures',cost:furnRows.reduce((s,x)=>s+x.total,0),col:'bg-rose-500'}];
      const subtotal=cats.reduce((s,c)=>s+c.cost,0), tax=subtotal*(b.taxPct/100);
      return {builtUpArea,carpetArea,netPaintArea,totalConcrete,furnCount,flooringRows,wallRows,finishRows,
        rccRows,openingRows,stairRows,furnRows,cats,subtotal,tax,grandTotal:subtotal+tax};
    }

    function renderBOQModal(){
      const data=computeBOQ(), box=document.getElementById('boq-content'), tab=state.boq.tab;
      document.getElementById('boq-footer-total').textContent=`Grand Total (incl. ${state.boq.taxPct}% Contingency/Tax): ${fmtMoney(data.grandTotal)}`;
      const rateInp=(k,v)=>`<input data-ratekey="${k}" type="number" value="${v}" class="boq-rate-inp w-20 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-0.5 text-right font-mono text-amber-300" />`;
      const tbl=(heads,rows)=>`<div class="bg-slate-950/60 border border-slate-800 rounded-xl overflow-x-auto"><table class="w-full text-left border-collapse"><thead class="bg-slate-900 text-[10px] uppercase text-slate-400 border-b border-slate-800"><tr>${heads.map(h=>`<th class="p-2">${h}</th>`).join('')}</tr></thead><tbody class="divide-y divide-slate-800/70">${rows}</tbody></table></div>`;
      if(tab==='summary'){
        const card=(l,v,sub,cls='text-white')=>`<div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3"><div class="text-[10px] text-slate-400">${l}</div><div class="text-sm font-bold ${cls}">${v}</div><div class="text-[10px] text-slate-500">${sub}</div></div>`;
        box.innerHTML=`<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          ${card('Built-Up Area',data.builtUpArea.toFixed(1)+' m²',(data.builtUpArea*10.7639).toFixed(0)+' sq ft')}
          ${card('Net Carpet Area',data.carpetArea.toFixed(1)+' m²',(data.carpetArea*10.7639).toFixed(0)+' sq ft','text-cyan-300')}
          ${card('Net Paint Area',data.netPaintArea.toFixed(1)+' m²','Both sides net','text-amber-300')}
          ${card('RCC Concrete',data.totalConcrete.toFixed(2)+' m³','Cols + Slabs + Stairs')}
          ${card('Furniture Items',data.furnCount+' pcs',data.furnRows.length+' unique SKUs','text-rose-300')}
          ${card('Grand Total',fmtMoney(data.grandTotal),'Incl. '+state.boq.taxPct+'% Tax','text-emerald-300')}</div>`
          +tbl(['Cost Category','Share %','Estimated Cost'],
            data.cats.map(c=>{const pct=data.subtotal>0?c.cost/data.subtotal*100:0;
              return `<tr><td class="p-2.5 font-medium">${c.name}</td><td class="p-2.5"><div class="flex items-center gap-2"><div class="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden"><div class="${c.col} h-full" style="width:${pct.toFixed(1)}%"></div></div><span class="font-mono text-[10px] w-10 text-right">${pct.toFixed(1)}%</span></div></td><td class="p-2.5 text-right font-mono font-semibold">${fmtMoney(c.cost)}</td></tr>`;}).join('')
            +`<tr class="bg-slate-900/60"><td class="p-2.5 font-semibold" colspan="2">Subtotal</td><td class="p-2.5 text-right font-mono font-bold">${fmtMoney(data.subtotal)}</td></tr>
              <tr><td class="p-2.5" colspan="2">Contingency & Tax (${state.boq.taxPct}%)</td><td class="p-2.5 text-right font-mono text-amber-300">${fmtMoney(data.tax)}</td></tr>
              <tr class="bg-emerald-950/30"><td class="p-2.5 font-bold text-emerald-300" colspan="2">GRAND TOTAL</td><td class="p-2.5 text-right font-mono font-extrabold text-emerald-300">${fmtMoney(data.grandTotal)}</td></tr>`);
      } else if(tab==='flooring'){
        box.innerHTML=tbl(['Floor','Room','Finish','Net m²','Gross m²','Boxes','Net Skirt (m)','Rate/m²','Total'],
          data.flooringRows.map(r=>`<tr><td class="p-2">${r.floor}</td><td class="p-2 font-semibold">${r.room}</td><td class="p-2 text-cyan-300">${r.finish}</td><td class="p-2 text-right font-mono">${r.netArea.toFixed(2)}</td><td class="p-2 text-right font-mono">${r.grossArea.toFixed(2)}</td><td class="p-2 text-right font-mono">${r.boxes}</td><td class="p-2 text-right font-mono">${r.netSkirt.toFixed(1)}m</td><td class="p-2 text-right">${rateInp(r.rKey,r.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(r.total)}</td></tr>`).join(''));
      } else if(tab==='walls'){
        box.innerHTML=tbl(['Wall Type','Length (m)','Masonry Vol (m³)','Gross Area (m²)','Openings Ded.','Net Area (m²)','Rate/m³','Total'],
          data.wallRows.map(w=>`<tr><td class="p-2 font-semibold">${w.label}</td><td class="p-2 text-right font-mono">${w.len.toFixed(2)}</td><td class="p-2 text-right font-mono">${w.vol.toFixed(2)}</td><td class="p-2 text-right font-mono">${w.grossArea.toFixed(1)}</td><td class="p-2 text-right font-mono text-rose-300">-${w.dedArea.toFixed(1)}</td><td class="p-2 text-right font-mono text-cyan-300">${w.netArea.toFixed(1)}</td><td class="p-2 text-right">${rateInp(w.rateKey,w.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(w.total)}</td></tr>`).join(''))
          +tbl(['Wall Finish (Side A + Side B)','Net Area (m²)','Gross w/ Waste',`Est. Paint (${state.boq.coats} Coats)`,'Rate/m²','Total'],
          data.finishRows.map(f=>`<tr><td class="p-2 font-semibold">${f.finish}</td><td class="p-2 text-right font-mono">${f.netArea.toFixed(1)}</td><td class="p-2 text-right font-mono">${f.grossArea.toFixed(1)}</td><td class="p-2 text-right font-mono text-amber-300">${f.liters.toFixed(1)} L</td><td class="p-2 text-right">${rateInp(f.rateKey,f.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(f.total)}</td></tr>`).join(''));
      } else if(tab==='structure'){
        box.innerHTML=tbl(['Floor','RCC Structural Element','Concrete (m³)','Shuttering (m²)','Est. Steel (kg)','Rate/m³','Total'],
          data.rccRows.map(r=>`<tr><td class="p-2">${r.floor}</td><td class="p-2 font-semibold">${r.item}</td><td class="p-2 text-right font-mono">${r.vol.toFixed(2)}</td><td class="p-2 text-right font-mono">${r.shut.toFixed(1)}</td><td class="p-2 text-right font-mono text-amber-300">${Math.round(r.steelKg)} kg</td><td class="p-2 text-right">${rateInp(r.rKey,r.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(r.total)}</td></tr>`).join(''))
          +tbl(['Tag','Opening Type','Dimensions (W×H)','Floors','Qty','Unit Rate','Total'],
          data.openingRows.map(o=>`<tr><td class="p-2 font-mono font-bold text-cyan-300">${o.tag}</td><td class="p-2 capitalize font-semibold">${o.type}</td><td class="p-2 font-mono">${o.w.toFixed(2)}m × ${o.h.toFixed(2)}m</td><td class="p-2">${o.floorsStr}</td><td class="p-2 text-right font-mono">${o.qty}</td><td class="p-2 text-right">${rateInp(o.rKey,o.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(o.total)}</td></tr>`).join(''))
          +(data.stairRows.length?tbl(['Floor','Staircase Type','Riser & Going Spec','Concrete (m³)','Rate/m³','Total'],
          data.stairRows.map(s=>`<tr><td class="p-2">${s.floor}</td><td class="p-2 font-semibold">${s.type}</td><td class="p-2 font-mono text-cyan-300">${s.spec}</td><td class="p-2 text-right font-mono">${s.vol.toFixed(2)}</td><td class="p-2 text-right">${rateInp(s.rKey,s.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(s.total)}</td></tr>`).join('')):'');
      } else {
        box.innerHTML=tbl(['Item Name','Category','Dimensions','Finish','Qty','Unit Price','Extended Total'],
          data.furnRows.map(f=>`<tr><td class="p-2 font-semibold">${f.name}</td><td class="p-2">${f.cat}</td><td class="p-2 font-mono text-[11px]">${f.dims}</td><td class="p-2 text-cyan-300">${f.finish}</td><td class="p-2 text-right font-mono">${f.qty}</td><td class="p-2 text-right">${rateInp(f.rKey,f.rate)}</td><td class="p-2 text-right font-mono font-semibold text-emerald-300">${fmtMoney(f.total)}</td></tr>`).join(''));
      }
      box.querySelectorAll('.boq-rate-inp').forEach(inp=>inp.onchange=e=>{
        state.boq.customRates[e.target.dataset.ratekey]=Math.max(0,parseFloat(e.target.value)||0); renderBOQModal(); });
    }

    function exportBOQCSV(){
      const d=computeBOQ();
      const rows=[['ARCHSTUDIO 3D PRO — QUANTITY TAKEOFF & COST ESTIMATE (BOQ)'],
        ['Currency',state.boq.currency,'Scope',state.boq.scope,'Grand Total',Math.round(d.grandTotal)],[],
        ['CATEGORY SUMMARY'],['Category','Estimated Cost'],...d.cats.map(c=>[c.name,Math.round(c.cost)]),
        ['Subtotal',Math.round(d.subtotal)],[`Contingency/Tax (${state.boq.taxPct}%)`,Math.round(d.tax)],['GRAND TOTAL',Math.round(d.grandTotal)],[],
        ['FLOORING & SKIRTING SCHEDULE'],['Floor','Room','Finish','Net m2','Gross m2','Boxes','Net Skirting m','Total'],
        ...d.flooringRows.map(r=>[r.floor,r.room,r.finish,r.netArea.toFixed(2),r.grossArea.toFixed(2),r.boxes,r.netSkirt.toFixed(2),Math.round(r.total)]),[],
        ['OPENINGS SCHEDULE'],['Tag','Type','Width m','Height m','Qty','Total'],
        ...d.openingRows.map(o=>[o.tag,o.type,o.w.toFixed(2),o.h.toFixed(2),o.qty,Math.round(o.total)]),[],
        ['FURNITURE BOM'],['Item','Category','Dimensions','Finish','Qty','Unit Price','Total'],
        ...d.furnRows.map(f=>[f.name,f.cat,f.dims,f.finish,f.qty,f.rate,Math.round(f.total)])];
      dlBlob(new Blob([rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n')],
        {type:'text/csv;charset=utf-8;'}),'ArchStudio3D_BOQ.csv');
      showToast('BOQ Excel CSV exported (ArchStudio3D_BOQ.csv)!');
    }
    function printBOQReport(){
      const d=computeBOQ(), w=window.open('','_blank','width=1000,height=800');
      if(!w){ showToast('Popup blocked — allow popups to print PDF'); return; }
      w.document.write(`<!DOCTYPE html><html><head><title>ArchStudio 3D Pro — BOQ Report</title><style>body{font-family:Inter,sans-serif;padding:28px;color:#0f172a;font-size:12px}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f1f5f9}.r{text-align:right}</style></head><body>
        <h1>ArchStudio 3D Pro — Quantity Takeoff & Cost Estimate</h1>
        <p>Built-Up Area: <b>${d.builtUpArea.toFixed(1)} m²</b> | Carpet Area: <b>${d.carpetArea.toFixed(1)} m²</b> | RCC Concrete: <b>${d.totalConcrete.toFixed(2)} m³</b> | Grand Total: <b>${fmtMoney(d.grandTotal)}</b></p>
        <h3>Cost Summary</h3><table><tr><th>Category</th><th class="r">Cost</th></tr>${d.cats.map(c=>`<tr><td>${c.name}</td><td class="r">${fmtMoney(c.cost)}</td></tr>`).join('')}<tr><th>GRAND TOTAL (incl. ${state.boq.taxPct}% Tax)</th><th class="r">${fmtMoney(d.grandTotal)}</th></tr></table>
        <h3>Flooring & Skirting</h3><table><tr><th>Floor</th><th>Room</th><th>Finish</th><th class="r">Gross m²</th><th class="r">Boxes</th><th class="r">Total</th></tr>${d.flooringRows.map(r=>`<tr><td>${r.floor}</td><td>${r.room}</td><td>${r.finish}</td><td class="r">${r.grossArea.toFixed(2)}</td><td class="r">${r.boxes}</td><td class="r">${fmtMoney(r.total)}</td></tr>`).join('')}</table>
        <h3>Furniture BOM</h3><table><tr><th>Item</th><th>Finish</th><th class="r">Qty</th><th class="r">Total</th></tr>${d.furnRows.map(f=>`<tr><td>${f.name}</td><td>${f.finish}</td><td class="r">${f.qty}</td><td class="r">${fmtMoney(f.total)}</td></tr>`).join('')}</table>
        <script>window.onload=()=>{window.print();}<\/script></body></html>`);
      w.document.close();
    }

    // =========================================================================
    // 10. PHASE 4: EXPORT HUB (3D .GLB, 2D VECTOR .SVG BLUEPRINT, AUTOCAD .DXF)
    // =========================================================================
    function exportGLBModel(){
      const scope=document.getElementById('exp-glb-scope').value, fmt=document.getElementById('exp-glb-format').value;
      const incFurn=document.getElementById('exp-glb-furn').checked, incCeil=document.getElementById('exp-glb-ceil').checked;
      const prevCut=state.wallCutawayMode, prevCeil=state.ceilingMode, prevScope=state.showAllFloors3D;
      const restore=()=>{ state.wallCutawayMode=prevCut; state.ceilingMode=prevCeil; state.showAllFloors3D=prevScope; rebuild3DScene(); };
      state.wallCutawayMode='full'; state.ceilingMode=incCeil?'show':'off'; state.showAllFloors3D=(scope==='all');
      rebuild3DScene();
      const exportGroup=new THREE.Group(); exportGroup.name='ArchStudio3D_Project';
      dynamicGroup3D.children.forEach(ch=>{ if(!incFurn&&ch.userData&&ch.userData.furnId) return; exportGroup.add(ch.clone(true)); });
      new GLTFExporter().parse(exportGroup,result=>{
        const blob=result instanceof ArrayBuffer?new Blob([result],{type:'model/gltf-binary'})
          :new Blob([JSON.stringify(result)],{type:'application/json'});
        const fname=result instanceof ArrayBuffer?'ArchStudio3D_Model.glb':'ArchStudio3D_Model.gltf';
        dlBlob(blob,fname); showToast(`Exported ${fname} (${(blob.size/1048576).toFixed(2)} MB)`); restore();
      },err=>{ console.error(err); showToast('GLB Export failed — check console'); restore(); },{binary:fmt==='glb'});
    }

    function generateBlueprintSVG(){
      const theme=document.getElementById('exp-svg-theme').value, scope=document.getElementById('exp-svg-scope').value;
      const showDims=document.getElementById('exp-svg-dims').checked, showFurn=document.getElementById('exp-svg-furn').checked,
            showTags=document.getElementById('exp-svg-tags').checked;
      const floors=scope==='all'?state.floors:[curFloor()], isBP=theme==='blueprint';
      const bg=isBP?'#0c2340':'#ffffff', ink=isBP?'#e0f2fe':'#0f172a', wallFill=isBP?'#1e3a5f':'#cbd5e1',
            dimCol=isBP?'#38bdf8':'#2563eb', subCol=isBP?'#7dd3fc':'#64748b';
      const scale=60,panelW=760,panelH=620,totalW=panelW*floors.length,totalH=panelH+90;
      let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" style="background:${bg};font-family:Inter,sans-serif">`;
      svg+=`<rect x="10" y="10" width="${totalW-20}" height="${totalH-20}" fill="none" stroke="${ink}" stroke-width="2"/>`;
      let dTag=1,wTag=1;
      floors.forEach((fl,fi)=>{
        const ox=fi*panelW; let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
        fl.walls.forEach(w=>{minX=Math.min(minX,w.x1,w.x2);maxX=Math.max(maxX,w.x1,w.x2);minY=Math.min(minY,w.y1,w.y2);maxY=Math.max(maxY,w.y1,w.y2);});
        if(!fl.walls.length){minX=-4;maxX=4;minY=-3;maxY=3;}
        const cx=(minX+maxX)/2, cy=(minY+maxY)/2;
        const sx=x=>ox+panelW/2+(x-cx)*scale, sy=y=>panelH/2+(y-cy)*scale;
        svg+=`<text x="${ox+28}" y="38" fill="${ink}" font-size="14" font-weight="800">${fl.name.toUpperCase()} — FLOOR PLAN</text>`;
        fl.rooms.forEach(r=>{
          svg+=`<polygon points="${r.points.map(p=>`${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')}" fill="${isBP?'rgba(56,189,248,0.08)':'#f8fafc'}"/>`;
          svg+=`<text x="${sx(r.cx)}" y="${sy(r.cy)-4}" text-anchor="middle" fill="${ink}" font-size="11" font-weight="700">${r.name}</text>`;
          svg+=`<text x="${sx(r.cx)}" y="${sy(r.cy)+10}" text-anchor="middle" fill="${subCol}" font-size="9.5">${r.area.toFixed(1)} m²</text>`; });
        if(showFurn) fl.furniture.forEach(f=>{
          svg+=`<g transform="translate(${sx(f.x).toFixed(1)},${sy(f.y).toFixed(1)}) rotate(${((f.rotation||0)*180/Math.PI).toFixed(1)})"><rect x="${(-f.width*scale/2).toFixed(1)}" y="${(-f.depth*scale/2).toFixed(1)}" width="${(f.width*scale).toFixed(1)}" height="${(f.depth*scale).toFixed(1)}" fill="none" stroke="${subCol}" stroke-dasharray="3,2"/></g>`; });
        fl.walls.forEach(w=>{
          svg+=`<line x1="${sx(w.x1)}" y1="${sy(w.y1)}" x2="${sx(w.x2)}" y2="${sy(w.y2)}" stroke="${ink}" stroke-width="${Math.max(3,w.thickness*scale)}" stroke-linecap="square"/>`;
          svg+=`<line x1="${sx(w.x1)}" y1="${sy(w.y1)}" x2="${sx(w.x2)}" y2="${sy(w.y2)}" stroke="${wallFill}" stroke-width="${Math.max(1.5,w.thickness*scale-2.5)}" stroke-linecap="square"/>`; });
        fl.openings.forEach(op=>{ const w=fl.walls.find(x=>x.id===op.wallId); if(!w) return;
          const x=w.x1+(w.x2-w.x1)*op.t, y=w.y1+(w.y2-w.y1)*op.t, tag=op.type==='door'?`D${dTag++}`:`W${wTag++}`;
          if(showTags) svg+=`<circle cx="${sx(x)}" cy="${sy(y)}" r="9" fill="${bg}" stroke="${dimCol}"/><text x="${sx(x)}" y="${sy(y)+3}" text-anchor="middle" fill="${dimCol}" font-size="8" font-weight="800">${tag}</text>`; });
        (fl.columns||[]).forEach(c=>{ svg+=`<rect x="${sx(c.x)-c.width*scale/2}" y="${sy(c.y)-c.depth*scale/2}" width="${c.width*scale}" height="${c.depth*scale}" fill="${ink}"/>`; });
        if(showDims){ const xL=sx(minX),xR=sx(maxX),yT=sy(minY)-34,xDimL=xL-34;
          svg+=`<line x1="${xL}" y1="${yT}" x2="${xR}" y2="${yT}" stroke="${dimCol}"/><text x="${(xL+xR)/2}" y="${yT-6}" text-anchor="middle" fill="${dimCol}" font-size="10.5" font-weight="700">${(maxX-minX).toFixed(2)} m</text>`;
          svg+=`<line x1="${xDimL}" y1="${sy(minY)}" x2="${xDimL}" y2="${sy(maxY)}" stroke="${dimCol}"/><text x="${xDimL-8}" y="${(sy(minY)+sy(maxY))/2}" text-anchor="middle" fill="${dimCol}" font-size="10.5" font-weight="700" transform="rotate(-90 ${xDimL-8} ${(sy(minY)+sy(maxY))/2})">${(maxY-minY).toFixed(2)} m</text>`; }
      });
      const tbY=totalH-76;
      svg+=`<rect x="20" y="${tbY}" width="${totalW-40}" height="56" fill="${isBP?'#08172b':'#f1f5f9'}" stroke="${ink}"/>`;
      svg+=`<text x="34" y="${tbY+23}" fill="${ink}" font-size="13" font-weight="800">ARCHSTUDIO 3D PRO — ARCHITECTURAL FLOOR PLAN</text>`;
      svg+=`<text x="34" y="${tbY+42}" fill="${subCol}" font-size="10">NORTH: ${state.sun.northAngle}°  •  SCALE: 1:100  •  DATE: ${new Date().toISOString().slice(0,10)}</text></svg>`;
      return svg;
    }

    function exportAutoCADDXF(){
      const unitMult=document.getElementById('exp-dxf-units').value==='mm'?1000:1;
      const incFurn=document.getElementById('exp-dxf-furn').checked, fl=curFloor();
      const out=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1009','0','ENDSEC','0','SECTION','2','ENTITIES'];
      let entities=0;
      const addLine=(layer,col,x1,y1,x2,y2)=>{entities++;out.push('0','LINE','8',layer,'62',String(col),
        '10',(x1*unitMult).toFixed(2),'20',(-y1*unitMult).toFixed(2),'11',(x2*unitMult).toFixed(2),'21',(-y2*unitMult).toFixed(2));};
      const addText=(layer,col,x,y,h,txt)=>{entities++;out.push('0','TEXT','8',layer,'62',String(col),
        '10',(x*unitMult).toFixed(2),'20',(-y*unitMult).toFixed(2),'40',(h*unitMult).toFixed(2),'1',txt);};
      fl.walls.forEach(w=>{ const layer=(w.type||w.wallType)==='interior'?'A-WALL-INT':'A-WALL-EXT';
        const col=layer==='A-WALL-INT'?8:7, len=dist(w.x1,w.y1,w.x2,w.y2)||1;
        const nx=(-(w.y2-w.y1)/len)*(w.thickness/2), ny=((w.x2-w.x1)/len)*(w.thickness/2);
        addLine(layer,col,w.x1+nx,w.y1+ny,w.x2+nx,w.y2+ny); addLine(layer,col,w.x1-nx,w.y1-ny,w.x2-nx,w.y2-ny); });
      fl.openings.forEach(op=>{ const w=fl.walls.find(x=>x.id===op.wallId); if(!w) return;
        const cx=w.x1+(w.x2-w.x1)*op.t, cy=w.y1+(w.y2-w.y1)*op.t, ang=Math.atan2(w.y2-w.y1,w.x2-w.x1);
        const dx=Math.cos(ang)*(op.width/2), dy=Math.sin(ang)*(op.width/2);
        if(op.type==='door') addLine('A-DOOR',30,cx-dx,cy-dy,cx-dx-dy*2,cy-dy+dx*2);
        else addLine('A-WIND',4,cx-dx,cy-dy,cx+dx,cy+dy); });
      (fl.columns||[]).forEach(c=>{ const hw=c.width/2,hd=c.depth/2;
        addLine('A-COLS',1,c.x-hw,c.y-hd,c.x+hw,c.y-hd); addLine('A-COLS',1,c.x+hw,c.y-hd,c.x+hw,c.y+hd);
        addLine('A-COLS',1,c.x+hw,c.y+hd,c.x-hw,c.y+hd); addLine('A-COLS',1,c.x-hw,c.y+hd,c.x-hw,c.y-hd);
        addLine('A-COLS',1,c.x-hw,c.y-hd,c.x+hw,c.y+hd); });
      (fl.stairs||[]).forEach(st=>{ const m=getStairMetrics(st,fl.height),hw=m.totalW/2,hd=m.totalD/2;
        addLine('A-STRS',5,st.x-hw,st.y-hd,st.x+hw,st.y-hd); addLine('A-STRS',5,st.x+hw,st.y-hd,st.x+hw,st.y+hd);
        addLine('A-STRS',5,st.x+hw,st.y+hd,st.x-hw,st.y+hd); addLine('A-STRS',5,st.x-hw,st.y+hd,st.x-hw,st.y-hd); });
      if(incFurn) fl.furniture.forEach(f=>{ const hw=f.width/2,hd=f.depth/2;
        addLine('A-FURN',3,f.x-hw,f.y-hd,f.x+hw,f.y-hd); addLine('A-FURN',3,f.x+hw,f.y-hd,f.x+hw,f.y+hd);
        addLine('A-FURN',3,f.x+hw,f.y+hd,f.x-hw,f.y+hd); addLine('A-FURN',3,f.x-hw,f.y+hd,f.x-hw,f.y-hd); });
      fl.rooms.forEach(r=>addText('A-TEXT',2,r.cx,r.cy,0.22,`${r.name} (${r.area.toFixed(1)}m2)`));
      out.push('0','ENDSEC','0','EOF');
      dlBlob(new Blob([out.join('\n')],{type:'application/dxf'}),`ArchStudio3D_${fl.name.replace(/\W+/g,'_')}.dxf`);
      showToast(`Downloaded AutoCAD DXF (${entities} entities, layered)`);
    }

    // ---- PHASE 4 EVENT LISTENERS ----
    const modalBOQ=document.getElementById('modal-boq'), modalExport=document.getElementById('modal-export');
    document.getElementById('btn-boq-open').onclick=()=>{modalBOQ.classList.remove('hidden');renderBOQModal();};
    document.getElementById('btn-boq-close').onclick=()=>modalBOQ.classList.add('hidden');
    modalBOQ.addEventListener('click',e=>{if(e.target===modalBOQ)modalBOQ.classList.add('hidden');});
    document.getElementById('boq-scope-all').onclick=e=>{state.boq.scope='all';
      e.target.className='px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold';
      document.getElementById('boq-scope-active').className='px-2.5 py-1 rounded-md text-slate-300 hover:text-white font-medium';renderBOQModal();};
    document.getElementById('boq-scope-active').onclick=e=>{state.boq.scope='active';
      e.target.className='px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold';
      document.getElementById('boq-scope-all').className='px-2.5 py-1 rounded-md text-slate-300 hover:text-white font-medium';renderBOQModal();};
    document.getElementById('boq-currency').onchange=e=>{state.boq.currency=e.target.value;state.boq.customRates={};renderBOQModal();};
    [['boq-w-floor','floorWaste'],['boq-w-paint','paintWaste'],['boq-w-skirt','skirtWaste'],['boq-coats','coats'],
     ['boq-cov','coverage'],['boq-box','boxSize'],['boq-tax','taxPct']].forEach(([id,key])=>{
      document.getElementById(id).oninput=e=>{state.boq[key]=parseFloat(e.target.value)||0;renderBOQModal();};});
    document.querySelectorAll('.boq-tab').forEach(btn=>btn.onclick=()=>{state.boq.tab=btn.dataset.boqtab;
      document.querySelectorAll('.boq-tab').forEach(b=>b.classList.toggle('active',b.dataset.boqtab===state.boq.tab));renderBOQModal();});
    document.getElementById('btn-boq-csv').onclick=exportBOQCSV;
    document.getElementById('btn-boq-print').onclick=printBOQReport;
    document.getElementById('btn-export-open').onclick=()=>modalExport.classList.remove('hidden');
    document.getElementById('btn-export-close').onclick=()=>modalExport.classList.add('hidden');
    modalExport.addEventListener('click',e=>{if(e.target===modalExport)modalExport.classList.add('hidden');});
    document.getElementById('btn-do-glb').onclick=exportGLBModel;
    document.getElementById('btn-do-svg').onclick=()=>{ dlBlob(new Blob([generateBlueprintSVG()],
      {type:'image/svg+xml;charset=utf-8'}),'ArchStudio3D_Blueprint.svg'); showToast('Downloaded Vector Blueprint (.svg)!'); };
    document.getElementById('btn-do-svg-pdf').onclick=()=>{ const w=window.open('','_blank','width=1100,height=800');
      if(!w){showToast('Popup blocked — allow popups to print PDF');return;}
      w.document.write(`<!DOCTYPE html><html><head><title>ArchStudio 3D Pro — Blueprint Sheet</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#fff}svg{max-width:100%;height:auto}</style></head><body>${generateBlueprintSVG()}<script>window.onload=()=>{window.print();}<\/script></body></html>`);
      w.document.close(); };
    document.getElementById('btn-do-dxf').onclick=exportAutoCADDXF;
    document.getElementById('btn-exp-json-save').onclick=()=>{
      dlBlob(new Blob([JSON.stringify({floors:state.floors,activeFloorIndex:state.activeFloorIndex,sun:state.sun,boq:state.boq},null,2)],
        {type:'application/json'}),'ArchStudio3D_Project.json'); showToast('Saved ArchStudio3D_Project.json!'); };
    document.getElementById('inp-exp-json-load').onchange=e=>{ const file=e.target.files[0]; if(!file) return;
      const reader=new FileReader();
      reader.onload=ev=>{ try{ const parsed=JSON.parse(ev.target.result);
          if(parsed.floors){state.floors=parsed.floors;state.activeFloorIndex=Math.min(parsed.activeFloorIndex||0,parsed.floors.length-1);}
          if(parsed.sun) Object.assign(state.sun,parsed.sun);
          if(parsed.boq) Object.assign(state.boq,parsed.boq);
          state.floors.forEach(f=>detectRoomsForFloor(f));
          modalExport.classList.add('hidden'); state.selected=null; detachGizmo(); renderFloorTabs(); updateInspector(); syncAll(); fit2DView();
          showToast('Project JSON loaded!');
        }catch{ showToast('Invalid JSON file'); } };
      reader.readAsText(file); };
    document.getElementById('btn-exp-reset-duplex').onclick=()=>{modalExport.classList.add('hidden');document.getElementById('btn-sample').click();};
    document.getElementById('btn-exp-clear-floor').onclick=()=>{modalExport.classList.add('hidden');document.getElementById('btn-clear').click();};
    window.addEventListener('keydown',e=>{ if(e.key==='Escape'){modalBOQ.classList.add('hidden');modalExport.classList.add('hidden');} });


    // Keyboard Shortcuts
    window.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      state.fp.keys[e.key.toLowerCase()] = true;
      if (e.key === 'Escape' && state.fp.active) { exitWalkthrough(); return; }
      if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) { enterWalkthrough(); return; }
      if (state.fp.active) return;
      if (e.code === 'Space') { inter2d.spaceDown = true; e.preventDefault(); }
      if (e.key === 'Shift') inter2d.shiftDown = true;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
      if (e.key === 'Escape') { inter2d.wallStart = null; setTool('select'); detachGizmo(); render2D(); }
      if (e.key.toLowerCase() === 'w') setTool('wall');
      if (e.key.toLowerCase() === 'v') setTool('select');
      if (e.key.toLowerCase() === 'c') setTool('column');
      if (e.key.toLowerCase() === 's') setTool('stair');
      if (e.key.toLowerCase() === 'g' && transformControls.object) setGizmoMode('translate');
      if (e.key.toLowerCase() === 'r') {
        if (transformControls.object) setGizmoMode('rotate');
        else if (state.selected?.kind === 'stair') document.getElementById('btn-stair-rot90').click();
      }
    });
    window.addEventListener('keyup', e => {
      state.fp.keys[e.key.toLowerCase()] = false;
      if (e.code === 'Space') inter2d.spaceDown = false;
      if (e.key === 'Shift') inter2d.shiftDown = false;
    });
    window.addEventListener('resize', () => { resize2D(); resize3D(); });

    // Initialize App on Load
    window.onload = () => {
      renderCatalogUI();
      resize2D();
      resize3D();
      let restored=false; try{const raw=localStorage.getItem('archstudio3d_autosave_v1'); if(raw){const p=JSON.parse(raw); if(p.floors&&p.floors.length){state.floors=p.floors;state.activeFloorIndex=Math.min(p.activeFloorIndex||0,p.floors.length-1);if(p.sun)Object.assign(state.sun,p.sun);if(p.boq)Object.assign(state.boq,p.boq);if(p.units){state.units=p.units;document.getElementById('btn-toggle-units').textContent=p.units;}state.floors.forEach(f=>detectRoomsForFloor(f));renderFloorTabs();updateInspector();syncAll();fit2DView();restored=true;}}}catch(e){}
      if(!restored) loadSampleDuplex();
      updateSunAndAtmosphere(false);
      animate3D();
    };
  