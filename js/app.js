import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { TransformControls } from 'three/addons/controls/TransformControls.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// === START OF PART 2 ===

    // =========================================================
    // 1. UTILITIES & GEOMETRY HELPERS
    // =========================================================
    let _idSeq = 1;
    const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${(_idSeq++).toString(36)}`;
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const dist2D = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

    let _toastTimer = null;
    function toast(msg, ms = 2400) {
      const el = document.getElementById('toast-box');
      if (!el) return;
      el.textContent = msg;
      el.style.opacity = '1';
      clearTimeout(_toastTimer);
      _toastTimer = setTimeout(() => { el.style.opacity = '0'; }, ms);
    }

    function fmtLen(m) {
      if (state.units === 'ft') {
        const ft = m * 3.28084;
        let whole = Math.floor(ft);
        let inch = Math.round((ft - whole) * 12);
        if (inch === 12) { whole += 1; inch = 0; }
        return `${whole}'${inch}"`;
      }
      return `${m.toFixed(2)} m`;
    }

    function fmtArea(m2) {
      if (state.units === 'ft') return `${(m2 * 10.7639).toFixed(1)} ft²`;
      return `${m2.toFixed(2)} m²`;
    }

    function projectPointOnSegment(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-8) return { t: 0, x: a.x, y: a.y, dist: dist2D(p, a) };
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
      const x = a.x + t * dx, y = a.y + t * dy;
      return { t, x, y, dist: Math.hypot(p.x - x, p.y - y) };
    }

    function polygonSignedArea(pts) {
      let s = 0;
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        s += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
      }
      return s * 0.5;
    }

    function polygonCentroid(pts) {
      let cx = 0, cy = 0, a = 0;
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const f = pts[i].x * pts[j].y - pts[j].x * pts[i].y;
        a += f;
        cx += (pts[i].x + pts[j].x) * f;
        cy += (pts[i].y + pts[j].y) * f;
      }
      if (Math.abs(a) < 1e-6) {
        const sx = pts.reduce((acc, p) => acc + p.x, 0) / (pts.length || 1);
        const sy = pts.reduce((acc, p) => acc + p.y, 0) / (pts.length || 1);
        return { x: sx, y: sy };
      }
      return { x: cx / (3 * a), y: cy / (3 * a) };
    }

    function pointInPoly(pt, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y;
        const xj = poly[j].x, yj = poly[j].y;
        const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
          (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi) || 1e-9) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    }

    // =========================================================
    // 2. ARCHITECTURAL LIBRARIES & PROCEDURAL PBR TEXTURES
    // =========================================================
    const WALL_TYPES = {
      exterior: { label: 'Exterior (230mm)', thickness: 0.23, heightOverride: null, color2D: '#e2e8f0' },
      interior: { label: 'Partition (115mm)', thickness: 0.115, heightOverride: null, color2D: '#94a3b8' },
      low:      { label: 'Low Wall (1.2m)', thickness: 0.15, heightOverride: 1.2, color2D: '#38bdf8' }
    };

    const FLOOR_MATERIALS = [
      { id: 'oak',        name: 'Warm Oak',           color: '#b88b5a', rough: 0.48, metal: 0.02, pattern: 'planks',      rateINR: 1650 },
      { id: 'walnut',     name: 'Walnut Herringbone', color: '#6b4730', rough: 0.42, metal: 0.04, pattern: 'herringbone', rateINR: 2200 },
      { id: 'porcelain',  name: 'Vitrified Porcelain',color: '#e8e4dc', rough: 0.22, metal: 0.05, pattern: 'tile',        rateINR: 1150 },
      { id: 'marble',     name: 'Carrara Marble',     color: '#f2f3f5', rough: 0.16, metal: 0.05, pattern: 'marble',      rateINR: 2800 },
      { id: 'slate',      name: 'Charcoal Slate',     color: '#3f454e', rough: 0.65, metal: 0.04, pattern: 'tile',        rateINR: 1400 },
      { id: 'terracotta', name: 'Terracotta Tile',    color: '#b86245', rough: 0.72, metal: 0.02, pattern: 'tile',        rateINR: 1250 },
      { id: 'microcement',name: 'Microcement Grey',   color: '#9ca3af', rough: 0.62, metal: 0.02, pattern: 'concrete',    rateINR: 1850 },
      { id: 'carpet',     name: 'Beige Woven Carpet', color: '#cfc4b2', rough: 0.92, metal: 0.00, pattern: 'fabric',      rateINR: 950  }
    ];

    const WALL_FINISHES = [
      { id: 'warm_white', name: 'Warm White Plaster', color: '#f3f0e8', rough: 0.86, pattern: 'plaster'  },
      { id: 'alabaster',  name: 'Alabaster Cream',    color: '#ebe3d3', rough: 0.85, pattern: 'plaster'  },
      { id: 'sage',       name: 'Sage Green Matte',   color: '#8da18f', rough: 0.84, pattern: 'plaster'  },
      { id: 'clay',       name: 'Terracotta Wash',    color: '#c9886e', rough: 0.88, pattern: 'plaster'  },
      { id: 'charcoal',   name: 'Charcoal Accent',    color: '#343a44', rough: 0.78, pattern: 'plaster'  },
      { id: 'navy',       name: 'Deep Navy Matte',    color: '#253752', rough: 0.80, pattern: 'plaster'  },
      { id: 'travertine', name: 'Travertine Stone',   color: '#dfd5c3', rough: 0.55, pattern: 'marble'   },
      { id: 'teak_flute', name: 'Fluted Teak Panel',  color: '#8f5d38', rough: 0.52, pattern: 'fluted'   },
      { id: 'brick',      name: 'Exposed Brick',      color: '#9e503b', rough: 0.90, pattern: 'brick'    },
      { id: 'concrete',   name: 'Architectural Conc.',color: '#8b929a', rough: 0.76, pattern: 'concrete' }
    ];

    const FURNITURE_FINISHES = [
      { id: 'boucle',   name: 'Cream Bouclé',    color: '#ece6da', rough: 0.90, metal: 0.00, pattern: 'fabric' },
      { id: 'velvet',   name: 'Charcoal Velvet', color: '#39404a', rough: 0.82, metal: 0.04, pattern: 'fabric' },
      { id: 'cognac',   name: 'Cognac Leather',  color: '#9b552b', rough: 0.44, metal: 0.05, pattern: 'leather'},
      { id: 'sage_lin', name: 'Sage Linen',      color: '#7f9482', rough: 0.88, metal: 0.00, pattern: 'fabric' },
      { id: 'nat_oak',  name: 'Natural Oak',     color: '#c49a6c', rough: 0.46, metal: 0.02, pattern: 'planks' },
      { id: 'walnut',   name: 'Deep Walnut',     color: '#5a3a25', rough: 0.40, metal: 0.03, pattern: 'planks' },
      { id: 'marble',   name: 'Carrara Marble',  color: '#f0f2f4', rough: 0.16, metal: 0.06, pattern: 'marble' },
      { id: 'matte_blk',name: 'Matte Black',     color: '#22262c', rough: 0.42, metal: 0.35, pattern: 'plaster'},
      { id: 'brass',    name: 'Brushed Brass',   color: '#cfa352', rough: 0.28, metal: 0.88, pattern: 'plaster'}
    ];

    const _texCache = new Map();
    const _matCache = new Map();

    function makeProceduralTexture(key, baseHex, pattern = 'plaster', repeatX = 1, repeatY = 1) {
      const cKey = `${key}_${repeatX}_${repeatY}`;
      if (_texCache.has(cKey)) return _texCache.get(cKey);

      const size = 256;
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, size, size);

      if (pattern === 'planks') {
        const rows = 6;
        const rh = size / rows;
        for (let r = 0; r < rows; r++) {
          ctx.fillStyle = `rgba(${r % 2 ? 255 : 0},${r % 2 ? 240 : 0},${r % 2 ? 210 : 0},0.05)`;
          ctx.fillRect(0, r * rh, size, rh);
          ctx.strokeStyle = 'rgba(0,0,0,0.22)';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(0, r * rh); ctx.lineTo(size, r * rh); ctx.stroke();
          const joint = ((r * 83) % 210) + 20;
          ctx.beginPath(); ctx.moveTo(joint, r * rh); ctx.lineTo(joint, (r + 1) * rh); ctx.stroke();
          for (let g = 0; g < 10; g++) {
            ctx.strokeStyle = 'rgba(40,20,5,0.06)';
            ctx.beginPath();
            ctx.moveTo(0, r * rh + g * (rh / 10));
            ctx.bezierCurveTo(80, r * rh + g * (rh / 10) + 2, 170, r * rh + g * (rh / 10) - 2, size, r * rh + g * (rh / 10));
            ctx.stroke();
          }
        }
      } else if (pattern === 'herringbone') {
        ctx.strokeStyle = 'rgba(0,0,0,0.24)';
        ctx.lineWidth = 1.2;
        const step = 32;
        for (let y = -size; y < size * 2; y += step) {
          for (let x = -size; x < size * 2; x += step * 2) {
            ctx.fillStyle = ((x + y) % 64 === 0) ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
            ctx.fillRect(x, y, step, step);
            ctx.beginPath();
            ctx.moveTo(x, y); ctx.lineTo(x + step, y + step);
            ctx.lineTo(x + step * 2, y);
            ctx.stroke();
          }
        }
      } else if (pattern === 'tile') {
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 2;
        const step = 128;
        for (let i = 0; i <= size; i += step) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
        }
        for (let i = 0; i < 600; i++) {
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)';
          ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
        }
      } else if (pattern === 'marble') {
        for (let v = 0; v < 14; v++) {
          ctx.strokeStyle = `rgba(110,118,130,${0.08 + Math.random() * 0.14})`;
          ctx.lineWidth = 0.8 + Math.random() * 2;
          ctx.beginPath();
          let x = Math.random() * size, y = 0;
          ctx.moveTo(x, y);
          for (let s = 1; s <= 8; s++) {
            x += (Math.random() - 0.45) * 44;
            y = (s / 8) * size;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else if (pattern === 'fluted') {
        for (let x = 0; x < size; x += 16) {
          const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
          grad.addColorStop(0, 'rgba(0,0,0,0.28)');
          grad.addColorStop(0.45, 'rgba(255,255,255,0.12)');
          grad.addColorStop(1, 'rgba(0,0,0,0.32)');
          ctx.fillStyle = grad;
          ctx.fillRect(x, 0, 16, size);
        }
      } else if (pattern === 'brick') {
        const bh = 32, bw = 64;
        for (let r = 0; r < size / bh; r++) {
          const off = (r % 2) * (bw / 2);
          for (let c = -1; c <= size / bw; c++) {
            ctx.fillStyle = (c + r) % 3 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.04)';
            ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
          }
          ctx.fillStyle = 'rgba(225,218,205,0.55)';
          ctx.fillRect(0, r * bh, size, 3);
        }
      } else if (pattern === 'fabric' || pattern === 'leather' || pattern === 'concrete' || pattern === 'plaster') {
        const dots = pattern === 'fabric' ? 2200 : 900;
        for (let i = 0; i < dots; i++) {
          ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
          ctx.fillRect(Math.random() * size, Math.random() * size, pattern === 'concrete' ? 4 : 2, 2);
        }
      }

      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      _texCache.set(cKey, tex);
      return tex;
    }

    function getFloorMaterial(id) {
      const def = FLOOR_MATERIALS.find(m => m.id === id) || FLOOR_MATERIALS[0];
      const key = `floor_${def.id}_${state.render.preset === 'clay' ? 'clay' : 'pbr'}`;
      if (_matCache.has(key)) return _matCache.get(key);
      let mat;
      if (state.render.preset === 'clay') {
        mat = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.82, metalness: 0.0 });
      } else {
        const tex = makeProceduralTexture(`fl_${def.id}`, def.color, def.pattern, 0.75, 0.75);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: def.rough, metalness: def.metal });
      }
      _matCache.set(key, mat);
      return mat;
    }

    function getWallMaterial(id) {
      const def = WALL_FINISHES.find(m => m.id === id) || WALL_FINISHES[0];
      const key = `wall_${def.id}_${state.render.preset === 'clay' ? 'clay' : 'pbr'}`;
      if (_matCache.has(key)) return _matCache.get(key);
      let mat;
      if (state.render.preset === 'clay') {
        mat = new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.85, metalness: 0.0 });
      } else {
        const tex = makeProceduralTexture(`wl_${def.id}`, def.color, def.pattern, 1.2, 1.2);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: def.rough, metalness: 0.02 });
      }
      _matCache.set(key, mat);
      return mat;
    }

    function getFurnitureMaterial(id) {
      const def = FURNITURE_FINISHES.find(m => m.id === id) || FURNITURE_FINISHES[0];
      const key = `furn_${def.id}_${state.render.preset === 'clay' ? 'clay' : 'pbr'}`;
      if (_matCache.has(key)) return _matCache.get(key);
      let mat;
      if (state.render.preset === 'clay') {
        mat = new THREE.MeshStandardMaterial({ color: 0xdce1e8, roughness: 0.78, metalness: 0.02 });
      } else {
        const tex = makeProceduralTexture(`fn_${def.id}`, def.color, def.pattern, 1, 1);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: def.rough, metalness: def.metal });
      }
      _matCache.set(key, mat);
      return mat;
    }

    let _aoTex = null;
    function getContactShadowTexture() {
      if (_aoTex) return _aoTex;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const ctx = cv.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
      g.addColorStop(0, 'rgba(0,0,0,0.42)');
      g.addColorStop(0.65, 'rgba(0,0,0,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      _aoTex = new THREE.CanvasTexture(cv);
      return _aoTex;
    }

    // =========================================================
    // 3. 22 HIGH-RES PROCEDURAL 3D FURNITURE CATALOG + GLB STORE
    // =========================================================
    const CATALOG = [
      // Living (5)
      { id: 'sofa_l',        name: 'L-Sectional Sofa',   cat: 'Living',   w: 2.60, d: 1.65, h: 0.82, defaultFinish: 'boucle',   priceINR: 78000, stackable: false, supportTop: false },
      { id: 'sofa_3',        name: '3-Seater Sofa',      cat: 'Living',   w: 2.20, d: 0.92, h: 0.80, defaultFinish: 'velvet',   priceINR: 54000, stackable: false, supportTop: false },
      { id: 'armchair',      name: 'Lounge Armchair',    cat: 'Living',   w: 0.86, d: 0.84, h: 0.78, defaultFinish: 'cognac',   priceINR: 24000, stackable: false, supportTop: false },
      { id: 'coffee_table',  name: 'Marble Coffee Table',cat: 'Living',   w: 1.25, d: 0.72, h: 0.42, defaultFinish: 'marble',   priceINR: 22000, stackable: false, supportTop: true  },
      { id: 'tv_console',    name: 'Media Unit + 65" TV',cat: 'Living',   w: 2.10, d: 0.46, h: 1.48, defaultFinish: 'walnut',   priceINR: 68000, stackable: false, supportTop: true  },
      // Bedroom (4)
      { id: 'bed_king',      name: 'King Platform Bed',  cat: 'Bedroom',  w: 2.05, d: 2.20, h: 1.08, defaultFinish: 'boucle',   priceINR: 65000, stackable: false, supportTop: false },
      { id: 'wardrobe',      name: 'Fluted Wardrobe',    cat: 'Bedroom',  w: 2.00, d: 0.62, h: 2.35, defaultFinish: 'nat_oak',  priceINR: 72000, stackable: false, supportTop: false },
      { id: 'nightstand',    name: 'Oak Nightstand',     cat: 'Bedroom',  w: 0.54, d: 0.44, h: 0.54, defaultFinish: 'nat_oak',  priceINR: 11500, stackable: false, supportTop: true  },
      { id: 'vanity',        name: 'Vanity + LED Mirror',cat: 'Bedroom',  w: 1.15, d: 0.48, h: 1.55, defaultFinish: 'nat_oak',  priceINR: 28000, stackable: false, supportTop: true  },
      // Dining (3)
      { id: 'dining_6',      name: '6-Seat Dining Set',  cat: 'Dining',   w: 2.00, d: 1.15, h: 0.78, defaultFinish: 'nat_oak',  priceINR: 58000, stackable: false, supportTop: true  },
      { id: 'dining_round',  name: 'Round Bistro Table', cat: 'Dining',   w: 1.15, d: 1.15, h: 0.76, defaultFinish: 'marble',   priceINR: 32000, stackable: false, supportTop: true  },
      { id: 'bar_stool',     name: 'Counter Bar Stool',  cat: 'Dining',   w: 0.44, d: 0.44, h: 0.78, defaultFinish: 'cognac',   priceINR: 8500,  stackable: false, supportTop: false },
      // Office (3)
      { id: 'desk_exec',     name: 'Work Desk + Monitor',cat: 'Office',   w: 1.55, d: 0.74, h: 1.24, defaultFinish: 'walnut',   priceINR: 34000, stackable: false, supportTop: true  },
      { id: 'office_chair',  name: 'Ergonomic Chair',    cat: 'Office',   w: 0.64, d: 0.64, h: 1.05, defaultFinish: 'matte_blk',priceINR: 16500, stackable: false, supportTop: false },
      { id: 'bookshelf',     name: 'Open Bookshelf',     cat: 'Office',   w: 1.20, d: 0.36, h: 2.05, defaultFinish: 'walnut',   priceINR: 26000, stackable: false, supportTop: false },
      // Kitchen & Bath (3)
      { id: 'kitchen_island',name: 'Kitchen Island+Sink',cat: 'Kitchen',  w: 2.20, d: 0.90, h: 0.92, defaultFinish: 'marble',   priceINR: 95000, stackable: false, supportTop: true  },
      { id: 'fridge',        name: 'Double-Door Fridge', cat: 'Kitchen',  w: 0.90, d: 0.74, h: 1.85, defaultFinish: 'matte_blk',priceINR: 74000, stackable: false, supportTop: false },
      { id: 'bathtub',       name: 'Oval Freest. Tub',   cat: 'Kitchen',  w: 1.75, d: 0.82, h: 0.62, defaultFinish: 'marble',   priceINR: 52000, stackable: false, supportTop: false },
      // Lighting & Decor (4)
      { id: 'floor_lamp',    name: 'Arc Brass Lamp',     cat: 'Decor',    w: 0.48, d: 0.95, h: 1.92, defaultFinish: 'brass',    priceINR: 14500, stackable: false, supportTop: false, emissive: true },
      { id: 'table_lamp',    name: 'Ceramic Table Lamp', cat: 'Decor',    w: 0.30, d: 0.30, h: 0.48, defaultFinish: 'boucle',   priceINR: 5500,  stackable: true,  supportTop: false, emissive: true },
      { id: 'plant_monstera',name: 'Monstera Planter',   cat: 'Decor',    w: 0.52, d: 0.52, h: 1.15, defaultFinish: 'boucle',   priceINR: 4200,  stackable: true,  supportTop: false },
      { id: 'rug_geo',       name: 'Geometric Area Rug', cat: 'Decor',    w: 2.60, d: 1.80, h: 0.02, defaultFinish: 'sage_lin', priceINR: 15000, stackable: false, supportTop: false }
    ];

    const customGLBStore = new Map(); // catId -> { scene, w, d, h }
    const catalogThumbs = new Map();  // catId -> dataURL

    function addPart(group, geom, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = cast;
      m.receiveShadow = true;
      group.add(m);
      return m;
    }

    function buildFurnitureMesh(item, overrideFinish = null, isPreview = false) {
      const g = new THREE.Group();
      const cat = CATALOG.find(c => c.id === item.type);
      const finishId = overrideFinish || item.finish || (cat ? cat.defaultFinish : 'boucle');
      const mainMat = getFurnitureMaterial(finishId);
      const darkMetal = getFurnitureMaterial('matte_blk');
      const brassMat = getFurnitureMaterial('brass');
      const oakMat = getFurnitureMaterial('nat_oak');
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.35, metalness: 0.05 });
      const screenMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.12, metalness: 0.4, emissive: 0x1d4ed8, emissiveIntensity: 0.25 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd28a, emissiveIntensity: 1.2, roughness: 0.4 });
      glowMat.userData.isLampGlow = true;

      const W = item.w || (cat ? cat.w : 1);
      const D = item.d || (cat ? cat.d : 1);
      const H = item.h || (cat ? cat.h : 1);

      // Custom Imported GLB
      if (customGLBStore.has(item.type)) {
        const entry = customGLBStore.get(item.type);
        const clone = entry.scene.clone(true);
        clone.scale.set(W / entry.w, H / entry.h, D / entry.d);
        clone.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
        g.add(clone);
      } else {
        switch (item.type) {
          case 'sofa_l': {
            const seatH = 0.40, baseD = 0.90;
            addPart(g, new RoundedBoxGeometry(W, 0.22, baseD, 3, 0.05), mainMat, 0, 0.22, -D / 2 + baseD / 2);
            addPart(g, new RoundedBoxGeometry(0.92, 0.22, D, 3, 0.05), mainMat, W / 2 - 0.46, 0.22, 0);
            addPart(g, new RoundedBoxGeometry(W, 0.46, 0.20, 3, 0.06), mainMat, 0, 0.56, -D / 2 + 0.10);
            addPart(g, new RoundedBoxGeometry(0.18, 0.38, baseD, 3, 0.05), mainMat, -W / 2 + 0.09, 0.42, -D / 2 + baseD / 2);
            addPart(g, new RoundedBoxGeometry(0.18, 0.38, 0.90, 3, 0.05), mainMat, W / 2 - 0.09, 0.42, -D / 2 + 0.45);
            // Cushions
            for (let i = 0; i < 3; i++) {
              const cx = -W / 2 + 0.46 + i * ((W - 0.92) / 2);
              addPart(g, new RoundedBoxGeometry(0.76, 0.14, 0.68, 3, 0.05), mainMat, cx, seatH, -D / 2 + 0.52);
              addPart(g, new RoundedBoxGeometry(0.70, 0.34, 0.16, 3, 0.06), mainMat, cx, 0.60, -D / 2 + 0.26, -0.14, 0, 0);
            }
            addPart(g, new RoundedBoxGeometry(0.84, 0.14, D - 0.90, 3, 0.05), mainMat, W / 2 - 0.46, seatH, D / 2 - (D - 0.90) / 2);
            // Legs
            [[-W/2+0.12,-D/2+0.12],[W/2-0.12,-D/2+0.12],[-W/2+0.12,-D/2+0.8],[W/2-0.12,D/2-0.12],[W/2-0.8,D/2-0.12]].forEach(([lx,lz]) => {
              addPart(g, new THREE.CylinderGeometry(0.022, 0.016, 0.12, 10), darkMetal, lx, 0.06, lz);
            });
            break;
          }
          case 'sofa_3': {
            addPart(g, new RoundedBoxGeometry(W, 0.22, D, 3, 0.05), mainMat, 0, 0.24, 0);
            addPart(g, new RoundedBoxGeometry(W, 0.46, 0.18, 3, 0.06), mainMat, 0, 0.56, -D / 2 + 0.09);
            addPart(g, new RoundedBoxGeometry(0.18, 0.42, D, 3, 0.05), mainMat, -W / 2 + 0.09, 0.44, 0);
            addPart(g, new RoundedBoxGeometry(0.18, 0.42, D, 3, 0.05), mainMat, W / 2 - 0.09, 0.44, 0);
            const cw = (W - 0.42) / 3;
            for (let i = -1; i <= 1; i++) {
              addPart(g, new RoundedBoxGeometry(cw - 0.02, 0.14, D - 0.24, 3, 0.05), mainMat, i * cw, 0.42, 0.06);
              addPart(g, new RoundedBoxGeometry(cw - 0.04, 0.34, 0.16, 3, 0.06), mainMat, i * cw, 0.60, -D / 2 + 0.25, -0.15, 0, 0);
            }
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.022, 0.016, 0.14, 10), brassMat, sx*(W/2-0.14), 0.07, sz*(D/2-0.14));
            });
            break;
          }
          case 'armchair': {
            addPart(g, new RoundedBoxGeometry(W, 0.20, D * 0.88, 3, 0.05), mainMat, 0, 0.34, 0.03);
            addPart(g, new RoundedBoxGeometry(W * 0.88, 0.46, 0.18, 3, 0.06), mainMat, 0, 0.58, -D / 2 + 0.14, -0.18, 0, 0);
            addPart(g, new RoundedBoxGeometry(0.14, 0.32, D * 0.82, 3, 0.05), mainMat, -W/2 + 0.08, 0.48, 0);
            addPart(g, new RoundedBoxGeometry(0.14, 0.32, D * 0.82, 3, 0.05), mainMat, W/2 - 0.08, 0.48, 0);
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.022, 0.014, 0.26, 10), oakMat, sx*(W/2-0.12), 0.13, sz*(D/2-0.12), sz*0.1, 0, -sx*0.1);
            });
            break;
          }
          case 'coffee_table': {
            addPart(g, new RoundedBoxGeometry(W, 0.05, D, 3, 0.02), mainMat, 0, H - 0.025, 0);
            addPart(g, new RoundedBoxGeometry(W * 0.78, 0.02, D * 0.74, 2, 0.01), darkMetal, 0, 0.12, 0);
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.016, 0.016, H - 0.04, 10), darkMetal, sx*(W/2-0.10), (H-0.04)/2, sz*(D/2-0.10));
            });
            break;
          }
          case 'tv_console': {
            addPart(g, new RoundedBoxGeometry(W, 0.38, D, 2, 0.02), mainMat, 0, 0.32, 0);
            for (let i = -1; i <= 1; i++) {
              addPart(g, new RoundedBoxGeometry(W / 3 - 0.04, 0.30, 0.02, 2, 0.008), oakMat, i * (W / 3), 0.32, D / 2 + 0.005);
            }
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.016, 0.012, 0.14, 8), darkMetal, sx*(W/2-0.14), 0.07, sz*(D/2-0.08));
            });
            // 65" TV Panel + Stand
            addPart(g, new THREE.BoxGeometry(0.32, 0.02, 0.22), darkMetal, 0, 0.52, -0.02);
            addPart(g, new THREE.BoxGeometry(0.08, 0.18, 0.04), darkMetal, 0, 0.61, -0.05);
            addPart(g, new RoundedBoxGeometry(W * 0.72, 0.82, 0.035, 2, 0.008), darkMetal, 0, 1.06, -0.04);
            addPart(g, new THREE.PlaneGeometry(W * 0.69, 0.78), screenMat, 0, 1.06, -0.02);
            break;
          }
          case 'bed_king': {
            addPart(g, new RoundedBoxGeometry(W, 0.26, D, 3, 0.03), mainMat, 0, 0.18, 0);
            addPart(g, new RoundedBoxGeometry(W + 0.08, H, 0.14, 3, 0.05), mainMat, 0, H / 2, -D / 2 + 0.07);
            addPart(g, new RoundedBoxGeometry(W - 0.10, 0.24, D - 0.22, 3, 0.06), whiteMat, 0, 0.42, 0.05);
            // Duvet throw
            const throwMat = getFurnitureMaterial(finishId === 'boucle' ? 'sage_lin' : 'boucle');
            addPart(g, new RoundedBoxGeometry(W - 0.06, 0.26, D * 0.55, 3, 0.06), throwMat, 0, 0.425, D * 0.18);
            // 4 Pillows
            [-0.46, 0.46].forEach(px => {
              addPart(g, new RoundedBoxGeometry(0.76, 0.18, 0.44, 3, 0.07), whiteMat, px, 0.60, -D / 2 + 0.42, 0.22, 0, 0);
              addPart(g, new RoundedBoxGeometry(0.54, 0.16, 0.30, 3, 0.06), throwMat, px, 0.60, -D / 2 + 0.62, 0.35, 0, 0);
            });
            break;
          }
          case 'wardrobe': {
            addPart(g, new RoundedBoxGeometry(W, H, D, 2, 0.015), mainMat, 0, H / 2, 0);
            const doors = 3, dw = (W - 0.06) / doors;
            for (let i = 0; i < doors; i++) {
              const dx = -W / 2 + 0.03 + dw * (i + 0.5);
              addPart(g, new RoundedBoxGeometry(dw - 0.015, H - 0.08, 0.025, 2, 0.008), mainMat, dx, H / 2, D / 2 + 0.005);
              addPart(g, new THREE.CylinderGeometry(0.008, 0.008, 0.55, 8), brassMat, dx + dw * 0.35, H * 0.48, D / 2 + 0.032);
            }
            break;
          }
          case 'nightstand': {
            addPart(g, new RoundedBoxGeometry(W, H - 0.14, D, 2, 0.018), mainMat, 0, 0.14 + (H - 0.14) / 2, 0);
            addPart(g, new THREE.BoxGeometry(0.14, 0.016, 0.02), brassMat, 0, H - 0.12, D / 2 + 0.01);
            addPart(g, new THREE.BoxGeometry(0.14, 0.016, 0.02), brassMat, 0, H - 0.30, D / 2 + 0.01);
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.016, 0.012, 0.14, 8), darkMetal, sx*(W/2-0.06), 0.07, sz*(D/2-0.06));
            });
            break;
          }
          case 'vanity': {
            addPart(g, new RoundedBoxGeometry(W, 0.16, D, 2, 0.02), mainMat, 0, 0.72, 0);
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.018, 0.012, 0.68, 8), brassMat, sx*(W/2-0.07), 0.34, sz*(D/2-0.06));
            });
            // Round Backlit LED Mirror
            addPart(g, new THREE.CylinderGeometry(0.36, 0.36, 0.02, 28), glowMat, 0, 1.18, -D / 2 + 0.04, Math.PI / 2, 0, 0);
            const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.05, metalness: 0.92 });
            addPart(g, new THREE.CylinderGeometry(0.32, 0.32, 0.026, 28), mirrorMat, 0, 1.18, -D / 2 + 0.045, Math.PI / 2, 0, 0);
            break;
          }
          case 'dining_6': {
            const tw = W * 0.92, td = D * 0.68;
            addPart(g, new RoundedBoxGeometry(tw, 0.05, td, 3, 0.018), mainMat, 0, 0.75, 0);
            [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz]) => {
              addPart(g, new THREE.CylinderGeometry(0.026, 0.018, 0.74, 10), mainMat, sx*(tw/2-0.14), 0.37, sz*(td/2-0.12));
            });
            const chairSeat = getFurnitureMaterial('boucle');
            for (let i = -1; i <= 1; i++) {
              [-1, 1].forEach(side => {
                const cx = i * 0.58, cz = side * (td / 2 + 0.20);
                addPart(g, new RoundedBoxGeometry(0.44, 0.05, 0.42, 2, 0.02), chairSeat, cx, 0.45, cz);
                addPart(g, new RoundedBoxGeometry(0.44, 0.34, 0.04, 2, 0.015), mainMat, cx, 0.66, cz + side * 0.19);
                [[-0.17,-0.16],[0.17,-0.16],[-0.17,0.16],[0.17,0.16]].forEach(([lx,lz]) => {
                  addPart(g, new THREE.CylinderGeometry(0.014, 0.011, 0.44, 8), darkMetal, cx + lx, 0.22, cz + lz);
                });
              });
            }
            break;
          }
          case 'dining_round': {
            const r = Math.min(W, D) * 0.42;
            addPart(g, new THREE.CylinderGeometry(r, r, 0.045, 32), mainMat, 0, 0.74, 0);
            addPart(g, new THREE.CylinderGeometry(0.08, 0.22, 0.72, 24), darkMetal, 0, 0.36, 0);
            break;
          }
          case 'bar_stool': {
            addPart(g, new THREE.CylinderGeometry(0.18, 0.18, 0.06, 20), mainMat, 0, 0.66, 0);
            addPart(g, new RoundedBoxGeometry(0.32, 0.14, 0.04, 2, 0.015), mainMat, 0, 0.76, -0.15);
            [[-0.14,-0.14],[0.14,-0.14],[-0.14,0.14],[0.14,0.14]].forEach(([lx,lz]) => {
              addPart(g, new THREE.CylinderGeometry(0.013, 0.01, 0.65, 8), darkMetal, lx, 0.325, lz);
            });
            addPart(g, new THREE.TorusGeometry(0.15, 0.008, 8, 20), brassMat, 0, 0.22, 0, Math.PI / 2, 0, 0);
            break;
          }
          case 'desk_exec': {
            addPart(g, new RoundedBoxGeometry(W, 0.045, D, 2, 0.015), mainMat, 0, 0.75, 0);
            addPart(g, new RoundedBoxGeometry(0.42, 0.72, D - 0.06, 2, 0.015), mainMat, W / 2 - 0.24, 0.36, 0);
            addPart(g, new THREE.BoxGeometry(0.04, 0.73, D - 0.08), darkMetal, -W / 2 + 0.08, 0.365, 0);
            // Ultrawide Monitor + Keyboard
            addPart(g, new THREE.BoxGeometry(0.22, 0.015, 0.16), darkMetal, -0.12, 0.78, -0.16);
            addPart(g, new THREE.BoxGeometry(0.04, 0.24, 0.03), darkMetal, -0.12, 0.90, -0.20);
            addPart(g, new RoundedBoxGeometry(0.76, 0.36, 0.025, 2, 0.008), darkMetal, -0.12, 1.06, -0.18);
            addPart(g, new THREE.PlaneGeometry(0.73, 0.33), screenMat, -0.12, 1.06, -0.165);
            addPart(g, new THREE.BoxGeometry(0.38, 0.012, 0.13), darkMetal, -0.12, 0.78, 0.12);
            break;
          }
          case 'office_chair': {
            addPart(g, new RoundedBoxGeometry(0.48, 0.07, 0.46, 3, 0.03), mainMat, 0, 0.48, 0);
            addPart(g, new RoundedBoxGeometry(0.46, 0.56, 0.06, 3, 0.03), mainMat, 0, 0.78, -0.22, -0.08, 0, 0);
            addPart(g, new THREE.CylinderGeometry(0.03, 0.03, 0.36, 12), darkMetal, 0, 0.28, 0);
            for (let a = 0; a < 5; a++) {
              const ang = (a / 5) * Math.PI * 2;
              addPart(g, new THREE.BoxGeometry(0.035, 0.025, 0.30), darkMetal, Math.sin(ang)*0.14, 0.08, Math.cos(ang)*0.14, 0, ang, 0);
            }
            break;
          }
          case 'bookshelf': {
            addPart(g, new THREE.BoxGeometry(0.03, H, D), darkMetal, -W / 2 + 0.015, H / 2, 0);
            addPart(g, new THREE.BoxGeometry(0.03, H, D), darkMetal, W / 2 - 0.015, H / 2, 0);
            const colors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6];
            for (let s = 0; s < 5; s++) {
              const sy = 0.12 + s * ((H - 0.20) / 4);
              addPart(g, new RoundedBoxGeometry(W - 0.04, 0.03, D - 0.02, 2, 0.008), mainMat, 0, sy, 0);
              if (s < 4) {
                for (let b = 0; b < 5; b++) {
                  const bm = new THREE.MeshStandardMaterial({ color: colors[(s + b) % colors.length], roughness: 0.7 });
                  addPart(g, new THREE.BoxGeometry(0.045, 0.22 + (b % 3) * 0.03, 0.20), bm, -W / 2 + 0.18 + b * 0.06 + (s % 2) * 0.35, sy + 0.13, 0);
                }
              }
            }
            break;
          }
          case 'kitchen_island': {
            const cabMat = getFurnitureMaterial('velvet');
            addPart(g, new RoundedBoxGeometry(W - 0.06, H - 0.05, D - 0.12, 2, 0.015), cabMat, 0, (H - 0.05) / 2, -0.04);
            addPart(g, new RoundedBoxGeometry(W, 0.055, D, 2, 0.012), mainMat, 0, H - 0.025, 0);
            // Undermount Sink + Curved Faucet
            const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
            addPart(g, new THREE.BoxGeometry(0.62, 0.02, 0.42), darkMetal, -W * 0.22, H + 0.001, -0.05);
            addPart(g, new THREE.CylinderGeometry(0.014, 0.018, 0.28, 12), steelMat, -W * 0.22, H + 0.14, -0.30);
            addPart(g, new THREE.TorusGeometry(0.08, 0.012, 8, 16, Math.PI), steelMat, -W * 0.22, H + 0.28, -0.22, 0, Math.PI / 2, 0);
            break;
          }
          case 'fridge': {
            addPart(g, new RoundedBoxGeometry(W, H, D, 2, 0.02), mainMat, 0, H / 2, 0);
            addPart(g, new THREE.BoxGeometry(0.012, H - 0.06, 0.02), darkMetal, 0, H / 2, D / 2 + 0.005);
            addPart(g, new THREE.CylinderGeometry(0.01, 0.01, 0.68, 8), brassMat, -0.05, H * 0.56, D / 2 + 0.03);
            addPart(g, new THREE.CylinderGeometry(0.01, 0.01, 0.68, 8), brassMat, 0.05, H * 0.56, D / 2 + 0.03);
            break;
          }
          case 'bathtub': {
            const outer = new THREE.CylinderGeometry(W / 2, W * 0.44, H, 28);
            outer.scale(1, 1, D / W);
            addPart(g, outer, whiteMat, 0, H / 2, 0);
            const water = new THREE.CylinderGeometry(W * 0.43, W * 0.43, 0.03, 24);
            water.scale(1, 1, (D * 0.82) / (W * 0.86));
            const waterMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85 });
            addPart(g, water, waterMat, 0, H - 0.08, 0);
            addPart(g, new THREE.CylinderGeometry(0.018, 0.022, H + 0.26, 12), brassMat, W / 2 - 0.08, (H + 0.26) / 2, -D / 2 + 0.04);
            break;
          }
          case 'floor_lamp': {
            addPart(g, new THREE.CylinderGeometry(0.18, 0.20, 0.04, 24), getFurnitureMaterial('marble'), 0, 0.02, -0.22);
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(0, 0.04, -0.22),
              new THREE.Vector3(0, H * 0.72, -0.26),
              new THREE.Vector3(0, H * 0.98, 0.02),
              new THREE.Vector3(0, H * 0.92, 0.30)
            ]);
            addPart(g, new THREE.TubeGeometry(curve, 24, 0.014, 10, false), mainMat, 0, 0, 0);
            addPart(g, new THREE.SphereGeometry(0.14, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.65), mainMat, 0, H * 0.88, 0.30);
            addPart(g, new THREE.SphereGeometry(0.065, 16, 16), glowMat, 0, H * 0.82, 0.30, 0, 0, 0, false);
            if (!isPreview) {
              const pl = new THREE.PointLight(0xffcf87, 0, 6.5, 1.8);
              pl.position.set(0, H * 0.78, 0.30);
              pl.userData.isInteriorLamp = true;
              g.add(pl);
            }
            break;
          }
          case 'table_lamp': {
            const pts = [new THREE.Vector2(0.01, 0), new THREE.Vector2(0.09, 0.02), new THREE.Vector2(0.11, 0.14), new THREE.Vector2(0.06, 0.24), new THREE.Vector2(0.025, 0.28)];
            addPart(g, new THREE.LatheGeometry(pts, 20), mainMat, 0, 0, 0);
            addPart(g, new THREE.CylinderGeometry(0.11, 0.15, 0.20, 20, 1, true), glowMat, 0, 0.36, 0, 0, 0, 0, false);
            if (!isPreview) {
              const pl = new THREE.PointLight(0xffcf87, 0, 4.0, 2);
              pl.position.set(0, 0.36, 0);
              pl.userData.isInteriorLamp = true;
              g.add(pl);
            }
            break;
          }
          case 'plant_monstera': {
            const potPts = [new THREE.Vector2(0.01, 0), new THREE.Vector2(0.13, 0.02), new THREE.Vector2(0.17, 0.28), new THREE.Vector2(0.16, 0.36)];
            addPart(g, new THREE.LatheGeometry(potPts, 20), mainMat, 0, 0, 0);
            const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 });
            addPart(g, new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16), soilMat, 0, 0.33, 0);
            const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.55, side: THREE.DoubleSide });
            for (let i = 0; i < 9; i++) {
              const ang = (i / 9) * Math.PI * 2 + (i % 2) * 0.2;
              const hLeaf = 0.55 + (i % 3) * 0.22;
              const rSpread = 0.16 + (i % 3) * 0.06;
              addPart(g, new THREE.CylinderGeometry(0.008, 0.012, hLeaf - 0.25, 6), leafMat, Math.cos(ang)*rSpread*0.4, 0.34 + (hLeaf-0.25)/2, Math.sin(ang)*rSpread*0.4, Math.sin(ang)*0.25, 0, -Math.cos(ang)*0.25);
              const leaf = new THREE.SphereGeometry(0.14, 12, 8);
              leaf.scale(1.15, 0.08, 0.85);
              addPart(g, leaf, leafMat, Math.cos(ang)*rSpread, hLeaf, Math.sin(ang)*rSpread, 0.35, -ang, 0);
            }
            break;
          }
          case 'rug_geo': {
            addPart(g, new RoundedBoxGeometry(W, 0.016, D, 2, 0.005), mainMat, 0, 0.008, 0, 0, 0, 0, false);
            break;
          }
          default: {
            addPart(g, new RoundedBoxGeometry(W, H, D, 2, 0.03), mainMat, 0, H / 2, 0);
          }
        }
      }

      // Procedural Contact AO Shadow plane underneath furniture
      if (!isPreview && item.type !== 'rug_geo') {
        const aoPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(W * 1.24, D * 1.24),
          new THREE.MeshBasicMaterial({ map: getContactShadowTexture(), transparent: true, depthWrite: false, opacity: state.render.ao ? 0.85 : 0 })
        );
        aoPlane.rotation.x = -Math.PI / 2;
        aoPlane.position.y = 0.004;
        aoPlane.userData.isContactAO = true;
        g.add(aoPlane);
      }

      return g;
    }

    // =========================================================
    // 4. GLOBAL APPLICATION STATE
    // =========================================================
    const CURRENCIES = {
      INR: { sym: '₹', mul: 1 },
      USD: { sym: '$', mul: 0.012 },
      AED: { sym: 'د.إ ', mul: 0.044 },
      GBP: { sym: '£', mul: 0.0095 },
      EUR: { sym: '€', mul: 0.011 }
    };

    const state = {
      viewMode: 'split', // '2d' | 'split' | '3d'
      units: 'ft',       // 'm' | 'ft' (feet-inches default)
      activeTool: 'select', // select | wall | door | window | column | stair | calib
      wallType: 'exterior',
      activeFloorIdx: 0,
      showGhostBelow: true,
      showAllFloors3D: true,
      showVastu2D: false,
      cutawayMode: 'dollhouse', // full | dollhouse | low
      cameraMode: 'persp',      // persp | front | rear | left | right | top
      orthoBlueprint: false,
      selection: null, // { kind: 'wall'|'opening'|'furniture'|'column'|'stair'|'room', id }
      floors: [],
      undoStack: [],
      sun: {
        northAngle: 0,
        lat: 17.385,
        dayOfYear: 80,
        hour: 10.5,
        showArc: false,
        timelapse: false
      },
      render: {
        preset: 'daylight', // daylight | golden | night | clay
        exposure: 1.05,
        ao: true,
        vignette: false
      },
      gizmo: {
        mode: 'translate',
        freeY: false,
        wallSnap: true,
        autoStack: true
      },
      walk: {
        active: false,
        eyeHeight: 1.65,
        headBob: true,
        yaw: 0,
        pitch: 0,
        pos: new THREE.Vector3(0, 1.65, 2.5),
        floorIdx: 0,
        keys: {}
      },
      underlay: {
        img: null,
        dxfLines: [],
        opacity: 0.45,
        scale: 0.02,
        offsetX: 0,
        offsetY: 0,
        locked: true,
        calibPts: []
      },
      boq: {
        tab: 'summary',
        scope: 'all',
        currency: 'INR',
        wastage: 10,
        coats: 2,
        tax: 18,
        rates: {
          masonryExtM3: 6800,
          masonryIntM3: 6200,
          plasterM2: 320,
          paintLiter: 580,
          skirtingM: 280,
          rccM3: 11500,
          doorEach: 18500,
          windowM2: 6500,
          stairEach: 145000
        }
      }
    };

    function getActiveFloor() {
      return state.floors[state.activeFloorIdx] || state.floors[0];
    }

    function getFloorElevation(idx) {
      let y = 0;
      for (let i = 0; i < idx; i++) y += state.floors[i].height;
      return y;
    }

    function pushUndo() {
      const snap = JSON.stringify({ floors: state.floors, activeFloorIdx: state.activeFloorIdx });
      state.undoStack.push(snap);
      if (state.undoStack.length > 35) state.undoStack.shift();
    }

    function performUndo() {
      if (!state.undoStack.length) return toast('Nothing to undo');
      const snap = JSON.parse(state.undoStack.pop());
      state.floors = snap.floors;
      state.activeFloorIdx = clamp(snap.activeFloorIdx, 0, state.floors.length - 1);
      state.selection = null;
      syncAll();
      toast('Undid last change');
    }

    // =========================================================
    // 5. AUTO ROOM DETECTION ENGINE (PLANAR HALF-EDGE CYCLES)
    // =========================================================
    function detectRoomsForFloor(floor) {
      const prevRooms = floor.rooms || [];
      if (!floor.walls || floor.walls.length < 3) {
        floor.rooms = [];
        return;
      }

      // Snap near vertices & split walls at T-junctions
      const eps = 0.08;
      const nodes = [];
      const getNode = (x, y) => {
        for (let i = 0; i < nodes.length; i++) {
          if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < eps) return i;
        }
        nodes.push({ x, y });
        return nodes.length - 1;
      };

      // Collect all wall endpoints + T-junction splits
      const segs = [];
      for (const w of floor.walls) {
        const splitPts = [{ x: w.x1, y: w.y1, t: 0 }, { x: w.x2, y: w.y2, t: 1 }];
        for (const other of floor.walls) {
          if (other.id === w.id) continue;
          [{ x: other.x1, y: other.y1 }, { x: other.x2, y: other.y2 }].forEach(pt => {
            const proj = projectPointOnSegment(pt, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
            if (proj.dist < eps && proj.t > 0.02 && proj.t < 0.98) {
              splitPts.push({ x: proj.x, y: proj.y, t: proj.t });
            }
          });
        }
        splitPts.sort((a, b) => a.t - b.t);
        for (let i = 0; i < splitPts.length - 1; i++) {
          if (splitPts[i + 1].t - splitPts[i].t < 0.01) continue;
          const u = getNode(splitPts[i].x, splitPts[i].y);
          const v = getNode(splitPts[i + 1].x, splitPts[i + 1].y);
          if (u !== v) segs.push([u, v]);
        }
      }

      // Build adjacency with sorted outgoing angles
      const adj = Array.from({ length: nodes.length }, () => []);
      const seenUndir = new Set();
      for (const [u, v] of segs) {
        const k = u < v ? `${u}_${v}` : `${v}_${u}`;
        if (seenUndir.has(k)) continue;
        seenUndir.add(k);
        adj[u].push({ to: v, ang: Math.atan2(nodes[v].y - nodes[u].y, nodes[v].x - nodes[u].x) });
        adj[v].push({ to: u, ang: Math.atan2(nodes[u].y - nodes[v].y, nodes[u].x - nodes[v].x) });
      }
      adj.forEach(list => list.sort((a, b) => a.ang - b.ang));

      const visited = new Set();
      const cycles = [];

      for (let u = 0; u < nodes.length; u++) {
        for (const edge of adj[u]) {
          const startKey = `${u}->${edge.to}`;
          if (visited.has(startKey)) continue;
          const path = [];
          let currU = u, currV = edge.to, guard = 0;
          let closed = false;
          while (guard++ < 40) {
            const ek = `${currU}->${currV}`;
            if (visited.has(ek)) break;
            visited.add(ek);
            path.push(currU);
            const list = adj[currV];
            if (!list.length) break;
            const backIdx = list.findIndex(e => e.to === currU);
            if (backIdx === -1) break;
            // Pick next clockwise half-edge
            const nextEdge = list[(backIdx - 1 + list.length) % list.length];
            currU = currV;
            currV = nextEdge.to;
            if (currU === u && currV === edge.to) { closed = true; break; }
          }
          if (closed && path.length >= 3) {
            const pts = path.map(idx => ({ x: nodes[idx].x, y: nodes[idx].y }));
            const sArea = polygonSignedArea(pts);
            // Positive signed area = minimal interior room face (skip outer boundary)
            if (sArea > 0.6 && sArea < 2000) {
              let perim = 0;
              for (let i = 0; i < pts.length; i++) perim += dist2D(pts[i], pts[(i + 1) % pts.length]);
              cycles.push({ pts, area: sArea, perimeter: perim, centroid: polygonCentroid(pts) });
            }
          }
        }
      }

      // Preserve user-assigned room names & finishes by matching centroids
      const newRooms = cycles.map((c, idx) => {
        const match = prevRooms.find(r => pointInPoly(c.centroid, r.pts) || dist2D(c.centroid, r.centroid) < 0.7);
        return {
          id: match ? match.id : uid('rm'),
          name: match ? match.name : `Room ${idx + 1}`,
          floorMat: match ? match.floorMat : (idx === 0 ? 'oak' : idx === 1 ? 'porcelain' : 'marble'),
          pts: c.pts,
          area: c.area,
          perimeter: c.perimeter,
          centroid: c.centroid
        };
      });

      floor.rooms = newRooms;
    }

    // =========================================================
    // 6. PRELOADED 2-STOREY MODERN DUPLEX SAMPLE
    // =========================================================
    function loadDuplexSample() {
      pushUndo();
      const mkWall = (x1, y1, x2, y2, type = 'exterior', finishA = 'warm_white', finishB = 'alabaster') => ({
        id: uid('w'), x1, y1, x2, y2, type,
        thickness: WALL_TYPES[type].thickness,
        height: WALL_TYPES[type].heightOverride,
        finishA, finishB
      });

      // --- GROUND FLOOR (10m x 7m) ---
      const wG_N = mkWall(-5, -3.5, 5, -3.5, 'exterior', 'warm_white', 'concrete');
      const wG_E = mkWall(5, -3.5, 5, 3.5, 'exterior', 'warm_white', 'concrete');
      const wG_S = mkWall(5, 3.5, -5, 3.5, 'exterior', 'warm_white', 'concrete');
      const wG_W = mkWall(-5, 3.5, -5, -3.5, 'exterior', 'warm_white', 'concrete');
      const wG_Div1 = mkWall(1.2, -3.5, 1.2, 3.5, 'interior', 'teak_flute', 'warm_white');
      const wG_Div2 = mkWall(1.2, 0.2, 5, 0.2, 'interior', 'warm_white', 'sage');

      const ground = {
        id: uid('flr'),
        name: 'L0: Ground Floor',
        height: 3.1,
        slabThickness: 0.18,
        ceilingType: 'cove',
        walls: [wG_N, wG_E, wG_S, wG_W, wG_Div1, wG_Div2],
        openings: [
          { id: uid('op'), wallId: wG_S.id, kind: 'door', offset: 0.72, width: 1.05, height: 2.15, sill: 0, swing: 1 },
          { id: uid('op'), wallId: wG_Div1.id, kind: 'door', offset: 0.30, width: 0.95, height: 2.10, sill: 0, swing: 1 },
          { id: uid('op'), wallId: wG_Div2.id, kind: 'door', offset: 0.50, width: 0.90, height: 2.10, sill: 0, swing: -1 },
          { id: uid('op'), wallId: wG_S.id, kind: 'window', offset: 0.30, width: 2.40, height: 1.50, sill: 0.85 },
          { id: uid('op'), wallId: wG_W.id, kind: 'window', offset: 0.50, width: 2.20, height: 1.50, sill: 0.85 },
          { id: uid('op'), wallId: wG_N.id, kind: 'window', offset: 0.78, width: 1.60, height: 1.20, sill: 1.05 }
        ],
        columns: [
          { id: uid('col'), x: -4.85, y: -3.35, shape: 'square', w: 0.30, d: 0.30 },
          { id: uid('col'), x:  1.20, y: -3.35, shape: 'square', w: 0.30, d: 0.30 },
          { id: uid('col'), x:  4.85, y: -3.35, shape: 'square', w: 0.30, d: 0.30 },
          { id: uid('col'), x: -4.85, y:  3.35, shape: 'square', w: 0.30, d: 0.30 },
          { id: uid('col'), x:  1.20, y:  3.35, shape: 'square', w: 0.30, d: 0.30 },
          { id: uid('col'), x:  4.85, y:  3.35, shape: 'square', w: 0.30, d: 0.30 }
        ],
        stairs: [
          { id: uid('st'), x: 3.10, y: 1.90, shape: 'L', width: 1.05, length: 3.10, rot: Math.PI, steps: 17 }
        ],
        furniture: [
          { id: uid('f'), type: 'rug_geo',        x: -2.20, y: 0.55, z: 0, rot: 0, w: 2.90, d: 2.10, h: 0.02, finish: 'sage_lin' },
          { id: uid('f'), type: 'sofa_l',         x: -2.40, y: 1.15, z: 0, rot: Math.PI, w: 2.60, d: 1.65, h: 0.82, finish: 'boucle' },
          { id: uid('f'), type: 'coffee_table',   x: -2.05, y: -0.05, z: 0, rot: 0, w: 1.25, d: 0.72, h: 0.42, finish: 'marble' },
          { id: uid('f'), type: 'tv_console',     x: -2.05, y: -3.12, z: 0, rot: 0, w: 2.20, d: 0.46, h: 1.48, finish: 'walnut' },
          { id: uid('f'), type: 'floor_lamp',     x: -4.25, y: 1.55, z: 0, rot: -0.7, w: 0.48, d: 0.95, h: 1.92, finish: 'brass' },
          { id: uid('f'), type: 'dining_6',       x: -0.25, y: -1.65, z: 0, rot: Math.PI / 2, w: 2.00, d: 1.15, h: 0.78, finish: 'nat_oak' },
          { id: uid('f'), type: 'plant_monstera', x: -4.35, y: -2.85, z: 0, rot: 0, w: 0.52, d: 0.52, h: 1.15, finish: 'boucle' },
          { id: uid('f'), type: 'kitchen_island', x: 3.15,  y: -1.55, z: 0, rot: 0, w: 2.20, d: 0.90, h: 0.92, finish: 'marble' },
          { id: uid('f'), type: 'fridge',         x: 4.30,  y: -2.95, z: 0, rot: 0, w: 0.90, d: 0.74, h: 1.85, finish: 'matte_blk' },
          { id: uid('f'), type: 'bar_stool',      x: 2.65,  y: -0.75, z: 0, rot: 0, w: 0.44, d: 0.44, h: 0.78, finish: 'cognac' },
          { id: uid('f'), type: 'bar_stool',      x: 3.65,  y: -0.75, z: 0, rot: 0, w: 0.44, d: 0.44, h: 0.78, finish: 'cognac' }
        ],
        rooms: []
      };
      detectRoomsForFloor(ground);
      if (ground.rooms[0]) { ground.rooms[0].name = 'Living & Dining'; ground.rooms[0].floorMat = 'oak'; }
      if (ground.rooms[1]) { ground.rooms[1].name = 'Modern Kitchen';  ground.rooms[1].floorMat = 'marble'; }
      if (ground.rooms[2]) { ground.rooms[2].name = 'Stair Hall';      ground.rooms[2].floorMat = 'porcelain'; }

      // --- FIRST FLOOR (10m x 7m) ---
      const w1_N = mkWall(-5, -3.5, 5, -3.5, 'exterior', 'alabaster', 'concrete');
      const w1_E = mkWall(5, -3.5, 5, 3.5, 'exterior', 'alabaster', 'concrete');
      const w1_S = mkWall(5, 3.5, -5, 3.5, 'exterior', 'alabaster', 'concrete');
      const w1_W = mkWall(-5, 3.5, -5, -3.5, 'exterior', 'alabaster', 'concrete');
      const w1_Div1 = mkWall(0.6, -3.5, 0.6, 3.5, 'interior', 'sage', 'alabaster');
      const w1_Div2 = mkWall(0.6, 0.2, 5, 0.2, 'interior', 'alabaster', 'warm_white');

      const first = {
        id: uid('flr'),
        name: 'L1: First Floor',
        height: 3.0,
        slabThickness: 0.16,
        ceilingType: 'cove',
        walls: [w1_N, w1_E, w1_S, w1_W, w1_Div1, w1_Div2],
        openings: [
          { id: uid('op'), wallId: w1_Div1.id, kind: 'door', offset: 0.72, width: 0.92, height: 2.10, sill: 0, swing: 1 },
          { id: uid('op'), wallId: w1_Div2.id, kind: 'door', offset: 0.25, width: 0.90, height: 2.10, sill: 0, swing: -1 },
          { id: uid('op'), wallId: w1_W.id, kind: 'window', offset: 0.50, width: 2.40, height: 1.50, sill: 0.85 },
          { id: uid('op'), wallId: w1_N.id, kind: 'window', offset: 0.76, width: 1.80, height: 1.40, sill: 0.90 },
          { id: uid('op'), wallId: w1_S.id, kind: 'window', offset: 0.28, width: 2.00, height: 1.50, sill: 0.85 }
        ],
        columns: ground.columns.map(c => ({ ...c, id: uid('col') })),
        stairs: [],
        furniture: [
          { id: uid('f'), type: 'bed_king',       x: -2.40, y: -1.75, z: 0, rot: 0, w: 2.05, d: 2.20, h: 1.08, finish: 'boucle' },
          { id: uid('f'), type: 'nightstand',     x: -3.85, y: -2.55, z: 0, rot: 0, w: 0.54, d: 0.44, h: 0.54, finish: 'nat_oak' },
          { id: uid('f'), type: 'table_lamp',     x: -3.85, y: -2.55, z: 0.54, rot: 0, w: 0.30, d: 0.30, h: 0.48, finish: 'boucle' },
          { id: uid('f'), type: 'nightstand',     x: -0.95, y: -2.55, z: 0, rot: 0, w: 0.54, d: 0.44, h: 0.54, finish: 'nat_oak' },
          { id: uid('f'), type: 'wardrobe',       x: -2.40, y: 2.95,  z: 0, rot: Math.PI, w: 2.20, d: 0.62, h: 2.35, finish: 'nat_oak' },
          { id: uid('f'), type: 'armchair',       x: -4.15, y: 1.85,  z: 0, rot: 0.65, w: 0.86, d: 0.84, h: 0.78, finish: 'cognac' },
          { id: uid('f'), type: 'desk_exec',      x: 3.00,  y: -2.65, z: 0, rot: 0, w: 1.55, d: 0.74, h: 1.24, finish: 'walnut' },
          { id: uid('f'), type: 'office_chair',   x: 3.00,  y: -1.75, z: 0, rot: Math.PI, w: 0.64, d: 0.64, h: 1.05, finish: 'matte_blk' },
          { id: uid('f'), type: 'bookshelf',      x: 4.55,  y: -1.55, z: 0, rot: -Math.PI / 2, w: 1.20, d: 0.36, h: 2.05, finish: 'walnut' }
        ],
        rooms: []
      };
      detectRoomsForFloor(first);
      if (first.rooms[0]) { first.rooms[0].name = 'Master Suite'; first.rooms[0].floorMat = 'walnut'; }
      if (first.rooms[1]) { first.rooms[1].name = 'Home Office';  first.rooms[1].floorMat = 'oak'; }
      if (first.rooms[2]) { first.rooms[2].name = 'Upper Landing'; first.rooms[2].floorMat = 'porcelain'; }

      state.floors = [ground, first];
      state.activeFloorIdx = 0;
      state.selection = null;
      if (typeof syncAll === 'function') syncAll();
    }


    // =========================================================
    // 6B. MEDCHAL G+2 DUPLEX PRESET (CONCEPT ONLY)
    // Footprint 30'-2" x 48'-6" (9.19 x 14.78 m). Road-down / north-down:
    // bottom edge = north/road, top = south, left = east, right = west.
    // GF parking+guard+core, 1F rental 1BHK+2BHK, 2F duplex upper 2BHK.
    // Concept preset only — not client-final, not sanctioned, not for construction.
    // =========================================================
    function loadMedchalPreset() {
      pushUndo();
      const X0 = -4.595, X1 = 4.595, Y0 = -7.39, Y1 = 7.39; // S(top)..N/road(bottom)
      const mkWall = (x1, y1, x2, y2, type = 'interior', finishA = 'warm_white', finishB = 'alabaster') => ({
        id: uid('w'), x1, y1, x2, y2, type,
        thickness: WALL_TYPES[type].thickness, height: WALL_TYPES[type].heightOverride, finishA, finishB
      });
      const F = (type, x, y, rot = 0, w = null, d = null, finish = null) => {
        const c = CATALOG.find(k => k.id === type) || {};
        return { id: uid('f'), type, x, y, z: 0, rot, w: w ?? c.w ?? 1, d: d ?? c.d ?? 1, h: c.h ?? 0.8, finish: finish || c.defaultFinish || 'boucle' };
      };
      const columns = () => [[-4.4,-7.2],[-1.5,-7.2],[1.4,-7.2],[4.4,-7.2],[-4.4,-3.6],[-1.5,-3.6],[1.4,-3.6],[4.4,-3.6],[-4.4,0],[4.4,0],[-4.4,3.6],[1.4,3.6],[-4.4,7.2],[1.4,7.2],[4.4,7.2]]
        .map(([x,y]) => ({ id: uid('col'), x, y, shape: 'square', w: 0.23, d: 0.45 }));
      function base() { // outer shell + west core (stair + 4'x4' lift)
        const W = {};
        const add = (k,x1,y1,x2,y2,t='interior',a,b) => { W[k] = mkWall(x1,y1,x2,y2,t,a,b); return W[k]; };
        add('northRoad', X1,Y1, X0,Y1, 'exterior','warm_white','concrete');
        add('east',      X0,Y1, X0,Y0, 'exterior','warm_white','concrete');
        add('south',     X0,Y0, X1,Y0, 'exterior','warm_white','concrete');
        add('west',      X1,Y0, X1,Y1, 'exterior','warm_white','concrete');
        add('coreW', 2.45,-0.6, 2.45,4.6); add('coreS', 2.45,-0.6, X1,-0.6); add('coreN', 2.45,4.6, X1,4.6);
        add('liftW', 3.37,3.38, 3.37,4.6); add('liftS', 3.37,3.38, X1,3.38);
        return { W, add, walls: Object.values(W), openings: [] };
      }
      const door = (b, wall, offset, width = 0.9) => b.openings.push({ id: uid('op'), wallId: wall.id, kind: 'door', offset, width, height: 2.1, sill: 0, swing: 1 });
      const win  = (b, wall, offset, width = 1.5) => b.openings.push({ id: uid('op'), wallId: wall.id, kind: 'window', offset, width, height: 1.35, sill: 0.9 });
      function coreOpenings(b) { door(b, b.W.coreW, 0.42, 0.95); door(b, b.W.liftS, 0.5, 0.8); }
      function finishFloor(name, b, furniture, stairs, names, ceilingType = 'cove') {
        const fl = { id: uid('flr'), name, height: 3.15, slabThickness: 0.16, ceilingType,
          walls: Object.values(b.W), openings: b.openings, columns: columns(), stairs, furniture, rooms: [] };
        detectRoomsForFloor(fl);
        for (const [x, y, label, mat] of names) {
          const rm = fl.rooms.find(r => pointInPoly({ x, y }, r.pts));
          if (rm) { rm.name = label; if (mat) rm.floorMat = mat; }
        }
        return fl;
      }
      const coreStair = () => [{ id: uid('st'), x: 3.52, y: 1.35, shape: 'U', width: 0.95, length: 3.6, rot: 0, steps: 18 }];

      // ---- GF: parking + guard (NE) + borewell (NE) + west core ----
      const g = base();
      g.add('guardE', -1.95,4.95, -1.95,Y1); g.add('guardS', X0,4.95, -1.95,4.95);
      g.add('guardWcE', -3.55,4.95, -3.55,6.05); g.add('guardWcS', X0,6.05, -3.55,6.05);
      g.add('boreE', -0.85,6.15, -0.85,Y1); g.add('boreS', -1.95,6.15, -0.85,6.15);
      coreOpenings(g);
      door(g, g.W.northRoad, 0.52, 3.4);            // main gate to road (bottom/north)
      door(g, g.W.guardS, 0.72, 0.85); win(g, g.W.northRoad, 0.87, 1.2); win(g, g.W.east, 0.12, 1.2);
      win(g, g.W.west, 0.5, 1.5); win(g, g.W.south, 0.5, 1.8);
      const gf = finishFloor('L0: GF Parking (Medchal)', g, [
        F('bed_king', -2.95, 6.55, 0, 1.0, 1.9), F('desk_exec', -4.05, 6.85, 0, 1.1, 0.55),
        F('office_chair', -4.05, 6.25), F('plant_monstera', -1.75, 6.8), F('plant_monstera', 1.9, 6.8),
        F('bookshelf', 4.25, -3.2, -Math.PI/2), F('rug_geo', 0, 5.9, 0, 3.4, 1.6)
      ], coreStair(), [
        [0,0,'Parking','microcement'], [-2.9,5.55,'Guard Room','porcelain'], [-4.1,5.5,'Guard WC','slate'],
        [-1.4,6.77,'Borewell (NE)','slate'], [3.98,3.99,"Lift 4'x4'",'porcelain'], [2.9,1.2,'Stair Core (West)','porcelain']
      ], 'none');

      // South-row builder shared by 1F 2BHK + 2F duplex: kitchen SE, bed, master SW + attached toilet
      function southRow(b) {
        b.add('kitE', -2.15,Y0, -2.15,-3.9); b.add('kitS', X0,-4.9, -2.15,-4.9);
        b.add('masW', 1.15,Y0, 1.15,-3.9);   b.add('southRow', -2.15,-3.9, X1,-3.9);
        b.add('attW', 3.35,Y0, 3.35,-5.9);   b.add('attS', 3.35,-5.9, X1,-5.9);
        b.add('utilW', 2.45,-3.9, 2.45,-0.6); b.add('utilS', 2.45,-2.2, X1,-2.2);
        door(b, b.W.masW, 0.82); door(b, b.W.southRow, 0.22); door(b, b.W.kitS, 0.55, 0.85);
        door(b, b.W.attS, 0.5, 0.75); door(b, b.W.utilW, 0.25, 0.8); door(b, b.W.utilS, 0.4, 0.8);
        win(b, b.W.south, 0.16, 1.5); win(b, b.W.south, 0.5, 1.6); win(b, b.W.south, 0.82, 1.6);
        win(b, b.W.east, 0.88, 1.4); win(b, b.W.west, 0.88, 1.4);
      }
      const southFurniture = () => [
        F('kitchen_island', -3.4,-6.6, 0, 1.9, 0.8), F('fridge', -4.25,-5.45),
        F('bed_king', -0.5,-5.9, 0, 1.7, 2.1), F('wardrobe', -0.5,-4.25, Math.PI, 1.8, 0.55),
        F('bed_king', 2.25,-6.15, 0, 1.9, 2.15), F('nightstand', 1.35,-7.0), F('wardrobe', 2.3,-4.25, Math.PI, 1.9, 0.55),
        F('bathtub', 3.97,-6.85, 0, 1.1, 0.7), F('vanity', 3.6,-2.75, 0, 1.0, 0.45)
      ];

      // ---- 1F: rental 2BHK (south) + 1BHK (north), separate toilets, west core ----
      const f1 = base(); southRow(f1); coreOpenings(f1);
      f1.add('unitSplit', X0,1.0, 2.45,1.0); f1.add('lobbyW', 0.9,1.0, 0.9,2.2); f1.add('lobbyN', 0.2,2.2, 2.45,2.2);
      f1.add('bed1W', 0.2,2.2, 0.2,Y1); f1.add('bed1S', 0.2,4.6, 2.45,4.6);
      f1.add('poojaE', -3.35,6.15, -3.35,Y1); f1.add('poojaS', X0,6.15, -3.35,6.15);
      f1.add('kit1E', -2.2,1.0, -2.2,3.2); f1.add('kit1N', X0,3.2, -2.2,3.2);
      f1.add('toi1E', 1.55,2.2, 1.55,3.7); f1.add('toi1N', 0.2,3.7, 1.55,3.7);
      door(f1, f1.W.unitSplit, 0.88, 0.95); door(f1, f1.W.lobbyN, 0.72, 0.95);   // unit entries from lobby
      door(f1, f1.W.bed1W, 0.72); door(f1, f1.W.poojaS, 0.5, 0.75); door(f1, f1.W.kit1N, 0.6, 0.85); door(f1, f1.W.toi1E, 0.5, 0.75);
      win(f1, f1.W.northRoad, 0.18, 1.8); win(f1, f1.W.northRoad, 0.62, 1.8); win(f1, f1.W.east, 0.3, 1.6); win(f1, f1.W.west, 0.22, 1.4);
      const first = finishFloor('L1: 1F Rental 1+2 BHK (Medchal)', f1, [
        ...southFurniture(),
        F('sofa_3', -2.6,-1.6, Math.PI), F('coffee_table', -2.6,-2.5), F('tv_console', -2.6,-3.6), F('dining_6', 0.6,-1.7, Math.PI/2),
        F('kitchen_island', -3.4,1.75, 0, 1.8, 0.75), F('fridge', -4.25,2.8),
        F('sofa_3', -1.6,5.15, 0), F('coffee_table', -1.6,4.25), F('dining_round', -3.6,4.1),
        F('bed_king', 2.5,6.15, 0, 1.9, 2.1), F('wardrobe', 4.25,5.6, -Math.PI/2, 1.7, 0.55), F('plant_monstera', -3.95,6.8)
      ], coreStair(), [
        [-3.4,-6.15,'2BHK Kitchen (SE)','marble'], [-0.5,-5.65,'2BHK Bedroom','oak'], [2.25,-5.0,'2BHK Master (SW)','walnut'],
        [3.97,-6.65,'2BHK Attached Toilet','slate'], [-1.0,-1.4,'2BHK Living/Dining','oak'],
        [3.5,-3.05,'2BHK Common Toilet','slate'], [3.5,-1.4,'Utility','porcelain'],
        [1.67,1.6,'Lobby','porcelain'], [-3.4,2.1,'1BHK Kitchen (E)','marble'], [-1.6,4.6,'1BHK Living/Dining','oak'],
        [-3.95,6.77,'Pooja (NE)','terracotta'], [2.4,6.0,'1BHK Bedroom (NW)','oak'], [0.87,2.95,'1BHK Toilet','slate'], [1.6,4.15,'1BHK Passage','porcelain'],
        [3.98,3.99,"Lift 4'x4'",'porcelain'], [2.9,1.2,'Stair Core (West)','porcelain']
      ]);

      // ---- 2F: duplex upper 2BHK + pooja (NE) + internal stair + balcony (road/north) ----
      const f2 = base(); southRow(f2); coreOpenings(f2);
      f2.add('pooja2E', -3.35,5.3, -3.35,Y1); f2.add('pooja2S', X0,5.3, -3.35,5.3);
      f2.add('balcony', -3.35,6.55, 2.45,6.55, 'low'); f2.add('familyW', 2.45,4.6, 2.45,Y1);
      door(f2, f2.W.pooja2S, 0.5, 0.8); door(f2, f2.W.balcony, 0.5, 1.2); door(f2, f2.W.familyW, 0.35, 0.95);
      win(f2, f2.W.northRoad, 0.3, 2.0); win(f2, f2.W.northRoad, 0.72, 1.6); win(f2, f2.W.east, 0.35, 1.6); win(f2, f2.W.west, 0.3, 1.5);
      const second = finishFloor('L2: 2F Duplex Upper (Medchal)', f2, [
        ...southFurniture(),
        F('sofa_l', -2.4,0.4, Math.PI), F('coffee_table', -2.4,-0.7), F('tv_console', -2.4,-3.6),
        F('dining_6', -3.3,3.4, Math.PI/2), F('armchair', 3.9,5.9, 0.6), F('bookshelf', 4.4,4.95, -Math.PI/2),
        F('plant_monstera', -3.95,6.8), F('plant_monstera', 1.9,6.95), F('rug_geo', -0.4,6.95, 0, 2.6, 0.7)
      ], [...coreStair(), { id: uid('st'), x: 1.45, y: 3.3, shape: 'L', width: 1.0, length: 3.0, rot: Math.PI, steps: 18 }], [
        [-3.4,-6.15,'Kitchen (SE)','marble'], [-0.5,-5.65,'Bedroom 2','oak'], [2.25,-5.0,'Master Bedroom (SW)','walnut'],
        [3.97,-6.65,'Attached Toilet','slate'], [-1.2,1.2,'Duplex Living/Dining','oak'],
        [3.5,-3.05,'Common Toilet','slate'], [3.5,-1.4,'Utility','porcelain'],
        [-3.95,6.35,'Pooja (NE)','terracotta'], [-0.4,6.97,'Balcony (Road/North)','terracotta'], [3.5,6.0,'Family Lounge','oak'],
        [3.98,3.99,"Lift 4'x4'",'porcelain'], [2.9,1.2,'Stair Core (West)','porcelain']
      ]);

      state.floors = [gf, first, second];
      state.activeFloorIdx = 1; // open on the 1F rental plan
      state.selection = null;
      state.units = 'ft';
      state.sun.northAngle = 180; // north down / road down
      const ub = document.getElementById('btn-units'); if (ub) ub.textContent = 'ft / ft²';
      if (typeof syncAll === 'function') syncAll(); // autosaves via syncAll
    }

    // =========================================================
    // 7. STUDIO-LIT 3D CATALOG THUMBNAILS & TURNTABLE MODAL
    // =========================================================
    let activeCatalogCat = 'All';
    let _thumbRenderer = null;

    function renderSingleThumb(catItem) {
      if (!_thumbRenderer) {
        _thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        _thumbRenderer.setSize(160, 130);
        _thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
        _thumbRenderer.toneMappingExposure = 1.15;
      }
      const sc = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(_thumbRenderer);
      sc.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const cam = new THREE.PerspectiveCamera(34, 160 / 130, 0.05, 50);
      const mesh = buildFurnitureMesh({ type: catItem.id, w: catItem.w, d: catItem.d, h: catItem.h, finish: catItem.defaultFinish }, null, true);
      sc.add(mesh);

      const box = new THREE.Box3().setFromObject(mesh);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.5);
      cam.position.set(center.x + maxDim * 1.95, center.y + maxDim * 1.35, center.z + maxDim * 2.1); // pulled back: thumbnails uncropped
      cam.lookAt(center);

      const key = new THREE.DirectionalLight(0xffffff, 1.4);
      key.position.set(4, 6, 5);
      sc.add(key, new THREE.AmbientLight(0xffffff, 0.6));

      _thumbRenderer.render(sc, cam);
      const url = _thumbRenderer.domElement.toDataURL('image/png');
      pmrem.dispose();
      catalogThumbs.set(catItem.id, url);
      return url;
    }

    function renderCatalogUI() {
      const cats = ['All', 'Living', 'Bedroom', 'Dining', 'Office', 'Kitchen', 'Decor', 'Custom'];
      const catBar = document.getElementById('catalog-cats');
      catBar.innerHTML = cats.map(c => `
        <button data-cat="${c}" class="px-2 py-0.5 text-[10px] font-semibold rounded ${activeCatalogCat === c ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">${c}</button>
      `).join('');
      catBar.querySelectorAll('button').forEach(btn => {
        btn.onclick = () => { activeCatalogCat = btn.dataset.cat; renderCatalogUI(); };
      });

      const q = (document.getElementById('catalog-search').value || '').toLowerCase();
      const filtered = CATALOG.filter(item =>
        (activeCatalogCat === 'All' || item.cat === activeCatalogCat) &&
        item.name.toLowerCase().includes(q)
      );

      const grid = document.getElementById('catalog-grid');
      grid.innerHTML = filtered.map(item => {
        const thumb = catalogThumbs.get(item.id) || renderSingleThumb(item);
        return `
          <div class="catalog-card p-1.5 flex flex-col gap-1" data-place="${item.id}">
            <div class="relative bg-slate-950 rounded-md h-20 flex items-center justify-center overflow-hidden">
              <img src="${thumb}" alt="${item.name}" class="max-h-full max-w-full object-contain pointer-events-none" />
              <button data-inspect="${item.id}" class="absolute top-1 right-1 w-6 h-6 rounded bg-slate-900/80 hover:bg-blue-600 text-[11px] flex items-center justify-center border border-slate-700" title="3D Turntable Inspector">🧊</button>
            </div>
            <div class="text-[11px] font-semibold text-slate-200 truncate">${item.name}</div>
            <div class="text-[10px] text-slate-400 font-mono">${item.w.toFixed(1)}×${item.d.toFixed(1)}m</div>
          </div>
        `;
      }).join('');

      grid.querySelectorAll('[data-place]').forEach(card => {
        card.onclick = (e) => {
          if (e.target.closest('[data-inspect]')) return;
          placeFurnitureFromCatalog(card.dataset.place);
        };
      });
      grid.querySelectorAll('[data-inspect]').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          openTurntableModal(btn.dataset.inspect);
        };
      });
    }

    function placeFurnitureFromCatalog(catId, customFinish = null) {
      const cat = CATALOG.find(c => c.id === catId);
      if (!cat) return;
      pushUndo();
      const fl = getActiveFloor();
      const f = {
        id: uid('f'),
        type: cat.id,
        x: (Math.random() - 0.5) * 1.4,
        y: (Math.random() - 0.5) * 1.4,
        z: 0,
        rot: 0,
        w: cat.w,
        d: cat.d,
        h: cat.h,
        finish: customFinish || cat.defaultFinish
      };
      fl.furniture.push(f);
      state.selection = { kind: 'furniture', id: f.id };
      syncAll();
      toast(`Placed ${cat.name}`);
    }

    // Turntable Modal Engine
    let _ttRenderer = null, _ttAnim = null, _ttCatId = null, _ttFinish = null;
    function openTurntableModal(catId) {
      const cat = CATALOG.find(c => c.id === catId);
      if (!cat) return;
      _ttCatId = catId;
      _ttFinish = cat.defaultFinish;
      document.getElementById('turntable-title').textContent = cat.name;
      document.getElementById('turntable-dims').textContent = `W ${cat.w}m × D ${cat.d}m × H ${cat.h}m · ${cat.cat}`;
      document.getElementById('modal-turntable').classList.add('open');

      const sw = document.getElementById('turntable-swatches');
      sw.innerHTML = FURNITURE_FINISHES.map(f => `
        <button data-fin="${f.id}" class="swatch-btn ${f.id === _ttFinish ? 'active' : ''}" style="background:${f.color}" title="${f.name}"></button>
      `).join('');

      const wrap = document.getElementById('turntable-canvas-wrap');
      wrap.innerHTML = '';
      if (_ttRenderer) _ttRenderer.dispose();
      _ttRenderer = new THREE.WebGLRenderer({ antialias: true });
      _ttRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      _ttRenderer.setSize(wrap.clientWidth || 420, wrap.clientHeight || 288);
      _ttRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      wrap.appendChild(_ttRenderer.domElement);

      const sc = new THREE.Scene();
      sc.background = new THREE.Color(0x0b1220);
      const pmrem = new THREE.PMREMGenerator(_ttRenderer);
      sc.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const cam = new THREE.PerspectiveCamera(36, (wrap.clientWidth || 420) / (wrap.clientHeight || 288), 0.05, 50);
      const ctrl = new OrbitControls(cam, _ttRenderer.domElement);
      ctrl.enableDamping = true;
      ctrl.autoRotate = true;
      ctrl.autoRotateSpeed = 2.0;

      sc.add(new THREE.AmbientLight(0xffffff, 0.7));
      const dl = new THREE.DirectionalLight(0xffffff, 1.5);
      dl.position.set(4, 7, 5);
      sc.add(dl);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.04, 48), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
      disc.position.y = -0.02;
      sc.add(disc);

      let activeMesh = null;
      const loadMesh = (fin) => {
        if (activeMesh) sc.remove(activeMesh);
        activeMesh = buildFurnitureMesh({ type: cat.id, w: cat.w, d: cat.d, h: cat.h, finish: fin }, fin, true);
        sc.add(activeMesh);
        const box = new THREE.Box3().setFromObject(activeMesh);
        const c = box.getCenter(new THREE.Vector3());
        const maxD = Math.max(...box.getSize(new THREE.Vector3()).toArray(), 0.7);
        cam.position.set(c.x + maxD * 1.4, c.y + maxD * 0.9, c.z + maxD * 1.6);
        ctrl.target.copy(c);
        ctrl.update();
      };
      loadMesh(_ttFinish);

      sw.querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          _ttFinish = b.dataset.fin;
          sw.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
          loadMesh(_ttFinish);
        };
      });

      cancelAnimationFrame(_ttAnim);
      const loop = () => {
        if (!document.getElementById('modal-turntable').classList.contains('open')) return;
        _ttAnim = requestAnimationFrame(loop);
        ctrl.update();
        _ttRenderer.render(sc, cam);
      };
      loop();
    }

    // Custom GLB / GLTF Importer
    const gltfLoader = new GLTFLoader();
    function handleGLBFile(file) {
      if (!file) return;
      const url = URL.createObjectURL(file);
      gltfLoader.load(url, (gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        root.position.set(-center.x, -box.min.y, -center.z);
        const wrap = new THREE.Group();
        wrap.add(root);
        const maxSide = Math.max(size.x, size.y, size.z, 0.1);
        const normScale = maxSide > 4 ? 1.5 / maxSide : 1;
        wrap.scale.setScalar(normScale);

        const w = Math.max(0.3, size.x * normScale);
        const h = Math.max(0.3, size.y * normScale);
        const d = Math.max(0.3, size.z * normScale);
        const catId = uid('glb');
        const cleanName = file.name.replace(/\.(glb|gltf)$/i, '').slice(0, 18);
        customGLBStore.set(catId, { scene: wrap, w, d, h });
        CATALOG.unshift({ id: catId, name: cleanName, cat: 'Custom', w, d, h, defaultFinish: 'nat_oak', priceINR: 25000, stackable: false, supportTop: false });
        activeCatalogCat = 'Custom';
        renderCatalogUI();
        placeFurnitureFromCatalog(catId);
        URL.revokeObjectURL(url);
        toast(`Imported 3D model: ${cleanName}`);
      }, undefined, () => toast('Failed to load GLB/GLTF file'));
    }
    // === END OF PART 2 ===
