// Procedural 16x16-per-tile pixel-art atlas for Minecraft redstone & storage components.
// Pure tile indices are importable inside Web Workers (no DOM needed); buildComponentAtlasCanvas()
// runs on the main thread when constructing the Three.js CanvasTexture.

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;
export const TILE_PX = 16;

export const TILE = {
  GENERIC: 0,
  OBS_FACE: 1,
  OBS_BACK_OFF: 2,
  OBS_BACK_ON: 3,
  OBS_SIDE: 4,          // Arrow points toward +U (east in tile space); mesher rotates UVs to point face -> back!
  DISPENSER_FRONT: 5,
  DROPPER_FRONT: 6,
  MACHINE_SIDE: 7,
  MACHINE_TOP: 8,
  PISTON_HEAD: 9,
  PISTON_HEAD_STICKY: 10,
  PISTON_SIDE: 11,      // Wood lip sits on +U edge; mesher rotates UVs to hug `facing` edge!
  PISTON_BACK: 12,
  REDSTONE_BLOCK: 13,
  NOTE_BLOCK: 14,
  HOPPER_OUTSIDE: 15,
  HOPPER_INSIDE: 16,
  COMP_TOP: 17,         // Base arrow points toward +V (top of tile = output); rotated per facing!
  COMP_TOP_SUB: 18,
  REP_TOP: 19,
  LAMP_OFF: 20,
  LAMP_ON: 21,
  TARGET: 22,
  BARREL_SIDE: 23,
  BARREL_TOP: 24,
  SHULKER_SIDE: 25,     // White/neutral so vertex color dyes it cleanly to any shulker color!
  SHULKER_TOP: 26,
  CRAFTER_FRONT: 27,
  CRAFTER_TOP: 28,
  COPPER_BULB_OFF: 29,
  COPPER_BULB_ON: 30,
};

// Returns [ [u0,v0], [u1,v1], [u2,v2], [u3,v3] ] mapped to CCW quad vertices [p0,p1,p2,p3].
// rot = 0 (default), 1 (90° CCW), 2 (180°), 3 (270° CCW) rotates tile content around its center.
export function tileQuadUVs(tileIndex, rot = 0) {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const eps = 0.002;
  const u0 = col / ATLAS_COLS + eps;
  const u1 = (col + 1) / ATLAS_COLS - eps;
  // Canvas row 0 is top -> v = 1 in Three.js CanvasTexture (flipY = true)
  const vTop = 1 - row / ATLAS_ROWS - eps;
  const vBot = 1 - (row + 1) / ATLAS_ROWS + eps;
  const corners = [
    [u0, vBot], // bottom-left
    [u1, vBot], // bottom-right
    [u1, vTop], // top-right
    [u0, vTop], // top-left
  ];
  const r = ((rot % 4) + 4) % 4;
  return [corners[r], corners[(r + 1) & 3], corners[(r + 2) & 3], corners[(r + 3) & 3]];
}

// Compute UV rotation so a tile whose reference arrow points +U (right) aligns with target dir (tu, tv) on face.
// Quad UVs: corner0=(0,0), corner1=(1,0), corner2=(1,1), corner3=(0,1).
// For tile content arrow along +U -> quad vector:
//   rot=0: u(+1) maps from left(0,3)->right(1,2) => +faceU
//   rot=1: bottom->top => +faceV
//   rot=2: right->left => -faceU
//   rot=3: top->bottom => -faceV
export function rotFromPlusU(du, dv) {
  if (Math.abs(du) >= Math.abs(dv)) return du >= 0 ? 0 : 2;
  return dv >= 0 ? 3 : 1;
}

