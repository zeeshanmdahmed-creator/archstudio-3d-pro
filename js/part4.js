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

    function syncAll() {
      state.floors.forEach(detectRoomsForFloor);
      renderFloorTabs();
      render2D();
      rebuild3D();
      renderInspector();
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
      if (state.walk.active) return;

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

    window.addEventListener('resize', resizeAll);
    orbit.addEventListener('change', () => {
      if (!state.walk.active) {
        updateDollhouseCutaway();
        if (state.cameraMode !== 'persp') updateDatumLines();
      }
    });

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
      else orbit.update();

      stepVideoRecording(now);
      renderer.render(scene, activeCam);
    }

    // Boot Application
    loadDuplexSample();
    renderCatalogUI();
    resizeAll();
    fitPlan2D();
    updateSolarAndLighting();
    requestAnimationFrame(animate);
    // === END OF PART 4 ===
  