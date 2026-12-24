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
