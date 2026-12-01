// Keyboard + mouse (pointer lock) + gamepad, unified into one action state.
export const input = {
  keys: new Set(),
  pressed: new Set(),   // edge-triggered this frame
  released: new Set(),
  mouseDX: 0, mouseDY: 0,
  locked: false,
  pad: null,
  usingPad: false,
};

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint',
  KeyC: 'crouch', ControlLeft: 'crouch', ControlRight: 'crouch',
  KeyE: 'interact', KeyQ: 'lock', KeyR: 'flask', KeyF: 'spell',
  KeyM: 'mute', KeyO: 'quality', KeyX: 'dodge', Tab: 'lock',
  KeyJ: 'attack', KeyK: 'dodge', KeyL: 'heavy',
};

function down(a) { if (!input.keys.has(a)) input.pressed.add(a); input.keys.add(a); }
function up(a) { if (input.keys.has(a)) input.released.add(a); input.keys.delete(a); }

export function initInput(canvas, onLockChange) {
  window.addEventListener('keydown', (e) => {
    const a = KEYMAP[e.code];
    if (a) { down(a); input.usingPad = false; if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a) up(a); });
  window.addEventListener('blur', () => { for (const k of [...input.keys]) up(k); });
  canvas.addEventListener('mousedown', (e) => {
    if (!input.locked) return;
    if (e.button === 0) down('attack');
    if (e.button === 2) down('heavy');
    if (e.button === 1) { down('lock'); e.preventDefault(); }
    input.usingPad = false;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) up('attack');
    if (e.button === 2) up('heavy');
    if (e.button === 1) up('lock');
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('mousemove', (e) => {
    if (!input.locked) return;
    input.mouseDX += e.movementX || 0;
    input.mouseDY += e.movementY || 0;
  });
  document.addEventListener('pointerlockchange', () => {
    input.locked = document.pointerLockElement === canvas;
    onLockChange(input.locked);
  });
}

// Gamepad mapping (standard layout)
const PADMAP = { 0: 'jump', 1: 'sprint', 2: 'attack', 3: 'heavy', 4: 'flask', 5: 'lock', 6: 'crouch', 7: 'interact', 12: 'spell', 13: 'flask', 9: 'pause' };
const padPrev = {};
export function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = pads && [...pads].find((x) => x);
  input.pad = null;
  if (!p) return;
  const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
  input.pad = { lx: dz(p.axes[0]), ly: dz(p.axes[1]), rx: dz(p.axes[2] || 0), ry: dz(p.axes[3] || 0) };
  for (const [i, a] of Object.entries(PADMAP)) {
    const b = p.buttons[i]; if (!b) continue;
    const v = b.pressed || b.value > 0.5;
    if (v && !padPrev[i]) { down(a); input.usingPad = true; }
    if (!v && padPrev[i]) up(a);
    padPrev[i] = v;
  }
  if (Math.abs(input.pad.lx) + Math.abs(input.pad.ly) > 0.3) input.usingPad = true;
}

export function endFrame() {
  input.pressed.clear(); input.released.clear();
  input.mouseDX = 0; input.mouseDY = 0;
}
export const held = (a) => input.keys.has(a);
export const hit = (a) => input.pressed.has(a);
export const rel = (a) => input.released.has(a);