// Deterministic tiny hash for subtle crisp pixel noise
function pxNoise(x, y, seed) {
  const h = Math.sin((x + 1 + seed * 7) * 12.9898 + (y + 2 + seed * 13) * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

export function buildComponentAtlasCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLS * TILE_PX;
  canvas.height = ATLAS_ROWS * TILE_PX;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const paintTile = (idx, drawFn) => {
    const ox = (idx % ATLAS_COLS) * TILE_PX;
    const oy = Math.floor(idx / ATLAS_COLS) * TILE_PX;
    const p = (x, y, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(ox + x, oy + y, 1, 1);
    };
    const r = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(ox + x, oy + y, w, h);
    };
    const noiseFill = (baseRgb, amp, seed) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = Math.round((pxNoise(x, y, seed) - 0.5) * amp);
          const rr = Math.max(0, Math.min(255, baseRgb[0] + d));
          const gg = Math.max(0, Math.min(255, baseRgb[1] + d));
          const bb = Math.max(0, Math.min(255, baseRgb[2] + d));
          p(x, y, `rgb(${rr},${gg},${bb})`);
        }
      }
    };
    const bevel = (dark = "rgba(0,0,0,0.42)", light = "rgba(255,255,255,0.22)") => {
      r(0, 0, 16, 1, light);
      r(0, 0, 1, 16, light);
      r(0, 15, 16, 1, dark);
      r(15, 0, 1, 16, dark);
    };
    drawFn({ p, r, noiseFill, bevel });
  };

  // 0: Generic neutral white tile (multiplied by vertex color)
  paintTile(TILE.GENERIC, ({ noiseFill }) => {
    noiseFill([244, 244, 244], 16, 0);
  });

  // 1: Observer FACE (input side - unmistakable eyes & frown)
  paintTile(TILE.OBS_FACE, ({ r, p, noiseFill, bevel }) => {
    noiseFill([102, 102, 106], 28, 1);
    r(1, 1, 14, 14, "#5d5d63");
    noiseFill([96, 96, 102], 24, 11);
    bevel("rgba(0,0,0,0.6)", "rgba(220,220,230,0.28)");
    // Dark recessed frame
    r(2, 2, 12, 12, "#46464c");
    r(3, 3, 10, 10, "#5e5e66");
    // Unibrow
    r(2, 4, 12, 2, "#2a2a30");
    // Bright eyes
    r(3, 6, 3, 2, "#f0f0f4"); p(4, 6, "#1f2328"); p(4, 7, "#1f2328");
    r(10, 6, 3, 2, "#f0f0f4"); p(11, 6, "#1f2328"); p(11, 7, "#1f2328");
    // Nose bridge
    r(7, 6, 2, 3, "#36363c");
    // Frowning mouth (cyan-tinted edge for quick contrast vs dispenser/dropper!)
    r(3, 10, 10, 3, "#1f1f24");
    r(4, 11, 8, 1, "#393944");
    r(2, 12, 1, 1, "#2a2a30");
    r(13, 12, 1, 1, "#2a2a30");
    // Thin subtle inner highlight at top edge so orientation reads immediately
    r(2, 1, 12, 1, "#9aa0ab");
  });

  // 2 & 3: Observer BACK (output side - red power dot!)
  for (const on of [false, true]) {
    paintTile(on ? TILE.OBS_BACK_ON : TILE.OBS_BACK_OFF, ({ r, noiseFill, bevel }) => {
      noiseFill([74, 74, 80], 22, 2);
      bevel("rgba(0,0,0,0.6)", "rgba(200,200,210,0.22)");
      r(3, 3, 10, 10, "#505056");
      r(4, 4, 8, 8, "#3a3a40");
      r(5, 5, 6, 6, on ? "#ff3b28" : "#8b1c1c");
      r(6, 6, 4, 4, on ? "#ff9266" : "#b82520");
      r(7, 7, 2, 2, on ? "#ffe0b2" : "#e03a2f");
    });
  }

  // 4: Observer SIDE (arrow pointing RIGHT/+U = from face side toward red output side!)
  paintTile(TILE.OBS_SIDE, ({ r, p, noiseFill, bevel }) => {
    noiseFill([98, 98, 104], 24, 4);
    bevel("rgba(0,0,0,0.5)", "rgba(210,210,220,0.22)");
    // Face-edge strip on left (pale steel), output-edge strip on right (red accent!)
    r(1, 1, 2, 14, "#7f8590");
    r(13, 1, 2, 14, "#7c2626");
    // Crisp dark horizontal chevron pointing toward +U (output)
    r(4, 6, 6, 4, "#2d2d34");
    r(5, 7, 5, 2, "#d8dee9");
    r(9, 4, 2, 8, "#2d2d34");
    p(10, 5, "#ff5544"); p(10, 6, "#ff5544"); p(11, 7, "#ff5544");
    p(11, 8, "#ff5544"); p(10, 9, "#ff5544"); p(10, 10, "#ff5544");
    p(12, 7, "#ff8877"); p(12, 8, "#ff8877");
  });

  // 5: Dispenser FRONT (round dark aperture + pale rim)
  paintTile(TILE.DISPENSER_FRONT, ({ r, noiseFill, bevel }) => {
    noiseFill([134, 134, 136], 30, 5);
    bevel("rgba(0,0,0,0.55)", "rgba(255,255,255,0.25)");
    r(2, 2, 12, 12, "#8e8e92");
    r(3, 3, 10, 10, "#75757a");
    // Round O-hole
    r(5, 4, 6, 8, "#18181b");
    r(4, 5, 8, 6, "#18181b");
    r(6, 5, 4, 6, "#09090b");
    r(5, 6, 6, 4, "#09090b");
    // Light rim highlight
    r(5, 3, 6, 1, "#c8c8ce");
    r(4, 11, 1, 1, "#3b3b40");
    r(11, 11, 1, 1, "#3b3b40");
  });

  // 6: Dropper FRONT (classic triangular smile mouth!)
  paintTile(TILE.DROPPER_FRONT, ({ r, noiseFill, bevel }) => {
    noiseFill([140, 136, 128], 28, 6);
    bevel("rgba(0,0,0,0.55)", "rgba(255,255,255,0.28)");
    r(2, 2, 12, 12, "#928f88");
    // Dropper inverted-T / smile shape (distinct from dispenser round O!)
    r(4, 4, 8, 3, "#1b1b1e");
    r(5, 7, 6, 3, "#1b1b1e");
    r(6, 10, 4, 2, "#1b1b1e");
    r(5, 5, 6, 1, "#09090b");
    r(6, 7, 4, 2, "#09090b");
    // Warm amber dot corners to instantly separate Dropper from Dispenser!
    r(2, 2, 2, 2, "#d8a04b");
    r(12, 2, 2, 2, "#d8a04b");
  });

  // 7: Machine SIDE (Dispenser / Dropper cobblestone-framed smooth furnace side)
  paintTile(TILE.MACHINE_SIDE, ({ r, noiseFill, bevel }) => {
    noiseFill([124, 124, 128], 32, 7);
    bevel("rgba(0,0,0,0.48)", "rgba(255,255,255,0.22)");
    r(2, 2, 12, 12, "#76767c");
    r(3, 3, 10, 10, "#838388");
    r(1, 7, 14, 1, "#5c5c62");
  });

  // 8: Machine TOP/BACK
  paintTile(TILE.MACHINE_TOP, ({ r, noiseFill, bevel }) => {
    noiseFill([138, 138, 140], 24, 8);
    bevel("rgba(0,0,0,0.42)", "rgba(255,255,255,0.25)");
    r(2, 2, 12, 12, "#929296");
  });

  // 9: Piston HEAD (warm oak wood face with stone center plug)
  paintTile(TILE.PISTON_HEAD, ({ r, noiseFill, bevel }) => {
    noiseFill([176, 142, 86], 24, 9);
    bevel("rgba(72,48,20,0.65)", "rgba(235,205,148,0.4)");
    r(0, 4, 16, 1, "#7b5c30");
    r(0, 11, 16, 1, "#7b5c30");
    r(6, 6, 4, 4, "#8a8d92");
    r(7, 7, 2, 2, "#62656a");
  });

  // 10: Sticky Piston HEAD (bright slime green pad over oak rim!)
  paintTile(TILE.PISTON_HEAD_STICKY, ({ r, noiseFill, bevel }) => {
    noiseFill([176, 142, 86], 20, 10);
    bevel("rgba(72,48,20,0.65)", "rgba(235,205,148,0.4)");
    r(2, 2, 12, 12, "#6eb848");
    r(3, 3, 10, 10, "#7ec954");
    r(4, 5, 3, 2, "#9ee072");
    r(9, 8, 3, 2, "#9ee072");
    r(5, 10, 2, 2, "#519234");
    r(10, 4, 2, 2, "#519234");
  });

  // 11: Piston SIDE (stone rear + dark iron band + wood push-head lip on RIGHT/+U edge!)
  paintTile(TILE.PISTON_SIDE, ({ r, noiseFill, bevel }) => {
    noiseFill([114, 114, 118], 28, 11);
    bevel("rgba(0,0,0,0.5)", "rgba(220,220,228,0.2)");
    // Iron clamping straps
    r(8, 0, 2, 16, "#555860");
    r(0, 3, 12, 2, "#5e6168");
    r(0, 11, 12, 2, "#5e6168");
    // Oak wooden push head strip on +U (right) edge!
    r(12, 0, 4, 16, "#b49056");
    r(12, 0, 1, 16, "#664d26");
    r(13, 4, 3, 1, "#856534");
    r(13, 11, 3, 1, "#856534");
  });

  // 12: Piston BACK (wood inner recessed cross-brace framed by stone)
  paintTile(TILE.PISTON_BACK, ({ r, noiseFill, bevel }) => {
    noiseFill([110, 110, 114], 26, 12);
    bevel("rgba(0,0,0,0.5)", "rgba(200,200,205,0.2)");
    r(3, 3, 10, 10, "#9b7b48");
    r(6, 6, 4, 4, "#6e5630");
  });

  // 13: Redstone Block (vivid crimson faceted crystal)
  paintTile(TILE.REDSTONE_BLOCK, ({ r, noiseFill, bevel }) => {
    noiseFill([176, 26, 18], 26, 13);
    bevel("rgba(75,5,5,0.7)", "rgba(255,112,92,0.45)");
    r(3, 3, 10, 10, "#c8231a");
    r(4, 4, 4, 4, "#e63c28");
    r(9, 8, 3, 4, "#aa1610");
    r(2, 11, 4, 2, "#ff5538");
    r(10, 2, 3, 3, "#ff6844");
  });

  // 14: Note Block (warm carved dark oak + crisp eighth-note icon!)
  paintTile(TILE.NOTE_BLOCK, ({ r, noiseFill, bevel }) => {
    noiseFill([118, 76, 44], 24, 14);
    bevel("rgba(48,26,12,0.65)", "rgba(180,130,82,0.3)");
    r(2, 2, 12, 12, "#6c4527");
    // Etched musical note icon
    r(8, 3, 2, 8, "#f0d49a");
    r(10, 3, 3, 2, "#f0d49a");
    r(10, 5, 2, 1, "#f0d49a");
    r(5, 9, 4, 3, "#f0d49a");
  });

  // 15: Hopper OUTSIDE (dark gunmetal slate iron)
  paintTile(TILE.HOPPER_OUTSIDE, ({ noiseFill, bevel }) => {
    noiseFill([68, 70, 76], 20, 15);
    bevel("rgba(15,15,20,0.65)", "rgba(155,160,175,0.24)");
  });

  // 16: Hopper INSIDE (deep dark funnel cavity)
  paintTile(TILE.HOPPER_INSIDE, ({ r, noiseFill }) => {
    noiseFill([44, 46, 52], 14, 16);
    r(2, 2, 12, 12, "#202228");
    r(4, 4, 8, 8, "#121318");
  });

  // 17 & 18: Comparator TOP plate (2 input pins at BOTTOM/v=0, arrow points UP/+V to output!)
  for (const sub of [false, true]) {
    paintTile(sub ? TILE.COMP_TOP_SUB : TILE.COMP_TOP, ({ r, p }) => {
      r(0, 0, 16, 16, "#b0afb2");
      r(1, 1, 14, 14, "#a2a1a6");
      // Dark stone border
      r(0, 0, 16, 1, "#5c5b60");
      r(0, 15, 16, 1, "#5c5b60");
      r(0, 0, 1, 16, "#5c5b60");
      r(15, 0, 1, 16, "#5c5b60");
      // Crisp dark triangle pointing toward OUTPUT (top of canvas, y=1)
      r(7, 2, 2, 1, "#38363a");
      r(6, 3, 4, 1, "#38363a");
      r(5, 4, 6, 2, "#38363a");
      r(4, 6, 8, 2, "#38363a");
      r(3, 8, 10, 3, "#38363a");
      // Red arrow core (brighter if subtract!)
      r(7, 3, 2, 7, sub ? "#ff4a2e" : "#8c2420");
      p(6, 5, sub ? "#ff6b44" : "#9c2d28"); p(9, 5, sub ? "#ff6b44" : "#9c2d28");
      // 2 rear torch pads at bottom (y=12) + 1 front torch pad at top (y=2)
      r(3, 11, 3, 3, "#4e342e");
      r(10, 11, 3, 3, "#4e342e");
      r(6, 1, 4, 3, sub ? "#ff3020" : "#4e342e");
    });
  }

  // 19: Repeater TOP plate (groove pointing UP/+V to output!)
  paintTile(TILE.REP_TOP, ({ r }) => {
    r(0, 0, 16, 16, "#b4b3b6");
    r(1, 1, 14, 14, "#a2a1a6");
    r(0, 0, 16, 1, "#5c5b60"); r(0, 15, 16, 1, "#5c5b60");
    r(0, 0, 1, 16, "#5c5b60"); r(15, 0, 1, 16, "#5c5b60");
    r(6, 2, 4, 12, "#4a484c");
    r(7, 3, 2, 10, "#9b2a26");
  });

  // 20 & 21: Redstone Lamp OFF / ON
  for (const on of [false, true]) {
    paintTile(on ? TILE.LAMP_ON : TILE.LAMP_OFF, ({ r, noiseFill }) => {
      noiseFill(on ? [242, 186, 86] : [96, 56, 30], 26, on ? 21 : 20);
      if (on) {
        r(3, 3, 10, 10, "#ffe4a0");
        r(5, 5, 6, 6, "#fff6d6");
      }
      const gridCol = on ? "#8c5220" : "#3a2010";
      r(0, 0, 16, 1, gridCol); r(0, 15, 16, 1, gridCol);
      r(0, 0, 1, 16, gridCol); r(15, 0, 1, 16, gridCol);
      r(7, 0, 2, 16, "rgba(60,32,14,0.45)");
      r(0, 7, 16, 2, "rgba(60,32,14,0.45)");
    });
  }

  // 22: Target Block (crisp white/red bullseye)
  paintTile(TILE.TARGET, ({ r }) => {
    r(0, 0, 16, 16, "#ede6dc");
    r(2, 2, 12, 12, "#c83228");
    r(4, 4, 8, 8, "#ede6dc");
    r(6, 6, 4, 4, "#c83228");
    r(7, 7, 2, 2, "#ede6dc");
  });

  // 23 & 24: Barrel SIDE / TOP
  paintTile(TILE.BARREL_SIDE, ({ r, noiseFill }) => {
    noiseFill([134, 98, 60], 22, 23);
    r(0, 2, 16, 2, "#46484e");
    r(0, 12, 16, 2, "#46484e");
    r(4, 0, 1, 16, "rgba(40,24,10,0.35)");
    r(8, 0, 1, 16, "rgba(40,24,10,0.35)");
    r(12, 0, 1, 16, "rgba(40,24,10,0.35)");
  });
  paintTile(TILE.BARREL_TOP, ({ r, noiseFill, bevel }) => {
    noiseFill([144, 108, 68], 22, 24);
    bevel("rgba(56,58,64,0.75)", "rgba(180,140,95,0.3)");
    r(3, 3, 10, 10, "#755332");
    r(4, 4, 8, 8, "#946d44");
    r(6, 6, 4, 2, "#2a2018"); // handle slot
  });

  // 25 & 26: Shulker Box SIDE / TOP (neutral white/gray so vertex color dyes accurately!)
  paintTile(TILE.SHULKER_SIDE, ({ r, noiseFill, bevel }) => {
    noiseFill([232, 232, 232], 14, 25);
    bevel("rgba(0,0,0,0.32)", "rgba(255,255,255,0.32)");
    // Lid seam & vertical flutes
    r(0, 7, 16, 2, "rgba(0,0,0,0.34)");
    r(0, 6, 16, 1, "rgba(255,255,255,0.28)");
    for (let x = 2; x < 16; x += 3) r(x, 1, 1, 14, "rgba(0,0,0,0.10)");
  });
  paintTile(TILE.SHULKER_TOP, ({ r, noiseFill, bevel }) => {
    noiseFill([238, 238, 238], 12, 26);
    bevel("rgba(0,0,0,0.28)", "rgba(255,255,255,0.35)");
    r(3, 3, 10, 10, "rgba(0,0,0,0.08)");
    r(4, 4, 8, 8, "rgba(255,255,255,0.14)");
  });

  // 27 & 28: Crafter FRONT / TOP
  paintTile(TILE.CRAFTER_FRONT, ({ r, noiseFill, bevel }) => {
    noiseFill([130, 130, 136], 24, 27);
    bevel("rgba(0,0,0,0.55)", "rgba(220,220,230,0.24)");
    r(3, 6, 10, 4, "#242429");
    r(4, 7, 8, 2, "#8e3a24");
    r(2, 2, 12, 2, "#b46d48");
  });
  paintTile(TILE.CRAFTER_TOP, ({ r, noiseFill, bevel }) => {
    noiseFill([154, 112, 76], 22, 28);
    bevel("rgba(48,48,54,0.7)", "rgba(255,255,255,0.2)");
    for (let gx = 0; gx < 3; gx++) {
      for (let gy = 0; gy < 3; gy++) {
        r(3 + gx * 4, 3 + gy * 4, 2, 2, "#4e3422");
      }
    }
  });

  // 29 & 30: Copper Bulb OFF / ON
  for (const on of [false, true]) {
    paintTile(on ? TILE.COPPER_BULB_ON : TILE.COPPER_BULB_OFF, ({ r, noiseFill, bevel }) => {
      noiseFill(on ? [196, 132, 92] : [132, 114, 96], 22, on ? 30 : 29);
      bevel("rgba(0,0,0,0.48)", "rgba(255,255,255,0.2)");
      r(4, 4, 8, 8, on ? "#ffd27a" : "#3a383a");
      r(5, 5, 6, 6, on ? "#fff3c4" : "#565458");
    });
  }

  return canvas;
}