// === START OF PART 3 ===

    // =========================================================
    // 8. 2D CAD DRAFTING ENGINE (CANVAS 2D)
    // =========================================================
    const canvas2D = document.getElementById('canvas-2d');
    const ctx2D = canvas2D.getContext('2d');
    const cam2D = { x: 0, y: 0, scale: 52 }; // pixels per meter

    let isPanning2D = false, panStart2D = { x: 0, y: 0 };
    let spaceHeld = false;
    let drawWallStart = null;
    let hoverWorld2D = { x: 0, y: 0 };
    let drag2D = null; // { kind, id, offsetX, offsetY, end? }

    function worldToScreen(wx, wy) {
      return {
        x: canvas2D.width * 0.5 + (wx - cam2D.x) * cam2D.scale,
        y: canvas2D.height * 0.5 + (wy - cam2D.y) * cam2D.scale
      };
    }

    function screenToWorld(sx, sy) {
      return {
        x: (sx - canvas2D.width * 0.5) / cam2D.scale + cam2D.x,
        y: (sy - canvas2D.height * 0.5) / cam2D.scale + cam2D.y
      };
    }

    function fitPlan2D() {
      const fl = getActiveFloor();
      const pts = [];
      fl.walls.forEach(w => { pts.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }); });
      fl.furniture.forEach(f => pts.push({ x: f.x, y: f.y }));
      if (!pts.length) { cam2D.x = 0; cam2D.y = 0; cam2D.scale = 52; render2D(); return; }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      pts.forEach(p => {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      });
      const w = Math.max(2, maxX - minX + 3.2);
      const h = Math.max(2, maxY - minY + 3.2);
      cam2D.x = (minX + maxX) * 0.5;
      cam2D.y = (minY + maxY) * 0.5;
      cam2D.scale = clamp(Math.min(canvas2D.width / w, canvas2D.height / h), 14, 180);
      document.getElementById('hud-2d-zoom').textContent = `${Math.round((cam2D.scale / 52) * 100)}%`;
      render2D();
    }

    function snapPoint2D(raw, orthoFrom = null) {
      const fl = getActiveFloor();
      let best = null, bestD = 0.28;
      // Snap to existing wall endpoints (current + ghost floor below)
      const checkFloors = [fl];
      if (state.showGhostBelow && state.activeFloorIdx > 0) checkFloors.push(state.floors[state.activeFloorIdx - 1]);
      for (const f of checkFloors) {
        for (const w of f.walls) {
          for (const p of [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]) {
            const d = dist2D(raw, p);
            if (d < bestD) { bestD = d; best = { x: p.x, y: p.y, snapped: 'vertex' }; }
          }
        }
      }
      if (best) return best;

      // Grid snap (0.10m)
      let x = Math.round(raw.x * 10) / 10;
      let y = Math.round(raw.y * 10) / 10;
      if (orthoFrom) {
        const dx = Math.abs(x - orthoFrom.x);
        const dy = Math.abs(y - orthoFrom.y);
        if (dx < 0.25) x = orthoFrom.x;
        else if (dy < 0.25) y = orthoFrom.y;
      }
      return { x, y, snapped: 'grid' };
    }

    function resizeCanvas2D() {
      const pane = document.getElementById('pane-2d');
      if (!pane || pane.clientWidth === 0) return;
      canvas2D.width = pane.clientWidth;
      canvas2D.height = pane.clientHeight;
      render2D();
    }

    function render2D() {
      if (!canvas2D.width || !canvas2D.height) return;
      const ctx = ctx2D;
      const W = canvas2D.width, H = canvas2D.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, W, H);

      // 1. Adaptive Grid
      const gridStep = cam2D.scale > 35 ? 0.5 : 1.0;
      const topL = screenToWorld(0, 0);
      const botR = screenToWorld(W, H);
      const startX = Math.floor(topL.x / gridStep) * gridStep;
      const startY = Math.floor(topL.y / gridStep) * gridStep;

      ctx.lineWidth = 1;
      for (let gx = startX; gx <= botR.x; gx += gridStep) {
        const sx = worldToScreen(gx, 0).x;
        const isMajor = Math.abs(gx - Math.round(gx)) < 0.01;
        ctx.strokeStyle = isMajor ? 'rgba(51,65,85,0.52)' : 'rgba(30,41,59,0.45)';
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
      }
      for (let gy = startY; gy <= botR.y; gy += gridStep) {
        const sy = worldToScreen(0, gy).y;
        const isMajor = Math.abs(gy - Math.round(gy)) < 0.01;
        ctx.strokeStyle = isMajor ? 'rgba(51,65,85,0.52)' : 'rgba(30,41,59,0.45)';
        ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke();
      }
      // Origin cross
      const org = worldToScreen(0, 0);
      ctx.strokeStyle = 'rgba(56,189,248,0.22)';
      ctx.beginPath(); ctx.moveTo(org.x, 0); ctx.lineTo(org.x, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, org.y); ctx.lineTo(W, org.y); ctx.stroke();

      // 2. Underlay Image or DXF Lines
      if (state.underlay.img) {
        ctx.save();
        ctx.globalAlpha = state.underlay.opacity;
        const uw = state.underlay.img.width * state.underlay.scale;
        const uh = state.underlay.img.height * state.underlay.scale;
        const p0 = worldToScreen(state.underlay.offsetX - uw / 2, state.underlay.offsetY - uh / 2);
        ctx.drawImage(state.underlay.img, p0.x, p0.y, uw * cam2D.scale, uh * cam2D.scale);
        ctx.restore();
      }
      if (state.underlay.dxfLines.length) {
        ctx.save();
        ctx.globalAlpha = state.underlay.opacity;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.2;
        for (const l of state.underlay.dxfLines) {
          const p1 = worldToScreen(l.x1 * state.underlay.scale + state.underlay.offsetX, l.y1 * state.underlay.scale + state.underlay.offsetY);
          const p2 = worldToScreen(l.x2 * state.underlay.scale + state.underlay.offsetX, l.y2 * state.underlay.scale + state.underlay.offsetY);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        }
        ctx.restore();
      }

      const fl = getActiveFloor();

      // 3. Ghost Floor Below
      if (state.showGhostBelow && state.activeFloorIdx > 0) {
        const below = state.floors[state.activeFloorIdx - 1];
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(34,211,238,0.34)';
        ctx.lineWidth = 2;
        for (const w of below.walls) {
          const p1 = worldToScreen(w.x1, w.y1), p2 = worldToScreen(w.x2, w.y2);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        }
        for (const s of below.stairs) {
          const sc = worldToScreen(s.x, s.y);
          ctx.strokeRect(sc.x - (s.width * cam2D.scale) / 2, sc.y - (s.length * cam2D.scale) / 2, s.width * cam2D.scale, s.length * cam2D.scale);
        }
        ctx.restore();
      }

      // 4. Detected Room Polygons & Area Labels
      for (const r of fl.rooms) {
        const matDef = FLOOR_MATERIALS.find(m => m.id === r.floorMat) || FLOOR_MATERIALS[0];
        const isSel = state.selection?.kind === 'room' && state.selection.id === r.id;
        ctx.save();
        ctx.beginPath();
        r.pts.forEach((p, idx) => {
          const sp = worldToScreen(p.x, p.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fillStyle = matDef.color;
        ctx.globalAlpha = isSel ? 0.34 : 0.16;
        ctx.fill();
        if (isSel) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();

        const c = worldToScreen(r.centroid.x, r.centroid.y);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 12px Inter, sans-serif';
        ctx.fillText(r.name, c.x, c.y - 4);
        ctx.fillStyle = '#38bdf8';
        ctx.font = '600 10px monospace';
        ctx.fillText(`${fmtArea(r.area)} · P ${fmtLen(r.perimeter)}`, c.x, c.y + 10);
        ctx.restore();
      }

      // 5. Vastu / 8-Direction Orientation Overlay
      if (state.showVastu2D && fl.walls.length) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        fl.walls.forEach(w => {
          minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
          minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
        });
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        const rad = Math.max(maxX - minX, maxY - minY) * 0.58;
        const sc = worldToScreen(cx, cy);
        const rPx = rad * cam2D.scale;
        const dirs = ['N (Kuber)', 'NE (Ishan)', 'E (Indra)', 'SE (Agni)', 'S (Yama)', 'SW (Nairutya)', 'W (Varun)', 'NW (Vayu)'];
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate((state.sun.northAngle * Math.PI) / 180);
        ctx.strokeStyle = 'rgba(251,191,36,0.45)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(0, 0, rPx, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, rPx * 0.32, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const ang = -Math.PI / 2 + i * (Math.PI / 4);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang - Math.PI / 8) * rPx, Math.sin(ang - Math.PI / 8) * rPx); ctx.stroke();
          ctx.fillStyle = i === 1 ? '#34d399' : (i === 3 ? '#fb923c' : '#fcd34d');
          ctx.font = '700 10px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(dirs[i], Math.cos(ang) * rPx * 0.84, Math.sin(ang) * rPx * 0.84);
        }
        ctx.fillStyle = 'rgba(251,191,36,0.9)';
        ctx.fillText('BRAHMASTHAN', 0, 3);
        ctx.restore();
      }

      // 6. Parametric Staircases (2D CAD Treads & Break Line)
      for (const st of fl.stairs) {
        const isSel = state.selection?.kind === 'stair' && state.selection.id === st.id;
        const sc = worldToScreen(st.x, st.y);
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate(st.rot || 0);
        const wPx = st.width * cam2D.scale;
        const lPx = st.length * cam2D.scale;
        ctx.fillStyle = isSel ? 'rgba(59,130,246,0.32)' : 'rgba(180,140,90,0.28)';
        ctx.strokeStyle = isSel ? '#38bdf8' : '#e2b77b';
        ctx.lineWidth = isSel ? 2.2 : 1.5;

        if (st.shape === 'straight') {
          ctx.fillRect(-wPx / 2, -lPx / 2, wPx, lPx);
          ctx.strokeRect(-wPx / 2, -lPx / 2, wPx, lPx);
          const steps = st.steps || 16;
          for (let i = 1; i < steps; i++) {
            const ty = -lPx / 2 + (i / steps) * lPx;
            ctx.beginPath(); ctx.moveTo(-wPx / 2, ty); ctx.lineTo(wPx / 2, ty); ctx.stroke();
          }
        } else if (st.shape === 'L') {
          const run1 = lPx * 0.65, run2 = lPx * 0.55;
          ctx.beginPath();
          ctx.moveTo(-wPx / 2, run1 / 2);
          ctx.lineTo(-wPx / 2, -run1 / 2);
          ctx.lineTo(run2, -run1 / 2);
          ctx.lineTo(run2, -run1 / 2 + wPx);
          ctx.lineTo(wPx / 2, -run1 / 2 + wPx);
          ctx.lineTo(wPx / 2, run1 / 2);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          for (let i = 1; i <= 8; i++) {
            const ty = run1 / 2 - (i / 9) * (run1 - wPx);
            ctx.beginPath(); ctx.moveTo(-wPx / 2, ty); ctx.lineTo(wPx / 2, ty); ctx.stroke();
          }
          for (let i = 1; i <= 5; i++) {
            const tx = wPx / 2 + (i / 6) * (run2 - wPx / 2);
            ctx.beginPath(); ctx.moveTo(tx, -run1 / 2); ctx.lineTo(tx, -run1 / 2 + wPx); ctx.stroke();
          }
        } else { // U-shape
          const fw = wPx * 2.15;
          ctx.fillRect(-fw / 2, -lPx / 2, fw, lPx);
          ctx.strokeRect(-fw / 2, -lPx / 2, fw, lPx);
          ctx.beginPath(); ctx.moveTo(0, -lPx / 2 + wPx); ctx.lineTo(0, lPx / 2); ctx.stroke();
          for (let i = 1; i <= 7; i++) {
            const ty = lPx / 2 - (i / 8) * (lPx - wPx);
            ctx.beginPath(); ctx.moveTo(-fw / 2, ty); ctx.lineTo(0, ty); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(fw / 2, ty); ctx.stroke();
          }
        }
        // UP direction arrow
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('UP ↑', 0, 4);
        ctx.restore();
      }

      // 7. Furniture Footprints
      for (const f of fl.furniture) {
        const isSel = state.selection?.kind === 'furniture' && state.selection.id === f.id;
        const sc = worldToScreen(f.x, f.y);
        const cat = CATALOG.find(c => c.id === f.type);
        const fin = FURNITURE_FINISHES.find(m => m.id === f.finish) || FURNITURE_FINISHES[0];
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate(f.rot || 0);
        const wp = f.w * cam2D.scale, dp = f.d * cam2D.scale;
        ctx.fillStyle = isSel ? 'rgba(56,189,248,0.35)' : fin.color;
        ctx.globalAlpha = f.type === 'rug_geo' ? 0.35 : (isSel ? 0.92 : 0.72);
        ctx.fillRect(-wp / 2, -dp / 2, wp, dp);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isSel ? '#38bdf8' : '#0f172a';
        ctx.lineWidth = isSel ? 2.2 : 1.2;
        ctx.strokeRect(-wp / 2, -dp / 2, wp, dp);
        // Front indicator tick
        ctx.fillStyle = isSel ? '#38bdf8' : '#f8fafc';
        ctx.fillRect(-4, dp / 2 - 4, 8, 4);
        // Label
        if (wp > 28) {
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 9px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText((cat ? cat.name : f.type).slice(0, 12), 0, 3);
        }
        ctx.restore();
      }

      // 8. Walls (Clean Miter Caps + Side A/B Indicators + Dimensions)
      for (const w of fl.walls) {
        const isSel = state.selection?.kind === 'wall' && state.selection.id === w.id;
        const p1 = worldToScreen(w.x1, w.y1);
        const p2 = worldToScreen(w.x2, w.y2);
        const thickPx = Math.max(4, (w.thickness || 0.2) * cam2D.scale);

        ctx.save();
        ctx.lineCap = 'square';
        ctx.lineWidth = thickPx;
        ctx.strokeStyle = isSel ? '#38bdf8' : (WALL_TYPES[w.type]?.color2D || '#cbd5e1');
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();

        // Inner centerline
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#0f172a';
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();

        // Side A (Blue) & Side B (Amber) indicators when wall is selected
        const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        if (isSel) {
          const mid = worldToScreen((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
          ctx.fillStyle = '#3b82f6';
          ctx.font = '700 10px Inter, sans-serif';
          ctx.fillText('A', mid.x + nx * (thickPx * 0.75 + 8), mid.y + ny * (thickPx * 0.75 + 8));
          ctx.fillStyle = '#f59e0b';
          ctx.fillText('B', mid.x - nx * (thickPx * 0.75 + 8), mid.y - ny * (thickPx * 0.75 + 8));
          // Endpoint handles
          [p1, p2].forEach(pt => {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          });
        }

        // Dimension Pill
        if (len > 0.35) {
          const mx = (p1.x + p2.x) * 0.5 + nx * (thickPx * 0.5 + 12);
          const my = (p1.y + p2.y) * 0.5 + ny * (thickPx * 0.5 + 12);
          const lbl = fmtLen(len);
          ctx.font = '600 10px monospace';
          const tw = ctx.measureText(lbl).width + 8;
          ctx.fillStyle = 'rgba(15,23,42,0.88)';
          ctx.fillRect(mx - tw / 2, my - 7, tw, 14);
          ctx.fillStyle = isSel ? '#38bdf8' : '#cbd5e1';
          ctx.textAlign = 'center';
          ctx.fillText(lbl, mx, my + 3);
        }
        ctx.restore();
      }

      // 9. Openings (Doors with 90° Swing Arc & Windows)
      for (const op of fl.openings) {
        const w = fl.walls.find(x => x.id === op.wallId);
        if (!w) continue;
        const isSel = state.selection?.kind === 'opening' && state.selection.id === op.id;
        const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
        const ang = Math.atan2(dy, dx);
        const cx = w.x1 + dx * op.offset, cy = w.y1 + dy * op.offset;
        const sc = worldToScreen(cx, cy);
        const opW = op.width * cam2D.scale;
        const thick = Math.max(5, (w.thickness || 0.2) * cam2D.scale);

        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate(ang);
        // Clear wall gap
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(-opW / 2, -thick / 2 - 1, opW, thick + 2);

        if (op.kind === 'door') {
          const sw = op.swing || 1;
          ctx.strokeStyle = isSel ? '#38bdf8' : '#fbbf24';
          ctx.lineWidth = 2;
          // Door leaf
          ctx.beginPath(); ctx.moveTo(-opW / 2, 0); ctx.lineTo(-opW / 2, sw * opW); ctx.stroke();
          // 90 deg swing arc
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          if (sw > 0) ctx.arc(-opW / 2, 0, opW, 0, Math.PI / 2, false);
          else ctx.arc(-opW / 2, 0, opW, -Math.PI / 2, 0, false);
          ctx.stroke();
        } else {
          // Window glazing bars
          ctx.strokeStyle = isSel ? '#38bdf8' : '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-opW / 2, -thick / 2, opW, thick);
          ctx.beginPath(); ctx.moveTo(-opW / 2, 0); ctx.lineTo(opW / 2, 0); ctx.stroke();
        }
        ctx.restore();
      }

      // 10. Structural RCC Columns
      for (const col of fl.columns) {
        const isSel = state.selection?.kind === 'column' && state.selection.id === col.id;
        const sc = worldToScreen(col.x, col.y);
        const cw = col.w * cam2D.scale, cd = col.d * cam2D.scale;
        ctx.save();
        ctx.fillStyle = isSel ? '#38bdf8' : '#64748b';
        ctx.strokeStyle = isSel ? '#ffffff' : '#e2e8f0';
        ctx.lineWidth = 1.5;
        if (col.shape === 'circle') {
          ctx.beginPath(); ctx.arc(sc.x, sc.y, cw / 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else {
          ctx.fillRect(sc.x - cw / 2, sc.y - cd / 2, cw, cd);
          ctx.strokeRect(sc.x - cw / 2, sc.y - cd / 2, cw, cd);
          ctx.beginPath();
          ctx.moveTo(sc.x - cw / 2, sc.y - cd / 2); ctx.lineTo(sc.x + cw / 2, sc.y + cd / 2);
          ctx.moveTo(sc.x + cw / 2, sc.y - cd / 2); ctx.lineTo(sc.x - cw / 2, sc.y + cd / 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 11. Active Wall Drawing Preview
      if (state.activeTool === 'wall' && drawWallStart) {
        const snap = snapPoint2D(hoverWorld2D, drawWallStart);
        const p1 = worldToScreen(drawWallStart.x, drawWallStart.y);
        const p2 = worldToScreen(snap.x, snap.y);
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(4, WALL_TYPES[state.wallType].thickness * cam2D.scale);
        ctx.globalAlpha = 0.65;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.globalAlpha = 1;
        const len = dist2D(drawWallStart, snap);
        ctx.fillStyle = '#2563eb';
        const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2 - 14;
        ctx.fillRect(mx - 30, my - 9, 60, 18);
        ctx.fillStyle = '#fff';
        ctx.font = '700 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(fmtLen(len), mx, my + 4);
        ctx.restore();
      }

      // 12. 2-Point Underlay Calibration Preview
      if (state.activeTool === 'calib' && state.underlay.calibPts.length === 1) {
        const p1 = worldToScreen(state.underlay.calibPts[0].x, state.underlay.calibPts[0].y);
        const p2 = worldToScreen(hoverWorld2D.x, hoverWorld2D.y);
        ctx.save();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.restore();
      }
    }

    // 2D Hit-Testing Helper
    function hitTest2D(wPt) {
      const fl = getActiveFloor();
      // 1. Selected wall endpoint drag handles
      if (state.selection?.kind === 'wall') {
        const w = fl.walls.find(x => x.id === state.selection.id);
        if (w) {
          if (dist2D(wPt, { x: w.x1, y: w.y1 }) < 0.28) return { kind: 'wall_end', id: w.id, end: 1 };
          if (dist2D(wPt, { x: w.x2, y: w.y2 }) < 0.28) return { kind: 'wall_end', id: w.id, end: 2 };
        }
      }
      // 2. Columns
      for (let i = fl.columns.length - 1; i >= 0; i--) {
        const c = fl.columns[i];
        if (Math.abs(wPt.x - c.x) <= Math.max(0.22, c.w / 2) && Math.abs(wPt.y - c.y) <= Math.max(0.22, c.d / 2)) {
          return { kind: 'column', id: c.id };
        }
      }
      // 3. Openings
      for (const op of fl.openings) {
        const w = fl.walls.find(x => x.id === op.wallId);
        if (!w) continue;
        const cx = w.x1 + (w.x2 - w.x1) * op.offset, cy = w.y1 + (w.y2 - w.y1) * op.offset;
        if (dist2D(wPt, { x: cx, y: cy }) < Math.max(0.35, op.width * 0.48)) return { kind: 'opening', id: op.id };
      }
      // 4. Stairs
      for (let i = fl.stairs.length - 1; i >= 0; i--) {
        const st = fl.stairs[i];
        if (dist2D(wPt, st) < Math.max(st.width, st.length) * 0.55) return { kind: 'stair', id: st.id };
      }
      // 5. Furniture (topmost first, rugs last)
      const sortedF = [...fl.furniture].sort((a, b) => (a.type === 'rug_geo' ? 1 : -1));
      for (const f of sortedF) {
        const dx = wPt.x - f.x, dy = wPt.y - f.y;
        const c = Math.cos(-(f.rot || 0)), s = Math.sin(-(f.rot || 0));
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        if (Math.abs(lx) <= f.w * 0.52 && Math.abs(ly) <= f.d * 0.52) return { kind: 'furniture', id: f.id };
      }
      // 6. Walls
      for (const w of fl.walls) {
        const proj = projectPointOnSegment(wPt, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
        if (proj.dist < Math.max(0.18, (w.thickness || 0.2) * 0.75)) return { kind: 'wall', id: w.id };
      }
      // 7. Rooms
      for (const r of fl.rooms) {
        if (pointInPoly(wPt, r.pts)) return { kind: 'room', id: r.id };
      }
      return null;
    }

    // 2D Mouse & Wheel Listeners
    canvas2D.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (drawWallStart) { drawWallStart = null; render2D(); }
    });

    canvas2D.addEventListener('mousedown', e => {
      const rect = canvas2D.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      const wPt = screenToWorld(sx, sy);

      if (e.button === 1 || e.button === 2 || spaceHeld) {
        isPanning2D = true;
        panStart2D = { x: e.clientX, y: e.clientY, cx: cam2D.x, cy: cam2D.y };
        return;
      }

      const fl = getActiveFloor();

      if (state.activeTool === 'calib') {
        state.underlay.calibPts.push(wPt);
        if (state.underlay.calibPts.length === 2) {
          const measured = dist2D(state.underlay.calibPts[0], state.underlay.calibPts[1]);
          const realStr = prompt('Enter real-world distance between these 2 points (in meters):', '4.0');
          const realVal = parseFloat(realStr);
          if (realVal > 0 && measured > 0.01) {
            state.underlay.scale *= (realVal / measured);
            document.getElementById('underlay-scale-val').value = state.underlay.scale.toFixed(4);
            document.getElementById('underlay-status').textContent = `Calibrated to ${realVal}m!`;
            toast(`Underlay scale calibrated to ${realVal}m`);
          }
          state.underlay.calibPts = [];
          setActiveTool('select');
        } else {
          document.getElementById('underlay-status').textContent = 'Click 2nd calibration point...';
        }
        render2D();
        return;
      }

      if (state.activeTool === 'wall') {
        const snap = snapPoint2D(wPt, drawWallStart);
        if (!drawWallStart) {
          drawWallStart = { x: snap.x, y: snap.y };
        } else {
          if (dist2D(drawWallStart, snap) > 0.2) {
            pushUndo();
            const wt = WALL_TYPES[state.wallType];
            const nw = {
              id: uid('w'),
              x1: drawWallStart.x, y1: drawWallStart.y,
              x2: snap.x, y2: snap.y,
              type: state.wallType,
              thickness: wt.thickness,
              height: wt.heightOverride,
              finishA: 'warm_white',
              finishB: 'alabaster'
            };
            fl.walls.push(nw);
            drawWallStart = { x: snap.x, y: snap.y };
            state.selection = { kind: 'wall', id: nw.id };
            syncAll();
          }
        }
        render2D();
        return;
      }

      if (state.activeTool === 'door' || state.activeTool === 'window') {
        let bestW = null, bestProj = null;
        for (const w of fl.walls) {
          const p = projectPointOnSegment(wPt, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
          if (p.dist < 0.45 && (!bestProj || p.dist < bestProj.dist)) { bestProj = p; bestW = w; }
        }
        if (!bestW) return toast('Click directly on a wall to place opening');
        pushUndo();
        const isDoor = state.activeTool === 'door';
        const op = {
          id: uid('op'),
          wallId: bestW.id,
          kind: isDoor ? 'door' : 'window',
          offset: clamp(bestProj.t, 0.12, 0.88),
          width: isDoor ? 0.95 : 1.50,
          height: isDoor ? 2.10 : 1.35,
          sill: isDoor ? 0 : 0.90,
          swing: 1
        };
        fl.openings.push(op);
        state.selection = { kind: 'opening', id: op.id };
        syncAll();
        toast(`Placed ${isDoor ? 'Door' : 'Window'}`);
        return;
      }

      if (state.activeTool === 'column') {
        pushUndo();
        const snap = snapPoint2D(wPt);
        const col = { id: uid('col'), x: snap.x, y: snap.y, shape: 'square', w: 0.30, d: 0.30 };
        fl.columns.push(col);
        state.selection = { kind: 'column', id: col.id };
        syncAll();
        toast('Placed RCC Column');
        return;
      }

      if (state.activeTool === 'stair') {
        pushUndo();
        const snap = snapPoint2D(wPt);
        const st = { id: uid('st'), x: snap.x, y: snap.y, shape: 'L', width: 1.05, length: 3.0, rot: 0, steps: 17 };
        fl.stairs.push(st);
        state.selection = { kind: 'stair', id: st.id };
        syncAll();
        toast('Placed Parametric Staircase');
        return;
      }

      // Select & Drag
      const hit = hitTest2D(wPt);
      if (hit) {
        if (hit.kind === 'wall_end') {
          pushUndo();
          drag2D = { kind: 'wall_end', id: hit.id, end: hit.end };
        } else {
          state.selection = { kind: hit.kind, id: hit.id };
          if (['furniture', 'column', 'stair'].includes(hit.kind)) {
            pushUndo();
            const arr = hit.kind === 'furniture' ? fl.furniture : hit.kind === 'column' ? fl.columns : fl.stairs;
            const obj = arr.find(x => x.id === hit.id);
            drag2D = { kind: hit.kind, id: hit.id, dx: wPt.x - obj.x, dy: wPt.y - obj.y };
          } else if (hit.kind === 'opening') {
            pushUndo();
            drag2D = { kind: 'opening', id: hit.id };
          }
          syncSelectionTo3D();
          renderInspector();
        }
      } else if (!state.underlay.locked && (state.underlay.img || state.underlay.dxfLines.length)) {
        drag2D = { kind: 'underlay', sx: wPt.x - state.underlay.offsetX, sy: wPt.y - state.underlay.offsetY };
      } else {
        state.selection = null;
        syncSelectionTo3D();
        renderInspector();
      }
      render2D();
    });

    window.addEventListener('mousemove', e => {
      const rect = canvas2D.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        const wPt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        hoverWorld2D = wPt;
        document.getElementById('hud-2d-coords').textContent = `X: ${wPt.x.toFixed(2)}m · Y: ${wPt.y.toFixed(2)}m`;
        if (drawWallStart || state.activeTool === 'calib') render2D();
      }

      if (isPanning2D) {
        cam2D.x = panStart2D.cx - (e.clientX - panStart2D.x) / cam2D.scale;
        cam2D.y = panStart2D.cy - (e.clientY - panStart2D.y) / cam2D.scale;
        render2D();
        return;
      }

      if (!drag2D) return;
      const wPt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const fl = getActiveFloor();

      if (drag2D.kind === 'underlay') {
        state.underlay.offsetX = wPt.x - drag2D.sx;
        state.underlay.offsetY = wPt.y - drag2D.sy;
        render2D();
        return;
      }

      if (drag2D.kind === 'wall_end') {
        const w = fl.walls.find(x => x.id === drag2D.id);
        if (!w) return;
        const other = drag2D.end === 1 ? { x: w.x2, y: w.y2 } : { x: w.x1, y: w.y1 };
        const snap = snapPoint2D(wPt, other);
        if (drag2D.end === 1) { w.x1 = snap.x; w.y1 = snap.y; }
        else { w.x2 = snap.x; w.y2 = snap.y; }
        detectRoomsForFloor(fl);
        render2D();
        return;
      }

      if (drag2D.kind === 'opening') {
        const op = fl.openings.find(x => x.id === drag2D.id);
        const w = op && fl.walls.find(x => x.id === op.wallId);
        if (w) {
          const p = projectPointOnSegment(wPt, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
          op.offset = clamp(p.t, 0.08, 0.92);
          render2D();
        }
        return;
      }

      const arr = drag2D.kind === 'furniture' ? fl.furniture : drag2D.kind === 'column' ? fl.columns : fl.stairs;
      const obj = arr.find(x => x.id === drag2D.id);
      if (obj) {
        obj.x = Math.round((wPt.x - drag2D.dx) * 20) / 20;
        obj.y = Math.round((wPt.y - drag2D.dy) * 20) / 20;
        render2D();
        update3DFurniturePositionLive(obj);
      }
    });

    window.addEventListener('mouseup', () => {
      if (isPanning2D) isPanning2D = false;
      if (drag2D) {
        const needFull3D = ['wall_end', 'opening', 'column', 'stair'].includes(drag2D.kind);
        drag2D = null;
        if (needFull3D) rebuild3D();
        renderInspector();
      }
    });

    canvas2D.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = canvas2D.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      const before = screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      cam2D.scale = clamp(cam2D.scale * factor, 14, 220);
      const after = screenToWorld(sx, sy);
      cam2D.x += before.x - after.x;
      cam2D.y += before.y - after.y;
      document.getElementById('hud-2d-zoom').textContent = `${Math.round((cam2D.scale / 52) * 100)}%`;
      render2D();
    }, { passive: false });

    // Simple ASCII DXF Line / LWPOLYLINE Parser
    function parseDXFLines(text) {
      const lines = text.split(/\r?\n/).map(s => s.trim());
      const segs = [];
      for (let i = 0; i < lines.length - 1; i++) {
        if (lines[i] === '0' && lines[i + 1] === 'LINE') {
          let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
          let j = i + 2;
          while (j < lines.length - 1 && lines[j] !== '0') {
            const code = lines[j], val = parseFloat(lines[j + 1]);
            if (code === '10') x1 = val; else if (code === '20') y1 = -val;
            else if (code === '11') x2 = val; else if (code === '21') y2 = -val;
            j += 2;
          }
          if (Math.hypot(x2 - x1, y2 - y1) > 0.001) segs.push({ x1, y1, x2, y2 });
          i = j - 1;
        }
      }
      // Auto-normalize DXF to center & reasonable meter scale
      if (segs.length) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        segs.forEach(s => {
          minX = Math.min(minX, s.x1, s.x2); maxX = Math.max(maxX, s.x1, s.x2);
          minY = Math.min(minY, s.y1, s.y2); maxY = Math.max(maxY, s.y1, s.y2);
        });
        const span = Math.max(maxX - minX, maxY - minY, 1);
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        const unitScale = span > 150 ? 0.001 : 1; // auto-detect mm vs m
        state.underlay.scale = 1;
        return segs.map(s => ({
          x1: (s.x1 - cx) * unitScale, y1: (s.y1 - cy) * unitScale,
          x2: (s.x2 - cx) * unitScale, y2: (s.y2 - cy) * unitScale
        }));
      }
      return [];
    }

    // =========================================================
    // 9. THREE.JS MULTI-STOREY 3D ENGINE + DOLLHOUSE + GIZMOS
    // =========================================================
    const container3D = document.getElementById('container-3d');
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = state.render.exposure;
    container3D.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmremGen = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGen.fromScene(new RoomEnvironment(), 0.04).texture;

    const perspCam = new THREE.PerspectiveCamera(46, 1, 0.1, 300);
    perspCam.position.set(11.5, 9.5, 12.5);
    const orthoCam = new THREE.OrthographicCamera(-9, 9, 6, -6, 0.1, 200);
    let activeCam = perspCam;

    const orbit = new OrbitControls(perspCam, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.07;
    orbit.maxPolarAngle = Math.PI * 0.495;
    orbit.target.set(0, 1.5, 0);

    const transformCtrl = new TransformControls(perspCam, renderer.domElement);
    transformCtrl.setSize(0.75);
    scene.add(transformCtrl);

    // Dynamic GLSL Sky Dome
    const skyUniforms = {
      uSunDir:   { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
      uTopColor: { value: new THREE.Color(0x1d4ed8) },
      uHorColor: { value: new THREE.Color(0xbae6fd) },
      uBotColor: { value: new THREE.Color(0x1e293b) },
      uNight:    { value: 0.0 }
    };
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: skyUniforms,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 uSunDir;
          uniform vec3 uTopColor;
          uniform vec3 uHorColor;
          uniform vec3 uBotColor;
          uniform float uNight;
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
          void main() {
            float h = vDir.y;
            vec3 col = h >= 0.0
              ? mix(uHorColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.55))
              : mix(uHorColor, uBotColor, clamp(-h * 3.0, 0.0, 1.0));
            float sunAmt = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
            col += vec3(1.0, 0.92, 0.72) * pow(sunAmt, 240.0) * (1.2 - uNight);
            col += vec3(1.0, 0.72, 0.45) * pow(sunAmt, 14.0) * 0.25 * (1.0 - uNight);
            if (uNight > 0.2 && h > 0.08) {
              float st = step(0.9965, hash(floor(vDir * 240.0)));
              col += vec3(st * uNight * 0.9);
            }
            gl_FragColor = vec4(col, 1.0);
          }`
      })
    );
    scene.add(skyDome);

    // Lights
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.65);
    scene.add(hemiLight);
    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.9);
    sunLight.position.set(12, 18, 10);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 16;
    sunLight.shadow.camera.bottom = -16;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    // Site Ground Plane & Subtle Reference Grid
    const siteGround = new THREE.Mesh(
      new THREE.CircleGeometry(65, 64),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, metalness: 0.02 })
    );
    siteGround.rotation.x = -Math.PI / 2;
    siteGround.position.y = -0.02;
    siteGround.receiveShadow = true;
    scene.add(siteGround);

    const gridHelper3D = new THREE.GridHelper(32, 32, 0x334155, 0x1e293b);
    gridHelper3D.position.y = -0.01;
    scene.add(gridHelper3D);

    // Sun-Path Arc & Ground Compass Ring Group
    const sunArcGroup = new THREE.Group();
    sunArcGroup.visible = false;
    scene.add(sunArcGroup);

    // Root Group for All Architecture
    const archRoot = new THREE.Group();
    scene.add(archRoot);

    let wallCutawayEntries = []; // { group, fullGroup, stubGroup, mid, normal, floorIdx }
    let ceilingMeshes = [];
    let furniture3DMap = new Map(); // furnId -> THREE.Group
    let furnitureCollBox = null;

    function clearGroup(grp) {
      while (grp.children.length) {
        const ch = grp.children[0];
        grp.remove(ch);
      }
    }

    // Build Wall Segment Helper (Side A & Side B distinct finishes)
    function makeDualSideWallSegment(segLen, segH, thick, matA, matB, matEdge) {
      const mats = [matEdge, matEdge, matEdge, matEdge, matB, matA];
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, segH, thick), mats);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    // Build Parametric Staircase 3D
    function buildStair3D(st, floorH) {
      const grp = new THREE.Group();
      const steps = clamp(st.steps || 17, 8, 28);
      const riser = floorH / steps;
      const treadMat = getFurnitureMaterial('nat_oak');
      const stringerMat = getFurnitureMaterial('matte_blk');
      const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.35, roughness: 0.08, metalness: 0.1 });
      const w = st.width || 1.05;
      const len = st.length || 3.0;

      if (st.shape === 'straight') {
        const going = len / steps;
        for (let i = 0; i < steps; i++) {
          const y = (i + 1) * riser;
          const z = -len / 2 + (i + 0.5) * going;
          addPart(grp, new THREE.BoxGeometry(w, 0.055, going + 0.03), treadMat, 0, y - 0.025, z);
          addPart(grp, new THREE.BoxGeometry(w - 0.08, riser, 0.04), stringerMat, 0, y - riser / 2, z - going / 2 + 0.02);
        }
        // Glass balustrades on both sides
        [-w / 2 + 0.02, w / 2 - 0.02].forEach(sx => {
          const slopeLen = Math.hypot(len, floorH);
          const ang = Math.atan2(floorH, len);
          addPart(grp, new THREE.BoxGeometry(0.02, 0.92, slopeLen), glassMat, sx, floorH / 2 + 0.45, 0, -ang, 0, 0, false);
          addPart(grp, new THREE.BoxGeometry(0.045, 0.045, slopeLen), treadMat, sx, floorH / 2 + 0.92, 0, -ang, 0, 0);
        });
      } else if (st.shape === 'L') {
        const s1 = Math.floor(steps * 0.58);
        const s2 = steps - s1 - 1;
        const run1 = len * 0.65 - w;
        const run2 = len * 0.55 - w / 2;
        const g1 = Math.max(0.22, run1 / s1);
        const g2 = Math.max(0.22, run2 / Math.max(1, s2));
        // Flight 1 (going -Z)
        for (let i = 0; i < s1; i++) {
          const y = (i + 1) * riser;
          const z = (len * 0.65) / 2 - (i + 0.5) * g1;
          addPart(grp, new THREE.BoxGeometry(w, 0.055, g1 + 0.03), treadMat, 0, y - 0.025, z);
        }
        // Corner Landing
        const landY = (s1 + 1) * riser;
        const landZ = -(len * 0.65) / 2 + w / 2;
        addPart(grp, new THREE.BoxGeometry(w, 0.10, w), treadMat, 0, landY - 0.05, landZ);
        // Flight 2 (turning +X)
        for (let i = 0; i < s2; i++) {
          const y = (s1 + 2 + i) * riser;
          const x = w / 2 + (i + 0.5) * g2;
          addPart(grp, new THREE.BoxGeometry(g2 + 0.03, 0.055, w), treadMat, x, y - 0.025, landZ);
        }
        // Simple glass guard along landing
        addPart(grp, new THREE.BoxGeometry(w, 0.95, 0.025), glassMat, 0, landY + 0.48, landZ - w / 2, 0, 0, 0, false);
      } else { // U-Shaped
        const sHalf = Math.floor((steps - 1) / 2);
        const run = Math.max(1.2, len - w);
        const g = run / sHalf;
        const gap = 0.14;
        for (let i = 0; i < sHalf; i++) {
          const y = (i + 1) * riser;
          const z = len / 2 - (i + 0.5) * g;
          addPart(grp, new THREE.BoxGeometry(w, 0.055, g + 0.02), treadMat, -(w + gap) / 2, y - 0.025, z);
        }
        const landY = (sHalf + 1) * riser;
        addPart(grp, new THREE.BoxGeometry(w * 2 + gap, 0.10, w), treadMat, 0, landY - 0.05, -len / 2 + w / 2);
        for (let i = 0; i < steps - sHalf - 1; i++) {
          const y = (sHalf + 2 + i) * riser;
          const z = -len / 2 + w + (i + 0.5) * g;
          addPart(grp, new THREE.BoxGeometry(w, 0.055, g + 0.02), treadMat, (w + gap) / 2, y - 0.025, z);
        }
      }
      return grp;
    }

    function rebuild3D() {
      clearGroup(archRoot);
      wallCutawayEntries = [];
      ceilingMeshes = [];
      furniture3DMap.clear();
      transformCtrl.detach();

      const slabMat = state.render.preset === 'clay'
        ? new THREE.MeshStandardMaterial({ color: 0xdbe0e6, roughness: 0.85 })
        : new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
      const frameMat = getFurnitureMaterial('matte_blk');
      const doorLeafMat = getFurnitureMaterial('nat_oak');
      const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.1 });
      const edgeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });

      state.floors.forEach((fl, fIdx) => {
        if (!state.showAllFloors3D && fIdx !== state.activeFloorIdx) return;

        const baseY = getFloorElevation(fIdx);
        const flGrp = new THREE.Group();
        flGrp.position.y = baseY;
        archRoot.add(flGrp);

        // Compute stairwell cutout rectangles from floor directly below
        const lowerStairs = fIdx > 0 ? state.floors[fIdx - 1].stairs : [];
        const stairHoles = lowerStairs.map(st => {
          const hw = (st.shape === 'U' ? st.width * 1.15 : st.width * 0.65);
          const hl = st.length * 0.55;
          return { minX: st.x - hw, maxX: st.x + hw, minY: st.y - hl, maxY: st.y + hl };
        });

        // 1. Per-Room Slabs & World-Space UV Floor Finishes (with Stairwell Cutouts!)
        for (const rm of fl.rooms) {
          if (rm.pts.length < 3) continue;
          const shape = new THREE.Shape();
          rm.pts.forEach((p, idx) => {
            if (idx === 0) shape.moveTo(p.x, -p.y);
            else shape.lineTo(p.x, -p.y);
          });
          shape.closePath();

          // Punch stairwell holes if inside this room
          for (const h of stairHoles) {
            if (pointInPoly({ x: (h.minX + h.maxX) / 2, y: (h.minY + h.maxY) / 2 }, rm.pts)) {
              const hole = new THREE.Path();
              hole.moveTo(h.minX, -h.minY);
              hole.lineTo(h.maxX, -h.minY);
              hole.lineTo(h.maxX, -h.maxY);
              hole.lineTo(h.minX, -h.maxY);
              hole.closePath();
              shape.holes.push(hole);
            }
          }

          // Structural concrete slab below FFL
          const slabGeom = new THREE.ExtrudeGeometry(shape, { depth: fl.slabThickness || 0.16, bevelEnabled: false });
          slabGeom.rotateX(-Math.PI / 2);
          const slabMesh = new THREE.Mesh(slabGeom, slabMat);
          slabMesh.position.y = -(fl.slabThickness || 0.16);
          slabMesh.receiveShadow = true;
          slabMesh.castShadow = true;
          flGrp.add(slabMesh);

          // Finished top flooring surface
          const finGeom = new THREE.ShapeGeometry(shape);
          finGeom.rotateX(-Math.PI / 2);
          const finMesh = new THREE.Mesh(finGeom, getFloorMaterial(rm.floorMat));
          finMesh.position.y = 0.002;
          finMesh.receiveShadow = true;
          flGrp.add(finMesh);

          // Smart False Ceiling + Warm LED Cove
          if (fl.ceilingType !== 'none') {
            const ceilGrp = new THREE.Group();
            const ceilGeom = new THREE.ShapeGeometry(shape);
            ceilGeom.rotateX(Math.PI / 2);
            const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
            const ceilMesh = new THREE.Mesh(ceilGeom, ceilMat);
            ceilMesh.position.y = fl.height - 0.02;
            ceilGrp.add(ceilMesh);

            if (fl.ceilingType === 'cove' && rm.area > 5) {
              // Inset drop tray + warm glowing cove rim
              const c = rm.centroid;
              const dropShape = new THREE.Shape();
              rm.pts.forEach((p, idx) => {
                const ix = c.x + (p.x - c.x) * 0.78;
                const iy = c.y + (p.y - c.y) * 0.78;
                if (idx === 0) dropShape.moveTo(ix, -iy); else dropShape.lineTo(ix, -iy);
              });
              dropShape.closePath();
              const dropGeom = new THREE.ExtrudeGeometry(dropShape, { depth: 0.10, bevelEnabled: false });
              dropGeom.rotateX(-Math.PI / 2);
              const dropMesh = new THREE.Mesh(dropGeom, ceilMat);
              dropMesh.position.y = fl.height - 0.14;
              ceilGrp.add(dropMesh);

              const coveGlow = new THREE.Mesh(
                new THREE.ExtrudeGeometry(dropShape, { depth: 0.025, bevelEnabled: false }),
                new THREE.MeshStandardMaterial({ color: 0xffedd5, emissive: 0xffb86c, emissiveIntensity: 1.4 })
              );
              coveGlow.geometry.rotateX(-Math.PI / 2);
              coveGlow.position.y = fl.height - 0.05;
              coveGlow.userData.isCoveLight = true;
              ceilGrp.add(coveGlow);
            }
            flGrp.add(ceilGrp);
            ceilingMeshes.push({ mesh: ceilGrp, floorIdx: fIdx });
          }
        }

        // 2. Walls (Segmented around Doors/Windows + Baseboards + Cutaway Stub)
        for (const w of fl.walls) {
          const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
          const len = Math.hypot(dx, dy);
          if (len < 0.05) continue;
          const ang = Math.atan2(dy, dx);
          const wallH = w.height || fl.height;
          const thick = w.thickness || 0.2;
          const matA = getWallMaterial(w.finishA || 'warm_white');
          const matB = getWallMaterial(w.finishB || 'alabaster');

          const wallWrap = new THREE.Group();
          wallWrap.position.set(w.x1, 0, w.y1);
          wallWrap.rotation.y = -ang;
          flGrp.add(wallWrap);

          const fullGrp = new THREE.Group();
          const stubGrp = new THREE.Group();
          wallWrap.add(fullGrp, stubGrp);

          // Low cutaway stub (0.38m)
          const stub = makeDualSideWallSegment(len + thick * 0.5, 0.38, thick, matA, matB, edgeMat);
          stub.position.set(len / 2, 0.19, 0);
          stubGrp.add(stub);
          stubGrp.visible = false;

          // Collect sorted openings along this wall
          const ops = fl.openings
            .filter(o => o.wallId === w.id)
            .map(o => ({
              ...o,
              start: clamp(o.offset * len - o.width / 2, 0.06, len - 0.06),
              end:   clamp(o.offset * len + o.width / 2, 0.06, len - 0.06)
            }))
            .filter(o => o.end - o.start > 0.15)
            .sort((a, b) => a.start - b.start);

          let cursor = -thick * 0.25; // slight overlap for clean corner mitering
          const endX = len + thick * 0.25;

          for (const op of ops) {
            if (op.start > cursor + 0.02) {
              const sw = op.start - cursor;
              const seg = makeDualSideWallSegment(sw, wallH, thick, matA, matB, edgeMat);
              seg.position.set(cursor + sw / 2, wallH / 2, 0);
              fullGrp.add(seg);
              // Baseboard
              const bb = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.09, thick + 0.014), edgeMat);
              bb.position.set(cursor + sw / 2, 0.045, 0);
              fullGrp.add(bb);
            }

            const opW = op.end - op.start;
            const opCx = (op.start + op.end) / 2;
            const sillH = op.kind === 'window' ? clamp(op.sill || 0.85, 0.1, wallH - 0.5) : 0;
            const topY = clamp(sillH + op.height, sillH + 0.4, wallH - 0.1);

            // Below sill (for windows)
            if (sillH > 0.02) {
              const lowSeg = makeDualSideWallSegment(opW, sillH, thick, matA, matB, edgeMat);
              lowSeg.position.set(opCx, sillH / 2, 0);
              fullGrp.add(lowSeg);
            }
            // Lintel above opening
            if (wallH - topY > 0.02) {
              const headH = wallH - topY;
              const headSeg = makeDualSideWallSegment(opW, headH, thick, matA, matB, edgeMat);
              headSeg.position.set(opCx, topY + headH / 2, 0);
              fullGrp.add(headSeg);
            }

            // 3D Door / Window Frame + Glazing / Leaf
            const opH = topY - sillH;
            const frameD = thick + 0.03;
            addPart(fullGrp, new THREE.BoxGeometry(0.05, opH, frameD), frameMat, op.start + 0.025, sillH + opH / 2, 0);
            addPart(fullGrp, new THREE.BoxGeometry(0.05, opH, frameD), frameMat, op.end - 0.025, sillH + opH / 2, 0);
            addPart(fullGrp, new THREE.BoxGeometry(opW, 0.05, frameD), frameMat, opCx, topY - 0.025, 0);

            if (op.kind === 'window') {
              addPart(fullGrp, new THREE.BoxGeometry(opW, 0.05, frameD + 0.04), frameMat, opCx, sillH + 0.025, 0);
              addPart(fullGrp, new THREE.BoxGeometry(opW - 0.08, opH - 0.08, 0.02), glassMat, opCx, sillH + opH / 2, 0, 0, 0, 0, false);
              if (opW > 1.2) {
                addPart(fullGrp, new THREE.BoxGeometry(0.035, opH - 0.08, 0.05), frameMat, opCx, sillH + opH / 2, 0);
              }
            } else {
              // Partially ajar wooden door leaf + brass handle
              const leafPivot = new THREE.Group();
              leafPivot.position.set(op.start + 0.05, 0, 0);
              leafPivot.rotation.y = (op.swing || 1) * 0.42;
              const leafW = opW - 0.10;
              addPart(leafPivot, new THREE.BoxGeometry(leafW, opH - 0.04, 0.045), doorLeafMat, leafW / 2, (opH - 0.04) / 2, 0);
              addPart(leafPivot, new THREE.BoxGeometry(0.11, 0.025, 0.09), getFurnitureMaterial('brass'), leafW - 0.12, 1.0, 0);
              fullGrp.add(leafPivot);
            }
            cursor = op.end;
          }

          if (endX > cursor + 0.02) {
            const sw = endX - cursor;
            const seg = makeDualSideWallSegment(sw, wallH, thick, matA, matB, edgeMat);
            seg.position.set(cursor + sw / 2, wallH / 2, 0);
            fullGrp.add(seg);
            const bb = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.09, thick + 0.014), edgeMat);
            bb.position.set(cursor + sw / 2, 0.045, 0);
            fullGrp.add(bb);
          }

          // Track for Dollhouse Auto-Cutaway
          const mid = new THREE.Vector3((w.x1 + w.x2) / 2, baseY + wallH * 0.5, (w.y1 + w.y2) / 2);
          const normal = new THREE.Vector3(-dy / len, 0, dx / len);
          wallCutawayEntries.push({ fullGroup: fullGrp, stubGroup: stubGrp, mid, normal, floorIdx: fIdx, isExterior: w.type === 'exterior' });
        }

        // 3. Structural RCC Columns
        const colMat = state.render.preset === 'clay'
          ? new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 })
          : getWallMaterial('concrete');
        for (const col of fl.columns) {
          const geom = col.shape === 'circle'
            ? new THREE.CylinderGeometry(col.w / 2, col.w / 2, fl.height, 24)
            : new THREE.BoxGeometry(col.w, fl.height, col.d);
          const m = new THREE.Mesh(geom, colMat);
          m.position.set(col.x, fl.height / 2, col.y);
          m.castShadow = true;
          m.receiveShadow = true;
          flGrp.add(m);
        }

        // 4. Parametric Staircases
        for (const st of fl.stairs) {
          const stMesh = buildStair3D(st, fl.height);
          stMesh.position.set(st.x, 0, st.y);
          stMesh.rotation.y = -(st.rot || 0);
          flGrp.add(stMesh);
        }

        // 5. High-Resolution 3D Furniture
        for (const f of fl.furniture) {
          const fMesh = buildFurnitureMesh(f);
          fMesh.position.set(f.x, f.z || 0, f.y);
          fMesh.rotation.y = -(f.rot || 0);
          fMesh.userData = { furnitureId: f.id, floorIdx: fIdx };
          flGrp.add(fMesh);
          furniture3DMap.set(f.id, fMesh);
        }
      });

      // Roof Parapet on Top Floor when showing all floors
      if (state.showAllFloors3D && state.floors.length) {
        const topFl = state.floors[state.floors.length - 1];
        const roofY = getFloorElevation(state.floors.length);
        const roofGrp = new THREE.Group();
        roofGrp.position.y = roofY;
        const parapetMat = getWallMaterial('concrete');
        for (const w of topFl.walls.filter(x => x.type === 'exterior')) {
          const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
          const ang = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
          const pm = new THREE.Mesh(new THREE.BoxGeometry(len + 0.24, 0.85, 0.22), parapetMat);
          pm.position.set((w.x1 + w.x2) / 2, 0.425, (w.y1 + w.y2) / 2);
          pm.rotation.y = -ang;
          pm.castShadow = true;
          roofGrp.add(pm);
        }
        ceilingMeshes.push({ mesh: roofGrp, floorIdx: state.floors.length });
        archRoot.add(roofGrp);
      }

      syncSelectionTo3D();
      if (typeof updateSolarAndLighting === 'function') updateSolarAndLighting();
      updateDollhouseCutaway();
    }

    function update3DFurniturePositionLive(fObj) {
      const m = furniture3DMap.get(fObj.id);
      if (m) {
        m.position.set(fObj.x, fObj.z || 0, fObj.y);
        m.rotation.y = -(fObj.rot || 0);
      }
    }

    // Auto-Cutaway ("Dollhouse") Wall Updater
    function updateDollhouseCutaway() {
      const camPos = activeCam.position;
      const center = new THREE.Vector3(0, 1.5, 0);
      const isOrthoElev = state.cameraMode !== 'persp' && state.cameraMode !== 'top';
      const hideCeils = !state.walk.active && (state.cutawayMode !== 'full' || state.cameraMode === 'top');

      for (const c of ceilingMeshes) {
        c.mesh.visible = isOrthoElev ? true : !hideCeils;
      }

      for (const entry of wallCutawayEntries) {
        if (state.walk.active || state.cutawayMode === 'full' || isOrthoElev) {
          entry.fullGroup.visible = true;
          entry.stubGroup.visible = false;
        } else if (state.cutawayMode === 'low') {
          entry.fullGroup.visible = false;
          entry.stubGroup.visible = true;
        } else {
          // Dollhouse: cut walls situated between camera and building center
          const toCam = new THREE.Vector3().subVectors(camPos, center).setY(0).normalize();
          const wallVec = new THREE.Vector3().subVectors(entry.mid, center).setY(0);
          const facingCam = wallVec.dot(toCam) > 1.35;
          entry.fullGroup.visible = !facingCam;
          entry.stubGroup.visible = facingCam;
        }
      }
    }

    // =========================================================
    // 10. 3D CLICK-TO-SELECT, TRANSFORM GIZMO, WALL-SNAP & STACK
    // =========================================================
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    renderer.domElement.addEventListener('pointerdown', e => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    renderer.domElement.addEventListener('pointerup', e => {
      if (state.walk.active || transformCtrl.dragging) return;
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, activeCam);

      const targets = Array.from(furniture3DMap.values());
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length) {
        let obj = hits[0].object;
        while (obj && !obj.userData?.furnitureId) obj = obj.parent;
        if (obj?.userData?.furnitureId) {
          state.activeFloorIdx = obj.userData.floorIdx;
          state.selection = { kind: 'furniture', id: obj.userData.furnitureId };
          syncSelectionTo3D();
          renderFloorTabs();
          render2D();
          renderInspector();
          return;
        }
      }
    });

    function syncSelectionTo3D() {
      const bar = document.getElementById('gizmo-bar');
      if (state.selection?.kind === 'furniture' && !state.walk.active && state.cameraMode === 'persp') {
        const mesh = furniture3DMap.get(state.selection.id);
        if (mesh) {
          transformCtrl.attach(mesh);
          transformCtrl.setMode(state.gizmo.mode);
          transformCtrl.showY = state.gizmo.mode === 'rotate' || state.gizmo.freeY;
          transformCtrl.showX = state.gizmo.mode === 'translate';
          transformCtrl.showZ = state.gizmo.mode === 'translate';
          bar.classList.remove('hidden');
          return;
        }
      }
      transformCtrl.detach();
      bar.classList.add('hidden');
    }

    transformCtrl.addEventListener('dragging-changed', e => {
      orbit.enabled = !e.value;
      if (e.value) pushUndo();
      else {
        if (furnitureCollBox) { scene.remove(furnitureCollBox); furnitureCollBox = null; }
        renderInspector();
      }
    });

    transformCtrl.addEventListener('objectChange', () => {
      const mesh = transformCtrl.object;
      if (!mesh || !mesh.userData?.furnitureId) return;
      const fl = state.floors[mesh.userData.floorIdx];
      const f = fl?.furniture.find(x => x.id === mesh.userData.furnitureId);
      if (!f) return;

      const cat = CATALOG.find(c => c.id === f.type);
      let nx = mesh.position.x, nz = mesh.position.z, ny = state.gizmo.freeY ? Math.max(0, mesh.position.y) : 0;
      let statusTxt = 'Free';

      // Wall-Snap Magnet
      if (state.gizmo.wallSnap && state.gizmo.mode === 'translate') {
        for (const w of fl.walls) {
          const p = projectPointOnSegment({ x: nx, y: nz }, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
          const targetDist = (w.thickness || 0.2) * 0.5 + f.d * 0.5 + 0.02;
          if (Math.abs(p.dist - targetDist) < 0.22 && p.t > 0.05 && p.t < 0.95) {
            const vx = nx - p.x, vz = nz - p.y;
            const vd = Math.hypot(vx, vz) || 1;
            nx = p.x + (vx / vd) * targetDist;
            nz = p.y + (vz / vd) * targetDist;
            statusTxt = 'Wall Snapped';
            break;
          }
        }
      }

      // Auto-Stack Small Items onto Support Surfaces (Desks, Nightstands, Tables, Islands)
      if (state.gizmo.autoStack && cat?.stackable && !state.gizmo.freeY) {
        for (const other of fl.furniture) {
          if (other.id === f.id) continue;
          const oCat = CATALOG.find(c => c.id === other.type);
          if (!oCat?.supportTop) continue;
          if (Math.abs(nx - other.x) <= other.w * 0.52 && Math.abs(nz - other.y) <= other.d * 0.52) {
            ny = (other.z || 0) + (other.type === 'desk_exec' ? 0.77 : other.h);
            statusTxt = `Stacked on ${oCat.name}`;
            break;
          }
        }
      }

      mesh.position.set(nx, ny, nz);
      f.x = nx; f.y = nz; f.z = ny;
      f.rot = -mesh.rotation.y;

      // Live Collision Highlight Feedback
      let colliding = false;
      for (const other of fl.furniture) {
        if (other.id === f.id || other.type === 'rug_geo' || f.type === 'rug_geo') continue;
        const overlapX = Math.abs(f.x - other.x) < (f.w + other.w) * 0.44;
        const overlapZ = Math.abs(f.y - other.y) < (f.d + other.d) * 0.44;
        const overlapY = Math.abs((f.z + f.h / 2) - ((other.z || 0) + other.h / 2)) < (f.h + other.h) * 0.45;
        if (overlapX && overlapZ && overlapY) { colliding = true; break; }
      }
      if (furnitureCollBox) scene.remove(furnitureCollBox);
      furnitureCollBox = new THREE.BoxHelper(mesh, colliding ? 0xef4444 : 0x22c55e);
      scene.add(furnitureCollBox);
      const stEl = document.getElementById('gz-status');
      stEl.textContent = colliding ? 'Overlap!' : statusTxt;
      stEl.className = `text-[10px] font-mono pl-1 ${colliding ? 'text-red-400' : 'text-emerald-400'}`;
      render2D();
    });

    // =========================================================
    // 11. ORTHOGRAPHIC ELEVATIONS & PROJECTED DATUM LINES
    // =========================================================
    function setCameraMode(mode) {
      state.cameraMode = mode;
      ['persp', 'front', 'rear', 'left', 'right', 'top'].forEach(m => {
        document.getElementById(`btn-cam-${m}`)?.classList.toggle('active', m === mode);
      });
      const bpBtn = document.getElementById('btn-ortho-blueprint');
      const datumEl = document.getElementById('datum-overlay');

      if (mode === 'persp') {
        activeCam = perspCam;
        orbit.object = perspCam;
        orbit.enableRotate = true;
        bpBtn.classList.add('hidden');
        datumEl.classList.add('hidden');
        state.orthoBlueprint = false;
        applyOrthoBlueprintStyle(false);
      } else {
        activeCam = orthoCam;
        orbit.object = orthoCam;
        const totalH = getFloorElevation(state.floors.length);
        const midY = totalH * 0.5;
        const aspect = (container3D.clientWidth || 800) / Math.max(1, container3D.clientHeight || 600);
        const frustum = 9.5;
        orthoCam.left = -frustum * aspect;
        orthoCam.right = frustum * aspect;
        orthoCam.top = frustum;
        orthoCam.bottom = -frustum;
        orthoCam.zoom = 1.15;
        orthoCam.updateProjectionMatrix();

        orbit.target.set(0, mode === 'top' ? 0 : midY, 0);
        if (mode === 'front') orthoCam.position.set(0, midY, 24);
        if (mode === 'rear')  orthoCam.position.set(0, midY, -24);
        if (mode === 'left')  orthoCam.position.set(-24, midY, 0);
        if (mode === 'right') orthoCam.position.set(24, midY, 0);
        if (mode === 'top')   orthoCam.position.set(0, 30, 0.01);
        orthoCam.lookAt(orbit.target);
        orbit.enableRotate = false;
        bpBtn.classList.remove('hidden');
        datumEl.classList.toggle('hidden', mode === 'top');
      }
      orbit.update();
      syncSelectionTo3D();
      updateDollhouseCutaway();
      updateDatumLines();
    }

    function applyOrthoBlueprintStyle(on) {
      state.orthoBlueprint = on;
      document.getElementById('btn-ortho-blueprint').classList.toggle('active', on);
      skyDome.visible = !on;
      scene.background = on ? new THREE.Color(0x0c2447) : null;
      archRoot.traverse(n => {
        if (n.isMesh && n.material) {
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          mats.forEach(m => { if ('wireframe' in m) m.wireframe = on; });
        }
      });
    }

    function updateDatumLines() {
      const el = document.getElementById('datum-overlay');
      if (state.cameraMode === 'persp' || state.cameraMode === 'top' || state.walk.active) {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      const h = container3D.clientHeight || 600;
      const levels = [{ label: 'GL ±0.00m', y: 0 }];
      state.floors.forEach((f, idx) => {
        const y = getFloorElevation(idx + 1);
        levels.push({ label: idx === state.floors.length - 1 ? `ROOF +${y.toFixed(2)}m` : `FFL ${idx + 1} +${y.toFixed(2)}m`, y });
      });
      const parapetY = getFloorElevation(state.floors.length) + 0.85;
      levels.push({ label: `PARAPET +${parapetY.toFixed(2)}m`, y: parapetY });

      el.innerHTML = levels.map(lv => {
        const v = new THREE.Vector3(0, lv.y, 0).project(orthoCam);
        const py = (-v.y * 0.5 + 0.5) * h;
        if (py < 24 || py > h - 20) return '';
        return `
          <div style="position:absolute;left:0;right:0;top:${py}px;border-top:1px dashed rgba(56,189,248,0.65);display:flex;justify-content:flex-end;padding-right:10px;">
            <span style="transform:translateY(-100%);background:rgba(15,23,42,0.88);color:#38bdf8;font:700 10px monospace;padding:1px 6px;border-radius:3px;border:1px solid rgba(56,189,248,0.4);">${lv.label}</span>
          </div>`;
      }).join('');
    }
    // === END OF PART 3 ===
// === START OF PART 4 ===

    // =========================================================
    // 12. FIRST-PERSON WALKTHROUGH ENGINE (WASD + COLLISION + STAIRS)
    // =========================================================
    let walkLookDragging = false, walkLastMouse = { x: 0, y: 0 }, walkBobPhase = 0;

    function toggleWalkthrough(forceState = null) {
      const next = forceState !== null ? forceState : !state.walk.active;
      state.walk.active = next;
      document.getElementById('btn-walk-toggle').classList.toggle('active', next);
      document.getElementById('walk-hud').classList.toggle('hidden', !next);

      if (next) {
        if (state.viewMode === '2d') setViewMode('split');
        if (state.cameraMode !== 'persp') setCameraMode('persp');
        orbit.enabled = false;
        transformCtrl.detach();
        document.getElementById('gizmo-bar').classList.add('hidden');

        // Spawn inside first detected room on active floor (or origin)
        const fl = getActiveFloor();
        const baseY = getFloorElevation(state.activeFloorIdx);
        const startPt = fl.rooms[0]?.centroid || { x: 0, y: 1.5 };
        state.walk.floorIdx = state.activeFloorIdx;
        state.walk.pos.set(startPt.x, baseY + state.walk.eyeHeight, startPt.y);
        state.walk.yaw = 0;
        state.walk.pitch = 0;
        updateWalkTeleports();
        updateDollhouseCutaway();
        toast('Walkthrough Active — WASD to move, drag or double-click 3D to look');
      } else {
        if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
        orbit.enabled = true;
        perspCam.position.set(11.5, 9.5, 12.5);
        orbit.target.set(0, 1.5, 0);
        orbit.update();
        updateDollhouseCutaway();
        syncSelectionTo3D();
      }
    }

    function updateWalkTeleports() {
      const wrap = document.getElementById('walk-teleports');
      const btns = [];
      state.floors.forEach((fl, fi) => {
        fl.rooms.forEach(rm => {
          btns.push({ label: `${fl.name.split(':')[0]}·${rm.name.slice(0, 9)}`, x: rm.centroid.x, z: rm.centroid.y, fi });
        });
      });
      wrap.innerHTML = btns.slice(0, 5).map((b, i) =>
        `<button data-tp="${i}" class="pill-btn">${b.label}</button>`
      ).join('');
      wrap.querySelectorAll('[data-tp]').forEach(btn => {
        btn.onclick = () => {
          const b = btns[parseInt(btn.dataset.tp, 10)];
          state.walk.floorIdx = b.fi;
          state.walk.pos.set(b.x, getFloorElevation(b.fi) + state.walk.eyeHeight, b.z);
        };
      });
    }

    function checkWalkCollision(nx, nz, floorIdx) {
      const fl = state.floors[floorIdx];
      if (!fl) return false;
      const radius = 0.28;

      // Walls (with automatic passable gaps carved at Door openings)
      for (const w of fl.walls) {
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        if (len < 0.05) continue;
        const proj = projectPointOnSegment({ x: nx, y: nz }, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
        if (proj.dist < (w.thickness || 0.2) * 0.5 + radius) {
          const posAlong = proj.t * len;
          const inDoorGap = fl.openings.some(op =>
            op.wallId === w.id && op.kind === 'door' &&
            Math.abs(posAlong - op.offset * len) < (op.width * 0.48)
          );
          if (!inDoorGap) return true;
        }
      }
      // Structural Columns
      for (const c of fl.columns) {
        if (Math.hypot(nx - c.x, nz - c.y) < Math.max(c.w, c.d) * 0.5 + radius) return true;
      }
      return false;
    }

    function stepWalkthrough(dt) {
      if (!state.walk.active) return;
      const keys = state.walk.keys;
      const speed = (keys['ShiftLeft'] || keys['ShiftRight'] ? 4.8 : 2.6) * dt;
      const fwd = new THREE.Vector3(-Math.sin(state.walk.yaw), 0, -Math.cos(state.walk.yaw));
      const right = new THREE.Vector3(Math.cos(state.walk.yaw), 0, -Math.sin(state.walk.yaw));
      const move = new THREE.Vector3();

      if (keys['KeyW'] || keys['ArrowUp'])    move.add(fwd);
      if (keys['KeyS'] || keys['ArrowDown'])  move.sub(fwd);
      if (keys['KeyD'] || keys['ArrowRight']) move.add(right);
      if (keys['KeyA'] || keys['ArrowLeft'])  move.sub(right);

      let moved = false;
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed);
        const cx = state.walk.pos.x, cz = state.walk.pos.z;
        // Independent X/Z sliding along walls
        if (!checkWalkCollision(cx + move.x, cz, state.walk.floorIdx)) { state.walk.pos.x += move.x; moved = true; }
        if (!checkWalkCollision(state.walk.pos.x, cz + move.z, state.walk.floorIdx)) { state.walk.pos.z += move.z; moved = true; }
      }

      // Stair Climbing & Floor Level Transition
      let targetFloorY = getFloorElevation(state.walk.floorIdx);
      const curFl = state.floors[state.walk.floorIdx];
      if (curFl && state.walk.floorIdx < state.floors.length - 1) {
        for (const st of curFl.stairs) {
          const dx = state.walk.pos.x - st.x, dz = state.walk.pos.z - st.y;
          const c = Math.cos(-(st.rot || 0)), s = Math.sin(-(st.rot || 0));
          const lx = dx * c - dz * s, lz = dx * s + dz * c;
          if (Math.abs(lx) < st.width * 1.1 && Math.abs(lz) < st.length * 0.6) {
            const prog = clamp(0.5 - lz / Math.max(1, st.length), 0, 1);
            targetFloorY = getFloorElevation(state.walk.floorIdx) + prog * curFl.height;
            if (prog > 0.94) state.walk.floorIdx++;
          }
        }
      } else if (state.walk.floorIdx > 0) {
        const lowerFl = state.floors[state.walk.floorIdx - 1];
        for (const st of lowerFl.stairs) {
          const dx = state.walk.pos.x - st.x, dz = state.walk.pos.z - st.y;
          const c = Math.cos(-(st.rot || 0)), s = Math.sin(-(st.rot || 0));
          const lx = dx * c - dz * s, lz = dx * s + dz * c;
          if (Math.abs(lx) < st.width * 1.1 && Math.abs(lz) < st.length * 0.6) {
            const prog = clamp(0.5 - lz / Math.max(1, st.length), 0, 1);
            targetFloorY = getFloorElevation(state.walk.floorIdx - 1) + prog * lowerFl.height;
            if (prog < 0.08) state.walk.floorIdx--;
          }
        }
      }

      const bob = (moved && state.walk.headBob) ? Math.sin(walkBobPhase += dt * 11) * 0.032 : 0;
      const desiredY = targetFloorY + state.walk.eyeHeight + bob;
      state.walk.pos.y += (desiredY - state.walk.pos.y) * Math.min(1, dt * 10);

      perspCam.position.copy(state.walk.pos);
      const euler = new THREE.Euler(state.walk.pitch, state.walk.yaw, 0, 'YXZ');
      perspCam.quaternion.setFromEuler(euler);

      // Update Room Label HUD
      const flNow = state.floors[state.walk.floorIdx];
      const rmNow = flNow?.rooms.find(r => pointInPoly({ x: state.walk.pos.x, y: state.walk.pos.z }, r.pts));
      document.getElementById('walk-room-label').textContent = `${flNow?.name || 'Floor'} · ${rmNow ? rmNow.name : 'Exterior'}`;
    }

    renderer.domElement.addEventListener('dblclick', () => {
      if (state.walk.active && renderer.domElement.requestPointerLock) renderer.domElement.requestPointerLock();
    });
    renderer.domElement.addEventListener('mousedown', e => {
      if (state.walk.active) { walkLookDragging = true; walkLastMouse = { x: e.clientX, y: e.clientY }; }
    });
    window.addEventListener('mouseup', () => { walkLookDragging = false; });
    window.addEventListener('mousemove', e => {
      if (!state.walk.active) return;
      if (document.pointerLockElement === renderer.domElement) {
        state.walk.yaw -= e.movementX * 0.0025;
        state.walk.pitch = clamp(state.walk.pitch - e.movementY * 0.0025, -1.2, 1.2);
      } else if (walkLookDragging) {
        state.walk.yaw -= (e.clientX - walkLastMouse.x) * 0.004;
        state.walk.pitch = clamp(state.walk.pitch - (e.clientY - walkLastMouse.y) * 0.004, -1.2, 1.2);
        walkLastMouse = { x: e.clientX, y: e.clientY };
      }
    });

    // =========================================================
    // 13. REAL SOLAR POSITION ENGINE, NORTH COMPASS & SKY DOME
    // =========================================================
    function computeSolarAngles(latDeg, dayOfYear, hour) {
      const lat = (latDeg * Math.PI) / 180;
      const decl = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
      const ha = ((hour - 12) * 15 * Math.PI) / 180;
      const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
      const alt = Math.asin(clamp(sinAlt, -1, 1));
      const cosAz = (Math.sin(decl) - Math.sin(alt) * Math.sin(lat)) / (Math.cos(alt) * Math.cos(lat) || 1e-6);
      let az = Math.acos(clamp(cosAz, -1, 1));
      if (ha > 0) az = 2 * Math.PI - az;
      return { alt, az };
    }

    function rebuildSunPathArc() {
      clearGroup(sunArcGroup);
      const radius = 14;
      // Ground Compass Ring
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - 0.14, radius, 64),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      sunArcGroup.add(ring);

      // North marker spike
      const nRad = (state.sun.northAngle * Math.PI) / 180;
      const nPin = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 12), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      nPin.position.set(Math.sin(nRad) * radius, 0.6, -Math.cos(nRad) * radius);
      sunArcGroup.add(nPin);

      // Daylight Solar Arc Curve
      const pts = [];
      for (let h = 5.5; h <= 19.5; h += 0.25) {
        const { alt, az } = computeSolarAngles(state.sun.lat, state.sun.dayOfYear, h);
        if (alt > -0.02) {
          const rotAz = az + nRad;
          pts.push(new THREE.Vector3(
            Math.sin(rotAz) * Math.cos(alt) * radius,
            Math.max(0.1, Math.sin(alt) * radius),
            -Math.cos(rotAz) * Math.cos(alt) * radius
          ));
        }
      }
      if (pts.length > 2) {
        const geom = new THREE.BufferGeometry().setFromPoints(pts);
        sunArcGroup.add(new THREE.Line(geom, new THREE.LineBasicMaterial({ color: 0xfbbf24 })));
      }
    }

    function updateSolarAndLighting() {
      const { lat, dayOfYear, hour, northAngle } = state.sun;
      const { alt, az } = computeSolarAngles(lat, dayOfYear, hour);
      const rotAz = az + (northAngle * Math.PI) / 180;

      const sx = Math.sin(rotAz) * Math.cos(alt);
      const sy = Math.sin(alt);
      const sz = -Math.cos(rotAz) * Math.cos(alt);
      const sunDir = new THREE.Vector3(sx, sy, sz).normalize();

      sunLight.position.copy(sunDir).multiplyScalar(28);
      skyUniforms.uSunDir.value.copy(sunDir);

      const altDeg = (alt * 180) / Math.PI;
      const azDeg = ((az * 180) / Math.PI + 360) % 360;
      const hh = Math.floor(hour);
      const mm = String(Math.round((hour - hh) * 60)).padStart(2, '0');
      document.getElementById('sun-time-val').textContent = `${String(hh).padStart(2, '0')}:${mm}`;
      document.getElementById('sun-info-readout').textContent = `Altitude: ${altDeg.toFixed(1)}° · Azimuth: ${azDeg.toFixed(0)}° · North: ${Math.round(northAngle)}°`;
      document.getElementById('sun-north-val').textContent = `${Math.round(northAngle)}°`;
      document.getElementById('compass-needle').style.transform = `rotate(${northAngle}deg)`;
      document.getElementById('north-arrow-2d').style.transform = `rotate(${northAngle}deg)`;

      // Sky & Light Mood Interpolation
      const isNight = altDeg < 2;
      const isGolden = altDeg >= 2 && altDeg < 16;
      const nightFactor = clamp((6 - altDeg) / 12, 0, 1);
      skyUniforms.uNight.value = state.render.preset === 'clay' ? 0 : nightFactor;

      if (state.render.preset === 'clay') {
        skyUniforms.uTopColor.value.setHex(0xe2e8f0);
        skyUniforms.uHorColor.value.setHex(0xf8fafc);
        skyUniforms.uBotColor.value.setHex(0xcbd5e1);
        sunLight.color.setHex(0xffffff);
        sunLight.intensity = 1.65;
        hemiLight.intensity = 0.85;
      } else if (isNight) {
        skyUniforms.uTopColor.value.setHex(0x020617);
        skyUniforms.uHorColor.value.setHex(0x0f172a);
        skyUniforms.uBotColor.value.setHex(0x020617);
        sunLight.color.setHex(0x93c5fd);
        sunLight.intensity = 0.22;
        hemiLight.intensity = 0.25;
      } else if (isGolden) {
        skyUniforms.uTopColor.value.setHex(0x1e3a8a);
        skyUniforms.uHorColor.value.setHex(0xfb923c);
        skyUniforms.uBotColor.value.setHex(0x1e293b);
        sunLight.color.setHex(0xffb26b);
        sunLight.intensity = 1.65;
        hemiLight.intensity = 0.48;
      } else {
        skyUniforms.uTopColor.value.setHex(0x1d4ed8);
        skyUniforms.uHorColor.value.setHex(0xbae6fd);
        skyUniforms.uBotColor.value.setHex(0x1e293b);
        sunLight.color.setHex(0xfff9f0);
        sunLight.intensity = 1.95;
        hemiLight.intensity = 0.68;
      }

      // Automatic Interior Lamp & Cove LED Fade-On below 8° Sun Altitude
      const lampFactor = state.render.preset === 'clay' ? 0 : clamp((10 - altDeg) / 10, 0.08, 1);
      archRoot.traverse(obj => {
        if (obj.isPointLight && obj.userData.isInteriorLamp) obj.intensity = lampFactor * 2.4;
        if (obj.isMesh && obj.material?.userData?.isLampGlow) obj.material.emissiveIntensity = 0.3 + lampFactor * 1.9;
        if (obj.isMesh && obj.userData.isCoveLight) obj.material.emissiveIntensity = 0.35 + lampFactor * 1.8;
        if (obj.isMesh && obj.userData.isContactAO) obj.material.opacity = state.render.ao ? 0.85 : 0;
      });

      renderer.toneMappingExposure = state.render.exposure;
      document.getElementById('vignette-overlay').classList.toggle('on', state.render.vignette);
      sunArcGroup.visible = state.sun.showArc;
      if (state.sun.showArc) rebuildSunPathArc();
    }

    // =========================================================
    // 14. STUDIO PRESETS, 4K SNAPSHOT & .WEBM VIDEO RECORDER
    // =========================================================
    function applyRenderPreset(preset) {
      const prevClay = state.render.preset === 'clay';
      state.render.preset = preset;
      document.querySelectorAll('#render-preset-btns button').forEach(b =>
        b.classList.toggle('active', b.dataset.preset === preset)
      );
      if (preset === 'daylight') { state.sun.hour = 10.5; state.render.exposure = 1.05; }
      if (preset === 'golden')   { state.sun.hour = 17.6; state.render.exposure = 1.12; }
      if (preset === 'night')    { state.sun.hour = 20.5; state.render.exposure = 1.20; }
      if (preset === 'clay')     { state.sun.hour = 11.2; state.render.exposure = 1.00; }
      document.getElementById('sun-time-slider').value = state.sun.hour;
      document.getElementById('render-exposure').value = state.render.exposure;

      if (prevClay !== (preset === 'clay')) {
        _matCache.clear();
        rebuild3D();
      } else {
        updateSolarAndLighting();
      }
      toast(`Applied ${preset.toUpperCase()} studio preset`);
    }

    function captureSnapshot4K() {
      const [rw, rh] = document.getElementById('render-res').value.split('x').map(Number);
      const addStamp = document.getElementById('render-stamp-toggle').checked;
      const hideHelpers = document.getElementById('render-hide-helpers').checked;

      const prevW = container3D.clientWidth, prevH = container3D.clientHeight;
      const prevGrid = gridHelper3D.visible, prevArc = sunArcGroup.visible;
      const prevGizmo = transformCtrl.visible;

      if (hideHelpers) { gridHelper3D.visible = false; sunArcGroup.visible = false; transformCtrl.visible = false; }

      renderer.setPixelRatio(1);
      renderer.setSize(rw, rh, false);
      if (activeCam === perspCam) {
        perspCam.aspect = rw / rh;
        perspCam.updateProjectionMatrix();
      }
      renderer.render(scene, activeCam);

      const outCv = document.createElement('canvas');
      outCv.width = rw; outCv.height = rh;
      const ctx = outCv.getContext('2d');
      ctx.drawImage(renderer.domElement, 0, 0, rw, rh);

      if (addStamp) {
        const barH = Math.round(rh * 0.055);
        ctx.fillStyle = 'rgba(15,23,42,0.84)';
        ctx.fillRect(0, rh - barH, rw, barH);
        ctx.fillStyle = '#38bdf8';
        ctx.font = `700 ${Math.round(barH * 0.42)}px Inter, sans-serif`;
        ctx.fillText('ARCHSTUDIO 3D PRO — ARCHITECTURAL VISUALIZATION', Math.round(rw * 0.025), rh - Math.round(barH * 0.34));
        ctx.fillStyle = '#cbd5e1';
        ctx.textAlign = 'right';
        ctx.font = `500 ${Math.round(barH * 0.34)}px monospace`;
        ctx.fillText(`${state.floors.length} Floors · ${rw}×${rh} · ${new Date().toLocaleDateString()}`, rw - Math.round(rw * 0.025), rh - Math.round(barH * 0.35));
      }

      const a = document.createElement('a');
      a.href = outCv.toDataURL('image/png');
      a.download = `ArchStudio3D_Render_${rw}x${rh}.png`;
      a.click();

      // Restore Viewport
      gridHelper3D.visible = prevGrid;
      sunArcGroup.visible = prevArc;
      transformCtrl.visible = prevGizmo;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      resize3D();
      toast(`Downloaded ${rw}×${rh} PNG Snapshot`);
    }

    // Animated .WebM Video Recorder
    let mediaRec = null, recChunks = [], recActive = false, recStartTs = 0, recDurationSec = 8, recMode = 'orbit', recSunSync = false;

    function startVideoRecording() {
      if (typeof MediaRecorder === 'undefined' || !renderer.domElement.captureStream) {
        return toast('MediaRecorder not supported in this browser');
      }
      recMode = document.getElementById('rec-mode').value;
      recDurationSec = clamp(parseInt(document.getElementById('rec-duration').value, 10) || 8, 3, 30);
      recSunSync = document.getElementById('rec-sun-sync').checked;
      recChunks = [];

      const stream = renderer.domElement.captureStream(30);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      mediaRec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      mediaRec.ondataavailable = e => { if (e.data.size > 0) recChunks.push(e.data); };
      mediaRec.onstop = () => {
        const blob = new Blob(recChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ArchStudio3D_${recMode}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast('Saved .WebM video recording!');
      };

      mediaRec.start();
      recActive = true;
      recStartTs = performance.now();
      document.getElementById('rec-timer').classList.remove('hidden');
      document.getElementById('btn-rec-start').classList.add('hidden');
      document.getElementById('btn-rec-stop').classList.remove('hidden');
      document.getElementById('modal-render').classList.remove('open');
      toast(`Recording ${recMode} (${recDurationSec}s)...`);
    }

    function stopVideoRecording() {
      if (!recActive) return;
      recActive = false;
      if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop();
      document.getElementById('rec-timer').classList.add('hidden');
      document.getElementById('btn-rec-start').classList.remove('hidden');
      document.getElementById('btn-rec-stop').classList.add('hidden');
    }

    function stepVideoRecording(now) {
      if (!recActive) return;
      const elapsed = (now - recStartTs) / 1000;
      const prog = clamp(elapsed / recDurationSec, 0, 1);
      const sStr = String(Math.floor(elapsed)).padStart(2, '0');
      document.getElementById('rec-timer').textContent = `● REC 00:${sStr}`;

      if (recMode === 'orbit') {
        const ang = prog * Math.PI * 2;
        perspCam.position.set(Math.cos(ang) * 15.5, 9.2, Math.sin(ang) * 15.5);
        perspCam.lookAt(0, 2.2, 0);
        updateDollhouseCutaway();
      } else if (recMode === 'flythrough') {
        const ang = prog * Math.PI * 1.4 - 0.7;
        perspCam.position.set(Math.sin(ang) * 4.5, 1.75, Math.cos(ang) * 3.8);
        perspCam.lookAt(0, 1.4, -1.2);
      }

      if (recSunSync) {
        state.sun.hour = 6.5 + prog * 12.5;
        updateSolarAndLighting();
      }

      if (recMode !== 'manual' && elapsed >= recDurationSec) stopVideoRecording();
    }

    // =========================================================
    // 15. LIVE QUANTITY TAKEOFF & 5-TAB BOQ STUDIO
    // =========================================================
    function fmtMoney(inrVal) {
      const c = CURRENCIES[state.boq.currency] || CURRENCIES.INR;
      const v = inrVal * c.mul;
      return `${c.sym}${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
    }

    function computeBOQData() {
      const floors = state.boq.scope === 'all' ? state.floors : [getActiveFloor()];
      const wasteMul = 1 + (state.boq.wastage || 0) / 100;
      const coats = state.boq.coats || 2;
      const r = state.boq.rates;

      const flooringRows = [];
      const wallRows = [];
      const openingSchedule = [];
      const furnCounts = new Map();

      let totalFloorArea = 0, totalSkirtingLen = 0, flooringCost = 0, skirtingCost = 0;
      let totalExtVol = 0, totalIntVol = 0, totalNetWallArea = 0, totalPaintLiters = 0;
      let masonryCost = 0, plasterCost = 0, paintCost = 0;
      let rccSlabVol = 0, rccColVol = 0, rccCost = 0, openingsCost = 0, stairCount = 0, stairCost = 0;
      let doorIdx = 1, winIdx = 1;

      floors.forEach(fl => {
        // Flooring & Skirting (auto-deducting door widths)
        const totalDoorWOnFloor = fl.openings.filter(o => o.kind === 'door').reduce((s, o) => s + o.width, 0);
        const roomCount = Math.max(1, fl.rooms.length);

        fl.rooms.forEach(rm => {
          const fm = FLOOR_MATERIALS.find(m => m.id === rm.floorMat) || FLOOR_MATERIALS[0];
          const grossArea = rm.area * wasteMul;
          const netSkirt = Math.max(0, rm.perimeter - totalDoorWOnFloor / roomCount);
          const fCost = grossArea * fm.rateINR;
          const sCost = netSkirt * r.skirtingM;
          totalFloorArea += rm.area;
          totalSkirtingLen += netSkirt;
          flooringCost += fCost;
          skirtingCost += sCost;
          rccSlabVol += rm.area * (fl.slabThickness || 0.16);
          flooringRows.push({
            floor: fl.name, room: rm.name, material: fm.name,
            netArea: rm.area, grossArea, boxes: Math.ceil(grossArea / 1.44),
            skirting: netSkirt, rate: fm.rateINR, cost: fCost + sCost
          });
        });

        // Walls, Plaster & Paint (Side A & Side B, deducting Openings)
        fl.walls.forEach((w, idx) => {
          const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
          const h = w.height || fl.height;
          const thick = w.thickness || 0.2;
          const grossFace = len * h;
          const opArea = fl.openings.filter(o => o.wallId === w.id).reduce((s, o) => s + o.width * o.height, 0);
          const netFace = Math.max(0, grossFace - opArea);
          const vol = netFace * thick;
          const bothSidesArea = netFace * 2;
          const paintL = (bothSidesArea * coats) / 10.5; // ~10.5 m²/L per coat

          if (w.type === 'exterior') totalExtVol += vol; else totalIntVol += vol;
          totalNetWallArea += bothSidesArea;
          totalPaintLiters += paintL;

          const mRate = w.type === 'exterior' ? r.masonryExtM3 : r.masonryIntM3;
          const mCost = vol * mRate;
          const pCost = bothSidesArea * r.plasterM2;
          const ptCost = paintL * r.paintLiter;
          masonryCost += mCost; plasterCost += pCost; paintCost += ptCost;

          wallRows.push({
            floor: fl.name, tag: `W${idx + 1}`, type: WALL_TYPES[w.type]?.label || w.type,
            len, h, opArea, netFace, vol, paintL,
            finA: WALL_FINISHES.find(f => f.id === w.finishA)?.name || w.finishA,
            finB: WALL_FINISHES.find(f => f.id === w.finishB)?.name || w.finishB,
            cost: mCost + pCost + ptCost
          });
        });

        // Columns & Stairs
        fl.columns.forEach(c => {
          const area = c.shape === 'circle' ? Math.PI * (c.w / 2) ** 2 : c.w * c.d;
          rccColVol += area * fl.height;
        });
        stairCount += fl.stairs.length;

        // Openings Schedule
        fl.openings.forEach(op => {
          const tag = op.kind === 'door' ? `D${doorIdx++}` : `W${winIdx++}`;
          const area = op.width * op.height;
          const cost = op.kind === 'door' ? r.doorEach : area * r.windowM2;
          openingsCost += cost;
          openingSchedule.push({ floor: fl.name, tag, kind: op.kind, w: op.width, h: op.height, sill: op.sill || 0, area, cost });
        });

        // Furniture BOM
        fl.furniture.forEach(f => {
          const cat = CATALOG.find(c => c.id === f.type);
          const fin = FURNITURE_FINISHES.find(m => m.id === f.finish)?.name || f.finish;
          const key = `${f.type}_${f.finish}`;
          const prev = furnCounts.get(key) || {
            name: cat ? cat.name : f.type, cat: cat ? cat.cat : 'Custom',
            finish: fin, dims: `${f.w.toFixed(2)}×${f.d.toFixed(2)}×${f.h.toFixed(2)}m`,
            qty: 0, rate: cat ? cat.priceINR : 20000
          };
          prev.qty++;
          furnCounts.set(key, prev);
        });
      });

      const totalRccVol = rccSlabVol + rccColVol;
      const steelKg = totalRccVol * 95; // ~95 kg/m³ residential thumb rule
      rccCost = totalRccVol * r.rccM3;
      stairCost = stairCount * r.stairEach;

      const furnRows = Array.from(furnCounts.values()).map(x => ({ ...x, cost: x.qty * x.rate }));
      const furnitureCost = furnRows.reduce((s, x) => s + x.cost, 0);

      const categories = [
        { name: 'RCC Structure (Slabs & Columns)', cost: rccCost },
        { name: 'Masonry, Plaster & Paint',        cost: masonryCost + plasterCost + paintCost },
        { name: 'Flooring & Skirting',             cost: flooringCost + skirtingCost },
        { name: 'Doors, Windows & Staircases',     cost: openingsCost + stairCost },
        { name: 'Furniture & Interiors BOM',       cost: furnitureCost }
      ];
      const subtotal = categories.reduce((s, c) => s + c.cost, 0);
      const taxAmt = subtotal * ((state.boq.tax || 0) / 100);
      const grandTotal = subtotal + taxAmt;

      return {
        flooringRows, wallRows, openingSchedule, furnRows, categories,
        totalFloorArea, totalSkirtingLen, totalExtVol, totalIntVol, totalNetWallArea, totalPaintLiters,
        rccSlabVol, rccColVol, totalRccVol, steelKg, stairCount,
        subtotal, taxAmt, grandTotal
      };
    }

    function renderBOQModal() {
      const data = computeBOQData();
      const tabs = [
        { id: 'summary',   label: 'Summary & Cost' },
        { id: 'flooring',  label: `Flooring & Skirting (${data.flooringRows.length})` },
        { id: 'walls',     label: `Walls, Plaster & Paint (${data.wallRows.length})` },
        { id: 'structure', label: `Structure & Openings (${data.openingSchedule.length})` },
        { id: 'furniture', label: `Furniture BOM (${data.furnRows.reduce((s, x) => s + x.qty, 0)})` }
      ];
      document.getElementById('boq-tabs').innerHTML = tabs.map(t => `
        <button data-btab="${t.id}" class="px-3 py-1.5 text-xs font-semibold rounded-t-lg border-b-2 ${state.boq.tab === t.id ? 'border-blue-500 text-white bg-slate-800' : 'border-transparent text-slate-400 hover:text-white'}">${t.label}</button>
      `).join('');
      document.querySelectorAll('[data-btab]').forEach(b => {
        b.onclick = () => { state.boq.tab = b.dataset.btab; renderBOQModal(); };
      });

      const body = document.getElementById('boq-content');
      if (state.boq.tab === 'summary') {
        const ratePerArea = data.totalFloorArea > 0 ? data.grandTotal / data.totalFloorArea : 0;
        body.innerHTML = `
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div class="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div class="text-[11px] text-slate-400">Net Carpet Area</div>
              <div class="text-lg font-bold text-white">${fmtArea(data.totalFloorArea)}</div>
            </div>
            <div class="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div class="text-[11px] text-slate-400">Net Paintable Wall Area</div>
              <div class="text-lg font-bold text-cyan-300">${fmtArea(data.totalNetWallArea)}</div>
            </div>
            <div class="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div class="text-[11px] text-slate-400">Est. Rate / m²</div>
              <div class="text-lg font-bold text-amber-300">${fmtMoney(ratePerArea)}</div>
            </div>
            <div class="p-3 rounded-lg bg-blue-950/60 border border-blue-700/60">
              <div class="text-[11px] text-blue-300">Grand Total (incl. ${state.boq.tax}% Tax)</div>
              <div class="text-lg font-black text-white">${fmtMoney(data.grandTotal)}</div>
            </div>
          </div>

          <div class="space-y-2.5 mb-5">
            ${data.categories.map(c => {
              const pct = data.subtotal > 0 ? (c.cost / data.subtotal) * 100 : 0;
              return `
                <div>
                  <div class="flex justify-between text-xs mb-1">
                    <span class="font-semibold text-slate-200">${c.name}</span>
                    <span class="font-mono text-slate-300">${fmtMoney(c.cost)} (${pct.toFixed(1)}%)</span>
                  </div>
                  <div class="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div class="h-full bg-gradient-to-r from-blue-500 to-cyan-400" style="width:${pct.toFixed(1)}%"></div>
                  </div>
                </div>`;
            }).join('')}
          </div>

          <div class="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <div class="text-xs font-bold text-slate-200 mb-2">Editable Base Unit Rates (INR Base — Auto-Converts to ${state.boq.currency})</div>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              ${[
                ['masonryExtM3', 'Ext Masonry /m³'], ['masonryIntM3', 'Int Masonry /m³'], ['plasterM2', 'Plaster /m²'],
                ['paintLiter', 'Paint /Liter'], ['skirtingM', 'Skirting /m'], ['rccM3', 'RCC Concrete /m³'],
                ['doorEach', 'Door Unit /ea'], ['windowM2', 'Window /m²'], ['stairEach', 'Staircase /ea']
              ].map(([k, lbl]) => `
                <label class="flex items-center justify-between bg-slate-900 px-2.5 py-1.5 rounded border border-slate-800">
                  <span class="text-slate-400">${lbl}</span>
                  <input data-rate-key="${k}" type="number" value="${state.boq.rates[k]}" class="rate-input" />
                </label>
              `).join('')}
            </div>
          </div>
        `;
        body.querySelectorAll('[data-rate-key]').forEach(inp => {
          inp.onchange = () => { state.boq.rates[inp.dataset.rateKey] = Math.max(0, parseFloat(inp.value) || 0); renderBOQModal(); };
        });
      } else if (state.boq.tab === 'flooring') {
        body.innerHTML = `
          <table class="boq-table">
            <thead><tr><th>Floor</th><th>Room</th><th>Finish</th><th>Net Area</th><th>+${state.boq.wastage}% Gross</th><th>Tile Boxes (1.44m²)</th><th>Net Skirting</th><th>Est. Cost</th></tr></thead>
            <tbody>
              ${data.flooringRows.map(r => `
                <tr><td>${r.floor}</td><td class="font-semibold">${r.room}</td><td>${r.material}</td>
                <td>${fmtArea(r.netArea)}</td><td>${fmtArea(r.grossArea)}</td><td>${r.boxes}</td>
                <td>${fmtLen(r.skirting)}</td><td class="font-mono text-cyan-300">${fmtMoney(r.cost)}</td></tr>
              `).join('')}
            </tbody>
          </table>`;
      } else if (state.boq.tab === 'walls') {
        body.innerHTML = `
          <div class="mb-3 flex flex-wrap gap-3 text-xs text-slate-300">
            <span>Ext Masonry: <strong>${data.totalExtVol.toFixed(2)} m³</strong></span>
            <span>Int Partition: <strong>${data.totalIntVol.toFixed(2)} m³</strong></span>
            <span>Total Paint (${state.boq.coats} coats): <strong>${data.totalPaintLiters.toFixed(1)} L</strong></span>
          </div>
          <table class="boq-table">
            <thead><tr><th>Floor</th><th>Tag</th><th>Type</th><th>Length</th><th>Openings Ded.</th><th>Net 1-Side</th><th>Masonry m³</th><th>Paint (L)</th><th>Side A / B</th><th>Cost</th></tr></thead>
            <tbody>
              ${data.wallRows.map(r => `
                <tr><td>${r.floor}</td><td>${r.tag}</td><td>${r.type}</td><td>${fmtLen(r.len)}</td>
                <td>${r.opArea.toFixed(2)} m²</td><td>${r.netFace.toFixed(2)} m²</td><td>${r.vol.toFixed(2)}</td>
                <td>${r.paintL.toFixed(1)} L</td><td class="text-[11px]">${r.finA} / ${r.finB}</td>
                <td class="font-mono text-cyan-300">${fmtMoney(r.cost)}</td></tr>
              `).join('')}
            </tbody>
          </table>`;
      } else if (state.boq.tab === 'structure') {
        body.innerHTML = `
          <div class="grid grid-cols-4 gap-2 mb-4 text-xs">
            <div class="p-2.5 rounded bg-slate-950 border border-slate-800">Slab Concrete: <strong>${data.rccSlabVol.toFixed(2)} m³</strong></div>
            <div class="p-2.5 rounded bg-slate-950 border border-slate-800">Column Concrete: <strong>${data.rccColVol.toFixed(2)} m³</strong></div>
            <div class="p-2.5 rounded bg-slate-950 border border-slate-800">Est. Rebar Steel: <strong>${data.steelKg.toFixed(0)} kg</strong></div>
            <div class="p-2.5 rounded bg-slate-950 border border-slate-800">Staircases: <strong>${data.stairCount} Nos</strong></div>
          </div>
          <table class="boq-table">
            <thead><tr><th>Floor</th><th>Tag</th><th>Type</th><th>Width</th><th>Height</th><th>Sill</th><th>Area</th><th>Est. Cost</th></tr></thead>
            <tbody>
              ${data.openingSchedule.map(o => `
                <tr><td>${o.floor}</td><td class="font-bold text-amber-300">${o.tag}</td><td class="capitalize">${o.kind}</td>
                <td>${fmtLen(o.w)}</td><td>${fmtLen(o.h)}</td><td>${fmtLen(o.sill)}</td>
                <td>${o.area.toFixed(2)} m²</td><td class="font-mono text-cyan-300">${fmtMoney(o.cost)}</td></tr>
              `).join('')}
            </tbody>
          </table>`;
      } else {
        body.innerHTML = `
          <table class="boq-table">
            <thead><tr><th>Item</th><th>Category</th><th>Finish</th><th>Dimensions</th><th>Qty</th><th>Unit Rate</th><th>Total</th></tr></thead>
            <tbody>
              ${data.furnRows.map(f => `
                <tr><td class="font-semibold">${f.name}</td><td>${f.cat}</td><td>${f.finish}</td>
                <td class="font-mono text-[11px]">${f.dims}</td><td>${f.qty}</td>
                <td>${fmtMoney(f.rate)}</td><td class="font-mono text-cyan-300">${fmtMoney(f.cost)}</td></tr>
              `).join('')}
            </tbody>
          </table>`;
      }
    }

    function exportBOQCSV() {
      const d = computeBOQData();
      const rows = [
        ['ARCHSTUDIO 3D PRO - QUANTITY TAKEOFF & BOQ', '', '', '', ''],
        ['Currency', state.boq.currency, 'Wastage %', state.boq.wastage, 'Tax %: ' + state.boq.tax],
        [],
        ['CATEGORY SUMMARY', 'ESTIMATED COST'],
        ...d.categories.map(c => [c.name, fmtMoney(c.cost)]),
        ['Subtotal', fmtMoney(d.subtotal)],
        ['Tax', fmtMoney(d.taxAmt)],
        ['GRAND TOTAL', fmtMoney(d.grandTotal)],
        [],
        ['FLOORING SCHEDULE', 'Floor', 'Room', 'Material', 'Net m2', 'Gross m2', 'Boxes', 'Skirting m', 'Cost'],
        ...d.flooringRows.map(r => ['', r.floor, r.room, r.material, r.netArea.toFixed(2), r.grossArea.toFixed(2), r.boxes, r.skirting.toFixed(2), fmtMoney(r.cost)]),
        [],
        ['OPENINGS SCHEDULE', 'Floor', 'Tag', 'Type', 'W(m)', 'H(m)', 'Sill(m)', 'Cost'],
        ...d.openingSchedule.map(o => ['', o.floor, o.tag, o.kind, o.w.toFixed(2), o.h.toFixed(2), o.sill.toFixed(2), fmtMoney(o.cost)]),
        [],
        ['FURNITURE BOM', 'Item', 'Finish', 'Dims', 'Qty', 'Total'],
        ...d.furnRows.map(f => ['', f.name, f.finish, f.dims, f.qty, fmtMoney(f.cost)])
      ];
      const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'ArchStudio3D_BOQ.csv');
      toast('Exported ArchStudio3D_BOQ.csv');
    }

    function printBOQSheet() {
      const d = computeBOQData();
      const sheet = document.getElementById('print-sheet');
      sheet.classList.remove('hidden');
      sheet.innerHTML = `
        <div style="font-family:Inter,sans-serif;color:#111;max-width:900px;margin:auto;">
          <h1 style="margin:0;font-size:20px;">ArchStudio 3D Pro — Bill of Quantities (BOQ)</h1>
          <p style="font-size:12px;color:#555;">Generated ${new Date().toLocaleString()} · Currency: ${state.boq.currency} · Scope: ${state.boq.scope.toUpperCase()}</p>
          <hr/>
          <h3>Cost Summary</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
            ${d.categories.map(c => `<tr><td style="padding:6px;border-bottom:1px solid #ddd;">${c.name}</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right;font-weight:700;">${fmtMoney(c.cost)}</td></tr>`).join('')}
            <tr><td style="padding:8px;font-weight:800;">Grand Total (incl. ${state.boq.tax}% Tax)</td><td style="padding:8px;text-align:right;font-weight:800;font-size:15px;">${fmtMoney(d.grandTotal)}</td></tr>
          </table>
          <h3>Room Flooring & Skirting</h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <tr style="background:#eee;"><th style="padding:5px;text-align:left;">Floor</th><th style="padding:5px;text-align:left;">Room</th><th style="padding:5px;text-align:left;">Finish</th><th style="padding:5px;text-align:right;">Net Area</th><th style="padding:5px;text-align:right;">Gross Area</th><th style="padding:5px;text-align:right;">Cost</th></tr>
            ${d.flooringRows.map(r => `<tr><td style="padding:5px;border-bottom:1px solid #eee;">${r.floor}</td><td style="padding:5px;border-bottom:1px solid #eee;">${r.room}</td><td style="padding:5px;border-bottom:1px solid #eee;">${r.material}</td><td style="padding:5px;border-bottom:1px solid #eee;text-align:right;">${fmtArea(r.netArea)}</td><td style="padding:5px;border-bottom:1px solid #eee;text-align:right;">${fmtArea(r.grossArea)}</td><td style="padding:5px;border-bottom:1px solid #eee;text-align:right;">${fmtMoney(r.cost)}</td></tr>`).join('')}
          </table>
        </div>`;
      window.print();
      sheet.classList.add('hidden');
    }

    // =========================================================
    // 16. ARCHITECTURAL EXPORTS (.GLB / .SVG / .DXF / .JSON)
    // =========================================================
    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    function exportGLB(binary = true) {
      const prevCut = state.cutawayMode;
      state.cutawayMode = 'full';
      updateDollhouseCutaway();
      const exporter = new GLTFExporter();
      exporter.parse(archRoot, (res) => {
        if (binary) downloadBlob(new Blob([res], { type: 'model/gltf-binary' }), 'ArchStudio3D_Model.glb');
        else downloadBlob(new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' }), 'ArchStudio3D_Model.gltf');
        state.cutawayMode = prevCut;
        updateDollhouseCutaway();
        toast(`Exported 3D ${binary ? '.GLB' : '.GLTF'} model`);
      }, () => {
        state.cutawayMode = prevCut;
        updateDollhouseCutaway();
        toast('3D Export error');
      }, { binary });
    }

    function buildBlueprintSVGString() {
      const fl = getActiveFloor();
      const style = document.getElementById('exp-svg-style').value;
      const isBP = style === 'blueprint';
      const bg = isBP ? '#0a2540' : '#ffffff';
      const fg = isBP ? '#e0f2fe' : '#0f172a';
      const dimCol = isBP ? '#38bdf8' : '#2563eb';
      const subCol = isBP ? '#7dd3fc' : '#475569';

      let minX = -5, maxX = 5, minY = -4, maxY = 4;
      if (fl.walls.length) {
        minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
        fl.walls.forEach(w => {
          minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
          minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
        });
      }
      const pad = 2.2, sc = 70;
      const vx = (minX - pad) * sc, vy = (minY - pad) * sc;
      const vw = (maxX - minX + pad * 2) * sc, vh = (maxY - minY + pad * 2) * sc + 80;

      let els = `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${bg}"/>`;

      // Rooms
      fl.rooms.forEach(r => {
        const pts = r.pts.map(p => `${(p.x * sc).toFixed(1)},${(p.y * sc).toFixed(1)}`).join(' ');
        els += `<polygon points="${pts}" fill="${isBP ? 'rgba(56,189,248,0.08)' : '#f8fafc'}" stroke="none"/>`;
        els += `<text x="${r.centroid.x * sc}" y="${r.centroid.y * sc - 4}" text-anchor="middle" fill="${fg}" font-family="Inter,sans-serif" font-size="13" font-weight="700">${r.name}</text>`;
        els += `<text x="${r.centroid.x * sc}" y="${r.centroid.y * sc + 12}" text-anchor="middle" fill="${dimCol}" font-family="monospace" font-size="11">${fmtArea(r.area)}</text>`;
      });

      // Furniture outlines
      fl.furniture.forEach(f => {
        const deg = ((f.rot || 0) * 180) / Math.PI;
        els += `<g transform="translate(${(f.x * sc).toFixed(1)},${(f.y * sc).toFixed(1)}) rotate(${deg.toFixed(1)})">
          <rect x="${(-f.w * sc / 2).toFixed(1)}" y="${(-f.d * sc / 2).toFixed(1)}" width="${(f.w * sc).toFixed(1)}" height="${(f.d * sc).toFixed(1)}" fill="none" stroke="${subCol}" stroke-width="1" stroke-dasharray="3,2"/>
        </g>`;
      });

      // Walls + Length Labels
      fl.walls.forEach(w => {
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        els += `<line x1="${w.x1 * sc}" y1="${w.y1 * sc}" x2="${w.x2 * sc}" y2="${w.y2 * sc}" stroke="${fg}" stroke-width="${Math.max(4, (w.thickness || 0.2) * sc)}" stroke-linecap="square"/>`;
        const mx = ((w.x1 + w.x2) / 2) * sc, my = ((w.y1 + w.y2) / 2) * sc - 10;
        els += `<text x="${mx}" y="${my}" text-anchor="middle" fill="${dimCol}" font-family="monospace" font-size="10" font-weight="700">${fmtLen(len)}</text>`;
      });

      // Openings + Tags (D1/W1)
      let dN = 1, wN = 1;
      fl.openings.forEach(op => {
        const w = fl.walls.find(x => x.id === op.wallId);
        if (!w) return;
        const cx = (w.x1 + (w.x2 - w.x1) * op.offset) * sc;
        const cy = (w.y1 + (w.y2 - w.y1) * op.offset) * sc;
        const tag = op.kind === 'door' ? `D${dN++}` : `W${wN++}`;
        els += `<circle cx="${cx}" cy="${cy}" r="11" fill="${bg}" stroke="${dimCol}" stroke-width="1.5"/>`;
        els += `<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" fill="${dimCol}" font-family="monospace" font-size="9" font-weight="700">${tag}</text>`;
      });

      // Outer Dimension Chains
      const topY = (minY - 0.9) * sc, leftX = (minX - 0.9) * sc;
      els += `<line x1="${minX * sc}" y1="${topY}" x2="${maxX * sc}" y2="${topY}" stroke="${dimCol}" stroke-width="1.2"/>`;
      els += `<text x="${((minX + maxX) / 2) * sc}" y="${topY - 6}" text-anchor="middle" fill="${dimCol}" font-family="monospace" font-size="12" font-weight="700">${fmtLen(maxX - minX)}</text>`;
      els += `<line x1="${leftX}" y1="${minY * sc}" x2="${leftX}" y2="${maxY * sc}" stroke="${dimCol}" stroke-width="1.2"/>`;
      els += `<text x="${leftX - 8}" y="${((minY + maxY) / 2) * sc}" text-anchor="middle" transform="rotate(-90 ${leftX - 8} ${((minY + maxY) / 2) * sc})" fill="${dimCol}" font-family="monospace" font-size="12" font-weight="700">${fmtLen(maxY - minY)}</text>`;

      // Architectural Title Block
      const tbY = vy + vh - 68;
      els += `<rect x="${vx + 14}" y="${tbY}" width="${vw - 28}" height="54" fill="${bg}" stroke="${fg}" stroke-width="1.5"/>`;
      els += `<text x="${vx + 28}" y="${tbY + 23}" fill="${fg}" font-family="Inter,sans-serif" font-size="15" font-weight="800">ARCHSTUDIO 3D PRO — FLOOR PLAN (${fl.name.toUpperCase()})</text>`;
      els += `<text x="${vx + 28}" y="${tbY + 42}" fill="${subCol}" font-family="monospace" font-size="11">Date: ${new Date().toLocaleDateString()} · North: ${Math.round(state.sun.northAngle)}° · Height: ${fl.height}m</text>`;

      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="1400" height="1000">${els}</svg>`;
    }

    function exportDXF() {
      const fl = getActiveFloor();
      const unitMul = document.getElementById('exp-dxf-unit').value === 'mm' ? 1000 : 1;
      const out = ['0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER'];
      const layers = [
        ['A-WALL-EXT', 7], ['A-WALL-INT', 8], ['A-DOOR', 2], ['A-WIND', 4],
        ['A-COLS', 1], ['A-STRS', 3], ['A-FURN', 5], ['A-TEXT', 7], ['A-DIMS', 6]
      ];
      layers.forEach(([name, aci]) => {
        out.push('0', 'LAYER', '2', name, '70', '0', '62', String(aci), '6', 'CONTINUOUS');
      });
      out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

      const addLine = (layer, x1, y1, x2, y2) => {
        out.push('0', 'LINE', '8', layer,
          '10', (x1 * unitMul).toFixed(2), '20', (-y1 * unitMul).toFixed(2), '30', '0',
          '11', (x2 * unitMul).toFixed(2), '21', (-y2 * unitMul).toFixed(2), '31', '0');
      };
      const addText = (layer, x, y, txt, h = 0.22) => {
        out.push('0', 'TEXT', '8', layer,
          '10', (x * unitMul).toFixed(2), '20', (-y * unitMul).toFixed(2), '30', '0',
          '40', (h * unitMul).toFixed(2), '1', txt);
      };

      // Walls (double-line thickness)
      fl.walls.forEach(w => {
        const lyr = w.type === 'exterior' ? 'A-WALL-EXT' : 'A-WALL-INT';
        const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * (w.thickness || 0.2) * 0.5, ny = (dx / len) * (w.thickness || 0.2) * 0.5;
        addLine(lyr, w.x1 + nx, w.y1 + ny, w.x2 + nx, w.y2 + ny);
        addLine(lyr, w.x1 - nx, w.y1 - ny, w.x2 - nx, w.y2 - ny);
        addLine(lyr, w.x1 + nx, w.y1 + ny, w.x1 - nx, w.y1 - ny);
        addLine(lyr, w.x2 + nx, w.y2 + ny, w.x2 - nx, w.y2 - ny);
        addText('A-DIMS', (w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, fmtLen(len), 0.16);
      });

      // Openings
      fl.openings.forEach(op => {
        const w = fl.walls.find(x => x.id === op.wallId);
        if (!w) return;
        const cx = w.x1 + (w.x2 - w.x1) * op.offset, cy = w.y1 + (w.y2 - w.y1) * op.offset;
        addText(op.kind === 'door' ? 'A-DOOR' : 'A-WIND', cx, cy, `${op.kind.toUpperCase()} ${op.width.toFixed(2)}m`, 0.15);
      });

      // Columns
      fl.columns.forEach(c => {
        const hw = c.w / 2, hd = c.d / 2;
        addLine('A-COLS', c.x - hw, c.y - hd, c.x + hw, c.y - hd);
        addLine('A-COLS', c.x + hw, c.y - hd, c.x + hw, c.y + hd);
        addLine('A-COLS', c.x + hw, c.y + hd, c.x - hw, c.y + hd);
        addLine('A-COLS', c.x - hw, c.y + hd, c.x - hw, c.y - hd);
      });

      // Furniture boxes
      fl.furniture.forEach(f => {
        const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0);
        const pts = [[-f.w / 2, -f.d / 2], [f.w / 2, -f.d / 2], [f.w / 2, f.d / 2], [-f.w / 2, f.d / 2]]
          .map(([lx, ly]) => [f.x + lx * c - ly * s, f.y + lx * s + ly * c]);
        for (let i = 0; i < 4; i++) {
          const n = (i + 1) % 4;
          addLine('A-FURN', pts[i][0], pts[i][1], pts[n][0], pts[n][1]);
        }
      });

      // Rooms
      fl.rooms.forEach(r => addText('A-TEXT', r.centroid.x, r.centroid.y, `${r.name} (${fmtArea(r.area)})`, 0.24));

      out.push('0', 'ENDSEC', '0', 'EOF');
      downloadBlob(new Blob([out.join('\n')], { type: 'application/dxf' }), `ArchStudio3D_${fl.name.replace(/\W+/g, '_')}.dxf`);
      toast('Exported 9-layer AutoCAD R12 .DXF');
    }

    // =========================================================
    // 17. LIVE CONTEXTUAL INSPECTOR PANEL
    // =========================================================
    function renderInspector() {
      const title = document.getElementById('inspector-title');
      const body = document.getElementById('inspector-body');
      const fl = getActiveFloor();
      const sel = state.selection;

      if (!sel) {
        title.textContent = 'Floor Summary';
        const totalArea = fl.rooms.reduce((s, r) => s + r.area, 0);
        body.innerHTML = `
          <div class="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
            <div class="font-bold text-white">${fl.name}</div>
            <div class="text-slate-400">Elevation: <strong>+${getFloorElevation(state.activeFloorIdx).toFixed(2)}m</strong> · Height: <strong>${fl.height}m</strong></div>
            <div class="text-slate-400">Rooms: <strong>${fl.rooms.length}</strong> (${fmtArea(totalArea)})</div>
            <div class="text-slate-400">Walls: <strong>${fl.walls.length}</strong> · Openings: <strong>${fl.openings.length}</strong> · Furniture: <strong>${fl.furniture.length}</strong></div>
          </div>
          <div class="text-slate-400 leading-relaxed">
            Click any <strong>Wall</strong>, <strong>Room</strong>, <strong>Door/Window</strong>, <strong>Column</strong>, <strong>Staircase</strong>, or <strong>3D Furniture</strong> item to inspect finishes and exact dimensions.
          </div>`;
        return;
      }

      if (sel.kind === 'room') {
        const rm = fl.rooms.find(r => r.id === sel.id);
        if (!rm) { state.selection = null; return renderInspector(); }
        title.textContent = 'Room Properties';
        body.innerHTML = `
          <label class="block"><span class="text-slate-400">Room Name</span><input id="inp-rm-name" type="text" value="${rm.name}" class="panel-input mt-1" /></label>
          <div class="grid grid-cols-2 gap-2 p-2 rounded bg-slate-950 border border-slate-800">
            <div><span class="text-slate-400 block">Area</span><strong class="text-cyan-300">${fmtArea(rm.area)}</strong></div>
            <div><span class="text-slate-400 block">Perimeter</span><strong class="text-white">${fmtLen(rm.perimeter)}</strong></div>
          </div>
          <div>
            <div class="text-slate-400 mb-1.5 font-semibold">Floor Material (PBR)</div>
            <div class="grid grid-cols-2 gap-1.5">
              ${FLOOR_MATERIALS.map(m => `
                <button data-fmat="${m.id}" class="flex items-center gap-1.5 p-1.5 rounded border text-left ${rm.floorMat === m.id ? 'border-blue-500 bg-blue-950/40' : 'border-slate-800 bg-slate-950 hover:border-slate-600'}">
                  <span class="w-4 h-4 rounded shrink-0" style="background:${m.color}"></span>
                  <span class="truncate text-[11px]">${m.name}</span>
                </button>`).join('')}
            </div>
          </div>`;
        document.getElementById('inp-rm-name').onchange = e => { rm.name = e.target.value || 'Room'; render2D(); };
        body.querySelectorAll('[data-fmat]').forEach(b => {
          b.onclick = () => { pushUndo(); rm.floorMat = b.dataset.fmat; syncAll(); };
        });
      }

      if (sel.kind === 'wall') {
        const w = fl.walls.find(x => x.id === sel.id);
        if (!w) { state.selection = null; return renderInspector(); }
        title.textContent = 'Wall Properties';
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        const swatchRow = (sideKey, curId) => WALL_FINISHES.map(f =>
          `<button data-wside="${sideKey}" data-wfin="${f.id}" class="swatch-btn ${curId === f.id ? 'active' : ''}" style="background:${f.color}" title="${f.name}"></button>`
        ).join('');
        body.innerHTML = `
          <div class="p-2 rounded bg-slate-950 border border-slate-800 flex justify-between">
            <span class="text-slate-400">Length</span><strong class="text-cyan-300">${fmtLen(len)}</strong>
          </div>
          <label class="block"><span class="text-slate-400">Wall Type</span>
            <select id="inp-w-type" class="panel-input mt-1">
              ${Object.entries(WALL_TYPES).map(([k, v]) => `<option value="${k}" ${w.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="block"><span class="text-slate-400">Thickness (m)</span><input id="inp-w-thick" type="number" step="0.01" min="0.08" max="0.5" value="${w.thickness}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">Height (m)</span><input id="inp-w-h" type="number" step="0.1" min="0.6" max="6" value="${w.height || fl.height}" class="panel-input mt-1" /></label>
          </div>
          <div><div class="text-blue-400 font-semibold mb-1">Side A Finish (Blue)</div><div class="flex flex-wrap gap-1.5">${swatchRow('finishA', w.finishA)}</div></div>
          <div><div class="text-amber-400 font-semibold mb-1">Side B Finish (Amber)</div><div class="flex flex-wrap gap-1.5">${swatchRow('finishB', w.finishB)}</div></div>
          <button id="btn-del-sel" class="tool-btn danger w-full justify-center">🗑 Delete Wall</button>`;
        document.getElementById('inp-w-type').onchange = e => {
          pushUndo(); w.type = e.target.value; w.thickness = WALL_TYPES[w.type].thickness; w.height = WALL_TYPES[w.type].heightOverride; syncAll();
        };
        document.getElementById('inp-w-thick').onchange = e => { pushUndo(); w.thickness = clamp(parseFloat(e.target.value) || 0.2, 0.08, 0.5); syncAll(); };
        document.getElementById('inp-w-h').onchange = e => { pushUndo(); w.height = clamp(parseFloat(e.target.value) || fl.height, 0.6, 6); syncAll(); };
        body.querySelectorAll('[data-wside]').forEach(b => {
          b.onclick = () => { pushUndo(); w[b.dataset.wside] = b.dataset.wfin; syncAll(); };
        });
        document.getElementById('btn-del-sel').onclick = deleteSelectedItem;
      }

      if (sel.kind === 'opening') {
        const op = fl.openings.find(x => x.id === sel.id);
        if (!op) { state.selection = null; return renderInspector(); }
        title.textContent = op.kind === 'door' ? 'Door Properties' : 'Window Properties';
        body.innerHTML = `
          <div class="grid grid-cols-2 gap-2">
            <label class="block"><span class="text-slate-400">Width (m)</span><input id="inp-op-w" type="number" step="0.05" value="${op.width}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">Height (m)</span><input id="inp-op-h" type="number" step="0.05" value="${op.height}" class="panel-input mt-1" /></label>
          </div>
          ${op.kind === 'window'
            ? `<label class="block"><span class="text-slate-400">Sill Height (m)</span><input id="inp-op-sill" type="number" step="0.05" value="${op.sill || 0.85}" class="panel-input mt-1" /></label>`
            : `<button id="btn-op-flip" class="tool-btn w-full justify-center">⇄ Flip Door Swing</button>`}
          <button id="btn-del-sel" class="tool-btn danger w-full justify-center">🗑 Delete ${op.kind}</button>`;
        document.getElementById('inp-op-w').onchange = e => { pushUndo(); op.width = clamp(parseFloat(e.target.value) || 0.9, 0.5, 4); syncAll(); };
        document.getElementById('inp-op-h').onchange = e => { pushUndo(); op.height = clamp(parseFloat(e.target.value) || 2.1, 0.5, 2.8); syncAll(); };
        if (op.kind === 'window') document.getElementById('inp-op-sill').onchange = e => { pushUndo(); op.sill = clamp(parseFloat(e.target.value) || 0.85, 0.1, 2); syncAll(); };
        else document.getElementById('btn-op-flip').onclick = () => { pushUndo(); op.swing = -(op.swing || 1); syncAll(); };
        document.getElementById('btn-del-sel').onclick = deleteSelectedItem;
      }

      if (sel.kind === 'furniture') {
        const f = fl.furniture.find(x => x.id === sel.id);
        if (!f) { state.selection = null; return renderInspector(); }
        const cat = CATALOG.find(c => c.id === f.type);
        title.textContent = cat ? cat.name : 'Furniture';
        body.innerHTML = `
          <div class="grid grid-cols-3 gap-1.5">
            <label class="block"><span class="text-slate-400">W (m)</span><input id="inp-f-w" type="number" step="0.05" value="${f.w.toFixed(2)}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">D (m)</span><input id="inp-f-d" type="number" step="0.05" value="${f.d.toFixed(2)}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">H (m)</span><input id="inp-f-h" type="number" step="0.05" value="${f.h.toFixed(2)}" class="panel-input mt-1" /></label>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <label class="block"><span class="text-slate-400">Elevation Y (m)</span><input id="inp-f-z" type="number" step="0.05" value="${(f.z || 0).toFixed(2)}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">Rotate (°)</span><input id="inp-f-rot" type="number" step="15" value="${Math.round(((f.rot || 0) * 180) / Math.PI)}" class="panel-input mt-1" /></label>
          </div>
          <div class="flex gap-1.5">
            <button id="btn-f-rot90" class="tool-btn flex-1 justify-center">↻ Rotate 90°</button>
            <button id="btn-f-dup" class="tool-btn flex-1 justify-center">❐ Duplicate</button>
          </div>
          <div>
            <div class="text-slate-400 font-semibold mb-1.5">PBR Finish Swatches</div>
            <div class="flex flex-wrap gap-1.5">
              ${FURNITURE_FINISHES.map(m => `<button data-ffin="${m.id}" class="swatch-btn ${f.finish === m.id ? 'active' : ''}" style="background:${m.color}" title="${m.name}"></button>`).join('')}
            </div>
          </div>
          <button id="btn-del-sel" class="tool-btn danger w-full justify-center">🗑 Delete Item</button>`;
        document.getElementById('inp-f-w').onchange = e => { pushUndo(); f.w = clamp(parseFloat(e.target.value) || f.w, 0.2, 6); syncAll(); };
        document.getElementById('inp-f-d').onchange = e => { pushUndo(); f.d = clamp(parseFloat(e.target.value) || f.d, 0.2, 6); syncAll(); };
        document.getElementById('inp-f-h').onchange = e => { pushUndo(); f.h = clamp(parseFloat(e.target.value) || f.h, 0.02, 4); syncAll(); };
        document.getElementById('inp-f-z').onchange = e => { pushUndo(); f.z = clamp(parseFloat(e.target.value) || 0, 0, 3); syncAll(); };
        document.getElementById('inp-f-rot').onchange = e => { pushUndo(); f.rot = ((parseFloat(e.target.value) || 0) * Math.PI) / 180; syncAll(); };
        document.getElementById('btn-f-rot90').onclick = () => { pushUndo(); f.rot = (f.rot || 0) + Math.PI / 2; syncAll(); };
        document.getElementById('btn-f-dup').onclick = () => {
          pushUndo();
          const copy = { ...f, id: uid('f'), x: f.x + 0.5, y: f.y + 0.5 };
          fl.furniture.push(copy);
          state.selection = { kind: 'furniture', id: copy.id };
          syncAll();
        };
        body.querySelectorAll('[data-ffin]').forEach(b => {
          b.onclick = () => { pushUndo(); f.finish = b.dataset.ffin; syncAll(); };
        });
        document.getElementById('btn-del-sel').onclick = deleteSelectedItem;
      }

      if (sel.kind === 'column') {
        const c = fl.columns.find(x => x.id === sel.id);
        if (!c) { state.selection = null; return renderInspector(); }
        title.textContent = 'RCC Column';
        body.innerHTML = `
          <label class="block"><span class="text-slate-400">Profile Shape</span>
            <select id="inp-c-shape" class="panel-input mt-1">
              <option value="square" ${c.shape === 'square' ? 'selected' : ''}>Square / Rectangular</option>
              <option value="circle" ${c.shape === 'circle' ? 'selected' : ''}>Circular</option>
            </select>
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="block"><span class="text-slate-400">Width/Dia (m)</span><input id="inp-c-w" type="number" step="0.05" value="${c.w}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">Depth (m)</span><input id="inp-c-d" type="number" step="0.05" value="${c.d}" class="panel-input mt-1" /></label>
          </div>
          <button id="btn-c-copyall" class="tool-btn accent w-full justify-center">⇅ Align / Copy to All Floors</button>
          <button id="btn-del-sel" class="tool-btn danger w-full justify-center">🗑 Delete Column</button>`;
        document.getElementById('inp-c-shape').onchange = e => { pushUndo(); c.shape = e.target.value; syncAll(); };
        document.getElementById('inp-c-w').onchange = e => { pushUndo(); c.w = clamp(parseFloat(e.target.value) || 0.3, 0.15, 1.2); syncAll(); };
        document.getElementById('inp-c-d').onchange = e => { pushUndo(); c.d = clamp(parseFloat(e.target.value) || 0.3, 0.15, 1.2); syncAll(); };
        document.getElementById('btn-c-copyall').onclick = () => {
          pushUndo();
          state.floors.forEach((otherFl, idx) => {
            if (idx === state.activeFloorIdx) return;
            const exists = otherFl.columns.some(oc => dist2D(oc, c) < 0.15);
            if (!exists) otherFl.columns.push({ ...c, id: uid('col') });
          });
          syncAll();
          toast('Aligned column across all floors');
        };
        document.getElementById('btn-del-sel').onclick = deleteSelectedItem;
      }

      if (sel.kind === 'stair') {
        const st = fl.stairs.find(x => x.id === sel.id);
        if (!st) { state.selection = null; return renderInspector(); }
        const riserMm = Math.round((fl.height / (st.steps || 17)) * 1000);
        const goingMm = Math.round(((st.length || 3.0) / (st.steps || 17)) * 1000);
        const codeOk = riserMm >= 145 && riserMm <= 195;
        title.textContent = 'Parametric Staircase';
        body.innerHTML = `
          <div class="p-2 rounded bg-slate-950 border ${codeOk ? 'border-emerald-700/60 text-emerald-300' : 'border-amber-600 text-amber-300'} font-mono text-[11px]">
            ${st.steps} Risers × ${riserMm}mm | Going ~${goingMm}mm ${codeOk ? '✓ Code OK' : '⚠ Adjust Steps'}
          </div>
          <label class="block"><span class="text-slate-400">Configuration</span>
            <select id="inp-s-shape" class="panel-input mt-1">
              <option value="straight" ${st.shape === 'straight' ? 'selected' : ''}>Straight Flight</option>
              <option value="L" ${st.shape === 'L' ? 'selected' : ''}>L-Shaped (90° Turn)</option>
              <option value="U" ${st.shape === 'U' ? 'selected' : ''}>U-Shaped (Dog-Legged)</option>
            </select>
          </label>
          <div class="grid grid-cols-3 gap-1.5">
            <label class="block"><span class="text-slate-400">W (m)</span><input id="inp-s-w" type="number" step="0.05" value="${st.width}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">L (m)</span><input id="inp-s-l" type="number" step="0.1" value="${st.length}" class="panel-input mt-1" /></label>
            <label class="block"><span class="text-slate-400">Steps</span><input id="inp-s-n" type="number" min="10" max="26" value="${st.steps}" class="panel-input mt-1" /></label>
          </div>
          <button id="btn-s-rot90" class="tool-btn w-full justify-center">↻ Rotate 90°</button>
          <button id="btn-del-sel" class="tool-btn danger w-full justify-center">🗑 Delete Staircase</button>`;
        document.getElementById('inp-s-shape').onchange = e => { pushUndo(); st.shape = e.target.value; syncAll(); };
        document.getElementById('inp-s-w').onchange = e => { pushUndo(); st.width = clamp(parseFloat(e.target.value) || 1.05, 0.75, 2.0); syncAll(); };
        document.getElementById('inp-s-l').onchange = e => { pushUndo(); st.length = clamp(parseFloat(e.target.value) || 3.0, 1.8, 5.5); syncAll(); };
        document.getElementById('inp-s-n').onchange = e => { pushUndo(); st.steps = clamp(parseInt(e.target.value, 10) || 17, 10, 26); syncAll(); };
        document.getElementById('btn-s-rot90').onclick = () => { pushUndo(); st.rot = (st.rot || 0) + Math.PI / 2; syncAll(); };
        document.getElementById('btn-del-sel').onclick = deleteSelectedItem;
      }
    }

    function deleteSelectedItem() {
      const sel = state.selection;
      if (!sel) return;
      const fl = getActiveFloor();
      pushUndo();
      if (sel.kind === 'wall') {
        fl.walls = fl.walls.filter(w => w.id !== sel.id);
        fl.openings = fl.openings.filter(o => o.wallId !== sel.id);
      } else if (sel.kind === 'opening') {
        fl.openings = fl.openings.filter(o => o.id !== sel.id);
      } else if (sel.kind === 'furniture') {
        fl.furniture = fl.furniture.filter(f => f.id !== sel.id);
      } else if (sel.kind === 'column') {
        fl.columns = fl.columns.filter(c => c.id !== sel.id);
      } else if (sel.kind === 'stair') {
        fl.stairs = fl.stairs.filter(s => s.id !== sel.id);
      }
      state.selection = null;
      syncAll();
      toast('Deleted item');
    }

    // =========================================================
    // 18. FLOOR MANAGER, TOOLBAR BINDINGS, RESIZE & BOOT LOOP
    // =========================================================
    function renderFloorTabs() {
      const bar = document.getElementById('floor-tabs');
      bar.innerHTML = state.floors.map((f, i) => `
        <button data-fidx="${i}" class="px-2 py-0.5 text-[11px] font-semibold rounded whitespace-nowrap ${i === state.activeFloorIdx ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">${f.name}</button>
      `).join('');
      bar.querySelectorAll('[data-fidx]').forEach(b => {
        b.onclick = () => {
          state.activeFloorIdx = parseInt(b.dataset.fidx, 10);
          state.selection = null;
          syncAll();
        };
      });
    }


    // Autosave (localStorage) — restore on load, save on every sync/change
    const AUTOSAVE_KEY = 'archstudio3d_autosave_v2';
    let _autosaveTimer = null;
    function saveAutosave() {
      clearTimeout(_autosaveTimer);
      _autosaveTimer = setTimeout(() => {
        try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ floors: state.floors, activeFloorIdx: state.activeFloorIdx, sun: state.sun, boq: state.boq, units: state.units })); } catch (e) {}
      }, 400);
    }
    function restoreAutosave() {
      try {
        const raw = localStorage.getItem(AUTOSAVE_KEY);
        if (!raw) return false;
        const p = JSON.parse(raw);
        if (!Array.isArray(p.floors) || !p.floors.length) return false;
        state.floors = p.floors;
        state.activeFloorIdx = Math.min(p.activeFloorIdx || 0, p.floors.length - 1);
        if (p.sun) Object.assign(state.sun, p.sun);
        if (p.boq) { Object.assign(state.boq, p.boq); if (p.boq.rates) Object.assign(state.boq.rates, p.boq.rates); }
        if (p.units) { state.units = p.units; document.getElementById('btn-units').textContent = p.units === 'ft' ? 'ft / ft²' : 'm / m²'; }
        state.floors.forEach(detectRoomsForFloor);
        return true;
      } catch (e) { return false; }
    }
    document.addEventListener('change', saveAutosave);
    window.addEventListener('beforeunload', () => { try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ floors: state.floors, activeFloorIdx: state.activeFloorIdx, sun: state.sun, boq: state.boq, units: state.units })); } catch (e) {} });

    function syncAll() {
      state.floors.forEach(detectRoomsForFloor);
      renderFloorTabs();
      render2D();
      rebuild3D();
      renderInspector();
      saveAutosave();
    }

    function setViewMode(mode) {
      state.viewMode = mode;
      ['2d', 'split', '3d'].forEach(m => {
        const b = document.getElementById(`btn-view-${m}`);
        b.className = `px-2.5 py-1 text-[11px] font-semibold rounded-md ${m === mode ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'}`;
      });
      document.getElementById('pane-2d').classList.toggle('hidden', mode === '3d');
      document.getElementById('pane-3d').classList.toggle('hidden', mode === '2d');
      requestAnimationFrame(resizeAll);
    }

    function setActiveTool(t) {
      state.activeTool = t;
      drawWallStart = null;
      ['select', 'wall', 'door', 'window', 'column', 'stair'].forEach(id => {
        document.getElementById(`tool-${id}`)?.classList.toggle('active', id === t);
      });
      canvas2D.style.cursor = t === 'select' ? 'default' : 'crosshair';
      render2D();
    }

    function resize3D() {
      const w = container3D.clientWidth, h = container3D.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      perspCam.aspect = w / h;
      perspCam.updateProjectionMatrix();
      const frustum = 9.5, aspect = w / h;
      orthoCam.left = -frustum * aspect;
      orthoCam.right = frustum * aspect;
      orthoCam.top = frustum;
      orthoCam.bottom = -frustum;
      orthoCam.updateProjectionMatrix();
      updateDatumLines();
    }

    function resizeAll() {
      resizeCanvas2D();
      resize3D();
    }

    // --- Wire Up UI Events ---
    document.getElementById('btn-view-2d').onclick = () => setViewMode('2d');
    document.getElementById('btn-view-split').onclick = () => setViewMode('split');
    document.getElementById('btn-view-3d').onclick = () => setViewMode('3d');

    ['select', 'wall', 'door', 'window', 'column', 'stair'].forEach(t => {
      document.getElementById(`tool-${t}`).onclick = () => setActiveTool(t);
    });
    document.getElementById('sel-wall-type').onchange = e => { state.wallType = e.target.value; };
    document.getElementById('btn-undo').onclick = performUndo;
    document.getElementById('btn-sample').onclick = () => { loadDuplexSample(); fitPlan2D(); toast('Loaded 2-Storey Modern Duplex'); };
    document.getElementById('btn-medchal-preset').onclick = () => { loadMedchalPreset(); fitPlan2D(); toast('Medchal G+2 Duplex preset loaded — concept only, not client-final/sanctioned'); };
    document.getElementById('btn-clear').onclick = () => {
      pushUndo();
      const fl = getActiveFloor();
      fl.walls = []; fl.openings = []; fl.furniture = []; fl.columns = []; fl.stairs = []; fl.rooms = [];
      state.selection = null;
      syncAll();
      toast(`Cleared ${fl.name}`);
    };

    document.getElementById('btn-units').onclick = e => {
      state.units = state.units === 'm' ? 'ft' : 'm';
      e.target.textContent = state.units === 'm' ? 'm / m²' : 'ft / ft²';
      render2D(); renderInspector();
    };
    document.getElementById('btn-2d-fit').onclick = fitPlan2D;
    document.getElementById('btn-vastu-toggle').onclick = e => {
      state.showVastu2D = !state.showVastu2D;
      e.target.classList.toggle('active', state.showVastu2D);
      render2D();
    };
    document.getElementById('btn-walk-toggle').onclick = () => toggleWalkthrough();
    document.getElementById('btn-walk-exit').onclick = () => toggleWalkthrough(false);
    document.getElementById('walk-eye-height').oninput = e => { state.walk.eyeHeight = parseFloat(e.target.value); };
    document.getElementById('walk-bob-toggle').onchange = e => { state.walk.headBob = e.target.checked; };

    // Floor Manager Controls
    document.getElementById('btn-add-floor').onclick = () => {
      pushUndo();
      const prev = state.floors[state.floors.length - 1];
      const idx = state.floors.length;
      const nf = {
        id: uid('flr'),
        name: `L${idx}: Floor ${idx}`,
        height: 3.0, slabThickness: 0.16, ceilingType: 'cove',
        walls: prev.walls.filter(w => w.type === 'exterior').map(w => ({ ...w, id: uid('w') })),
        openings: [],
        columns: prev.columns.map(c => ({ ...c, id: uid('col') })),
        stairs: [], furniture: [], rooms: []
      };
      state.floors.push(nf);
      state.activeFloorIdx = idx;
      syncAll();
      toast(`Added ${nf.name} with aligned exterior walls & columns`);
    };

    document.getElementById('btn-ghost-below').onclick = e => {
      state.showGhostBelow = !state.showGhostBelow;
      e.target.textContent = `Ghost: ${state.showGhostBelow ? 'ON' : 'OFF'}`;
      render2D();
    };
    document.getElementById('btn-floors-scope').onclick = e => {
      state.showAllFloors3D = !state.showAllFloors3D;
      e.target.textContent = state.showAllFloors3D ? '3D: All' : '3D: Active';
      rebuild3D();
    };
    document.getElementById('btn-floor-settings').onclick = () => {
      const fl = getActiveFloor();
      document.getElementById('lvl-name').value = fl.name;
      document.getElementById('lvl-height').value = fl.height;
      document.getElementById('lvl-slab').value = fl.slabThickness || 0.16;
      document.getElementById('lvl-ceiling-type').value = fl.ceilingType || 'cove';
      document.getElementById('modal-level').classList.add('open');
    };
    document.getElementById('btn-lvl-close').onclick = () => document.getElementById('modal-level').classList.remove('open');
    document.getElementById('btn-lvl-save').onclick = () => {
      pushUndo();
      const fl = getActiveFloor();
      fl.name = document.getElementById('lvl-name').value || fl.name;
      fl.height = clamp(parseFloat(document.getElementById('lvl-height').value) || 3.0, 2.2, 6);
      fl.slabThickness = clamp(parseFloat(document.getElementById('lvl-slab').value) || 0.16, 0.1, 0.5);
      fl.ceilingType = document.getElementById('lvl-ceiling-type').value;
      document.getElementById('modal-level').classList.remove('open');
      syncAll();
    };
    document.getElementById('btn-lvl-delete').onclick = () => {
      if (state.floors.length <= 1) return toast('Cannot delete the only floor');
      pushUndo();
      state.floors.splice(state.activeFloorIdx, 1);
      state.activeFloorIdx = clamp(state.activeFloorIdx, 0, state.floors.length - 1);
      document.getElementById('modal-level').classList.remove('open');
      syncAll();
    };

    // Cutaway, Camera & Gizmo Controls
    ['full', 'dollhouse', 'low'].forEach(m => {
      document.getElementById(`btn-cut-${m}`).onclick = () => {
        state.cutawayMode = m;
        ['full', 'dollhouse', 'low'].forEach(x => document.getElementById(`btn-cut-${x}`).classList.toggle('active', x === m));
        updateDollhouseCutaway();
      };
    });
    ['persp', 'front', 'rear', 'left', 'right', 'top'].forEach(m => {
      document.getElementById(`btn-cam-${m}`).onclick = () => setCameraMode(m);
    });
    document.getElementById('btn-ortho-blueprint').onclick = () => applyOrthoBlueprintStyle(!state.orthoBlueprint);

    document.getElementById('btn-gz-move').onclick = () => {
      state.gizmo.mode = 'translate';
      document.getElementById('btn-gz-move').classList.add('active');
      document.getElementById('btn-gz-rot').classList.remove('active');
      syncSelectionTo3D();
    };
    document.getElementById('btn-gz-rot').onclick = () => {
      state.gizmo.mode = 'rotate';
      document.getElementById('btn-gz-rot').classList.add('active');
      document.getElementById('btn-gz-move').classList.remove('active');
      syncSelectionTo3D();
    };
    document.getElementById('btn-gz-y').onclick = e => { state.gizmo.freeY = !state.gizmo.freeY; e.target.classList.toggle('active', state.gizmo.freeY); syncSelectionTo3D(); };
    document.getElementById('btn-gz-snap').onclick = e => { state.gizmo.wallSnap = !state.gizmo.wallSnap; e.target.classList.toggle('active', state.gizmo.wallSnap); };
    document.getElementById('btn-gz-stack').onclick = e => { state.gizmo.autoStack = !state.gizmo.autoStack; e.target.classList.toggle('active', state.gizmo.autoStack); };

    // Underlay Tracing & DXF Import
    document.getElementById('btn-underlay-toggle').onclick = () => document.getElementById('underlay-panel').classList.toggle('hidden');
    document.getElementById('input-underlay-file').onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.name.toLowerCase().endsWith('.dxf')) {
        const rd = new FileReader();
        rd.onload = () => {
          state.underlay.img = null;
          state.underlay.dxfLines = parseDXFLines(rd.result);
          document.getElementById('btn-underlay-dxf-walls').classList.toggle('hidden', !state.underlay.dxfLines.length);
          document.getElementById('underlay-status').textContent = `Loaded ${state.underlay.dxfLines.length} DXF lines`;
          render2D();
        };
        rd.readAsText(f);
      } else {
        const img = new Image();
        img.onload = () => {
          state.underlay.dxfLines = [];
          state.underlay.img = img;
          document.getElementById('btn-underlay-dxf-walls').classList.add('hidden');
          document.getElementById('underlay-status').textContent = `Loaded ${img.width}×${img.height}px image`;
          render2D();
        };
        img.src = URL.createObjectURL(f);
      }
    };
    document.getElementById('underlay-opacity').oninput = e => { state.underlay.opacity = parseFloat(e.target.value); render2D(); };
    document.getElementById('underlay-scale-val').onchange = e => { state.underlay.scale = Math.max(0.0005, parseFloat(e.target.value) || 0.02); render2D(); };
    document.getElementById('underlay-lock').onchange = e => { state.underlay.locked = e.target.checked; };
    document.getElementById('btn-underlay-calib').onclick = () => {
      state.underlay.calibPts = [];
      setActiveTool('calib');
      document.getElementById('underlay-status').textContent = 'Click 1st calibration point on plan...';
    };
    document.getElementById('btn-underlay-dxf-walls').onclick = () => {
      if (!state.underlay.dxfLines.length) return;
      pushUndo();
      const fl = getActiveFloor();
      state.underlay.dxfLines.slice(0, 80).forEach(l => {
        const x1 = l.x1 * state.underlay.scale + state.underlay.offsetX;
        const y1 = l.y1 * state.underlay.scale + state.underlay.offsetY;
        const x2 = l.x2 * state.underlay.scale + state.underlay.offsetX;
        const y2 = l.y2 * state.underlay.scale + state.underlay.offsetY;
        if (Math.hypot(x2 - x1, y2 - y1) > 0.35) {
          fl.walls.push({ id: uid('w'), x1, y1, x2, y2, type: 'exterior', thickness: 0.23, height: null, finishA: 'warm_white', finishB: 'alabaster' });
        }
      });
      syncAll();
      toast('Converted DXF lines to 3D walls');
    };
    document.getElementById('btn-underlay-clear').onclick = () => {
      state.underlay.img = null; state.underlay.dxfLines = [];
      document.getElementById('underlay-status').textContent = '';
      render2D();
    };

    // Catalog, Turntable & GLB Drag-Drop
    document.getElementById('catalog-search').oninput = renderCatalogUI;
    document.getElementById('btn-import-glb').onclick = () => document.getElementById('input-glb-file').click();
    document.getElementById('input-glb-file').onchange = e => handleGLBFile(e.target.files[0]);
    const dz = document.getElementById('catalog-dropzone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('ring-2', 'ring-blue-500'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('ring-2', 'ring-blue-500'));
    dz.addEventListener('drop', e => {
      e.preventDefault(); dz.classList.remove('ring-2', 'ring-blue-500');
      const f = e.dataTransfer.files[0];
      if (f && /\.(glb|gltf)$/i.test(f.name)) handleGLBFile(f);
    });
    document.getElementById('btn-turntable-close').onclick = () => document.getElementById('modal-turntable').classList.remove('open');
    document.getElementById('btn-turntable-place').onclick = () => {
      document.getElementById('modal-turntable').classList.remove('open');
      if (_ttCatId) placeFurnitureFromCatalog(_ttCatId, _ttFinish);
    };

    // Sun Modal & Interactive Compass Dial
    document.getElementById('btn-open-sun').onclick = () => { document.getElementById('modal-sun').classList.add('open'); updateSolarAndLighting(); };
    document.getElementById('btn-sun-close').onclick = () => document.getElementById('modal-sun').classList.remove('open');
    document.getElementById('sun-city').onchange = e => { state.sun.lat = parseFloat(e.target.value); updateSolarAndLighting(); };
    document.getElementById('sun-season').onchange = e => { state.sun.dayOfYear = parseInt(e.target.value, 10); updateSolarAndLighting(); };
    document.getElementById('sun-time-slider').oninput = e => { state.sun.hour = parseFloat(e.target.value); updateSolarAndLighting(); };
    document.getElementById('sun-arc-toggle').onchange = e => { state.sun.showArc = e.target.checked; updateSolarAndLighting(); };
    document.getElementById('btn-sun-timelapse').onclick = e => {
      state.sun.timelapse = !state.sun.timelapse;
      e.target.textContent = state.sun.timelapse ? '⏸ Pause Timelapse' : '▶ Solar Timelapse';
    };
    const dial = document.getElementById('compass-dial');
    let dialDrag = false;
    const updateDial = (clientX, clientY) => {
      const r = dial.getBoundingClientRect();
      const ang = Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2));
      state.sun.northAngle = ((ang * 180) / Math.PI + 90 + 360) % 360;
      updateSolarAndLighting();
      render2D();
    };
    dial.addEventListener('pointerdown', e => { dialDrag = true; updateDial(e.clientX, e.clientY); });
    window.addEventListener('pointermove', e => { if (dialDrag) updateDial(e.clientX, e.clientY); });
    window.addEventListener('pointerup', () => { dialDrag = false; });

    // Render Studio Modal
    document.getElementById('btn-open-render').onclick = () => document.getElementById('modal-render').classList.add('open');
    document.getElementById('btn-render-close').onclick = () => document.getElementById('modal-render').classList.remove('open');
    document.querySelectorAll('#render-preset-btns button').forEach(b => b.onclick = () => applyRenderPreset(b.dataset.preset));
    document.getElementById('render-exposure').oninput = e => { state.render.exposure = parseFloat(e.target.value); updateSolarAndLighting(); };
    document.getElementById('render-ao-toggle').onchange = e => { state.render.ao = e.target.checked; updateSolarAndLighting(); };
    document.getElementById('render-vignette-toggle').onchange = e => { state.render.vignette = e.target.checked; updateSolarAndLighting(); };
    document.getElementById('btn-snap-4k').onclick = captureSnapshot4K;
    document.getElementById('btn-rec-start').onclick = startVideoRecording;
    document.getElementById('btn-rec-stop').onclick = stopVideoRecording;

    // BOQ Modal
    document.getElementById('btn-open-boq').onclick = () => { document.getElementById('modal-boq').classList.add('open'); renderBOQModal(); };
    document.getElementById('btn-boq-close').onclick = () => document.getElementById('modal-boq').classList.remove('open');
    document.getElementById('boq-scope').onchange = e => { state.boq.scope = e.target.value; renderBOQModal(); };
    document.getElementById('boq-currency').onchange = e => { state.boq.currency = e.target.value; renderBOQModal(); };
    document.getElementById('boq-wastage').onchange = e => { state.boq.wastage = clamp(parseFloat(e.target.value) || 0, 0, 40); renderBOQModal(); };
    document.getElementById('boq-coats').onchange = e => { state.boq.coats = clamp(parseInt(e.target.value, 10) || 2, 1, 5); renderBOQModal(); };
    document.getElementById('boq-tax').onchange = e => { state.boq.tax = clamp(parseFloat(e.target.value) || 0, 0, 35); renderBOQModal(); };
    document.getElementById('btn-boq-csv').onclick = exportBOQCSV;
    document.getElementById('btn-boq-print').onclick = printBOQSheet;

    // Export Hub Modal
    document.getElementById('btn-open-export').onclick = () => document.getElementById('modal-export').classList.add('open');
    document.getElementById('btn-export-close').onclick = () => document.getElementById('modal-export').classList.remove('open');
    document.getElementById('btn-exp-glb').onclick = () => exportGLB(true);
    document.getElementById('btn-exp-gltf').onclick = () => exportGLB(false);
    document.getElementById('btn-exp-svg').onclick = () => {
      downloadBlob(new Blob([buildBlueprintSVGString()], { type: 'image/svg+xml' }), 'ArchStudio3D_Blueprint.svg');
      toast('Exported Vector Blueprint .SVG');
    };
    document.getElementById('btn-exp-pdf').onclick = () => {
      const sheet = document.getElementById('print-sheet');
      sheet.classList.remove('hidden');
      sheet.innerHTML = buildBlueprintSVGString();
      window.print();
      sheet.classList.add('hidden');
    };
    document.getElementById('btn-exp-dxf').onclick = exportDXF;
    document.getElementById('btn-exp-json').onclick = () => {
      const payload = { version: 4, floors: state.floors, sun: state.sun, boqRates: state.boq.rates };
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'ArchStudio3D_Project.json');
      toast('Saved project backup (.JSON)');
    };
    document.getElementById('btn-imp-json').onclick = () => document.getElementById('input-json-file').click();
    document.getElementById('input-json-file').onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const data = JSON.parse(rd.result);
          if (!Array.isArray(data.floors) || !data.floors.length) throw new Error('Invalid');
          pushUndo();
          state.floors = data.floors;
          if (data.sun) Object.assign(state.sun, data.sun);
          if (data.boqRates) Object.assign(state.boq.rates, data.boqRates);
          state.activeFloorIdx = 0;
          state.selection = null;
          syncAll();
          fitPlan2D();
          document.getElementById('modal-export').classList.remove('open');
          toast('Loaded project JSON');
        } catch { toast('Invalid ArchStudio JSON file'); }
      };
      rd.readAsText(f);
    };

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      state.walk.keys[e.code] = true;
      if (e.code === 'Space') spaceHeld = true;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); performUndo(); return; }
      if (e.key === 'Escape') {
        if (state.walk.active) toggleWalkthrough(false);
        drawWallStart = null;
        document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
        render2D();
        return;
      }
      if (state.walk.active) { if (MOVE_CODES.includes(e.code)) e.preventDefault(); return; }
      if (state.viewMode !== '2d' && MOVE_CODES.includes(e.code)) { e.preventDefault(); return; }

      const k = e.key.toLowerCase();
      if (k === 'v') setActiveTool('select');
      else if (k === 'w') setActiveTool('wall');
      else if (k === 'd') setActiveTool('door');
      else if (k === 'n') setActiveTool('window');
      else if (k === 'c') setActiveTool('column');
      else if (k === 's') setActiveTool('stair');
      else if (k === 'f') toggleWalkthrough();
      else if (k === 'g' && state.selection?.kind === 'furniture') document.getElementById('btn-gz-move').click();
      else if (k === 'r' && state.selection?.kind === 'furniture') {
        const fl = getActiveFloor();
        const f = fl.furniture.find(x => x.id === state.selection.id);
        if (f) { pushUndo(); f.rot = (f.rot || 0) + Math.PI / 4; syncAll(); }
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelectedItem();
    });

    window.addEventListener('keyup', e => {
      state.walk.keys[e.code] = false;
      if (e.code === 'Space') spaceHeld = false;
    });

    window.addEventListener('blur', () => { Object.keys(state.walk.keys).forEach(k => state.walk.keys[k] = false); });
    window.addEventListener('resize', resizeAll);
    orbit.addEventListener('change', () => {
      if (!state.walk.active) {
        updateDollhouseCutaway();
        if (state.cameraMode !== 'persp') updateDatumLines();
      }
    });


    // WASD / Arrow-key camera movement in orbit 3D view (walkthrough has its own)
    const MOVE_CODES = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyE','PageUp','PageDown'];
    function stepOrbitKeys(dt) {
      if (state.walk.active || state.viewMode === '2d') return;
      const keys = state.walk.keys;
      if (!MOVE_CODES.some(c => keys[c])) return;
      const fwd = new THREE.Vector3(); activeCam.getWorldDirection(fwd); fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0,0,-1); fwd.normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const move = new THREE.Vector3();
      if (keys['KeyW'] || keys['ArrowUp']) move.add(fwd);
      if (keys['KeyS'] || keys['ArrowDown']) move.sub(fwd);
      if (keys['KeyD'] || keys['ArrowRight']) move.add(right);
      if (keys['KeyA'] || keys['ArrowLeft']) move.sub(right);
      if (keys['KeyE'] || keys['PageUp']) move.y += 1;
      if (keys['KeyQ'] || keys['PageDown']) move.y -= 1;
      if (!move.lengthSq()) return;
      const dist = activeCam.position.distanceTo(orbit.target);
      const speed = Math.max(1.8, Math.min(6, dist * 0.35)) * ((keys['ShiftLeft'] || keys['ShiftRight']) ? 3 : 1) * dt;
      move.normalize().multiplyScalar(speed);
      perspCam.position.add(move); orthoCam.position.add(move); orbit.target.add(move);
    }
    window.__archCam = () => ({ pos: perspCam.position.toArray(), target: orbit.target.toArray(), walk: state.walk.active, view: state.viewMode });

    // Main Render Loop
    let lastFrame = performance.now();
    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;

      if (state.sun.timelapse) {
        state.sun.hour += dt * 1.4;
        if (state.sun.hour > 21) state.sun.hour = 5;
        document.getElementById('sun-time-slider').value = state.sun.hour;
        updateSolarAndLighting();
      }

      if (state.walk.active) stepWalkthrough(dt);
      else { stepOrbitKeys(dt); orbit.update(); }

      stepVideoRecording(now);
      renderer.render(scene, activeCam);
    }

    // Boot Application (autosave restore, else duplex sample)
    if (!restoreAutosave()) loadDuplexSample(); else syncAll();
    renderCatalogUI();
    resizeAll();
    fitPlan2D();
    updateSolarAndLighting();
    requestAnimationFrame(animate);
    // === END OF PART 4 ===
  